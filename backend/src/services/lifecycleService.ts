import crypto from 'crypto';
import { AppError } from '../errors/AppError.js';
import { appendAuditLog, getCollections } from '../models/collections.js';
import { bus } from './eventService.js';
import { purgeOrderChunks } from './ragService.js';
import {
  evaluatePublishPermission,
  hasAnyPermission,
  hasPermission,
  PERMISSIONS,
  ROLES,
} from './rbacService.js';
import {
  computeCanonicalContentSha256,
  createImmutableVersionSnapshot,
} from './versioningService.js';

export type LifecycleState =
  | 'DRAFT'
  | 'PROCESSING'
  | 'TRANSLATION_PENDING'
  | 'UNDER_REVIEW'
  | 'APPROVED'
  | 'SCHEDULED'
  | 'PUBLISHED'
  | 'REJECTED'
  | 'FAILED'
  | 'AMENDED'
  | 'SUPERSEDED'
  | 'WITHDRAWN'
  | 'ARCHIVED';

export const LIFECYCLE_TRANSITIONS: Record<
  LifecycleState,
  { allowedTo: LifecycleState[] }
> = {
  DRAFT: { allowedTo: ['PROCESSING', 'TRANSLATION_PENDING', 'UNDER_REVIEW', 'ARCHIVED'] },
  PROCESSING: { allowedTo: ['TRANSLATION_PENDING', 'UNDER_REVIEW', 'FAILED'] },
  TRANSLATION_PENDING: { allowedTo: ['UNDER_REVIEW', 'APPROVED', 'REJECTED', 'FAILED'] },
  UNDER_REVIEW: { allowedTo: ['APPROVED', 'SCHEDULED', 'PUBLISHED', 'REJECTED', 'WITHDRAWN', 'ARCHIVED'] },
  APPROVED: { allowedTo: ['SCHEDULED', 'PUBLISHED', 'REJECTED', 'WITHDRAWN', 'ARCHIVED'] },
  SCHEDULED: { allowedTo: ['PUBLISHED', 'UNDER_REVIEW', 'APPROVED', 'WITHDRAWN', 'ARCHIVED'] },
  PUBLISHED: { allowedTo: ['AMENDED', 'SUPERSEDED', 'WITHDRAWN', 'UNDER_REVIEW', 'ARCHIVED'] },
  AMENDED: { allowedTo: ['AMENDED', 'SUPERSEDED', 'WITHDRAWN', 'UNDER_REVIEW', 'ARCHIVED'] },
  REJECTED: { allowedTo: ['UNDER_REVIEW', 'DRAFT', 'ARCHIVED'] },
  FAILED: { allowedTo: ['PROCESSING', 'UNDER_REVIEW', 'ARCHIVED'] },
  SUPERSEDED: { allowedTo: ['ARCHIVED'] },
  WITHDRAWN: { allowedTo: ['ARCHIVED', 'UNDER_REVIEW'] },
  ARCHIVED: { allowedTo: ['UNDER_REVIEW'] },
};

export function resolveLifecycleState(order: Record<string, any>): LifecycleState {
  if (!order) return 'DRAFT';
  const explicit = String(order.lifecycleState || '').toUpperCase();
  const status = String(order.status || '').toLowerCase();

  if (status === 'draft') return 'DRAFT';
  if (status === 'processing') return 'PROCESSING';
  if (status === 'extraction_failed' || status === 'failed' || order.processingStatus === 'failed') {
    return 'FAILED';
  }
  if (status === 'extracted') return 'TRANSLATION_PENDING';
  if (status === 'scheduled') return 'SCHEDULED';
  if (status === 'superseded') return 'SUPERSEDED';
  if (status === 'withdrawn') return 'WITHDRAWN';
  if (status === 'rejected') return 'REJECTED';
  if (status === 'archived') return 'ARCHIVED';
  if (status === 'published') {
    return explicit === 'AMENDED' ? 'AMENDED' : 'PUBLISHED';
  }
  if (status === 'approved') return 'APPROVED';
  if (status === 'review') {
    const langs: string[] = Array.isArray(order.languages) ? order.languages : [];
    const allApproved =
      langs.length > 0 && langs.every((l) => order.translations?.[l]?.status === 'approved');
    if (allApproved && explicit === 'APPROVED') return 'APPROVED';
    return 'UNDER_REVIEW';
  }
  return 'UNDER_REVIEW';
}

