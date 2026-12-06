import { z } from 'zod';
import { LANGS, STATES } from '../config/constants.js';
import { MAX_FILE_SIZE_BYTES } from '../services/gridfsService.js';

export const LANG_CODES = Object.keys(LANGS) as [string, ...string[]];
export const STATE_CODES = STATES.map((s) => s.code) as [string, ...string[]];

export const safeIdString = z
  .string()
  .trim()
  .min(1, 'Identifier is required.')
  .max(64, 'Identifier is too long.')
  .regex(/^[A-Za-z0-9_-]+$/, 'Identifier contains invalid characters.');

export const idParamSchema = z.object({
  id: safeIdString,
});

export const orderIdParamSchema = z.object({
  orderId: safeIdString,
});

export const jobIdParamSchema = z.object({
  jobId: safeIdString,
});

export const languageCodeSchema = z
  .string()
  .trim()
  .refine((v) => LANG_CODES.includes(v), {
    message: `Language must be one of: ${LANG_CODES.join(', ')}.`,
  });

export const stateCodeSchema = z
  .string()
  .trim()
  .refine((v) => STATE_CODES.includes(v), {
    message: `State must be one of: ${STATE_CODES.join(', ')}.`,
  });

export const fileMetadataSchema = z.object({
  originalname: z.string().trim().min(1, 'Filename is required.').max(255),
  mimetype: z.string().trim().max(120).optional().default('application/octet-stream'),
  size: z
    .number()
    .int()
    .positive('Uploaded document cannot be empty.')
    .max(
      MAX_FILE_SIZE_BYTES,
      `File exceeds maximum allowed size of ${Math.round(MAX_FILE_SIZE_BYTES / (1024 * 1024))} MB.`
    ),
});
