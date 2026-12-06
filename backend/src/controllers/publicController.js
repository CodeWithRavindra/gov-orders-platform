import crypto from 'crypto';
import { CATEGORIES, LANGS, STATES, escapeRegex } from '../config/constants.js';
import { env } from '../config/env.js';
import { appendAuditLog, getCollections, getSystemConfig } from '../models/collections.js';
import { sanitizeFilename, streamOriginalFromGridFS } from '../services/gridfsService.js';
import { buildPublicVerificationUrl, generateVerificationQrSvg, getPublicVerificationInfo } from '../services/qrService.js';
import { listOrderVersions } from '../services/versioningService.js';

function buildPublicVersions(o) {
  return {
    [o.sourceLanguage || 'en']: { title: o.title, text: o.content },
    ...Object.fromEntries(
      Object.entries(o.translations || {})
        .filter(([, t]) => t.status === 'approved')
        .map(([k, t]) => [k, { title: t.title, text: t.text }])
    ),
  };
}

function serializePublicOrder(o) {
  return {
    id: o.id,
    number: o.number,
    description: o.description || '',
    department: o.department,
    category: o.category,
    issueDate: o.issueDate || '',
    effectiveDate: o.effectiveDate || '',
    sourceLanguage: o.sourceLanguage || 'en',
    states: o.states || [],
    publishedAt: o.publishedAt,
    file: o.file
      ? {
          originalName: o.file.originalName,
          ext: o.file.ext,
          size: o.file.size,
          pageCount: o.file.pageCount,
          sha256: o.file.sha256 || null,
          extractionMethod: o.file.extractionMethod || null,
        }
      : null,
    currentVersionNumber: Number(o.currentVersionNumber || 1),
    currentVersionId: o.currentVersionId || `${o.id}-v1`,
    lifecycleState: o.lifecycleState || (o.status === 'published' ? 'PUBLISHED' : String(o.status || '').toUpperCase()),
    publishedSha256: o.publishedSha256 || o.file?.sha256 || null,
    lastAmendmentSummary: o.lastAmendmentSummary || null,
    verificationUrl: buildPublicVerificationUrl(o.id, o.currentVersionNumber || 1),
    versions: buildPublicVersions(o),
  };
}

export async function listPublishedOrders(req, res) {
  const qv = req.validated?.query || req.query || {};
  const st = qv.state ? String(qv.state) : '';
  const cat = qv.category ? String(qv.category) : '';
  const dept = qv.department ? String(qv.department) : '';
  const q = String(qv.q || '').toLowerCase();
  const sortBy = String(qv.sortBy || 'publishedAt');
  const sortDir = qv.sortDir === 'asc' ? 1 : -1;

  const { orders } = await getCollections();
  const filter = { status: 'published' };
  if (st && st !== 'ALL') filter.states = st;
  if (cat && cat !== 'All') filter.category = cat;
  if (dept && dept !== 'All') filter.department = dept;

  const sortField = ['publishedAt', 'effectiveDate', 'number', 'title'].includes(sortBy)
    ? sortBy
    : 'publishedAt';
  const docs = await orders.find(filter).sort({ [sortField]: sortDir, publishedAt: -1 }).toArray();

  const list = docs
    .map(serializePublicOrder)
    .filter(
      (o) =>
        !q ||
        o.number.toLowerCase().includes(q) ||
        o.department.toLowerCase().includes(q) ||
        o.description.toLowerCase().includes(q) ||
        Object.values(o.versions).some((v) => `${v.title} ${v.text}`.toLowerCase().includes(q))
    );

  const wantsPagination =
    Boolean(req.isApiV1) ||
    qv.paginated === '1' ||
    qv.paginated === 'true' ||
    Object.prototype.hasOwnProperty.call(req.query || {}, 'page');

  if (wantsPagination) {
    const page = Math.max(1, Number(qv.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(qv.limit) || 20));
    const total = list.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const safePage = Math.min(page, totalPages);
    const start = (safePage - 1) * limit;
    return res.json({
      items: list.slice(start, start + limit),
      total,
      page: safePage,
      limit,
      totalPages,
      sortBy: sortField,
      sortDir: sortDir === 1 ? 'asc' : 'desc',
    });
  }

  return res.json(list);
}

