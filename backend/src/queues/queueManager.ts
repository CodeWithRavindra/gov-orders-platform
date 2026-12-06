import { Queue } from 'bullmq';
import { env } from '../config/env.js';
import { createRedisConnection, subscribeToJobEvents } from '../config/redis.js';
import { appendAuditLog, getCollections } from '../models/collections.js';
import { emitJobProgress } from '../services/eventService.js';
import { canAccessOrder, PERMISSIONS, ROLES, hasAnyPermission } from '../services/rbacService.js';
import { splitParagraphs } from '../services/translationQualityService.js';
import { AppError } from '../errors/AppError.js';
import {
  assertExpectedVersion,
  assertPublishAuthorized,
  assertValidTransition,
  checkAllTranslationsApproved,
  resolveLifecycleState,
} from '../services/lifecycleService.js';
import {
  CANCELLABLE_JOB_STATUSES,
  DEFAULT_BULLMQ_JOB_OPTIONS,
  QUEUE_NAMES,
  RETRYABLE_JOB_STATUSES,
  SCHEDULED_PUBLISHING_QUEUE,
  type QueueName,
} from './constants.js';
import {
  handleDocumentProcessingJob,
  handleEmbeddingJob,
  handleNotificationsJob,
  handleScheduledPublishingJob,
  handleTranslationQueueJob,
  makeJobId,
  markJobFinalFailure,
  recordJobFailureAttempt,
} from './jobHandlers.js';

const g = globalThis as typeof globalThis & {
  __bullQueues?: Partial<Record<QueueName, Queue>>;
  __queueEventsSubscribed?: boolean;
  __scheduledTimers?: Map<string, ReturnType<typeof setTimeout>>;
};

export function initQueueEventBridge() {
  if (g.__queueEventsSubscribed || !env.redisUrl) return;
  g.__queueEventsSubscribed = true;
  subscribeToJobEvents((payload) => {
    emitJobProgress(payload);
  });
}

function getBullQueue(name: QueueName): Queue | null {
  if (env.queueMode !== 'bullmq' || !env.redisUrl) return null;
  if (!g.__bullQueues) g.__bullQueues = {};
  if (!g.__bullQueues[name]) {
    const conn = createRedisConnection(`queue:${name}`);
    if (!conn) return null;
    g.__bullQueues[name] = new Queue(name, {
      connection: conn,
      defaultJobOptions: DEFAULT_BULLMQ_JOB_OPTIONS,
    });
  }
  return g.__bullQueues[name] ?? null;
}

export async function closeAllQueues(): Promise<void> {
  if (!g.__bullQueues) return;
  const list = Object.values(g.__bullQueues).filter(Boolean) as Queue[];
  g.__bullQueues = undefined;
  await Promise.all(
    list.map(async (q) => {
      try {
        await q.close();
      } catch {}
    })
  );
}

async function runInlineDocumentChain(job: Record<string, unknown>) {
  try {
    await handleDocumentProcessingJob(
      {
        jobId: String(job.id),
        orderId: String(job.orderId),
        processingVersion: Number(job.processingVersion || 1),
        force: Boolean((job.payload as Record<string, unknown>)?.force),
        autoTranslate: (job.payload as Record<string, unknown>)?.autoTranslate !== false,
        preferredProvider: ((job.payload as Record<string, unknown>)?.preferredProvider as string) || null,
      },
      {
        enqueueTranslation: async (args) =>
          enqueueTranslationQueueJob({
            orderId: args.orderId,
            processingVersion: args.processingVersion,
            targetLanguages: args.targetLanguages,
            preferredProvider: args.preferredProvider || null,
            actor: args.actor || null,
          }),
        enqueueEmbedding: async (args) =>
          enqueueEmbeddingQueueJob({
            orderId: args.orderId,
            processingVersion: args.processingVersion,
          }),
      }
    );
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Document processing failed';
    await recordJobFailureAttempt(String(job.id), msg, 1);
    await markJobFinalFailure(String(job.id), msg, 1);
  }
}

async function runInlineTranslationChain(job: Record<string, unknown>) {
  const payload = (job.payload || {}) as Record<string, unknown>;
  try {
    await handleTranslationQueueJob(
      {
        jobId: String(job.id),
        legacyTranslationJobId: String(payload.legacyTranslationJobId || job.id),
        orderId: String(job.orderId),
        processingVersion: Number(job.processingVersion || 1),
        targetLanguages: Array.isArray(payload.targetLanguages) ? payload.targetLanguages.map(String) : [],
        onlyFailed: Boolean(payload.onlyFailed),
        preferredProvider: (payload.preferredProvider as string) || null,
      },
      {
        enqueueNotifications: async (args) => enqueueNotificationsQueueJob(args),
      }
    );
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Translation failed';
    await recordJobFailureAttempt(String(job.id), msg, 1);
    await markJobFinalFailure(String(job.id), msg, 1);
  }
}

