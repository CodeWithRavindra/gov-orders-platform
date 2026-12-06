import crypto from 'crypto';
import { getCollections } from '../models/collections.js';
import { AppError } from '../errors/AppError.js';
import { env } from '../config/env.js';

export interface ImmutableVersionRecord {
  id: string;
  versionId: string;
  documentId: string;
  orderId: string;
  orderNumber: string;
  versionNumber: number;
  title: string;
  department: string;
  category: string;
  states: string[];
  issueDate: string;
  effectiveDate: string;
  language: string;
  content: string;
  originalFile: {
    gridfsId?: string | null;
    storedName?: string | null;
    originalName?: string | null;
    ext?: string | null;
    size?: number | null;
    sha256?: string | null;
  } | null;
  sha256: string;
  contentSha256: string;
  translations: Record<
    string,
    {
      title: string;
      text: string;
      status: string;
      reviewedBy?: string | null;
      reviewedById?: string | null;
      approvedAt?: string | null;
    }
  >;
  changeSummary: string;
  validityStatus: 'PUBLISHED' | 'AMENDED';
  createdBy: string;
  createdById: string | null;
  createdAt: string;
  approvalInfo: Record<
    string,
    {
      reviewedBy?: string | null;
      reviewedById?: string | null;
      approvedAt?: string | null;
    }
  >;
  publishedBy: string;
  publishedById: string | null;
  publishedAt: string;
  verificationUrl: string;
  immutable: true;
}

export function computeCanonicalContentSha256(order: Record<string, any>): string {
  const approvedTranslations = Object.entries(order?.translations || {})
    .filter(([, t]: [string, any]) => t && t.status === 'approved')
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([lang, t]: [string, any]) => ({
      lang,
      title: String(t.title || ''),
      text: String(t.text || ''),
    }));

  const canonical = JSON.stringify({
    orderId: String(order.id || ''),
    number: String(order.number || ''),
    title: String(order.title || ''),
    department: String(order.department || ''),
    category: String(order.category || ''),
    sourceLanguage: String(order.sourceLanguage || 'en'),
    content: String(order.content || ''),
    fileSha256: order.file?.sha256 ? String(order.file.sha256) : null,
    approvedTranslations,
  });

  return crypto.createHash('sha256').update(canonical, 'utf8').digest('hex');
}

export async function createImmutableVersionSnapshot(params: {
  order: Record<string, any>;
  actor: { id?: string | null; name?: string; email?: string };
  publishedAt: string;
  changeSummary?: string;
  validityStatus?: 'PUBLISHED' | 'AMENDED';
}): Promise<ImmutableVersionRecord> {
  const { documentVersions } = await getCollections();
  const { order, actor, publishedAt } = params;

  const latest = await documentVersions
    .find({ orderId: order.id })
    .sort({ versionNumber: -1 })
    .limit(1)
    .toArray();
  const nextVersionNumber = latest.length > 0 ? Number(latest[0].versionNumber) + 1 : 1;
  const versionId = `${order.id}-v${nextVersionNumber}`;

  const approvedTranslations: ImmutableVersionRecord['translations'] = {};
  const approvalInfo: ImmutableVersionRecord['approvalInfo'] = {};

  for (const [lang, tr] of Object.entries(order.translations || {}) as Array<[string, any]>) {
    if (!tr || tr.status !== 'approved') continue;
    approvedTranslations[lang] = {
      title: String(tr.title || order.title || ''),
      text: String(tr.text || ''),
      status: 'approved',
      reviewedBy: tr.reviewedBy || null,
      reviewedById: tr.reviewedById || null,
      approvedAt: tr.approvedAt || null,
    };
    approvalInfo[lang] = {
      reviewedBy: tr.reviewedBy || null,
      reviewedById: tr.reviewedById || null,
      approvedAt: tr.approvedAt || null,
    };
  }

  const contentSha256 = computeCanonicalContentSha256(order);
  const effectiveSha256 = order.file?.sha256 ? String(order.file.sha256) : contentSha256;

  const snapshot: ImmutableVersionRecord = {
    id: `ver-${order.id}-v${nextVersionNumber}`,
    versionId,
    documentId: order.id,
    orderId: order.id,
    orderNumber: order.number,
    versionNumber: nextVersionNumber,
    title: String(order.title || ''),
    department: String(order.department || ''),
    category: String(order.category || 'Order'),
    states: Array.isArray(order.states) ? [...order.states] : [],
    issueDate: String(order.issueDate || ''),
    effectiveDate: String(order.effectiveDate || ''),
    language: String(order.sourceLanguage || 'en'),
    content: String(order.content || ''),
    originalFile: order.file
      ? {
          gridfsId: order.file.gridfsId || null,
          storedName: order.file.storedName || null,
          originalName: order.file.originalName || null,
          ext: order.file.ext || null,
          size: order.file.size ?? null,
          sha256: order.file.sha256 || null,
        }
      : null,
    sha256: effectiveSha256,
    contentSha256,
    translations: approvedTranslations,
    changeSummary:
      String(params.changeSummary || '').trim() ||
      (nextVersionNumber === 1 ? 'Initial official publication' : `Published amendment v${nextVersionNumber}`),
    validityStatus: params.validityStatus || (nextVersionNumber > 1 ? 'AMENDED' : 'PUBLISHED'),
    createdBy: String(order.createdBy || actor.name || 'System'),
    createdById: order.createdById || null,
    createdAt: String(order.createdAt || publishedAt),
    approvalInfo,
    publishedBy: String(actor.name || actor.email || 'Super Admin'),
    publishedById: actor.id || null,
    publishedAt,
    verificationUrl: `${env.frontendUrl}/verify/${encodeURIComponent(order.id)}?v=${nextVersionNumber}`,
    immutable: true,
  };

  try {
    await documentVersions.insertOne({ ...snapshot });
  } catch (err: unknown) {
    const code = (err as { code?: number })?.code;
    if (code === 11000) {
      throw new AppError(409, 'VERSION_CONFLICT', 'Immutable version conflict detected; refusing to overwrite existing published version.');
    }
    throw err;
  }

  return snapshot;
}

export async function listOrderVersions(orderId: string): Promise<ImmutableVersionRecord[]> {
  const { documentVersions } = await getCollections();
  const docs = await documentVersions
    .find({ orderId })
    .sort({ versionNumber: -1 })
    .toArray();
  return docs as unknown as ImmutableVersionRecord[];
}

export async function getOrderVersionSnapshot(
  orderId: string,
  versionNumber?: number
): Promise<ImmutableVersionRecord | null> {
  const { documentVersions } = await getCollections();
  if (versionNumber && Number.isFinite(versionNumber)) {
    const doc = await documentVersions.findOne({ orderId, versionNumber: Number(versionNumber) });
    return (doc as unknown as ImmutableVersionRecord) || null;
  }
  const latest = await documentVersions
    .find({ orderId })
    .sort({ versionNumber: -1 })
    .limit(1)
    .toArray();
  return (latest[0] as unknown as ImmutableVersionRecord) || null;
}
