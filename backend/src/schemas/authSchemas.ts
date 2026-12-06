import { z } from 'zod';

export const credentialLoginBodySchema = z.object({
  email: z.string().trim().email('A valid email address is required.').max(160),
  password: z.string().min(1, 'Email and password are required.').max(256),
});

export const googleStartQuerySchema = z.object({
  portal: z.enum(['user', 'admin']).optional().default('user'),
  next: z.string().max(300).optional(),
});
