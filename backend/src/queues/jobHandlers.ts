import crypto from 'crypto';
import { getCollections } from '../models/collections.js';
import { getRedisPublisher, JOB_EVENTS_CHANNEL } from '../config/redis.js';
import { readOriginalFromGridFS } from '../services/gridfsService.js';
import { processDocumentBuffer } from '../services/docProcessorService.js';
import { detectSourceLanguage } from '../services/langDetectService.js';
import { translateFields, translateParagraphSubset } from '../services/translateService.js';
import { getTranslationProvider } from '../services/translationProvidersService.js';
import { analyzeTranslationQuality, splitParagraphs } from '../services/translationQualityService.js';
import { emitJobProgress } from '../services/eventService.js';
import { indexOrderChunks } from '../services/ragService.js';
import { publishOrderLifecycle } from '../services/lifecycleService.js';
import { ROLES } from '../services/rbacService.js';
import { QUEUE_NAMES, SCHEDULED_PUBLISHING_QUEUE } from './constants.js';

function publishProgressEvent(payload: Record<string, unknown>) {
  emitJobProgress(payload);
  const pub = getRedisPublisher();
  if (pub) {
    pub.publish(JOB_EVENTS_CHANNEL, JSON.stringify(payload)).catch(() => {});
  }
}

async function updateJobState(
  jobId: string,
  patch: Record<string, unknown>
): Promise<Record<string, unknown> | null> {
  const { jobs } = await getCollections();
  const updatedAt = new Date().toISOString();
  await jobs.updateOne({ id: jobId }, { $set: { ...patch, updatedAt } });
  const doc = await jobs.findOne({ id: jobId });
  if (doc) {
    publishProgressEvent({
      type: 'job_progress',
      jobId: doc.id,
      queue: doc.queue,
      orderId: doc.orderId,
      orderNumber: doc.orderNumber,
      status: doc.status,
      stage: doc.stage,
      progress: doc.progress,
      error: doc.error,
      updatedAt: doc.updatedAt,
    });
  }
  return doc as Record<string, unknown> | null;
}

export async function recordJobFailureAttempt(jobId: string, errorMessage: string, attempt: number) {
  const { jobs } = await getCollections();
  const now = new Date().toISOString();
  await jobs.updateOne(
    { id: jobId },
    {
      $set: {
        attemptsMade: attempt,
        error: errorMessage,
        updatedAt: now,
      },
      $push: {
        failureHistory: {
          attempt,
          error: errorMessage,
          at: now,
        },
      } as never,
    }
  );
}

export async function markJobFinalFailure(jobId: string, errorMessage: string, attemptsMade: number) {
  return updateJobState(jobId, {
    status: 'failed',
    stage: 'failed',
    error: errorMessage,
    attemptsMade,
    completedAt: new Date().toISOString(),
  });
}

