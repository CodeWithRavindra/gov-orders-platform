'use client';
import Link from 'next/link';
import { LANGS, STATES } from '@/lib/constants';
import { PERMISSIONS, hasPermission } from '@/lib/rbac';
import { StatusBadge } from '@/components/ui/Badge';
import { TranslationProgress } from '@/components/ui/ProgressBar';
import {
  AlertTriangleIcon,
  BuildingIcon,
  CheckCircleIcon,
  ClockIcon,
  FileTextIcon,
  GlobeIcon,
  PlusIcon,
  ShieldIcon,
  UserCheckIcon,
} from '@/components/ui/Icons';

export function computeOrderStats(orders = []) {
  let published = 0;
  let review = 0;
  let readyToPublish = 0;
  let totalTranslations = 0;
  let approvedTranslations = 0;
  let failedTranslations = 0;
  let rejectedTranslations = 0;
  let pendingTranslations = 0;
  const engines = {};
  const stateCounts = {};
  const deptCounts = {};

  for (const s of STATES) stateCounts[s.code] = { total: 0, published: 0 };

  for (const o of orders) {
    if (o.status === 'published') published += 1;
    else review += 1;

    const vals = Object.values(o.translations || {});
    const allApproved = vals.length > 0 && vals.every((t) => t.status === 'approved');
    if (o.status === 'review' && allApproved) readyToPublish += 1;

    for (const t of vals) {
      totalTranslations += 1;
      if (t.status === 'approved') approvedTranslations += 1;
      else if (t.status === 'failed') failedTranslations += 1;
      else if (t.status === 'rejected') rejectedTranslations += 1;
      else pendingTranslations += 1;

      const eng = t.engine || 'Unknown';
      if (!engines[eng]) engines[eng] = { total: 0, approved: 0, failed: 0 };
      engines[eng].total += 1;
      if (t.status === 'approved') engines[eng].approved += 1;
      if (t.status === 'failed') engines[eng].failed += 1;
    }

    for (const st of o.states || []) {
      if (!stateCounts[st]) stateCounts[st] = { total: 0, published: 0 };
      stateCounts[st].total += 1;
      if (o.status === 'published') stateCounts[st].published += 1;
    }

    const dept = o.department || 'Unspecified';
    if (!deptCounts[dept]) deptCounts[dept] = { total: 0, published: 0, review: 0 };
    deptCounts[dept].total += 1;
    if (o.status === 'published') deptCounts[dept].published += 1;
    else deptCounts[dept].review += 1;
  }

  const approvalRate = totalTranslations ? Math.round((approvedTranslations / totalTranslations) * 100) : 0;
  const activeStates = Object.values(stateCounts).filter((c) => c.total > 0).length;

  return {
    total: orders.length,
    published,
    review,
    readyToPublish,
    totalTranslations,
    approvedTranslations,
    failedTranslations,
    rejectedTranslations,
    pendingTranslations,
    approvalRate,
    activeStates,
    engines,
    stateCounts,
    deptCounts,
  };
}

export function KpiCard({ label, value, hint, icon, accent = 'navy' }) {
  const accentColor =
    accent === 'green' ? 'var(--grn)' : accent === 'red' ? 'var(--red)' : accent === 'amber' ? 'var(--amber)' : 'var(--navy)';
  const accentBg =
    accent === 'green'
      ? 'var(--grn-soft)'
      : accent === 'red'
      ? 'var(--red-soft)'
      : accent === 'amber'
      ? 'var(--amber-soft)'
      : 'var(--navy-tint)';

  return (
    <div className="kpi-card">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <span className="mut" style={{ fontSize: '0.8rem', fontWeight: 600 }}>
          {label}
        </span>
        <span
          style={{
            width: 32,
            height: 32,
            borderRadius: 8,
            background: accentBg,
            color: accentColor,
            display: 'grid',
            placeItems: 'center',
          }}
        >
          {icon}
        </span>
      </div>
      <div className="kpi-value">{value}</div>
      {hint && (
        <div className="mut" style={{ fontSize: '0.78rem' }}>
          {hint}
        </div>
      )}
    </div>
  );
}

