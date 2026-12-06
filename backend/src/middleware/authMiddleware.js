import { getUserFromToken } from '../services/authService.js';
import { hasAnyPermission, hasPermission } from '../services/rbacService.js';
import { buildErrorBody } from '../utils/apiResponse.js';

export function asyncHandler(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

async function drainMultipartIfNeeded(req) {
  if (!req.headers['content-type']?.toLowerCase().includes('multipart/form-data')) return;
  if (req.readableEnded || req.complete) return;
  await new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      req.removeListener('end', finish);
      req.removeListener('close', finish);
      req.removeListener('error', finish);
      resolve();
    };
    const timer = setTimeout(finish, 2000);
    req.once('end', finish);
    req.once('close', finish);
    req.once('error', finish);
    req.resume();
  });
}

export async function attachUserIfPresent(req, _res, next) {
  const token = req.cookies?.session;
  req.user = token ? await getUserFromToken(token) : null;
  next();
}

export async function requireAuth(req, res, next) {
  const token = req.cookies?.session;
  const user = token ? await getUserFromToken(token) : null;
  if (!user) {
    console.warn(`[Auth 401] ${req.method} ${req.originalUrl} hasCookie=${Boolean(token)} cookieHeader=${Boolean(req.headers.cookie)}`);
    await drainMultipartIfNeeded(req);
    return res
      .status(401)
      .json(buildErrorBody(req.requestId || 'unknown', 'UNAUTHORIZED', 'Authentication required. Please sign in again.'));
  }
  req.user = user;
  next();
}

export function requirePermission(permission, message = 'Forbidden: Insufficient permissions.') {
  return async (req, res, next) => {
    const token = req.cookies?.session;
    const user = token ? await getUserFromToken(token) : null;
    if (!user) {
      await drainMultipartIfNeeded(req);
      return res
        .status(401)
        .json(buildErrorBody(req.requestId || 'unknown', 'UNAUTHORIZED', 'Authentication required. Please sign in again.'));
    }
    if (!hasPermission(user, permission)) {
      await drainMultipartIfNeeded(req);
      return res
        .status(403)
        .json(buildErrorBody(req.requestId || 'unknown', 'FORBIDDEN', message));
    }
    req.user = user;
    next();
  };
}

export function requireAnyPermission(permissions = [], message = 'Forbidden: Insufficient permissions.') {
  return async (req, res, next) => {
    const token = req.cookies?.session;
    const user = token ? await getUserFromToken(token) : null;
    if (!user) {
      await drainMultipartIfNeeded(req);
      return res
        .status(401)
        .json(buildErrorBody(req.requestId || 'unknown', 'UNAUTHORIZED', 'Authentication required. Please sign in again.'));
    }
    if (!hasAnyPermission(user, permissions)) {
      await drainMultipartIfNeeded(req);
      return res
        .status(403)
        .json(buildErrorBody(req.requestId || 'unknown', 'FORBIDDEN', message));
    }
    req.user = user;
    next();
  };
}
