import { enqueueTranslationQueueJob } from '../queues/queueManager.js';
import { handleTranslationQueueJob } from '../queues/jobHandlers.js';

export async function enqueueTranslationJob({
  orderId,
  targetLanguages = [],
  actor = null,
  onlyFailed = false,
  preferredProvider = null,
  processingVersion = 1,
}) {
  return enqueueTranslationQueueJob({
    orderId,
    processingVersion,
    targetLanguages,
    onlyFailed,
    preferredProvider,
    actor,
  });
}

export async function runTranslationJob(jobId, data = {}) {
  return handleTranslationQueueJob({
    jobId,
    legacyTranslationJobId: data.legacyTranslationJobId || jobId,
    orderId: data.orderId,
    processingVersion: data.processingVersion || 1,
    targetLanguages: data.targetLanguages || [],
    onlyFailed: Boolean(data.onlyFailed),
    preferredProvider: data.preferredProvider || null,
  });
}