export async function handleDocumentProcessingJob(
  data: {
    jobId: string;
    orderId: string;
    processingVersion?: number;
    force?: boolean;
    autoTranslate?: boolean;
    preferredProvider?: string | null;
  },
  callbacks?: {
    onProgress?: (percent: number) => Promise<void>;
    enqueueTranslation?: (args: {
      orderId: string;
      processingVersion: number;
      targetLanguages: string[];
      preferredProvider?: string | null;
      actor?: { id?: string | null; name?: string } | null;
    }) => Promise<unknown>;
    enqueueEmbedding?: (args: { orderId: string; processingVersion: number }) => Promise<unknown>;
  }
) {
  const { orders, jobs } = await getCollections();
  const job = await jobs.findOne({ id: data.jobId });
  if (!job || job.status === 'cancelled') {
    return { skipped: true, reason: 'cancelled_or_missing' };
  }

  const order = await orders.findOne({ id: data.orderId });
  if (!order) {
    await markJobFinalFailure(data.jobId, 'Associated order not found.', (job.attemptsMade || 0) + 1);
    throw new Error('Associated order not found.');
  }

  const currentVersion = Number(order.processingVersion || 1);
  const jobVersion = Number(data.processingVersion || currentVersion);
  if (jobVersion < currentVersion) {
    await updateJobState(data.jobId, {
      status: 'completed',
      stage: 'completed',
      progress: { percent: 100, stepLabel: 'Superseded by newer processing version' },
      completedAt: new Date().toISOString(),
    });
    return { skipped: true, reason: 'stale_version' };
  }

  // Idempotency: if already processed cleanly at this version and not forced
  if (!data.force && order.processingStatus === 'processed' && Boolean(order.content?.trim())) {
    await updateJobState(data.jobId, {
      status: 'completed',
      stage: data.autoTranslate ? 'translating' : 'completed',
      progress: {
        percent: 100,
        stepLabel: 'Document already extracted (idempotent hit)',
        ocrUsed: Boolean(order.file?.isScanned),
      },
      completedAt: new Date().toISOString(),
    });
    return { idempotent: true, orderId: order.id };
  }

  await updateJobState(data.jobId, {
    status: 'running',
    stage: 'extracting_text',
    error: null,
    progress: { percent: 20, stepLabel: 'Reading original file & extracting text', ocrUsed: false },
  });
  await callbacks?.onProgress?.(20);

  if (!order.file?.gridfsId && !order.file?.storedName) {
    throw new Error('Original file attachment missing from GridFS.');
  }

  const buffer = await readOriginalFromGridFS(order.file);
  if (!buffer) {
    throw new Error('Stored file buffer could not be read from GridFS.');
  }

  const proc = await processDocumentBuffer(buffer, order.file.ext);
  if (proc.isScanned) {
    await updateJobState(data.jobId, {
      stage: 'ocr',
      progress: {
        percent: 65,
        stepLabel: 'OCR text extraction completed for scanned PDF',
        ocrUsed: true,
      },
    });
    await callbacks?.onProgress?.(65);
  }

  const now = new Date().toISOString();
  if (!proc.ok) {
    await orders.updateOne(
      { id: order.id },
      {
        $set: {
          processingStatus: 'failed',
          processingError: proc.error || 'Document text extraction failed.',
          status: order.status === 'published' ? 'published' : 'extraction_failed',
          'file.extractionMethod': proc.method,
          'file.isScanned': Boolean(proc.isScanned),
          'file.pageCount': proc.pageCount,
          'file.wordCount': proc.wordCount,
          'file.ocrConfidence': (proc as { ocrConfidence?: number | null }).ocrConfidence ?? null,
          updatedAt: now,
        },
      }
    );
    throw new Error(proc.error || 'Document extraction failed.');
  }

  const detected = detectSourceLanguage(`${order.title}\n\n${proc.text || ''}`);
  const requestedSource = String(order.requestedSourceLanguage || order.sourceLanguage || 'auto');
  const sourceLanguage = requestedSource === 'auto' ? detected.code : requestedSource;

  const autoTranslate = data.autoTranslate !== false;
  const nextStatus =
    order.status === 'published'
      ? 'published'
      : autoTranslate
        ? 'review'
        : 'extracted';

  await orders.updateOne(
    { id: order.id },
    {
      $set: {
        content: proc.text,
        sourceLanguage,
        detectedSourceLanguage: detected,
        processingStatus: 'processed',
        processingError: null,
        status: nextStatus,
        'file.extractionMethod': proc.method,
        'file.isScanned': Boolean(proc.isScanned),
        'file.pageCount': proc.pageCount,
        'file.wordCount': proc.wordCount,
        'file.ocrConfidence': (proc as { ocrConfidence?: number | null }).ocrConfidence ?? null,
        updatedAt: now,
      },
    }
  );

  await updateJobState(data.jobId, {
    status: 'completed',
    stage: autoTranslate ? 'translating' : 'completed',
    progress: {
      percent: 100,
      stepLabel: proc.isScanned ? 'OCR & text extraction completed' : 'Text extraction completed',
      ocrUsed: Boolean(proc.isScanned),
    },
    completedAt: now,
  });
  await callbacks?.onProgress?.(100);

  if (autoTranslate && Array.isArray(order.languages) && order.languages.length > 0 && callbacks?.enqueueTranslation) {
    await callbacks.enqueueTranslation({
      orderId: order.id,
      processingVersion: jobVersion,
      targetLanguages: order.languages,
      preferredProvider: data.preferredProvider || null,
      actor: { id: job.createdById || null, name: job.createdBy || 'System' },
    });
  }

  if (callbacks?.enqueueEmbedding) {
    await callbacks.enqueueEmbedding({
      orderId: order.id,
      processingVersion: jobVersion,
    });
  }

  return { ok: true, orderId: order.id, processingStatus: 'processed' };
}

