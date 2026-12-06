import crypto from 'crypto';
import { appendAuditLog, getCollections } from '../models/collections.js';
import {
  PERMISSIONS,
  ROLES,
  canAccessOrder,
  evaluatePublishPermission,
  hasAnyPermission,
  hasPermission,
} from '../services/rbacService.js';
import { readOriginalFromGridFS } from '../services/gridfsService.js';
import { processDocumentBuffer } from '../services/docProcessorService.js';
import { detectSourceLanguage, translateFields, translateParagraph } from '../services/translateService.js';
import {
  analyzeTranslationQuality,
  recordApprovedTranslationMemory,
  splitParagraphs,
} from '../services/translationQualityService.js';
import { enqueueTranslationJob } from '../services/translationJobsService.js';
import {
  cancelScheduledPublication,
  enqueueEmbeddingQueueJob,
  scheduleOrderPublication,
} from '../queues/queueManager.js';
import { purgeOrderChunks } from '../services/ragService.js';
import { AppError } from '../errors/AppError.js';
import {
  amendPublishedOrderLifecycle,
  assertExpectedVersion,
  markOrderApprovedLifecycle,
  publishOrderLifecycle,
  rejectOrderLifecycle,
  runWithIdempotency,
  supersedeOrderLifecycle,
  withdrawOrderLifecycle,
} from '../services/lifecycleService.js';
import { getOrderVersionSnapshot, listOrderVersions } from '../services/versioningService.js';
import { findAllScopedOrders, findOrdersPaginated } from '../repositories/orderRepository.js';
import { bus } from '../services/eventService.js';

export async function listOrders(req, res) {
  if (req.user.role === ROLES.CITIZEN) {
    return res.status(403).json({
      error: 'Forbidden: Citizens can only access published public documents.',
    });
  }

  const q = req.validated?.query || req.query || {};
  const filters = {
    page: Number(q.page) || 1,
    limit: Number(q.limit) || 20,
    status: q.status,
    category: q.category,
    state: q.state,
    department: q.department,
    assignedReviewerId: q.assignedReviewerId,
    q: q.q,
    sortBy: q.sortBy || 'createdAt',
    sortDir: q.sortDir || 'desc',
  };

  const wantsPagination =
    Boolean(req.isApiV1) ||
    q.paginated === '1' ||
    q.paginated === 'true' ||
    Object.prototype.hasOwnProperty.call(req.query || {}, 'page');

  if (wantsPagination) {
    const result = await findOrdersPaginated(req.user, filters);
    return res.json({
      items: result.items,
      ...result.meta,
    });
  }

  const visible = await findAllScopedOrders(req.user, filters);
  return res.json(visible);
}