export function assertValidTransition(current: LifecycleState, target: LifecycleState) {
  const rule = LIFECYCLE_TRANSITIONS[current];
  if (!rule || !rule.allowedTo.includes(target)) {
    throw new AppError(
      400,
      'INVALID_STATE_TRANSITION',
      `Invalid lifecycle transition from ${current} to ${target}.`
    );
  }
}

function recordVersionFilter(currentRecordVersion: number): Record<string, unknown> {
  return currentRecordVersion === 1
    ? { $or: [{ recordVersion: 1 }, { recordVersion: { $exists: false } }] }
    : { recordVersion: currentRecordVersion };
}

export function assertExpectedVersion(order: Record<string, any>, expectedVersion?: number | null) {
  if (expectedVersion === undefined || expectedVersion === null) return;
  const actual = Number(order.recordVersion || 1);
  if (Number(expectedVersion) !== actual) {
    throw new AppError(
      409,
      'CONCURRENT_MODIFICATION',
      `Concurrent modification detected: expected recordVersion ${expectedVersion}, actual recordVersion is ${actual}. Refresh and retry.`,
      { expectedVersion: Number(expectedVersion), actualVersion: actual }
    );
  }
}

export async function runWithIdempotency<T extends Record<string, unknown>>(params: {
  idempotencyKey?: string | null;
  scope: string;
  orderId: string;
  actorId: string;
  requestPayload: unknown;
  execute: () => Promise<{ statusCode: number; body: T }>;
}): Promise<{ statusCode: number; body: T; replayed: boolean }> {
  const key = params.idempotencyKey ? String(params.idempotencyKey).trim() : '';
  if (!key) {
    const out = await params.execute();
    return { ...out, replayed: false };
  }

  const { idempotencyKeys } = await getCollections();
  const requestHash = crypto
    .createHash('sha256')
    .update(JSON.stringify(params.requestPayload ?? {}))
    .digest('hex');

  const existing = await idempotencyKeys.findOne({
    key,
    scope: params.scope,
    orderId: params.orderId,
  });
  if (existing) {
    if (existing.requestHash !== requestHash) {
      throw new AppError(
        409,
        'IDEMPOTENCY_KEY_CONFLICT',
        'Idempotency-Key was already used with a different request payload.'
      );
    }
    return {
      statusCode: Number(existing.statusCode || 200),
      body: existing.responseBody as T,
      replayed: true,
    };
  }

  const result = await params.execute();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 24 * 60 * 60 * 1000);

  try {
    await idempotencyKeys.insertOne({
      key,
      scope: params.scope,
      orderId: params.orderId,
      actorId: params.actorId,
      requestHash,
      statusCode: result.statusCode,
      responseBody: result.body,
      createdAt: now.toISOString(),
      expiresAt,
    });
  } catch {
    // Ignore duplicate key race after successful execution
  }

  return { ...result, replayed: false };
}

export function checkAllTranslationsApproved(order: Record<string, any>) {
  if (order.processingStatus === 'failed' || !String(order.content || '').trim()) {
    throw new AppError(
      400,
      'EXTRACTION_INCOMPLETE',
      'Cannot publish an order whose document extraction or OCR failed.'
    );
  }
  const targetLangs = Array.isArray(order.languages) ? order.languages : [];
  if (!targetLangs.length || !targetLangs.every((l) => order.translations?.[l]?.status === 'approved')) {
    throw new AppError(
      400,
      'UNAPPROVED_TRANSLATIONS',
      'Approve every language version before publishing.'
    );
  }
}

export function assertPublishAuthorized(actor: Record<string, any>, order: Record<string, any>) {
  const pubCheck = evaluatePublishPermission(actor, order);
  if (!pubCheck.allowed) {
    throw new AppError(403, 'PUBLISH_FORBIDDEN', String(pubCheck.reason || 'Publishing denied.'));
  }
}

