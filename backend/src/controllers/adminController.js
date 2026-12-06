import crypto from 'crypto';
import { escapeRegex } from '../config/constants.js';
import { appendAuditLog, getCollections, getSystemConfig, verifyAuditLogIntegrity } from '../models/collections.js';
import { hashPassword, revokeUserSessions, sanitizeUser } from '../services/authService.js';
import { PERMISSIONS, ROLES, VALID_ROLES, canAccessOrder, hasPermission, normalizeRole } from '../services/rbacService.js';

export async function listUsersAndLogs(_req, res) {
  const { users, auditLogs } = await getCollections();
  const [userDocs, logDocs] = await Promise.all([
    users.find().sort({ createdAt: 1 }).toArray(),
    auditLogs.find().sort({ at: -1 }).limit(40).toArray(),
  ]);

  res.json({
    users: userDocs.map(sanitizeUser),
    auditLogs: logDocs,
  });
}

export async function createUser(req, res) {
  const b = req.body || {};
  const name = String(b.name || '').trim();
  const email = String(b.email || '').trim().toLowerCase();
  const password = String(b.password || '');
  const rawRole = String(b.role || '').trim();
  const role = normalizeRole(rawRole);
  const dept = String(b.dept || '').trim() || 'General Administration';

  if (!name || !email || password.length < 6) {
    return res.status(400).json({
      error: 'Name, valid email, and password (min 6 characters) are required.',
    });
  }
  const knownRoles = new Set([...VALID_ROLES, 'admin', 'super_admin', 'official', 'government_official', 'reviewer', 'translation_reviewer', 'citizen']);
  if (!rawRole || !knownRoles.has(rawRole.toLowerCase()) && !VALID_ROLES.includes(rawRole)) {
    return res.status(400).json({ error: 'Invalid role specified.' });
  }

  const { users } = await getCollections();
  const existing = await users.findOne({ email });
  if (existing) {
    return res.status(409).json({ error: 'A user with that email already exists.' });
  }

  const extraPermissions = Array.isArray(b.extraPermissions)
    ? b.extraPermissions.filter((p) => p === PERMISSIONS.ORDERS_PUBLISH)
    : [];

  const created = {
    id: 'u-' + crypto.randomUUID().slice(0, 6),
    name,
    email,
    password: hashPassword(password),
    role,
    dept,
    active: true,
    tokenVersion: 1,
    extraPermissions,
    createdAt: new Date().toISOString(),
  };

  await users.insertOne(created);
  await appendAuditLog(req.user, 'USER_CREATED', email, `Role: ${role}`);
  res.status(201).json({ user: sanitizeUser(created) });
}

export async function updateUser(req, res) {
  const b = req.body || {};
  const userId = String(b.userId || '');
  if (!userId) return res.status(400).json({ error: 'userId is required.' });

  const { users } = await getCollections();
  const target = await users.findOne({ id: userId });
  if (!target) return res.status(404).json({ error: 'User not found.' });

  const updates = {};
  let shouldRevoke = false;

  if (typeof b.active === 'boolean') {
    if (target.id === req.user.id && b.active === false) {
      return res.status(400).json({
        error: 'You cannot deactivate your own active Super Admin account.',
      });
    }
    updates.active = b.active;
    if (!b.active) shouldRevoke = true;
    await appendAuditLog(req.user, b.active ? 'USER_ACTIVATED' : 'USER_DEACTIVATED', target.email);
  }

  if (b.role) {
    const nextRole = normalizeRole(b.role);
    if (!VALID_ROLES.includes(nextRole)) return res.status(400).json({ error: 'Invalid role.' });
    if (target.id === req.user.id && nextRole !== target.role) {
      return res.status(400).json({
        error: 'You cannot downgrade your own Super Admin role.',
      });
    }
    updates.role = nextRole;
    shouldRevoke = true;
    await appendAuditLog(req.user, 'USER_ROLE_CHANGED', target.email, `Role -> ${nextRole}`);
  }

  if (typeof b.dept === 'string' && b.dept.trim()) {
    updates.dept = b.dept.trim();
  }

  if (Array.isArray(b.extraPermissions)) {
    const filtered = b.extraPermissions.filter((p) => p === PERMISSIONS.ORDERS_PUBLISH);
    updates.extraPermissions = filtered;
    shouldRevoke = true;
    await appendAuditLog(req.user, 'USER_PERMISSIONS_UPDATED', target.email, filtered.join(',') || 'none');
  }

  if (typeof b.password === 'string' && b.password.length >= 6) {
    updates.password = hashPassword(b.password);
    shouldRevoke = true;
    await appendAuditLog(req.user, 'USER_PASSWORD_RESET', target.email);
  }

  if (Object.keys(updates).length) {
    await users.updateOne({ id: target.id }, { $set: updates });
  }
  if (shouldRevoke) {
    await revokeUserSessions(target.id);
  }

  const fresh = await users.findOne({ id: target.id });
  res.json({ user: sanitizeUser(fresh) });
}

