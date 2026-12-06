import { DatabaseConfigError } from '../config/db.js';
import { env } from '../config/env.js';
import { AppError } from '../errors/AppError.js';
import { buildErrorBody, defaultErrorCodeForStatus } from '../utils/apiResponse.js';

export function notFoundHandler(req, res) {
  res
    .status(404)
    .json(buildErrorBody(req.requestId || 'unknown', 'ENDPOINT_NOT_FOUND', 'API endpoint not found.'));
}

export function errorHandler(err, req, res, _next) {
  const requestId = req?.requestId || 'unknown';

  if (res.headersSent) {
    console.error(`[API Error post-headers] [${requestId}]`, err);
    return;
  }

  if (err instanceof DatabaseConfigError) {
    const safeMsg = env.isProduction
      ? 'Database service is temporarily unavailable.'
      : err.message;
    return res
      .status(503)
      .json(buildErrorBody(requestId, 'DATABASE_UNAVAILABLE', safeMsg));
  }

  if (err instanceof AppError) {
    return res
      .status(err.status)
      .json(buildErrorBody(requestId, err.errorCode, err.message, err.details));
  }

  if (err?.status && err.status >= 400 && err.status < 600) {
    const code = err.errorCode || defaultErrorCodeForStatus(err.status);
    return res
      .status(err.status)
      .json(buildErrorBody(requestId, code, err.message || 'Request failed.', err.details));
  }

  console.error(`[API Error] [${requestId}]`, err);
  const message = env.isProduction
    ? 'An unexpected internal error occurred.'
    : err?.message || 'Internal server error.';

  return res.status(500).json(buildErrorBody(requestId, 'INTERNAL_ERROR', message));
}
