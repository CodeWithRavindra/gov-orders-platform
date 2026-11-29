import { NextResponse as N } from 'next/server';
import { db } from '@/lib/db';
import { appendAuditLog, requireAuth } from '@/lib/auth';
import {
  PERMISSIONS,
  ROLES,
  canAccessOrder,
  evaluatePublishPermission,
  hasAnyPermission,
  hasPermission,
} from '@/lib/rbac';
import { readOriginalFile } from '@/lib/storage';
import { processDocumentBuffer } from '@/lib/docProcessor';
import { detectSourceLanguage, translateFields, translateParagraph } from '@/lib/translate';
import {
  analyzeTranslationQuality,
  recordApprovedTranslationMemory,
  splitParagraphs,
} from '@/lib/translationQuality';
import { enqueueTranslationJob } from '@/lib/translationJobs';
import { bus } from '@/lib/events';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

const err = (m, s) => N.json({ error: m }, { status: s });

export function GET(_, { params }) {
  const u = requireAuth();
  if (!u) return err('Sign in required', 401);

  const o = db.get().orders.find((x) => x.id === params.id);
  if (!o) return err('Order not found', 404);
  if (!canAccessOrder(u, o)) {
    return err('Forbidden: You are not authorized to access this order.', 403);
  }

  return N.json(o);
}

