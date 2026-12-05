import { cookies } from 'next/headers';

const BACKEND_URL = (process.env.BACKEND_URL || 'http://127.0.0.1:5000').replace(/\/+$/, '');

function buildCookieHeader() {
  const token = cookies().get('session')?.value;
  return token ? `session=${token}` : '';
}

export async function getServerSession() {
  const cookieHeader = buildCookieHeader();
  if (!cookieHeader) return null;

  try {
    const res = await fetch(`${BACKEND_URL}/api/auth`, {
      headers: { cookie: cookieHeader },
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data?.user || null;
  } catch {
    return null;
  }
}

export async function getServerOrder(orderId) {
  const cookieHeader = buildCookieHeader();
  if (!cookieHeader) return { status: 401, order: null };

  try {
    const res = await fetch(`${BACKEND_URL}/api/orders/${encodeURIComponent(orderId)}`, {
      headers: { cookie: cookieHeader },
      cache: 'no-store',
    });
    if (!res.ok) {
      return { status: res.status, order: null };
    }
    const order = await res.json();
    return { status: 200, order };
  } catch {
    return { status: 503, order: null };
  }
}
