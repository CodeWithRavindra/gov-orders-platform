import { normalizeRole } from '@/lib/rbac';

export function StatusBadge({ status, label }) {
  const map = {
    published: { cls: 'published', text: 'Published', dot: true },
    PUBLISHED: { cls: 'published', text: 'Published', dot: true },
    VALID: { cls: 'published', text: 'Valid', dot: true },
    amended: { cls: 'info', text: 'Amended', dot: true },
    AMENDED: { cls: 'info', text: 'Amended', dot: true },
    scheduled: { cls: 'pending', text: 'Scheduled', dot: true },
    SCHEDULED: { cls: 'pending', text: 'Scheduled', dot: true },
    superseded: { cls: 'warning', text: 'Superseded', dot: true },
    SUPERSEDED: { cls: 'warning', text: 'Superseded', dot: true },
    SUPERSEDED_VERSION: { cls: 'warning', text: 'Historical Version', dot: true },
    withdrawn: { cls: 'failed', text: 'Withdrawn', dot: true },
    WITHDRAWN: { cls: 'failed', text: 'Withdrawn', dot: true },
    processing: { cls: 'review', text: 'Processing', dot: true },
    queued: { cls: 'pending', text: 'Queued', dot: true },
    running: { cls: 'review', text: 'Running', dot: true },
    cancelled: { cls: 'neutral', text: 'Cancelled', dot: true },
    partial_failed: { cls: 'warning', text: 'Partial Failed', dot: true },
    draft: { cls: 'neutral', text: 'Draft', dot: true },
    archived: { cls: 'neutral', text: 'Archived', dot: true },
    review: { cls: 'review', text: 'In Review', dot: true },
    extracted: { cls: 'neutral', text: 'Extracted', dot: true },
    extraction_failed: { cls: 'failed', text: 'Extraction Failed', dot: true },
    processed: { cls: 'published', text: 'Processed', dot: true },
    corrected: { cls: 'approved', text: 'Manually Corrected', dot: true },
    approved: { cls: 'approved', text: 'Approved', dot: true },
    pending: { cls: 'pending', text: 'Pending Review', dot: true },
    rejected: { cls: 'failed', text: 'Rejected', dot: true },
    failed: { cls: 'failed', text: 'Failed', dot: true },
    active: { cls: 'published', text: 'Active', dot: true },
    inactive: { cls: 'failed', text: 'Deactivated', dot: true },
    open: { cls: 'review', text: 'Open', dot: true },
    in_review: { cls: 'info', text: 'In Review', dot: true },
    resolved: { cls: 'published', text: 'Resolved', dot: true },
    dismissed: { cls: 'neutral', text: 'Dismissed', dot: true },
    received: { cls: 'info', text: 'Received', dot: true },
    in_progress: { cls: 'review', text: 'In Progress', dot: true },
    closed: { cls: 'neutral', text: 'Closed', dot: true },
  };
  const cfg = map[status] || { cls: 'neutral', text: label || status || 'Unknown', dot: false };
  return (
    <span className={`badge ${cfg.cls}`}>
      {cfg.dot && <span className="badge-dot" />}
      {label || cfg.text}
    </span>
  );
}

export function RoleBadge({ role }) {
  const norm = normalizeRole(role);
  const map = {
    SUPER_ADMIN: { cls: 'navy-solid', text: 'Super Admin' },
    GOVERNMENT_OFFICIAL: { cls: 'neutral', text: 'Gov. Official' },
    TRANSLATION_REVIEWER: { cls: 'approved', text: 'Translation Reviewer' },
    CITIZEN: { cls: 'neutral', text: 'Citizen' },
  };
  const cfg = map[norm] || { cls: 'neutral', text: norm };
  return <span className={`badge ${cfg.cls}`}>{cfg.text}</span>;
}

export function CategoryBadge({ category }) {
  return <span className="badge neutral">{category || 'Order'}</span>;
}
