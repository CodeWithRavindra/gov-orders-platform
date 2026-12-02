import { NextResponse as N } from 'next/server';
import crypto from 'crypto';
import { db } from '@/lib/db';
import { ROLES } from '@/lib/rbac';
import {
  appendAuditLog,
  createSession,
  getSessionCookieOptions,
  verifyOAuthState,
} from '@/lib/auth';

export const dynamic = 'force-dynamic';

function getOrigin(req) {
  const envUrl = process.env.NEXT_PUBLIC_APP_URL;
  if (envUrl) return envUrl.replace(/\/+$/, '');
  const proto = req.headers.get('x-forwarded-proto') || req.nextUrl.protocol.replace(':', '') || 'http';
  const host = req.headers.get('x-forwarded-host') || req.headers.get('host') || req.nextUrl.host;
  return `${proto}://${host}`;
}

function redirectLoginError(origin, code) {
  const res = N.redirect(`${origin}/login?error=${encodeURIComponent(code)}`);
  res.cookies.set('oauth_state', '', getSessionCookieOptions(0));
  return res;
}

export async function GET(req) {
  const origin = getOrigin(req);
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;

  if (!clientId || !clientSecret) {
    return redirectLoginError(origin, 'google_not_configured');
  }

  const sp = req.nextUrl.searchParams;
  if (sp.get('error')) {
    return redirectLoginError(origin, 'google_cancelled');
  }

  const code = sp.get('code');
  const state = sp.get('state');
  const cookieState = req.cookies.get('oauth_state')?.value;
  const verifiedState = verifyOAuthState(state, cookieState);

  if (!code || !verifiedState) {
    return redirectLoginError(origin, 'invalid_oauth_state');
  }

  const redirectUri = `${origin}/api/auth/google/callback`;

  try {
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
      }).toString(),
    });

    const tokenJson = await tokenRes.json().catch(() => ({}));
    if (!tokenRes.ok || !tokenJson.access_token) {
      return redirectLoginError(origin, 'google_token_failed');
    }

    const profileRes = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: { Authorization: `Bearer ${tokenJson.access_token}` },
    });
    const profile = await profileRes.json().catch(() => ({}));

    if (!profileRes.ok || !profile.email || profile.email_verified !== true) {
      return redirectLoginError(origin, 'email_unverified');
    }

    const email = String(profile.email).trim().toLowerCase();
    const d = db.get();
    let u = d.users.find((x) => x.email.toLowerCase() === email);

    if (u) {
      if (u.active === false) {
        appendAuditLog(d, { id: u.id, email: u.email, role: u.role }, 'LOGIN_BLOCKED_INACTIVE', u.email);
        db.save(d);
        return redirectLoginError(origin, 'account_deactivated');
      }
      u.googleSub = u.googleSub || profile.sub;
      u.authProvider = u.authProvider || 'google';
    } else {
      // New Google accounts default strictly to lowest-privilege CITIZEN role
      u = {
        id: 'u-' + crypto.randomUUID().slice(0, 6),
        name: String(profile.name || email.split('@')[0]).trim(),
        email,
        password: null,
        role: ROLES.CITIZEN,
        dept: 'Public Citizen Account',
        active: true,
        tokenVersion: 1,
        extraPermissions: [],
        authProvider: 'google',
        googleSub: profile.sub,
        createdAt: new Date().toISOString(),
      };
      d.users.push(u);
      appendAuditLog(d, { id: u.id, email: u.email, role: u.role }, 'USER_PROVISIONED_GOOGLE', u.email);
    }

    appendAuditLog(d, { id: u.id, email: u.email, role: u.role }, 'LOGIN_SUCCESS_GOOGLE', u.email);
    db.save(d);

    const { token, maxAge } = createSession(u);

    const nextPath = verifiedState.next;
    let dest = u.role === ROLES.CITIZEN ? '/citizen' : '/dashboard';
    if (nextPath && nextPath.startsWith('/') && !nextPath.startsWith('//')) {
      if (!(u.role === ROLES.CITIZEN && nextPath.startsWith('/dashboard'))) {
        dest = nextPath;
      }
    }

    const res = N.redirect(`${origin}${dest}`);
    res.cookies.set('oauth_state', '', getSessionCookieOptions(0));
    res.cookies.set('session', token, getSessionCookieOptions(maxAge));
    return res;
  } catch {
    return redirectLoginError(origin, 'google_failed');
  }
}