export async function publishOrderLifecycle(params: {
  orderId: string;
  actor: { id: string; name: string; email: string; role: string; extraPermissions?: string[] };
  expectedVersion?: number | null;
  changeSummary?: string;
  fromScheduledJobId?: string;
  onPostPublish?: (orderId: string, processingVersion: number) => Promise<void>;
}) {
  const { orders } = await getCollections();
  const order = await orders.findOne({ id: params.orderId });
  if (!order) {
    throw new AppError(404, 'ORDER_NOT_FOUND', 'Order not found.');
  }

  assertPublishAuthorized(params.actor, order);
  assertExpectedVersion(order, params.expectedVersion);

  const currentLifecycle = resolveLifecycleState(order);
  if (currentLifecycle === 'PUBLISHED' || currentLifecycle === 'AMENDED') {
    throw new AppError(
      409,
      'DUPLICATE_PUBLISH',
      `Order ${order.number} is already published (current version v${order.currentVersionNumber || 1}). Use amend to create a new published version.`
    );
  }

  if (params.fromScheduledJobId) {
    if (order.status !== 'scheduled' || order.scheduledJobId !== params.fromScheduledJobId) {
      throw new AppError(
        409,
        'SCHEDULE_STALE_OR_CANCELLED',
        'Scheduled publication was cancelled, rescheduled, or already executed.'
      );
    }
  } else {
    assertValidTransition(currentLifecycle, 'PUBLISHED');
  }

  checkAllTranslationsApproved(order);

  const now = new Date().toISOString();
  const currentRecordVersion = Number(order.recordVersion || 1);
  const { documentVersions } = await getCollections();
  const latestVerDoc = await documentVersions.find({ orderId: order.id }).sort({ versionNumber: -1 }).limit(1).toArray();
  const nextVerNum = latestVerDoc.length > 0 ? Number(latestVerDoc[0].versionNumber) + 1 : 1;
  const nextVersionId = `${order.id}-v${nextVerNum}`;
  const contentSha256 = computeCanonicalContentSha256(order);
  const effectiveSha256 = order.file?.sha256 ? String(order.file.sha256) : contentSha256;

  const statusFilter = params.fromScheduledJobId
    ? {
        id: order.id,
        status: 'scheduled',
        scheduledJobId: params.fromScheduledJobId,
        ...recordVersionFilter(currentRecordVersion),
      }
    : {
        id: order.id,
        status: { $nin: ['published', 'withdrawn', 'superseded', 'archived'] },
        ...recordVersionFilter(currentRecordVersion),
      };

  const updateRes = await orders.findOneAndUpdate(
    statusFilter,
    {
      $set: {
        status: 'published',
        lifecycleState: 'PUBLISHED',
        publishedAt: now,
        updatedAt: now,
        publishedBy: params.actor.name,
        publishedById: params.actor.id,
        publicationRequested: false,
        scheduledPublishAt: null,
        scheduledJobId: null,
        scheduleStatus: params.fromScheduledJobId ? 'completed' : order.scheduleStatus || null,
        currentVersionNumber: nextVerNum,
        currentVersionId: nextVersionId,
        publishedSha256: effectiveSha256,
        publishedContentSha256: contentSha256,
      },
      $inc: { recordVersion: 1 },
      $push: {
        versionHistory: {
          action: params.fromScheduledJobId
            ? `Published v${nextVerNum} (Scheduled)`
            : `Published v${nextVerNum} to Public Portal`,
          versionNumber: nextVerNum,
          versionId: nextVersionId,
          actorName: params.actor.name,
          actorRole: params.actor.role,
          at: now,
        } as any,
      },
    },
    { returnDocument: 'after' }
  );

  if (!updateRes) {
    throw new AppError(
      409,
      'CONCURRENT_MODIFICATION',
      'Concurrent modification or duplicate publication detected; please reload the order.'
    );
  }

  const snapshot = await createImmutableVersionSnapshot({
    order,
    actor: params.actor,
    publishedAt: now,
    changeSummary:
      params.changeSummary ||
      (params.fromScheduledJobId ? 'Published automatically by schedule' : 'Official publication'),
    validityStatus: 'PUBLISHED',
  });

  if (params.onPostPublish) {
    await params.onPostPublish(order.id, Number(order.processingVersion || 1)).catch(() => {});
  }

  await appendAuditLog(
    params.actor,
    params.fromScheduledJobId ? 'ORDER_SCHEDULED_PUBLISHED' : 'ORDER_PUBLISHED',
    order.number,
    `version=${snapshot.versionId} sha256=${snapshot.sha256.slice(0, 12)}`
  );
  bus.emit('pub', { id: order.id, title: order.title, number: order.number, states: order.states });

  return { order: updateRes, version: snapshot };
}