export async function enqueueDocumentProcessingJob({
  orderId,
  orderNumber,
  processingVersion = 1,
  force = false,
  autoTranslate = true,
  preferredProvider = null,
  actor = null,
}: {
  orderId: string;
  orderNumber?: string;
  processingVersion?: number;
  force?: boolean;
  autoTranslate?: boolean;
  preferredProvider?: string | null;
  actor?: { id?: string | null; name?: string } | null;
}) {
  const { orders, jobs } = await getCollections();
  const order = await orders.findOne({ id: orderId });
  if (!order) throw new Error('Order not found for document processing job.');

  const ver = Number(processingVersion || order.processingVersion || 1);
  const idempotencyKey = `${QUEUE_NAMES.DOCUMENT_PROCESSING}:${order.id}:v${ver}${force ? `:${Date.now()}` : ''}`;

  if (!force) {
    const existing = await jobs.findOne({
      idempotencyKey,
      status: { $in: ['queued', 'running'] },
    });
    if (existing) {
      return existing;
    }
  }

  const now = new Date().toISOString();
  const bullJobId = force ? `${QUEUE_NAMES.DOCUMENT_PROCESSING}_${order.id}_v${ver}_${Date.now()}` : `${QUEUE_NAMES.DOCUMENT_PROCESSING}_${order.id}_v${ver}`;
  const job = {
    id: makeJobId('proc'),
    queue: QUEUE_NAMES.DOCUMENT_PROCESSING,
    bullJobId,
    idempotencyKey,
    orderId: order.id,
    orderNumber: orderNumber || order.number,
    processingVersion: ver,
    status: 'queued',
    stage: 'uploaded',
    progress: {
      percent: 5,
      stepLabel: 'Document uploaded and queued for processing',
      ocrUsed: false,
    },
    attemptsMade: 0,
    maxAttempts: DEFAULT_BULLMQ_JOB_OPTIONS.attempts,
    payload: { force, autoTranslate, preferredProvider },
    error: null,
    failureHistory: [],
    createdBy: actor?.name || 'System',
    createdById: actor?.id || null,
    createdAt: now,
    updatedAt: now,
    completedAt: null,
  };

  await jobs.insertOne(job);
  await orders.updateOne({ id: order.id }, { $set: { lastProcessingJobId: job.id } });

  const q = getBullQueue(QUEUE_NAMES.DOCUMENT_PROCESSING);
  if (q) {
    await q.add(
      QUEUE_NAMES.DOCUMENT_PROCESSING,
      {
        jobId: job.id,
        orderId: order.id,
        processingVersion: ver,
        force,
        autoTranslate,
        preferredProvider,
      },
      { jobId: bullJobId }
    );
  } else {
    setTimeout(() => {
      runInlineDocumentChain(job).catch(() => {});
    }, 15);
  }

  return job;
}

