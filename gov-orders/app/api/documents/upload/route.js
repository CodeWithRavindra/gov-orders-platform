import { NextResponse as N } from 'next/server';
import crypto from 'crypto';
import { db } from '@/lib/db';
import { appendAuditLog, requireAuth } from '@/lib/auth';
import { PERMISSIONS, ROLES, hasPermission } from '@/lib/rbac';
import {
  findDuplicateBySha256,
  saveOriginalImmutable,
  validateUploadedFile,
} from '@/lib/storage';
import { processDocumentBuffer } from '@/lib/docProcessor';
import { detectSourceLanguage, translateFields } from '@/lib/translate';
import { enqueueTranslationJob } from '@/lib/translationJobs';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

function parseArrayField(val) {
  if (!val) return [];
  if (Array.isArray(val)) return val;
  const str = String(val).trim();
  if (!str) return [];
  try {
    const parsed = JSON.parse(str);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return str.split(',').map((s) => s.trim()).filter(Boolean);
  }
}

export async function POST(req) {
  const u = requireAuth();
  if (!u) return N.json({ error: 'Authentication required.' }, { status: 401 });

  if (!hasPermission(u, PERMISSIONS.ORDERS_CREATE)) {
    return N.json(
      { error: 'Forbidden: Only Government Officials and Super Administrators can upload documents.' },
      { status: 403 }
    );
  }

  let form;
  try {
    form = await req.formData();
  } catch {
    return N.json({ error: 'Invalid multipart/form-data upload.' }, { status: 400 });
  }

  const file = form.get('file');
  if (!file || typeof file === 'string' || typeof file.arrayBuffer !== 'function') {
    return N.json({ error: 'A valid document file (PDF, DOCX, TXT, or MD) is required.' }, { status: 400 });
  }

  const number = String(form.get('number') || '').trim();
  const title = String(form.get('title') || '').trim() || file.name.replace(/\.\w+$/, '');
  const description = String(form.get('description') || '').trim();
  const rawDept = String(form.get('department') || '').trim();
  const category = String(form.get('category') || 'Order').trim() || 'Order';
  const issueDate = String(form.get('issueDate') || '').trim();
  const effectiveDate = String(form.get('effectiveDate') || '').trim();
  const requestedSource = String(form.get('sourceLanguage') || 'auto').trim() || 'auto';
  const states = parseArrayField(form.get('states'));
  const languages = parseArrayField(form.get('languages'));
  const autoTranslate = String(form.get('autoTranslate') ?? 'true') !== 'false';
  const asyncTranslation = String(form.get('asyncTranslation') ?? 'auto');

  const department =
    u.role === ROLES.GOVERNMENT_OFFICIAL && u.dept ? u.dept : rawDept || u.dept || 'General Administration';

  if (!number || !title || !states.length || !languages.length) {
    return N.json(
      { error: 'Order number, title, at least one target state, and at least one target language are required.' },
      { status: 400 }
    );
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const validation = await validateUploadedFile(buffer, file.name, file.type);
  if (!validation.ok) {
    return N.json({ error: validation.error }, { status: validation.status || 400 });
  }

  const d = db.get();
  const duplicate = findDuplicateBySha256(d.orders, validation.sha256);
  if (duplicate) {
    return N.json(
      {
        error: `Duplicate document detected (SHA-256 matches existing order ${duplicate.number}).`,
        duplicateOf: {
          id: duplicate.id,
          number: duplicate.number,
          title: duplicate.title,
          sha256: validation.sha256,
        },
      },
      { status: 409 }
    );
  }

  const stored = saveOriginalImmutable(buffer, validation.ext);
  const proc = await processDocumentBuffer(buffer, validation.ext);

  const detected = detectSourceLanguage(`${title}\n\n${proc.text || ''}`);
  const sourceLanguage = requestedSource === 'auto' ? detected.code : requestedSource;

  const shouldRunBackground =
    proc.ok &&
    autoTranslate &&
    (asyncTranslation === 'true' ||
      (asyncTranslation !== 'false' && (proc.text.length > 1500 || languages.length > 2)));

  const now = new Date().toISOString();
  const translations = {};
  if (proc.ok && autoTranslate && !shouldRunBackground) {
    await Promise.all(
      languages.map(async (l) => {
        translations[l] = await translateFields(title, proc.text, l, sourceLanguage);
      })
    );
  } else {
    for (const l of languages) {
      translations[l] = {
        sourceTitle: title,
        sourceText: proc.text || '',
        sourceLanguage,
        title: '',
        text: '',
        status: 'pending',
        provider: shouldRunBackground ? 'Queued' : proc.ok ? 'Pending' : 'AwaitingText',
        engine: shouldRunBackground ? 'Queued' : proc.ok ? 'Pending' : 'AwaitingText',
        model: shouldRunBackground ? 'background-job' : null,
        paragraphs: [],
        error: null,
        createdAt: now,
        updatedAt: now,
      };
    }
  }

  const order = {
    id: crypto.randomUUID().slice(0, 8),
    number,
    title,
    description,
    department,
    category,
    issueDate,
    effectiveDate,
    sourceLanguage,
    detectedSourceLanguage: detected,
    content: proc.ok ? proc.text : proc.text || '',
    states,
    languages,
    status: proc.ok ? (autoTranslate ? 'review' : 'extracted') : 'extraction_failed',
    processingStatus: proc.ok ? 'processed' : 'failed',
    processingError: proc.ok ? null : proc.error || 'Document text extraction failed.',
    file: {
      originalName: validation.safeName,
      storedName: stored.storedName,
      mimeType: validation.mimeType,
      ext: validation.ext,
      size: validation.size,
      sha256: validation.sha256,
      uploadedAt: now,
      extractionMethod: proc.method,
      isScanned: Boolean(proc.isScanned),
      pageCount: proc.pageCount,
      wordCount: proc.wordCount,
      ocrConfidence: proc.ocrConfidence ?? null,
    },
    translations,
    createdBy: u.name,
    createdById: u.id,
    assignedReviewerId: null,
    assignedReviewerName: null,
    publicationRequested: false,
    lastJobId: null,
    createdAt: now,
    publishedAt: null,
  };

  const fresh = db.get();
  fresh.orders.push(order);
  appendAuditLog(
    fresh,
    u,
    proc.ok ? 'DOCUMENT_UPLOADED' : 'DOCUMENT_PROCESSING_FAILED',
    order.number,
    `${validation.safeName} (${proc.method}, src:${sourceLanguage})`
  );
  db.save(fresh);

  if (shouldRunBackground) {
    const job = enqueueTranslationJob({
      orderId: order.id,
      targetLanguages: languages,
      actor: u,
    });
    order.lastJobId = job.id;
    return N.json({ ...order, job }, { status: 201 });
  }

  return N.json(order, { status: 201 });
}
