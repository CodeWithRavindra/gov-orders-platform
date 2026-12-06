import { z } from 'zod';
import { LANG_CODES, safeIdString } from './commonSchemas.js';

export const aiLanguageSchema = z
  .string()
  .trim()
  .refine((v) => v === 'auto' || LANG_CODES.includes(v), {
    message: `Language must be 'auto' or one of: ${LANG_CODES.join(', ')}.`,
  });

export const aiProviderSchema = z.enum(['claude', 'gemini', 'auto', 'extractive']);

export const aiAskBodySchema = z.object({
  question: z
    .string()
    .trim()
    .min(3, 'Question must be at least 3 characters.')
    .max(1500, 'Question cannot exceed 1500 characters.'),
  language: aiLanguageSchema.optional().default('auto'),
  orderId: safeIdString.optional(),
  state: z.string().trim().max(16).optional(),
  category: z.string().trim().max(64).optional(),
  provider: aiProviderSchema.optional(),
});

export const aiSummarizeBodySchema = z.object({
  orderId: safeIdString,
  language: aiLanguageSchema.optional().default('auto'),
  provider: aiProviderSchema.optional(),
});

export const aiHistoryQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  orderId: safeIdString.optional(),
});

export const aiFeedbackBodySchema = z.object({
  interactionId: safeIdString,
  helpful: z.boolean(),
  rating: z.coerce.number().int().min(1).max(5).optional(),
  comment: z.string().trim().max(500).optional(),
});
