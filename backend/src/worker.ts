import { Worker } from 'bullmq';
import { connectDb, closeDb } from './config/db.js';
import { env } from './config/env.js';
import { closeRedisConnections, createRedisConnection } from './config/redis.js';
import { QUEUE_NAMES, SCHEDULED_PUBLISHING_QUEUE } from './queues/constants.js';
import {
  handleDocumentProcessingJob,
  handleEmbeddingJob,
  handleNotificationsJob,
  handleScheduledPublishingJob,
  handleTranslationQueueJob,
  markJobFinalFailure,
  recordJobFailureAttempt,
} from './queues/jobHandlers.js';
import {
  closeAllQueues,
  enqueueEmbeddingQueueJob,
  enqueueNotificationsQueueJob,
  enqueueTranslationQueueJob,
  recoverDueScheduledPublications,
} from './queues/queueManager.js';

async function startWorkers() {
  if (!env.redisUrl) {
    console.error('[Worker] REDIS_URL is not configured. Set REDIS_URL (e.g. redis://127.0.0.1:6379) to run BullMQ workers.');
    process.exit(1);
  }

  await connectDb();
  console.log('[Worker] Connected to MongoDB. Starting BullMQ workers...');

  const docWorker = new Worker(
    QUEUE_NAMES.DOCUMENT_PROCESSING,
    async (bullJob) => {
      await handleDocumentProcessingJob(bullJob.data, {
        onProgress: async (percent) => {
          await bullJob.updateProgress(percent);
        },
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
      });
    },
    {
      connection: createRedisConnection('worker:document-processing')!,
      concurrency: env.workerConcurrency.documentProcessing,
    }
  );

  const translationWorker = new Worker(
    QUEUE_NAMES.TRANSLATION,
    async (bullJob) => {
      await handleTranslationQueueJob(bullJob.data, {
        onProgress: async (percent) => {
          await bullJob.updateProgress(percent);
        },
        enqueueNotifications: async (args) => enqueueNotificationsQueueJob(args),
      });
    },
    {
      connection: createRedisConnection('worker:translation')!,
      concurrency: env.workerConcurrency.translation,
    }
  );

  const embeddingWorker = new Worker(
    QUEUE_NAMES.EMBEDDING,
    async (bullJob) => {
      await handleEmbeddingJob(bullJob.data);
    },
    {
      connection: createRedisConnection('worker:embedding')!,
      concurrency: env.workerConcurrency.embedding,
    }
  );

  const notificationsWorker = new Worker(
    QUEUE_NAMES.NOTIFICATIONS,
    async (bullJob) => {
      await handleNotificationsJob(bullJob.data);
    },
    {
      connection: createRedisConnection('worker:notifications')!,
      concurrency: env.workerConcurrency.notifications,
    }
  );

  const scheduledWorker = new Worker(
    SCHEDULED_PUBLISHING_QUEUE,
    async (bullJob) => {
      await handleScheduledPublishingJob(bullJob.data, {
        onPostPublish: async (orderId, processingVersion) => {
          await enqueueEmbeddingQueueJob({ orderId, processingVersion, forceReindex: true });
        },
      });
    },
    {
      connection: createRedisConnection('worker:scheduled-publishing')!,
      concurrency: env.workerConcurrency.scheduledPublishing,
    }
  );

  await recoverDueScheduledPublications().catch((err) => {
    console.warn('[Worker] Scheduled publish recovery warning:', err?.message || err);
  });

  const workers = [docWorker, translationWorker, embeddingWorker, notificationsWorker, scheduledWorker];

  for (const w of workers) {
    w.on('failed', async (bullJob, err) => {
      if (!bullJob?.data?.jobId) return;
      const attempt = bullJob.attemptsMade;
      const maxAttempts = bullJob.opts?.attempts || 3;
      const msg = err?.message || 'Worker execution failed';
      await recordJobFailureAttempt(bullJob.data.jobId, msg, attempt);
      if (attempt >= maxAttempts) {
        await markJobFinalFailure(bullJob.data.jobId, msg, attempt);
      }
      console.error(`[Worker:${w.name}] Job ${bullJob.data.jobId} attempt ${attempt}/${maxAttempts} failed: ${msg}`);
    });

    w.on('error', (err) => {
      console.error(`[Worker:${w.name}] error:`, err);
    });
  }

  console.log(
    `[Worker] Listening on queues: ${Object.values(QUEUE_NAMES).join(', ')} (concurrency=${JSON.stringify(env.workerConcurrency)})`
  );

  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[Worker] Received ${signal}. Shutting down BullMQ workers gracefully...`);
    await Promise.all(workers.map((w) => w.close()));
    await closeAllQueues();
    await closeRedisConnections();
    if (typeof closeDb === 'function') await closeDb();
    process.exit(0);
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

startWorkers().catch((err) => {
  console.error('[Worker] Fatal startup error:', err);
  process.exit(1);
});
