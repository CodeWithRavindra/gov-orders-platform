export const QUEUE_NAMES = {
  DOCUMENT_PROCESSING: 'document-processing',
  TRANSLATION: 'translation',
  EMBEDDING: 'embedding',
  NOTIFICATIONS: 'notifications',
} as const;

export const SCHEDULED_PUBLISHING_QUEUE = 'scheduled-publishing' as const;

export type QueueName = (typeof QUEUE_NAMES)[keyof typeof QUEUE_NAMES] | typeof SCHEDULED_PUBLISHING_QUEUE;

export const DEFAULT_BULLMQ_JOB_OPTIONS = {
  attempts: 3,
  backoff: {
    type: 'exponential' as const,
    delay: 2000,
  },
  removeOnComplete: { count: 200 },
  removeOnFail: { count: 500 },
};

export const TERMINAL_JOB_STATUSES = new Set(['completed', 'failed', 'cancelled']);
export const RETRYABLE_JOB_STATUSES = new Set(['failed', 'partial_failed', 'cancelled']);
export const CANCELLABLE_JOB_STATUSES = new Set(['queued']);