export async function listGlossary(_req, res) {
  const { glossary } = await getCollections();
  const terms = await glossary.find().sort({ updatedAt: -1 }).toArray();
  res.json({ glossary: terms });
}

export async function createGlossaryTerm(req, res) {
  const b = req.body || {};
  const sourceTerm = String(b.sourceTerm || '').trim();
  const sourceLanguage = String(b.sourceLanguage || 'en').trim() || 'en';
  const category = String(b.category || 'Official').trim() || 'Official';
  const translations = b.translations && typeof b.translations === 'object' ? b.translations : {};

  if (!sourceTerm || !Object.values(translations).some((v) => String(v || '').trim())) {
    return res.status(400).json({
      error: 'Source term and at least one approved translation are required.',
    });
  }

  const cleanTranslations = {};
  for (const [k, v] of Object.entries(translations)) {
    if (String(v || '').trim()) cleanTranslations[k] = String(v).trim();
  }

  const term = {
    id: 'g-' + crypto.randomUUID().slice(0, 6),
    sourceTerm,
    sourceLanguage,
    category,
    translations: cleanTranslations,
    createdBy: req.user.name,
    updatedAt: new Date().toISOString(),
  };

  const { glossary } = await getCollections();
  await glossary.insertOne(term);
  await appendAuditLog(req.user, 'GLOSSARY_TERM_ADDED', sourceTerm);
  res.status(201).json({ term });
}

export async function updateGlossaryTerm(req, res) {
  const b = req.body || {};
  const id = String(b.id || '');
  const { glossary } = await getCollections();
  const term = await glossary.findOne({ id });
  if (!term) return res.status(404).json({ error: 'Glossary term not found.' });

  const nextTranslations = { ...(term.translations || {}) };
  if (b.translations && typeof b.translations === 'object') {
    for (const [k, v] of Object.entries(b.translations)) {
      if (String(v || '').trim()) nextTranslations[k] = String(v).trim();
      else delete nextTranslations[k];
    }
  }

  const updated = {
    sourceTerm: b.sourceTerm?.trim() || term.sourceTerm,
    category: b.category?.trim() || term.category,
    translations: nextTranslations,
    updatedAt: new Date().toISOString(),
  };

  await glossary.updateOne({ id }, { $set: updated });
  await appendAuditLog(req.user, 'GLOSSARY_TERM_UPDATED', updated.sourceTerm);
  const fresh = await glossary.findOne({ id });
  res.json({ term: fresh });
}

export async function deleteGlossaryTerm(req, res) {
  const id = String(req.query?.id || '');
  const { glossary } = await getCollections();
  const term = await glossary.findOne({ id });
  if (!term) return res.status(404).json({ error: 'Glossary term not found.' });

  await glossary.deleteOne({ id });
  await appendAuditLog(req.user, 'GLOSSARY_TERM_DELETED', term.sourceTerm);
  res.json({ ok: true });
}

export async function getSettings(_req, res) {
  const cfg = await getSystemConfig();
  res.json({ config: cfg });
}

