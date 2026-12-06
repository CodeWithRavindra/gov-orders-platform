import { z } from 'zod';
import { languageCodeSchema, safeIdString } from './commonSchemas.js';

export const listTranslationJobsQuerySchema = z.object({
  orderId: safeIdString.optional(),
});

export const createTranslationJobBodySchema = z.object({
  orderId: safeIdString,
  languages: z.array(languageCodeSchema).optional(),
  onlyFailed: z.boolean().optional().default(false),
  provider: z.enum(['Claude', 'Gemini', 'MyMemory']).nullable().optional(),
});

export const translationMemoryQuerySchema = z.object({
  q: z.string().max(500).optional(),
  source: languageCodeSchema.optional().default('en'),
  target: languageCodeSchema.optional(),
});
