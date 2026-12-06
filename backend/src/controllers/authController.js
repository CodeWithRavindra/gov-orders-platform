import crypto from 'crypto';
import { env } from '../config/env.js';
import { appendAuditLog, getCollections } from '../models/collections.js';
import {
  createSession,
  getSessionCookieOptions,
  getUserFromToken,
  hashPassword,
  revokeSessionByToken,
  sanitizeUser,
  signOAuthState,
  verifyOAuthState,
  verifyPassword,
} from '../services/authService.js';
import { ROLES } from '../services/rbacService.js';
import {
  clearAuthFailures,
  getClientIp,
  getRateLimitStatus,
  recordAuthFailure,
} from '../services/rateLimitService.js';

function getFrontendOrigin(req) {
  if (process.env.FRONTEND_URL) {
    return process.env.FRONTEND_URL.trim().replace(/\/+$/, '');
  }
  const refOrOrigin = req.headers.origin || req.headers.referer;
  if (refOrOrigin) {
    try {
      const u = new URL(refOrOrigin);
      if (!u.hostname.endsWith('google.com')) {
        return u.origin;
      }
    } catch {}
  }
  const fwdHost = (req.headers['x-forwarded-host'] || '').split(',')[0].trim();
  const fwdProto = (req.headers['x-forwarded-proto'] || req.protocol || 'http').split(',')[0].trim();
  if (fwdHost) {
    return `${fwdProto}://${fwdHost}`;
  }
  const host = (req.headers.host || 'localhost:3000').split(',')[0].trim();
  return `${fwdProto}://${host}`;
}

function redirectLoginError(res, origin, code, portal) {
  res.cookie('oauth_state', '', getSessionCookieOptions(0));
  const portalQuery = portal === 'admin' ? '&portal=admin' : portal === 'user' ? '&portal=user' : '';
  return res.redirect(`${origin}/login?error=${encodeURIComponent(code)}${portalQuery}`);
}

export async function getSessionInfo(req, res) {
  const token = req.cookies?.session;
  const user = token ? await getUserFromToken(token) : null;
  const googleEnabled = Boolean(env.googleClientId && env.googleClientSecret);
  res.json({ user, googleEnabled, demoEnabled: env.enableDemoAccounts });
}

const DEMO_EMAILS = new Set([
  'admin@gov.in',
  'official@gov.in',
  'reviewer@gov.in',
  'reviewer2@gov.in',
  'citizen@gov.in',
]);

export async function loginWithCredentials(req, res) {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');

  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required.' });
  }

  if (!env.enableDemoAccounts && DEMO_EMAILS.has(email)) {
    return res.status(403).json({
      error: 'Demo accounts are disabled in production mode. Sign in with official credentials or Google OAuth.',
    });
  }

  const ip = getClientIp(req);
  const ipKey = `ip:${ip}`;
  const accountKey = `acct:${ip}:${email}`;

  const ipStatus = getRateLimitStatus(ipKey);
  const acctStatus = getRateLimitStatus(accountKey);
  if (ipStatus.blocked || acctStatus.blocked) {
    const waitSec = Math.max(ipStatus.retryAfterSeconds, acctStatus.retryAfterSeconds);
    res.setHeader('Retry-After', String(waitSec));
    return res.status(429).json({
      error: `Too many failed login attempts. Please try again in ${Math.ceil(waitSec / 60)} minute(s).`,
      retryAfterSeconds: waitSec,
    });
  }

  const { users } = await getCollections();
  const u = await users.findOne({ email });

  if (!u) {
    recordAuthFailure(ipKey);
    recordAuthFailure(accountKey);
    return res.status(401).json({ error: 'Incorrect email or password.' });
  }

  const pwCheck = verifyPassword(password, u.password);
  if (!pwCheck.ok) {
    recordAuthFailure(ipKey);
    recordAuthFailure(accountKey);
    return res.status(401).json({ error: 'Incorrect email or password.' });
  }

  if (u.active === false) {
    await appendAuditLog({ id: u.id, email: u.email, role: u.role }, 'LOGIN_BLOCKED_INACTIVE', u.email);
    return res.status(403).json({
      error: 'This account has been deactivated. Contact a Super Administrator.',
    });
  }

  if (pwCheck.needsRehash) {
    await users.updateOne({ id: u.id }, { $set: { password: hashPassword(password) } });
  }

  clearAuthFailures(ipKey);
  clearAuthFailures(accountKey);

  await appendAuditLog({ id: u.id, email: u.email, role: u.role }, 'LOGIN_SUCCESS', u.email);

  const { token, maxAge } = await createSession(u);
  res.cookie('session', token, getSessionCookieOptions(maxAge));
  return res.json({ ok: true, user: sanitizeUser(u) });
}

export async function logout(req, res) {
  const token = req.cookies?.session;
  const u = token ? await getUserFromToken(token) : null;
  if (u) {
    await appendAuditLog(u, 'LOGOUT', u.email);
  }
  await revokeSessionByToken(token);
  res.cookie('session', '', getSessionCookieOptions(0));
  res.json({ ok: true });
}

export function startGoogleOAuth(req, res) {
  const origin = getFrontendOrigin(req);
  const portal = req.query?.portal === 'admin' ? 'admin' : 'user';
  if (!env.googleClientId || !env.googleClientSecret) {
    return redirectLoginError(res, origin, 'google_not_configured', portal);
  }

  const rawNext = String(req.query?.next || '');
  const safeNext = rawNext.startsWith('/') && !rawNext.startsWith('//') ? rawNext : '';

  const state = signOAuthState(safeNext, origin, portal);
  const redirectUri = `${origin}/api/auth/google/callback`;

  const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  authUrl.searchParams.set('client_id', env.googleClientId);
  authUrl.searchParams.set('redirect_uri', redirectUri);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('scope', 'openid email profile');
  authUrl.searchParams.set('state', state);
  authUrl.searchParams.set('prompt', 'select_account');

  res.cookie('oauth_state', state, getSessionCookieOptions(600));
  return res.redirect(authUrl.toString());
}

