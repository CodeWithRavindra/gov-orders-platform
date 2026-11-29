import { NextResponse as N } from 'next/server';
import { db } from '@/lib/db';
import { appendAuditLog, requireAuth } from '@/lib/auth';
import { PERMISSIONS, canAccessOrder, hasAnyPermission } from '@/lib/rbac';
import { enqueueTranslationJob } from '@/lib/translationJobs';

export const dynamic = 'force-dynamic';

export async function POST(_, { params }) {
  const u = requireAuth();
  if (!u) return N.json({ error: 'Authentication required.' }, { status: 401 });

  if (!hasAnyPermission(u, [PERMISSIONS.ORDERS_TRANSLATE, PERMISSIONS.TRANSLATIONS_EDIT])) {
    return N.json({ error: 'Forbidden' }, { status: 403 });
  }

  const d = db.get();
  const prevJob = (d.translationJobs || []).find((j) => j.id === params.jobId);
  if (!prevJob) return N.json({ error: 'Translation job not found.' }, { status: 404 });

  const order = d.orders.find((o) => o.id === prevJob.orderId);
  if (!order || !canAccessOrder(u, order)) return N.json({ error: 'Forbidden' }, { status: 403 });

  const failedLangs = Object.entries(prevJob.perLanguage || {})
    .filter(([, info]) => info.status === 'failed' || info.status === 'partial_failed')
    .map(([lang]) => lang);

  const targetLanguages = failedLangs.length ? failedLangs : prevJob.targetLanguages;
  const retryJob = enqueueTranslationJob({
    orderId: order.id,
    targetLanguages,
    actor: u,
    onlyFailed: true,
    preferredProvider: prevJob.preferredProvider,
  });

  const fresh = db.get();
  appendAuditLog(fresh, u, 'TRANSLATION_JOB_RETRIED', order.number, `Retried ${prevJob.id} -> ${retryJob.id}`);
  db.save(fresh);

  return N.json({ job: retryJob }, { status: 202 });
}
