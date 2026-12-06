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
    await auditLogs.insertOne({
      id: crypto.randomUUID().slice(0, 8),
      at: new Date().toISOString(),
      actorId: actor?.id || null,
      actorEmail: actor?.email || 'system',
      actorRole: actor?.role || 'SYSTEM',
      action,
      target,
      details,
    });
  } catch {
    // Audit logging should not mask primary operation failures
  }
}
