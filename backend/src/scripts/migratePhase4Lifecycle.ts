import { pathToFileURL } from 'url';
import { closeDb, connectDb } from '../config/db.js';
import { appendAuditLog, getCollections } from '../models/collections.js';
import { resolveLifecycleState } from '../services/lifecycleService.js';
import { createImmutableVersionSnapshot } from '../services/versioningService.js';

export interface MigrationReport {
  scannedOrders: number;
  updatedOrdersMetadata: number;
  backfilledPublishedVersions: number;
  skippedAlreadyMigrated: number;
}

/**
 * Idempotent migration script for existing records:
 * - Backfills `recordVersion`, `lifecycleState`, and version pointers on legacy orders.
 * - Creates initial immutable `documentVersions` snapshots for existing published orders
 *   that do not yet have a version record.
 * - Strictly preserves existing historical `auditLogs` untouched.
 */
export async function migrateExistingRecordsLifecycle(options: {
  writeAudit?: boolean;
} = {}): Promise<MigrationReport> {
  await connectDb();
  const { orders, documentVersions } = await getCollections();
  const allOrders = await orders.find().toArray();

  let updatedOrdersMetadata = 0;
  let backfilledPublishedVersions = 0;
  let skippedAlreadyMigrated = 0;

  for (const order of allOrders) {
    const resolvedState = resolveLifecycleState(order);
    const hasRecordVersion = typeof order.recordVersion === 'number' && order.recordVersion >= 1;
    const hasLifecycle = Boolean(order.lifecycleState);

    const existingVerCount = await documentVersions.countDocuments({ orderId: order.id });
    let snapshotInfo: { versionNumber: number; versionId: string; sha256: string; contentSha256: string } | null = null;

    const isPublishedLike =
      order.status === 'published' || order.status === 'superseded' || order.status === 'withdrawn';
    if (isPublishedLike && existingVerCount === 0) {
      const snap = await createImmutableVersionSnapshot({
        order,
        actor: {
          id: order.publishedById || order.createdById || null,
          name: order.publishedBy || order.createdBy || 'System Migration',
        },
        publishedAt: String(order.publishedAt || order.updatedAt || order.createdAt || new Date().toISOString()),
        changeSummary: 'Backfilled initial published version during Phase 4 migration',
        validityStatus: 'PUBLISHED',
      });
      snapshotInfo = {
        versionNumber: snap.versionNumber,
        versionId: snap.versionId,
        sha256: snap.sha256,
        contentSha256: snap.contentSha256,
      };
      backfilledPublishedVersions += 1;
    }

    const patch: Record<string, unknown> = {};
    if (!hasRecordVersion) patch.recordVersion = 1;
    if (!hasLifecycle) patch.lifecycleState = resolvedState;
    if (snapshotInfo) {
      if (!order.currentVersionNumber) patch.currentVersionNumber = snapshotInfo.versionNumber;
      if (!order.currentVersionId) patch.currentVersionId = snapshotInfo.versionId;
      if (!order.publishedSha256) patch.publishedSha256 = snapshotInfo.sha256;
      if (!order.publishedContentSha256) patch.publishedContentSha256 = snapshotInfo.contentSha256;
    }

    if (Object.keys(patch).length > 0) {
      await orders.updateOne({ id: order.id }, { $set: patch });
      updatedOrdersMetadata += 1;
    } else if (!snapshotInfo) {
      skippedAlreadyMigrated += 1;
    }
  }

  if (options.writeAudit && (updatedOrdersMetadata > 0 || backfilledPublishedVersions > 0)) {
    await appendAuditLog(
      { id: null, email: 'migration@bharat-orders.local', role: 'SYSTEM' },
      'PHASE4_LIFECYCLE_MIGRATION',
      'orders/documentVersions',
      `updated=${updatedOrdersMetadata}, backfilledVersions=${backfilledPublishedVersions}`
    );
  }

  return {
    scannedOrders: allOrders.length,
    updatedOrdersMetadata,
    backfilledPublishedVersions,
    skippedAlreadyMigrated,
  };
}

const isCliRun = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isCliRun) {
  migrateExistingRecordsLifecycle({ writeAudit: true })
    .then(async (report) => {
      console.log('[Migration:Phase4] Completed cleanly:', JSON.stringify(report));
      await closeDb();
      process.exit(0);
    })
    .catch(async (err) => {
      console.error('[Migration:Phase4] Failed:', err);
      await closeDb().catch(() => {});
      process.exit(1);
    });
}