export async function enqueueTranslationQueueJob({
  orderId,
  processingVersion = 1,
  targetLanguages = [],
  onlyFailed = false,
  preferredProvider = null,
  actor = null,
}: {
  orderId: string;
  processingVersion?: number;
  targetLanguages?: string[];
  onlyFailed?: boolean;
  preferredProvider?: string | null;
  actor?: { id?: string | null; name?: string } | null;
}) {
  const { orders, jobs, translationJobs } = await getCollections();
  const order = await orders.findOne({ id: orderId });
  if (!order) throw new Error('Order not found for translation job');

  const langs = targetLanguages.length ? targetLanguages : order.languages || [];
  const srcParas = splitParagraphs(order.content);
  const paraCount = Math.max(1, srcParas.length);
  const ver = Number(processingVersion || order.processingVersion || 1);
  const now = new Date().toISOString();

  const perLanguage: Record<string, unknown> = {};
  for (const l of langs) {
    perLanguage[l] = {
      status: 'queued',
      completedParagraphs: 0,
      totalParagraphs: paraCount,
      provider: null,
      model: null,
      error: null,
      startedAt: null,
      completedAt: null,
    };
  }

  const jobId = makeJobId('job');
  const legacyJob = {
    id: jobId,
    orderId: order.id,
    orderNumber: order.number,
    sourceLanguage: order.sourceLanguage || 'en',
    targetLanguages: langs,
    onlyFailed: Boolean(onlyFailed),
    preferredProvider: preferredProvider || null,
    status: 'queued',
    progress: {
      totalUnits: langs.length * paraCount,
      completedUnits: 0,
      failedUnits: 0,
      percent: 0,
    },
    perLanguage,
    error: null,
    createdBy: actor?.name || 'System',
    createdById: actor?.id || null,
    createdAt: now,
    updatedAt: now,
    completedAt: null,
  };

  await translationJobs.insertOne(legacyJob);

  const bullJobId = `${QUEUE_NAMES.TRANSLATION}_${order.id}_v${ver}_${jobId}`;
  const unifiedJob = {
    id: jobId,
    queue: QUEUE_NAMES.TRANSLATION,
    bullJobId,
    idempotencyKey: `${QUEUE_NAMES.TRANSLATION}:${order.id}:v${ver}:${jobId}`,
    orderId: order.id,
    orderNumber: order.number,
    processingVersion: ver,
    status: 'queued',
    stage: 'translating',
    progress: {
      percent: 0,
      stepLabel: `Queued translation (${langs.length} language(s))`,
      totalUnits: langs.length * paraCount,
      completedUnits: 0,
      failedUnits: 0,
    },
    attemptsMade: 0,
    maxAttempts: DEFAULT_BULLMQ_JOB_OPTIONS.attempts,
    payload: {
      legacyTranslationJobId: jobId,
      targetLanguages: langs,
      onlyFailed: Boolean(onlyFailed),
      preferredProvider: preferredProvider || null,
    },
    error: null,
    failureHistory: [],
    createdBy: actor?.name || 'System',
    createdById: actor?.id || null,
    createdAt: now,
    updatedAt: now,
    completedAt: null,
  };

  await jobs.insertOne(unifiedJob);
  await orders.updateOne({ id: order.id }, { $set: { lastJobId: jobId } });

  const q = getBullQueue(QUEUE_NAMES.TRANSLATION);
  if (q) {
    await q.add(
      QUEUE_NAMES.TRANSLATION,
      {
        jobId,
        legacyTranslationJobId: jobId,
        orderId: order.id,
        processingVersion: ver,
        targetLanguages: langs,
        onlyFailed: Boolean(onlyFailed),
        preferredProvider: preferredProvider || null,
      },
      { jobId: bullJobId }
    );
  } else {
    setTimeout(() => {
      runInlineTranslationChain(unifiedJob).catch(() => {});
    }, 15);
  }

  return legacyJob;
}

export async function enqueueEmbeddingQueueJob({
  orderId,
  processingVersion = 1,
  forceReindex = false,
  immediateIfInline = false,
}: {
  orderId: string;
  processingVersion?: number;
  forceReindex?: boolean;
  immediateIfInline?: boolean;
}) {
  const { orders, jobs } = await getCollections();
  const order = await orders.findOne({ id: orderId });
  if (!order) return null;

  const ver = Number(processingVersion || order.processingVersion || 1);
  const idempotencyKey = `${QUEUE_NAMES.EMBEDDING}:${order.id}:v${ver}`;
  if (!forceReindex) {
    const existing = await jobs.findOne({ idempotencyKey, status: { $in: ['queued', 'running'] } });
    if (existing) return existing;
  }

  const now = new Date().toISOString();
  const jobId = makeJobId('emb');
  const bullJobId = forceReindex
    ? `${QUEUE_NAMES.EMBEDDING}_${order.id}_v${ver}_${jobId}`
    : `${QUEUE_NAMES.EMBEDDING}_${order.id}_v${ver}`;
  const job = {
    id: jobId,
    queue: QUEUE_NAMES.EMBEDDING,
    bullJobId,
    idempotencyKey,
    orderId: order.id,
    orderNumber: order.number,
    processingVersion: ver,
    status: 'queued',
    stage: 'embedding',
    progress: { percent: 0, stepLabel: 'Queued for RAG chunk & vector indexing' },
    attemptsMade: 0,
    maxAttempts: DEFAULT_BULLMQ_JOB_OPTIONS.attempts,
    payload: { forceReindex: Boolean(forceReindex) },
    error: null,
    failureHistory: [],
    createdBy: 'System',
    createdById: null,
    createdAt: now,
    updatedAt: now,
    completedAt: null,
  };

  await jobs.insertOne(job);
  const q = getBullQueue(QUEUE_NAMES.EMBEDDING);
  if (q) {
    await q.add(QUEUE_NAMES.EMBEDDING, { jobId, orderId: order.id, processingVersion: ver }, { jobId: bullJobId });
  } else if (immediateIfInline) {
    await handleEmbeddingJob({ jobId, orderId: order.id, processingVersion: ver }).catch(() => {});
  } else {
    setTimeout(() => {
      handleEmbeddingJob({ jobId, orderId: order.id, processingVersion: ver }).catch(() => {});
    }, 15);
  }
  return job;
}

