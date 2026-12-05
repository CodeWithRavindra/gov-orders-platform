import { appendAuditLog, getCollections } from '../models/collections.js';
import { PERMISSIONS, ROLES, canAccessOrder, hasAnyPermission } from '../services/rbacService.js';
import { enqueueTranslationJob } from '../services/translationJobsService.js';
import { findExactTmMatch, findSimilarTmSuggestions } from '../services/translationQualityService.js';

export async function listTranslationJobs(req, res) {
  const orderId = req.query?.orderId ? String(req.query.orderId) : '';
  const { orders, translationJobs } = await getCollections();

  if (orderId) {
    const order = await orders.findOne({ id: orderId });
    if (!order) return res.status(404).json({ error: 'Order not found.' });
    if (!canAccessOrder(req.user, order)) return res.status(403).json({ error: 'Forbidden' });
    const jobs = await translationJobs.find({ orderId }).sort({ createdAt: -1 }).toArray();
    return res.json({ jobs });
  }

  const allOrders = await orders.find().toArray();
  const accessibleIds = allOrders.filter((o) => canAccessOrder(req.user, o)).map((o) => o.id);
  const jobs = await translationJobs
    .find({ orderId: { $in: accessibleIds } })
    .sort({ createdAt: -1 })
    .limit(100)
    .toArray();
  return res.json({ jobs });
}

export async function createTranslationJob(req, res) {
  if (!hasAnyPermission(req.user, [PERMISSIONS.ORDERS_TRANSLATE, PERMISSIONS.TRANSLATIONS_EDIT])) {
    return res.status(403).json({ error: 'Forbidden: Missing translation permission.' });
  }

  const b = req.body || {};
  const orderId = String(b.orderId || '');
  const { orders } = await getCollections();
  const order = await orders.findOne({ id: orderId });

  if (!order) return res.status(404).json({ error: 'Order not found.' });
  if (!canAccessOrder(req.user, order)) return res.status(403).json({ error: 'Forbidden' });
  if (order.status === 'published') {
    return res.status(400).json({ error: 'Unpublish order before re-translating.' });
  }
  if (order.processingStatus === 'failed' || !order.content?.trim()) {
    return res.status(400).json({ error: 'Cannot translate while source extraction has failed.' });
  }

  const targetLanguages = Array.isArray(b.languages) && b.languages.length ? b.languages : order.languages;
  const job = await enqueueTranslationJob({
    orderId: order.id,
    targetLanguages,
    actor: req.user,
    onlyFailed: Boolean(b.onlyFailed),
    preferredProvider: b.provider || null,
  });

  await appendAuditLog(
    req.user,
    'TRANSLATION_JOB_ENQUEUED',
    order.number,
    `Job ${job.id} (${targetLanguages.join(',')})`
  );

  return res.status(202).json({ job });
}

export async function retryTranslationJob(req, res) {
  if (!hasAnyPermission(req.user, [PERMISSIONS.ORDERS_TRANSLATE, PERMISSIONS.TRANSLATIONS_EDIT])) {
    return res.status(403).json({ error: 'Forbidden' });
  }

  const { orders, translationJobs } = await getCollections();
  const prevJob = await translationJobs.findOne({ id: req.params.jobId });
  if (!prevJob) return res.status(404).json({ error: 'Translation job not found.' });

  const order = await orders.findOne({ id: prevJob.orderId });
  if (!order || !canAccessOrder(req.user, order)) return res.status(403).json({ error: 'Forbidden' });

  const failedLangs = Object.entries(prevJob.perLanguage || {})
    .filter(([, info]) => info.status === 'failed' || info.status === 'partial_failed')
    .map(([lang]) => lang);

  const targetLanguages = failedLangs.length ? failedLangs : prevJob.targetLanguages;
  const retryJob = await enqueueTranslationJob({
    orderId: order.id,
    targetLanguages,
    actor: req.user,
    onlyFailed: true,
    preferredProvider: prevJob.preferredProvider,
  });

  await appendAuditLog(
    req.user,
    'TRANSLATION_JOB_RETRIED',
    order.number,
    `Retried ${prevJob.id} -> ${retryJob.id}`
  );

  return res.status(202).json({ job: retryJob });
}

export async function queryTranslationMemory(req, res) {
  if (!req.user || req.user.role === ROLES.CITIZEN) {
    return res.status(403).json({ error: 'Forbidden' });
  }

  const q = req.query?.q ? String(req.query.q) : '';
  const src = String(req.query?.source || 'en');
  const tgt = req.query?.target ? String(req.query.target) : '';

  const { translationMemory } = await getCollections();
  const list = await translationMemory.find().toArray();

  if (q && tgt) {
    const exact = findExactTmMatch(list, q, src, tgt);
    const suggestions = findSimilarTmSuggestions(list, q, src, tgt, 5);
    return res.json({ exact, suggestions });
  }

  res.json({
    total: list.length,
    entries: list.slice(-50).reverse(),
  });
}