export async function handleTranslationQueueJob(
  data: {
    jobId: string;
    legacyTranslationJobId?: string;
    orderId: string;
    processingVersion?: number;
    targetLanguages: string[];
    onlyFailed?: boolean;
    preferredProvider?: string | null;
  },
  callbacks?: {
    onProgress?: (percent: number) => Promise<void>;
    enqueueNotifications?: (args: {
      orderId: string;
      processingVersion: number;
      notificationType: string;
      message: string;
    }) => Promise<unknown>;
  }
) {
  const { orders, jobs, translationJobs, translationMemory, glossary } = await getCollections();
  const jobDoc = await jobs.findOne({ id: data.jobId });
  if (jobDoc?.status === 'cancelled') {
    return { skipped: true, reason: 'cancelled' };
  }

  const legacyJobId = data.legacyTranslationJobId || data.jobId;
  const legacyJob = await translationJobs.findOne({ id: legacyJobId });
  const order = await orders.findOne({ id: data.orderId });

  if (!order) {
    if (jobDoc) await markJobFinalFailure(data.jobId, 'Associated order not found.', (jobDoc.attemptsMade || 0) + 1);
    if (legacyJob) {
      await translationJobs.updateOne(
        { id: legacyJobId },
        { $set: { status: 'failed', error: 'Associated order not found.', updatedAt: new Date().toISOString() } }
      );
    }
    return { skipped: true, reason: 'order_missing' };
  }

  const currentVersion = Number(order.processingVersion || 1);
  const jobVersion = Number(data.processingVersion || currentVersion);
  if (jobVersion < currentVersion) {
    if (jobDoc) {
      await updateJobState(data.jobId, {
        status: 'completed',
        stage: 'completed',
        progress: { percent: 100, stepLabel: 'Superseded by newer version' },
        completedAt: new Date().toISOString(),
      });
    }
    return { skipped: true, reason: 'stale_version' };
  }

  if (jobDoc) {
    await updateJobState(data.jobId, {
      status: 'running',
      stage: 'translating',
      error: null,
      progress: {
        percent: 5,
        stepLabel: 'Translating paragraphs across target languages',
        totalUnits: data.targetLanguages.length,
        completedUnits: 0,
        failedUnits: 0,
      },
    });
  }
  if (legacyJob) {
    await translationJobs.updateOne(
      { id: legacyJobId },
      { $set: { status: 'running', updatedAt: new Date().toISOString() } }
    );
  }

  const sourceLanguage =
    order.sourceLanguage && order.sourceLanguage !== 'auto'
      ? order.sourceLanguage
      : detectSourceLanguage(`${order.title}\n\n${order.content}`).code;
  if (order.sourceLanguage === 'auto' || !order.sourceLanguage) {
    await orders.updateOne({ id: order.id }, { $set: { sourceLanguage } });
  }

  const provider = getTranslationProvider(data.preferredProvider || null);
  const srcParas = splitParagraphs(order.content);
  const totalParas = Math.max(1, srcParas.length);
  const targetLangs = data.targetLanguages.length ? data.targetLanguages : order.languages || [];
  const totalUnits = Math.max(1, targetLangs.length * totalParas);

  const [tmList, glList] = await Promise.all([
    translationMemory.find().toArray(),
    glossary.find().toArray(),
  ]);

  let completedUnits = 0;
  let failedUnits = 0;
  let failedLangCount = 0;

  for (const lang of targetLangs) {
    const freshJob = jobDoc ? await jobs.findOne({ id: data.jobId }) : null;
    if (freshJob?.status === 'cancelled') {
      return { skipped: true, reason: 'cancelled_mid_run' };
    }

    const freshOrder = await orders.findOne({ id: order.id });
    const existingTr = freshOrder?.translations?.[lang];

    // CRITICAL RELIABILITY GUARD: never overwrite approved human translations
    if (existingTr?.status === 'approved') {
      completedUnits += totalParas;
      const pct = Math.min(100, Math.round(((completedUnits + failedUnits) / totalUnits) * 100));
      if (legacyJob) {
        await translationJobs.updateOne(
          { id: legacyJobId },
          {
            $set: {
              [`perLanguage.${lang}.status`]: 'skipped',
              [`perLanguage.${lang}.completedParagraphs`]: totalParas,
              [`perLanguage.${lang}.completedAt`]: new Date().toISOString(),
              'progress.completedUnits': completedUnits,
              'progress.percent': pct,
              updatedAt: new Date().toISOString(),
            },
          }
        );
      }
      if (jobDoc) {
        await updateJobState(data.jobId, {
          progress: { percent: pct, stepLabel: `Preserved approved ${lang} translation`, totalUnits, completedUnits, failedUnits },
        });
      }
      continue;
    }

    if (data.onlyFailed && existingTr && existingTr.status !== 'failed' && !existingTr.error) {
      completedUnits += totalParas;
      continue;
    }

    const langStartedAt = new Date().toISOString();
    let resultTr;
    if (data.onlyFailed && existingTr?.paragraphs?.length) {
      const updatedParas: Record<string, any>[] = [...(existingTr.paragraphs as Record<string, any>[])];
      const retryIndices: number[] = [];
      for (let i = 0; i < srcParas.length; i++) {
        const prev = updatedParas[i];
        if (prev && (prev.status === 'translated' || prev.status === 'tm_exact') && !prev.error) {
          completedUnits += 1;
        } else {
          retryIndices.push(i);
        }
      }
      if (retryIndices.length) {
        const retriedMap = await translateParagraphSubset({
          paragraphs: srcParas,
          indices: retryIndices,
          sourceCode: sourceLanguage,
          targetCode: lang,
          tmList,
          glossary: glList,
          provider,
        });
        for (const i of retryIndices) {
          const resPara = retriedMap.get(i);
          if (resPara) {
            updatedParas[i] = { ...resPara, index: i };
            if (resPara.status === 'failed') failedUnits += 1;
            else completedUnits += 1;
          }
        }
      }

      const translatedBody = updatedParas.map((p) => (p.status === 'translated' ? p.translated : p.source)).join('\n\n');
      const okCount = updatedParas.filter((p) => p.status === 'translated').length;
      const allFailed = okCount === 0;
      const quality = analyzeTranslationQuality({
        sourceTitle: order.title,
        sourceContent: order.content,
        translatedTitle: existingTr.title || order.title,
        translatedText: translatedBody,
        sourceCode: sourceLanguage,
        targetCode: lang,
        paragraphResults: updatedParas as any,
        glossary: glList,
      });

      resultTr = {
        ...existingTr,
        text: translatedBody,
        status: allFailed ? 'failed' : 'pending',
        provider: provider.name,
        engine: provider.name,
        paragraphs: updatedParas,
        quality,
        error: okCount < updatedParas.length ? `${updatedParas.length - okCount} paragraph(s) failed.` : null,
        updatedAt: new Date().toISOString(),
      };
    } else {
      resultTr = await translateFields(order.title, order.content, lang, sourceLanguage, {
        preferredProvider: data.preferredProvider || null,
        onParagraphDone: async (_done: number, _total: number, paragraphResult: Record<string, unknown>) => {
          if (paragraphResult.status === 'failed') failedUnits += 1;
          else completedUnits += 1;
          const pct = Math.min(100, Math.round(((completedUnits + failedUnits) / totalUnits) * 100));
          if (jobDoc) {
            await updateJobState(data.jobId, {
              progress: {
                percent: pct,
                stepLabel: `Translating ${lang.toUpperCase()} (${pct}%)`,
                totalUnits,
                completedUnits,
                failedUnits,
              },
            });
            await callbacks?.onProgress?.(pct);
          }
          if (legacyJob) {
            await translationJobs.updateOne(
              { id: legacyJobId },
              {
                $set: {
                  [`perLanguage.${lang}.status`]: 'running',
                  [`perLanguage.${lang}.startedAt`]: langStartedAt,
                  'progress.completedUnits': completedUnits,
                  'progress.failedUnits': failedUnits,
                  'progress.percent': pct,
                  updatedAt: new Date().toISOString(),
                },
              }
            );
          }
        },
      });
    }

    const langFailed = resultTr.status === 'failed';
    const langPartial = Boolean(resultTr.error) && !langFailed;
    if (langFailed || langPartial) failedLangCount += 1;

    // CRITICAL ATOMIC GUARD: never overwrite a human-approved translation even under concurrent requests/retries
    await orders.updateOne(
      { id: order.id, [`translations.${lang}.status`]: { $ne: 'approved' } },
      {
        $set: {
          [`translations.${lang}`]: resultTr,
          updatedAt: new Date().toISOString(),
        },
      }
    );
    await orders.updateOne(
      { id: order.id, status: { $nin: ['published', 'archived'] } },
      {
        $set: {
          status: 'review',
          updatedAt: new Date().toISOString(),
        },
      }
    );

    if (legacyJob) {
      await translationJobs.updateOne(
        { id: legacyJobId },
        {
          $set: {
            [`perLanguage.${lang}`]: {
              status: langFailed ? 'failed' : langPartial ? 'partial_failed' : 'completed',
              completedParagraphs: totalParas,
              totalParagraphs: totalParas,
              provider: resultTr.provider,
              model: resultTr.model,
              error: resultTr.error || null,
              startedAt: langStartedAt,
              completedAt: new Date().toISOString(),
            },
            updatedAt: new Date().toISOString(),
          },
        }
      );
    }
  }

  const finalStatus =
    targetLangs.length === 0
      ? 'completed'
      : failedLangCount === 0
        ? 'completed'
        : failedLangCount === targetLangs.length
          ? 'failed'
          : 'partial_failed';
  const finishedAt = new Date().toISOString();

  if (legacyJob) {
    await translationJobs.updateOne(
      { id: legacyJobId },
      {
        $set: {
          status: finalStatus,
          'progress.completedUnits': completedUnits,
          'progress.failedUnits': failedUnits,
          'progress.percent': 100,
          completedAt: finishedAt,
          updatedAt: finishedAt,
        },
      }
    );
  }

  if (jobDoc) {
    await updateJobState(data.jobId, {
      status: finalStatus,
      stage: finalStatus === 'failed' ? 'failed' : 'reviewer_pending',
      error: finalStatus === 'failed' ? 'All target languages failed translation.' : null,
      progress: {
        percent: 100,
        stepLabel:
          finalStatus === 'completed'
            ? 'Translations ready for reviewer approval'
            : 'Completed with translation warnings',
        totalUnits,
        completedUnits,
        failedUnits,
      },
      completedAt: finishedAt,
    });
  }

  if (finalStatus !== 'failed' && callbacks?.enqueueNotifications) {
    await callbacks.enqueueNotifications({
      orderId: order.id,
      processingVersion: jobVersion,
      notificationType: 'reviewer_pending',
      message: `Translations ready for review on ${order.number} (${targetLangs.join(', ')}).`,
    });
  }

  return { ok: finalStatus !== 'failed', status: finalStatus };
}

