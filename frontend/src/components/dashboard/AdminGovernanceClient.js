'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { LANGS, LANG_NAMES, STATES, fmt } from '@/lib/constants';
import { PERMISSIONS, ROLES, VALID_ROLES } from '@/lib/rbac';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { RoleBadge, StatusBadge } from '@/components/ui/Badge';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { DataTable } from '@/components/ui/DataTable';
import { ErrorState } from '@/components/ui/ErrorState';
import { KpiGridSkeleton, TableSkeleton } from '@/components/ui/Skeleton';
import { useToast } from '@/components/ui/ToastProvider';
import { AdminRolePanel, OrderLanguageSummary, computeOrderStats } from './DashboardViews';
import { BarChartIcon, CheckIcon, DownloadIcon, PlusIcon, RefreshIcon } from '@/components/ui/Icons';

export function AdminGovernanceClient({ initialUser }) {
  const [tab, setTab] = useState('analytics');
  const [users, setUsers] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);
  const [orders, setOrders] = useState([]);
  const [config, setConfig] = useState(null);
  const [glossary, setGlossary] = useState([]);
  const [tmEntries, setTmEntries] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [feedbackList, setFeedbackList] = useState([]);
  const [enquiriesList, setEnquiriesList] = useState([]);
  const [announcementsList, setAnnouncementsList] = useState([]);
  const [ragDiagnostics, setRagDiagnostics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);

  const [newUser, setNewUser] = useState({
    name: '',
    email: '',
    password: '',
    role: ROLES.GOVERNMENT_OFFICIAL,
    dept: 'Dept. of Health & Family Welfare',
  });
  const [newTerm, setNewTerm] = useState({
    sourceTerm: '',
    sourceLanguage: 'en',
    category: 'Legal',
    hi: '',
    mr: '',
    ta: '',
    bn: '',
    or: '',
    ur: '',
  });
  const [newDept, setNewDept] = useState('');
  const [newCategory, setNewCategory] = useState('');
  const [newNotice, setNewNotice] = useState({ title: '', body: '', level: 'info', pinned: false, linkUrl: '' });
  const [auditFilter, setAuditFilter] = useState({ action: '', actor: '', from: '', to: '' });
  const [confirmToggle, setConfirmToggle] = useState(null);
  const { toast } = useToast();

  const loadAll = useCallback(async () => {
    try {
      setError('');
      const [uRes, oRes, sRes, gRes, tmRes, anRes, fbRes, enqRes, annRes, ragRes] = await Promise.all([
        fetch('/api/admin/users'),
        fetch('/api/orders'),
        fetch('/api/admin/settings'),
        fetch('/api/admin/glossary'),
        fetch('/api/translation-memory'),
        fetch('/api/admin/analytics'),
        fetch('/api/admin/feedback'),
        fetch('/api/admin/enquiries'),
        fetch('/api/admin/announcements'),
        fetch('/api/v1/ai/diagnostics'),
      ]);
      if (uRes.status === 401 || oRes.status === 401) {
        location.href = '/login';
        return;
      }
      if (!uRes.ok) {
        const j = await uRes.json();
        throw new Error(j.error || 'Forbidden: Super Admin access required.');
      }
      const uData = await uRes.json();
      const oData = await oRes.json();
      const sData = await sRes.json();
      const gData = gRes.ok ? await gRes.json() : { glossary: [] };
      const tmData = tmRes.ok ? await tmRes.json() : { entries: [] };
      const anData = anRes.ok ? await anRes.json() : null;
      const fbData = fbRes.ok ? await fbRes.json() : { items: [] };
      const enqData = enqRes.ok ? await enqRes.json() : { items: [] };
      const annData = annRes.ok ? await annRes.json() : { items: [] };
      const ragData = ragRes.ok ? await ragRes.json() : null;

      setUsers(uData.users || []);
      setAuditLogs(uData.auditLogs || []);
      setOrders(Array.isArray(oData) ? oData : []);
      setConfig(sData.config || null);
      setGlossary(gData.glossary || []);
      setTmEntries(tmData.entries || []);
      setAnalytics(anData);
      setFeedbackList(fbData.items || []);
      setEnquiriesList(enqData.items || []);
      setAnnouncementsList(annData.items || []);
      setRagDiagnostics(ragData?.data || ragData);
    } catch (e) {
      setError(e.message || 'Unable to load governance console.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const stats = useMemo(() => computeOrderStats(orders), [orders]);
  const activeReviewers = useMemo(
    () => users.filter((u) => u.role === ROLES.TRANSLATION_REVIEWER && u.active !== false),
    [users]
  );

  const createUser = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await fetch('/api/admin/users', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(newUser),
      });
      const j = await r.json();
      if (!r.ok) {
        toast({ type: 'error', title: 'Could not create user', message: j.error });
      } else {
        toast({ type: 'success', title: 'User created', message: `${j.user.email} (${j.user.role})` });
        setNewUser({
          name: '',
          email: '',
          password: '',
          role: ROLES.GOVERNMENT_OFFICIAL,
          dept: config?.departments?.[0] || 'General Administration',
        });
        loadAll();
      }
    } finally {
      setBusy(false);
    }
  };

  const patchUser = async (payload, successMsg) => {
    setBusy(true);
    try {
      const r = await fetch('/api/admin/users', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const j = await r.json();
      if (!r.ok) {
        toast({ type: 'error', title: 'Update failed', message: j.error });
      } else {
        toast({ type: 'success', title: successMsg });
        loadAll();
      }
    } finally {
      setBusy(false);
      setConfirmToggle(null);
    }
  };

  const addGlossaryTerm = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const translations = {};
      for (const k of ['hi', 'mr', 'ta', 'bn', 'or', 'ur']) {
        if (newTerm[k]?.trim()) translations[k] = newTerm[k].trim();
      }
      const r = await fetch('/api/admin/glossary', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          sourceTerm: newTerm.sourceTerm,
          sourceLanguage: newTerm.sourceLanguage,
          category: newTerm.category,
          translations,
        }),
      });
      const j = await r.json();
      if (!r.ok) {
        toast({ type: 'error', title: 'Glossary error', message: j.error });
      } else {
        toast({ type: 'success', title: 'Glossary term added', message: j.term.sourceTerm });
        setNewTerm({ sourceTerm: '', sourceLanguage: 'en', category: 'Legal', hi: '', mr: '', ta: '', bn: '', or: '', ur: '' });
        loadAll();
      }
    } finally {
      setBusy(false);
    }
  };

  const deleteGlossaryTerm = async (id) => {
    setBusy(true);
    try {
      const r = await fetch(`/api/admin/glossary?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (r.ok) {
        toast({ type: 'info', title: 'Glossary term removed' });
        loadAll();
      } else {
        const j = await r.json().catch(() => ({}));
        toast({ type: 'error', title: 'Delete failed', message: j.error || 'Could not remove term.' });
      }
    } finally {
      setBusy(false);
    }
  };

  const assignReviewer = async (orderId, reviewerId) => {
    setBusy(true);
    try {
      const r = await fetch(`/api/orders/${orderId}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'assign_reviewer', reviewerId }),
      });
      const j = await r.json();
      if (!r.ok) toast({ type: 'error', title: 'Assignment failed', message: j.error });
      else {
        toast({ type: 'success', title: 'Reviewer updated', message: `${j.number} → ${j.assignedReviewerName || 'Unassigned'}` });
        loadAll();
      }
    } finally {
      setBusy(false);
    }
  };

  const saveConfig = async (nextCfg) => {
    setBusy(true);
    try {
      const r = await fetch('/api/admin/settings', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(nextCfg),
      });
      const j = await r.json();
      if (!r.ok) toast({ type: 'error', title: 'Failed to save settings', message: j.error });
      else {
        setConfig(j.config);
        toast({ type: 'success', title: 'System settings saved' });
      }
    } finally {
      setBusy(false);
    }
  };

  const updateFeedbackStatus = async (id, status, adminNotes) => {
    setBusy(true);
    try {
      const r = await fetch(`/api/admin/feedback/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ status, adminNotes }),
      });
      if (r.ok) {
        toast({ type: 'success', title: 'Feedback updated' });
        loadAll();
      } else {
        const j = await r.json().catch(() => ({}));
        toast({ type: 'error', title: 'Update failed', message: j.error });
      }
    } finally {
      setBusy(false);
    }
  };

  const updateEnquiryStatus = async (id, status, resolutionNote) => {
    setBusy(true);
    try {
      const r = await fetch(`/api/admin/enquiries/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ status, resolutionNote }),
      });
      if (r.ok) {
        toast({ type: 'success', title: 'Enquiry updated' });
        loadAll();
      } else {
        const j = await r.json().catch(() => ({}));
        toast({ type: 'error', title: 'Update failed', message: j.error });
      }
    } finally {
      setBusy(false);
    }
  };

  const createPortalAnnouncement = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await fetch('/api/admin/announcements', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(newNotice),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        toast({ type: 'error', title: 'Announcement failed', message: j.error });
      } else {
        setNewNotice({ title: '', body: '', level: 'info', pinned: false, linkUrl: '' });
        toast({ type: 'success', title: 'Announcement published' });
        loadAll();
      }
    } finally {
      setBusy(false);
    }
  };

  const toggleAnnouncement = async (id, patch) => {
    setBusy(true);
    try {
      const r = await fetch(`/api/admin/announcements/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(patch),
      });
      if (r.ok) loadAll();
    } finally {
      setBusy(false);
    }
  };

  const removeAnnouncement = async (id) => {
    setBusy(true);
    try {
      const r = await fetch(`/api/admin/announcements/${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (r.ok) {
        toast({ type: 'info', title: 'Announcement deleted' });
        loadAll();
      }
    } finally {
      setBusy(false);
    }
  };

  const runFilteredAuditLogs = async (e) => {
    if (e?.preventDefault) e.preventDefault();
    const p = new URLSearchParams();
    if (auditFilter.action.trim()) p.set('action', auditFilter.action.trim());
    if (auditFilter.actor.trim()) p.set('actor', auditFilter.actor.trim());
    if (auditFilter.from) p.set('from', auditFilter.from);
    if (auditFilter.to) p.set('to', auditFilter.to);
    const r = await fetch(`/api/admin/audit-logs?${p.toString()}`);
    if (r.ok) {
      const d = await r.json();
      setAuditLogs(d.logs || []);
    }
  };

  const orderColumns = useMemo(
    () => [
      {
        key: 'number',
        header: 'Order #',
        sortValue: (o) => o.number,
        render: (o) => (
          <Link href={`/dashboard/${o.id}`} className="num" style={{ fontWeight: 700, color: 'var(--navy)' }}>
            {o.number}
          </Link>
        ),
      },
      {
        key: 'title',
        header: 'Title & Department',
        sortValue: (o) => o.title,
        render: (o) => (
          <div>
            <div style={{ fontWeight: 600 }}>{o.title}</div>
            <div className="mut" style={{ fontSize: '0.78rem' }}>{o.department}</div>
          </div>
        ),
      },
      {
        key: 'reviewer',
        header: 'Assign Reviewer',
        render: (o) => (
          <select
            aria-label={`Assign reviewer for ${o.number}`}
            value={o.assignedReviewerId || ''}
            disabled={busy}
            onChange={(e) => assignReviewer(o.id, e.target.value)}
            style={{ minWidth: 165, padding: '0.35rem 0.5rem', fontSize: '0.82rem' }}
          >
            <option value="">Unassigned</option>
            {activeReviewers.map((rev) => (
              <option key={rev.id} value={rev.id}>{rev.name}</option>
            ))}
          </select>
        ),
      },
      {
        key: 'progress',
        header: 'Progress',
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
        key: 'open',
        header: '',
        render: (o) => (
          <Link href={`/dashboard/${o.id}`} className="btn sm">Open</Link>
        ),
      },
    ],
    [activeReviewers, busy]
  );

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return orders;
    return orders.filter(
      (o) =>
        o.title.toLowerCase().includes(q) ||
        o.number.toLowerCase().includes(q) ||
        o.department.toLowerCase().includes(q)
    );
  }, [orders, search]);

  return (
    <DashboardShell
      user={initialUser}
      title="Super Admin Governance"
      subtitle="User management, RBAC permissions, government glossary, translation memory & settings"
      orders={orders}
      searchQuery={search}
      onSearchChange={setSearch}
      onLivePublish={loadAll}
    >
      {loading ? (
        <>
          <KpiGridSkeleton count={4} />
          <TableSkeleton rows={5} />
        </>
      ) : error ? (
        <ErrorState title="Access Restricted" message={error} onRetry={loadAll} />
      ) : (
        <>
          <AdminRolePanel orders={orders} stats={stats} />

          <div className="card" style={{ padding: '0.75rem 1rem', marginBottom: '1rem' }}>
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <div className="chips" role="tablist" aria-label="Governance sections">
                {[
                  { id: 'analytics', label: 'Analytics & Workload' },
                  { id: 'users', label: `Users & RBAC (${users.length})` },
                  { id: 'orders', label: `Reviewer Assignments (${orders.length})` },
                  { id: 'feedback', label: `Citizen Feedback (${feedbackList.length})` },
                  { id: 'enquiries', label: `Enquiries (${enquiriesList.length})` },
                  { id: 'notices', label: `Announcements (${announcementsList.length})` },
                  { id: 'glossary', label: `Glossary (${glossary.length})` },
                  { id: 'tm', label: `Translation Memory (${tmEntries.length})` },
                  { id: 'rag', label: 'AI & RAG Diagnostics' },
                  { id: 'settings', label: 'Departments, Categories & Settings' },
                  { id: 'audit', label: `Audit Log (${auditLogs.length})` },
                ].map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    aria-selected={tab === t.id}
                    className={`chip ${tab === t.id ? 'on' : ''}`}
                    onClick={() => setTab(t.id)}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              <button type="button" className="btn sm" onClick={loadAll}>
                <RefreshIcon size={14} /> Refresh
              </button>
            </div>
          </div>

          {tab === 'analytics' && analytics && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div className="kpi-grid">
                <div className="kpi-card">
                  <div className="mut" style={{ fontSize: '0.78rem' }}>Translation Completion</div>
                  <div className="kpi-value">{analytics.translationStats?.completionPercent ?? 0}%</div>
                  <div className="mut" style={{ fontSize: '0.76rem' }}>
                    {analytics.translationStats?.approved || 0} / {analytics.translationStats?.total || 0} approved
                  </div>
                </div>
                <div className="kpi-card">
                  <div className="mut" style={{ fontSize: '0.78rem' }}>Pending Publication Requests</div>
                  <div className="kpi-value">{analytics.pendingPublicationRequests || 0}</div>
                  <div className="mut" style={{ fontSize: '0.76rem' }}>Awaiting Super Admin release</div>
                </div>
                <div className="kpi-card">
                  <div className="mut" style={{ fontSize: '0.78rem' }}>Failed Processing / Jobs</div>
                  <div className="kpi-value" style={{ color: analytics.failedJobsCount ? 'var(--red)' : 'var(--grn)' }}>
                    {analytics.failedJobsCount || 0}
                  </div>
                  <div className="mut" style={{ fontSize: '0.76rem' }}>OCR or background translation failures</div>
                </div>
                <div className="kpi-card">
                  <div className="mut" style={{ fontSize: '0.78rem' }}>Open Citizen Feedback &amp; Enquiries</div>
                  <div className="kpi-value">{(analytics.openFeedbackCount || 0) + (analytics.openEnquiriesCount || 0)}</div>
                  <div className="mut" style={{ fontSize: '0.76rem' }}>
                    {analytics.openFeedbackCount || 0} feedback · {analytics.openEnquiriesCount || 0} enquiries
                  </div>
                </div>
              </div>

              <div className="split">
                <div className="card">
                  <h3 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <BarChartIcon size={16} /> Orders by Department
                  </h3>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                    {Object.entries(analytics.byDepartment || {}).map(([dept, d]) => {
                      const pct = analytics.totalOrders ? Math.round((d.total / analytics.totalOrders) * 100) : 0;
                      return (
                        <div key={dept} className="stat-bar-row">
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={dept}>{dept}</span>
                          <div className="stat-bar-track">
                            <div className="stat-bar-fill" style={{ width: `${pct}%` }} />
                          </div>
                          <span className="num mut">{d.total} ({d.published} live)</span>
                        </div>
                      );
                    })}
                    {!Object.keys(analytics.byDepartment || {}).length && <p className="mut">No departmental orders yet.</p>}
                  </div>
                </div>

                <div className="card">
                  <h3 style={{ marginTop: 0 }}>Orders by State &amp; Lifecycle</h3>
                  <div className="chips" style={{ marginBottom: '1rem' }}>
                    {Object.entries(analytics.byStatus || {}).map(([st, cnt]) => (
                      <span key={st} className="badge neutral num">
                        {st.replace('_', ' ')}: {cnt}
                      </span>
                    ))}
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
                    {Object.entries(analytics.byState || {}).slice(0, 8).map(([st, d]) => {
                      const pct = analytics.totalOrders ? Math.round((d.total / analytics.totalOrders) * 100) : 0;
                      return (
                        <div key={st} className="stat-bar-row">
                          <strong>{st}</strong>
                          <div className="stat-bar-track">
                            <div className="stat-bar-fill" style={{ width: `${pct}%`, background: 'var(--grn)' }} />
                          </div>
                          <span className="num mut">{d.total} ({d.published} live)</span>
                        </div>
                      );
                    })}
                    {!Object.keys(analytics.byState || {}).length && <p className="mut">No state order mappings yet.</p>}
                  </div>
                </div>
              </div>

              <div className="card">
                <h3 style={{ marginTop: 0 }}>Reviewer Workload</h3>
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Reviewer</th>
                        <th>Email</th>
                        <th>Total Assigned</th>
                        <th>Pending Active</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(analytics.reviewerWorkload || []).map((r) => (
                        <tr key={r.id}>
                          <td style={{ fontWeight: 600 }}>{r.name}</td>
                          <td className="mut">{r.email}</td>
                          <td className="num">{r.assignedTotal}</td>
                          <td className="num">{r.pendingOrders}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {tab === 'feedback' && (
            <div className="card">
              <h3 style={{ marginTop: 0 }}>Citizen Document Feedback Queue ({feedbackList.length})</h3>
              {!feedbackList.length ? (
                <p className="mut">No citizen feedback reports submitted yet.</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
                  {feedbackList.map((fb) => (
                    <div key={fb.id} className="card" style={{ background: 'var(--surface-muted)' }}>
                      <div className="row" style={{ justifyContent: 'space-between', marginBottom: 4 }}>
                        <div className="row" style={{ gap: 6 }}>
                          <Link href={`/dashboard/${fb.orderId}`} className="num" style={{ fontWeight: 700, color: 'var(--navy)' }}>
                            {fb.orderNumber}
                          </Link>
                          <span className="badge neutral">{fb.issueType.replace(/_/g, ' ')}</span>
                          {fb.lang && <span className="badge">{LANGS[fb.lang] || fb.lang}</span>}
                        </div>
                        <StatusBadge status={fb.status} />
                      </div>
                      <p style={{ margin: '0.3rem 0' }}>{fb.details}</p>
                      <div className="mut" style={{ fontSize: '0.78rem', marginBottom: '0.6rem' }}>
                        Submitted by {fb.submittedByEmail} · {fmt(fb.createdAt)}
                      </div>
                      <div className="row" style={{ gap: '0.5rem' }}>
                        <select
                          aria-label={`Update feedback ${fb.id} status`}
                          value={fb.status}
                          disabled={busy}
                          onChange={(e) => updateFeedbackStatus(fb.id, e.target.value, fb.adminNotes || '')}
                          style={{ width: 'auto', padding: '0.3rem 0.55rem', fontSize: '0.82rem' }}
                        >
                          <option value="open">Open</option>
                          <option value="in_review">In Review</option>
                          <option value="resolved">Resolved</option>
                          <option value="dismissed">Dismissed</option>
                        </select>
                        <button
                          type="button"
                          className="btn sm"
                          disabled={busy}
                          onClick={() => {
                            const note = window.prompt('Admin review note for citizen:', fb.adminNotes || '');
                            if (note !== null) updateFeedbackStatus(fb.id, fb.status, note);
                          }}
                        >
                          Edit Review Note
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'enquiries' && (
            <div className="card">
              <h3 style={{ marginTop: 0 }}>Public Contact Enquiries ({enquiriesList.length})</h3>
              {!enquiriesList.length ? (
                <p className="mut">No public enquiries submitted yet.</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
                  {enquiriesList.map((enq) => (
                    <div key={enq.id} className="card" style={{ background: 'var(--surface-muted)' }}>
                      <div className="row" style={{ justifyContent: 'space-between', marginBottom: 4 }}>
                        <div className="row" style={{ gap: 6 }}>
                          <strong className="num">{enq.refCode}</strong>
                          <span className="badge neutral">{enq.category}</span>
                        </div>
                        <StatusBadge status={enq.status} />
                      </div>
                      <div style={{ fontWeight: 700, color: 'var(--navy)' }}>{enq.subject}</div>
                      <p style={{ margin: '0.25rem 0' }}>{enq.message}</p>
                      <div className="mut" style={{ fontSize: '0.78rem', marginBottom: '0.6rem' }}>
                        From {enq.name} ({enq.email}) · {fmt(enq.createdAt)}
                      </div>
                      <div className="row" style={{ gap: '0.5rem' }}>
                        <select
                          aria-label={`Update enquiry ${enq.refCode} status`}
                          value={enq.status}
                          disabled={busy}
                          onChange={(e) => updateEnquiryStatus(enq.id, e.target.value, enq.resolutionNote || '')}
                          style={{ width: 'auto', padding: '0.3rem 0.55rem', fontSize: '0.82rem' }}
                        >
                          <option value="received">Received</option>
                          <option value="in_progress">In Progress</option>
                          <option value="resolved">Resolved</option>
                          <option value="closed">Closed</option>
                        </select>
                        <button
                          type="button"
                          className="btn sm"
                          disabled={busy}
                          onClick={() => {
                            const note = window.prompt('Resolution note shown when user tracks ref code:', enq.resolutionNote || '');
                            if (note !== null) updateEnquiryStatus(enq.id, enq.status, note);
                          }}
                        >
                          Edit Resolution Note
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'notices' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <form onSubmit={createPortalAnnouncement} className="card">
                <h3 style={{ marginTop: 0 }}>Publish Public Portal Announcement</h3>
                <div className="split">
                  <div>
                    <label htmlFor="ann-title" style={{ marginTop: 0 }}>Announcement Title</label>
                    <input
                      id="ann-title"
                      required
                      value={newNotice.title}
                      onChange={(e) => setNewNotice({ ...newNotice, title: e.target.value })}
                      placeholder="e.g. Scheduled Maintenance or State Portal Notice"
                    />
                  </div>
                  <div className="split">
                    <div>
                      <label htmlFor="ann-level" style={{ marginTop: 0 }}>Priority Level</label>
                      <select
                        id="ann-level"
                        value={newNotice.level}
                        onChange={(e) => setNewNotice({ ...newNotice, level: e.target.value })}
                      >
                        <option value="info">Info Notice</option>
                        <option value="warning">Advisory / Warning</option>
                        <option value="urgent">Urgent Alert</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="ann-link" style={{ marginTop: 0 }}>Optional Link URL</label>
                      <input
                        id="ann-link"
                        value={newNotice.linkUrl}
                        onChange={(e) => setNewNotice({ ...newNotice, linkUrl: e.target.value })}
                        placeholder="/orders or /state/DL"
                      />
                    </div>
                  </div>
                </div>
                <label htmlFor="ann-body">Message</label>
                <textarea
                  id="ann-body"
                  required
                  style={{ minHeight: 90 }}
                  value={newNotice.body}
                  onChange={(e) => setNewNotice({ ...newNotice, body: e.target.value })}
                />
                <div className="row" style={{ justifyContent: 'space-between', marginTop: '0.85rem' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, margin: 0 }}>
                    <input
                      type="checkbox"
                      checked={newNotice.pinned}
                      onChange={(e) => setNewNotice({ ...newNotice, pinned: e.target.checked })}
                    />
                    Pin to top of Notifications
                  </label>
                  <button type="submit" className="btn pri" disabled={busy}>
                    <PlusIcon size={15} /> Publish Announcement
                  </button>
                </div>
              </form>

              <div className="card">
                <h3 style={{ marginTop: 0 }}>Published Announcements ({announcementsList.length})</h3>
                {!announcementsList.length ? (
                  <p className="mut">No announcements created yet.</p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
                    {announcementsList.map((a) => (
                      <div key={a.id} className="card" style={{ background: 'var(--surface-muted)' }}>
                        <div className="row" style={{ justifyContent: 'space-between', marginBottom: 4 }}>
                          <div className="row" style={{ gap: 6 }}>
                            <strong>{a.title}</strong>
                            <span className={`badge ${a.level === 'urgent' ? 'danger' : 'info'}`}>{a.level}</span>
                            {!a.active && <span className="badge neutral">Hidden</span>}
                          </div>
                          <div className="row" style={{ gap: 6 }}>
                            <button type="button" className="btn sm" onClick={() => toggleAnnouncement(a.id, { active: !a.active })}>
                              {a.active ? 'Hide' : 'Show'}
                            </button>
                            <button type="button" className="btn danger sm" onClick={() => removeAnnouncement(a.id)}>
                              Delete
                            </button>
                          </div>
                        </div>
                        <p className="mut" style={{ margin: 0 }}>{a.body}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'users' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <form onSubmit={createUser} className="card">
                <div className="row" style={{ justifyContent: 'space-between', marginBottom: '0.5rem' }}>
                  <h3 style={{ margin: 0 }}>Create Platform User</h3>
                  <span className="badge neutral">scrypt Password Hashing</span>
                </div>
                <div
                  style={{
                    display: 'grid',
                    gap: '0.75rem',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))',
                    alignItems: 'end',
                  }}
                >
                  <div>
                    <label htmlFor="nu-name" style={{ marginTop: 0 }}>Full name</label>
                    <input id="nu-name" required value={newUser.name} onChange={(e) => setNewUser({ ...newUser, name: e.target.value })} placeholder="e.g. Priya Deshmukh" />
                  </div>
                  <div>
                    <label htmlFor="nu-email" style={{ marginTop: 0 }}>Email</label>
                    <input id="nu-email" type="email" required value={newUser.email} onChange={(e) => setNewUser({ ...newUser, email: e.target.value })} placeholder="name@gov.in" />
                  </div>
                  <div>
                    <label htmlFor="nu-pw" style={{ marginTop: 0 }}>Password (min 6)</label>
                    <input id="nu-pw" type="password" required minLength={6} value={newUser.password} onChange={(e) => setNewUser({ ...newUser, password: e.target.value })} />
                  </div>
                  <div>
                    <label htmlFor="nu-role" style={{ marginTop: 0 }}>Role</label>
                    <select id="nu-role" value={newUser.role} onChange={(e) => setNewUser({ ...newUser, role: e.target.value })}>
                      {VALID_ROLES.map((r) => (
                        <option key={r} value={r}>{r}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="nu-dept" style={{ marginTop: 0 }}>Department</label>
                    <input id="nu-dept" value={newUser.dept} onChange={(e) => setNewUser({ ...newUser, dept: e.target.value })} />
                  </div>
                  <button type="submit" className="btn pri" disabled={busy}>
                    <PlusIcon size={15} /> Create User
                  </button>
                </div>
              </form>

              <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>User</th>
                        <th>Role</th>
                        <th>Department</th>
                        <th>Status</th>
                        <th>Explicit Publish Grant</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {users.map((u) => {
                        const isSelf = u.id === initialUser?.id;
                        const hasExplicitPub = (u.extraPermissions || []).includes(PERMISSIONS.ORDERS_PUBLISH);
                        return (
                          <tr key={u.id}>
                            <td>
                              <div style={{ fontWeight: 700 }}>{u.name} {isSelf && <span className="mut">(You)</span>}</div>
                              <div className="mut" style={{ fontSize: '0.78rem' }}>{u.email}</div>
                            </td>
                            <td>
                              <select
                                aria-label={`Role for ${u.email}`}
                                value={u.role}
                                disabled={busy || isSelf}
                                onChange={(e) => patchUser({ userId: u.id, role: e.target.value }, `Updated role for ${u.name}`)}
                                style={{ width: 'auto', padding: '0.32rem 0.5rem', fontSize: '0.8rem' }}
                              >
                                {VALID_ROLES.map((r) => (
                                  <option key={r} value={r}>{r}</option>
                                ))}
                              </select>
                            </td>
                            <td className="mut">{u.dept}</td>
                            <td><StatusBadge status={u.active ? 'active' : 'inactive'} /></td>
                            <td>
                              {u.role === ROLES.TRANSLATION_REVIEWER ? (
                                <button
                                  type="button"
                                  className={`chip ${hasExplicitPub ? 'on' : ''}`}
                                  disabled={busy}
                                  onClick={() =>
                                    patchUser(
                                      { userId: u.id, extraPermissions: hasExplicitPub ? [] : [PERMISSIONS.ORDERS_PUBLISH] },
                                      hasExplicitPub ? `Revoked explicit publish from ${u.name}` : `Granted explicit publish to ${u.name}`
                                    )
                                  }
                                >
                                  {hasExplicitPub && <CheckIcon size={12} />}
                                  {hasExplicitPub ? 'orders:publish Granted' : 'Grant orders:publish'}
                                </button>
                              ) : (
                                <span className="mut" style={{ fontSize: '0.78rem' }}>{u.role === ROLES.SUPER_ADMIN ? 'Role default' : 'N/A'}</span>
                              )}
                            </td>
                            <td>
                              <button
                                type="button"
                                className={`btn sm ${u.active ? 'danger' : 'ok'}`}
                                disabled={busy || isSelf}
                                onClick={() => setConfirmToggle({ user: u, nextActive: !u.active })}
                              >
                                {u.active ? 'Deactivate' : 'Activate'}
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {tab === 'orders' && <DataTable columns={orderColumns} data={filteredOrders} />}

          {tab === 'glossary' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <form onSubmit={addGlossaryTerm} className="card">
                <h3 style={{ marginTop: 0 }}>Add Official Government Terminology</h3>
                <div style={{ display: 'grid', gap: '0.7rem', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))' }}>
                  <div>
                    <label htmlFor="gt-src" style={{ marginTop: 0 }}>Source Term *</label>
                    <input id="gt-src" required value={newTerm.sourceTerm} onChange={(e) => setNewTerm({ ...newTerm, sourceTerm: e.target.value })} placeholder="e.g. District Magistrate" />
                  </div>
                  <div>
                    <label htmlFor="gt-cat" style={{ marginTop: 0 }}>Category</label>
                    <input id="gt-cat" value={newTerm.category} onChange={(e) => setNewTerm({ ...newTerm, category: e.target.value })} />
                  </div>
                  {['hi', 'mr', 'ta', 'bn', 'or', 'ur'].map((code) => (
                    <div key={code}>
                      <label htmlFor={`gt-${code}`} style={{ marginTop: 0 }}>{LANG_NAMES[code]} ({LANGS[code]})</label>
                      <input id={`gt-${code}`} value={newTerm[code]} onChange={(e) => setNewTerm({ ...newTerm, [code]: e.target.value })} />
                    </div>
                  ))}
                </div>
                <button type="submit" className="btn pri" disabled={busy} style={{ marginTop: '0.9rem' }}>
                  <PlusIcon size={15} /> Save Approved Term
                </button>
              </form>

              <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Source Term</th>
                        <th>Category</th>
                        <th>Approved Regional Translations</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {glossary.map((g) => (
                        <tr key={g.id}>
                          <td><strong>{g.sourceTerm}</strong></td>
                          <td><span className="badge neutral">{g.category}</span></td>
                          <td>
                            <div className="chips" style={{ gap: '0.35rem' }}>
                              {Object.entries(g.translations || {}).map(([lang, val]) => (
                                <span key={lang} className="badge" style={{ fontSize: '0.72rem' }}>
                                  {lang.toUpperCase()}: {val}
                                </span>
                              ))}
                            </div>
                          </td>
                          <td>
                            <button type="button" className="btn danger sm" disabled={busy} onClick={() => deleteGlossaryTerm(g.id)}>
                              Delete
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {tab === 'tm' && (
            <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
              <div style={{ padding: '1rem 1.15rem', borderBottom: '1px solid var(--line)' }}>
                <h3 style={{ margin: 0 }}>Approved Translation Memory ({tmEntries.length} segments)</h3>
                <div className="mut" style={{ fontSize: '0.8rem' }}>
                  Populated automatically only when human reviewers approve translations. Exact matches are reused as drafts.
                </div>
              </div>
              {!tmEntries.length ? (
                <div style={{ padding: '2rem', textAlign: 'center' }} className="mut">
                  No approved Translation Memory entries yet. Approve a translated order to populate TM.
                </div>
              ) : (
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Pair</th>
                        <th>Source Segment</th>
                        <th>Approved Translation</th>
                        <th>Provenance</th>
                      </tr>
                    </thead>
                    <tbody>
                      {tmEntries.map((m) => (
                        <tr key={m.id}>
                          <td className="num"><strong>{m.sourceLanguage} → {m.targetLanguage}</strong></td>
                          <td style={{ maxWidth: 320 }}>{m.sourceText}</td>
                          <td style={{ maxWidth: 320 }}>{m.translatedText}</td>
                          <td className="mut" style={{ fontSize: '0.78rem' }}>
                            v{m.version} · {m.orderNumber} · {m.approvedBy}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {tab === 'settings' && config && (
            <div className="split" style={{ alignItems: 'start' }}>
              <div className="card">
                <h3 style={{ marginTop: 0 }}>Managed Departments</h3>
                <div className="chips" style={{ marginBottom: '0.9rem' }}>
                  {(config.departments || []).map((dept) => (
                    <span key={dept} className="badge neutral" style={{ gap: '0.45rem' }}>
                      {dept}
                      <button
                        type="button"
                        aria-label={`Remove ${dept}`}
                        onClick={() => saveConfig({ departments: config.departments.filter((d) => d !== dept) })}
                        style={{ border: 'none', background: 'none', cursor: 'pointer', padding: 0, color: 'var(--red)', fontWeight: 700 }}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
                <div className="row">
                  <input value={newDept} onChange={(e) => setNewDept(e.target.value)} placeholder="Add new department…" style={{ flex: 1 }} />
                  <button
                    type="button"
                    className="btn pri"
                    disabled={busy || !newDept.trim()}
                    onClick={() => {
                      const d = newDept.trim();
                      if (!config.departments.includes(d)) saveConfig({ departments: [...config.departments, d] });
                      setNewDept('');
                    }}
                  >
                    Add
                  </button>
                </div>

                <h3 style={{ marginTop: '1.35rem' }}>Document Categories</h3>
                <div className="chips" style={{ marginBottom: '0.85rem' }}>
                  {(config.categories || []).map((cat) => (
                    <span key={cat} className="badge neutral" style={{ gap: '0.45rem' }}>
                      {cat}
                      <button
                        type="button"
                        aria-label={`Remove ${cat}`}
                        onClick={() => saveConfig({ categories: (config.categories || []).filter((c) => c !== cat) })}
                        style={{ border: 'none', background: 'none', cursor: 'pointer', padding: 0, color: 'var(--red)', fontWeight: 700 }}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
                <div className="row">
                  <input value={newCategory} onChange={(e) => setNewCategory(e.target.value)} placeholder="Add document category…" style={{ flex: 1 }} />
                  <button
                    type="button"
                    className="btn pri"
                    disabled={busy || !newCategory.trim()}
                    onClick={() => {
                      const c = newCategory.trim();
                      if (!(config.categories || []).includes(c)) saveConfig({ categories: [...(config.categories || []), c] });
                      setNewCategory('');
                    }}
                  >
                    Add
                  </button>
                </div>

                <h3 style={{ marginTop: '1.35rem' }}>Security &amp; Session Policy</h3>
                <div className="row" style={{ justifyContent: 'space-between', marginBottom: '0.6rem' }}>
                  <label htmlFor="cfg-ttl" style={{ margin: 0 }}>Session expiration (hours)</label>
                  <input
                    id="cfg-ttl"
                    type="number"
                    min={1}
                    max={72}
                    value={config.sessionTimeoutHours || 8}
                    onChange={(e) => setConfig({ ...config, sessionTimeoutHours: Number(e.target.value) || 8 })}
                    style={{ width: 90 }}
                  />
                </div>
                <button type="button" className="btn pri sm" disabled={busy} onClick={() => saveConfig({ sessionTimeoutHours: config.sessionTimeoutHours })}>
                  Save Session Policy
                </button>
              </div>

              <div className="card">
                <h3 style={{ marginTop: 0 }}>Enabled States ({config.enabledStates?.length || 0})</h3>
                <div className="chips" style={{ marginBottom: '1.2rem' }}>
                  {STATES.map((s) => {
                    const on = (config.enabledStates || []).includes(s.code);
                    return (
                      <button
                        key={s.code}
                        type="button"
                        className={`chip ${on ? 'on' : ''}`}
                        disabled={busy}
                        onClick={() =>
                          saveConfig({
                            enabledStates: on ? config.enabledStates.filter((x) => x !== s.code) : [...(config.enabledStates || []), s.code],
                          })
                        }
                      >
                        {s.name} ({s.code})
                      </button>
                    );
                  })}
                </div>

                <h3>Enabled Languages ({config.enabledLanguages?.length || 0})</h3>
                <div className="chips">
                  {Object.entries(LANGS)
                    .filter(([k]) => k !== 'en')
                    .map(([k, label]) => {
                      const on = (config.enabledLanguages || []).includes(k);
                      return (
                        <button
                          key={k}
                          type="button"
                          className={`chip ${on ? 'on' : ''}`}
                          disabled={busy}
                          onClick={() =>
                            saveConfig({
                              enabledLanguages: on ? config.enabledLanguages.filter((x) => x !== k) : [...(config.enabledLanguages || []), k],
                            })
                          }
                        >
                          {label}
                        </button>
                      );
                    })}
                </div>
              </div>
            </div>
          )}

          {tab === 'audit' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
              <form onSubmit={runFilteredAuditLogs} className="card">
                <div style={{ display: 'grid', gap: '0.65rem', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', alignItems: 'end' }}>
                  <div>
                    <label htmlFor="aud-act" style={{ marginTop: 0 }}>Action contains</label>
                    <input
                      id="aud-act"
                      value={auditFilter.action}
                      onChange={(e) => setAuditFilter({ ...auditFilter, action: e.target.value })}
                      placeholder="e.g. ORDER_PUBLISHED"
                    />
                  </div>
                  <div>
                    <label htmlFor="aud-actor" style={{ marginTop: 0 }}>Actor Email</label>
                    <input
                      id="aud-actor"
                      value={auditFilter.actor}
                      onChange={(e) => setAuditFilter({ ...auditFilter, actor: e.target.value })}
                      placeholder="user@gov.in"
                    />
                  </div>
                  <div>
                    <label htmlFor="aud-from" style={{ marginTop: 0 }}>From</label>
                    <input type="date" id="aud-from" value={auditFilter.from} onChange={(e) => setAuditFilter({ ...auditFilter, from: e.target.value })} />
                  </div>
                  <div>
                    <label htmlFor="aud-to" style={{ marginTop: 0 }}>To</label>
                    <input type="date" id="aud-to" value={auditFilter.to} onChange={(e) => setAuditFilter({ ...auditFilter, to: e.target.value })} />
                  </div>
                  <div className="row" style={{ gap: '0.45rem' }}>
                    <button type="submit" className="btn pri sm">Filter Logs</button>
                    <a
                      href={`/api/admin/audit-logs?format=csv&action=${encodeURIComponent(auditFilter.action)}&actor=${encodeURIComponent(auditFilter.actor)}&from=${encodeURIComponent(auditFilter.from)}&to=${encodeURIComponent(auditFilter.to)}`}
                      className="btn sm"
                    >
                      <DownloadIcon size={13} /> Export CSV
                    </a>
                  </div>
                </div>
              </form>

              <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Time</th>
                        <th>Actor</th>
                        <th>Role</th>
                        <th>Action</th>
                        <th>Target</th>
                        <th>Details</th>
                      </tr>
                    </thead>
                    <tbody>
                      {auditLogs.map((log) => (
                        <tr key={log.id}>
                          <td className="mut num" style={{ fontSize: '0.78rem' }}>{fmt(log.at)}</td>
                          <td style={{ fontWeight: 600 }}>{log.actorEmail}</td>
                          <td><RoleBadge role={log.actorRole} /></td>
                          <td><span className="badge neutral num">{log.action}</span></td>
                          <td className="num">{log.target}</td>
                          <td className="mut">{log.details || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {tab === 'rag' && ragDiagnostics && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
                <div>
                  <h3 style={{ margin: 0, color: 'var(--navy)' }}>RAG Retrieval &amp; Atlas Vector Index Diagnostics</h3>
                  <p className="mut" style={{ margin: '0.2rem 0 0', fontSize: '0.84rem' }}>
                    Provider: <strong>{ragDiagnostics.config?.aiLlmProvider}</strong> · Embeddings:{' '}
                    <strong>{ragDiagnostics.config?.embeddingProvider}</strong> ({ragDiagnostics.config?.embeddingModel},{' '}
                    {ragDiagnostics.config?.embeddingDimensions}d) · Index:{' '}
                    <span className="badge info num">{ragDiagnostics.vectorIndex?.status}</span>
                  </p>
                </div>
                <button
                  type="button"
                  className="btn pri sm"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      const res = await fetch('/api/v1/ai/reindex', { method: 'POST' });
                      const j = await res.json();
                      if (!res.ok) throw new Error(j.error || 'Reindex failed');
                      const d = j.data || j;
                      toast({
                        type: 'success',
                        title: 'Corpus Reindexed',
                        message: `Indexed ${d.totalChunks} chunk(s) across ${d.reindexedOrders} published order(s).`,
                      });
                      await loadAll();
                    } catch (err) {
                      toast({ type: 'error', title: 'Reindex Error', message: err.message });
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  <RefreshIcon size={13} /> Reindex Published Orders
                </button>
              </div>

              <div className="kpi-grid">
                <div className="kpi-card">
                  <div className="mut" style={{ fontSize: '0.78rem' }}>Public Eligible Chunks</div>
                  <div className="kpi-value">{ragDiagnostics.corpus?.publicEligibleChunks ?? 0}</div>
                  <div className="mut" style={{ fontSize: '0.75rem' }}>
                    Across {ragDiagnostics.corpus?.publishedOrdersCount ?? 0} published order(s)
                  </div>
                </div>
                <div className="kpi-card">
                  <div className="mut" style={{ fontSize: '0.78rem' }}>Non-Public Chunks Held</div>
                  <div className="kpi-value">{ragDiagnostics.corpus?.nonPublicChunks ?? 0}</div>
                  <div className="mut" style={{ fontSize: '0.75rem' }}>Excluded from citizen RAG retrieval</div>
                </div>
                <div className="kpi-card">
                  <div className="mut" style={{ fontSize: '0.78rem' }}>Prompt Injection Signals Flagged</div>
                  <div className="kpi-value" style={{ color: ragDiagnostics.corpus?.injectionFlaggedChunks ? 'var(--amb)' : 'var(--grn)' }}>
                    {ragDiagnostics.corpus?.injectionFlaggedChunks ?? 0}
                  </div>
                  <div className="mut" style={{ fontSize: '0.75rem' }}>Sanitized before LLM invocation</div>
                </div>
                <div className="kpi-card">
                  <div className="mut" style={{ fontSize: '0.78rem' }}>Q&amp;A Helpfulness</div>
                  <div className="kpi-value">
                    {ragDiagnostics.metrics?.helpfulCount ?? 0} / {(ragDiagnostics.metrics?.helpfulCount ?? 0) + (ragDiagnostics.metrics?.unhelpfulCount ?? 0)}
                  </div>
                  <div className="mut" style={{ fontSize: '0.75rem' }}>
                    {ragDiagnostics.metrics?.insufficientCount ?? 0} insufficient-evidence guards
                  </div>
                </div>
              </div>

              <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
                <div style={{ padding: '0.75rem 1rem', borderBottom: '1px solid var(--line)', fontWeight: 700, color: 'var(--navy)' }}>
                  Recent RAG Interactions ({ragDiagnostics.recentInteractions?.length || 0})
                </div>
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Question</th>
                        <th>Lang</th>
                        <th>Mode</th>
                        <th>Top Score</th>
                        <th>Evidence</th>
                        <th>Feedback</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(ragDiagnostics.recentInteractions || []).map((item) => (
                        <tr key={item.id}>
                          <td style={{ maxWidth: 320 }}>{item.question}</td>
                          <td className="num">{item.language}</td>
                          <td className="mut num" style={{ fontSize: '0.76rem' }}>{item.diagnostics?.retrievalMode || item.provider}</td>
                          <td className="num">{item.diagnostics?.topScore ?? '—'}</td>
                          <td>
                            <span className={`badge ${item.insufficientEvidence ? 'pending' : 'approved'}`}>
                              {item.insufficientEvidence ? 'Insufficient' : 'Grounded'}
                            </span>
                          </td>
                          <td>
                            {item.feedback ? (item.feedback.helpful ? 'Helpful' : 'Not Helpful') : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          <ConfirmDialog
            open={Boolean(confirmToggle)}
            title={confirmToggle?.nextActive ? `Activate ${confirmToggle?.user?.name}?` : `Deactivate ${confirmToggle?.user?.name}?`}
            description={
              confirmToggle?.nextActive
                ? 'This user will regain access according to their assigned RBAC role.'
                : 'All active sessions for this user will be immediately revoked and future logins blocked.'
            }
            confirmLabel={confirmToggle?.nextActive ? 'Activate account' : 'Deactivate & revoke sessions'}
            variant={confirmToggle?.nextActive ? 'ok' : 'danger'}
            busy={busy}
            onCancel={() => setConfirmToggle(null)}
            onConfirm={() =>
              confirmToggle &&
              patchUser(
                { userId: confirmToggle.user.id, active: confirmToggle.nextActive },
                confirmToggle.nextActive ? 'Account activated' : 'Account deactivated & sessions revoked'
              )
            }
          />
        </>
      )}
    </DashboardShell>
  );
}