export async function amendPublishedOrderLifecycle(params: {
  orderId: string;
  actor: { id: string; name: string; email: string; role: string; extraPermissions?: string[] };
  title?: string;
  content?: string;
  translations?: Record<string, { title?: string; text: string }>;
  changeSummary: string;
  expectedVersion?: number | null;
  onPostPublish?: (orderId: string, processingVersion: number) => Promise<void>;
}) {
  const { orders } = await getCollections();
  const order = await orders.findOne({ id: params.orderId });
  if (!order) throw new AppError(404, 'ORDER_NOT_FOUND', 'Order not found.');

  assertPublishAuthorized(params.actor, order);
  assertExpectedVersion(order, params.expectedVersion);

  const currentLifecycle = resolveLifecycleState(order);
  assertValidTransition(currentLifecycle, 'AMENDED');

  const summary = String(params.changeSummary || '').trim();
  if (summary.length < 3) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Amendment changeSummary (min 3 characters) is required.');
  }

  const now = new Date().toISOString();
  const nextTranslations = { ...(order.translations || {}) };
  if (params.translations) {
    for (const [lang, val] of Object.entries(params.translations)) {
      if (!val || !String(val.text || '').trim()) continue;
      const existing = nextTranslations[lang] || {};
      nextTranslations[lang] = {
        ...existing,
        title: val.title?.trim() || existing.title || params.title?.trim() || order.title,
        text: val.text.trim(),
        status: 'approved',
        reviewedBy: params.actor.name,
        reviewedById: params.actor.id,
        approvedAt: now,
        updatedAt: now,
      };
    }
  }

  const candidateOrder = {
    ...order,
    title: params.title?.trim() || order.title,
    content: params.content?.trim() || order.content,
    translations: nextTranslations,
  };

  const currentRecordVersion = Number(order.recordVersion || 1);
  const nextProcVer = Number(order.processingVersion || 1) + 1;
  const { documentVersions } = await getCollections();
  const latestVerDoc = await documentVersions.find({ orderId: order.id }).sort({ versionNumber: -1 }).limit(1).toArray();
  const nextVerNum = latestVerDoc.length > 0 ? Number(latestVerDoc[0].versionNumber) + 1 : 2;
  const nextVersionId = `${order.id}-v${nextVerNum}`;
  const contentSha256 = computeCanonicalContentSha256(candidateOrder);
  const effectiveSha256 = candidateOrder.file?.sha256 ? String(candidateOrder.file.sha256) : contentSha256;

  const updated = await orders.findOneAndUpdate(
    { id: order.id, status: 'published', ...recordVersionFilter(currentRecordVersion) },
    {
      $set: {
        title: candidateOrder.title,
        content: candidateOrder.content,
        translations: nextTranslations,
        status: 'published',
        lifecycleState: 'AMENDED',
        currentVersionNumber: nextVerNum,
        currentVersionId: nextVersionId,
        publishedSha256: effectiveSha256,
        publishedContentSha256: contentSha256,
        lastAmendmentSummary: summary,
        lastAmendedAt: now,
        lastAmendedBy: params.actor.name,
        processingVersion: nextProcVer,
        updatedAt: now,
      },
      $inc: { recordVersion: 1 },
      $push: {
        versionHistory: {
          action: `Amended -> Published v${nextVerNum}: ${summary}`,
          versionNumber: nextVerNum,
          versionId: nextVersionId,
          actorName: params.actor.name,
          actorRole: params.actor.role,
          at: now,
        } as any,
      },
    },
    { returnDocument: 'after' }
  );

  if (!updated) {
    throw new AppError(409, 'CONCURRENT_MODIFICATION', 'Concurrent modification occurred while amending order.');
  }

  const snapshot = await createImmutableVersionSnapshot({
    order: candidateOrder,
    actor: params.actor,
    publishedAt: now,
    changeSummary: summary,
    validityStatus: 'AMENDED',
  });

  if (params.onPostPublish) {
    await params.onPostPublish(order.id, nextProcVer).catch(() => {});
  }

  await appendAuditLog(
    params.actor,
    'ORDER_AMENDED',
    order.number,
    `version=${snapshot.versionId}; ${summary}`
  );
  bus.emit('pub', { id: order.id, title: candidateOrder.title, number: order.number, states: order.states });

  return { order: updated, version: snapshot };
}

