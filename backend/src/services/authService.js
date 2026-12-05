import crypto from 'crypto';
import { env } from '../config/env.js';
import { hashScrypt } from '../config/db.js';
import { getCollections, getSystemConfig } from '../models/collections.js';
import { getUserPermissions, normalizeRole, ROLES } from './rbacService.js';

export const SESSION_TTL_SECONDS = 8 * 60 * 60;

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

  const legacyHex = crypto.createHash('sha256').update(password + env.authSecret).digest('hex');
  const a = Buffer.from(legacyHex, 'hex');
  const b = Buffer.from(storedHash, 'hex');
  if (a.length !== b.length) return { ok: false, needsRehash: false };
  const match = crypto.timingSafeEqual(a, b);
  return { ok: match, needsRehash: match };
}

function signPayload(encodedPayload) {
  return crypto.createHmac('sha256', env.authSecret).update(encodedPayload).digest('base64url');
}

function timingSafeStringEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

export function getSessionCookieOptions(maxAgeSeconds = SESSION_TTL_SECONDS) {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.cookieSecure,
    path: '/',
    // Express res.cookie() expects maxAge in milliseconds
    maxAge: Math.max(0, Number(maxAgeSeconds) || 0) * 1000,
  };
}

export async function createSession(user) {
  const [{ sessions }, cfg] = await Promise.all([getCollections(), getSystemConfig()]);
  const ttlHours = Number(cfg?.sessionTimeoutHours) || 8;
  const ttlMs = ttlHours * 60 * 60 * 1000;
  const sid = crypto.randomUUID();
  const now = Date.now();
  const exp = now + ttlMs;

  await sessions.deleteMany({ exp: { $lte: now } });
  await sessions.insertOne({
    sid,
    uid: user.id,
    tv: user.tokenVersion || 1,
    iat: now,
    exp,
  });

  const payload = Buffer.from(
    JSON.stringify({
      sid,
      uid: user.id,
      tv: user.tokenVersion || 1,
      iat: now,
      exp,
      ...(user.role === ROLES.CITIZEN ? { c: { name: user.name, email: user.email } } : {}),
    })
  ).toString('base64url');

  return {
    token: `${payload}.${signPayload(payload)}`,
    maxAge: Math.floor(ttlMs / 1000),
  };
}

export async function revokeSessionByToken(token) {
  if (!token) return;
  const [payload] = token.split('.');
  if (!payload) return;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (parsed?.sid) {
      const { sessions, revokedSessions } = await getCollections();
      await sessions.deleteOne({ sid: parsed.sid });
      await revokedSessions.updateOne(
        { sid: parsed.sid },
        { $set: { sid: parsed.sid, revokedAt: Date.now() } },
        { upsert: true }
      );
    }
  } catch {}
}

export async function revokeUserSessions(userId) {
  const { users, sessions } = await getCollections();
  await users.updateOne({ id: userId }, { $inc: { tokenVersion: 1 } });
  await sessions.deleteMany({ uid: userId });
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

export async function getUserFromToken(token) {
  if (!token) return null;

  const parts = String(token).split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  if (!payload || !sig || !timingSafeStringEqual(sig, signPayload(payload))) return null;

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!parsed?.uid || !parsed?.sid || !parsed?.exp || parsed.exp < Date.now()) return null;

    const { sessions, revokedSessions, users } = await getCollections();
    const isRevoked = await revokedSessions.findOne({ sid: parsed.sid });
    if (isRevoked) return null;

    const activeSession = await sessions.findOne({
      sid: parsed.sid,
      uid: parsed.uid,
      exp: { $gt: Date.now() },
    });
    if (!activeSession) return null;

    const u = await users.findOne({ id: parsed.uid });
    if (!u || u.active === false) return null;
    if ((u.tokenVersion || 1) !== parsed.tv) return null;

    return sanitizeUser(u);
  } catch {
    return null;
  }
}

export function signOAuthState(nextPath = '', origin = '', portal = 'user') {
  const nonce = crypto.randomBytes(16).toString('base64url');
  const payload = Buffer.from(
    JSON.stringify({
      nonce,
      next: nextPath || '',
      origin: origin || '',
      portal: portal === 'admin' ? 'admin' : 'user',
      exp: Date.now() + 10 * 60 * 1000,
    })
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
