'use client';
import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { CATEGORIES, LANGS, STATES, fmt } from '@/lib/constants';
import { PERMISSIONS, ROLES, hasPermission } from '@/lib/rbac';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { CategoryBadge, StatusBadge } from '@/components/ui/Badge';
import { DataTable } from '@/components/ui/DataTable';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { KpiGridSkeleton, TableSkeleton } from '@/components/ui/Skeleton';
import { FilterIcon, FileTextIcon, PlusIcon, RefreshIcon } from '@/components/ui/Icons';
import {
  AdminRolePanel,
  OfficialRolePanel,
  OrderLanguageSummary,
  ReviewerRolePanel,
  computeOrderStats,
} from '@/components/dashboard/DashboardViews';

function DashboardInner() {
  const router = useRouter();

  const [user, setUser] = useState(null);
  const [orders, setOrders] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showFilters, setShowFilters] = useState(true);

  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [stateFilter, setStateFilter] = useState('all');
  const [langFilter, setLangFilter] = useState('all');
  const [healthFilter, setHealthFilter] = useState('all');

  const loadData = useCallback(async () => {
    try {
      setError('');
      const [authRes, ordersRes] = await Promise.all([fetch('/api/auth'), fetch('/api/orders')]);
      if (ordersRes.status === 401) {
        location.href = '/login';
        return;
      }
      if (ordersRes.status === 403) {
        const j = await ordersRes.json();
        setError(j.error || 'Access denied.');
        setLoading(false);
        return;
      }
      if (!ordersRes.ok) throw new Error('Unable to fetch government orders registry.');
      const authData = await authRes.json();
      const ordersData = await ordersRes.json();
      setUser(authData.user);
      setOrders(Array.isArray(ordersData) ? ordersData : []);
    } catch (e) {
      setError(e.message || 'Failed to load dashboard.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const stats = useMemo(() => computeOrderStats(orders || []), [orders]);

  const filtered = useMemo(() => {
    const query = q.trim().toLowerCase();
    return (orders || []).filter((o) => {
      if (statusFilter !== 'all' && o.status !== statusFilter) return false;
      if (categoryFilter !== 'all' && o.category !== categoryFilter) return false;
      if (stateFilter !== 'all' && !(o.states || []).includes(stateFilter)) return false;
      if (langFilter !== 'all' && !(o.languages || []).includes(langFilter)) return false;

      if (healthFilter !== 'all') {
        const vals = Object.values(o.translations || {});
        const hasFailed = vals.some((t) => t.status === 'failed' || t.status === 'rejected');
        const allApproved = vals.length > 0 && vals.every((t) => t.status === 'approved');
        if (healthFilter === 'failed' && !hasFailed) return false;
        if (healthFilter === 'ready' && !(o.status === 'review' && allApproved)) return false;
        if (healthFilter === 'pending' && !(o.status === 'review' && !allApproved)) return false;
      }

      if (!query) return true;
      return (
        o.title.toLowerCase().includes(query) ||
        o.number.toLowerCase().includes(query) ||
        o.department.toLowerCase().includes(query) ||
        (o.createdBy || '').toLowerCase().includes(query)
      );
    });
  }, [orders, q, statusFilter, categoryFilter, stateFilter, langFilter, healthFilter]);

  const resetFilters = () => {
    setQ('');
    setStatusFilter('all');
    setCategoryFilter('all');
    setStateFilter('all');
    setLangFilter('all');
    setHealthFilter('all');
  };

  const hasActiveFilters =
    q || statusFilter !== 'all' || categoryFilter !== 'all' || stateFilter !== 'all' || langFilter !== 'all' || healthFilter !== 'all';

  const columns = useMemo(
    () => [
      {
        key: 'title',
        header: 'Order & Document',
        sortValue: (o) => o.title,
        render: (o) => (
          <div>
            <Link href={`/dashboard/${o.id}`} style={{ fontWeight: 700, color: 'var(--navy)', display: 'block' }}>
              {o.title}
            </Link>
            <div className="mut" style={{ fontSize: '0.78rem' }}>
              <span className="num">{o.number}</span> · {o.department}
              {o.issueDate && <> · Issue: <span className="num">{o.issueDate}</span></>}
            </div>
            <div className="chips" style={{ gap: '0.3rem', marginTop: 4 }}>
              {o.file && (
                <span className="badge neutral num" style={{ fontSize: '0.68rem' }}>
                  {o.file.ext?.toUpperCase()} {o.file.isScanned ? '(OCR)' : ''}
                </span>
              )}
              {o.processingStatus === 'failed' && (
                <StatusBadge status="extraction_failed" />
              )}
              {o.publicationRequested && o.status !== 'published' && (
                <span className="badge warning" style={{ fontSize: '0.68rem' }}>
                  Publication Requested
                </span>
              )}
            </div>
          </div>
        ),
      },
      {
        key: 'category',
        header: 'Type',
        sortValue: (o) => o.category,
        render: (o) => <CategoryBadge category={o.category} />,
      },
      {
        key: 'reviewer',
        header: 'Assigned Reviewer',
        sortValue: (o) => o.assignedReviewerName || '',
        render: (o) =>
          o.assignedReviewerName ? (
            <span style={{ fontSize: '0.84rem', fontWeight: 500 }}>{o.assignedReviewerName}</span>
          ) : (
            <span className="mut" style={{ fontSize: '0.8rem' }}>Unassigned</span>
          ),
      },
      {
        key: 'progress',
        header: 'Translation Progress',
        sortValue: (o) => Object.values(o.translations || {}).filter((t) => t.status === 'approved').length,
        render: (o) => <OrderLanguageSummary order={o} />,
      },
      {
        key: 'status',
        header: 'Status',
        sortValue: (o) => o.status,
        render: (o) => <StatusBadge status={o.status} />,
      },
      {
        key: 'createdAt',
        header: 'Uploaded',
        sortValue: (o) => o.createdAt,
        render: (o) => (
          <div>
            <div className="num" style={{ fontSize: '0.82rem' }}>{fmt(o.createdAt)}</div>
            <div className="mut" style={{ fontSize: '0.74rem' }}>{o.createdBy}</div>
          </div>
        ),
      },
      {
        key: 'actions',
        header: '',
        render: (o) => (
          <div className="row" style={{ gap: '0.35rem', flexWrap: 'nowrap' }} onClick={(e) => e.stopPropagation()}>
            <Link href={`/dashboard/documents/${o.id}`} className="btn sm">
              Preview
            </Link>
            <Link href={`/dashboard/${o.id}`} className="btn pri sm">
              {o.status === 'published' ? 'Inspect' : 'Review'}
            </Link>
          </div>
        ),
      },
    ],
    []
  );

  const viewTitle =
    user?.role === ROLES.SUPER_ADMIN
      ? 'Super Admin Governance'
      : user?.role === ROLES.TRANSLATION_REVIEWER
      ? 'Translation Review Queue'
      : 'Government Official Workspace';

  const canCreate = hasPermission(user, PERMISSIONS.ORDERS_CREATE);

  return (
    <DashboardShell
      user={user}
      title={viewTitle}
      subtitle="Role-scoped multilingual order publishing"
      orders={orders || []}
      searchQuery={q}
      onSearchChange={setQ}
      onLivePublish={loadData}
    >
      {loading ? (
        <>
          <KpiGridSkeleton count={4} />
          <TableSkeleton rows={5} />
        </>
      ) : error ? (
        <ErrorState title="Unable to load workspace" message={error} onRetry={loadData} />
      ) : (
        <>
          {user?.role === ROLES.SUPER_ADMIN ? (
            <AdminRolePanel orders={orders || []} stats={stats} />
          ) : user?.role === ROLES.TRANSLATION_REVIEWER ? (
            <ReviewerRolePanel
              orders={orders || []}
              stats={stats}
              user={user}
              onQuickFilterReady={() => {
                setStatusFilter('review');
                setHealthFilter('ready');
              }}
            />
          ) : (
            <OfficialRolePanel orders={orders || []} stats={stats} user={user} />
          )}

          <section className="card" style={{ marginBottom: '1rem' }} aria-label="Order filters">
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <div className="row" style={{ gap: '0.5rem' }}>
                <FilterIcon size={16} style={{ color: 'var(--navy)' }} />
                <strong style={{ fontSize: '0.92rem' }}>Orders Registry & Filters</strong>
                {hasActiveFilters && <span className="badge navy-solid num">{filtered.length} matching</span>}
              </div>

              <div className="row" style={{ gap: '0.5rem' }}>
                {hasActiveFilters && (
                  <button type="button" className="btn ghost sm" onClick={resetFilters}>
                    Reset filters
                  </button>
                )}
                <button type="button" className="btn sm" onClick={loadData}>
                  <RefreshIcon size={14} /> Refresh
                </button>
                <button type="button" className="btn sm" onClick={() => setShowFilters((v) => !v)}>
                  {showFilters ? 'Hide filters' : 'Show filters'}
                </button>
              </div>
            </div>

            {showFilters && (
              <div
                style={{
                  marginTop: '0.95rem',
                  paddingTop: '0.95rem',
                  borderTop: '1px solid var(--line)',
                  display: 'grid',
                  gap: '0.75rem',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
                }}
              >
                <div>
                  <label htmlFor="f-search" style={{ marginTop: 0 }}>Search</label>
                  <input
                    id="f-search"
                    type="search"
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                    placeholder="Order #, title, dept…"
                  />
                </div>
                <div>
                  <label htmlFor="f-status" style={{ marginTop: 0 }}>Lifecycle Status</label>
                  <select id="f-status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                    <option value="all">All statuses</option>
                    <option value="draft">Draft</option>
                    <option value="extracted">Extracted</option>
                    <option value="extraction_failed">Extraction Failed</option>
                    <option value="review">In Review</option>
                    <option value="published">Published</option>
                    <option value="archived">Archived</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="f-category" style={{ marginTop: 0 }}>Document Type</label>
                  <select id="f-category" value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
                    <option value="all">All types</option>
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="f-state" style={{ marginTop: 0 }}>Target State</label>
                  <select id="f-state" value={stateFilter} onChange={(e) => setStateFilter(e.target.value)}>
                    <option value="all">All states</option>
                    {STATES.map((s) => (
                      <option key={s.code} value={s.code}>{s.name} ({s.code})</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="f-lang" style={{ marginTop: 0 }}>Target Language</label>
                  <select id="f-lang" value={langFilter} onChange={(e) => setLangFilter(e.target.value)}>
                    <option value="all">All languages</option>
                    {Object.entries(LANGS)
                      .filter(([k]) => k !== 'en')
                      .map(([k, v]) => (
                        <option key={k} value={k}>{v}</option>
                      ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="f-health" style={{ marginTop: 0 }}>Translation Readiness</label>
                  <select id="f-health" value={healthFilter} onChange={(e) => setHealthFilter(e.target.value)}>
                    <option value="all">All states</option>
                    <option value="ready">Fully Approved</option>
                    <option value="pending">Needs Language Review</option>
                    <option value="failed">Failed / Rejected</option>
                  </select>
                </div>
              </div>
            )}
          </section>

          <DataTable
            columns={columns}
            data={filtered}
            onRowClick={(row) => router.push(`/dashboard/${row.id}`)}
            emptyState={
              <EmptyState
                icon={<FileTextIcon size={22} />}
                title={orders?.length ? 'No orders match current filters' : 'No assigned or department orders yet'}
                description={
                  orders?.length
                    ? 'Adjust or reset your filters to see matching orders.'
                    : user?.role === ROLES.TRANSLATION_REVIEWER
                    ? 'A Super Administrator must assign an order to you before it appears in your review queue.'
                    : 'Upload an English circular to initiate multilingual translation.'
                }
                action={
                  orders?.length ? (
                    <button type="button" className="btn" onClick={resetFilters}>
                      Reset all filters
                    </button>
                  ) : canCreate ? (
                    <Link href="/dashboard/new" className="btn pri">
                      <PlusIcon size={15} /> Upload first order
                    </Link>
                  ) : null
                }
              />
            }
          />
        </>
      )}
    </DashboardShell>
  );
}

export default function Dash() {
  return (
    <Suspense fallback={<div style={{ padding: '2rem' }}><KpiGridSkeleton count={4} /><TableSkeleton rows={5} /></div>}>
      <DashboardInner />
    </Suspense>
  );
}
