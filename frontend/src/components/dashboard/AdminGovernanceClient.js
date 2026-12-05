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
import { CheckIcon, PlusIcon, RefreshIcon } from '@/components/ui/Icons';

export function AdminGovernanceClient({ initialUser }) {
  const [tab, setTab] = useState('users');
  const [users, setUsers] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);
  const [orders, setOrders] = useState([]);
  const [config, setConfig] = useState(null);
  const [glossary, setGlossary] = useState([]);
  const [tmEntries, setTmEntries] = useState([]);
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
  const [confirmToggle, setConfirmToggle] = useState(null);
  const { toast } = useToast();

  const loadAll = useCallback(async () => {
    try {
      setError('');
      const [uRes, oRes, sRes, gRes, tmRes] = await Promise.all([
        fetch('/api/admin/users'),
        fetch('/api/orders'),
        fetch('/api/admin/settings'),
        fetch('/api/admin/glossary'),
        fetch('/api/translation-memory'),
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

      setUsers(uData.users || []);
      setAuditLogs(uData.auditLogs || []);
      setOrders(Array.isArray(oData) ? oData : []);
      setConfig(sData.config || null);
      setGlossary(gData.glossary || []);
      setTmEntries(tmData.entries || []);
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
                  { id: 'users', label: `Users & RBAC (${users.length})` },
                  { id: 'orders', label: `Reviewer Assignments (${orders.length})` },
                  { id: 'glossary', label: `Government Glossary (${glossary.length})` },
                  { id: 'tm', label: `Translation Memory (${tmEntries.length})` },
                  { id: 'settings', label: 'Departments & Settings' },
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