export async function handleEmbeddingJob(data: {
  jobId: string;
  orderId: string;
  processingVersion?: number;
}) {
  const { orders, jobs } = await getCollections();
  const job = await jobs.findOne({ id: data.jobId });
  if (job?.status === 'cancelled') return { skipped: true, reason: 'cancelled' };

  const order = await orders.findOne({ id: data.orderId });
  if (!order || !order.content?.trim()) {
    await updateJobState(data.jobId, {
      status: 'completed',
      stage: 'completed',
      progress: { percent: 100, stepLabel: 'No content to index' },
      completedAt: new Date().toISOString(),
    });
    return { skipped: true, reason: 'empty_content' };
  }

  const version = Number(data.processingVersion || order.processingVersion || 1);
  if (version < Number(order.processingVersion || 1)) {
    return { skipped: true, reason: 'stale_version' };
  }

  await updateJobState(data.jobId, {
    status: 'running',
    stage: 'embedding',
    progress: { percent: 45, stepLabel: 'Chunking document text & generating vector embeddings' },
  });

  const indexed = await indexOrderChunks(order, version);
  const now = new Date().toISOString();

  await updateJobState(data.jobId, {
    status: 'completed',
    stage: 'completed',
    progress: {
      percent: 100,
      stepLabel: indexed.skipped
        ? `Skipped public RAG index (${indexed.reason})`
        : `Indexed ${indexed.indexedCount} vector chunk(s)`,
    },
    completedAt: now,
  });

  return { ok: true, chunks: indexed.indexedCount, ...indexed };
}