export function OfficialRolePanel({ orders, stats, user }) {
  const attentionOrders = orders.filter((o) =>
    Object.values(o.translations || {}).some((t) => t.status === 'failed' || t.status === 'rejected')
  );

  return (
    <div style={{ marginBottom: '1.25rem' }}>
      <div
        className="card"
        style={{
          marginBottom: '1rem',
          background: 'linear-gradient(135deg, #0f294d 0%, #173a6b 100%)',
          color: '#fff',
          border: 'none',
        }}
      >
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <div>
            <div className="badge" style={{ background: 'rgba(255,255,255,0.14)', color: '#fff', marginBottom: '0.5rem' }}>
              Government Official Workspace
            </div>
            <h2 style={{ color: '#fff', margin: '0 0 0.25rem', fontSize: '1.25rem' }}>
              Welcome, {user?.name}
            </h2>
            <p style={{ margin: 0, color: '#cbd5e1', fontSize: '0.88rem' }}>
              {user?.dept} · Scoped to orders owned by your department. Upload circulars, initiate translations, and request publication.
            </p>
          </div>
          <Link href="/dashboard/new" className="btn" style={{ background: '#fff', color: 'var(--navy)', borderColor: '#fff' }}>
            <PlusIcon size={16} /> Upload New Order
          </Link>
        </div>
      </div>

      <div className="kpi-grid">
        <KpiCard label="Department Orders" value={stats.total} hint="Scoped to your department" icon={<FileTextIcon size={17} />} />
        <KpiCard label="In Review" value={stats.review} hint={`${stats.pendingTranslations} translation(s) pending`} icon={<ClockIcon size={17} />} accent="amber" />
        <KpiCard label="Needs Attention" value={stats.failedTranslations + stats.rejectedTranslations} hint={attentionOrders.length ? `${attentionOrders.length} order(s) failed/rejected` : 'No failed or rejected versions'} icon={<AlertTriangleIcon size={17} />} accent={stats.failedTranslations + stats.rejectedTranslations ? 'red' : 'green'} />
        <KpiCard label="Published Live" value={stats.published} hint={`Across ${stats.activeStates} state portals`} icon={<CheckCircleIcon size={17} />} accent="green" />
      </div>
    </div>
  );
}

export function ReviewerRolePanel({ orders, stats, user, onQuickFilterReady }) {
  const readyOrders = orders.filter(
    (o) => o.status === 'review' && Object.values(o.translations || {}).every((t) => t.status === 'approved')
  );
  const canPublish = hasPermission(user, PERMISSIONS.ORDERS_PUBLISH);

  return (
    <div style={{ marginBottom: '1.25rem' }}>
      <div className="card" style={{ marginBottom: '1rem', borderLeft: '4px solid var(--grn)' }}>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <div>
            <div className="row" style={{ gap: '0.5rem', marginBottom: '0.3rem' }}>
              <span className="badge approved">Translation Reviewer Desk</span>
              {!canPublish && (
                <span className="badge neutral">Separation of duties: Publishing requires Super Admin or explicit permission</span>
              )}
            </div>
            <h2 style={{ margin: '0 0 0.2rem', fontSize: '1.2rem' }}>Assigned Translation Review Queue</h2>
            <p className="mut" style={{ margin: 0 }}>
              Showing only orders explicitly assigned to {user?.name}. Edit translations and approve or reject versions.
            </p>
          </div>
          {readyOrders.length > 0 && (
            <button type="button" className="btn ok" onClick={onQuickFilterReady}>
              <UserCheckIcon size={15} /> View {readyOrders.length} Fully Approved
            </button>
          )}
        </div>
      </div>

      <div className="kpi-grid">
        <KpiCard label="Assigned Orders" value={stats.total} hint="Explicitly assigned to you" icon={<FileTextIcon size={17} />} />
        <KpiCard label="Awaiting Review" value={stats.review} hint={`${stats.pendingTranslations} pending version(s)`} icon={<ClockIcon size={17} />} accent="amber" />
        <KpiCard label="Approval Rate" value={`${stats.approvalRate}%`} hint={`${stats.approvedTranslations} / ${stats.totalTranslations} versions`} icon={<GlobeIcon size={17} />} />
        <KpiCard label="Published" value={stats.published} hint="Live on citizen portals" icon={<CheckCircleIcon size={17} />} accent="green" />
      </div>
    </div>
  );
}

