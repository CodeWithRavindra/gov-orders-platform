import crypto from 'crypto';
import { LANGS } from '../config/constants.js';
import { env } from '../config/env.js';
import { appendAuditLog, getCollections } from '../models/collections.js';
import { fileMetadataSchema } from '../schemas/commonSchemas.js';
import {
  enqueueDocumentProcessingJob,
  enqueueEmbeddingQueueJob,
} from '../queues/queueManager.js';
import { QUEUE_NAMES } from '../queues/constants.js';
import { makeJobId } from '../queues/jobHandlers.js';
import { PERMISSIONS, ROLES, canAccessOrder, hasPermission } from '../services/rbacService.js';
import {
  findDuplicateBySha256,
  sanitizeFilename,
  saveOriginalToGridFS,
  streamOriginalFromGridFS,
  validateUploadedFile,
} from '../services/gridfsService.js';
import { processDocumentBuffer } from '../services/docProcessorService.js';
import { detectSourceLanguage, translateFields } from '../services/translateService.js';
import { enqueueTranslationJob } from '../services/translationJobsService.js';

function parseArrayField(val) {
  if (!val) return [];
  if (Array.isArray(val)) return val;
  const str = String(val).trim();
  if (!str) return [];
  try {
    const parsed = JSON.parse(str);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return str
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }
}

export async function checkDuplicate(req, res) {
  if (!hasPermission(req.user, PERMISSIONS.DOCUMENTS_UPLOAD)) {
    return res.status(403).json({ error: 'Forbidden' });
  }

  const sha256 = String(req.body?.sha256 || '').trim().toLowerCase();
  if (!sha256) return res.json({ duplicate: null });

  const match = await findDuplicateBySha256(sha256);
  if (!match) return res.json({ duplicate: null });

  const canViewMeta = canAccessOrder(req.user, match) || match.status === 'published';
  return res.json({
    duplicate: canViewMeta
      ? { id: match.id, number: match.number, title: match.title, sha256, restricted: false }
      : { id: null, number: null, title: 'Existing document in another department', sha256, restricted: true },
  });
}

