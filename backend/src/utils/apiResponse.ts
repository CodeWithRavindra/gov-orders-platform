import type { NextFunction, Request, Response } from 'express';
import type { ApiErrorBody, ApiSuccessBody } from '../types/domain.js';

export function buildErrorBody(
  requestId: string,
  errorCode: string,
  message: string,
  details?: unknown
): ApiErrorBody {
  const payload: ApiErrorBody = {
    success: false,
    errorCode,
    message,
    error: message,
    requestId: requestId || 'unknown',
  };
  if (details !== undefined) {
    payload.details = details;
  }
  return payload;
}

export function sendError(
  req: Request,
  res: Response,
  status: number,
  errorCode: string,
  message: string,
  details?: unknown
): Response {
  return res.status(status).json(buildErrorBody(req.requestId || 'unknown', errorCode, message, details));
}

export function sendSuccess<T>(
  req: Request,
  res: Response,
  data: T,
  status = 200,
  meta?: Record<string, unknown>
): Response {
  const body: ApiSuccessBody<T> = {
    success: true,
    data,
    ...(meta ? { meta } : {}),
    requestId: req.requestId || 'unknown',
  };
  return res.status(status).json(body);
}

/**
 * Ensures every JSON response under /api/v1 follows a consistent
 * { success, data, meta?, requestId } envelope without altering legacy /api/* payloads.
 */
export function v1ResponseEnvelopeMiddleware(req: Request, res: Response, next: NextFunction): void {
  req.isApiV1 = true;
  const originalJson = res.json.bind(res);

  res.json = (body: unknown): Response => {
    if (res.statusCode >= 400) {
      if (body && typeof body === 'object' && 'success' in body && (body as { success?: unknown }).success === false) {
        return originalJson(body);
      }
      const obj = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
      const msg = String(obj.message || obj.error || 'Request failed.');
      const code = String(obj.errorCode || defaultErrorCodeForStatus(res.statusCode));
      return originalJson(buildErrorBody(req.requestId || 'unknown', code, msg, obj.details));
    }

    if (body && typeof body === 'object' && 'success' in body) {
      return originalJson(body);
    }

    if (
      body &&
      typeof body === 'object' &&
      !Array.isArray(body) &&
      'items' in body &&
      'total' in body &&
      'page' in body
    ) {
      const paged = body as Record<string, unknown>;
      const { items, total, page, limit, totalPages, sortBy, sortDir, ...rest } = paged;
      return originalJson({
        success: true,
        data: items,
        meta: {
          total,
          page,
          limit,
          totalPages,
          ...(sortBy ? { sortBy } : {}),
          ...(sortDir ? { sortDir } : {}),
          ...rest,
        },
        requestId: req.requestId || 'unknown',
      });
    }

    return originalJson({
      success: true,
      data: body,
      requestId: req.requestId || 'unknown',
    });
  };

  next();
}

export function defaultErrorCodeForStatus(status: number): string {
  if (status === 400) return 'BAD_REQUEST';
  if (status === 401) return 'UNAUTHORIZED';
  if (status === 403) return 'FORBIDDEN';
  if (status === 404) return 'NOT_FOUND';
  if (status === 409) return 'CONFLICT';
  if (status === 413) return 'PAYLOAD_TOO_LARGE';
  if (status === 429) return 'RATE_LIMITED';
  if (status === 503) return 'SERVICE_UNAVAILABLE';
  return 'INTERNAL_ERROR';
}
