import { NextResponse } from 'next/server';

const SECRET = process.env.AUTH_SECRET || 'dev-secret-change-me';

function base64UrlToUint8Array(b64url) {
  const pad = '='.repeat((4 - (b64url.length % 4)) % 4);
  const b64 = (b64url + pad).replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

async function verifySessionTokenEdge(token) {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;

  try {
    const enc = new TextEncoder();
    const key = await crypto.subtle.importKey(
      'raw',
      enc.encode(SECRET),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['verify']
    );
    const sigBytes = base64UrlToUint8Array(sigB64);
    const valid = await crypto.subtle.verify('HMAC', key, sigBytes, enc.encode(payloadB64));
    if (!valid) return null;

    const json = JSON.parse(new TextDecoder().decode(base64UrlToUint8Array(payloadB64)));
    if (!json?.uid || !json?.sid || !json?.exp || json.exp < Date.now()) return null;
    return json;
  } catch {
    return null;
  }
}

export async function middleware(req) {
  const { pathname } = req.nextUrl;
  const isApiProtected =
    pathname.startsWith('/api/orders') ||
    pathname.startsWith('/api/admin') ||
    pathname.startsWith('/api/documents') ||
    pathname.startsWith('/api/translations') ||
    pathname.startsWith('/api/translation-memory');
  const isPageProtected = pathname.startsWith('/dashboard') || pathname.startsWith('/citizen');

  if (!isApiProtected && !isPageProtected) {
    return NextResponse.next();
  }

  const token = req.cookies.get('session')?.value;
  const verified = await verifySessionTokenEdge(token);

  if (!verified) {
    if (isApiProtected) {
      return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
    }
    const loginUrl = new URL('/login', req.url);
    loginUrl.searchParams.set('next', pathname);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    '/dashboard/:path*',
    '/citizen/:path*',
    '/api/orders/:path*',
    '/api/admin/:path*',
    '/api/documents/:path*',
    '/api/translations/:path*',
    '/api/translation-memory/:path*',
  ],
};