export async function handleGoogleCallback(req, res) {
  const origin = getFrontendOrigin(req);
  if (!env.googleClientId || !env.googleClientSecret) {
    return redirectLoginError(res, origin, 'google_not_configured');
  }

  if (req.query?.error) {
    return redirectLoginError(res, origin, 'google_cancelled');
  }

  const code = String(req.query?.code || '');
  const state = String(req.query?.state || '');
  const cookieState = req.cookies?.oauth_state;
  const verifiedState = verifyOAuthState(state, cookieState);

  if (!code || !verifiedState) {
    return redirectLoginError(res, origin, 'invalid_oauth_state');
  }

  const callbackOrigin = verifiedState.origin || origin;
  const portal = verifiedState.portal === 'admin' ? 'admin' : 'user';
  const redirectUri = `${callbackOrigin}/api/auth/google/callback`;

  try {
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: env.googleClientId,
        client_secret: env.googleClientSecret,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
      }).toString(),
    });

    const tokenJson = await tokenRes.json().catch(() => ({}));
    if (!tokenRes.ok || !tokenJson.access_token) {
      console.error('[Google OAuth token error]', tokenRes.status, tokenJson?.error, tokenJson?.error_description);
      const detail = tokenJson?.error ? String(tokenJson.error) : '';
      res.cookie('oauth_state', '', getSessionCookieOptions(0));
      return res.redirect(
        `${callbackOrigin}/login?error=google_token_failed&portal=${portal}${detail ? `&detail=${encodeURIComponent(detail)}` : ''}`
      );
    }

    const profileRes = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: { Authorization: `Bearer ${tokenJson.access_token}` },
    });
    const profile = await profileRes.json().catch(() => ({}));

    if (!profileRes.ok || !profile.email || profile.email_verified !== true) {
      return redirectLoginError(res, callbackOrigin, 'email_unverified', portal);
    }

    const email = String(profile.email).trim().toLowerCase();
    const isAllowlistedAdmin = env.adminGoogleEmails.includes(email);
    const { users } = await getCollections();
    let u = await users.findOne({ email });

    if (u) {
      if (u.active === false) {
        await appendAuditLog({ id: u.id, email: u.email, role: u.role }, 'LOGIN_BLOCKED_INACTIVE', u.email);
        return redirectLoginError(res, callbackOrigin, 'account_deactivated', portal);
      }
      const updates = {
        googleSub: u.googleSub || profile.sub,
        authProvider: u.authProvider || 'google',
      };
      if (portal === 'admin' && isAllowlistedAdmin && u.role === ROLES.CITIZEN) {
        updates.role = ROLES.SUPER_ADMIN;
        updates.dept = 'National Digital Governance Authority';
        u = { ...u, ...updates };
        await appendAuditLog({ id: u.id, email: u.email, role: ROLES.SUPER_ADMIN }, 'USER_PROMOTED_ADMIN_GOOGLE', u.email);
      }
      await users.updateOne({ id: u.id }, { $set: updates });
    } else {
      const assignAdmin = portal === 'admin' && isAllowlistedAdmin;
      u = {
        id: 'u-' + crypto.randomUUID().slice(0, 6),
        name: String(profile.name || email.split('@')[0]).trim(),
        email,
        password: null,
        role: assignAdmin ? ROLES.SUPER_ADMIN : ROLES.CITIZEN,
        dept: assignAdmin ? 'National Digital Governance Authority' : 'Public Citizen Account',
        active: true,
        tokenVersion: 1,
        extraPermissions: [],
        authProvider: 'google',
        googleSub: profile.sub,
        createdAt: new Date().toISOString(),
      };
      await users.insertOne(u);
      await appendAuditLog(
        { id: u.id, email: u.email, role: u.role },
        assignAdmin ? 'ADMIN_PROVISIONED_GOOGLE' : 'USER_PROVISIONED_GOOGLE',
        u.email
      );
    }

    if (portal === 'admin' && u.role === ROLES.CITIZEN) {
      await appendAuditLog({ id: u.id, email: u.email, role: u.role }, 'GOOGLE_ADMIN_PORTAL_DENIED', u.email);
      return redirectLoginError(res, callbackOrigin, 'admin_access_required', 'admin');
    }

    await appendAuditLog({ id: u.id, email: u.email, role: u.role }, 'LOGIN_SUCCESS_GOOGLE', u.email);
    const { token, maxAge } = await createSession(u);

    const nextPath = verifiedState.next;
    let dest = u.role === ROLES.CITIZEN ? '/citizen' : '/dashboard';
    if (nextPath && nextPath.startsWith('/') && !nextPath.startsWith('//')) {
      if (!(u.role === ROLES.CITIZEN && nextPath.startsWith('/dashboard'))) {
        dest = nextPath;
      }
    }

    res.cookie('oauth_state', '', getSessionCookieOptions(0));
    res.cookie('session', token, getSessionCookieOptions(maxAge));
    return res.redirect(`${callbackOrigin}${dest}`);
  } catch {
    return redirectLoginError(res, callbackOrigin, 'google_failed', portal);
  }
}