export async function createOrder(req, res) {
  if (!hasPermission(req.user, PERMISSIONS.ORDERS_CREATE)) {
    return res.status(403).json({
      error: 'Forbidden: Only authorized Government Officials or Super Admins can upload orders.',
    });
  }

  const b = req.body || {};
  const miss = ['title', 'number', 'department', 'content'].find((k) => !String(b[k] || '').trim());
  if (miss) return res.status(400).json({ error: `${miss} is required.` });
  if (!b.states?.length || !b.languages?.length) {
    return res.status(400).json({ error: 'Choose at least one state and one language.' });
  }

  const { users, orders } = await getCollections();
  const department =
    req.user.role === ROLES.GOVERNMENT_OFFICIAL && req.user.dept
      ? req.user.dept
      : String(b.department).trim();

  let assignedReviewerId = null;
  let assignedReviewerName = null;
  if (b.assignedReviewerId && hasPermission(req.user, PERMISSIONS.REVIEWER_ASSIGN)) {
    const rev = await users.findOne({
      id: b.assignedReviewerId,
      role: ROLES.TRANSLATION_REVIEWER,
      active: { $ne: false },
    });
    if (!rev) return res.status(400).json({ error: 'Invalid or inactive reviewer selected.' });
    assignedReviewerId = rev.id;
    assignedReviewerName = rev.name;
  }

  const detected = detectSourceLanguage(`${b.title}\n\n${b.content}`);
  const requestedSource = String(b.sourceLanguage || 'auto').trim();
  const sourceLanguage = !requestedSource || requestedSource === 'auto' ? detected.code : requestedSource;

  const isDraft = b.saveAsDraft === true;
  const useBackground = !isDraft && b.asyncTranslation !== false;

  const now = new Date().toISOString();
  const tr = {};
  if (isDraft || useBackground) {
    for (const l of b.languages) {
      tr[l] = {
        sourceTitle: b.title.trim(),
        sourceText: b.content,
        sourceLanguage,
        title: '',
        text: '',
        status: 'pending',
        provider: isDraft ? 'Draft' : 'Queued',
        engine: isDraft ? 'Draft' : 'Queued',
        model: isDraft ? 'draft' : 'background-job',
        paragraphs: [],
        error: null,
        createdAt: now,
        updatedAt: now,
      };
    }
  } else {
    await Promise.all(
      b.languages.map(async (l) => {
        tr[l] = await translateFields(b.title, b.content, l, sourceLanguage, {
          preferredProvider: b.provider || null,
        });
      })
    );
  }

  const o = {
    id: crypto.randomUUID().slice(0, 8),
    number: b.number.trim(),
    title: b.title.trim(),
    description: String(b.description || '').trim(),
    department,
    category: b.category || 'Order',
    issueDate: String(b.issueDate || '').trim(),
    effectiveDate: String(b.effectiveDate || '').trim(),
    sourceLanguage,
    detectedSourceLanguage: detected,
    content: b.content,
    states: b.states,
    languages: b.languages,
    status: isDraft ? 'draft' : 'review',
    lifecycleState: isDraft ? 'DRAFT' : 'UNDER_REVIEW',
    recordVersion: 1,
    currentVersionNumber: 0,
    currentVersionId: null,
    publishedSha256: null,
    processingStatus: 'processed',
    processingError: null,
    file: null,
    translations: tr,
    versionHistory: [
      {
        action: isDraft ? 'Saved as Draft' : 'Submitted for Translation & Review',
        actorName: req.user.name,
        actorRole: req.user.role,
        at: now,
      },
    ],
    createdBy: req.user.name,
    createdById: req.user.id,
    assignedReviewerId,
    assignedReviewerName,
    publicationRequested: false,
    lastJobId: null,
    createdAt: now,
    updatedAt: now,
    publishedAt: null,
  };

  await orders.insertOne(o);
  await appendAuditLog(
    req.user,
    'ORDER_CREATED',
    o.number,
    `Source: ${sourceLanguage}, Targets: ${o.languages.join(',')}`
  );

  if (useBackground) {
    const job = await enqueueTranslationJob({
      orderId: o.id,
      targetLanguages: b.languages,
      actor: req.user,
      preferredProvider: b.provider || null,
    });
    o.lastJobId = job.id;
    return res.status(202).json({ ...o, job });
  }

  res.json(o);
}

export async function getOrderById(req, res) {
  const { orders } = await getCollections();
  const o = await orders.findOne({ id: req.params.id });
  if (!o) return res.status(404).json({ error: 'Order not found' });
  if (!canAccessOrder(req.user, o)) {
    return res.status(403).json({
      error: 'Forbidden: You are not authorized to access this order.',
    });
  }
  res.json(o);
}

