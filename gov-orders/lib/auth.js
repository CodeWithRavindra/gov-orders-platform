import crypto from 'crypto';
import { cookies } from 'next/headers';
import { db, hashScrypt } from './db';
import { getUserPermissions, hasPermission, normalizeRole } from './rbac';

const SECRET = process.env.AUTH_SECRET || 'dev-secret-change-me';
export const SESSION_TTL_SECONDS = 8 * 60 * 60; // 8 hours

export function hashPassword(password) {
  return hashScrypt(password);
}

export function verifyPassword(password, storedHash) {
  if (!storedHash || typeof password !== 'string') return { ok: false, needsRehash: false };

  if (storedHash.startsWith('scrypt$')) {
    const parts = storedHash.split('$');
    if (parts.length !== 3) return { ok: false, needsRehash: false };
    const [, salt, expectedHex] = parts;
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return { ok: false, needsRehash: false };
    return { ok: crypto.timingSafeEqual(derived, expected), needsRehash: false };
  }

  // Legacy SHA-256 fallback (auto-rehashed to scrypt upon successful login)
  const legacyHex = crypto.createHash('sha256').update(password + SECRET).digest('hex');
  const a = Buffer.from(legacyHex, 'hex');
  const b = Buffer.from(storedHash, 'hex');
  if (a.length !== b.length) return { ok: false, needsRehash: false };
  const match = crypto.timingSafeEqual(a, b);
  return { ok: match, needsRehash: match };
}

function signPayload(encodedPayload) {
  return crypto.createHmac('sha256', SECRET).update(encodedPayload).digest('base64url');
}

function timingSafeStringEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

export function getSessionCookieOptions(maxAge = SESSION_TTL_SECONDS) {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: Boolean(process.env.VERCEL || process.env.COOKIE_SECURE === 'true'),
    path: '/',
    maxAge,
  };
}

export function createSession(user) {
  const d = db.get();
  const ttlHours = Number(d.config?.sessionTimeoutHours) || 8;
  const ttlMs = ttlHours * 60 * 60 * 1000;
  const sid = crypto.randomUUID();
  const now = Date.now();
  const exp = now + ttlMs;

  // Prune expired sessions and store active server-side session record
  d.sessions = (d.sessions || []).filter((s) => s.exp > now);
  d.sessions.push({
    sid,
    uid: user.id,
    tv: user.tokenVersion || 1,
    iat: now,
    exp,
  });
  db.save(d);

  const payload = Buffer.from(
    JSON.stringify({
      sid,
      uid: user.id,
      tv: user.tokenVersion || 1,
      iat: now,
      exp,
    })
  ).toString('base64url');

  return {
    token: `${payload}.${signPayload(payload)}`,
    maxAge: Math.floor(ttlMs / 1000),
  };
}

export function revokeCurrentSession() {
  const token = cookies().get('session')?.value;
  if (!token) return;
  const [payload] = token.split('.');
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (parsed?.sid) {
      const d = db.get();
      d.sessions = (d.sessions || []).filter((s) => s.sid !== parsed.sid);
      if (!Array.isArray(d.revokedSessions)) d.revokedSessions = [];
      if (!d.revokedSessions.includes(parsed.sid)) d.revokedSessions.unshift(parsed.sid);
      d.revokedSessions = d.revokedSessions.slice(0, 500);
      db.save(d);
    }
  } catch {}
}

export function revokeUserSessions(data, userId) {
  const u = data.users.find((x) => x.id === userId);
  if (u) u.tokenVersion = (u.tokenVersion || 1) + 1;
  data.sessions = (data.sessions || []).filter((s) => s.uid !== userId);
}

export function sanitizeUser(u) {
  if (!u) return null;
  const role = normalizeRole(u.role);
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    role,
    dept: u.dept,
    active: u.active !== false,
    extraPermissions: Array.isArray(u.extraPermissions) ? u.extraPermissions : [],
    permissions: getUserPermissions({ ...u, role }),
    createdAt: u.createdAt || null,
  };
}

export function currentUser() {
  const token = cookies().get('session')?.value;
  if (!token) return null;

  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  if (!payload || !sig || !timingSafeStringEqual(sig, signPayload(payload))) return null;

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!parsed?.uid || !parsed?.sid || !parsed?.exp || parsed.exp < Date.now()) return null;

    const d = db.get();
    if ((d.revokedSessions || []).includes(parsed.sid)) return null;
    const activeSession = (d.sessions || []).find(
      (s) => s.sid === parsed.sid && s.uid === parsed.uid && s.exp > Date.now()
    );
    // On Vercel serverless functions, separate lambdas do not share /tmp, so valid HMAC + tokenVersion + active check authorizes across lambdas
    if (!activeSession && !process.env.VERCEL) return null;

    const u = d.users.find((x) => x.id === parsed.uid);
    if (!u || u.active === false) return null;
    if ((u.tokenVersion || 1) !== parsed.tv) return null;

    return sanitizeUser(u);
  } catch {
    return null;
  }
}

export function requireAuth() {
  return currentUser();
}

export function requirePermission(permission) {
  const u = currentUser();
  if (!u || !hasPermission(u, permission)) return null;
  return u;
}

export function requireRole(...roles) {
  const u = currentUser();
  if (!u) return null;
  const normAllowed = roles.map(normalizeRole);
  return !roles.length || normAllowed.includes(u.role) ? u : null;
}

export function signOAuthState(nextPath = '') {
  const nonce = crypto.randomBytes(16).toString('base64url');
  const payload = Buffer.from(
    JSON.stringify({ nonce, next: nextPath || '', exp: Date.now() + 10 * 60 * 1000 })
  ).toString('base64url');
  return `${payload}.${signPayload(payload)}`;
}

export function verifyOAuthState(token, cookieToken) {
  if (!token || !cookieToken || !timingSafeStringEqual(token, cookieToken)) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  if (!payload || !sig || !timingSafeStringEqual(sig, signPayload(payload))) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!parsed?.nonce || !parsed?.exp || parsed.exp < Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function appendAuditLog(data, actor, action, target, details = '') {
  if (!Array.isArray(data.auditLogs)) data.auditLogs = [];
  data.auditLogs.unshift({
    id: crypto.randomUUID().slice(0, 8),
    at: new Date().toISOString(),
    actorId: actor?.id || null,
    actorEmail: actor?.email || 'system',
    actorRole: actor?.role || 'SYSTEM',
    action,
    target,
    details,
  });
  if (data.auditLogs.length > 200) data.auditLogs = data.auditLogs.slice(0, 200);
}
