import { CATEGORIES, LANGS, STATES } from '../config/constants.js';
import { appendAuditLog, getCollections } from '../models/collections.js';

const VALID_LANGS = new Set(Object.keys(LANGS));
const VALID_STATES = new Set(STATES.map((s) => s.code));
const VALID_CATEGORIES = new Set(CATEGORIES);
const VALID_FONT_SCALES = new Set(['sm', 'md', 'lg']);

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

  return {
    preferredLang,
    followedStates,
    followedCategories,
    savedOrderIds,
    readOrderIds,
    fontScale,
  };
}

export async function getCitizenPreferences(req, res) {
  const { users } = await getCollections();
  const userDoc = await users.findOne({ id: req.user.id }, { projection: { citizenPrefs: 1 } });
  res.json(normalizePrefs(userDoc?.citizenPrefs || {}));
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
  const next = { ...current, savedOrderIds };

  await users.updateOne({ id: req.user.id }, { $set: { citizenPrefs: next } });
  res.json(next);
}

export async function removeCitizenBookmark(req, res) {
  const orderId = String(req.params.orderId || '').trim();
  const { users } = await getCollections();
  const userDoc = await users.findOne({ id: req.user.id }, { projection: { citizenPrefs: 1 } });
  const current = normalizePrefs(userDoc?.citizenPrefs || {});
  const next = {
    ...current,
    savedOrderIds: current.savedOrderIds.filter((id) => id !== orderId),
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
