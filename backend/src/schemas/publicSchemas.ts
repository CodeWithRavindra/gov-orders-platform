import { z } from 'zod';
import { safeIdString } from './commonSchemas.js';

export const publicListQuerySchema = z.object({
  state: z.string().trim().max(16).optional(),
  q: z.string().trim().max(120).optional(),
  category: z.string().trim().max(80).optional(),
  department: z.string().trim().max(180).optional(),
  sortBy: z.enum(['publishedAt', 'effectiveDate', 'number', 'title']).optional().default('publishedAt'),
  sortDir: z.enum(['asc', 'desc']).optional().default('desc'),
  page: z.coerce.number().int().min(1).max(1000).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
  paginated: z.enum(['0', '1', 'true', 'false']).optional(),
});

export const publicSearchQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  state: z.string().trim().max(16).optional(),
  category: z.string().trim().max(80).optional(),
  department: z.string().trim().max(180).optional(),
  lang: z.string().trim().max(16).optional(),
  from: z.string().trim().max(32).optional(),
  to: z.string().trim().max(32).optional(),
  sort: z.enum(['newest', 'effective', 'title', 'relevance', 'languages']).optional().default('newest'),
  suggest: z.enum(['0', '1']).optional(),
  page: z.coerce.number().int().min(1).max(1000).optional().default(1),
  limit: z.coerce.number().int().min(1).max(50).optional().default(12),
});

export const enquirySubmitBodySchema = z.object({
  name: z.string().trim().min(2, 'Please enter your full name.').max(120),
  email: z.string().trim().email('Please provide a valid email address.').max(160),
  subject: z.string().trim().min(4, 'Please enter a brief subject.').max(200),
  category: z.string().trim().max(80).optional().default('General Enquiry'),
  message: z
    .string()
    .trim()
    .min(15, 'Please enter at least 15 characters describing your enquiry.')
    .max(2500),
});

export const refCodeParamSchema = z.object({
  refCode: safeIdString,
});

export const enquiryLookupQuerySchema = z.object({
  email: z.string().trim().email('Reference code and valid email are required to check status.').max(160),
});