export function AdminRolePanel({ orders, stats }) {
  const engineEntries = Object.entries(stats.engines);
  const deptEntries = Object.entries(stats.deptCounts);

  return (
    <div style={{ marginBottom: '1.25rem' }}>
      <div className="card" style={{ marginBottom: '1rem', borderLeft: '4px solid var(--navy)' }}>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <div>
            <span className="badge navy-solid" style={{ marginBottom: '0.35rem' }}>Super Administrator Console</span>
            <h2 style={{ margin: '0 0 0.2rem', fontSize: '1.2rem' }}>Full Platform Governance & Publishing Control</h2>
            <p className="mut" style={{ margin: 0 }}>
              Manage users, assign translation reviewers, configure states & languages, and publish approved orders.
            </p>
          </div>
          <div className="row" style={{ gap: '0.5rem' }}>
            <Link href="/dashboard/admin" className="btn pri">
              <ShieldIcon size={15} /> Manage Users & Settings
            </Link>
            <Link href="/dashboard/new" className="btn">
              <PlusIcon size={15} /> New Order
            </Link>
          </div>
        </div>
      </div>

      <div className="kpi-grid">
        <KpiCard label="All Platform Orders" value={stats.total} hint={`${stats.published} published · ${stats.readyToPublish} ready to publish`} icon={<ShieldIcon size={17} />} />
        <KpiCard label="Language Versions" value={stats.totalTranslations} hint={`${stats.approvalRate}% approved`} icon={<GlobeIcon size={17} />} accent="green" />
        <KpiCard label="State Coverage" value={`${stats.activeStates}/${STATES.length}`} hint="States with active orders" icon={<BuildingIcon size={17} />} />
        <KpiCard label="Translation Errors" value={stats.failedTranslations + stats.rejectedTranslations} hint={`${stats.failedTranslations} failed · ${stats.rejectedTranslations} rejected`} icon={<AlertTriangleIcon size={17} />} accent={stats.failedTranslations + stats.rejectedTranslations ? 'red' : 'green'} />
      </div>

      <div className="split" style={{ marginBottom: '1rem' }}>
        <div className="card">
          <div className="row" style={{ justifyContent: 'space-between', marginBottom: '0.75rem' }}>
            <h3 style={{ margin: 0, fontSize: '0.98rem' }}>Translation Engine Breakdown</h3>
            <span className="mut" style={{ fontSize: '0.78rem' }}>Live from order records</span>
          </div>
          {!engineEntries.length ? (
            <p className="mut" style={{ margin: 0 }}>No translations recorded yet.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
              {engineEntries.map(([name, info]) => (
                <div key={name} style={{ padding: '0.65rem 0.8rem', borderRadius: 8, background: 'var(--surface-muted)', border: '1px solid var(--line)' }}>
                  <div className="row" style={{ justifyContent: 'space-between', marginBottom: 4 }}>
                    <strong>{name}</strong>
                    <span className="mut num" style={{ fontSize: '0.8rem' }}>
                      {info.total} version(s) · {info.approved} approved · {info.failed} failed
                    </span>
                  </div>
                  <div className="progress-track">
                    <div className="progress-seg-ok" style={{ width: `${(info.approved / info.total) * 100}%` }} />
                    <div className="progress-seg-fail" style={{ width: `${(info.failed / info.total) * 100}%` }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="card">
          <div className="row" style={{ justifyContent: 'space-between', marginBottom: '0.75rem' }}>
            <h3 style={{ margin: 0, fontSize: '0.98rem' }}>Department Submission Breakdown</h3>
            <span className="mut num" style={{ fontSize: '0.78rem' }}>{deptEntries.length} department(s)</span>
          </div>
          {!deptEntries.length ? (
            <p className="mut" style={{ margin: 0 }}>No department submissions yet.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
              {deptEntries.map(([dept, d]) => (
                <div key={dept} className="row" style={{ justifyContent: 'space-between', padding: '0.5rem 0', borderBottom: '1px solid var(--line)' }}>
                  <span style={{ fontWeight: 600, fontSize: '0.86rem' }}>{dept}</span>
                  <div className="row" style={{ gap: '0.4rem' }}>
                    <StatusBadge status="review" label={`${d.review} review`} />
                    <StatusBadge status="published" label={`${d.published} live`} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function OrderLanguageSummary({ order }) {
  const langs = order.languages || [];
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
      <TranslationProgress translations={order.translations} languages={langs} compact />
      <div className="chips" style={{ gap: '0.25rem' }}>
        {langs.slice(0, 4).map((l) => (
          <span key={l} className={`badge ${order.translations?.[l]?.status || 'pending'}`} style={{ fontSize: '0.68rem', padding: '0.1rem 0.42rem' }}>
            {LANGS[l] || l}
          </span>
        ))}
        {langs.length > 4 && (
          <span className="mut" style={{ fontSize: '0.72rem' }}>
            +{langs.length - 4} more
          </span>
        )}
      </div>
    </div>
  );
}