export async function PATCH(req, { params }) {
  const u = requireAuth();
  if (!u) return err('Sign in required', 401);

  const b = await req.json();
  const initialDb = db.get();
  let o = initialDb.orders.find((x) => x.id === params.id);
  if (!o) return err('Order not found', 404);
  if (!canAccessOrder(u, o)) {
    return err('Forbidden: You do not have access to this document.', 403);
  }

  if (b.action === 'assign_reviewer') {
    if (!hasPermission(u, PERMISSIONS.REVIEWER_ASSIGN)) {
      return err('Forbidden: Only Super Administrators can assign reviewers.', 403);
    }
    const d = db.get();
    o = d.orders.find((x) => x.id === params.id);
    if (!b.reviewerId) {
      o.assignedReviewerId = null;
      o.assignedReviewerName = null;
      appendAuditLog(d, u, 'REVIEWER_UNASSIGNED', o.number);
    } else {
      const rev = d.users.find(
        (x) => x.id === b.reviewerId && x.role === ROLES.TRANSLATION_REVIEWER && x.active !== false
      );
      if (!rev) return err('Selected user is not an active Translation Reviewer.', 400);
      o.assignedReviewerId = rev.id;
      o.assignedReviewerName = rev.name;
      appendAuditLog(d, u, 'REVIEWER_ASSIGNED', o.number, `Assigned to ${rev.email}`);
    }
    db.save(d);
    return N.json(o);
  }

  if (b.action === 'metadata') {
    if (!hasPermission(u, PERMISSIONS.ORDERS_METADATA_UPDATE)) {
      return err('Forbidden: Your role cannot modify order metadata.', 403);
    }
    if (o.status === 'published') return err('Unpublish the order before editing metadata.', 400);
    const d = db.get();
    o = d.orders.find((x) => x.id === params.id);
    if (b.title?.trim()) o.title = b.title.trim();
    if (b.number?.trim()) o.number = b.number.trim();
    if (typeof b.description === 'string') o.description = b.description.trim();
    if (b.category?.trim()) o.category = b.category.trim();
    if (typeof b.issueDate === 'string') o.issueDate = b.issueDate.trim();
    if (typeof b.effectiveDate === 'string') o.effectiveDate = b.effectiveDate.trim();
    if (b.sourceLanguage?.trim()) o.sourceLanguage = b.sourceLanguage.trim();
    if (Array.isArray(b.states) && b.states.length) o.states = b.states;
    if (b.department?.trim() && u.role === ROLES.SUPER_ADMIN) o.department = b.department.trim();
    appendAuditLog(d, u, 'METADATA_UPDATED', o.number);
    db.save(d);
    return N.json(o);
  }

  if (b.action === 'correct_text') {
    if (!hasAnyPermission(u, [PERMISSIONS.ORDERS_METADATA_UPDATE, PERMISSIONS.ORDERS_CREATE])) {
      return err('Forbidden: You lack permission to correct extracted document text.', 403);
    }
    if (o.status === 'published') return err('Unpublish the order before modifying source text.', 400);
    const correctedContent = String(b.content || '').trim();
    if (correctedContent.length < 3) return err('Corrected text cannot be empty.', 400);

    const nextTitle = b.title?.trim() || o.title;
    const detected = detectSourceLanguage(`${nextTitle}\n\n${correctedContent}`);
    const srcLang = o.sourceLanguage && o.sourceLanguage !== 'auto' ? o.sourceLanguage : detected.code;

    const d = db.get();
    o = d.orders.find((x) => x.id === params.id);
    o.title = nextTitle;
    o.content = correctedContent;
    o.sourceLanguage = srcLang;
    o.detectedSourceLanguage = detected;
    o.processingStatus = 'corrected';
    o.processingError = null;
    if (o.file) o.file.wordCount = correctedContent.split(/\s+/).filter(Boolean).length;

    if (b.translateNow) {
      if (correctedContent.length > 1500 || (o.languages || []).length > 2) {
        o.status = 'review';
        appendAuditLog(d, u, 'EXTRACTED_TEXT_CORRECTED', o.number, 'Background translation queued');
        db.save(d);
        const job = enqueueTranslationJob({ orderId: o.id, targetLanguages: o.languages, actor: u });
        return N.json({ ...o, job });
      }
      await Promise.all(
        (o.languages || []).map(async (l) => {
          o.translations[l] = await translateFields(nextTitle, correctedContent, l, srcLang);
        })
      );
      o.status = 'review';
    } else if (o.status === 'extraction_failed') {
      o.status = 'extracted';
    }
    appendAuditLog(d, u, 'EXTRACTED_TEXT_CORRECTED', o.number, b.translateNow ? 'With translation' : 'Text saved');
    db.save(d);
    return N.json(o);
  }

  if (b.action === 'reprocess') {
    if (!hasAnyPermission(u, [PERMISSIONS.ORDERS_METADATA_UPDATE, PERMISSIONS.ORDERS_CREATE])) {
      return err('Forbidden: You lack permission to re-process documents.', 403);
    }
    if (o.status === 'published') return err('Unpublish the order before re-processing.', 400);
    if (!o.file?.storedName) return err('No original document file attached to re-process.', 400);
    const buf = readOriginalFile(o.file.storedName);
    if (!buf) return err('Original stored file not found.', 404);

    const proc = await processDocumentBuffer(buf, o.file.ext);
    const d = db.get();
    o = d.orders.find((x) => x.id === params.id);
    o.file.extractionMethod = proc.method;
    o.file.isScanned = Boolean(proc.isScanned);
    o.file.pageCount = proc.pageCount;
    o.file.wordCount = proc.wordCount;
    o.file.ocrConfidence = proc.ocrConfidence ?? null;

    if (proc.ok) {
      o.content = proc.text;
      o.processingStatus = 'processed';
      o.processingError = null;
      o.detectedSourceLanguage = detectSourceLanguage(`${o.title}\n\n${proc.text}`);
      if (o.status === 'extraction_failed') o.status = 'extracted';
    } else {
      o.processingStatus = 'failed';
      o.processingError = proc.error || 'Document processing failed.';
      o.status = 'extraction_failed';
    }
    appendAuditLog(d, u, 'DOCUMENT_REPROCESSED', o.number, `${proc.method}: ${o.processingStatus}`);
    db.save(d);
    return N.json(o);
  }

  if (b.action === 'request_publication') {
    if (!hasPermission(u, PERMISSIONS.ORDERS_REQUEST_PUBLICATION)) {
      return err('Forbidden: Your role cannot request publication.', 403);
    }
    if (o.status === 'published') return err('This order is already published.', 400);
    if (o.processingStatus === 'failed') {
      return err('Cannot request publication while document extraction/OCR has failed.', 400);
    }
    const d = db.get();
    o = d.orders.find((x) => x.id === params.id);
    o.publicationRequested = true;
    o.publicationRequestedBy = u.name;
    o.publicationRequestedAt = new Date().toISOString();
    appendAuditLog(d, u, 'PUBLICATION_REQUESTED', o.number);
    db.save(d);
    return N.json(o);
  }

  if (b.action === 'retry_paragraph' && o.translations[b.lang]) {
    if (!hasAnyPermission(u, [PERMISSIONS.ORDERS_TRANSLATE, PERMISSIONS.TRANSLATIONS_EDIT])) {
      return err('Forbidden: You lack permission to retry translations.', 403);
    }
    if (o.status === 'published') return err('This order is already published.', 400);
    const idx = Number(b.paragraphIndex);
    const srcParas = splitParagraphs(o.content);
    if (Number.isNaN(idx) || idx < 0 || idx >= srcParas.length) {
      return err('Invalid paragraph index.', 400);
    }

    const snap = db.get();
    const pRes = await translateParagraph({
      paragraph: srcParas[idx],
      index: idx,
      sourceCode: o.sourceLanguage || 'en',
      targetCode: b.lang,
      tmList: snap.translationMemory || [],
      glossary: snap.glossary || [],
    });

    const d = db.get();
    o = d.orders.find((x) => x.id === params.id);
    const tr = o.translations[b.lang];
    if (!Array.isArray(tr.paragraphs)) tr.paragraphs = [];
    tr.paragraphs[idx] = pRes;
    const merged = srcParas.map((sp, i) => {
      const p = tr.paragraphs[i];
      return p && p.status !== 'failed' ? p.translated : sp;
    });
    tr.text = merged.join('\n\n').trim();
    tr.status = 'pending';
    tr.updatedAt = new Date().toISOString();
    tr.error = tr.paragraphs.some((p) => p?.status === 'failed')
      ? tr.paragraphs.find((p) => p?.error)?.error || 'Some paragraphs still failed'
      : null;
    tr.quality = analyzeTranslationQuality({
      sourceTitle: o.title,
      sourceContent: o.content,
      translatedTitle: tr.title,
      translatedText: tr.text,
      sourceCode: o.sourceLanguage || 'en',
      targetCode: b.lang,
      paragraphResults: tr.paragraphs,
      glossary: d.glossary || [],
    });
    appendAuditLog(d, u, 'PARAGRAPH_RETRIED', `${o.number}:${b.lang}#${idx + 1}`);
    db.save(d);
    return N.json(o);
  }

  if (b.action === 'retranslate' && o.translations[b.lang]) {
    if (!hasAnyPermission(u, [PERMISSIONS.ORDERS_TRANSLATE, PERMISSIONS.TRANSLATIONS_EDIT])) {
      return err('Forbidden: You lack permission to initiate translations.', 403);
    }
    if (o.status === 'published') return err('This order is already published.', 400);
    if (o.processingStatus === 'failed' || !o.content?.trim()) {
      return err('Document has no valid extracted text. Correct or re-process source text first.', 400);
    }
    const t = await translateFields(o.title, o.content, b.lang, o.sourceLanguage || 'en', {
      preferredProvider: b.provider || null,
    });
    const d = db.get();
    o = d.orders.find((x) => x.id === params.id);
    o.translations[b.lang] = t;
    if (o.status === 'extracted') o.status = 'review';
    appendAuditLog(d, u, 'RETRANSLATED', `${o.number}:${b.lang}`);
    db.save(d);
    return N.json(o);
  }

  const d = db.get();
  o = d.orders.find((x) => x.id === params.id);
  const t = o.translations[b.lang];

  if (o.status === 'published' && b.action !== 'unpublish') {
    return err('This order is already published.', 400);
  }

  if (b.action === 'edit') {
    if (!hasAnyPermission(u, [PERMISSIONS.TRANSLATIONS_EDIT, PERMISSIONS.ORDERS_TRANSLATE])) {
      return err('Forbidden: You lack permission to edit translations.', 403);
    }
    if (!t) return err('Unknown language', 400);
    const now = new Date().toISOString();
    const tgtParas = splitParagraphs(b.text);
    const srcParas = splitParagraphs(o.content);
    const updatedParas = srcParas.map((sp, i) => ({
      ...(t.paragraphs?.[i] || { index: i, source: sp }),
      index: i,
      source: sp,
      translated: tgtParas[i] ?? '',
      status: tgtParas[i]?.trim() ? 'translated' : 'pending',
      error: null,
    }));

    Object.assign(t, {
      title: b.title,
      text: b.text,
      status: 'pending',
      error: undefined,
      rejectionReason: undefined,
      editedBy: u.name,
      editedById: u.id,
      paragraphs: updatedParas,
      quality: analyzeTranslationQuality({
        sourceTitle: o.title,
        sourceContent: o.content,
        translatedTitle: b.title,
        translatedText: b.text,
        sourceCode: o.sourceLanguage || 'en',
        targetCode: b.lang,
        paragraphResults: updatedParas,
        glossary: d.glossary || [],
      }),
      updatedAt: now,
    });
    appendAuditLog(d, u, 'TRANSLATION_EDITED', `${o.number}:${b.lang}`);
  } else if (b.action === 'approve') {
    if (!hasPermission(u, PERMISSIONS.TRANSLATIONS_APPROVE)) {
      return err('Forbidden: Only authorized Translation Reviewers or Super Admins can approve versions.', 403);
    }
    if (!t?.text?.trim()) return err('Add a translation before approving.', 400);
    const now = new Date().toISOString();
    t.status = 'approved';
    t.reviewedBy = u.name;
    t.reviewedById = u.id;
    t.approvedAt = now;
    t.updatedAt = now;
    t.rejectionReason = undefined;
    const tmAdded = recordApprovedTranslationMemory(d, o, b.lang, u);
    appendAuditLog(d, u, 'TRANSLATION_APPROVED', `${o.number}:${b.lang}`, `TM entries saved: ${tmAdded}`);
  } else if (b.action === 'reject') {
    if (!hasPermission(u, PERMISSIONS.TRANSLATIONS_REJECT)) {
      return err('Forbidden: Only authorized Translation Reviewers or Super Admins can reject versions.', 403);
    }
    if (!t) return err('Unknown language', 400);
    t.status = 'rejected';
    t.reviewedBy = u.name;
    t.reviewedById = u.id;
    t.updatedAt = new Date().toISOString();
    t.rejectionReason = String(b.reason || 'Revision required').trim();
    appendAuditLog(d, u, 'TRANSLATION_REJECTED', `${o.number}:${b.lang}`, t.rejectionReason);
  } else if (b.action === 'publish') {
    const pubCheck = evaluatePublishPermission(u, o);
    if (!pubCheck.allowed) return err(pubCheck.reason, 403);
    if (o.processingStatus === 'failed' || !o.content?.trim()) {
      return err('Cannot publish an order whose document extraction or OCR failed.', 400);
    }
    if (!Object.values(o.translations).every((x) => x.status === 'approved')) {
      return err('Approve every language version before publishing.', 400);
    }
    o.status = 'published';
    o.publishedAt = new Date().toISOString();
    o.publishedBy = u.name;
    o.publishedById = u.id;
    o.publicationRequested = false;
    appendAuditLog(d, u, 'ORDER_PUBLISHED', o.number);
    bus.emit('pub', { id: o.id, title: o.title, number: o.number, states: o.states });
  } else if (b.action === 'unpublish') {
    if (!hasAnyPermission(u, [PERMISSIONS.ORDERS_UNPUBLISH, PERMISSIONS.ORDERS_PUBLISH])) {
      return err('Forbidden: Missing unpublish permission.', 403);
    }
    o.status = 'review';
    o.publishedAt = null;
    appendAuditLog(d, u, 'ORDER_UNPUBLISHED', o.number);
  } else {
    return err('Unknown action', 400);
  }

  db.save(d);
  return N.json(o);
}
