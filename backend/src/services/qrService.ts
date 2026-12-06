import QRCode from 'qrcode';
import { env } from '../config/env.js';
import { getCollections } from '../models/collections.js';
import { computeCanonicalContentSha256, listOrderVersions } from './versioningService.js';

export function buildPublicVerificationUrl(orderId: string, versionNumber?: number | null): string {
  const base = `${env.frontendUrl}/verify/${encodeURIComponent(orderId)}`;
  if (versionNumber && Number.isFinite(versionNumber) && Number(versionNumber) > 0) {
    return `${base}?v=${Number(versionNumber)}`;
  }
  return base;
}

export async function generateVerificationQrSvg(verificationUrl: string): Promise<string> {
  return QRCode.toString(verificationUrl, {
    type: 'svg',
    errorCorrectionLevel: 'M',
    margin: 2,
    width: 220,
    color: {
      dark: '#142B4A',
      light: '#FFFFFF',
    },
  });
}

export async function getPublicVerificationInfo(orderId: string, requestedVersion?: number) {
  const { orders } = await getCollections();
  const order = await orders.findOne({ id: orderId });
  const versions = await listOrderVersions(orderId);

  if (!order) {
    return {
      verified: false,
      exists: false,
      orderId,
      validityStatus: 'NOT_FOUND',
      message: 'No official government order record matches this verification identifier.',
      verificationUrl: buildPublicVerificationUrl(orderId),
    };
  }

  const publicLifecycleStatuses = new Set(['published', 'amended', 'superseded', 'withdrawn']);
  const wasEverPublished = publicLifecycleStatuses.has(order.status) || versions.length > 0;

  if (!wasEverPublished) {
    // Strictly never expose confidential/draft/unpublished content or titles
    return {
      verified: false,
      exists: true,
      orderId: order.id,
      validityStatus: 'UNPUBLISHED',
      message: 'This document has not been published to the official public gazette.',
      verificationUrl: buildPublicVerificationUrl(order.id),
    };
  }

  const selectedVersion = requestedVersion
    ? versions.find((v) => Number(v.versionNumber) === Number(requestedVersion)) || null
    : versions[0] || null;

  if (requestedVersion && !selectedVersion && versions.length > 0) {
    return {
      verified: false,
      exists: true,
      orderId: order.id,
      validityStatus: 'VERSION_NOT_FOUND',
      message: `Version v${requestedVersion} does not exist for order ${order.number}.`,
      currentVersionNumber: Number(order.currentVersionNumber || versions[0]?.versionNumber || 1),
      verificationUrl: buildPublicVerificationUrl(order.id),
    };
  }

  let validityStatus = 'VALID';
  if (order.status === 'withdrawn' || order.lifecycleState === 'WITHDRAWN') {
    validityStatus = 'WITHDRAWN';
  } else if (order.status === 'superseded' || order.lifecycleState === 'SUPERSEDED') {
    validityStatus = 'SUPERSEDED';
  } else if (order.status === 'review' || order.status === 'archived') {
    validityStatus = 'UNPUBLISHED';
  } else if (selectedVersion && versions[0] && selectedVersion.versionNumber < versions[0].versionNumber) {
    validityStatus = 'SUPERSEDED_VERSION';
  } else if ((order.currentVersionNumber || versions.length) > 1 || order.lifecycleState === 'AMENDED') {
    validityStatus = 'AMENDED';
  }

  const checksum =
    selectedVersion?.sha256 ||
    order.publishedSha256 ||
    order.file?.sha256 ||
    computeCanonicalContentSha256(order);
  const contentChecksum =
    selectedVersion?.contentSha256 || computeCanonicalContentSha256(order);

  const currentVersionNum = Number(order.currentVersionNumber || versions[0]?.versionNumber || 1);
  const activeUrl = buildPublicVerificationUrl(order.id, selectedVersion?.versionNumber || currentVersionNum);

  return {
    verified: validityStatus === 'VALID' || validityStatus === 'AMENDED',
    exists: true,
    orderId: order.id,
    orderNumber: order.number,
    title: selectedVersion?.title || order.title,
    department: selectedVersion?.department || order.department,
    category: selectedVersion?.category || order.category,
    states: selectedVersion?.states || order.states || [],
    publishedAt: selectedVersion?.publishedAt || order.publishedAt,
    currentVersionNumber: currentVersionNum,
    currentVersionId: order.currentVersionId || versions[0]?.versionId || `${order.id}-v${currentVersionNum}`,
    inspectedVersionNumber: selectedVersion?.versionNumber || currentVersionNum,
    inspectedVersionId: selectedVersion?.versionId || `${order.id}-v${currentVersionNum}`,
    sha256: checksum,
    contentSha256: contentChecksum,
    validityStatus,
    lifecycleState: order.lifecycleState || (order.status === 'published' ? 'PUBLISHED' : order.status.toUpperCase()),
    amendmentNote:
      selectedVersion && selectedVersion.versionNumber > 1
        ? selectedVersion.changeSummary
        : order.lastAmendmentSummary || null,
    supersededBy:
      order.supersededByOrderId || order.supersededByNumber
        ? {
            orderId: order.supersededByOrderId || null,
            orderNumber: order.supersededByNumber || null,
            reason: order.supersededReason || null,
            at: order.supersededAt || null,
          }
        : null,
    withdrawnInfo:
      order.status === 'withdrawn' || order.lifecycleState === 'WITHDRAWN'
        ? {
            reason: order.withdrawnReason || null,
            at: order.withdrawnAt || null,
            by: order.withdrawnBy || null,
          }
        : null,
    verificationUrl: activeUrl,
    versions: versions.map((v) => ({
      versionNumber: v.versionNumber,
      versionId: v.versionId,
      publishedAt: v.publishedAt,
      publishedBy: v.publishedBy,
      changeSummary: v.changeSummary,
      sha256: v.sha256,
      validityStatus: v.validityStatus,
    })),
  };
}