export async function updateSettings(req, res) {
  const b = req.body || {};
  const cfg = await getSystemConfig();
  const updates = {};

  if (Array.isArray(b.departments)) {
    updates.departments = b.departments.map((x) => String(x).trim()).filter(Boolean);
  }
  if (Array.isArray(b.enabledStates)) {
    updates.enabledStates = b.enabledStates.map((x) => String(x).trim()).filter(Boolean);
  }
  if (Array.isArray(b.enabledLanguages)) {
    updates.enabledLanguages = b.enabledLanguages.map((x) => String(x).trim()).filter(Boolean);
  }
  if (Array.isArray(b.categories)) {
    updates.categories = b.categories.map((x) => String(x).trim()).filter(Boolean);
  }
  if (typeof b.sessionTimeoutHours === 'number' && b.sessionTimeoutHours >= 1 && b.sessionTimeoutHours <= 72) {
    updates.sessionTimeoutHours = b.sessionTimeoutHours;
  }
  if (typeof b.requireSeparatePublisher === 'boolean') {
    updates.requireSeparatePublisher = b.requireSeparatePublisher;
  }

  const { config } = await getCollections();
  await config.updateOne({ _id: 'system' }, { $set: { ...cfg, ...updates } }, { upsert: true });
  await appendAuditLog(req.user, 'SETTINGS_UPDATED', 'system-config');
  const next = await getSystemConfig();
  res.json({ config: next });
}

export async function getAnalytics(req, res) {
  const { orders, users, translationJobs, feedback, enquiries, auditLogs } = await getCollections();
  const isSuperAdmin = req.user?.role === ROLES.SUPER_ADMIN || hasPermission(req.user, PERMISSIONS.AUDIT_READ);

  const [allOrderDocs, userDocs, jobsDocs, openFeedbackCount, openEnquiriesCount, recentActivity] =
    await Promise.all([
      orders.find().toArray(),
      isSuperAdmin ? users.find({ role: ROLES.TRANSLATION_REVIEWER }).toArray() : Promise.resolve([]),
      translationJobs.find({ status: { $in: ['failed', 'partial_failed'] } }).sort({ createdAt: -1 }).limit(20).toArray(),
      isSuperAdmin ? feedback.countDocuments({ status: { $in: ['open', 'in_review'] } }) : Promise.resolve(0),
      isSuperAdmin ? enquiries.countDocuments({ status: { $in: ['received', 'in_progress'] } }) : Promise.resolve(0),
      isSuperAdmin ? auditLogs.find().sort({ at: -1 }).limit(15).toArray() : Promise.resolve([]),
    ]);

  const orderDocs = allOrderDocs.filter((o) => canAccessOrder(req.user, o));
  const accessibleIds = new Set(orderDocs.map((o) => o.id));
  const scopedFailedJobs = jobsDocs.filter((j) => accessibleIds.has(j.orderId)).slice(0, 10);

  const byStatus = { draft: 0, extracted: 0, extraction_failed: 0, review: 0, published: 0, archived: 0 };
  const byDepartment = {};
  const byState = {};
  const translationStats = { total: 0, approved: 0, pending: 0, rejected: 0, failed: 0 };
  let pendingPublicationRequests = 0;

  for (const o of orderDocs) {
    byStatus[o.status] = (byStatus[o.status] || 0) + 1;
    if (o.publicationRequested && o.status !== 'published') pendingPublicationRequests++;
    if (o.department) {
      byDepartment[o.department] = byDepartment[o.department] || { total: 0, published: 0 };
      byDepartment[o.department].total++;
      if (o.status === 'published') byDepartment[o.department].published++;
    }
    for (const st of o.states || []) {
      byState[st] = byState[st] || { total: 0, published: 0 };
      byState[st].total++;
      if (o.status === 'published') byState[st].published++;
    }
    for (const l of o.languages || []) {
      const tr = o.translations?.[l];
      translationStats.total++;
      if (tr?.status === 'approved') translationStats.approved++;
      else if (tr?.status === 'rejected') translationStats.rejected++;
      else if (tr?.status === 'failed') translationStats.failed++;
      else translationStats.pending++;
    }
  }

  const reviewerWorkload = userDocs.map((rev) => {
    const assigned = orderDocs.filter((o) => o.assignedReviewerId === rev.id && o.status !== 'archived');
    const pendingOrders = assigned.filter((o) => o.status !== 'published').length;
    return {
      id: rev.id,
      name: rev.name,
      email: rev.email,
      assignedTotal: assigned.length,
      pendingOrders,
    };
  });

  const completionPercent = translationStats.total
    ? Math.round((translationStats.approved / translationStats.total) * 100)
    : 100;

  res.json({
    totalOrders: orderDocs.length,
    byStatus,
    byDepartment,
    byState,
    translationStats: { ...translationStats, completionPercent },
    pendingApprovals: translationStats.pending,
    pendingPublicationRequests,
    failedJobsCount: scopedFailedJobs.length + (byStatus.extraction_failed || 0),
    failedJobs: scopedFailedJobs,
    openFeedbackCount,
    openEnquiriesCount,
    reviewerWorkload,
    recentActivity,
  });
}

