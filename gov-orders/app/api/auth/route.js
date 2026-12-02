import { NextResponse as N } from 'next/server';
import { cookies } from 'next/headers';
import { db } from '@/lib/db';
import {
  appendAuditLog,
  createSession,
  currentUser,
  getSessionCookieOptions,
  hashPassword,
  revokeCurrentSession,
  sanitizeUser,
  verifyPassword,
} from '@/lib/auth';
import {
  clearAuthFailures,
  getClientIp,
  getRateLimitStatus,
  recordAuthFailure,
} from '@/lib/rateLimit';

export const dynamic = 'force-dynamic';

export const GET = () => {
  const user = currentUser();
  const googleEnabled = Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
  return N.json({ user, googleEnabled });
};

export async function POST(req) {
  let body;
  try {
    body = await req.json();
  } catch {
    return N.json({ error: 'Invalid request payload.' }, { status: 400 });
  }

  const email = String(body?.email || '').trim().toLowerCase();
  const password = String(body?.password || '');

  if (!email || !password) {
    return N.json({ error: 'Email and password are required.' }, { status: 400 });
  }

  const ip = getClientIp(req);
  const ipKey = `ip:${ip}`;
  const accountKey = `acct:${ip}:${email}`;

  const ipStatus = getRateLimitStatus(ipKey);
  const acctStatus = getRateLimitStatus(accountKey);
  if (ipStatus.blocked || acctStatus.blocked) {
    const waitSec = Math.max(ipStatus.retryAfterSeconds, acctStatus.retryAfterSeconds);
    return N.json(
      {
        error: `Too many failed login attempts. Please try again in ${Math.ceil(waitSec / 60)} minute(s).`,
        retryAfterSeconds: waitSec,
      },
      {
        status: 429,
        headers: { 'Retry-After': String(waitSec) },
      }
    );
  }

  const d = db.get();
  const u = d.users.find((x) => x.email.toLowerCase() === email);

  if (!u) {
    recordAuthFailure(ipKey);
    recordAuthFailure(accountKey);
    return N.json({ error: 'Incorrect email or password.' }, { status: 401 });
  }

  const pwCheck = verifyPassword(password, u.password);
  if (!pwCheck.ok) {
    recordAuthFailure(ipKey);
    recordAuthFailure(accountKey);
    return N.json({ error: 'Incorrect email or password.' }, { status: 401 });
  }

  if (u.active === false) {
    appendAuditLog(d, { id: u.id, email: u.email, role: u.role }, 'LOGIN_BLOCKED_INACTIVE', u.email);
    db.save(d);
    return N.json(
      { error: 'This account has been deactivated. Contact a Super Administrator.' },
      { status: 403 }
    );
  }

  // Upgrade legacy SHA-256 hash to salted scrypt on successful login
  if (pwCheck.needsRehash) {
    u.password = hashPassword(password);
  }

  clearAuthFailures(ipKey);
  clearAuthFailures(accountKey);

  appendAuditLog(d, { id: u.id, email: u.email, role: u.role }, 'LOGIN_SUCCESS', u.email);
  db.save(d);

  const { token, maxAge } = createSession(u);
  cookies().set('session', token, getSessionCookieOptions(maxAge));

  return N.json({ ok: true, user: sanitizeUser(u) });
}

export function DELETE() {
  const u = currentUser();
  if (u) {
    const d = db.get();
    appendAuditLog(d, u, 'LOGOUT', u.email);
    db.save(d);
  }
  revokeCurrentSession();
  cookies().set('session', '', getSessionCookieOptions(0));
  return N.json({ ok: true });
}
