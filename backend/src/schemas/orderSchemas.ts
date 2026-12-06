import { z } from 'zod';
import { languageCodeSchema, safeIdString } from './commonSchemas.js';

export const listOrdersQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(1000).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
  paginated: z.enum(['0', '1', 'true', 'false']).optional(),
  status: z
    .enum([
      'all',
      'draft',
      'processing',
      'extracted',
      'extraction_failed',
      'failed',
      'review',
      'approved',
      'scheduled',
      'published',
      'amended',
      'superseded',
      'withdrawn',
      'rejected',
      'archived',
    ])
    .optional(),
  category: z.string().trim().max(80).optional(),
  state: z.string().trim().max(16).optional(),
  department: z.string().trim().max(160).optional(),
  assignedReviewerId: z.string().trim().max(64).optional(),
  q: z.string().trim().max(120).optional(),
  sortBy: z
    .enum(['createdAt', 'publishedAt', 'effectiveDate', 'number', 'title', 'status'])
    .optional()
    .default('createdAt'),
  sortDir: z.enum(['asc', 'desc']).optional().default('desc'),
});

export const createOrderBodySchema = z.object({
  title: z.string().trim().min(1, 'title is required.').max(300),
  number: z.string().trim().min(1, 'number is required.').max(100),
  department: z.string().trim().min(1, 'department is required.').max(180),
  content: z.string().min(1, 'content is required.').max(250000),
  description: z.string().max(2000).optional().default(''),
  category: z.string().trim().max(80).optional().default('Order'),
  issueDate: z.string().trim().max(40).optional().default(''),
  effectiveDate: z.string().trim().max(40).optional().default(''),
  sourceLanguage: z.union([z.literal('auto'), languageCodeSchema]).optional().default('auto'),
  states: z.array(z.string().trim().min(2).max(10)).min(1, 'Choose at least one state and one language.'),
  languages: z.array(languageCodeSchema).min(1, 'Choose at least one state and one language.'),
  assignedReviewerId: safeIdString.nullable().optional(),
  asyncTranslation: z.boolean().optional(),
  saveAsDraft: z.boolean().optional(),
  provider: z.enum(['Claude', 'Gemini', 'MyMemory']).nullable().optional(),
});

export const patchOrderBodySchema = z.object({
  action: z.string().trim().min(1, 'Action is required.').max(64),
  lang: languageCodeSchema.optional(),
  title: z.string().max(300).optional(),
  text: z.string().max(300000).optional(),
  content: z.string().max(300000).optional(),
  number: z.string().trim().max(100).optional(),
  description: z.string().max(2000).optional(),
  category: z.string().trim().max(80).optional(),
  department: z.string().trim().max(180).optional(),
  issueDate: z.string().trim().max(40).optional(),
  effectiveDate: z.string().trim().max(40).optional(),
  sourceLanguage: languageCodeSchema.optional(),
  states: z.array(z.string().trim().min(2).max(10)).optional(),
  reviewerId: safeIdString.or(z.literal('')).nullable().optional(),
  reason: z.string().max(500).optional(),
  paragraphIndex: z.coerce.number().int().min(0).max(5000).optional(),
  translateNow: z.boolean().optional(),
  asyncTranslation: z.boolean().optional(),
  provider: z.enum(['Claude', 'Gemini', 'MyMemory']).nullable().optional(),
  expectedVersion: z.coerce.number().int().min(1).optional(),
  idempotencyKey: z.string().trim().max(128).optional(),
  publishAt: z.string().trim().max(64).optional(),
  changeSummary: z.string().trim().max(600).optional(),
  supersededByOrderId: safeIdString.nullable().optional(),
  supersededByNumber: z.string().trim().max(100).nullable().optional(),
  translationsPatch: z
    .record(
      languageCodeSchema,
      z.object({
        title: z.string().max(300).optional(),
        text: z.string().min(1).max(300000),
      })
    )
    .optional(),
});

export const schedulePublishBodySchema = z.object({
  publishAt: z.string().trim().min(10, 'Valid ISO timestamp is required.').max(64),
  changeSummary: z.string().trim().max(600).optional(),
  expectedVersion: z.coerce.number().int().min(1).optional(),
  idempotencyKey: z.string().trim().max(128).optional(),
  reschedule: z.boolean().optional().default(false),
});

export const versionNumberParamSchema = z.object({
  id: safeIdString,
  versionNumber: z.coerce.number().int().min(1).max(10000),
});
