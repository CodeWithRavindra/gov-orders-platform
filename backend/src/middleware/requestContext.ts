import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';

const SAFE_REQUEST_ID_RX = /^[A-Za-z0-9_-]{8,64}$/;

export function requestContextMiddleware(req: Request, res: Response, next: NextFunction): void {
  const incoming = String(req.headers['x-request-id'] || '').trim();
  const requestId = SAFE_REQUEST_ID_RX.test(incoming) ? incoming : crypto.randomUUID();
  req.requestId = requestId;
  res.setHeader('X-Request-Id', requestId);
  next();
}
