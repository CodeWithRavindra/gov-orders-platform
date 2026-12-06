import crypto from 'crypto';
import { CATEGORIES, LANGS, STATES } from '../config/constants.js';
import { appendAuditLog, getCollections, getSystemConfig } from '../models/collections.js';

const VALID_LANGS = new Set(Object.keys(LANGS));
const VALID_STATES = new Set(STATES.map((s) => s.code));
const VALID_CATEGORIES = new Set(CATEGORIES);
const VALID_FONT_SCALES = new Set(['sm', 'md', 'lg']);
const VALID_FEEDBACK_TYPES = new Set([
  'incorrect_translation',
  'inaccessible_document',
  'broken_download',
  'general_feedback',
]);

function normalizeBookmarkFolders(rawFolders) {
  if (!rawFolders || typeof rawFolders !== 'object' || Array.isArray(rawFolders)) return {};
  const result = {};
  for (const [name, ids] of Object.entries(rawFolders).slice(0, 15)) {
    const cleanName = String(name || '').trim().slice(0, 60);
    if (!cleanName || !Array.isArray(ids)) continue;
    result[cleanName] = [...new Set(ids.map(String).filter(Boolean))].slice(0, 100);
  }
  return result;
}

function normalizePrefs(raw = {}) {
  const preferredLang = VALID_LANGS.has(raw.preferredLang) ? raw.preferredLang : 'en';
  const followedStates = Array.isArray(raw.followedStates)
    ? [...new Set(raw.followedStates.filter((c) => VALID_STATES.has(c)))]
    : [];
  const followedCategories = Array.isArray(raw.followedCategories)
    ? [...new Set(raw.followedCategories.filter((c) => VALID_CATEGORIES.has(c)))]
    : [];
  const savedOrderIds = Array.isArray(raw.savedOrderIds)
    ? [...new Set(raw.savedOrderIds.map(String).filter(Boolean))].slice(-200)
    : [];
  const readOrderIds = Array.isArray(raw.readOrderIds)
    ? [...new Set(raw.readOrderIds.map(String).filter(Boolean))].slice(-500)
    : [];
  const fontScale = VALID_FONT_SCALES.has(raw.fontScale) ? raw.fontScale : 'md';
  const recentlyViewed = Array.isArray(raw.recentlyViewed)
    ? raw.recentlyViewed
        .filter((x) => x && x.orderId)
        .map((x) => ({ orderId: String(x.orderId), viewedAt: String(x.viewedAt || '') }))
        .slice(0, 30)
    : [];
  const recentlyDownloaded = Array.isArray(raw.recentlyDownloaded)
    ? raw.recentlyDownloaded
        .filter((x) => x && x.orderId)
        .map((x) => ({
          orderId: String(x.orderId),
          format: String(x.format || 'file'),
          at: String(x.at || ''),
        }))
        .slice(0, 30)
    : [];
  const searchHistory = Array.isArray(raw.searchHistory)
    ? raw.searchHistory
        .filter((x) => x && x.query)
        .map((x) => ({ query: String(x.query).slice(0, 120), at: String(x.at || '') }))
        .slice(0, 25)
    : [];
  const bookmarkFolders = normalizeBookmarkFolders(raw.bookmarkFolders);
  const emailNotifications = Boolean(raw.emailNotifications);
  const readNotificationIds = Array.isArray(raw.readNotificationIds)
    ? [...new Set(raw.readNotificationIds.map(String).filter(Boolean))].slice(-100)
    : [];

  return {
    preferredLang,
    followedStates,
    followedCategories,
    savedOrderIds,
    readOrderIds,
    fontScale,
    recentlyViewed,
    recentlyDownloaded,
    searchHistory,
    bookmarkFolders,
    emailNotifications,
    readNotificationIds,
  };
}

export async function getCitizenPreferences(req, res) {
  const [{ users }, cfg] = await Promise.all([getCollections(), getSystemConfig()]);
  const userDoc = await users.findOne({ id: req.user.id }, { projection: { citizenPrefs: 1 } });
  res.json({
    ...normalizePrefs(userDoc?.citizenPrefs || {}),
    emailIntegrationConfigured: Boolean(cfg.emailIntegrationConfigured),
  });
}

export async function updateCitizenPreferences(req, res) {
  const { users } = await getCollections();
  const userDoc = await users.findOne({ id: req.user.id }, { projection: { citizenPrefs: 1 } });
  const current = normalizePrefs(userDoc?.citizenPrefs || {});
  const body = req.body || {};

  const next = normalizePrefs({
    ...current,
    ...(body.preferredLang !== undefined ? { preferredLang: body.preferredLang } : {}),
    ...(body.followedStates !== undefined ? { followedStates: body.followedStates } : {}),
    ...(body.followedCategories !== undefined ? { followedCategories: body.followedCategories } : {}),
    ...(body.fontScale !== undefined ? { fontScale: body.fontScale } : {}),
    ...(body.emailNotifications !== undefined ? { emailNotifications: Boolean(body.emailNotifications) } : {}),
    ...(body.bookmarkFolders !== undefined ? { bookmarkFolders: body.bookmarkFolders } : {}),
  });

  await users.updateOne({ id: req.user.id }, { $set: { citizenPrefs: next } });
  await appendAuditLog(req.user, 'CITIZEN_PREFS_UPDATED', req.user.email);
  res.json(next);
}