export async function enqueueNotificationsQueueJob({
  orderId,
  processingVersion = 1,
  notificationType,
  message,
}: {
  orderId: string;
  processingVersion?: number;
  notificationType: string;
  message: string;
}) {
  const { orders, jobs } = await getCollections();
  const order = await orders.findOne({ id: orderId });
  if (!order) return null;

  const ver = Number(processingVersion || order.processingVersion || 1);
  const jobId = makeJobId('ntf');
  const bullJobId = `${QUEUE_NAMES.NOTIFICATIONS}_${order.id}_v${ver}_${jobId}`;
  const now = new Date().toISOString();
  const job = {
    id: jobId,
    queue: QUEUE_NAMES.NOTIFICATIONS,
    bullJobId,
    idempotencyKey: `${QUEUE_NAMES.NOTIFICATIONS}:${order.id}:v${ver}:${notificationType}:${jobId}`,
    orderId: order.id,
    orderNumber: order.number,
    processingVersion: ver,
    status: 'queued',
    stage: 'notifying',
    progress: { percent: 0, stepLabel: 'Queued reviewer notification' },
    attemptsMade: 0,
    maxAttempts: DEFAULT_BULLMQ_JOB_OPTIONS.attempts,
    payload: { notificationType, message },
    error: null,
    failureHistory: [],
    createdBy: 'System',
    createdById: null,
    createdAt: now,
    updatedAt: now,
    completedAt: null,
  };

  await jobs.insertOne(job);
  const q = getBullQueue(QUEUE_NAMES.NOTIFICATIONS);
  if (q) {
    await q.add(
      QUEUE_NAMES.NOTIFICATIONS,
      { jobId, orderId: order.id, processingVersion: ver, notificationType, message },
      { jobId: bullJobId }
    );
  } else {
    setTimeout(() => {
      handleNotificationsJob({ jobId, orderId: order.id, processingVersion: ver, notificationType, message }).catch(() => {});
    }, 15);
  }
  return job;
}

export async function retryJobById(jobId: string, actor: { id: string; name: string; email: string; role: string }) {
  const { jobs, orders, translationJobs } = await getCollections();
  const prev = await jobs.findOne({ id: jobId });
  if (!prev) {
    // Fallback to legacy translationJobs if only present there
    const legacy = await translationJobs.findOne({ id: jobId });
    if (!legacy) return { status: 404, error: 'Job not found.' };
    const order = await orders.findOne({ id: legacy.orderId });
    if (!order) return { status: 404, error: 'Associated order not found.' };
    if (!canAccessOrder(actor, order)) return { status: 403, error: 'Forbidden' };
    const retried = await enqueueTranslationQueueJob({
      orderId: order.id,
      processingVersion: Number(order.processingVersion || 1),
      targetLanguages: legacy.targetLanguages || order.languages || [],
      onlyFailed: true,
      preferredProvider: legacy.preferredProvider || null,
      actor,
    });
    return { status: 202, job: retried };
  }

  const order = await orders.findOne({ id: prev.orderId });
  if (!order) return { status: 404, error: 'Associated order not found.' };
  if (!canAccessOrder(actor, order)) return { status: 403, error: 'Forbidden' };
  if (order.status === 'published') return { status: 400, error: 'Cannot retry jobs on a published order.' };
  if (!RETRYABLE_JOB_STATUSES.has(prev.status)) {
    return { status: 400, error: `Only failed, partial_failed, or cancelled jobs can be retried (current: ${prev.status}).` };
  }

  if (prev.queue === QUEUE_NAMES.DOCUMENT_PROCESSING) {
    if (!hasAnyPermission(actor, [PERMISSIONS.ORDERS_CREATE, PERMISSIONS.ORDERS_METADATA_UPDATE])) {
      return { status: 403, error: 'Forbidden' };
    }
    const nextVersion = Number(order.processingVersion || 1) + 1;
    await orders.updateOne({ id: order.id }, { $set: { processingVersion: nextVersion } });
    const retried = await enqueueDocumentProcessingJob({
      orderId: order.id,
      orderNumber: order.number,
      processingVersion: nextVersion,
      force: true,
      autoTranslate: (prev.payload as Record<string, unknown>)?.autoTranslate !== false,
      preferredProvider: ((prev.payload as Record<string, unknown>)?.preferredProvider as string) || null,
      actor,
    });
    await appendAuditLog(actor, 'DOCUMENT_JOB_RETRIED', order.number, `From ${prev.id} -> ${retried.id}`);
    return { status: 202, job: retried };
  }

  if (prev.queue === QUEUE_NAMES.TRANSLATION) {
    if (!hasAnyPermission(actor, [PERMISSIONS.ORDERS_TRANSLATE, PERMISSIONS.TRANSLATIONS_EDIT])) {
      return { status: 403, error: 'Forbidden' };
    }
    const payload = (prev.payload || {}) as Record<string, unknown>;
    const langs = Array.isArray(payload.targetLanguages) ? payload.targetLanguages.map(String) : order.languages || [];
    const retried = await enqueueTranslationQueueJob({
      orderId: order.id,
      processingVersion: Number(order.processingVersion || 1),
      targetLanguages: langs,
      onlyFailed: true,
      preferredProvider: (payload.preferredProvider as string) || null,
      actor,
    });
    await appendAuditLog(actor, 'TRANSLATION_JOB_RETRIED', order.number, `From ${prev.id} -> ${retried.id}`);
    return { status: 202, job: retried };
  }

  if (prev.queue === QUEUE_NAMES.EMBEDDING) {
    const retried = await enqueueEmbeddingQueueJob({
      orderId: order.id,
      processingVersion: Number(order.processingVersion || 1),
    });
    return { status: 202, job: retried };
  }

  const retried = await enqueueNotificationsQueueJob({
    orderId: order.id,
    processingVersion: Number(order.processingVersion || 1),
    notificationType: String((prev.payload as Record<string, unknown>)?.notificationType || 'reviewer_pending'),
    message: String((prev.payload as Record<string, unknown>)?.message || `Review update for ${order.number}`),
  });
  return { status: 202, job: retried };
}

