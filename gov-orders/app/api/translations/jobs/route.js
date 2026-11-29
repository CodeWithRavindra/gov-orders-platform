import { NextResponse as N } from 'next/server';
import { db } from '@/lib/db';
import { appendAuditLog, requireAuth } from '@/lib/auth';
import { PERMISSIONS, canAccessOrder, hasAnyPermission } from '@/lib/rbac';
import { enqueueTranslationJob } from '@/lib/translationJobs';

export const dynamic = 'force-dynamic';

export function GET(req) {
  const u = requireAuth();
  if (!u) return N.json({ error: 'Authentication required.' }, { status: 401 });

  const orderId = req.nextUrl.searchParams.get('orderId');
  const d = db.get();

  if (orderId) {
    const order = d.orders.find((o) => o.id === orderId);
    if (!order) return N.json({ error: 'Order not found.' }, { status: 404 });
    if (!canAccessOrder(u, order)) return N.json({ error: 'Forbidden' }, { status: 403 });
    const jobs = (d.translationJobs || []).filter((j) => j.orderId === orderId);
    return N.json({ jobs });
  }

  const accessibleIds = new Set(d.orders.filter((o) => canAccessOrder(u, o)).map((o) => o.id));
  const jobs = (d.translationJobs || []).filter((j) => accessibleIds.has(j.orderId));
  return N.json({ jobs });
}

export async function POST(req) {
  const u = requireAuth();
  if (!u) return N.json({ error: 'Authentication required.' }, { status: 401 });

  if (!hasAnyPermission(u, [PERMISSIONS.ORDERS_TRANSLATE, PERMISSIONS.TRANSLATIONS_EDIT])) {
    return N.json({ error: 'Forbidden: Missing translation permission.' }, { status: 403 });
  }

  const b = await req.json();
  const orderId = String(b.orderId || '');
  const d = db.get();
  const order = d.orders.find((o) => o.id === orderId);
  if (!order) return N.json({ error: 'Order not found.' }, { status: 404 });
  if (!canAccessOrder(u, order)) return N.json({ error: 'Forbidden' }, { status: 403 });
  if (order.status === 'published') return N.json({ error: 'Unpublish order before re-translating.' }, { status: 400 });
  if (order.processingStatus === 'failed' || !order.content?.trim()) {
    return N.json({ error: 'Cannot translate while source extraction has failed.' }, { status: 400 });
  }

  const targetLanguages = Array.isArray(b.languages) && b.languages.length ? b.languages : order.languages;
  const job = enqueueTranslationJob({
    orderId: order.id,
    targetLanguages,
    actor: u,
    onlyFailed: Boolean(b.onlyFailed),
    preferredProvider: b.provider || null,
  });

  const fresh = db.get();
  appendAuditLog(fresh, u, 'TRANSLATION_JOB_ENQUEUED', order.number, `Job ${job.id} (${targetLanguages.join(',')})`);
  db.save(fresh);

  return N.json({ job }, { status: 202 });
}
