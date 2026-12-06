import { z } from 'zod';
import { QUEUE_NAMES } from '../queues/constants.js';
import { safeIdString } from './commonSchemas.js';

export const startDocumentProcessingBodySchema = z.object({
  orderId: safeIdString,
  force: z.boolean().optional().default(true),
  autoTranslate: z.boolean().optional().default(true),
  provider: z.enum(['Claude', 'MyMemory']).nullable().optional(),
});

export const listJobsQuerySchema = z.object({
  orderId: safeIdString.optional(),
  queue: z
    .enum([
      'all',
      QUEUE_NAMES.DOCUMENT_PROCESSING,
      QUEUE_NAMES.TRANSLATION,
      QUEUE_NAMES.EMBEDDING,
      QUEUE_NAMES.NOTIFICATIONS,
    ])
    .optional()
    .default('all'),
  status: z
    .enum(['all', 'queued', 'running', 'completed', 'partial_failed', 'failed', 'cancelled'])
    .optional()
    .default('all'),
  page: z.coerce.number().int().min(1).max(1000).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
});