export async function supersedeOrderLifecycle(params: {
  orderId: string;
  supersededByOrderId?: string | null;
  supersededByNumber?: string | null;
  reason?: string;
  actor: { id: string; name: string; email: string; role: string };
  expectedVersion?: number | null;
}) {
  const { orders } = await getCollections();
  const order = await orders.findOne({ id: params.orderId });
  if (!order) throw new AppError(404, 'ORDER_NOT_FOUND', 'Order not found.');
  if (!hasPermission(params.actor, PERMISSIONS.ORDERS_PUBLISH)) {
    throw new AppError(403, 'FORBIDDEN', 'Forbidden: Super Admin or publish permission required to supersede orders.');
  }

  assertExpectedVersion(order, params.expectedVersion);
  const currentLifecycle = resolveLifecycleState(order);
  assertValidTransition(currentLifecycle, 'SUPERSEDED');

  let targetNumber = String(params.supersededByNumber || '').trim();
  const targetId = params.supersededByOrderId ? String(params.supersededByOrderId).trim() : null;
  if (targetId) {
    if (targetId === order.id) {
      throw new AppError(400, 'INVALID_SUPERSESSION', 'An order cannot supersede itself.');
    }
    const replacement = await orders.findOne({ id: targetId });
    if (!replacement) {
      throw new AppError(404, 'REPLACEMENT_NOT_FOUND', 'Superseding replacement order not found.');
    }
    targetNumber = targetNumber || replacement.number;
  }

  const now = new Date().toISOString();
  const reason = String(params.reason || 'Superseded by a newer government order').trim();
  const currentRecordVersion = Number(order.recordVersion || 1);

  const updated = await orders.findOneAndUpdate(
    { id: order.id, ...recordVersionFilter(currentRecordVersion) },
    {
      $set: {
        status: 'superseded',
        lifecycleState: 'SUPERSEDED',
        supersededByOrderId: targetId,
        supersededByNumber: targetNumber || null,
        supersededReason: reason,
        supersededAt: now,
        supersededBy: params.actor.name,
        updatedAt: now,
      },
      $inc: { recordVersion: 1 },
      $push: {
        versionHistory: {
          action: `Marked Superseded${targetNumber ? ` by ${targetNumber}` : ''}`,
          actorName: params.actor.name,
          actorRole: params.actor.role,
          at: now,
        } as any,
      },
    },
    { returnDocument: 'after' }
  );

  if (!updated) {
    throw new AppError(409, 'CONCURRENT_MODIFICATION', 'Concurrent modification occurred while superseding order.');
  }

  await purgeOrderChunks(order.id).catch(() => {});
  await appendAuditLog(
    params.actor,
    'ORDER_SUPERSEDED',
    order.number,
    `by=${targetNumber || targetId || 'manual'}; ${reason}`
  );

  return updated;
}

export async function withdrawOrderLifecycle(params: {
  orderId: string;
  reason: string;
  actor: { id: string; name: string; email: string; role: string };
  expectedVersion?: number | null;
  onCancelSchedule?: (orderId: string, jobId: string | null) => Promise<void>;
}) {
  const { orders } = await getCollections();
  const order = await orders.findOne({ id: params.orderId });
  if (!order) throw new AppError(404, 'ORDER_NOT_FOUND', 'Order not found.');
  if (!hasAnyPermission(params.actor, [PERMISSIONS.ORDERS_UNPUBLISH, PERMISSIONS.ORDERS_PUBLISH])) {
    throw new AppError(403, 'FORBIDDEN', 'Forbidden: Missing permission to withdraw orders.');
  }

  assertExpectedVersion(order, params.expectedVersion);
  const currentLifecycle = resolveLifecycleState(order);
  assertValidTransition(currentLifecycle, 'WITHDRAWN');

  const reason = String(params.reason || '').trim();
  if (reason.length < 3) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Withdrawal reason (min 3 characters) is required.');
  }

  if (order.status === 'scheduled' && params.onCancelSchedule) {
    await params.onCancelSchedule(order.id, order.scheduledJobId || null).catch(() => {});
  }

  const now = new Date().toISOString();
  const currentRecordVersion = Number(order.recordVersion || 1);

  const updated = await orders.findOneAndUpdate(
    { id: order.id, ...recordVersionFilter(currentRecordVersion) },
    {
      $set: {
        status: 'withdrawn',
        lifecycleState: 'WITHDRAWN',
        withdrawnReason: reason,
        withdrawnAt: now,
        withdrawnBy: params.actor.name,
        withdrawnById: params.actor.id,
        scheduledPublishAt: null,
        scheduledJobId: null,
        scheduleStatus: order.status === 'scheduled' ? 'cancelled' : order.scheduleStatus || null,
        updatedAt: now,
      },
      $inc: { recordVersion: 1 },
      $push: {
        versionHistory: {
          action: `Withdrawn: ${reason}`,
          actorName: params.actor.name,
          actorRole: params.actor.role,
          at: now,
        } as any,
      },
    },
    { returnDocument: 'after' }
  );

  if (!updated) {
    throw new AppError(409, 'CONCURRENT_MODIFICATION', 'Concurrent modification occurred while withdrawing order.');
  }

  await purgeOrderChunks(order.id).catch(() => {});
  await appendAuditLog(params.actor, 'ORDER_WITHDRAWN', order.number, reason);

  return updated;
}

