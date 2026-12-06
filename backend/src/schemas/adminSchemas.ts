import { z } from 'zod';
import { languageCodeSchema, safeIdString } from './commonSchemas.js';

export const createUserBodySchema = z
  .object({
    name: z.string().trim().min(1, 'Name, valid email, and password (min 6 characters) are required.').max(120),
    email: z.string().trim().email('Name, valid email, and password (min 6 characters) are required.').max(160),
    password: z.string().min(6, 'Name, valid email, and password (min 6 characters) are required.').max(256),
    role: z.string().trim().min(1, 'Invalid role specified.').max(40),
    dept: z.string().trim().max(180).optional(),
    extraPermissions: z.array(z.string().max(64)).max(10).optional(),
  })
  .strict();

export const updateUserBodySchema = z
  .object({
    userId: safeIdString,
    active: z.boolean().optional(),
    role: z.string().trim().max(40).optional(),
    dept: z.string().trim().max(180).optional(),
    extraPermissions: z.array(z.string().max(64)).max(10).optional(),
    password: z.string().min(6, 'Password must be at least 6 characters.').max(256).optional(),
  })
  .strict();

export const createGlossaryBodySchema = z.object({
  sourceTerm: z.string().trim().min(1, 'Source term is required.').max(200),
  sourceLanguage: languageCodeSchema.optional().default('en'),
  category: z.string().trim().max(80).optional().default('General'),
  translations: z.record(languageCodeSchema, z.string().max(400)).optional().default({}),
});

export const updateGlossaryBodySchema = z.object({
  id: safeIdString,
  sourceTerm: z.string().trim().min(1).max(200).optional(),
  category: z.string().trim().max(80).optional(),
  translations: z.record(languageCodeSchema, z.string().max(400)).optional(),
});

export const glossaryDeleteQuerySchema = z.object({
  id: safeIdString,
});

export const updateSettingsBodySchema = z
  .object({
    departments: z.array(z.string().trim().min(1).max(180)).optional(),
    enabledStates: z.array(z.string().trim().min(2).max(10)).optional(),
    enabledLanguages: z.array(languageCodeSchema).optional(),
    categories: z.array(z.string().trim().min(1).max(80)).optional(),
    sessionTimeoutHours: z.coerce.number().int().min(1).max(72).optional(),
    requireSeparatePublisher: z.boolean().optional(),
  })
  .strict();

export const updateFeedbackBodySchema = z.object({
  status: z.enum(['open', 'in_review', 'resolved', 'dismissed']),
  adminNotes: z.string().max(1500).optional(),
});

export const updateEnquiryBodySchema = z.object({
  status: z.enum(['received', 'in_progress', 'resolved', 'closed']),
  resolutionNote: z.string().max(1500).optional(),
});

export const createAnnouncementBodySchema = z.object({
  title: z.string().trim().min(4, 'Announcement title (min 4 chars) and message (min 10 chars) are required.').max(200),
  body: z.string().trim().min(10, 'Announcement title (min 4 chars) and message (min 10 chars) are required.').max(2000),
  level: z.enum(['info', 'warning', 'urgent']).optional().default('info'),
  pinned: z.boolean().optional().default(false),
  active: z.boolean().optional().default(true),
  linkUrl: z.string().trim().max(300).optional().default(''),
});

export const updateAnnouncementBodySchema = z.object({
  title: z.string().trim().min(4).max(200).optional(),
  body: z.string().trim().min(10).max(2000).optional(),
  pinned: z.boolean().optional(),
  active: z.boolean().optional(),
});

export const auditLogsQuerySchema = z.object({
  action: z.string().trim().max(100).optional(),
  actor: z.string().trim().max(160).optional(),
  from: z.string().trim().max(32).optional(),
  to: z.string().trim().max(32).optional(),
  format: z.enum(['json', 'csv']).optional().default('json'),
  limit: z.coerce.number().int().min(1).max(500).optional().default(150),
});
