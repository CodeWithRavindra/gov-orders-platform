import { normalizeRole } from '@/lib/rbac';

export function StatusBadge({ status, label }) {
  const map = {
    published: { cls: 'published', text: 'Published', dot: true },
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
