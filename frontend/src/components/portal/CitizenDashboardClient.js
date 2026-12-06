'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { CATEGORIES, LANGS, RTL, STATES, fmt } from '@/lib/constants';
import { PublicLayout } from '@/components/portal/PublicLayout';
import { CategoryBadge, RoleBadge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { CardGridSkeleton } from '@/components/ui/Skeleton';
import { useToast } from '@/components/ui/ToastProvider';
import {
  BookmarkIcon,
  CheckIcon,
  ColumnsIcon,
  CopyIcon,
  DownloadIcon,
  EyeIcon,
  FileTextIcon,
  GlobeIcon,
  PrinterIcon,
  SearchIcon,
  SlidersIcon,
  VolumeIcon,
} from '@/components/ui/Icons';

const SPEECH_LOCALES = {
  en: 'en-IN',
  hi: 'hi-IN',
  bn: 'bn-IN',
  ta: 'ta-IN',
  te: 'te-IN',
  mr: 'mr-IN',
  gu: 'gu-IN',
  kn: 'kn-IN',
  ml: 'ml-IN',
  pa: 'pa-IN',
  or: 'or-IN',
  ur: 'ur-IN',
  as: 'as-IN',
};

const FONT_SCALE_STYLES = {
  sm: { fontSize: '0.94rem', lineHeight: 1.6 },
  md: { fontSize: '1.03rem', lineHeight: 1.72 },
  lg: { fontSize: '1.14rem', lineHeight: 1.82 },
};

const DEFAULT_PREFS = {
  preferredLang: 'en',
  followedStates: [],
  followedCategories: [],
  savedOrderIds: [],
  readOrderIds: [],
  fontScale: 'md',
};

function getOrderVersion(order, targetLang) {
  const sourceLang = order.sourceLanguage || 'en';
  const resolvedLang = order.versions?.[targetLang]
    ? targetLang
    : order.versions?.en
      ? 'en'
      : order.versions?.[sourceLang]
        ? sourceLang
        : Object.keys(order.versions || {})[0] || 'en';
  return {
    resolvedLang,
    isExact: Boolean(order.versions?.[targetLang]),
    version: order.versions?.[resolvedLang] || null,
    isRtl: RTL.includes(resolvedLang) && Boolean(order.versions?.[resolvedLang]),
  };
}

function downloadOrderText(order, version, resolvedLang) {
  const stateNames = (order.states || [])
    .map((c) => STATES.find((s) => s.code === c)?.name || c)
    .join(', ');
  const content = [
    `${order.number} — ${version?.title || ''}`,
    `Department: ${order.department || ''}`,
    `Category: ${order.category || ''}`,
    `Language: ${LANGS[resolvedLang] || resolvedLang}`,
    `Applicable States: ${stateNames || 'All'}`,
    order.issueDate ? `Issue Date: ${order.issueDate}` : '',
    order.effectiveDate ? `Effective Date: ${order.effectiveDate}` : '',
    order.publishedAt ? `Published: ${order.publishedAt}` : '',
    '',
    order.description ? `Summary: ${order.description}\n` : '',
    version?.text || '',
  ]
    .filter(Boolean)
    .join('\n');

  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeNum = String(order.number || order.id).replace(/[^a-z0-9-_]+/gi, '_');
  a.href = url;
  a.download = `${safeNum}_${resolvedLang}.txt`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function CitizenDashboardClient({ initialUser }) {
  const [orders, setOrders] = useState([]);
  const [prefs, setPrefs] = useState(DEFAULT_PREFS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [tab, setTab] = useState('all'); // all | alerts | saved | unread
  const [q, setQ] = useState('');
  const [stateCode, setStateCode] = useState('ALL');
  const [category, setCategory] = useState('All');
  const [lang, setLang] = useState('en');
  const [sortBy, setSortBy] = useState('newest');
  const [showPrefsDrawer, setShowPrefsDrawer] = useState(false);

  const [cardLangs, setCardLangs] = useState({});
  const [compareIds, setCompareIds] = useState({});
  const [speakingId, setSpeakingId] = useState(null);
  const [prefsSaving, setPrefsSaving] = useState(false);
  const { toast } = useToast();

  const load = useCallback(async () => {
    try {
      setError('');
      const [ordersRes, prefsRes] = await Promise.all([
        fetch('/api/public'),
        fetch('/api/citizen/preferences'),
      ]);
      if (!ordersRes.ok) throw new Error('Unable to load published orders.');
      const data = await ordersRes.json();
      setOrders(Array.isArray(data) ? data : []);

      if (prefsRes.ok) {
        const p = await prefsRes.json();
        setPrefs({ ...DEFAULT_PREFS, ...p });
        if (p?.preferredLang && LANGS[p.preferredLang]) {
          setLang(p.preferredLang);
        }
      }
    } catch (e) {
      setError(e.message || 'Failed to load Citizen Dashboard.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    const es = new EventSource('/api/stream');
    es.onmessage = (ev) => {
      try {
        const d = JSON.parse(ev.data);
        toast({
          type: 'success',
          title: 'New Order Published',
          message: `${d.number} · ${d.title}`,
        });
      } catch {}
      load();
    };
    return () => {
      es.close();
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [load, toast]);

  const savePrefsPatch = async (patch, successMsg = '') => {
    setPrefsSaving(true);
    setPrefs((prev) => ({ ...prev, ...patch }));
    try {
      const r = await fetch('/api/citizen/preferences', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(patch),
      });
      if (r.ok) {
        const updated = await r.json();
        setPrefs({ ...DEFAULT_PREFS, ...updated });
        if (successMsg) toast({ type: 'success', title: 'Preferences saved', message: successMsg });
      }
    } catch {}
    finally {
      setPrefsSaving(false);
    }
  };

  const handleLangChange = (nextLang) => {
    setLang(nextLang);
    savePrefsPatch({ preferredLang: nextLang });
  };

  const toggleFollowedState = (code) => {
    const exists = prefs.followedStates.includes(code);
    const next = exists
      ? prefs.followedStates.filter((c) => c !== code)
      : [...prefs.followedStates, code];
    savePrefsPatch({ followedStates: next });
  };

  const toggleFollowedCategory = (cat) => {
    const exists = prefs.followedCategories.includes(cat);
    const next = exists
      ? prefs.followedCategories.filter((c) => c !== cat)
      : [...prefs.followedCategories, cat];
    savePrefsPatch({ followedCategories: next });
  };

  const toggleBookmark = async (ev, orderId) => {
    ev.preventDefault();
    ev.stopPropagation();
    const isSaved = prefs.savedOrderIds.includes(orderId);
    setPrefs((prev) => ({
      ...prev,
      savedOrderIds: isSaved
        ? prev.savedOrderIds.filter((id) => id !== orderId)
        : [...prev.savedOrderIds, orderId],
    }));

    try {
      const r = await fetch(`/api/citizen/bookmarks/${encodeURIComponent(orderId)}`, {
        method: isSaved ? 'DELETE' : 'POST',
      });
      if (r.ok) {
        const updated = await r.json();
        setPrefs({ ...DEFAULT_PREFS, ...updated });
        toast({
          type: 'success',
          title: isSaved ? 'Removed from Saved' : 'Order Saved',
          message: isSaved ? 'Order removed from your bookmarks.' : 'Order bookmarked to your Saved list.',
        });
      }
    } catch {}
  };

  const markRead = async (orderId) => {
    if (prefs.readOrderIds.includes(orderId)) return;
    setPrefs((prev) => ({
      ...prev,
      readOrderIds: [...prev.readOrderIds, orderId],
    }));
    try {
      const r = await fetch(`/api/citizen/read/${encodeURIComponent(orderId)}`, { method: 'POST' });
      if (r.ok) {
        const updated = await r.json();
        setPrefs({ ...DEFAULT_PREFS, ...updated });
      }
    } catch {}
  };

  const markAllRead = async () => {
    const allIds = orders.map((o) => o.id);
    setPrefs((prev) => ({ ...prev, readOrderIds: [...new Set([...prev.readOrderIds, ...allIds])] }));
    try {
      const r = await fetch('/api/citizen/read-all', { method: 'POST' });
      if (r.ok) {
        const updated = await r.json();
        setPrefs({ ...DEFAULT_PREFS, ...updated });
        toast({ type: 'success', title: 'All caught up', message: 'Marked all published orders as read.' });
      }
    } catch {}
  };

  const toggleSpeech = (order, version, resolvedLang) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      toast({ type: 'error', title: 'Audio unavailable', message: 'Your browser does not support speech synthesis.' });
      return;
    }
    if (speakingId === order.id) {
      window.speechSynthesis.cancel();
      setSpeakingId(null);
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(`${version?.title || ''}. ${version?.text || ''}`);
    utterance.lang = SPEECH_LOCALES[resolvedLang] || 'en-IN';
    utterance.onend = () => setSpeakingId(null);
    utterance.onerror = () => setSpeakingId(null);
    setSpeakingId(order.id);
    window.speechSynthesis.speak(utterance);
  };

  const copyCitation = async (order, version) => {
    const link = typeof window !== 'undefined' ? `${window.location.origin}/#gazette` : '';
    const snippet = `${order.number} (${order.category}) — ${version?.title || ''}\nDepartment: ${order.department}\nPublished: ${fmt(order.publishedAt)}\n${link}`;
    try {
      await navigator.clipboard.writeText(snippet);
      toast({ type: 'success', title: 'Copied', message: `Citation for ${order.number} copied to clipboard.` });
    } catch {
      toast({ type: 'error', title: 'Copy failed', message: 'Clipboard access was denied by browser.' });
    }
  };

  const savedSet = useMemo(() => new Set(prefs.savedOrderIds), [prefs.savedOrderIds]);
  const readSet = useMemo(() => new Set(prefs.readOrderIds), [prefs.readOrderIds]);
  const hasAlertsConfigured = prefs.followedStates.length > 0 || prefs.followedCategories.length > 0;

  const matchesAlerts = useCallback(
    (o) => {
      if (!hasAlertsConfigured) return false;
      const stateMatch =
        prefs.followedStates.length === 0 || (o.states || []).some((s) => prefs.followedStates.includes(s));
      const catMatch =
        prefs.followedCategories.length === 0 || prefs.followedCategories.includes(o.category);
      return stateMatch && catMatch;
    },
    [hasAlertsConfigured, prefs.followedStates, prefs.followedCategories]
  );

  const counts = useMemo(() => {
    const saved = orders.filter((o) => savedSet.has(o.id)).length;
    const unread = orders.filter((o) => !readSet.has(o.id)).length;
    const alerts = hasAlertsConfigured ? orders.filter(matchesAlerts).length : 0;
    return { all: orders.length, saved, unread, alerts };
  }, [orders, savedSet, readSet, hasAlertsConfigured, matchesAlerts]);

  const filtered = useMemo(() => {
    const query = q.trim().toLowerCase();
    const list = orders.filter((o) => {
      if (tab === 'saved' && !savedSet.has(o.id)) return false;
      if (tab === 'unread' && readSet.has(o.id)) return false;
      if (tab === 'alerts' && !matchesAlerts(o)) return false;
      if (stateCode !== 'ALL' && !(o.states || []).includes(stateCode)) return false;
      if (category !== 'All' && o.category !== category) return false;
      if (!query) return true;
      return (
        o.number.toLowerCase().includes(query) ||
        o.department.toLowerCase().includes(query) ||
        (o.description || '').toLowerCase().includes(query) ||
        Object.values(o.versions || {}).some((v) => `${v.title} ${v.text}`.toLowerCase().includes(query))
      );
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'effective') {
        return String(b.effectiveDate || b.publishedAt || '').localeCompare(String(a.effectiveDate || a.publishedAt || ''));
      }
      if (sortBy === 'number') {
        return String(a.number || '').localeCompare(String(b.number || ''));
      }
      if (sortBy === 'languages') {
        return Object.keys(b.versions || {}).length - Object.keys(a.versions || {}).length;
      }
      return String(b.publishedAt || '').localeCompare(String(a.publishedAt || ''));
    });
  }, [orders, tab, savedSet, readSet, matchesAlerts, stateCode, category, q, sortBy]);

  const hasActiveFilters = Boolean(q.trim() || stateCode !== 'ALL' || category !== 'All');
  const textStyle = FONT_SCALE_STYLES[prefs.fontScale] || FONT_SCALE_STYLES.md;

  return (
    <PublicLayout>
      <section className="public-hero no-print" style={{ padding: '2rem 1.25rem' }}>
        <div className="public-hero-inner">
          <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-end', gap: '1rem' }}>
            <div>
              <div className="row" style={{ gap: '0.5rem', marginBottom: '0.45rem' }}>
                <RoleBadge role={initialUser.role} />
                <span className="badge success">
                  <span className="live green" style={{ marginRight: 2 }} />
                  Published Public Documents Only
                </span>
              </div>
              <h1 style={{ margin: 0, fontSize: 'clamp(1.7rem, 3.2vw, 2.3rem)' }}>
                Welcome, {initialUser.name}
              </h1>
              <p className="mut" style={{ margin: '0.35rem 0 0' }}>
                Citizen Dashboard · Personalize state alerts, bookmark orders, compare regional translations, listen aloud, and export circulars.
              </p>
            </div>

            <div className="row" style={{ gap: '0.7rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="card card-hover"
                onClick={() => setTab('all')}
                style={{ padding: '0.7rem 1rem', minWidth: 125, textAlign: 'left', cursor: 'pointer' }}
              >
                <div className="mut" style={{ fontSize: '0.74rem' }}>Published</div>
                <div className="num" style={{ fontSize: '1.45rem', fontWeight: 700, color: 'var(--navy)' }}>
                  {counts.all}
                </div>
              </button>
              <button
                type="button"
                className="card card-hover"
                onClick={() => setTab('saved')}
                style={{ padding: '0.7rem 1rem', minWidth: 125, textAlign: 'left', cursor: 'pointer' }}
              >
                <div className="mut" style={{ fontSize: '0.74rem' }}>Saved</div>
                <div className="num" style={{ fontSize: '1.45rem', fontWeight: 700, color: 'var(--navy)' }}>
                  {counts.saved}
                </div>
              </button>
              <button
                type="button"
                className="card card-hover"
                onClick={() => setTab('unread')}
                style={{ padding: '0.7rem 1rem', minWidth: 125, textAlign: 'left', cursor: 'pointer' }}
              >
                <div className="mut" style={{ fontSize: '0.74rem' }}>Unread</div>
                <div className="num" style={{ fontSize: '1.45rem', fontWeight: 700, color: counts.unread ? 'var(--grn)' : 'var(--navy)' }}>
                  {counts.unread}
                </div>
              </button>
              <button
                type="button"
                className="card card-hover"
                onClick={() => setShowPrefsDrawer((v) => !v)}
                style={{ padding: '0.7rem 1rem', minWidth: 135, textAlign: 'left', cursor: 'pointer' }}
              >
                <div className="mut" style={{ fontSize: '0.74rem' }}>Followed States</div>
                <div className="num" style={{ fontSize: '1.45rem', fontWeight: 700, color: 'var(--navy)' }}>
                  {prefs.followedStates.length || 'All'}
                </div>
              </button>
            </div>
          </div>
        </div>
      </section>

      <main className="public-container">
        {/* View Switcher & Personalization Toggle */}
        <div
          className="row no-print"
          style={{ justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.9rem', gap: '0.75rem' }}
        >
          <div className="chips" role="tablist" aria-label="Citizen dashboard views">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'all'}
              className={`btn sm ${tab === 'all' ? 'pri' : ''}`}
              onClick={() => setTab('all')}
            >
              All Orders ({counts.all})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'alerts'}
              className={`btn sm ${tab === 'alerts' ? 'pri' : ''}`}
              onClick={() => setTab('alerts')}
            >
              My Alerts ({counts.alerts})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'saved'}
              className={`btn sm ${tab === 'saved' ? 'pri' : ''}`}
              onClick={() => setTab('saved')}
            >
              <BookmarkIcon size={13} filled={tab === 'saved'} /> Saved ({counts.saved})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'unread'}
              className={`btn sm ${tab === 'unread' ? 'pri' : ''}`}
              onClick={() => setTab('unread')}
            >
              Unread ({counts.unread})
            </button>
          </div>

          <div className="row" style={{ gap: '0.5rem' }}>
            {counts.unread > 0 && (
              <button type="button" className="btn sm" onClick={markAllRead}>
                <CheckIcon size={13} /> Mark all read
              </button>
            )}
            <button
              type="button"
              className={`btn sm ${showPrefsDrawer ? 'pri' : ''}`}
              onClick={() => setShowPrefsDrawer((v) => !v)}
            >
              <SlidersIcon size={13} /> {showPrefsDrawer ? 'Hide Alerts & Reading' : 'Customize Alerts & Reading'}
            </button>
          </div>
        </div>

        {/* Alerts & Reading Personalization Drawer */}
        {showPrefsDrawer && (
          <div className="card no-print" style={{ marginBottom: '1rem', borderLeft: '4px solid var(--navy)' }}>
            <div className="row" style={{ justifyContent: 'space-between', marginBottom: '0.65rem' }}>
              <div>
                <div style={{ fontWeight: 700, fontSize: '0.98rem', color: 'var(--navy)' }}>
                  Personalize Your Alerts &amp; Reading Experience
                </div>
                <div className="mut" style={{ fontSize: '0.8rem' }}>
                  Saved automatically to your account so your feed and language stay synced across logins.
                </div>
              </div>
              {prefsSaving && <span className="badge info">Saving…</span>}
            </div>

            <div style={{ display: 'grid', gap: '1rem', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))' }}>
              <div>
                <div style={{ fontWeight: 600, fontSize: '0.82rem', marginBottom: '0.4rem' }}>
                  Follow States ({prefs.followedStates.length} selected)
                </div>
                <div className="chips">
                  {STATES.map((s) => {
                    const active = prefs.followedStates.includes(s.code);
                    return (
                      <button
                        key={s.code}
                        type="button"
                        className={`btn sm ${active ? 'pri' : ''}`}
                        onClick={() => toggleFollowedState(s.code)}
                      >
                        {s.code} · {s.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div style={{ fontWeight: 600, fontSize: '0.82rem', marginBottom: '0.4rem' }}>
                  Follow Document Categories ({prefs.followedCategories.length} selected)
                </div>
                <div className="chips" style={{ marginBottom: '0.9rem' }}>
                  {CATEGORIES.map((c) => {
                    const active = prefs.followedCategories.includes(c);
                    return (
                      <button
                        key={c}
                        type="button"
                        className={`btn sm ${active ? 'pri' : ''}`}
                        onClick={() => toggleFollowedCategory(c)}
                      >
                        {c}
                      </button>
                    );
                  })}
                </div>

                <div style={{ fontWeight: 600, fontSize: '0.82rem', marginBottom: '0.4rem' }}>
                  Reading Text Size
                </div>
                <div className="chips">
                  {[
                    { id: 'sm', label: 'Compact (A-)' },
                    { id: 'md', label: 'Comfortable (A)' },
                    { id: 'lg', label: 'Large (A+)' },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      className={`btn sm ${prefs.fontScale === opt.id ? 'pri' : ''}`}
                      onClick={() => savePrefsPatch({ fontScale: opt.id })}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Filter & Sort Controls */}
        <div className="card no-print" style={{ marginBottom: '1.25rem' }}>
          <div
            style={{
              display: 'grid',
              gap: '0.75rem',
              gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))',
              alignItems: 'end',
            }}
          >
            <div>
              <label htmlFor="cd-search" style={{ marginTop: 0 }}>Search published orders</label>
              <div style={{ position: 'relative' }}>
                <SearchIcon
                  size={15}
                  style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--mut)' }}
                />
                <input
                  id="cd-search"
                  type="search"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="Order #, title, department…"
                  style={{ paddingLeft: '2rem' }}
                />
              </div>
            </div>

            <div>
              <label htmlFor="cd-state" style={{ marginTop: 0 }}>Filter by State</label>
              <select id="cd-state" value={stateCode} onChange={(e) => setStateCode(e.target.value)}>
                <option value="ALL">All States &amp; Territories</option>
                {STATES.map((s) => (
                  <option key={s.code} value={s.code}>{s.name} ({s.code})</option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="cd-cat" style={{ marginTop: 0 }}>Document Type</label>
              <select id="cd-cat" value={category} onChange={(e) => setCategory(e.target.value)}>
                <option value="All">All categories</option>
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="cd-lang" style={{ marginTop: 0 }}>Preferred Reading Language</label>
              <select id="cd-lang" value={lang} onChange={(e) => handleLangChange(e.target.value)}>
                {Object.entries(LANGS).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="cd-sort" style={{ marginTop: 0 }}>Sort Orders</label>
              <select id="cd-sort" value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
                <option value="newest">Newest Published</option>
                <option value="effective">Latest Effective Date</option>
                <option value="languages">Most Languages</option>
                <option value="number">Order Number (A–Z)</option>
              </select>
            </div>
          </div>

          {hasActiveFilters && (
            <div className="row" style={{ justifyContent: 'space-between', marginTop: '0.75rem', paddingTop: '0.65rem', borderTop: '1px solid var(--line)' }}>
              <span className="mut" style={{ fontSize: '0.82rem' }}>
                Showing <strong style={{ color: 'var(--ink)' }}>{filtered.length}</strong> matching order{filtered.length === 1 ? '' : 's'}
              </span>
              <button
                type="button"
                className="btn ghost sm"
                onClick={() => {
                  setQ('');
                  setStateCode('ALL');
                  setCategory('All');
                }}
              >
                Reset filters
              </button>
            </div>
          )}
        </div>

        {loading ? (
          <CardGridSkeleton count={4} />
        ) : error ? (
          <ErrorState title="Could not load Citizen Dashboard" message={error} onRetry={load} />
        ) : !filtered.length ? (
          <EmptyState
            icon={<FileTextIcon size={22} />}
            title={
              tab === 'saved'
                ? 'No saved orders yet'
                : tab === 'alerts'
                  ? hasAlertsConfigured
                    ? 'No orders match your followed alerts yet'
                    : 'Set up your State & Topic Alerts'
                  : tab === 'unread'
                    ? 'You are all caught up'
                    : orders.length
                      ? 'No published orders match your filters'
                      : 'No published documents yet'
            }
            description={
              tab === 'saved'
                ? 'Click the Save bookmark icon on any order to keep it handy here for quick access.'
                : tab === 'alerts' && !hasAlertsConfigured
                  ? 'Select your preferred states or circular categories to build a personalized feed.'
                  : tab === 'unread'
                    ? 'Every published government order has already been marked as read.'
                    : orders.length
                      ? 'Try resetting your state, category, or search filters.'
                      : 'Verified government orders will appear here the moment they are published.'
            }
            action={
              tab === 'alerts' && !hasAlertsConfigured ? (
                <button type="button" className="btn pri" onClick={() => setShowPrefsDrawer(true)}>
                  <SlidersIcon size={14} /> Choose States &amp; Topics
                </button>
              ) : tab !== 'all' ? (
                <button type="button" className="btn" onClick={() => setTab('all')}>
                  Browse All Published Orders
                </button>
              ) : orders.length ? (
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    setQ('');
                    setStateCode('ALL');
                    setCategory('All');
                  }}
                >
                  Clear filters
                </button>
              ) : (
                <Link href="/" className="btn">Browse State Portals</Link>
              )
            }
          />
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.95rem' }}>
            {filtered.map((o, idx) => {
              const activeLang = cardLangs[o.id] || lang;
              const { resolvedLang, isExact, version, isRtl } = getOrderVersion(o, activeLang);
              const sourceLang = o.sourceLanguage || 'en';
              const compareTargetLang =
                resolvedLang !== sourceLang
                  ? sourceLang
                  : resolvedLang !== 'en' && o.versions?.en
                    ? 'en'
                    : Object.keys(o.versions || {}).find((k) => k !== resolvedLang) || sourceLang;
              const compareVersion = o.versions?.[compareTargetLang] || null;
              const isComparing = Boolean(compareIds[o.id] && compareVersion && compareTargetLang !== resolvedLang);

              const isSaved = savedSet.has(o.id);
              const isUnread = !readSet.has(o.id);
              const availableLangs = Object.keys(o.versions || {});

              return (
                <details
                  className="card"
                  key={o.id}
                  open={idx === 0}
                  onToggle={(e) => {
                    if (e.currentTarget.open && isUnread) {
                      markRead(o.id);
                    }
                  }}
                >
                  <summary style={{ listStyle: 'none', cursor: 'pointer' }}>
                    <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.75rem' }}>
                      <div style={{ flex: 1, minWidth: 220 }}>
                        <div className="row" style={{ gap: '0.5rem', marginBottom: '0.35rem', flexWrap: 'wrap' }}>
                          <CategoryBadge category={o.category} />
                          <span className="mut num" style={{ fontWeight: 600 }}>{o.number}</span>
                          <span className="mut">· {o.department}</span>
                          {isUnread && <span className="badge success">New</span>}
                          <span className="badge">{availableLangs.length} {availableLangs.length === 1 ? 'language' : 'languages'}</span>
                        </div>
                        <div className="serif" style={{ fontSize: '1.14rem', fontWeight: 700, color: 'var(--navy)' }} dir={isRtl ? 'rtl' : 'ltr'}>
                          {version?.title}
                        </div>
                      </div>

                      <div className="row no-print" style={{ gap: '0.55rem', alignItems: 'center' }}>
                        <div style={{ textAlign: 'right' }}>
                          <div className="mut num" style={{ fontSize: '0.79rem' }}>
                            Published {fmt(o.publishedAt)}
                          </div>
                          {o.effectiveDate && (
                            <div className="mut num" style={{ fontSize: '0.74rem' }}>
                              Effective {fmt(o.effectiveDate)}
                            </div>
                          )}
                        </div>
                        <button
                          type="button"
                          className={`btn sm ${isSaved ? 'pri' : ''}`}
                          onClick={(ev) => toggleBookmark(ev, o.id)}
                          aria-label={isSaved ? `Remove ${o.number} from saved` : `Save ${o.number}`}
                          title={isSaved ? 'Saved to bookmarks' : 'Save bookmark'}
                        >
                          <BookmarkIcon size={14} filled={isSaved} />
                          <span>{isSaved ? 'Saved' : 'Save'}</span>
                        </button>
                      </div>
                    </div>
                  </summary>

                  <div style={{ marginTop: '0.9rem', paddingTop: '0.9rem', borderTop: '1px solid var(--line)' }}>
                    {o.description && (
                      <p className="mut" style={{ margin: '0 0 0.7rem' }}>
                        {o.description}
                      </p>
                    )}

                    {/* Per-Order Quick Language Switcher & Bilingual Compare Bar */}
                    <div
                      className="row no-print"
                      style={{
                        justifyContent: 'space-between',
                        gap: '0.6rem',
                        marginBottom: '0.85rem',
                        padding: '0.55rem 0.7rem',
                        background: 'var(--surface-muted)',
                        borderRadius: 'var(--radius-sm)',
                        border: '1px solid var(--line)',
                      }}
                    >
                      <div className="chips">
                        <span className="mut" style={{ fontSize: '0.76rem', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          <GlobeIcon size={13} /> Read in:
                        </span>
                        {availableLangs.map((code) => (
                          <button
                            key={code}
                            type="button"
                            className={`btn sm ${resolvedLang === code ? 'pri' : 'ghost'}`}
                            onClick={() => setCardLangs((prev) => ({ ...prev, [o.id]: code }))}
                          >
                            {LANGS[code] || code}
                          </button>
                        ))}
                      </div>

                      <div className="row" style={{ gap: '0.45rem' }}>
                        {availableLangs.length > 1 && (
                          <button
                            type="button"
                            className={`btn sm ${isComparing ? 'pri' : ''}`}
                            onClick={() =>
                              setCompareIds((prev) => ({ ...prev, [o.id]: !prev[o.id] }))
                            }
                          >
                            <ColumnsIcon size={13} /> {isComparing ? 'Single View' : 'Compare Bilingual'}
                          </button>
                        )}
                        <button
                          type="button"
                          className={`btn sm ${speakingId === o.id ? 'danger' : ''}`}
                          onClick={() => toggleSpeech(o, version, resolvedLang)}
                        >
                          <VolumeIcon size={13} /> {speakingId === o.id ? 'Stop Audio' : 'Listen'}
                        </button>
                      </div>
                    </div>

                    {!isExact && (
                      <div className="badge warning" style={{ marginBottom: '0.75rem' }}>
                        Not yet available in {LANGS[activeLang]} — displaying verified {LANGS[resolvedLang] || resolvedLang} text.
                      </div>
                    )}

                    {isComparing ? (
                      <div
                        style={{
                          display: 'grid',
                          gap: '0.9rem',
                          gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
                        }}
                      >
                        <div className="card" style={{ background: 'var(--surface-muted)', padding: '0.95rem' }}>
                          <div className="mut" style={{ fontSize: '0.75rem', fontWeight: 700, marginBottom: '0.35rem' }}>
                            {LANGS[resolvedLang] || resolvedLang}
                          </div>
                          <div className="serif" style={{ fontWeight: 700, marginBottom: '0.45rem', color: 'var(--navy)' }} dir={isRtl ? 'rtl' : 'ltr'}>
                            {version?.title}
                          </div>
                          <p className="body" style={{ ...textStyle, margin: 0, whiteSpace: 'pre-wrap' }} dir={isRtl ? 'rtl' : 'ltr'}>
                            {version?.text}
                          </p>
                        </div>

                        <div className="card" style={{ background: 'var(--surface-muted)', padding: '0.95rem' }}>
                          <div className="mut" style={{ fontSize: '0.75rem', fontWeight: 700, marginBottom: '0.35rem' }}>
                            Reference · {LANGS[compareTargetLang] || compareTargetLang}
                          </div>
                          <div
                            className="serif"
                            style={{ fontWeight: 700, marginBottom: '0.45rem', color: 'var(--navy)' }}
                            dir={RTL.includes(compareTargetLang) ? 'rtl' : 'ltr'}
                          >
                            {compareVersion?.title}
                          </div>
                          <p
                            className="body"
                            style={{ ...textStyle, margin: 0, whiteSpace: 'pre-wrap' }}
                            dir={RTL.includes(compareTargetLang) ? 'rtl' : 'ltr'}
                          >
                            {compareVersion?.text}
                          </p>
                        </div>
                      </div>
                    ) : (
                      <p className="body" style={{ ...textStyle, whiteSpace: 'pre-wrap' }} dir={isRtl ? 'rtl' : 'ltr'}>
                        {version?.text}
                      </p>
                    )}

                    <div
                      className="row no-print"
                      style={{
                        justifyContent: 'space-between',
                        marginTop: '1rem',
                        paddingTop: '0.85rem',
                        borderTop: '1px solid var(--line)',
                        gap: '0.75rem',
                      }}
                    >
                      <div className="chips">
                        {(o.states || []).map((c) => (
                          <Link key={c} className="badge" href={`/state/${c}`}>
                            {STATES.find((s) => s.code === c)?.name || c}
                          </Link>
                        ))}
                      </div>

                      <div className="row" style={{ gap: '0.45rem', flexWrap: 'wrap' }}>
                        <button type="button" className="btn sm" onClick={() => copyCitation(o, version)}>
                          <CopyIcon size={13} /> Copy Citation
                        </button>
                        <button
                          type="button"
                          className="btn sm"
                          onClick={() => downloadOrderText(o, version, resolvedLang)}
                        >
                          <DownloadIcon size={13} /> Export TXT ({resolvedLang.toUpperCase()})
                        </button>
                        {o.file && (
                          <>
                            <a
                              href={`/api/public/${o.id}/file?disposition=inline`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="btn sm"
                            >
                              <EyeIcon size={13} /> Preview Original
                            </a>
                            <a href={`/api/public/${o.id}/file?disposition=attachment`} className="btn sm">
                              <DownloadIcon size={13} /> Download Original ({o.file.ext?.toUpperCase()})
                            </a>
                          </>
                        )}
                        <button type="button" className="btn sm" onClick={() => window.print()}>
                          <PrinterIcon size={13} /> Print
                        </button>
                      </div>
                    </div>
                  </div>
                </details>
              );
            })}
          </div>
        )}
      </main>
    </PublicLayout>
  );
}