export async function getPortalStats(_req, res) {
  const [{ orders }, cfg] = await Promise.all([getCollections(), getSystemConfig()]);
  const docs = await orders
    .find({ status: 'published' }, { projection: { id: 1, states: 1, category: 1, department: 1, translations: 1, sourceLanguage: 1 } })
    .toArray();

  const stateCounts = {};
  const categoryCounts = {};
  const departmentCounts = {};

  for (const s of STATES) stateCounts[s.code] = 0;
  for (const c of cfg.categories || CATEGORIES) categoryCounts[c] = 0;

  for (const o of docs) {
    for (const s of o.states || []) {
      stateCounts[s] = (stateCounts[s] || 0) + 1;
    }
    if (o.category) {
      categoryCounts[o.category] = (categoryCounts[o.category] || 0) + 1;
    }
    if (o.department) {
      departmentCounts[o.department] = (departmentCounts[o.department] || 0) + 1;
    }
  }

  const departments = Array.from(new Set([...(cfg.departments || []), ...Object.keys(departmentCounts)]));

  res.json({
    publishedCount: docs.length,
    statesCount: (cfg.enabledStates || STATES.map((s) => s.code)).length,
    departmentsCount: departments.length,
    supportedLanguagesCount: Object.keys(LANGS).length,
    stateCounts,
    categoryCounts,
    departmentCounts,
    departments,
    categories: cfg.categories || CATEGORIES,
  });
}

export async function searchPublishedOrders(req, res) {
  const qRaw = String(req.query?.q || '').trim();
  const qLower = qRaw.toLowerCase();
  const state = String(req.query?.state || '').trim();
  const category = String(req.query?.category || '').trim();
  const department = String(req.query?.department || '').trim();
  const lang = String(req.query?.lang || '').trim();
  const from = String(req.query?.from || '').trim();
  const to = String(req.query?.to || '').trim();
  const sort = String(req.query?.sort || 'newest');
  const suggest = req.query?.suggest === '1';

  const page = Math.max(1, Number(req.query?.page) || 1);
  const limit = Math.min(50, Math.max(1, Number(req.query?.limit) || 12));

  const { orders } = await getCollections();
  const filter = { status: 'published' };
  if (state && state !== 'ALL') filter.states = state;
  if (category && category !== 'All') filter.category = category;
  if (department && department !== 'All') filter.department = department;
  if (from || to) {
    filter.publishedAt = {};
    if (from) filter.publishedAt.$gte = from;
    if (to) filter.publishedAt.$lte = `${to}T23:59:59.999Z`;
  }

  if (qRaw) {
    const rx = new RegExp(escapeRegex(qRaw), 'i');
    const langKeys = Object.keys(LANGS);
    filter.$or = [
      { number: rx },
      { title: rx },
      { description: rx },
      { department: rx },
      { content: rx },
      ...langKeys.map((k) => ({ [`translations.${k}.title`]: rx })),
      ...langKeys.map((k) => ({ [`translations.${k}.text`]: rx })),
    ];
  }

  if (suggest) {
    const matched = await orders
      .find(filter, { projection: { id: 1, number: 1, title: 1, department: 1, category: 1, states: 1 } })
      .sort({ publishedAt: -1 })
      .limit(6)
      .toArray();

    const matchedStates = qLower
      ? STATES.filter(
          (s) => s.name.toLowerCase().includes(qLower) || s.code.toLowerCase().includes(qLower)
        ).slice(0, 4)
      : [];

    return res.json({
      orders: matched.map((o) => ({
        id: o.id,
        number: o.number,
        title: o.title,
        department: o.department,
        category: o.category,
      })),
      states: matchedStates,
    });
  }

  const docs = await orders.find(filter).sort({ publishedAt: -1 }).toArray();
  let items = docs.map(serializePublicOrder);

  if (lang && lang !== 'all') {
    items = items.filter((o) => Boolean(o.versions?.[lang]));
  }

  const scoreItem = (o) => {
    if (!qLower) return 0;
    let score = 0;
    if (o.number.toLowerCase().includes(qLower)) score += 10;
    if (o.department.toLowerCase().includes(qLower)) score += 4;
    for (const v of Object.values(o.versions || {})) {
      if (v.title?.toLowerCase().includes(qLower)) score += 8;
      if (v.text?.toLowerCase().includes(qLower)) score += 2;
    }
    return score;
  };

  items.sort((a, b) => {
    if (sort === 'relevance' && qLower) {
      const diff = scoreItem(b) - scoreItem(a);
      if (diff !== 0) return diff;
    }
    if (sort === 'effective') {
      return String(b.effectiveDate || b.publishedAt || '').localeCompare(
        String(a.effectiveDate || a.publishedAt || '')
      );
    }
    if (sort === 'title') {
      const ta = a.versions?.en?.title || Object.values(a.versions || {})[0]?.title || a.number;
      const tb = b.versions?.en?.title || Object.values(b.versions || {})[0]?.title || b.number;
      return ta.localeCompare(tb);
    }
    if (sort === 'languages') {
      return Object.keys(b.versions || {}).length - Object.keys(a.versions || {}).length;
    }
    return String(b.publishedAt || '').localeCompare(String(a.publishedAt || ''));
  });

  const total = items.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const safePage = Math.min(page, totalPages);
  const start = (safePage - 1) * limit;

  res.json({
    total,
    page: safePage,
    limit,
    totalPages,
    items: items.slice(start, start + limit),
  });
}