export async function uploadDocument(req, res) {
  if (!hasPermission(req.user, PERMISSIONS.DOCUMENTS_UPLOAD)) {
    return res.status(403).json({
      error: 'Forbidden: Only Government Officials and Super Administrators can upload documents.',
    });
  }

  const file = req.file;
  if (!file || !file.buffer) {
    return res.status(400).json({
      error: 'A valid document file (PDF, DOCX, TXT, or MD) is required.',
    });
  }

  const metaValidation = fileMetadataSchema.safeParse({
    originalname: file.originalname,
    mimetype: file.mimetype,
    size: file.size,
  });
  if (!metaValidation.success) {
    return res.status(400).json({
      error: metaValidation.error.issues[0]?.message || 'Invalid file metadata.',
    });
  }

  const body = req.body || {};
  const number = String(body.number || '').trim();
  const title = String(body.title || '').trim() || file.originalname.replace(/\.\w+$/, '');
  const description = String(body.description || '').trim();
  const rawDept = String(body.department || '').trim();
  const category = String(body.category || 'Order').trim() || 'Order';
  const issueDate = String(body.issueDate || '').trim();
  const effectiveDate = String(body.effectiveDate || '').trim();
  const requestedSource = String(body.sourceLanguage || 'auto').trim() || 'auto';
  const states = parseArrayField(body.states);
  const languages = parseArrayField(body.languages);
  const autoTranslate = String(body.autoTranslate ?? 'true') !== 'false';
  const asyncTranslation = String(body.asyncTranslation ?? 'auto');
  const asyncProcessing = String(
    body.asyncProcessing ?? (env.queueMode === 'bullmq' ? 'true' : 'false')
  );
  const shouldQueueProcessing = asyncProcessing === 'true';

  const department =
    req.user.role === ROLES.GOVERNMENT_OFFICIAL && req.user.dept
      ? req.user.dept
      : rawDept || req.user.dept || 'General Administration';

  if (!number || !title || !states.length || !languages.length) {
    return res.status(400).json({
      error: 'Order number, title, at least one target state, and at least one target language are required.',
    });
  }

  const validLangSet = new Set(Object.keys(LANGS));
  const invalidLang = languages.find((l) => !validLangSet.has(String(l)));
  if (invalidLang) {
    return res.status(400).json({
      error: `Invalid target language code "${invalidLang}".`,
    });
  }

  const validation = await validateUploadedFile(file.buffer, file.originalname, file.mimetype);
  if (!validation.ok) {
    return res.status(validation.status || 400).json({ error: validation.error });
  }

  const duplicate = await findDuplicateBySha256(validation.sha256);
  if (duplicate) {
    const canViewDup = canAccessOrder(req.user, duplicate) || duplicate.status === 'published';
    return res.status(409).json({
      error: canViewDup
        ? `Duplicate document detected (SHA-256 matches existing order ${duplicate.number}).`
        : 'Duplicate document detected (SHA-256 matches an existing restricted repository record).',
      duplicateOf: canViewDup
        ? {
            id: duplicate.id,
            number: duplicate.number,
            title: duplicate.title,
            sha256: validation.sha256,
          }
        : {
            id: null,
            number: null,
            title: 'Restricted',
            sha256: validation.sha256,
            restricted: true,
          },
    });
  }

  // Persist binary file to MongoDB GridFS
  const stored = await saveOriginalToGridFS(file.buffer, {
    originalName: validation.safeName,
    ext: validation.ext,
    mimeType: validation.mimeType,
    sha256: validation.sha256,
    uploadedById: req.user.id,
  });

  const now = new Date().toISOString();

  // Asynchronous BullMQ / worker pipeline path (returns jobId immediately)
  if (shouldQueueProcessing) {
    const translations = {};
    for (const l of languages) {
      translations[l] = {
        sourceTitle: title,
        sourceText: '',
        sourceLanguage: requestedSource === 'auto' ? 'en' : requestedSource,
        title: '',
        text: '',
        status: 'pending',
        provider: autoTranslate ? 'Queued' : 'Pending',
        engine: autoTranslate ? 'Queued' : 'Pending',
        model: 'bullmq-worker',
        paragraphs: [],
        error: null,
        createdAt: now,
        updatedAt: now,
      };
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
      requestedSourceLanguage: requestedSource,
      sourceLanguage: requestedSource === 'auto' ? 'en' : requestedSource,
      detectedSourceLanguage: null,
      content: '',
      states,
      languages,
      status: 'processing',
      lifecycleState: 'PROCESSING',
      recordVersion: 1,
      currentVersionNumber: 0,
      currentVersionId: null,
      publishedSha256: null,
      processingStatus: 'queued',
      processingVersion: 1,
      processingError: null,
      file: {
        originalName: validation.safeName,
        storedName: stored.storedName,
        gridfsId: stored.gridfsId,
        bucket: stored.bucket,
        mimeType: validation.mimeType,
        ext: validation.ext,
        size: validation.size,
        sha256: validation.sha256,
        uploadedAt: now,
        extractionMethod: 'queued',
        isScanned: false,
        pageCount: 0,
        wordCount: 0,
        ocrConfidence: null,
      },
      translations,
      versionHistory: [
        {
          action: 'Uploaded to GridFS & Queued for Processing',
          actorName: req.user.name,
          actorRole: req.user.role,
          at: now,
        },
      ],
      createdBy: req.user.name,
      createdById: req.user.id,
      assignedReviewerId: null,
      assignedReviewerName: null,
      publicationRequested: false,
      lastJobId: null,
      lastProcessingJobId: null,
      createdAt: now,
      updatedAt: now,
      publishedAt: null,
    };

    const { orders } = await getCollections();
    await orders.insertOne(order);
    await appendAuditLog(
      req.user,
      'DOCUMENT_UPLOADED_QUEUED',
      order.number,
      `${validation.safeName} (GridFS:${stored.gridfsId}, queue:${env.queueMode})`
    );

    const procJob = await enqueueDocumentProcessingJob({
      orderId: order.id,
      orderNumber: order.number,
      processingVersion: 1,
      autoTranslate,
      actor: req.user,
    });
    order.lastProcessingJobId = procJob.id;
    return res.status(202).json({ ...order, jobId: procJob.id, job: procJob, processingJob: procJob });
  }

  // Synchronous extraction path (default when Redis/BullMQ is not active)
  const proc = await processDocumentBuffer(file.buffer, validation.ext);
  const detected = detectSourceLanguage(`${title}\n\n${proc.text || ''}`);
  const sourceLanguage = requestedSource === 'auto' ? detected.code : requestedSource;

  const shouldRunBackground =
    proc.ok &&
    autoTranslate &&
    asyncTranslation !== 'false';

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

  const syncProcJobId = makeJobId('proc');
  const order = {
    id: crypto.randomUUID().slice(0, 8),
    number,
    title,
    description,
    department,
    category,
    issueDate,
    effectiveDate,
    requestedSourceLanguage: requestedSource,
    sourceLanguage,
    detectedSourceLanguage: detected,
    content: proc.ok ? proc.text : proc.text || '',
    states,
    languages,
    status: proc.ok ? (autoTranslate ? 'review' : 'extracted') : 'extraction_failed',
    lifecycleState: proc.ok ? (autoTranslate ? 'UNDER_REVIEW' : 'TRANSLATION_PENDING') : 'FAILED',
    recordVersion: 1,
    currentVersionNumber: 0,
    currentVersionId: null,
    publishedSha256: null,
    processingStatus: proc.ok ? 'processed' : 'failed',
    processingVersion: 1,
    processingError: proc.ok ? null : proc.error || 'Document text extraction failed.',
    file: {
      originalName: validation.safeName,
      storedName: stored.storedName,
      gridfsId: stored.gridfsId,
      bucket: stored.bucket,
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
    createdBy: req.user.name,
    createdById: req.user.id,
    assignedReviewerId: null,
    assignedReviewerName: null,
    publicationRequested: false,
    lastJobId: null,
    lastProcessingJobId: syncProcJobId,
    createdAt: now,
    updatedAt: now,
    publishedAt: null,
  };

  const { orders, jobs } = await getCollections();
  await orders.insertOne(order);
  await jobs.insertOne({
    id: syncProcJobId,
    queue: QUEUE_NAMES.DOCUMENT_PROCESSING,
    bullJobId: null,
    idempotencyKey: `${QUEUE_NAMES.DOCUMENT_PROCESSING}:${order.id}:v1`,
    orderId: order.id,
    orderNumber: order.number,
    processingVersion: 1,
    status: proc.ok ? 'completed' : 'failed',
    stage: proc.ok ? (autoTranslate ? 'translating' : 'completed') : 'failed',
    progress: {
      percent: 100,
      stepLabel: proc.ok ? 'Text extraction completed' : proc.error || 'Extraction failed',
      ocrUsed: Boolean(proc.isScanned),
    },
    attemptsMade: 1,
    maxAttempts: 3,
    payload: { force: false, autoTranslate },
    error: proc.ok ? null : proc.error || 'Extraction failed',
    failureHistory: [],
    createdBy: req.user.name,
    createdById: req.user.id,
    createdAt: now,
    updatedAt: now,
    completedAt: now,
  });

  await appendAuditLog(
    req.user,
    proc.ok ? 'DOCUMENT_UPLOADED' : 'DOCUMENT_PROCESSING_FAILED',
    order.number,
    `${validation.safeName} (GridFS:${stored.gridfsId}, ${proc.method}, src:${sourceLanguage})`
  );

  if (proc.ok) {
    enqueueEmbeddingQueueJob({ orderId: order.id, processingVersion: 1 }).catch(() => {});
  }

  if (shouldRunBackground) {
    const job = await enqueueTranslationJob({
      orderId: order.id,
      targetLanguages: languages,
      actor: req.user,
    });
    order.lastJobId = job.id;
    return res.status(201).json({ ...order, jobId: syncProcJobId, job });
  }

  return res.status(201).json({ ...order, jobId: syncProcJobId });
}

export async function getProtectedDocumentFile(req, res) {
  const { orders } = await getCollections();
  const order = await orders.findOne({ id: req.params.id });
  if (!order) return res.status(404).json({ error: 'Document not found.' });

  if (!canAccessOrder(req.user, order)) {
    return res.status(403).json({
      error: 'Forbidden: You are not authorized to access this document.',
    });
  }

  if (!order.file?.gridfsId && !order.file?.storedName) {
    return res.status(404).json({ error: 'No original uploaded file is attached to this order.' });
  }

  const disposition = req.query?.disposition === 'inline' ? 'inline' : 'attachment';
  const safeName = sanitizeFilename(order.file.originalName);

  const found = await streamOriginalFromGridFS(order.file, res, {
    disposition,
    safeName,
    cacheControl: 'private, no-store',
  });

  if (!found && !res.headersSent) {
    return res.status(404).json({ error: 'Stored original file is missing from MongoDB GridFS.' });
  }
}
