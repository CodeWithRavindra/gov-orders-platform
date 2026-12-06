'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { CATEGORIES, LANGS, RTL, STATES, fmt } from '@/lib/constants';
import { PublicLayout } from '@/components/portal/PublicLayout';
import { CategoryBadge, RoleBadge, StatusBadge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/EmptyState';
import { AlertBanner, ErrorState } from '@/components/ui/ErrorState';
import { CardGridSkeleton } from '@/components/ui/Skeleton';
import { useToast } from '@/components/ui/ToastProvider';
import {
  ArrowRightIcon,
  BellIcon,
  BookmarkIcon,
  CheckIcon,
  ClockIcon,
  ColumnsIcon,
  CopyIcon,
  DownloadIcon,
  EyeIcon,
  FileTextIcon,
  FolderIcon,
  GlobeIcon,
  MessageSquareIcon,
  PlusIcon,
  PrinterIcon,
  SearchIcon,
  ShareIcon,
  SlidersIcon,
  VolumeIcon,
} from '@/components/ui/Icons';

const SPEECH_LOCALES = {
  en: 'en-IN', hi: 'hi-IN', bn: 'bn-IN', ta: 'ta-IN', te: 'te-IN',
  mr: 'mr-IN', gu: 'gu-IN', kn: 'kn-IN', ml: 'ml-IN', pa: 'pa-IN',
  or: 'or-IN', ur: 'ur-IN', as: 'as-IN',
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
  recentlyViewed: [],
  recentlyDownloaded: [],
  searchHistory: [],
  bookmarkFolders: {},
  emailNotifications: false,
  readNotificationIds: [],
  emailIntegrationConfigured: false,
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
  const [announcements, setAnnouncements] = useState([]);
  const [myFeedback, setMyFeedback] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [tab, setTab] = useState('all'); // all | alerts | saved | unread | recent | reports
  const [activeFolder, setActiveFolder] = useState('ALL');
  const [newFolderName, setNewFolderName] = useState('');

  const [q, setQ] = useState('');
  const [stateCode, setStateCode] = useState('ALL');
  const [category, setCategory] = useState('All');
  const [lang, setLang] = useState('en');
  const [sortBy, setSortBy] = useState('newest');
  const [showPrefsDrawer, setShowPrefsDrawer] = useState(false);
  const [showNotifyDrawer, setShowNotifyDrawer] = useState(false);

  const [cardLangs, setCardLangs] = useState({});
  const [compareIds, setCompareIds] = useState({});
  const [speakingId, setSpeakingId] = useState(null);
  const [prefsSaving, setPrefsSaving] = useState(false);

  // Feedback modal state
  const [fbTarget, setFbTarget] = useState(null);
  const [fbType, setFbType] = useState('incorrect_translation');
  const [fbDetails, setFbDetails] = useState('');
  const [fbBusy, setFbBusy] = useState(false);
  const [fbErr, setFbErr] = useState('');

  const { toast } = useToast();

  const load = useCallback(async () => {
    try {
      setError('');
      const [ordersRes, prefsRes, annRes, fbRes] = await Promise.all([
        fetch('/api/public'),
        fetch('/api/citizen/preferences'),
        fetch('/api/public/announcements'),
        fetch('/api/citizen/feedback'),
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
      if (annRes.ok) {
        const annData = await annRes.json();
        setAnnouncements(Array.isArray(annData?.announcements) ? annData.announcements : []);
      }
      if (fbRes.ok) {
        const fbData = await fbRes.json();
        setMyFeedback(Array.isArray(fbData?.items) ? fbData.items : []);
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
        setPrefs((prev) => ({ ...prev, ...updated }));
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
    const next = exists ? prefs.followedStates.filter((c) => c !== code) : [...prefs.followedStates, code];
    savePrefsPatch({ followedStates: next });
  };

  const toggleFollowedCategory = (cat) => {
    const exists = prefs.followedCategories.includes(cat);
    const next = exists ? prefs.followedCategories.filter((c) => c !== cat) : [...prefs.followedCategories, cat];
    savePrefsPatch({ followedCategories: next });
  };

  const toggleBookmark = async (ev, orderId) => {
    ev.preventDefault();
    ev.stopPropagation();
    const isSaved = prefs.savedOrderIds.includes(orderId);
    try {
      const r = await fetch(`/api/citizen/bookmarks/${encodeURIComponent(orderId)}`, {
        method: isSaved ? 'DELETE' : 'POST',
      });
      if (r.ok) {
        const updated = await r.json();
        setPrefs((prev) => ({ ...prev, ...updated }));
        toast({
          type: 'success',
          title: isSaved ? 'Removed from Saved' : 'Order Saved',
          message: isSaved ? 'Order removed from bookmarks.' : 'Order bookmarked to your Saved list.',
        });
      }
    } catch {}
  };

  const createFolder = async (ev) => {
    ev.preventDefault();
    const name = newFolderName.trim();
    if (!name) return;
    if (prefs.bookmarkFolders?.[name]) {
      toast({ type: 'warning', title: 'Folder exists', message: `Folder "${name}" already exists.` });
      return;
    }
    const nextFolders = { ...(prefs.bookmarkFolders || {}), [name]: [] };
    setNewFolderName('');
    const r = await fetch('/api/citizen/folders', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ bookmarkFolders: nextFolders }),
    });
    if (r.ok) {
      const updated = await r.json();
      setPrefs((prev) => ({ ...prev, ...updated }));
      toast({ type: 'success', title: 'Collection Created', message: `Created folder "${name}".` });
    }
  };

  const assignOrderToFolder = async (orderId, folderName) => {
    if (!folderName) return;
    const current = prefs.bookmarkFolders?.[folderName] || [];
    const exists = current.includes(orderId);
    const nextList = exists ? current.filter((id) => id !== orderId) : [...current, orderId];
    const nextFolders = { ...(prefs.bookmarkFolders || {}), [folderName]: nextList };
    const r = await fetch('/api/citizen/folders', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ bookmarkFolders: nextFolders }),
    });
    if (r.ok) {
      const updated = await r.json();
      setPrefs((prev) => ({ ...prev, ...updated }));
      if (!exists && !prefs.savedOrderIds.includes(orderId)) {
        await fetch(`/api/citizen/bookmarks/${encodeURIComponent(orderId)}`, { method: 'POST' });
      }
      toast({
        type: 'success',
        title: exists ? 'Removed from Folder' : 'Added to Folder',
        message: `"${folderName}" updated.`,
      });
    }
  };

  const markViewedAndRead = async (orderId) => {
    if (!prefs.readOrderIds.includes(orderId)) {
      setPrefs((prev) => ({ ...prev, readOrderIds: [...prev.readOrderIds, orderId] }));
    }
    try {
      const r = await fetch(`/api/citizen/viewed/${encodeURIComponent(orderId)}`, { method: 'POST' });
      if (r.ok) {
        const updated = await r.json();
        setPrefs((prev) => ({ ...prev, ...updated }));
      }
    } catch {}
  };

  const recordDownload = (orderId, format) => {
    fetch(`/api/citizen/downloaded/${encodeURIComponent(orderId)}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ format }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((updated) => {
        if (updated) setPrefs((prev) => ({ ...prev, ...updated }));
      })
      .catch(() => {});
  };

  const markAllRead = async () => {
    try {
      const r = await fetch('/api/citizen/read-all', { method: 'POST' });
      if (r.ok) {
        const updated = await r.json();
        setPrefs((prev) => ({ ...prev, ...updated }));
        toast({ type: 'success', title: 'All Caught Up', message: 'Marked all published orders as read.' });
      }
    } catch {}
  };

  const markNotificationsRead = async () => {
    const ids = announcements.map((a) => a.id);
    if (!ids.length) return;
    const r = await fetch('/api/citizen/notifications/read', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ids }),
    });
    if (r.ok) {
      const updated = await r.json();
      setPrefs((prev) => ({ ...prev, ...updated }));
    }
  };

  const saveSearchQuery = () => {
    const term = q.trim();
    if (term.length < 2) return;
    fetch('/api/citizen/search-history', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ query: term }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((updated) => {
        if (updated) setPrefs((prev) => ({ ...prev, ...updated }));
      })
      .catch(() => {});
  };

  const clearSearchHistory = async () => {
    const r = await fetch('/api/citizen/search-history', { method: 'DELETE' });
    if (r.ok) {
      const updated = await r.json();
      setPrefs((prev) => ({ ...prev, ...updated }));
    }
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
    const link = typeof window !== 'undefined' ? `${window.location.origin}/orders/${order.id}` : '';
    const snippet = `${order.number} (${order.category}) — ${version?.title || ''}\nDepartment: ${order.department}\nPublished: ${fmt(order.publishedAt)}\n${link}`;
    try {
      await navigator.clipboard.writeText(snippet);
      toast({ type: 'success', title: 'Link & Citation Copied', message: `${order.number} link copied to clipboard.` });
    } catch {
      toast({ type: 'error', title: 'Copy failed', message: 'Clipboard access was denied by browser.' });
    }
  };

  const shareOrder = async (order, version) => {
    const url = typeof window !== 'undefined' ? `${window.location.origin}/orders/${order.id}` : '';
    if (navigator.share) {
      try {
        await navigator.share({ title: `${order.number} — ${version?.title || ''}`, url });
        return;
      } catch {}
    }
    copyCitation(order, version);
  };

  const submitFeedback = async (ev) => {
    ev.preventDefault();
    if (!fbTarget) return;
    setFbBusy(true);
    setFbErr('');
    try {
      const r = await fetch('/api/citizen/feedback', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          orderId: fbTarget.id,
          issueType: fbType,
          lang: cardLangs[fbTarget.id] || lang,
          details: fbDetails,
        }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        setFbErr(j.error || 'Could not submit report.');
        return;
      }
      setMyFeedback((prev) => [j.feedback, ...prev]);
      setFbTarget(null);
      setFbDetails('');
      toast({ type: 'success', title: 'Report Submitted', message: 'Your feedback was queued for administrator review.' });
    } catch {
      setFbErr('Network error while submitting feedback.');
    } finally {
      setFbBusy(false);
    }
  };

  const savedSet = useMemo(() => new Set(prefs.savedOrderIds), [prefs.savedOrderIds]);
  const readSet = useMemo(() => new Set(prefs.readOrderIds), [prefs.readOrderIds]);
  const readNoticeSet = useMemo(() => new Set(prefs.readNotificationIds || []), [prefs.readNotificationIds]);
  const unreadNoticesCount = useMemo(
    () => announcements.filter((a) => !readNoticeSet.has(a.id)).length,
    [announcements, readNoticeSet]
  );

  const hasAlertsConfigured = prefs.followedStates.length > 0 || prefs.followedCategories.length > 0;
  const folderNames = useMemo(() => Object.keys(prefs.bookmarkFolders || {}), [prefs.bookmarkFolders]);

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

  const orderById = useMemo(() => {
    const m = new Map();
    for (const o of orders) m.set(o.id, o);
    return m;
  }, [orders]);

  const recentViewedOrders = useMemo(
    () => (prefs.recentlyViewed || []).map((x) => orderById.get(x.orderId)).filter(Boolean),
    [prefs.recentlyViewed, orderById]
  );

  const recommendations = useMemo(() => {
    if (!orders.length) return [];
    const base = hasAlertsConfigured ? orders.filter(matchesAlerts) : orders;
    return base.filter((o) => !readSet.has(o.id)).slice(0, 3);
  }, [orders, hasAlertsConfigured, matchesAlerts, readSet]);

  const counts = useMemo(() => {
    const saved = orders.filter((o) => savedSet.has(o.id)).length;
    const unread = orders.filter((o) => !readSet.has(o.id)).length;
    const alerts = hasAlertsConfigured ? orders.filter(matchesAlerts).length : 0;
    return {
      all: orders.length,
      saved,
      unread,
      alerts,
      recent: recentViewedOrders.length,
      reports: myFeedback.length,
    };
  }, [orders, savedSet, readSet, hasAlertsConfigured, matchesAlerts, recentViewedOrders.length, myFeedback.length]);

  const filtered = useMemo(() => {
    const query = q.trim().toLowerCase();
    const folderIds =
      tab === 'saved' && activeFolder !== 'ALL' ? new Set(prefs.bookmarkFolders?.[activeFolder] || []) : null;

    const list = orders.filter((o) => {
      if (tab === 'saved') {
        if (folderIds) {
          if (!folderIds.has(o.id)) return false;
        } else if (!savedSet.has(o.id)) {
          return false;
        }
      }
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
      if (sortBy === 'number') return String(a.number || '').localeCompare(String(b.number || ''));
      if (sortBy === 'languages') return Object.keys(b.versions || {}).length - Object.keys(a.versions || {}).length;
      return String(b.publishedAt || '').localeCompare(String(a.publishedAt || ''));
    });
  }, [orders, tab, activeFolder, prefs.bookmarkFolders, savedSet, readSet, matchesAlerts, stateCode, category, q, sortBy]);

  const hasActiveFilters = Boolean(q.trim() || stateCode !== 'ALL' || category !== 'All');
  const textStyle = FONT_SCALE_STYLES[prefs.fontScale] || FONT_SCALE_STYLES.md;

  return (
    <PublicLayout>
      <section className="public-hero no-print" style={{ padding: '1.85rem 1.25rem' }}>
        <div className="public-hero-inner">
          <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-end', gap: '1rem' }}>
            <div>
              <div className="row" style={{ gap: '0.5rem', marginBottom: '0.45rem' }}>
                <RoleBadge role={initialUser.role} />
                <span className="badge success">
                  <span className="live green" style={{ marginRight: 2 }} />
                  Verified Citizen Workspace
                </span>
              </div>
              <h1 style={{ margin: 0, fontSize: 'clamp(1.65rem, 3vw, 2.25rem)' }}>
                Welcome, {initialUser.name}
              </h1>
              <p className="mut" style={{ margin: '0.35rem 0 0' }}>
                Manage saved collections, state &amp; department alerts, reading history, notifications, and document feedback.
              </p>
            </div>

            <div className="row" style={{ gap: '0.65rem', flexWrap: 'wrap' }}>
              <Link href="/citizen/assistant" className="card card-hover" style={{ padding: '0.65rem 0.95rem', minWidth: 150, textAlign: 'left', borderLeft: '4px solid var(--brand-solid)' }}>
                <div className="mut" style={{ fontSize: '0.73rem' }}>AI Document Assistant</div>
                <div style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--brand-solid)', display: 'flex', alignItems: 'center', gap: 5, marginTop: 4 }}>
                  <MessageSquareIcon size={15} /> Ask Questions
                </div>
              </Link>
              <button type="button" className="card card-hover" onClick={() => setTab('all')} style={{ padding: '0.65rem 0.95rem', minWidth: 112, textAlign: 'left', cursor: 'pointer' }}>
                <div className="mut" style={{ fontSize: '0.73rem' }}>Published</div>
                <div className="num" style={{ fontSize: '1.4rem', fontWeight: 700, color: 'var(--navy)' }}>{counts.all}</div>
              </button>
              <button type="button" className="card card-hover" onClick={() => setTab('saved')} style={{ padding: '0.65rem 0.95rem', minWidth: 112, textAlign: 'left', cursor: 'pointer' }}>
                <div className="mut" style={{ fontSize: '0.73rem' }}>Saved</div>
                <div className="num" style={{ fontSize: '1.4rem', fontWeight: 700, color: 'var(--navy)' }}>{counts.saved}</div>
              </button>
              <button type="button" className="card card-hover" onClick={() => setTab('unread')} style={{ padding: '0.65rem 0.95rem', minWidth: 112, textAlign: 'left', cursor: 'pointer' }}>
                <div className="mut" style={{ fontSize: '0.73rem' }}>Unread</div>
                <div className="num" style={{ fontSize: '1.4rem', fontWeight: 700, color: counts.unread ? 'var(--grn)' : 'var(--navy)' }}>{counts.unread}</div>
              </button>
              <button type="button" className="card card-hover" onClick={() => setShowNotifyDrawer((v) => !v)} style={{ padding: '0.65rem 0.95rem', minWidth: 125, textAlign: 'left', cursor: 'pointer' }}>
                <div className="mut" style={{ fontSize: '0.73rem' }}>Notices</div>
                <div className="num" style={{ fontSize: '1.4rem', fontWeight: 700, color: unreadNoticesCount ? 'var(--saffron)' : 'var(--navy)' }}>
                  {unreadNoticesCount} unread
                </div>
              </button>
            </div>
          </div>
        </div>
      </section>

      <main className="public-container">
        {/* Personalized Recommendations Strip */}
        {recommendations.length > 0 && tab === 'all' && !hasActiveFilters && (
          <section className="card no-print" style={{ marginBottom: '1.1rem', borderLeft: '4px solid var(--grn)' }}>
            <div className="row" style={{ justifyContent: 'space-between', marginBottom: '0.5rem' }}>
              <strong style={{ color: 'var(--navy)', fontSize: '0.94rem' }}>
                {hasAlertsConfigured ? 'Recommended Based on Your Followed States & Categories' : 'Unread & Newly Published For You'}
              </strong>
              <Link href="/orders" className="btn ghost sm">
                Full Directory <ArrowRightIcon size={13} />
              </Link>
            </div>
            <div style={{ display: 'grid', gap: '0.65rem', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))' }}>
              {recommendations.map((rec) => {
                const { version } = getOrderVersion(rec, lang);
                return (
                  <Link key={rec.id} href={`/orders/${rec.id}`} className="card card-hover" style={{ padding: '0.75rem', background: 'var(--surface-muted)' }}>
                    <div className="row" style={{ justifyContent: 'space-between', marginBottom: 4 }}>
                      <CategoryBadge category={rec.category} />
                      <span className="mut num" style={{ fontSize: '0.73rem' }}>{rec.number}</span>
                    </div>
                    <div style={{ fontWeight: 700, fontSize: '0.88rem', color: 'var(--navy)' }}>{version?.title}</div>
                    <div className="mut" style={{ fontSize: '0.75rem', marginTop: 2 }}>{rec.department}</div>
                  </Link>
                );
              })}
            </div>
          </section>
        )}

        {/* View Switcher & Notification / Alert Toggles */}
        <div className="row no-print" style={{ justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.9rem', gap: '0.75rem' }}>
          <div className="chips" role="tablist" aria-label="Citizen dashboard views">
            <button type="button" role="tab" aria-selected={tab === 'all'} className={`btn sm ${tab === 'all' ? 'pri' : ''}`} onClick={() => setTab('all')}>
              All Orders ({counts.all})
            </button>
            <button type="button" role="tab" aria-selected={tab === 'alerts'} className={`btn sm ${tab === 'alerts' ? 'pri' : ''}`} onClick={() => setTab('alerts')}>
              My Alerts ({counts.alerts})
            </button>
            <button type="button" role="tab" aria-selected={tab === 'saved'} className={`btn sm ${tab === 'saved' ? 'pri' : ''}`} onClick={() => setTab('saved')}>
              <BookmarkIcon size={13} filled={tab === 'saved'} /> Saved ({counts.saved})
            </button>
            <button type="button" role="tab" aria-selected={tab === 'unread'} className={`btn sm ${tab === 'unread' ? 'pri' : ''}`} onClick={() => setTab('unread')}>
              Unread ({counts.unread})
            </button>
            <button type="button" role="tab" aria-selected={tab === 'recent'} className={`btn sm ${tab === 'recent' ? 'pri' : ''}`} onClick={() => setTab('recent')}>
              <ClockIcon size={13} /> Activity ({counts.recent})
            </button>
            <button type="button" role="tab" aria-selected={tab === 'reports'} className={`btn sm ${tab === 'reports' ? 'pri' : ''}`} onClick={() => setTab('reports')}>
              <MessageSquareIcon size={13} /> My Reports ({counts.reports})
            </button>
          </div>

          <div className="row" style={{ gap: '0.5rem' }}>
            {counts.unread > 0 && (
              <button type="button" className="btn sm" onClick={markAllRead}>
                <CheckIcon size={13} /> Mark all read
              </button>
            )}
            <button type="button" className={`btn sm ${showNotifyDrawer ? 'pri' : ''}`} onClick={() => setShowNotifyDrawer((v) => !v)}>
              <BellIcon size={13} /> Notifications {unreadNoticesCount ? `(${unreadNoticesCount})` : ''}
            </button>
            <button type="button" className={`btn sm ${showPrefsDrawer ? 'pri' : ''}`} onClick={() => setShowPrefsDrawer((v) => !v)}>
              <SlidersIcon size={13} /> Customize Alerts
            </button>
          </div>
        </div>

        {/* Notification Centre Drawer */}
        {showNotifyDrawer && (
          <div className="card no-print" style={{ marginBottom: '1rem', borderLeft: '4px solid var(--saffron)' }}>
            <div className="row" style={{ justifyContent: 'space-between', marginBottom: '0.6rem' }}>
              <strong style={{ color: 'var(--navy)' }}>Notification Centre ({announcements.length})</strong>
              <div className="row" style={{ gap: '0.45rem' }}>
                {unreadNoticesCount > 0 && (
                  <button type="button" className="btn sm" onClick={markNotificationsRead}>Mark notices read</button>
                )}
                <button type="button" className="btn ghost sm" onClick={() => setShowNotifyDrawer(false)}>Close</button>
              </div>
            </div>
            {!announcements.length ? (
              <p className="mut" style={{ margin: 0 }}>No public portal announcements right now. Alert-matched circulars appear under My Alerts.</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
                {announcements.map((a) => {
                  const isUnreadNotice = !readNoticeSet.has(a.id);
                  return (
                    <div key={a.id} className="card" style={{ padding: '0.75rem', background: isUnreadNotice ? 'var(--navy-tint)' : 'var(--surface-muted)' }}>
                      <div className="row" style={{ justifyContent: 'space-between', marginBottom: 4 }}>
                        <span className="row" style={{ gap: 6 }}>
                          <span className={`badge ${a.level === 'urgent' ? 'danger' : 'info'}`}>{a.level || 'Notice'}</span>
                          {isUnreadNotice && <span className="badge success">Unread</span>}
                        </span>
                        <span className="mut num" style={{ fontSize: '0.74rem' }}>{fmt(a.publishedAt)}</span>
                      </div>
                      <div style={{ fontWeight: 700, fontSize: '0.9rem', color: 'var(--navy)' }}>{a.title}</div>
                      <p className="mut" style={{ margin: '0.2rem 0 0', fontSize: '0.83rem' }}>{a.body}</p>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Alerts & Reading Personalization Drawer */}
        {showPrefsDrawer && (
          <div className="card no-print" style={{ marginBottom: '1rem', borderLeft: '4px solid var(--brand-solid)' }}>
            <div className="row" style={{ justifyContent: 'space-between', marginBottom: '0.65rem' }}>
              <div>
                <div style={{ fontWeight: 700, fontSize: '0.98rem', color: 'var(--navy)' }}>
                  Personalize Alerts, Language &amp; Notification Preferences
                </div>
                <div className="mut" style={{ fontSize: '0.8rem' }}>
                  Stored securely in your MongoDB citizen profile (`users.citizenPrefs`).
                </div>
              </div>
              {prefsSaving && <span className="badge info">Saving…</span>}
            </div>

            <div style={{ display: 'grid', gap: '1rem', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))' }}>
              <div>
                <div style={{ fontWeight: 600, fontSize: '0.82rem', marginBottom: '0.4rem' }}>
                  Follow States ({prefs.followedStates.length} selected)
                </div>
                <div className="chips">
                  {STATES.map((s) => {
                    const active = prefs.followedStates.includes(s.code);
                    return (
                      <button key={s.code} type="button" className={`btn sm ${active ? 'pri' : ''}`} onClick={() => toggleFollowedState(s.code)}>
                        {s.code} · {s.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div style={{ fontWeight: 600, fontSize: '0.82rem', marginBottom: '0.4rem' }}>
                  Follow Categories ({prefs.followedCategories.length} selected)
                </div>
                <div className="chips" style={{ marginBottom: '0.85rem' }}>
                  {CATEGORIES.map((c) => {
                    const active = prefs.followedCategories.includes(c);
                    return (
                      <button key={c} type="button" className={`btn sm ${active ? 'pri' : ''}`} onClick={() => toggleFollowedCategory(c)}>
                        {c}
                      </button>
                    );
                  })}
                </div>

                <div style={{ fontWeight: 600, fontSize: '0.82rem', marginBottom: '0.4rem' }}>Reading Text Size</div>
                <div className="chips" style={{ marginBottom: '0.85rem' }}>
                  {[
                    { id: 'sm', label: 'Compact (A-)' },
                    { id: 'md', label: 'Comfortable (A)' },
                    { id: 'lg', label: 'Large (A+)' },
                  ].map((opt) => (
                    <button key={opt.id} type="button" className={`btn sm ${prefs.fontScale === opt.id ? 'pri' : ''}`} onClick={() => savePrefsPatch({ fontScale: opt.id })}>
                      {opt.label}
                    </button>
                  ))}
                </div>

                <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', margin: 0, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={Boolean(prefs.emailNotifications)}
                    onChange={(e) => savePrefsPatch({ emailNotifications: e.target.checked })}
                  />
                  <span>
                    Enable email alerts for followed states{' '}
                    <span className="mut" style={{ fontWeight: 400, fontSize: '0.76rem' }}>
                      ({prefs.emailIntegrationConfigured ? 'SMTP active' : 'saved preference; SMTP delivery not configured'})
                    </span>
                  </span>
                </label>
              </div>
            </div>
          </div>
        )}

        {/* Saved Folders Sub-Bar */}
        {tab === 'saved' && (
          <div className="card no-print" style={{ marginBottom: '1rem' }}>
            <div className="row" style={{ justifyContent: 'space-between', gap: '0.75rem' }}>
              <div className="chips">
                <button type="button" className={`chip ${activeFolder === 'ALL' ? 'on' : ''}`} onClick={() => setActiveFolder('ALL')}>
                  All Saved ({counts.saved})
                </button>
                {folderNames.map((fn) => (
                  <button key={fn} type="button" className={`chip ${activeFolder === fn ? 'on' : ''}`} onClick={() => setActiveFolder(fn)}>
                    <FolderIcon size={12} /> {fn} ({(prefs.bookmarkFolders[fn] || []).length})
                  </button>
                ))}
              </div>
              <form onSubmit={createFolder} className="row" style={{ gap: '0.4rem', flexWrap: 'nowrap' }}>
                <input
                  value={newFolderName}
                  onChange={(e) => setNewFolderName(e.target.value)}
                  placeholder="New folder name…"
                  aria-label="New bookmark folder name"
                  style={{ width: 170, padding: '0.32rem 0.6rem', fontSize: '0.82rem' }}
                />
                <button type="submit" className="btn sm">
                  <PlusIcon size={13} /> Add Folder
                </button>
              </form>
            </div>
          </div>
        )}

        {/* Recent Activity & Search History Tab */}
        {tab === 'recent' ? (
          <div className="split" style={{ alignItems: 'start' }}>
            <div className="card">
              <h3 style={{ color: 'var(--navy)', marginTop: 0 }}>Recently Viewed Orders ({recentViewedOrders.length})</h3>
              {!recentViewedOrders.length ? (
                <p className="mut">Expand or open any published order to record it in your reading history.</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                  {recentViewedOrders.slice(0, 12).map((o) => (
                    <Link key={o.id} href={`/orders/${o.id}`} className="card card-hover" style={{ padding: '0.7rem', background: 'var(--surface-muted)' }}>
                      <div className="row" style={{ justifyContent: 'space-between' }}>
                        <strong className="num" style={{ fontSize: '0.82rem' }}>{o.number}</strong>
                        <CategoryBadge category={o.category} />
                      </div>
                      <div style={{ fontWeight: 600, color: 'var(--navy)', marginTop: 3 }}>
                        {getOrderVersion(o, lang).version?.title}
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div className="card">
                <h3 style={{ color: 'var(--navy)', marginTop: 0 }}>Recently Downloaded ({(prefs.recentlyDownloaded || []).length})</h3>
                {!prefs.recentlyDownloaded?.length ? (
                  <p className="mut">Files or translated TXT documents you download appear here.</p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                    {prefs.recentlyDownloaded.slice(0, 10).map((d, idx) => {
                      const o = orderById.get(d.orderId);
                      return (
                        <div key={`${d.orderId}-${d.format}-${idx}`} className="row" style={{ justifyContent: 'space-between', fontSize: '0.84rem', paddingBottom: 6, borderBottom: '1px solid var(--line)' }}>
                          <Link href={`/orders/${d.orderId}`} style={{ fontWeight: 600, color: 'var(--navy)' }}>
                            {o ? o.number : d.orderId} ({d.format.toUpperCase()})
                          </Link>
                          <span className="mut num" style={{ fontSize: '0.75rem' }}>{fmt(d.at)}</span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="card">
                <div className="row" style={{ justifyContent: 'space-between', marginBottom: '0.5rem' }}>
                  <h3 style={{ color: 'var(--navy)', margin: 0 }}>Recent Searches ({(prefs.searchHistory || []).length})</h3>
                  {prefs.searchHistory?.length > 0 && (
                    <button type="button" className="btn ghost sm" onClick={clearSearchHistory}>Clear</button>
                  )}
                </div>
                {!prefs.searchHistory?.length ? (
                  <p className="mut" style={{ margin: 0 }}>Your saved searches from Global Search &amp; Dashboard appear here.</p>
                ) : (
                  <div className="chips">
                    {prefs.searchHistory.map((h) => (
                      <button key={h.query} type="button" className="chip" onClick={() => { setQ(h.query); setTab('all'); }}>
                        {h.query}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        ) : tab === 'reports' ? (
          <div className="card">
            <h3 style={{ color: 'var(--navy)', marginTop: 0 }}>My Submitted Translation &amp; Document Reports ({myFeedback.length})</h3>
            {!myFeedback.length ? (
              <p className="mut">No reports submitted yet. You can flag translation, broken link, or accessibility issues from any order.</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                {myFeedback.map((fb) => (
                  <div key={fb.id} className="card" style={{ background: 'var(--surface-muted)' }}>
                    <div className="row" style={{ justifyContent: 'space-between', marginBottom: 4 }}>
                      <div className="row" style={{ gap: 6 }}>
                        <strong className="num">{fb.orderNumber}</strong>
                        <span className="badge neutral">{fb.issueType.replace(/_/g, ' ')}</span>
                        {fb.lang && <span className="badge">{LANGS[fb.lang] || fb.lang}</span>}
                      </div>
                      <StatusBadge status={fb.status} />
                    </div>
                    <p style={{ margin: '0.25rem 0', fontSize: '0.88rem' }}>{fb.details}</p>
                    <div className="mut" style={{ fontSize: '0.76rem' }}>Submitted {fmt(fb.createdAt)}</div>
                    {fb.adminNotes && (
                      <div style={{ marginTop: '0.5rem', paddingTop: '0.45rem', borderTop: '1px solid var(--line)', fontSize: '0.84rem' }}>
                        <strong>Admin Review Note:</strong> {fb.adminNotes}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <>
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
                      onBlur={saveSearchQuery}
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
                  <button type="button" className="btn ghost sm" onClick={() => { setQ(''); setStateCode('ALL'); setCategory('All'); }}>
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
                    ? 'No saved orders in this view'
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
                    ? 'Bookmark orders or assign them to folders for quick reference.'
                    : tab === 'alerts' && !hasAlertsConfigured
                      ? 'Choose states or categories in Customize Alerts to build a personalized feed.'
                      : 'Verified government orders will appear here the moment they are published.'
                }
                action={
                  tab === 'alerts' && !hasAlertsConfigured ? (
                    <button type="button" className="btn pri" onClick={() => setShowPrefsDrawer(true)}>
                      <SlidersIcon size={14} /> Choose States &amp; Topics
                    </button>
                  ) : tab !== 'all' ? (
                    <button type="button" className="btn" onClick={() => setTab('all')}>Browse All Published Orders</button>
                  ) : (
                    <Link href="/orders" className="btn">Open Orders Directory</Link>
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
                        if (e.currentTarget.open) {
                          markViewedAndRead(o.id);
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
                              <div className="mut num" style={{ fontSize: '0.79rem' }}>Published {fmt(o.publishedAt)}</div>
                              {o.effectiveDate && <div className="mut num" style={{ fontSize: '0.74rem' }}>Effective {fmt(o.effectiveDate)}</div>}
                            </div>
                            <button
                              type="button"
                              className={`btn sm ${isSaved ? 'pri' : ''}`}
                              onClick={(ev) => toggleBookmark(ev, o.id)}
                              aria-label={isSaved ? `Remove ${o.number} from saved` : `Save ${o.number}`}
                            >
                              <BookmarkIcon size={14} filled={isSaved} />
                              <span>{isSaved ? 'Saved' : 'Save'}</span>
                            </button>
                          </div>
                        </div>
                      </summary>

                      <div style={{ marginTop: '0.9rem', paddingTop: '0.9rem', borderTop: '1px solid var(--line)' }}>
                        {o.description && <p className="mut" style={{ margin: '0 0 0.7rem' }}>{o.description}</p>}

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
                              <button type="button" className={`btn sm ${isComparing ? 'pri' : ''}`} onClick={() => setCompareIds((prev) => ({ ...prev, [o.id]: !prev[o.id] }))}>
                                <ColumnsIcon size={13} /> {isComparing ? 'Single View' : 'Compare Bilingual'}
                              </button>
                            )}
                            <button type="button" className={`btn sm ${speakingId === o.id ? 'danger' : ''}`} onClick={() => toggleSpeech(o, version, resolvedLang)}>
                              <VolumeIcon size={13} /> {speakingId === o.id ? 'Stop Audio' : 'Listen'}
                            </button>
                            <Link href={`/orders/${o.id}`} className="btn pri sm">
                              Full Verification Page <ArrowRightIcon size={12} />
                            </Link>
                          </div>
                        </div>

                        {!isExact && (
                          <div className="badge warning" style={{ marginBottom: '0.75rem' }}>
                            Not yet available in {LANGS[activeLang]} — displaying verified {LANGS[resolvedLang] || resolvedLang} text.
                          </div>
                        )}

                        {isComparing ? (
                          <div style={{ display: 'grid', gap: '0.9rem', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))' }}>
                            <div className="card" style={{ background: 'var(--surface-muted)', padding: '0.95rem' }}>
                              <div className="mut" style={{ fontSize: '0.75rem', fontWeight: 700, marginBottom: '0.35rem' }}>{LANGS[resolvedLang] || resolvedLang}</div>
                              <div className="serif" style={{ fontWeight: 700, marginBottom: '0.45rem', color: 'var(--navy)' }} dir={isRtl ? 'rtl' : 'ltr'}>{version?.title}</div>
                              <p className="body" style={{ ...textStyle, margin: 0, whiteSpace: 'pre-wrap' }} dir={isRtl ? 'rtl' : 'ltr'}>{version?.text}</p>
                            </div>

                            <div className="card" style={{ background: 'var(--surface-muted)', padding: '0.95rem' }}>
                              <div className="mut" style={{ fontSize: '0.75rem', fontWeight: 700, marginBottom: '0.35rem' }}>Reference · {LANGS[compareTargetLang] || compareTargetLang}</div>
                              <div className="serif" style={{ fontWeight: 700, marginBottom: '0.45rem', color: 'var(--navy)' }} dir={RTL.includes(compareTargetLang) ? 'rtl' : 'ltr'}>{compareVersion?.title}</div>
                              <p className="body" style={{ ...textStyle, margin: 0, whiteSpace: 'pre-wrap' }} dir={RTL.includes(compareTargetLang) ? 'rtl' : 'ltr'}>{compareVersion?.text}</p>
                            </div>
                          </div>
                        ) : (
                          <p className="body" style={{ ...textStyle, whiteSpace: 'pre-wrap' }} dir={isRtl ? 'rtl' : 'ltr'}>{version?.text}</p>
                        )}

                        <div className="row no-print" style={{ justifyContent: 'space-between', marginTop: '1rem', paddingTop: '0.85rem', borderTop: '1px solid var(--line)', gap: '0.75rem' }}>
                          <div className="chips">
                            {(o.states || []).map((c) => (
                              <Link key={c} className="badge" href={`/state/${c}`}>
                                {STATES.find((s) => s.code === c)?.name || c}
                              </Link>
                            ))}
                            {folderNames.length > 0 && (
                              <select
                                aria-label={`Assign ${o.number} to bookmark folder`}
                                value=""
                                onChange={(e) => assignOrderToFolder(o.id, e.target.value)}
                                style={{ width: 'auto', padding: '0.2rem 0.5rem', fontSize: '0.76rem' }}
                              >
                                <option value="">+ Add / Remove Folder…</option>
                                {folderNames.map((fn) => {
                                  const inFolder = (prefs.bookmarkFolders?.[fn] || []).includes(o.id);
                                  return (
                                    <option key={fn} value={fn}>
                                      {inFolder ? `✓ ${fn} (click to remove)` : fn}
                                    </option>
                                  );
                                })}
                              </select>
                            )}
                          </div>

                          <div className="row" style={{ gap: '0.45rem', flexWrap: 'wrap' }}>
                            <button type="button" className="btn sm" onClick={() => copyCitation(o, version)}>
                              <CopyIcon size={13} /> Copy Citation
                            </button>
                            <button type="button" className="btn sm" onClick={() => shareOrder(o, version)}>
                              <ShareIcon size={13} /> Share
                            </button>
                            <button
                              type="button"
                              className="btn sm"
                              onClick={() => {
                                downloadOrderText(o, version, resolvedLang);
                                recordDownload(o.id, `txt-${resolvedLang}`);
                              }}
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
                                  onClick={() => recordDownload(o.id, 'inline-preview')}
                                >
                                  <EyeIcon size={13} /> Preview
                                </a>
                                <a
                                  href={`/api/public/${o.id}/file?disposition=attachment`}
                                  className="btn sm"
                                  onClick={() => recordDownload(o.id, o.file.ext || 'file')}
                                >
                                  <DownloadIcon size={13} /> Original ({o.file.ext?.toUpperCase()})
                                </a>
                              </>
                            )}
                            <button type="button" className="btn sm" onClick={() => window.print()}>
                              <PrinterIcon size={13} /> Print
                            </button>
                            <button
                              type="button"
                              className="btn ghost sm"
                              onClick={() => {
                                setFbTarget(o);
                                setFbErr('');
                              }}
                            >
                              <MessageSquareIcon size={13} /> Report Issue
                            </button>
                          </div>
                        </div>
                      </div>
                    </details>
                  );
                })}
              </div>
            )}
          </>
        )}
      </main>

      {/* Citizen Feedback Modal */}
      {fbTarget && (
        <div className="modal-backdrop no-print" onClick={() => !fbBusy && setFbTarget(null)}>
          <div className="modal-card" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0, color: 'var(--navy)' }}>Report Issue · {fbTarget.number}</h3>
            <p className="mut" style={{ marginTop: 0, fontSize: '0.84rem' }}>
              Submitted reports are reviewed by authorized administrators and never alter official published documents directly.
            </p>
            {fbErr && (
              <div style={{ marginBottom: '0.75rem' }}>
                <AlertBanner variant="error" message={fbErr} />
              </div>
            )}
            <form onSubmit={submitFeedback}>
              <label htmlFor="cd-fb-type" style={{ marginTop: 0 }}>Issue Type</label>
              <select id="cd-fb-type" value={fbType} onChange={(e) => setFbType(e.target.value)}>
                <option value="incorrect_translation">Incorrect Translation</option>
                <option value="inaccessible_document">Inaccessible Document</option>
                <option value="broken_download">Broken Download Link</option>
                <option value="general_feedback">General Feedback</option>
              </select>

              <label htmlFor="cd-fb-details">Details</label>
              <textarea
                id="cd-fb-details"
                required
                style={{ minHeight: 110 }}
                value={fbDetails}
                onChange={(e) => setFbDetails(e.target.value)}
                placeholder="Describe the section, language, or download issue (min 10 chars)…"
              />

              <div className="row" style={{ justifyContent: 'flex-end', marginTop: '1rem', gap: '0.5rem' }}>
                <button type="button" className="btn ghost" disabled={fbBusy} onClick={() => setFbTarget(null)}>
                  Cancel
                </button>
                <button type="submit" className="btn pri" disabled={fbBusy}>
                  {fbBusy ? 'Submitting…' : 'Submit Report'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </PublicLayout>
  );
}