export async function cancelJobById(jobId: string, actor: { id: string; name: string; email: string; role: string }) {
  const { jobs, orders, translationJobs } = await getCollections();
  const job = await jobs.findOne({ id: jobId });
  if (!job) return { status: 404, error: 'Job not found.' };

  const order = await orders.findOne({ id: job.orderId });
  if (!order) return { status: 404, error: 'Associated order not found.' };
  if (!canAccessOrder(actor, order)) return { status: 403, error: 'Forbidden' };

  if (!CANCELLABLE_JOB_STATUSES.has(job.status)) {
    return {
      status: 400,
      error: `Job "${jobId}" cannot be cancelled because its status is "${job.status}". Only queued jobs can be cancelled safely.`,
    };
  }

  const q = getBullQueue(job.queue as QueueName);
  if (q && job.bullJobId) {
    try {
      const bullJob = await q.getJob(job.bullJobId);
      if (bullJob) {
        const state = await bullJob.getState();
        if (state === 'waiting' || state === 'delayed' || state === 'prioritized') {
          await bullJob.remove();
        }
      }
    } catch {}
  }

  const now = new Date().toISOString();
  await jobs.updateOne(
    { id: jobId },
    {
      $set: {
        status: 'cancelled',
        stage: 'cancelled',
        progress: { percent: 0, stepLabel: `Cancelled by ${actor.name}` },
        updatedAt: now,
        completedAt: now,
      },
    }
  );
  await translationJobs.updateOne(
    { id: jobId },
    { $set: { status: 'cancelled', updatedAt: now, completedAt: now } }
  );
  await appendAuditLog(actor, 'JOB_CANCELLED', order.number, `${job.queue}:${jobId}`);

  return { status: 200, job: await jobs.findOne({ id: jobId }) };
}