export async function handleNotificationsJob(data: {
  jobId: string;
  orderId: string;
  processingVersion?: number;
  notificationType: string;
  message: string;
}) {
  const { orders, users, jobs, notifications } = await getCollections();
  const job = await jobs.findOne({ id: data.jobId });
  if (job?.status === 'cancelled') return { skipped: true, reason: 'cancelled' };

  const order = await orders.findOne({ id: data.orderId });
  if (!order) return { skipped: true, reason: 'order_missing' };

  const version = Number(data.processingVersion || order.processingVersion || 1);
  let recipients: Array<{ id: string; name: string; email: string }> = [];

  if (order.assignedReviewerId) {
    const rev = await users.findOne({ id: order.assignedReviewerId, active: { $ne: false } });
    if (rev) recipients = [{ id: rev.id, name: rev.name, email: rev.email }];
  }
  if (!recipients.length) {
    const revs = await users
      .find({ role: ROLES.TRANSLATION_REVIEWER, active: { $ne: false } })
      .limit(10)
      .toArray();
    recipients = revs.map((r: Record<string, unknown>) => ({
      id: String(r.id),
      name: String(r.name),
      email: String(r.email),
    }));
  }

  const now = new Date().toISOString();
  for (const r of recipients) {
    const notifId = `notif-${order.id}-v${version}-${data.notificationType}-${r.id}`;
    await notifications.updateOne(
      { id: notifId },
      {
        $setOnInsert: {
          id: notifId,
          recipientId: r.id,
          recipientEmail: r.email,
          orderId: order.id,
          orderNumber: order.number,
          type: data.notificationType,
          message: data.message,
          read: false,
          createdAt: now,
        },
      },
      { upsert: true }
    );
  }

  publishProgressEvent({
    type: 'reviewer_notified',
    orderId: order.id,
    orderNumber: order.number,
    recipientCount: recipients.length,
    message: data.message,
  });

  if (job) {
    await updateJobState(data.jobId, {
      status: 'completed',
      stage: 'reviewer_pending',
      progress: {
        percent: 100,
        stepLabel: `Notified ${recipients.length} reviewer(s)`,
      },
      completedAt: now,
    });
  }

  return { ok: true, recipientCount: recipients.length };
}

