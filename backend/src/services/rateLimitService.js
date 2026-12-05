const g = globalThis;
const store = (g.__authRateLimit ??= new Map());

const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES = 5;

function cleanup(entry, now) {
  if (!entry) return [];
  return entry.filter((ts) => now - ts < WINDOW_MS);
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