export async function markOrderApprovedLifecycle(params: {
  orderId: string;
  actor: { id: string; name: string; email: string; role: string };
  expectedVersion?: number | null;
}) {
  const { orders } = await getCollections();
  const order = await orders.findOne({ id: params.orderId });
  if (!order) throw new AppError(404, 'ORDER_NOT_FOUND', 'Order not found.');
  if (!hasAnyPermission(params.actor, [PERMISSIONS.TRANSLATIONS_APPROVE, PERMISSIONS.ORDERS_PUBLISH])) {
    throw new AppError(403, 'FORBIDDEN', 'Forbidden: Reviewer or Admin approval role required.');
  }

  assertExpectedVersion(order, params.expectedVersion);
  const currentLifecycle = resolveLifecycleState(order);
  assertValidTransition(currentLifecycle, 'APPROVED');
  checkAllTranslationsApproved(order);

  const now = new Date().toISOString();
  const currentRecordVersion = Number(order.recordVersion || 1);

  const updated = await orders.findOneAndUpdate(
    { id: order.id, ...recordVersionFilter(currentRecordVersion) },
    {
      $set: {
        status: 'approved',
        lifecycleState: 'APPROVED',
        approvedAt: now,
        approvedBy: params.actor.name,
        updatedAt: now,
      },
      $inc: { recordVersion: 1 },
      $push: {
        versionHistory: {
          action: 'Order Marked Fully Approved & Ready to Publish',
          actorName: params.actor.name,
          actorRole: params.actor.role,
          at: now,
        } as any,
      },
    },
    { returnDocument: 'after' }
  );

  if (!updated) {
    throw new AppError(409, 'CONCURRENT_MODIFICATION', 'Concurrent modification occurred while marking order approved.');
  }

  await appendAuditLog(params.actor, 'ORDER_APPROVED', order.number);
  return updated;
}

export async function rejectOrderLifecycle(params: {
  orderId: string;
  reason: string;
  actor: { id: string; name: string; email: string; role: string };
  expectedVersion?: number | null;
}) {
  const { orders } = await getCollections();
  const order = await orders.findOne({ id: params.orderId });
  if (!order) throw new AppError(404, 'ORDER_NOT_FOUND', 'Order not found.');
  if (
    !hasAnyPermission(params.actor, [
      PERMISSIONS.TRANSLATIONS_REJECT,
      PERMISSIONS.ORDERS_UNPUBLISH,
      PERMISSIONS.ORDERS_PUBLISH,
    ])
  ) {
    throw new AppError(403, 'FORBIDDEN', 'Forbidden: Reviewer or Admin permission required to reject order.');
  }

  assertExpectedVersion(order, params.expectedVersion);
  const currentLifecycle = resolveLifecycleState(order);
  assertValidTransition(currentLifecycle, 'REJECTED');

  const reason = String(params.reason || '').trim() || 'Rejected during governance review';
  const now = new Date().toISOString();
  const currentRecordVersion = Number(order.recordVersion || 1);

  const updated = await orders.findOneAndUpdate(
    { id: order.id, ...recordVersionFilter(currentRecordVersion) },
    {
      $set: {
        status: 'rejected',
        lifecycleState: 'REJECTED',
        rejectedReason: reason,
        rejectedAt: now,
        rejectedBy: params.actor.name,
        updatedAt: now,
      },
      $inc: { recordVersion: 1 },
      $push: {
        versionHistory: {
          action: `Rejected: ${reason}`,
          actorName: params.actor.name,
          actorRole: params.actor.role,
          at: now,
        } as any,
      },
    },
    { returnDocument: 'after' }
  );

  if (!updated) {
    throw new AppError(409, 'CONCURRENT_MODIFICATION', 'Concurrent modification occurred while rejecting order.');
  }

  await purgeOrderChunks(order.id).catch(() => {});
  await appendAuditLog(params.actor, 'ORDER_LIFECYCLE_REJECTED', order.number, reason);
  return updated;
}

export function getPublishedContentIntegrity(order: Record<string, any>) {
  return computeCanonicalContentSha256(order);
}