export async function handleScheduledPublishingJob(
  data: {
    jobId: string;
    orderId: string;
    actor: { id: string; name: string; email: string; role: string; extraPermissions?: string[] };
    changeSummary?: string;
    scheduledFor?: string;
  },
  callbacks?: {
    onPostPublish?: (orderId: string, processingVersion: number) => Promise<void>;
  }
) {
  const { jobs } = await getCollections();
  const job = await jobs.findOne({ id: data.jobId });
  if (!job || job.status === 'cancelled' || job.status === 'completed') {
    return { skipped: true, reason: job?.status || 'missing' };
  }

  await updateJobState(data.jobId, {
    status: 'running',
    stage: 'publishing',
    progress: { percent: 50, stepLabel: 'Executing scheduled order publication' },
  });

  try {
    const out = await publishOrderLifecycle({
      orderId: data.orderId,
      actor: data.actor,
      fromScheduledJobId: data.jobId,
      changeSummary: data.changeSummary || 'Published via scheduled queue job',
      onPostPublish: callbacks?.onPostPublish,
    });

    const now = new Date().toISOString();
    await updateJobState(data.jobId, {
      status: 'completed',
      stage: 'published',
      progress: {
        percent: 100,
        stepLabel: `Published ${out.version.versionId} live`,
      },
      completedAt: now,
    });

    publishProgressEvent({
      type: 'scheduled_published',
      orderId: data.orderId,
      versionId: out.version.versionId,
      versionNumber: out.version.versionNumber,
    });

    return { ok: true, versionId: out.version.versionId, versionNumber: out.version.versionNumber };
  } catch (err: unknown) {
    const e = err as { errorCode?: string; message?: string };
    if (e?.errorCode === 'SCHEDULE_STALE_OR_CANCELLED' || e?.errorCode === 'DUPLICATE_PUBLISH') {
      await updateJobState(data.jobId, {
        status: 'cancelled',
        stage: 'cancelled',
        progress: { percent: 0, stepLabel: e.message || 'Skipped stale scheduled publication' },
        completedAt: new Date().toISOString(),
      });
      return { skipped: true, reason: e.errorCode };
    }
    throw err;
  }
}

export function makeJobId(prefix = 'job') {
  return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
}

export { QUEUE_NAMES, SCHEDULED_PUBLISHING_QUEUE };