export async function getPublishedOrderDetail(req, res) {
  const { orders } = await getCollections();
  const order = await orders.findOne({ id: req.params.id, status: 'published' });

  if (!order) {
    return res.status(404).json({ error: 'Published government order not found.' });
  }

  const approvedLanguages = Object.entries(order.translations || {})
    .filter(([, t]) => t.status === 'approved')
    .map(([code, t]) => ({
      code,
      name: LANGS[code] || code,
      approvedAt: t.approvedAt || t.updatedAt || null,
      reviewedBy: t.reviewedBy ? 'Authorized Language Reviewer' : null,
      reviewVerified: Boolean(t.status === 'approved' && t.approvedAt),
    }));

  const relatedDocs = await orders
    .find({
      status: 'published',
      id: { $ne: order.id },
      $or: [
        { department: order.department },
        { category: order.category },
        { states: { $in: order.states || [] } },
      ],
    })
    .sort({ publishedAt: -1 })
    .limit(4)
    .toArray();

  const lastUpdatedAt = [
    order.publishedAt,
    order.updatedAt,
    ...approvedLanguages.map((l) => l.approvedAt),
  ]
    .filter(Boolean)
    .sort()
    .pop() || order.publishedAt;

  const immutableVersions = await listOrderVersions(order.id);
  const effectiveSha =
    order.publishedSha256 || immutableVersions[0]?.sha256 || order.file?.sha256 || null;

  res.json({
    ...serializePublicOrder(order),
    verification: {
      verified: order.status === 'published' && order.processingStatus !== 'failed',
      status: order.status,
      lifecycleState: order.lifecycleState || 'PUBLISHED',
      currentVersionNumber: Number(order.currentVersionNumber || immutableVersions[0]?.versionNumber || 1),
      currentVersionId: order.currentVersionId || immutableVersions[0]?.versionId || `${order.id}-v1`,
      verificationUrl: buildPublicVerificationUrl(order.id, order.currentVersionNumber || immutableVersions[0]?.versionNumber || 1),
      publishedAt: order.publishedAt,
      lastUpdatedAt,
      allTranslationsReviewed:
        (order.languages || []).length === 0 ||
        (order.languages || []).every((l) => order.translations?.[l]?.status === 'approved'),
      approvedLanguageCount: approvedLanguages.length,
      approvedLanguages,
      sourceLanguage: order.sourceLanguage || 'en',
      hasOriginalDocument: Boolean(order.file?.gridfsId || order.file?.storedName),
      fileChecksum: effectiveSha,
    },
    immutableVersions: immutableVersions.map((v) => ({
      versionNumber: v.versionNumber,
      versionId: v.versionId,
      publishedAt: v.publishedAt,
      publishedBy: v.publishedBy,
      changeSummary: v.changeSummary,
      sha256: v.sha256,
      validityStatus: v.validityStatus,
    })),
    versionHistory: Array.isArray(order.versionHistory) ? order.versionHistory : [],
    relatedOrders: relatedDocs.map(serializePublicOrder),
  });
}

