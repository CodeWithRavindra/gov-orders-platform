'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { CATEGORIES, LANGS, RTL, STATES, fmt } from '@/lib/constants';
import { ROLES } from '@/lib/rbac';
import { useLanguage } from '@/components/providers/LanguageProvider';
import { PublicLayout } from '@/components/portal/PublicLayout';
import { CategoryBadge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { CardGridSkeleton } from '@/components/ui/Skeleton';
import { useToast } from '@/components/ui/ToastProvider';
import {
  ArrowRightIcon,
  BellIcon,
  BuildingIcon,
  CheckCircleIcon,
  DashboardIcon,
  DownloadIcon,
  FileTextIcon,
  GlobeIcon,
  LogInIcon,
  MapPinIcon,
  SearchIcon,
  ShieldIcon,
} from '@/components/ui/Icons';

export default function Home() {
  const router = useRouter();
  const { lang } = useLanguage();
  const [user, setUser] = useState(null);
  const [orders, setOrders] = useState([]);
  const [stats, setStats] = useState(null);
  const [announcements, setAnnouncements] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const { toast } = useToast();

  const load = useCallback(async () => {
    try {
      setError('');
      const [pubRes, authRes, statsRes, annRes] = await Promise.all([
        fetch('/api/public'),
        fetch('/api/auth'),
        fetch('/api/public/stats'),
        fetch('/api/public/announcements'),
      ]);
      if (!pubRes.ok) throw new Error('Failed to fetch published orders.');
      const data = await pubRes.json();
      setOrders(Array.isArray(data) ? data : []);
      if (authRes.ok) {
        const a = await authRes.json();
        setUser(a.user || null);
      }
      if (statsRes.ok) {
        setStats(await statsRes.json());
      }
      if (annRes.ok) {
        const annData = await annRes.json();
        setAnnouncements(Array.isArray(annData?.announcements) ? annData.announcements : []);
      }
    } catch (e) {
      setError(e.message || 'Unable to load public orders.');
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
    return () => es.close();
  }, [load, toast]);

  const filteredStates = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return STATES;
    return STATES.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.code.toLowerCase().includes(q) ||
        s.langs.some((l) => (LANGS[l] || '').toLowerCase().includes(q))
    );
  }, [search]);

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((o) => {
      if (category !== 'All' && o.category !== category) return false;
      if (!q) return true;
      return (
        o.number.toLowerCase().includes(q) ||
        o.department.toLowerCase().includes(q) ||
        Object.values(o.versions || {}).some((v) => `${v.title} ${v.text}`.toLowerCase().includes(q))
      );
    });
  }, [orders, search, category]);

  const dashHref = user?.role === ROLES.CITIZEN ? '/citizen' : '/dashboard';
  const activeCategories = stats?.categories?.length ? stats.categories : CATEGORIES;

  const submitGlobalSearch = (e) => {
    e.preventDefault();
    router.push(search.trim() ? `/search?q=${encodeURIComponent(search.trim())}` : '/search');
  };

  return (
    <PublicLayout>
      {/* Official Hero Portal Banner */}
      <section className="public-hero">
        <div className="public-hero-inner">
          <div className="row" style={{ marginBottom: '0.85rem' }}>
            <span className="badge navy-solid">
              <span className="live green" style={{ marginRight: '0.2rem' }} />
              Multilingual Government Orders &amp; Circulars
            </span>
            <span className="badge neutral">13 Official Unicode Languages</span>
            <span className="badge neutral">Live Public Gazette</span>
          </div>

          <div className="split-wide" style={{ alignItems: 'center', gap: '2rem' }}>
            <div>
              <h1>Verified government orders in the language you read.</h1>
              <p className="mut" style={{ maxWidth: 600, fontSize: '1rem', marginTop: '0.75rem' }}>
                A unified digital public information portal where departments upload circulars, language reviewers
                verify translations, and verified orders are published in regional languages across states.
              </p>

              <div className="row" style={{ marginTop: '1.35rem', gap: '0.65rem' }}>
                {user ? (
                  <Link href={dashHref} className="btn pri lg">
                    <DashboardIcon size={17} /> Open My Dashboard
                  </Link>
                ) : (
                  <>
                    <Link href="/login?portal=user" className="btn pri lg">
                      <LogInIcon size={17} /> Citizen Sign In
                    </Link>
                    <Link href="/login?portal=admin" className="btn lg">
                      <ShieldIcon size={16} /> Staff Portal
                    </Link>
                  </>
                )}
                <Link href="/orders" className="btn ghost lg">
                  Browse All Orders <ArrowRightIcon size={15} />
                </Link>
              </div>
            </div>

            <form
              onSubmit={submitGlobalSearch}
              className="card"
              style={{ background: 'var(--surface)', padding: '1.25rem 1.35rem', boxShadow: 'var(--shadow-sm)' }}
            >
              <label htmlFor="citizen-search" style={{ marginTop: 0 }}>
                Search government orders, circulars, or states
              </label>
              <div className="row" style={{ gap: '0.5rem', flexWrap: 'nowrap' }}>
                <div style={{ position: 'relative', flex: 1 }}>
                  <SearchIcon
                    size={16}
                    style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)', color: 'var(--mut)' }}
                  />
                  <input
                    id="citizen-search"
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Order #, Delhi, Health, Tamil…"
                    style={{ paddingLeft: '2.15rem' }}
                  />
                </div>
                <button type="submit" className="btn pri">Search</button>
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
                  gap: '0.5rem',
                  marginTop: '1rem',
                  paddingTop: '0.85rem',
                  borderTop: '1px solid var(--line)',
                }}
              >
                <div>
                  <div className="num" style={{ fontWeight: 700, fontSize: '1.15rem', color: 'var(--navy)' }}>
                    {stats?.publishedCount ?? orders.length}
                  </div>
                  <div className="mut" style={{ fontSize: '0.73rem' }}>Published</div>
                </div>
                <div>
                  <div className="num" style={{ fontWeight: 700, fontSize: '1.15rem', color: 'var(--navy)' }}>
                    {stats?.statesCount ?? STATES.length}
                  </div>
                  <div className="mut" style={{ fontSize: '0.73rem' }}>State Portals</div>
                </div>
                <div>
                  <div className="num" style={{ fontWeight: 700, fontSize: '1.15rem', color: 'var(--navy)' }}>
                    {stats?.departmentsCount ?? '—'}
                  </div>
                  <div className="mut" style={{ fontSize: '0.73rem' }}>Departments</div>
                </div>
                <div>
                  <div className="num" style={{ fontWeight: 700, fontSize: '1.15rem', color: 'var(--grn)' }}>
                    {stats?.supportedLanguagesCount ?? Object.keys(LANGS).length}
                  </div>
                  <div className="mut" style={{ fontSize: '0.73rem' }}>Languages</div>
                </div>
              </div>
            </form>
          </div>
        </div>
      </section>

      <main className="public-container">
        {/* Important Announcements Section */}
        <section style={{ marginBottom: '2.25rem' }}>
          <div className="row" style={{ justifyContent: 'space-between', marginBottom: '0.75rem' }}>
            <h2 style={{ margin: 0, fontSize: '1.2rem', display: 'flex', alignItems: 'center', gap: 8 }}>
              <BellIcon size={18} style={{ color: 'var(--saffron)' }} />
              Important Announcements &amp; Public Notices
            </h2>
            <Link href="/notifications" className="btn ghost sm">
              View All Notifications <ArrowRightIcon size={14} />
            </Link>
          </div>

          {announcements.length > 0 ? (
            <div className="split">
              {announcements.slice(0, 4).map((a) => (
                <div key={a.id} className="card" style={{ borderLeft: '4px solid var(--saffron)' }}>
                  <div className="row" style={{ justifyContent: 'space-between', marginBottom: '0.25rem' }}>
                    <span className={`badge ${a.level === 'urgent' ? 'danger' : a.level === 'warning' ? 'warning' : 'info'}`}>
                      {a.level || 'Notice'}
                    </span>
                    <span className="mut num" style={{ fontSize: '0.76rem' }}>{fmt(a.publishedAt)}</span>
                  </div>
                  <h3 style={{ margin: '0.2rem 0', fontSize: '1rem', color: 'var(--navy)' }}>{a.title}</h3>
                  <p className="mut" style={{ margin: 0, fontSize: '0.86rem' }}>{a.body}</p>
                </div>
              ))}
            </div>
          ) : (
            <div className="card" style={{ borderLeft: '4px solid var(--brand-solid)', background: 'var(--surface-muted)' }}>
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <div>
                  <strong>Live Multilingual Publication Feed Active</strong>
                  <div className="mut" style={{ fontSize: '0.84rem' }}>
                    Verified orders published by departments appear automatically across state portals and citizen alert feeds.
                  </div>
                </div>
                <Link href="/notifications" className="btn sm">Latest Updates</Link>
              </div>
            </div>
          )}
        </section>

        {/* Browse by Category */}
        <section style={{ marginBottom: '2.4rem' }}>
          <div className="row" style={{ justifyContent: 'space-between', marginBottom: '0.75rem' }}>
            <div>
              <h2 style={{ margin: 0, fontSize: '1.25rem' }}>Browse by Document Category</h2>
              <p className="mut" style={{ margin: '0.15rem 0 0' }}>
                Explore circulars, resolutions, welfare notices, and policy documents
              </p>
            </div>
            <Link href="/categories" className="btn ghost sm">
              All Categories <ArrowRightIcon size={14} />
            </Link>
          </div>

          <div className="chips">
            {activeCategories.map((c) => {
              const count = stats?.categoryCounts?.[c] ?? 0;
              return (
                <Link
                  key={c}
                  href={`/orders?category=${encodeURIComponent(c)}`}
                  className="chip"
                  style={{ padding: '0.45rem 0.9rem' }}
                >
                  <span>{c}</span>
                  <span className="badge neutral num" style={{ padding: '0.05rem 0.4rem' }}>{count}</span>
                </Link>
              );
            })}
          </div>
        </section>

        {/* State Portals Directory */}
        <section id="states" style={{ marginBottom: '2.6rem' }}>
          <div className="row" style={{ justifyContent: 'space-between', marginBottom: '1rem' }}>
            <div>
              <h2 style={{ fontSize: '1.35rem', margin: 0 }}>State &amp; UT Gazette Portals</h2>
              <p className="mut" style={{ margin: '0.2rem 0 0' }}>
                Select a state portal to read verified government orders in official regional languages
              </p>
            </div>
            <Link href="/states" className="btn ghost sm">
              View All States <ArrowRightIcon size={14} />
            </Link>
          </div>

          <div className="state-grid">
            {filteredStates.map((s) => {
              const count = stats?.stateCounts?.[s.code] ?? orders.filter((o) => o.states.includes(s.code)).length;
              return (
                <Link className="state-card" key={s.code} href={`/state/${s.code}`}>
                  <div className="row" style={{ justifyContent: 'space-between' }}>
                    <span className="row" style={{ gap: '0.45rem' }}>
                      <MapPinIcon size={16} style={{ color: 'var(--gov-blue)' }} />
                      <strong style={{ fontSize: '1rem', color: 'var(--navy)' }}>{s.name}</strong>
                    </span>
                    <span className="badge neutral">{s.code}</span>
                  </div>
                  <div className="mut" style={{ fontSize: '0.82rem' }}>
                    {s.langs.map((l) => LANGS[l]).join(' · ')}
                  </div>
                  <div className="row" style={{ justifyContent: 'space-between', marginTop: 'auto', paddingTop: '0.35rem' }}>
                    <span className="num" style={{ fontSize: '0.82rem', fontWeight: 600, color: count ? 'var(--grn)' : 'var(--mut)' }}>
                      {count} published order{count === 1 ? '' : 's'}
                    </span>
                    <span style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--navy)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      Open portal <ArrowRightIcon size={13} />
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>

        {/* Recently Published Orders */}
        <section id="gazette" style={{ marginBottom: '2.5rem' }}>
          <div className="row" style={{ justifyContent: 'space-between', marginBottom: '1rem' }}>
            <div>
              <h2 style={{ fontSize: '1.35rem', margin: 0 }}>Recently Published Orders</h2>
              <p className="mut" style={{ margin: '0.2rem 0 0' }}>
                Verified documents approved by department and language reviewers
              </p>
            </div>
            <div className="chips">
              {['All', ...CATEGORIES.slice(0, 5)].map((c) => (
                <button
                  key={c}
                  type="button"
                  className={`chip ${category === c ? 'on' : ''}`}
                  onClick={() => setCategory(c)}
                >
                  {c}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <CardGridSkeleton count={4} />
          ) : error ? (
            <ErrorState title="Could not load public orders" message={error} onRetry={load} />
          ) : !filteredOrders.length ? (
            <EmptyState
              icon={<FileTextIcon size={22} />}
              title={orders.length ? 'No orders match this search or category' : 'No published orders yet'}
              description={
                orders.length
                  ? 'Clear your search query or choose All categories to view all published gazettes.'
                  : 'Authorized officials can upload orders in the Staff Dashboard; once approved by reviewers and published, they appear here.'
              }
              action={
                orders.length ? (
                  <button type="button" className="btn" onClick={() => { setSearch(''); setCategory('All'); }}>
                    Reset Filters
                  </button>
                ) : (
                  <Link href="/login?portal=admin" className="btn pri">Go to Staff Login</Link>
                )
              }
            />
          ) : (
            <div className="split">
              {filteredOrders.slice(0, 8).map((o) => {
                const v =
                  o.versions?.[lang] ||
                  o.versions?.en ||
                  o.versions?.[o.sourceLanguage] ||
                  Object.values(o.versions || {})[0];
                const isRtl = RTL.includes(lang) && Boolean(o.versions?.[lang]);
                return (
                  <div className="card card-hover" key={o.id} style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                    <div className="row" style={{ justifyContent: 'space-between' }}>
                      <span className="row" style={{ gap: '0.45rem' }}>
                        <CategoryBadge category={o.category} />
                        <span className="mut num" style={{ fontSize: '0.8rem', fontWeight: 700 }}>{o.number}</span>
                      </span>
                      <span className="badge published">
                        <CheckCircleIcon size={12} /> Verified
                      </span>
                    </div>

                    <Link href={`/orders/${o.id}`}>
                      <h3
                        className="serif"
                        style={{ margin: 0, fontSize: '1.08rem', color: 'var(--navy)' }}
                        dir={isRtl ? 'rtl' : 'ltr'}
                      >
                        {v?.title}
                      </h3>
                    </Link>

                    <div className="mut" style={{ fontSize: '0.82rem' }}>
                      {o.department} · Published {fmt(o.publishedAt)}
                    </div>

                    <p className="mut" style={{ margin: 0, fontSize: '0.86rem', lineHeight: 1.55 }} dir={isRtl ? 'rtl' : 'ltr'}>
                      {(o.description || v?.text || '').slice(0, 165)}
                      {(o.description || v?.text || '').length > 165 ? '…' : ''}
                    </p>

                    <div className="row" style={{ justifyContent: 'space-between', marginTop: 'auto', paddingTop: '0.65rem', borderTop: '1px solid var(--line)' }}>
                      <div className="chips">
                        {(o.states || []).slice(0, 4).map((c) => (
                          <Link key={c} href={`/state/${c}`} className="badge">{c}</Link>
                        ))}
                        <span className="mut" style={{ fontSize: '0.76rem' }}>
                          <GlobeIcon size={12} style={{ verticalAlign: -2, marginRight: 3 }} />
                          {Object.keys(o.versions || {}).length} langs
                        </span>
                      </div>
                      <div className="row" style={{ gap: '0.4rem' }}>
                        {o.file && (
                          <a href={`/api/public/${o.id}/file?disposition=attachment`} className="btn sm" aria-label={`Download original ${o.number}`}>
                            <DownloadIcon size={13} />
                          </a>
                        )}
                        <Link href={`/orders/${o.id}`} className="btn pri sm">
                          View Order <ArrowRightIcon size={13} />
                        </Link>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Citizen & Staff Portal Access Section */}
        <section className="split">
          <div className="card" style={{ borderTop: '3px solid var(--grn)' }}>
            <h3 style={{ color: 'var(--navy)', marginBottom: '0.35rem' }}>For Citizens &amp; Researchers</h3>
            <p className="mut" style={{ marginTop: 0 }}>
              Bookmark circulars into folders, configure state &amp; category alerts, read translations side-by-side, listen
              aloud in regional voices, and track enquiries.
            </p>
            <div className="row">
              <Link href="/login?portal=user" className="btn ok sm">Citizen Sign In</Link>
              <Link href="/orders" className="btn sm">Explore All Orders</Link>
              <Link href="/departments" className="btn ghost sm">
                <BuildingIcon size={14} /> Departments
              </Link>
            </div>
          </div>

          <div className="card" style={{ borderTop: '3px solid var(--saffron)' }}>
            <h3 style={{ color: 'var(--navy)', marginBottom: '0.35rem' }}>For Government Departments &amp; Reviewers</h3>
            <p className="mut" style={{ marginTop: 0 }}>
              Authorized officials and language reviewers manage uploads, OCR extraction, translation review, audit trails,
              and verified public gazette releases.
            </p>
            <div className="row">
              <Link href="/login?portal=admin" className="btn pri sm">Staff Sign In</Link>
              <Link href="/help" className="btn sm">Platform Guide</Link>
            </div>
          </div>
        </section>
      </main>
    </PublicLayout>
  );
}
