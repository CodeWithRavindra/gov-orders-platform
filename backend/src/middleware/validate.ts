import type { NextFunction, Request, Response } from 'express';
import type { ZodError, ZodTypeAny } from 'zod';
import { sendError } from '../utils/apiResponse.js';

export interface ValidationSchemas {
  body?: ZodTypeAny;
  query?: ZodTypeAny;
  params?: ZodTypeAny;
}

function formatZodIssues(err: ZodError) {
  return err.issues.map((issue) => ({
    path: issue.path.join('.') || 'root',
    message: issue.message,
    code: issue.code,
  }));
}

export function validateRequest(schemas: ValidationSchemas) {
  return (req: Request, res: Response, next: NextFunction) => {
    const validated: { body?: unknown; query?: unknown; params?: unknown } = {
      ...(req.validated || {}),
    };

    if (schemas.params) {
      const parsed = schemas.params.safeParse(req.params);
      if (!parsed.success) {
        const first = parsed.error.issues[0];
        return sendError(
          req,
          res,
          400,
          'VALIDATION_ERROR',
          first?.message || 'Invalid route parameters.',
          formatZodIssues(parsed.error)
        );
      }
      req.params = parsed.data as Record<string, string>;
      validated.params = parsed.data;
    }

    if (schemas.query) {
      const parsed = schemas.query.safeParse(req.query);
      if (!parsed.success) {
        const first = parsed.error.issues[0];
        return sendError(
          req,
          res,
          400,
          'VALIDATION_ERROR',
          first?.message || 'Invalid query parameters.',
          formatZodIssues(parsed.error)
        );
      }
      validated.query = parsed.data;
    }

    if (schemas.body) {
      const parsed = schemas.body.safeParse(req.body);
      if (!parsed.success) {
        const first = parsed.error.issues[0];
        return sendError(
          req,
          res,
          400,
          'VALIDATION_ERROR',
          first?.message || 'Invalid request payload.',
          formatZodIssues(parsed.error)
        );
      }
      req.body = parsed.data;
      validated.body = parsed.data;
    }

    req.validated = validated;
    return next();
  };
}