export async function patchOrder(req, res) {
  const b = req.body || {};
  const { orders, users, glossary, translationMemory } = await getCollections();
  let o = await orders.findOne({ id: req.params.id });
  if (!o) return res.status(404).json({ error: 'Order not found' });
  if (!canAccessOrder(req.user, o)) {
    return res.status(403).json({
      error: 'Forbidden: You do not have access to this document.',
    });
  }

  const ifMatchRaw = req.headers['if-match'];
  const headerVer = ifMatchRaw ? Number(String(ifMatchRaw).replace(/["vW/]/gi, '')) : null;
  const expectedVer = b.expectedVersion ?? (Number.isFinite(headerVer) && headerVer > 0 ? headerVer : null);
  assertExpectedVersion(o, expectedVer);
  const idempotencyKey = req.headers['idempotency-key'] || b.idempotencyKey || null;
  const currentRecordVersion = Number(o.recordVersion || 1);
  const versionMatchClause =
    currentRecordVersion === 1
      ? { $or: [{ recordVersion: 1 }, { recordVersion: { $exists: false } }] }
      : { recordVersion: currentRecordVersion };

  if (b.action === 'assign_reviewer') {
    if (!hasPermission(req.user, PERMISSIONS.REVIEWER_ASSIGN)) {
      return res.status(403).json({
        error: 'Forbidden: Only Super Administrators can assign reviewers.',
      });
    }
    if (!b.reviewerId) {
      await orders.updateOne(
        { id: o.id },
        { $set: { assignedReviewerId: null, assignedReviewerName: null } }
      );
      await appendAuditLog(req.user, 'REVIEWER_UNASSIGNED', o.number);
    } else {
      const rev = await users.findOne({
        id: b.reviewerId,
        role: ROLES.TRANSLATION_REVIEWER,
        active: { $ne: false },
      });
      if (!rev) {
        return res.status(400).json({ error: 'Selected user is not an active Translation Reviewer.' });
      }
      await orders.updateOne(
        { id: o.id },
        { $set: { assignedReviewerId: rev.id, assignedReviewerName: rev.name } }
      );
      await appendAuditLog(req.user, 'REVIEWER_ASSIGNED', o.number, `Assigned to ${rev.email}`);
    }
    return res.json(await orders.findOne({ id: o.id }));
  }

  if (b.action === 'metadata') {
    if (!hasPermission(req.user, PERMISSIONS.ORDERS_METADATA_UPDATE)) {
      return res.status(403).json({ error: 'Forbidden: Your role cannot modify order metadata.' });
    }
    if (o.status === 'published') {
      return res.status(400).json({ error: 'Unpublish the order before editing metadata.' });
    }
    const updates = {};
    if (b.title?.trim()) updates.title = b.title.trim();
    if (b.number?.trim()) updates.number = b.number.trim();
    if (typeof b.description === 'string') updates.description = b.description.trim();
    if (b.category?.trim()) updates.category = b.category.trim();
    if (typeof b.issueDate === 'string') updates.issueDate = b.issueDate.trim();
    if (typeof b.effectiveDate === 'string') updates.effectiveDate = b.effectiveDate.trim();
    if (b.sourceLanguage?.trim()) updates.sourceLanguage = b.sourceLanguage.trim();
    if (Array.isArray(b.states) && b.states.length) updates.states = b.states;
    if (b.department?.trim() && req.user.role === ROLES.SUPER_ADMIN) {
      updates.department = b.department.trim();
    }
    if (Object.keys(updates).length) {
      await orders.updateOne({ id: o.id }, { $set: updates });
    }
    await appendAuditLog(req.user, 'METADATA_UPDATED', updates.number || o.number);
    return res.json(await orders.findOne({ id: o.id }));
  }

  if (b.action === 'correct_text') {
    if (!hasAnyPermission(req.user, [PERMISSIONS.ORDERS_METADATA_UPDATE, PERMISSIONS.ORDERS_CREATE])) {
      return res.status(403).json({
        error: 'Forbidden: You lack permission to correct extracted document text.',
      });
    }
    if (o.status === 'published') {
      return res.status(400).json({ error: 'Unpublish the order before modifying source text.' });
    }
    const correctedContent = String(b.content || '').trim();
    if (correctedContent.length < 3) {
      return res.status(400).json({ error: 'Corrected text cannot be empty.' });
    }

    const nextTitle = b.title?.trim() || o.title;
    const detected = detectSourceLanguage(`${nextTitle}\n\n${correctedContent}`);
    const srcLang = o.sourceLanguage && o.sourceLanguage !== 'auto' ? o.sourceLanguage : detected.code;

    const updates = {
      title: nextTitle,
      content: correctedContent,
      sourceLanguage: srcLang,
      detectedSourceLanguage: detected,
      processingStatus: 'corrected',
      processingError: null,
    };
    if (o.file) {
      updates['file.wordCount'] = correctedContent.split(/\s+/).filter(Boolean).length;
    }

    if (b.translateNow) {
      if (b.asyncTranslation !== false) {
        updates.status = 'review';
        await orders.updateOne({ id: o.id }, { $set: updates });
        await appendAuditLog(req.user, 'EXTRACTED_TEXT_CORRECTED', o.number, 'Background translation queued');
        const job = await enqueueTranslationJob({
          orderId: o.id,
          targetLanguages: o.languages,
          actor: req.user,
        });
        const updatedOrder = await orders.findOne({ id: o.id });
        return res.json({ ...updatedOrder, job });
      }
      const nextTranslations = { ...(o.translations || {}) };
      await Promise.all(
        (o.languages || []).map(async (l) => {
          nextTranslations[l] = await translateFields(nextTitle, correctedContent, l, srcLang);
        })
      );
      updates.translations = nextTranslations;
      updates.status = 'review';
    } else {
      if (correctedContent !== o.content && o.translations && Object.keys(o.translations).length) {
        for (const l of Object.keys(o.translations)) {
          if (o.translations[l]?.status === 'approved' || o.translations[l]?.status === 'rejected') {
            updates[`translations.${l}.status`] = 'pending';
          }
        }
      }
      if (o.status === 'extraction_failed') {
        updates.status = 'extracted';
      }
    }

    await orders.updateOne({ id: o.id }, { $set: updates });
    await appendAuditLog(
      req.user,
      'EXTRACTED_TEXT_CORRECTED',
      o.number,
      b.translateNow ? 'With translation' : 'Text saved'
    );
    return res.json(await orders.findOne({ id: o.id }));
  }

  if (b.action === 'reprocess') {
    if (!hasAnyPermission(req.user, [PERMISSIONS.ORDERS_METADATA_UPDATE, PERMISSIONS.ORDERS_CREATE])) {
      return res.status(403).json({ error: 'Forbidden: You lack permission to re-process documents.' });
    }
    if (o.status === 'published') {
      return res.status(400).json({ error: 'Unpublish the order before re-processing.' });
    }
    if (!o.file?.gridfsId && !o.file?.storedName) {
      return res.status(400).json({ error: 'No original document file attached to re-process.' });
    }
    const buf = await readOriginalFromGridFS(o.file);
    if (!buf) {
      return res.status(404).json({ error: 'Original stored file not found in MongoDB GridFS.' });
    }

    const proc = await processDocumentBuffer(buf, o.file.ext);
    const updates = {
      'file.extractionMethod': proc.method,
      'file.isScanned': Boolean(proc.isScanned),
      'file.pageCount': proc.pageCount,
      'file.wordCount': proc.wordCount,
      'file.ocrConfidence': proc.ocrConfidence ?? null,
    };

    if (proc.ok) {
      updates.content = proc.text;
      updates.processingStatus = 'processed';
      updates.processingError = null;
      updates.detectedSourceLanguage = detectSourceLanguage(`${o.title}\n\n${proc.text}`);
      if (o.status === 'extraction_failed') updates.status = 'extracted';
    } else {
      updates.processingStatus = 'failed';
      updates.processingError = proc.error || 'Document processing failed.';
      updates.status = 'extraction_failed';
    }

    await orders.updateOne({ id: o.id }, { $set: updates });
    await appendAuditLog(req.user, 'DOCUMENT_REPROCESSED', o.number, `${proc.method}: ${updates.processingStatus}`);
    return res.json(await orders.findOne({ id: o.id }));
  }

  if (b.action === 'request_publication') {
    if (!hasPermission(req.user, PERMISSIONS.ORDERS_REQUEST_PUBLICATION)) {
      return res.status(403).json({ error: 'Forbidden: Your role cannot request publication.' });
    }
    if (o.status === 'published') return res.status(400).json({ error: 'This order is already published.' });
    if (o.processingStatus === 'failed') {
      return res.status(400).json({
        error: 'Cannot request publication while document extraction/OCR has failed.',
      });
    }
    await orders.updateOne(
      { id: o.id },
      {
        $set: {
          publicationRequested: true,
          publicationRequestedBy: req.user.name,
          publicationRequestedAt: new Date().toISOString(),
        },
      }
    );
    await appendAuditLog(req.user, 'PUBLICATION_REQUESTED', o.number);
    return res.json(await orders.findOne({ id: o.id }));
  }

  if (b.action === 'retry_paragraph' && o.translations?.[b.lang]) {
    if (!hasAnyPermission(req.user, [PERMISSIONS.ORDERS_TRANSLATE, PERMISSIONS.TRANSLATIONS_EDIT])) {
      return res.status(403).json({ error: 'Forbidden: You lack permission to retry translations.' });
    }
    if (o.status === 'published') return res.status(400).json({ error: 'This order is already published.' });
    const idx = Number(b.paragraphIndex);
    const srcParas = splitParagraphs(o.content);
    if (Number.isNaN(idx) || idx < 0 || idx >= srcParas.length) {
      return res.status(400).json({ error: 'Invalid paragraph index.' });
    }

    const [tmList, glList] = await Promise.all([
      translationMemory.find().toArray(),
      glossary.find().toArray(),
    ]);

    const pRes = await translateParagraph({
      paragraph: srcParas[idx],
      index: idx,
      sourceCode: o.sourceLanguage || 'en',
      targetCode: b.lang,
      tmList,
      glossary: glList,
    });

    const tr = { ...o.translations[b.lang] };
    tr.paragraphs = Array.isArray(tr.paragraphs) ? [...tr.paragraphs] : [];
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
      glossary: glList,
    });

    await orders.updateOne({ id: o.id }, { $set: { [`translations.${b.lang}`]: tr } });
    await appendAuditLog(req.user, 'PARAGRAPH_RETRIED', `${o.number}:${b.lang}#${idx + 1}`);
    return res.json(await orders.findOne({ id: o.id }));
  }

  if (b.action === 'retranslate' && o.translations?.[b.lang]) {
    if (!hasAnyPermission(req.user, [PERMISSIONS.ORDERS_TRANSLATE, PERMISSIONS.TRANSLATIONS_EDIT])) {
      return res.status(403).json({ error: 'Forbidden: You lack permission to initiate translations.' });
    }
    if (o.status === 'published') return res.status(400).json({ error: 'This order is already published.' });
    if (o.processingStatus === 'failed' || !o.content?.trim()) {
      return res.status(400).json({
        error: 'Document has no valid extracted text. Correct or re-process source text first.',
      });
    }
    const t = await translateFields(o.title, o.content, b.lang, o.sourceLanguage || 'en', {
      preferredProvider: b.provider || null,
    });
    const updates = { [`translations.${b.lang}`]: t };
    if (o.status === 'extracted') updates.status = 'review';
    await orders.updateOne({ id: o.id }, { $set: updates });
    await appendAuditLog(req.user, 'RETRANSLATED', `${o.number}:${b.lang}`);
    return res.json(await orders.findOne({ id: o.id }));
  }

  const t = o.translations?.[b.lang];
  if (o.status === 'published' && (b.action === 'edit' || b.action === 'approve' || b.action === 'reject')) {
    return res.status(400).json({ error: 'This order is already published.' });
  }

  if (b.action === 'edit') {
    if (!hasAnyPermission(req.user, [PERMISSIONS.TRANSLATIONS_EDIT, PERMISSIONS.ORDERS_TRANSLATE])) {
      return res.status(403).json({ error: 'Forbidden: You lack permission to edit translations.' });
    }
    if (!t) return res.status(400).json({ error: 'Unknown language' });

    const glList = await glossary.find().toArray();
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

    const nextTr = {
      ...t,
      title: b.title,
      text: b.text,
      status: 'pending',
      error: null,
      rejectionReason: null,
      editedBy: req.user.name,
      editedById: req.user.id,
      paragraphs: updatedParas,
      quality: analyzeTranslationQuality({
        sourceTitle: o.title,
        sourceContent: o.content,
        translatedTitle: b.title,
        translatedText: b.text,
        sourceCode: o.sourceLanguage || 'en',
        targetCode: b.lang,
        paragraphResults: updatedParas,
        glossary: glList,
      }),
      updatedAt: now,
    };

    await orders.updateOne({ id: o.id }, { $set: { [`translations.${b.lang}`]: nextTr } });
    await appendAuditLog(req.user, 'TRANSLATION_EDITED', `${o.number}:${b.lang}`);
    return res.json(await orders.findOne({ id: o.id }));
  }

  if (b.action === 'approve') {
    if (!hasPermission(req.user, PERMISSIONS.TRANSLATIONS_APPROVE)) {
      return res.status(403).json({
        error: 'Forbidden: Only authorized Translation Reviewers or Super Admins can approve versions.',
      });
    }
    if (!t?.text?.trim()) return res.status(400).json({ error: 'Add a translation before approving.' });

    const now = new Date().toISOString();
    await orders.updateOne(
      { id: o.id },
      {
        $set: {
          [`translations.${b.lang}.status`]: 'approved',
          [`translations.${b.lang}.reviewedBy`]: req.user.name,
          [`translations.${b.lang}.reviewedById`]: req.user.id,
          [`translations.${b.lang}.approvedAt`]: now,
          [`translations.${b.lang}.updatedAt`]: now,
          [`translations.${b.lang}.rejectionReason`]: null,
        },
      }
    );
    const tmAdded = await recordApprovedTranslationMemory(o, b.lang, req.user);
    if (o.status === 'published') {
      await enqueueEmbeddingQueueJob({
        orderId: o.id,
        processingVersion: o.processingVersion || 1,
        forceReindex: true,
        immediateIfInline: true,
      }).catch(() => {});
    }
    await appendAuditLog(req.user, 'TRANSLATION_APPROVED', `${o.number}:${b.lang}`, `TM entries saved: ${tmAdded}`);
    return res.json(await orders.findOne({ id: o.id }));
  }

  if (b.action === 'reject') {
    if (!hasPermission(req.user, PERMISSIONS.TRANSLATIONS_REJECT)) {
      return res.status(403).json({
        error: 'Forbidden: Only authorized Translation Reviewers or Super Admins can reject versions.',
      });
    }
    if (!t) return res.status(400).json({ error: 'Unknown language' });

    const reason = String(b.reason || 'Revision required').trim();
    await orders.updateOne(
      { id: o.id },
      {
        $set: {
          [`translations.${b.lang}.status`]: 'rejected',
          [`translations.${b.lang}.reviewedBy`]: req.user.name,
          [`translations.${b.lang}.reviewedById`]: req.user.id,
          [`translations.${b.lang}.updatedAt`]: new Date().toISOString(),
          [`translations.${b.lang}.rejectionReason`]: reason,
        },
      }
    );
    await purgeOrderChunks(o.id, b.lang).catch(() => {});
    await appendAuditLog(req.user, 'TRANSLATION_REJECTED', `${o.number}:${b.lang}`, reason);
    return res.json(await orders.findOne({ id: o.id }));
  }

  if (b.action === 'mark_approved') {
    const updated = await markOrderApprovedLifecycle({
      orderId: o.id,
      actor: req.user,
      expectedVersion: expectedVer,
    });
    return res.json(updated);
  }

  if (b.action === 'reject_order') {
    const updated = await rejectOrderLifecycle({
      orderId: o.id,
      reason: b.reason || 'Rejected during review',
      actor: req.user,
      expectedVersion: expectedVer,
    });
    return res.json(updated);
  }

  if (b.action === 'schedule_publish' || b.action === 'reschedule_publish') {
    const out = await runWithIdempotency({
      idempotencyKey,
      scope: `order:${b.action}`,
      orderId: o.id,
      actorId: req.user.id,
      requestPayload: { action: b.action, publishAt: b.publishAt, changeSummary: b.changeSummary },
      execute: async () => {
        const resSched = await scheduleOrderPublication({
          orderId: o.id,
          publishAt: b.publishAt,
          actor: req.user,
          expectedVersion: expectedVer,
          changeSummary: b.changeSummary,
          reschedule: b.action === 'reschedule_publish',
        });
        return { statusCode: 202, body: { ...resSched.order, job: resSched.job } };
      },
    });
    return res.status(out.statusCode).json(out.body);
  }

  if (b.action === 'cancel_schedule') {
    const out = await cancelScheduledPublication({
      orderId: o.id,
      actor: req.user,
      expectedVersion: expectedVer,
      reason: b.reason,
    });
    return res.json(out.order);
  }

  if (b.action === 'publish') {
    const out = await runWithIdempotency({
      idempotencyKey,
      scope: 'order:publish',
      orderId: o.id,
      actorId: req.user.id,
      requestPayload: { action: 'publish', changeSummary: b.changeSummary },
      execute: async () => {
        const pub = await publishOrderLifecycle({
          orderId: o.id,
          actor: req.user,
          expectedVersion: expectedVer,
          changeSummary: b.changeSummary,
          onPostPublish: async (orderId, processingVersion) => {
            await enqueueEmbeddingQueueJob({
              orderId,
              processingVersion,
              forceReindex: true,
              immediateIfInline: true,
            });
          },
        });
        return { statusCode: 200, body: { ...pub.order, immutableVersion: pub.version } };
      },
    });
    return res.status(out.statusCode).json(out.body);
  }

  if (b.action === 'amend') {
    const out = await runWithIdempotency({
      idempotencyKey,
      scope: 'order:amend',
      orderId: o.id,
      actorId: req.user.id,
      requestPayload: {
        title: b.title,
        content: b.content,
        changeSummary: b.changeSummary,
        translationsPatch: b.translationsPatch,
      },
      execute: async () => {
        const amended = await amendPublishedOrderLifecycle({
          orderId: o.id,
          actor: req.user,
          title: b.title,
          content: b.content,
          translations: b.translationsPatch,
          changeSummary: b.changeSummary,
          expectedVersion: expectedVer,
          onPostPublish: async (orderId, processingVersion) => {
            await enqueueEmbeddingQueueJob({
              orderId,
              processingVersion,
              forceReindex: true,
              immediateIfInline: true,
            });
          },
        });
        return { statusCode: 200, body: { ...amended.order, immutableVersion: amended.version } };
      },
    });
    return res.status(out.statusCode).json(out.body);
  }

  if (b.action === 'supersede') {
    const out = await runWithIdempotency({
      idempotencyKey,
      scope: 'order:supersede',
      orderId: o.id,
      actorId: req.user.id,
      requestPayload: {
        supersededByOrderId: b.supersededByOrderId,
        supersededByNumber: b.supersededByNumber,
        reason: b.reason,
      },
      execute: async () => {
        const sup = await supersedeOrderLifecycle({
          orderId: o.id,
          supersededByOrderId: b.supersededByOrderId,
          supersededByNumber: b.supersededByNumber,
          reason: b.reason,
          actor: req.user,
          expectedVersion: expectedVer,
        });
        return { statusCode: 200, body: sup };
      },
    });
    return res.status(out.statusCode).json(out.body);
  }

  if (b.action === 'withdraw') {
    const out = await runWithIdempotency({
      idempotencyKey,
      scope: 'order:withdraw',
      orderId: o.id,
      actorId: req.user.id,
      requestPayload: { reason: b.reason },
      execute: async () => {
        const w = await withdrawOrderLifecycle({
          orderId: o.id,
          reason: b.reason,
          actor: req.user,
          expectedVersion: expectedVer,
          onCancelSchedule: async (orderId) => {
            await cancelScheduledPublication({
              orderId,
              actor: req.user,
              reason: b.reason || 'Withdrawn before scheduled publication',
            });
          },
        });
        return { statusCode: 200, body: w };
      },
    });
    return res.status(out.statusCode).json(out.body);
  }

  if (b.action === 'unpublish') {
    if (!hasAnyPermission(req.user, [PERMISSIONS.ORDERS_UNPUBLISH, PERMISSIONS.ORDERS_PUBLISH])) {
      return res.status(403).json({ error: 'Forbidden: Missing unpublish permission.' });
    }
    const now = new Date().toISOString();
    const updated = await orders.findOneAndUpdate(
      { id: o.id, ...versionMatchClause },
      {
        $set: { status: 'review', lifecycleState: 'UNDER_REVIEW', publishedAt: null, updatedAt: now },
        $inc: { recordVersion: 1 },
        $push: {
          versionHistory: {
            action: 'Unpublished to Review',
            actorName: req.user.name,
            actorRole: req.user.role,
            at: now,
          },
        },
      },
      { returnDocument: 'after' }
    );
    if (!updated) throw new AppError(409, 'CONCURRENT_MODIFICATION', 'Concurrent modification occurred.');
    await purgeOrderChunks(o.id).catch(() => {});
    await appendAuditLog(req.user, 'ORDER_UNPUBLISHED', o.number);
    return res.json(updated);
  }

  if (b.action === 'archive') {
    if (!hasAnyPermission(req.user, [PERMISSIONS.ORDERS_UNPUBLISH, PERMISSIONS.ORDERS_PUBLISH])) {
      return res.status(403).json({ error: 'Forbidden: Missing archive permission.' });
    }
    const now = new Date().toISOString();
    const updated = await orders.findOneAndUpdate(
      { id: o.id, ...versionMatchClause },
      {
        $set: { status: 'archived', lifecycleState: 'ARCHIVED', archivedAt: now, updatedAt: now },
        $inc: { recordVersion: 1 },
        $push: {
          versionHistory: {
            action: 'Archived Document',
            actorName: req.user.name,
            actorRole: req.user.role,
            at: now,
          },
        },
      },
      { returnDocument: 'after' }
    );
    if (!updated) throw new AppError(409, 'CONCURRENT_MODIFICATION', 'Concurrent modification occurred.');
    await purgeOrderChunks(o.id).catch(() => {});
    await appendAuditLog(req.user, 'ORDER_ARCHIVED', o.number);
    return res.json(updated);
  }

  if (b.action === 'restore') {
    if (!hasAnyPermission(req.user, [PERMISSIONS.ORDERS_PUBLISH, PERMISSIONS.ORDERS_CREATE])) {
      return res.status(403).json({ error: 'Forbidden: Missing restore permission.' });
    }
    const now = new Date().toISOString();
    const updated = await orders.findOneAndUpdate(
      { id: o.id, ...versionMatchClause },
      {
        $set: { status: 'review', lifecycleState: 'UNDER_REVIEW', archivedAt: null, updatedAt: now },
        $inc: { recordVersion: 1 },
        $push: {
          versionHistory: {
            action: 'Restored from Archive to Review',
            actorName: req.user.name,
            actorRole: req.user.role,
            at: now,
          },
        },
      },
      { returnDocument: 'after' }
    );
    if (!updated) throw new AppError(409, 'CONCURRENT_MODIFICATION', 'Concurrent modification occurred.');
    await appendAuditLog(req.user, 'ORDER_RESTORED', o.number);
    return res.json(updated);
  }

  if (b.action === 'submit_draft') {
    if (!hasAnyPermission(req.user, [PERMISSIONS.ORDERS_CREATE, PERMISSIONS.ORDERS_TRANSLATE])) {
      return res.status(403).json({ error: 'Forbidden: Cannot submit draft.' });
    }
    if (o.status !== 'draft') {
      return res.status(400).json({ error: 'Only draft orders can be submitted.' });
    }
    const now = new Date().toISOString();
    const updated = await orders.findOneAndUpdate(
      { id: o.id, status: 'draft', ...versionMatchClause },
      {
        $set: { status: 'review', lifecycleState: 'UNDER_REVIEW', updatedAt: now },
        $inc: { recordVersion: 1 },
        $push: {
          versionHistory: {
            action: 'Draft Submitted for Translation & Review',
            actorName: req.user.name,
            actorRole: req.user.role,
            at: now,
          },
        },
      },
      { returnDocument: 'after' }
    );
    if (!updated) throw new AppError(409, 'CONCURRENT_MODIFICATION', 'Concurrent modification occurred.');
    const job = await enqueueTranslationJob({
      orderId: o.id,
      targetLanguages: o.languages || [],
      actor: req.user,
      preferredProvider: b.provider || null,
    });
    await appendAuditLog(req.user, 'DRAFT_SUBMITTED', o.number);
    return res.status(202).json({ ...updated, job });
  }

  return res.status(400).json({ error: 'Unknown action' });
}

export async function getOrderVersionsHandler(req, res) {
  const { orders } = await getCollections();
  const o = await orders.findOne({ id: req.params.id });
  if (!o) return res.status(404).json({ error: 'Order not found' });
  if (!canAccessOrder(req.user, o)) {
    return res.status(403).json({ error: 'Forbidden' });
  }
  const versions = await listOrderVersions(o.id);
  return res.json({ orderId: o.id, currentVersionNumber: o.currentVersionNumber || versions[0]?.versionNumber || 0, versions });
}

export async function getOrderVersionDetailHandler(req, res) {
  const { orders } = await getCollections();
  const o = await orders.findOne({ id: req.params.id });
  if (!o) return res.status(404).json({ error: 'Order not found' });
  if (!canAccessOrder(req.user, o)) {
    return res.status(403).json({ error: 'Forbidden' });
  }
  const snap = await getOrderVersionSnapshot(o.id, Number(req.params.versionNumber));
  if (!snap) return res.status(404).json({ error: 'Immutable version snapshot not found' });
  return res.json(snap);
}

export async function scheduleOrderHandler(req, res) {
  const b = req.validated?.body || req.body || {};
  const { orders } = await getCollections();
  const o = await orders.findOne({ id: req.params.id });
  if (!o) return res.status(404).json({ error: 'Order not found' });
  if (!canAccessOrder(req.user, o)) return res.status(403).json({ error: 'Forbidden' });

  const idempotencyKey = req.headers['idempotency-key'] || b.idempotencyKey || null;
  const out = await runWithIdempotency({
    idempotencyKey,
    scope: 'order:schedule',
    orderId: o.id,
    actorId: req.user.id,
    requestPayload: b,
    execute: async () => {
      const sched = await scheduleOrderPublication({
        orderId: o.id,
        publishAt: b.publishAt,
        actor: req.user,
        expectedVersion: b.expectedVersion,
        changeSummary: b.changeSummary,
        reschedule: Boolean(b.reschedule),
      });
      return { statusCode: 202, body: { ...sched.order, job: sched.job } };
    },
  });
  return res.status(out.statusCode).json(out.body);
}

export async function cancelScheduleOrderHandler(req, res) {
  const { orders } = await getCollections();
  const o = await orders.findOne({ id: req.params.id });
  if (!o) return res.status(404).json({ error: 'Order not found' });
  if (!canAccessOrder(req.user, o)) return res.status(403).json({ error: 'Forbidden' });

  const expectedVer = req.query?.expectedVersion ? Number(req.query.expectedVersion) : null;
  const out = await cancelScheduledPublication({
    orderId: o.id,
    actor: req.user,
    expectedVersion: expectedVer,
    reason: req.body?.reason,
  });
  return res.json(out.order);
}