export async function addCitizenBookmark(req, res) {
  const orderId = String(req.params.orderId || '').trim();
  if (!orderId) return res.status(400).json({ error: 'Order ID is required.' });

  const { orders, users } = await getCollections();
  const published = await orders.findOne({ id: orderId, status: 'published' }, { projection: { id: 1 } });
  if (!published) {
    return res.status(404).json({ error: 'Published order not found.' });
  }

  const userDoc = await users.findOne({ id: req.user.id }, { projection: { citizenPrefs: 1 } });
  const current = normalizePrefs(userDoc?.citizenPrefs || {});
  const savedOrderIds = [...new Set([...current.savedOrderIds, orderId])].slice(-200);
  const folder = String(req.body?.folder || '').trim().slice(0, 60);
  const bookmarkFolders = { ...current.bookmarkFolders };
  if (folder) {
    bookmarkFolders[folder] = [...new Set([...(bookmarkFolders[folder] || []), orderId])].slice(0, 100);
  }
  const next = { ...current, savedOrderIds, bookmarkFolders };

  await users.updateOne({ id: req.user.id }, { $set: { citizenPrefs: next } });
  res.json(next);
}

export async function removeCitizenBookmark(req, res) {
  const orderId = String(req.params.orderId || '').trim();
  const { users } = await getCollections();
  const userDoc = await users.findOne({ id: req.user.id }, { projection: { citizenPrefs: 1 } });
  const current = normalizePrefs(userDoc?.citizenPrefs || {});
  const bookmarkFolders = {};
  for (const [k, list] of Object.entries(current.bookmarkFolders || {})) {
    bookmarkFolders[k] = list.filter((id) => id !== orderId);
  }
  const next = {
    ...current,
    savedOrderIds: current.savedOrderIds.filter((id) => id !== orderId),
    bookmarkFolders,
  };

  await users.updateOne({ id: req.user.id }, { $set: { citizenPrefs: next } });
  res.json(next);
}

export async function updateCitizenFolders(req, res) {
  const { users } = await getCollections();
  const userDoc = await users.findOne({ id: req.user.id }, { projection: { citizenPrefs: 1 } });
  const current = normalizePrefs(userDoc?.citizenPrefs || {});
  const next = {
    ...current,
    bookmarkFolders: normalizeBookmarkFolders(req.body?.bookmarkFolders),
  };
  await users.updateOne({ id: req.user.id }, { $set: { citizenPrefs: next } });
  res.json(next);
}

export async function markCitizenOrderRead(req, res) {
  const orderId = String(req.params.orderId || '').trim();
  if (!orderId) return res.status(400).json({ error: 'Order ID is required.' });

  const { orders, users } = await getCollections();
  const published = await orders.findOne({ id: orderId, status: 'published' }, { projection: { id: 1 } });
  if (!published) {
    return res.status(404).json({ error: 'Published order not found.' });
  }

  const userDoc = await users.findOne({ id: req.user.id }, { projection: { citizenPrefs: 1 } });
  const current = normalizePrefs(userDoc?.citizenPrefs || {});
  const readOrderIds = [...new Set([...current.readOrderIds, orderId])].slice(-500);
  const next = { ...current, readOrderIds };

  await users.updateOne({ id: req.user.id }, { $set: { citizenPrefs: next } });
  res.json(next);
}

export async function markAllCitizenOrdersRead(req, res) {
  const { orders, users } = await getCollections();
  const publishedIds = (
    await orders.find({ status: 'published' }, { projection: { id: 1 } }).toArray()
  ).map((o) => o.id);

  const userDoc = await users.findOne({ id: req.user.id }, { projection: { citizenPrefs: 1 } });
  const current = normalizePrefs(userDoc?.citizenPrefs || {});
  const readOrderIds = [...new Set([...current.readOrderIds, ...publishedIds])].slice(-500);
  const next = { ...current, readOrderIds };

  await users.updateOne({ id: req.user.id }, { $set: { citizenPrefs: next } });
  res.json(next);
}

export async function recordCitizenViewed(req, res) {
  const orderId = String(req.params.orderId || '').trim();
  if (!orderId) return res.status(400).json({ error: 'Order ID is required.' });

  const { orders, users } = await getCollections();
  const published = await orders.findOne({ id: orderId, status: 'published' }, { projection: { id: 1 } });
  if (!published) return res.status(404).json({ error: 'Published order not found.' });

  const userDoc = await users.findOne({ id: req.user.id }, { projection: { citizenPrefs: 1 } });
  const current = normalizePrefs(userDoc?.citizenPrefs || {});
  const filtered = current.recentlyViewed.filter((x) => x.orderId !== orderId);
  const recentlyViewed = [{ orderId, viewedAt: new Date().toISOString() }, ...filtered].slice(0, 30);
  const readOrderIds = [...new Set([...current.readOrderIds, orderId])].slice(-500);
  const next = { ...current, recentlyViewed, readOrderIds };

  await users.updateOne({ id: req.user.id }, { $set: { citizenPrefs: next } });
  res.json(next);
}

