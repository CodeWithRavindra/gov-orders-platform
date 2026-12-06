import crypto from 'crypto';
import { getDb } from '../config/db.js';
import { CATEGORIES, LANGS, STATES } from '../config/constants.js';

export async function getCollections() {
  const db = await getDb();
  return {
    db,
    users: db.collection('users'),
    orders: db.collection('orders'),
    sessions: db.collection('sessions'),
    revokedSessions: db.collection('revokedSessions'),
    config: db.collection('config'),
    auditLogs: db.collection('auditLogs'),
    glossary: db.collection('glossary'),
    translationMemory: db.collection('translationMemory'),
    translationJobs: db.collection('translationJobs'),
    jobs: db.collection('jobs'),
    documentChunks: db.collection('documentChunks'),
    documentVersions: db.collection('documentVersions'),
    idempotencyKeys: db.collection('idempotencyKeys'),
    aiInteractions: db.collection('aiInteractions'),
    notifications: db.collection('notifications'),
    feedback: db.collection('feedback'),
    enquiries: db.collection('enquiries'),
    announcements: db.collection('announcements'),
  };
}

export async function getSystemConfig() {
  const { config } = await getCollections();
  const doc = await config.findOne({ _id: 'system' });
  if (doc) return doc;
  return {
    _id: 'system',
    departments: [
      'National Digital Governance Authority',
      'Dept. of Health & Family Welfare',
      'Dept. of School Education',
      'Ministry of Personnel & Public Grievances',
      'Language Review Cell',
    ],
    enabledStates: STATES.map((s) => s.code),
    enabledLanguages: Object.keys(LANGS).filter((l) => l !== 'en'),
    categories: CATEGORIES,
    sessionTimeoutHours: 8,
    requireSeparatePublisher: true,
    emailIntegrationConfigured: Boolean(process.env.SMTP_HOST || process.env.EMAIL_FROM),
  };
}

export async function appendAuditLog(actor, action, target, details = '') {
  try {
    const { auditLogs } = await getCollections();
    const id = crypto.randomUUID().slice(0, 8);
    const at = new Date().toISOString();
    const actorId = actor?.id || null;
    const actorEmail = actor?.email || 'system';
    const actorRole = actor?.role || 'SYSTEM';
    const cleanTarget = String(target || '');
    const cleanDetails = String(details || '');

    const latest = await auditLogs
      .find({ entryHash: { $exists: true } })
      .sort({ at: -1 })
      .limit(1)
      .toArray();
    const prevHash = latest[0]?.entryHash || 'GENESIS';
    const entryHash = crypto
      .createHash('sha256')
      .update(`${prevHash}|${id}|${at}|${actorEmail}|${actorRole}|${action}|${cleanTarget}|${cleanDetails}`)
      .digest('hex');

    await auditLogs.insertOne({
      id,
      at,
      actorId,
      actorEmail,
      actorRole,
      action,
      target: cleanTarget,
      details: cleanDetails,
      prevHash,
      entryHash,
    });
  } catch {
    // Audit logging should not mask primary operation failures
  }
}

export async function verifyAuditLogIntegrity(limit = 200) {
  const { auditLogs } = await getCollections();
  const entries = await auditLogs
    .find({ entryHash: { $exists: true } })
    .sort({ at: 1 })
    .limit(limit)
    .toArray();

  for (const e of entries) {
    const expected = crypto
      .createHash('sha256')
      .update(`${e.prevHash || 'GENESIS'}|${e.id}|${e.at}|${e.actorEmail}|${e.actorRole}|${e.action}|${e.target}|${e.details || ''}`)
      .digest('hex');
    if (e.entryHash !== expected) {
      return { valid: false, checked: entries.length, tamperedEntryId: e.id };
    }
  }
  return { valid: true, checked: entries.length, tamperedEntryId: null };
}