export async function listAdminFeedback(req, res) {
  const status = String(req.query?.status || '').trim();
  const { feedback } = await getCollections();
  const filter = status && status !== 'all' ? { status } : {};
  const items = await feedback.find(filter).sort({ createdAt: -1 }).limit(100).toArray();
  res.json({ items });
}

export async function updateAdminFeedback(req, res) {
  const id = String(req.params.id || '').trim();
  const b = req.body || {};
  const allowedStatuses = new Set(['open', 'in_review', 'resolved', 'dismissed']);
  if (!allowedStatuses.has(b.status)) {
    return res.status(400).json({ error: 'Invalid feedback status.' });
  }

  const { feedback } = await getCollections();
  const existing = await feedback.findOne({ id });
  if (!existing) return res.status(404).json({ error: 'Feedback item not found.' });

  const now = new Date().toISOString();
  await feedback.updateOne(
    { id },
    {
      $set: {
        status: b.status,
        adminNotes: String(b.adminNotes ?? existing.adminNotes ?? '').trim().slice(0, 1500),
        reviewedBy: req.user.name,
        reviewedAt: now,
        updatedAt: now,
      },
    }
  );
  await appendAuditLog(req.user, 'FEEDBACK_UPDATED', id, `${existing.orderNumber}: ${b.status}`);
  res.json({ item: await feedback.findOne({ id }) });
}

export async function listAdminEnquiries(req, res) {
  const status = String(req.query?.status || '').trim();
  const { enquiries } = await getCollections();
  const filter = status && status !== 'all' ? { status } : {};
  const items = await enquiries.find(filter).sort({ createdAt: -1 }).limit(100).toArray();
  res.json({ items });
}

export async function updateAdminEnquiry(req, res) {
  const id = String(req.params.id || '').trim();
  const b = req.body || {};
  const allowedStatuses = new Set(['received', 'in_progress', 'resolved', 'closed']);
  if (!allowedStatuses.has(b.status)) {
    return res.status(400).json({ error: 'Invalid enquiry status.' });
  }

  const { enquiries } = await getCollections();
  const existing = await enquiries.findOne({ id });
  if (!existing) return res.status(404).json({ error: 'Enquiry not found.' });

  const now = new Date().toISOString();
  await enquiries.updateOne(
    { id },
    {
      $set: {
        status: b.status,
        resolutionNote: String(b.resolutionNote ?? existing.resolutionNote ?? '').trim().slice(0, 1500),
        updatedBy: req.user.name,
        updatedAt: now,
      },
    }
  );
  await appendAuditLog(req.user, 'ENQUIRY_UPDATED', existing.refCode, b.status);
  res.json({ item: await enquiries.findOne({ id }) });
}

export async function listAdminAnnouncements(_req, res) {
  const { announcements } = await getCollections();
  const items = await announcements.find().sort({ publishedAt: -1 }).limit(50).toArray();
  res.json({ items });
}