export async function recordCitizenDownloaded(req, res) {
  const orderId = String(req.params.orderId || '').trim();
  const format = String(req.body?.format || 'original').trim().slice(0, 30);
  if (!orderId) return res.status(400).json({ error: 'Order ID is required.' });

  const { orders, users } = await getCollections();
  const published = await orders.findOne({ id: orderId, status: 'published' }, { projection: { id: 1 } });
  if (!published) return res.status(404).json({ error: 'Published order not found.' });

  const userDoc = await users.findOne({ id: req.user.id }, { projection: { citizenPrefs: 1 } });
  const current = normalizePrefs(userDoc?.citizenPrefs || {});
  const filtered = current.recentlyDownloaded.filter((x) => !(x.orderId === orderId && x.format === format));
  const recentlyDownloaded = [{ orderId, format, at: new Date().toISOString() }, ...filtered].slice(0, 30);
  const next = { ...current, recentlyDownloaded };

  await users.updateOne({ id: req.user.id }, { $set: { citizenPrefs: next } });
  res.json(next);
}

export async function recordCitizenSearchHistory(req, res) {
  const query = String(req.body?.query || '').trim().slice(0, 120);
  if (query.length < 2) return res.status(400).json({ error: 'Search query must be at least 2 characters.' });

  const { users } = await getCollections();
  const userDoc = await users.findOne({ id: req.user.id }, { projection: { citizenPrefs: 1 } });
  const current = normalizePrefs(userDoc?.citizenPrefs || {});
  const filtered = current.searchHistory.filter((x) => x.query.toLowerCase() !== query.toLowerCase());
  const searchHistory = [{ query, at: new Date().toISOString() }, ...filtered].slice(0, 25);
  const next = { ...current, searchHistory };

  await users.updateOne({ id: req.user.id }, { $set: { citizenPrefs: next } });
  res.json(next);
}

export async function clearCitizenSearchHistory(req, res) {
  const { users } = await getCollections();
  const userDoc = await users.findOne({ id: req.user.id }, { projection: { citizenPrefs: 1 } });
  const current = normalizePrefs(userDoc?.citizenPrefs || {});
  const next = { ...current, searchHistory: [] };
  await users.updateOne({ id: req.user.id }, { $set: { citizenPrefs: next } });
  res.json(next);
}

export async function markCitizenNotificationsRead(req, res) {
  const ids = Array.isArray(req.body?.ids)
    ? req.body.ids.map(String)
    : req.body?.id
      ? [String(req.body.id)]
      : [];
  const { users } = await getCollections();
  const userDoc = await users.findOne({ id: req.user.id }, { projection: { citizenPrefs: 1 } });
  const current = normalizePrefs(userDoc?.citizenPrefs || {});
  const readNotificationIds = [...new Set([...current.readNotificationIds, ...ids])].slice(-100);
  const next = { ...current, readNotificationIds };
  await users.updateOne({ id: req.user.id }, { $set: { citizenPrefs: next } });
  res.json(next);
}

export async function submitCitizenFeedback(req, res) {
  const b = req.body || {};
  const orderId = String(b.orderId || '').trim();
  const issueType = VALID_FEEDBACK_TYPES.has(b.issueType) ? b.issueType : 'general_feedback';
  const lang = VALID_LANGS.has(b.lang) ? b.lang : '';
  const details = String(b.details || '').trim();

  if (!orderId) return res.status(400).json({ error: 'Order ID is required.' });
  if (details.length < 10) {
    return res.status(400).json({ error: 'Please provide at least 10 characters explaining the issue or feedback.' });
  }

  const { orders, feedback } = await getCollections();
  const order = await orders.findOne({ id: orderId, status: 'published' }, { projection: { id: 1, number: 1, title: 1, department: 1 } });
  if (!order) {
    return res.status(404).json({ error: 'Published government order not found.' });
  }

  const now = new Date().toISOString();
  const item = {
    id: 'fb-' + crypto.randomUUID().slice(0, 8),
    orderId: order.id,
    orderNumber: order.number,
    orderTitle: order.title,
    department: order.department,
    issueType,
    lang: lang || null,
    details: details.slice(0, 2000),
    submittedById: req.user.id,
    submittedByName: req.user.name,
    submittedByEmail: req.user.email,
    status: 'open',
    adminNotes: '',
    reviewedBy: null,
    reviewedAt: null,
    createdAt: now,
    updatedAt: now,
  };

  await feedback.insertOne(item);
  await appendAuditLog(req.user, 'CITIZEN_FEEDBACK_SUBMITTED', `${order.number}`, issueType);
  res.status(201).json({ feedback: item });
}

export async function listMyCitizenFeedback(req, res) {
  const { feedback } = await getCollections();
  const items = await feedback
    .find({ submittedById: req.user.id })
    .sort({ createdAt: -1 })
    .limit(50)
    .toArray();
  res.json({ items });
}
