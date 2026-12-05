import crypto from 'crypto';
import { appendAuditLog, getCollections, getSystemConfig } from '../models/collections.js';
import { hashPassword, revokeUserSessions, sanitizeUser } from '../services/authService.js';
import { PERMISSIONS, VALID_ROLES, normalizeRole } from '../services/rbacService.js';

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