export async function createAnnouncement(req, res) {
  const b = req.body || {};
  const title = String(b.title || '').trim();
  const body = String(b.body || '').trim();
  const level = ['info', 'warning', 'urgent'].includes(b.level) ? b.level : 'info';
  if (title.length < 4 || body.length < 10) {
    return res.status(400).json({ error: 'Announcement title (min 4 chars) and message (min 10 chars) are required.' });
  }

  const now = new Date().toISOString();
  const item = {
    id: 'ann-' + crypto.randomUUID().slice(0, 8),
    title: title.slice(0, 200),
    body: body.slice(0, 2000),
    level,
    pinned: Boolean(b.pinned),
    active: b.active !== false,
    linkUrl: String(b.linkUrl || '').trim().slice(0, 300),
    createdBy: req.user.name,
    publishedAt: now,
    updatedAt: now,
  };

  const { announcements } = await getCollections();
  await announcements.insertOne(item);
  await appendAuditLog(req.user, 'ANNOUNCEMENT_CREATED', item.id, item.title);
  res.status(201).json({ item });
}

export async function updateAnnouncement(req, res) {
  const id = String(req.params.id || '').trim();
  const b = req.body || {};
  const { announcements } = await getCollections();
  const existing = await announcements.findOne({ id });
  if (!existing) return res.status(404).json({ error: 'Announcement not found.' });

  const updates = { updatedAt: new Date().toISOString() };
  if (typeof b.active === 'boolean') updates.active = b.active;
  if (typeof b.pinned === 'boolean') updates.pinned = b.pinned;
  if (b.title) updates.title = String(b.title).trim().slice(0, 200);
  if (b.body) updates.body = String(b.body).trim().slice(0, 2000);

  await announcements.updateOne({ id }, { $set: updates });
  await appendAuditLog(req.user, 'ANNOUNCEMENT_UPDATED', id);
  res.json({ item: await announcements.findOne({ id }) });
}

export async function deleteAnnouncement(req, res) {
  const id = String(req.params.id || '').trim();
  const { announcements } = await getCollections();
  const resDel = await announcements.deleteOne({ id });
  if (!resDel.deletedCount) return res.status(404).json({ error: 'Announcement not found.' });
  await appendAuditLog(req.user, 'ANNOUNCEMENT_DELETED', id);
  res.json({ ok: true });
}

function csvSafeCell(val) {
  let s = String(val ?? '').replace(/\r?\n/g, ' ');
  if (/^[=+\-@]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

export async function queryAuditLogs(req, res) {
  const action = String(req.query?.action || '').trim();
  const actor = String(req.query?.actor || '').trim();
  const from = String(req.query?.from || '').trim();
  const to = String(req.query?.to || '').trim();
  const format = String(req.query?.format || 'json').toLowerCase();
  const limit = Math.min(500, Math.max(10, Number(req.query?.limit) || 150));

  const filter = {};
  if (action && action !== 'all') filter.action = new RegExp(escapeRegex(action), 'i');
  if (actor) filter.actorEmail = new RegExp(escapeRegex(actor), 'i');
  if (from || to) {
    filter.at = {};
    if (from) filter.at.$gte = from;
    if (to) filter.at.$lte = `${to}T23:59:59.999Z`;
  }

  const { auditLogs } = await getCollections();
  const logs = await auditLogs.find(filter).sort({ at: -1 }).limit(limit).toArray();

  if (format === 'csv') {
    const header = ['Timestamp', 'Actor Email', 'Role', 'Action', 'Target', 'Details'].join(',');
    const rows = logs.map((l) =>
      [
        csvSafeCell(l.at),
        csvSafeCell(l.actorEmail),
        csvSafeCell(l.actorRole),
        csvSafeCell(l.action),
        csvSafeCell(l.target),
        csvSafeCell(l.details),
      ].join(',')
    );
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="bharat_orders_audit_logs.csv"');
    return res.send([header, ...rows].join('\n'));
  }

  res.json({ logs });
}

export async function verifyAuditLogsHandler(_req, res) {
  const report = await verifyAuditLogIntegrity(500);
  return res.json(report);
}