export async function listAuthorizedJobs(
  user: { id: string; role: string; dept?: string; name?: string },
  filters: { orderId?: string; queue?: string; status?: string; page?: number; limit?: number }
) {
  if (user.role === ROLES.CITIZEN) {
    return { status: 403, error: 'Forbidden: Citizens cannot access background processing jobs.' };
  }

  const { orders, jobs } = await getCollections();
  const queryFilter: Record<string, unknown> = {};

  if (filters.orderId) {
    const order = await orders.findOne({ id: filters.orderId });
    if (!order) return { status: 404, error: 'Order not found.' };
    if (!canAccessOrder(user, order)) return { status: 403, error: 'Forbidden' };
    queryFilter.orderId = filters.orderId;
  } else if (user.role !== ROLES.SUPER_ADMIN) {
    const orderQuery =
      user.role === ROLES.GOVERNMENT_OFFICIAL
        ? { $or: [{ createdById: user.id }, ...(user.dept ? [{ department: user.dept }] : [])] }
        : { assignedReviewerId: user.id };
    const accessibleIds = (
      await orders.find(orderQuery, { projection: { id: 1 } }).toArray()
    ).map((o: Record<string, unknown>) => String(o.id));
    queryFilter.orderId = { $in: accessibleIds };
  }

  if (filters.queue && filters.queue !== 'all') queryFilter.queue = filters.queue;
  if (filters.status && filters.status !== 'all') queryFilter.status = filters.status;

  const page = Math.max(1, Number(filters.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(filters.limit) || 20));
  const [total, items] = await Promise.all([
    jobs.countDocuments(queryFilter),
    jobs
      .find(queryFilter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .toArray(),
  ]);

  const totalPages = Math.max(1, Math.ceil(total / limit));
  return {
    status: 200,
    items,
    total,
    page: Math.min(page, totalPages),
    limit,
    totalPages,
  };
}

function getScheduledTimerMap() {
  if (!g.__scheduledTimers) g.__scheduledTimers = new Map();
  return g.__scheduledTimers;
}

function clearInlineScheduledTimer(jobId: string | null | undefined) {
  if (!jobId) return;
  const timers = getScheduledTimerMap();
  const t = timers.get(jobId);
  if (t) {
    clearTimeout(t);
    timers.delete(jobId);
  }
}

async function armInlineScheduledTimer(jobData: {
  jobId: string;
  orderId: string;
  actor: { id: string; name: string; email: string; role: string; extraPermissions?: string[] };
  changeSummary?: string;
  scheduledFor?: string;
  delayMs: number;
}) {
  clearInlineScheduledTimer(jobData.jobId);
  const clampedDelay = Math.max(20, Math.min(2_147_483_647, jobData.delayMs));
  const timer = setTimeout(async () => {
    getScheduledTimerMap().delete(jobData.jobId);
    try {
      await handleScheduledPublishingJob(jobData, {
        onPostPublish: async (orderId, processingVersion) => {
          await enqueueEmbeddingQueueJob({
            orderId,
            processingVersion,
            forceReindex: true,
            immediateIfInline: true,
          });
        },
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Scheduled publishing failed';
      await recordJobFailureAttempt(jobData.jobId, msg, 1);
      await markJobFinalFailure(jobData.jobId, msg, 1);
    }
  }, clampedDelay);
  timer.unref?.();
  getScheduledTimerMap().set(jobData.jobId, timer);
}

export async function cancelScheduledPublication(params: {
  orderId: string;
  actor: { id: string; name: string; email: string; role: string; extraPermissions?: string[] };
  expectedVersion?: number | null;
  reason?: string;
}) {
  const { orders, jobs } = await getCollections();
  const order = await orders.findOne({ id: params.orderId });
  if (!order) throw new AppError(404, 'ORDER_NOT_FOUND', 'Order not found.');

  assertPublishAuthorized(params.actor, order);
  assertExpectedVersion(order, params.expectedVersion);

  const currentLifecycle = resolveLifecycleState(order);
  if (currentLifecycle !== 'SCHEDULED') {
    throw new AppError(400, 'NOT_SCHEDULED', `Order is not scheduled (current state: ${currentLifecycle}).`);
  }

  const prevJobId = order.scheduledJobId ? String(order.scheduledJobId) : null;
  clearInlineScheduledTimer(prevJobId);

  const q = getBullQueue(SCHEDULED_PUBLISHING_QUEUE);
  if (q && prevJobId) {
    const prevJobDoc = await jobs.findOne({ id: prevJobId });
    if (prevJobDoc?.bullJobId) {
      try {
        const bJob = await q.getJob(String(prevJobDoc.bullJobId));
        if (bJob) await bJob.remove();
      } catch {}
    }
  }

  const now = new Date().toISOString();
  if (prevJobId) {
    await jobs.updateOne(
      { id: prevJobId, status: { $in: ['queued', 'running'] } },
      {
        $set: {
          status: 'cancelled',
          stage: 'cancelled',
          progress: { percent: 0, stepLabel: `Cancelled by ${params.actor.name}` },
          updatedAt: now,
          completedAt: now,
        },
      }
    );
  }

  const reason = String(params.reason || 'Scheduled publication cancelled').trim();
  const currentRecordVersion = Number(order.recordVersion || 1);
  const rvFilter =
    currentRecordVersion === 1
      ? { $or: [{ recordVersion: 1 }, { recordVersion: { $exists: false } }] }
      : { recordVersion: currentRecordVersion };
  const updated = await orders.findOneAndUpdate(
    { id: order.id, status: 'scheduled', ...rvFilter },
    {
      $set: {
        status: 'review',
        lifecycleState: 'APPROVED',
        scheduledPublishAt: null,
        scheduledJobId: null,
        scheduleStatus: 'cancelled',
        updatedAt: now,
      },
      $inc: { recordVersion: 1 },
      $push: {
        versionHistory: {
          action: `Scheduled Publication Cancelled: ${reason}`,
          actorName: params.actor.name,
          actorRole: params.actor.role,
          at: now,
        } as any,
      },
    },
    { returnDocument: 'after' }
  );

  if (!updated) {
    throw new AppError(409, 'CONCURRENT_MODIFICATION', 'Concurrent modification occurred while cancelling schedule.');
  }

  await appendAuditLog(params.actor, 'ORDER_SCHEDULE_CANCELLED', order.number, reason);
  return { order: updated, cancelledJobId: prevJobId };
}

export async function scheduleOrderPublication(params: {
  orderId: string;
  publishAt: string;
  actor: { id: string; name: string; email: string; role: string; extraPermissions?: string[] };
  expectedVersion?: number | null;
  changeSummary?: string;
  reschedule?: boolean;
}) {
  const targetMs = Date.parse(String(params.publishAt || ''));
  if (!Number.isFinite(targetMs)) {
    throw new AppError(400, 'INVALID_SCHEDULE_TIME', 'Valid ISO-8601 publishAt timestamp is required.');
  }
  if (targetMs < Date.now() - 60_000) {
    throw new AppError(400, 'PAST_SCHEDULE_TIME', 'Scheduled publication timestamp cannot be in the past.');
  }

  const { orders, jobs } = await getCollections();
  const order = await orders.findOne({ id: params.orderId });
  if (!order) throw new AppError(404, 'ORDER_NOT_FOUND', 'Order not found.');

  assertPublishAuthorized(params.actor, order);
  assertExpectedVersion(order, params.expectedVersion);

  const currentLifecycle = resolveLifecycleState(order);
  if (currentLifecycle === 'SCHEDULED') {
    if (!params.reschedule) {
      throw new AppError(409, 'ALREADY_SCHEDULED', 'Order is already scheduled. Cancel or reschedule explicitly.');
    }
    const prevJobId = order.scheduledJobId ? String(order.scheduledJobId) : null;
    clearInlineScheduledTimer(prevJobId);
    if (prevJobId) {
      const prevDoc = await jobs.findOne({ id: prevJobId });
      const q = getBullQueue(SCHEDULED_PUBLISHING_QUEUE);
      if (q && prevDoc?.bullJobId) {
        try {
          const bJob = await q.getJob(String(prevDoc.bullJobId));
          if (bJob) await bJob.remove();
        } catch {}
      }
      await jobs.updateOne(
        { id: prevJobId, status: { $in: ['queued', 'running'] } },
        {
          $set: {
            status: 'cancelled',
            stage: 'cancelled',
            progress: { percent: 0, stepLabel: 'Superseded by rescheduled time' },
            updatedAt: new Date().toISOString(),
            completedAt: new Date().toISOString(),
          },
        }
      );
    }
  } else {
    assertValidTransition(currentLifecycle, 'SCHEDULED');
  }

  checkAllTranslationsApproved(order);

  const now = new Date().toISOString();
  const targetIso = new Date(targetMs).toISOString();
  const delayMs = Math.max(0, targetMs - Date.now());
  const jobId = makeJobId('sched');
  const bullJobId = `${SCHEDULED_PUBLISHING_QUEUE}_${order.id}_${jobId}`;
  const currentRecordVersion = Number(order.recordVersion || 1);
  const rvFilter =
    currentRecordVersion === 1
      ? { $or: [{ recordVersion: 1 }, { recordVersion: { $exists: false } }] }
      : { recordVersion: currentRecordVersion };

  const updated = await orders.findOneAndUpdate(
    {
      id: order.id,
      ...rvFilter,
      status: { $nin: ['published', 'withdrawn', 'superseded', 'archived'] },
    },
    {
      $set: {
        status: 'scheduled',
        lifecycleState: 'SCHEDULED',
        scheduledPublishAt: targetIso,
        scheduledJobId: jobId,
        scheduledBy: params.actor.name,
        scheduledById: params.actor.id,
        scheduleStatus: 'scheduled',
        updatedAt: now,
      },
      $inc: { recordVersion: 1 },
      $push: {
        versionHistory: {
          action: params.reschedule ? `Rescheduled Publication for ${targetIso}` : `Scheduled Publication for ${targetIso}`,
          actorName: params.actor.name,
          actorRole: params.actor.role,
          at: now,
        } as any,
      },
    },
    { returnDocument: 'after' }
  );

  if (!updated) {
    throw new AppError(409, 'CONCURRENT_MODIFICATION', 'Concurrent modification occurred while scheduling order.');
  }

  const jobDoc = {
    id: jobId,
    queue: SCHEDULED_PUBLISHING_QUEUE,
    bullJobId,
    idempotencyKey: `${SCHEDULED_PUBLISHING_QUEUE}:${order.id}:${targetIso}`,
    orderId: order.id,
    orderNumber: order.number,
    processingVersion: Number(order.processingVersion || 1),
    status: 'queued',
    stage: 'scheduled',
    progress: { percent: 0, stepLabel: `Scheduled for ${targetIso}` },
    attemptsMade: 0,
    maxAttempts: DEFAULT_BULLMQ_JOB_OPTIONS.attempts,
    payload: {
      scheduledFor: targetIso,
      delayMs,
      changeSummary: params.changeSummary || null,
      actor: params.actor,
    },
    error: null,
    failureHistory: [],
    createdBy: params.actor.name,
    createdById: params.actor.id,
    createdAt: now,
    updatedAt: now,
    completedAt: null,
  };

  await jobs.insertOne(jobDoc);

  const q = getBullQueue(SCHEDULED_PUBLISHING_QUEUE);
  if (q) {
    await q.add(
      SCHEDULED_PUBLISHING_QUEUE,
      {
        jobId,
        orderId: order.id,
        actor: params.actor,
        changeSummary: params.changeSummary,
        scheduledFor: targetIso,
      },
      { jobId: bullJobId, delay: delayMs }
    );
  } else {
    await armInlineScheduledTimer({
      jobId,
      orderId: order.id,
      actor: params.actor,
      changeSummary: params.changeSummary,
      scheduledFor: targetIso,
      delayMs,
    });
  }

  await appendAuditLog(
    params.actor,
    params.reschedule ? 'ORDER_PUBLICATION_RESCHEDULED' : 'ORDER_PUBLICATION_SCHEDULED',
    order.number,
    `publishAt=${targetIso}; jobId=${jobId}`
  );

  return { order: updated, job: jobDoc };
}

export async function recoverDueScheduledPublications(): Promise<{ recovered: number; rearmed: number }> {
  const { orders, jobs } = await getCollections();
  const scheduledOrders = await orders.find({ status: 'scheduled' }).toArray();
  let recovered = 0;
  let rearmed = 0;

  for (const order of scheduledOrders) {
    const schedJobId = order.scheduledJobId ? String(order.scheduledJobId) : null;
    if (!schedJobId) continue;
    const jobDoc = await jobs.findOne({ id: schedJobId });
    if (!jobDoc || jobDoc.status === 'cancelled' || jobDoc.status === 'completed') continue;

    const targetMs = Date.parse(String(order.scheduledPublishAt || ''));
    if (!Number.isFinite(targetMs)) continue;

    const actor = ((jobDoc.payload as Record<string, any>)?.actor as {
      id: string;
      name: string;
      email: string;
      role: string;
      extraPermissions?: string[];
    }) || {
      id: order.scheduledById || 'u0',
      name: order.scheduledBy || 'System Scheduler',
      email: 'scheduler@gov.in',
      role: ROLES.SUPER_ADMIN,
    };
    const changeSummary = String((jobDoc.payload as Record<string, any>)?.changeSummary || '');

    const q = getBullQueue(SCHEDULED_PUBLISHING_QUEUE);
    const delayMs = Math.max(0, targetMs - Date.now());

    if (targetMs <= Date.now()) {
      await handleScheduledPublishingJob(
        {
          jobId: schedJobId,
          orderId: order.id,
          actor,
          changeSummary,
          scheduledFor: order.scheduledPublishAt,
        },
        {
          onPostPublish: async (oid, ver) => {
            await enqueueEmbeddingQueueJob({ orderId: oid, processingVersion: ver, forceReindex: true, immediateIfInline: true });
          },
        }
      ).catch(() => {});
      recovered += 1;
    } else if (q) {
      const existingBull = jobDoc.bullJobId ? await q.getJob(String(jobDoc.bullJobId)).catch(() => null) : null;
      if (!existingBull) {
        await q.add(
          SCHEDULED_PUBLISHING_QUEUE,
          { jobId: schedJobId, orderId: order.id, actor, changeSummary, scheduledFor: order.scheduledPublishAt },
          { jobId: String(jobDoc.bullJobId || schedJobId), delay: delayMs }
        );
        rearmed += 1;
      }
    } else {
      await armInlineScheduledTimer({
        jobId: schedJobId,
        orderId: order.id,
        actor,
        changeSummary,
        scheduledFor: order.scheduledPublishAt,
        delayMs,
      });
      rearmed += 1;
    }
  }

  return { recovered, rearmed };
}
