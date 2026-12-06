import { z } from 'zod';
import { languageCodeSchema, stateCodeSchema } from './commonSchemas.js';

export const updateCitizenPrefsSchema = z.object({
  preferredLang: languageCodeSchema.optional(),
  followedStates: z.array(stateCodeSchema).max(50).optional(),
  followedCategories: z.array(z.string().trim().min(1).max(80)).max(30).optional(),
  fontScale: z.enum(['sm', 'md', 'lg']).optional(),
  emailNotifications: z.boolean().optional(),
  bookmarkFolders: z.record(z.string().trim().min(1).max(60), z.array(z.string().max(64)).max(100)).optional(),
});

export const bookmarkBodySchema = z
  .object({
    folder: z.string().trim().max(60).optional(),
  })
  .optional()
  .default({});

export const foldersBodySchema = z.object({
  bookmarkFolders: z.record(z.string().trim().min(1).max(60), z.array(z.string().max(64)).max(100)),
});

export const downloadedBodySchema = z
  .object({
    format: z.string().trim().min(1).max(30).optional().default('original'),
  })
  .optional()
  .default({ format: 'original' });

export const searchHistoryBodySchema = z.object({
  query: z.string().trim().min(2, 'Search query must be at least 2 characters.').max(120),
});

export const notificationsReadBodySchema = z.object({
  id: z.string().trim().max(64).optional(),
  ids: z.array(z.string().trim().max(64)).max(100).optional(),
});

export const citizenFeedbackBodySchema = z.object({
  orderId: z.string().trim().min(1, 'Order ID is required.').max(64),
  issueType: z
    .enum(['incorrect_translation', 'inaccessible_document', 'broken_download', 'general_feedback'])
    .optional()
    .default('general_feedback'),
  lang: languageCodeSchema.or(z.literal('')).optional(),
  details: z
    .string()
    .trim()
    .min(10, 'Please provide at least 10 characters explaining the issue or feedback.')
    .max(2000),
});