export async function listPublicAnnouncements(_req, res) {
  const { announcements, orders } = await getCollections();
  const [notices, latestOrders] = await Promise.all([
    announcements.find({ active: { $ne: false } }).sort({ pinned: -1, publishedAt: -1 }).limit(30).toArray(),
    orders.find({ status: 'published' }).sort({ publishedAt: -1 }).limit(12).toArray(),
  ]);

  res.json({
    announcements: notices,
    recentOrders: latestOrders.map(serializePublicOrder),
  });
}

export async function getPublicContactInfo(_req, res) {
  const configured = Boolean(env.contactEmail || env.contactPhone || env.contactOffice);
  res.json({
    configured,
    email: env.contactEmail || null,
    phone: env.contactPhone || null,
    office: env.contactOffice || null,
  });
}

export async function submitPublicEnquiry(req, res) {
  const b = req.body || {};
  const name = String(b.name || '').trim();
  const email = String(b.email || '').trim().toLowerCase();
  const subject = String(b.subject || '').trim();
  const category = String(b.category || 'General Enquiry').trim();
  const message = String(b.message || '').trim();

  if (name.length < 2) return res.status(400).json({ error: 'Please enter your full name.' });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: 'Please provide a valid email address.' });
  }
  if (subject.length < 4) return res.status(400).json({ error: 'Please enter a brief subject.' });
  if (message.length < 15) {
    return res.status(400).json({ error: 'Please enter at least 15 characters describing your enquiry.' });
  }

  const now = new Date().toISOString();
  const year = new Date().getUTCFullYear();
  const refCode = `ENQ-${year}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const doc = {
    id: 'enq-' + crypto.randomUUID().slice(0, 8),
    refCode,
    name: name.slice(0, 120),
    email: email.slice(0, 160),
    subject: subject.slice(0, 200),
    category: category.slice(0, 80),
    message: message.slice(0, 2500),
    status: 'received',
    resolutionNote: '',
    createdAt: now,
    updatedAt: now,
  };

  const { enquiries } = await getCollections();
  await enquiries.insertOne(doc);
  await appendAuditLog({ id: null, email, role: 'PUBLIC' }, 'PUBLIC_ENQUIRY_SUBMITTED', refCode, subject);

  res.status(201).json({
    ok: true,
    refCode: doc.refCode,
    status: doc.status,
    createdAt: doc.createdAt,
  });
}

export async function lookupPublicEnquiry(req, res) {
  const refCode = String(req.params.refCode || '').trim().toUpperCase();
  const email = String(req.query?.email || '').trim().toLowerCase();
  if (!refCode || !email) {
    return res.status(400).json({ error: 'Reference code and email are required to check status.' });
  }

  const { enquiries } = await getCollections();
  const doc = await enquiries.findOne({ refCode, email });
  if (!doc) {
    return res.status(404).json({ error: 'No enquiry found matching that reference code and email.' });
  }

  res.json({
    refCode: doc.refCode,
    subject: doc.subject,
    category: doc.category,
    status: doc.status,
    resolutionNote: doc.resolutionNote || '',
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  });
}

export async function getPublishedOrderFile(req, res) {
  const { orders } = await getCollections();
  const order = await orders.findOne({ id: req.params.id, status: 'published' });

  if (!order || (!order.file?.gridfsId && !order.file?.storedName)) {
    return res.status(404).json({ error: 'Published document file not found.' });
  }

  const disposition = req.query?.disposition === 'inline' ? 'inline' : 'attachment';
  const safeName = sanitizeFilename(order.file.originalName);

  const found = await streamOriginalFromGridFS(order.file, res, {
    disposition,
    safeName,
    cacheControl: 'public, max-age=60',
  });

  if (!found && !res.headersSent) {
    return res.status(404).json({ error: 'Document file unavailable in GridFS storage.' });
  }
}

export async function verifyPublicOrderHandler(req, res) {
  const versionParam = req.query?.v ? Number(req.query.v) : undefined;
  const info = await getPublicVerificationInfo(req.params.id, versionParam);
  const statusCode = info.validityStatus === 'NOT_FOUND' ? 404 : 200;
  return res.status(statusCode).json(info);
}

export async function getPublicVerificationQrHandler(req, res) {
  const versionParam = req.query?.v ? Number(req.query.v) : undefined;
  const url = buildPublicVerificationUrl(req.params.id, versionParam);
  const svg = await generateVerificationQrSvg(url);
  res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=300');
  return res.status(200).send(svg);
}
