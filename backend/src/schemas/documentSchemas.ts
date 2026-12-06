import { z } from 'zod';

export const checkDuplicateBodySchema = z.object({
  sha256: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-f0-9]{64}$/, 'sha256 must be a valid 64-character hex digest.')
    .optional()
    .or(z.literal('')),
});

export const fileDispositionQuerySchema = z.object({
  disposition: z.enum(['inline', 'attachment']).optional().default('attachment'),
});
