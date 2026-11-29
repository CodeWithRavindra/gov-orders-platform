import { NextResponse as N } from 'next/server';
import { db } from '@/lib/db';
import { requireAuth } from '@/lib/auth';
import { PERMISSIONS, hasPermission } from '@/lib/rbac';
import { findDuplicateBySha256 } from '@/lib/storage';

export const dynamic = 'force-dynamic';

export async function POST(req) {
  const u = requireAuth();
  if (!u) return N.json({ error: 'Authentication required.' }, { status: 401 });
  if (!hasPermission(u, PERMISSIONS.ORDERS_CREATE)) {
    return N.json({ error: 'Forbidden' }, { status: 403 });
  }

  const b = await req.json();
  const sha256 = String(b?.sha256 || '').trim().toLowerCase();
  if (!sha256) return N.json({ duplicate: null });

  const match = findDuplicateBySha256(db.get().orders, sha256);
  return N.json({
    duplicate: match
      ? { id: match.id, number: match.number, title: match.title, sha256 }
      : null,
  });
}
