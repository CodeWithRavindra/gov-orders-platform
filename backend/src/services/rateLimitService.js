import { buildErrorBody } from '../utils/apiResponse.js';

const g = globalThis;
const store = (g.__authRateLimit ??= new Map());
const endpointStore = (g.__endpointRateLimit ??= new Map());

const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES = 5;

function cleanup(entry, now, winMs = WINDOW_MS) {
  if (!entry) return [];
  return entry.filter((ts) => now - ts < winMs);
}

export function getRateLimitStatus(key) {
  const now = Date.now();
  const timestamps = cleanup(store.get(key), now);
  if (timestamps.length !== (store.get(key)?.length || 0)) {
    if (timestamps.length) store.set(key, timestamps);
    else store.delete(key);
  }
  const blocked = timestamps.length >= MAX_FAILURES;
  const oldest = timestamps[0] || now;
  const retryAfterSeconds = blocked ? Math.max(1, Math.ceil((WINDOW_MS - (now - oldest)) / 1000)) : 0;
  return {
    blocked,
    remaining: Math.max(0, MAX_FAILURES - timestamps.length),
    retryAfterSeconds,
  };
}

export function recordAuthFailure(key) {
  const now = Date.now();
  const timestamps = cleanup(store.get(key), now);
  timestamps.push(now);
  store.set(key, timestamps);
  return getRateLimitStatus(key);
}

export function clearAuthFailures(key) {
  store.delete(key);
}

export function getClientIp(req) {
  const fwd = req.headers?.['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) return fwd.split(',')[0].trim();
  return req.headers?.['x-real-ip'] || req.ip || '127.0.0.1';
}

export function checkSlidingWindowLimit({
  bucket,
  key,
  maxRequests = 30,
  windowMs = 60_000,
}) {
  const now = Date.now();
  const compositeKey = `${bucket}:${key}`;
  const recent = cleanup(endpointStore.get(compositeKey), now, windowMs);
  if (recent.length >= maxRequests) {
    const oldest = recent[0] || now;
    const retryAfterSeconds = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
    endpointStore.set(compositeKey, recent);
    return { allowed: false, remaining: 0, retryAfterSeconds };
  }
  recent.push(now);
  endpointStore.set(compositeKey, recent);
  return {
    allowed: true,
    remaining: Math.max(0, maxRequests - recent.length),
    retryAfterSeconds: 0,
  };
}

export function createEndpointRateLimiter({
  bucket,
  maxRequests = 30,
  windowMs = 60_000,
  message = 'Too many requests. Please slow down and try again shortly.',
}) {
  return (req, res, next) => {
    const actorKey = req.user?.id ? `u:${req.user.id}` : `ip:${getClientIp(req)}`;
    const result = checkSlidingWindowLimit({ bucket, key: actorKey, maxRequests, windowMs });
    res.setHeader('X-RateLimit-Limit', String(maxRequests));
    res.setHeader('X-RateLimit-Remaining', String(result.remaining));
    if (!result.allowed) {
      res.setHeader('Retry-After', String(result.retryAfterSeconds));
      return res
        .status(429)
        .json(buildErrorBody(req.requestId || 'unknown', 'RATE_LIMITED', message));
    }
    return next();
  };
}

export function resetEndpointRateLimits() {
  endpointStore.clear();
  store.clear();
}
