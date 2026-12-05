'use client';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { CATEGORIES, LANGS, STATES, fmt } from '@/lib/constants';
import { ROLES } from '@/lib/rbac';
import { PublicLayout } from '@/components/portal/PublicLayout';
import { CategoryBadge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { CardGridSkeleton } from '@/components/ui/Skeleton';
import { useToast } from '@/components/ui/ToastProvider';
import {
  ArrowRightIcon,
  CheckCircleIcon,
  DashboardIcon,
  FileTextIcon,
  GlobeIcon,
  LogInIcon,
  MapPinIcon,
  SearchIcon,
  ShieldIcon,
  UploadIcon,
} from '@/components/ui/Icons';

export default function Home() {
  const [user, setUser] = useState(null);
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const { toast } = useToast();

  const load = useCallback(async () => {
    try {
      setError('');
      const [pubRes, authRes] = await Promise.all([fetch('/api/public'), fetch('/api/auth')]);
      if (!pubRes.ok) throw new Error('Failed to fetch published orders.');
      const data = await pubRes.json();
      setOrders(Array.isArray(data) ? data : []);
      if (authRes.ok) {
        const a = await authRes.json();
        setUser(a.user || null);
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

  return (
    <PublicLayout>
      {/* Hero Landing Section */}
      <section className="public-hero">
        <div className="public-hero-inner">
          <div className="row" style={{ marginBottom: '0.9rem' }}>
            <span className="badge navy-solid">
              <span className="live green" style={{ marginRight: '0.2rem' }} />
              Official GovTech Publishing Platform
            </span>
            <span className="badge neutral">Multilingual Circulars &amp; State Gazettes</span>
          </div>

          <div className="split-wide" style={{ alignItems: 'center', gap: '2rem' }}>
            <div>
              <h1>Government orders in the language you read.</h1>
              <p className="mut" style={{ maxWidth: 590, fontSize: '1rem', marginTop: '0.75rem' }}>
                A unified enterprise portal where government departments upload official circulars, verify
                multilingual translations with language reviewers, and broadcast verified orders live to citizens
                across states.
              </p>

              <div className="row" style={{ marginTop: '1.35rem', gap: '0.7rem' }}>
                {user ? (
                  <Link href={dashHref} className="btn pri lg">
                    <DashboardIcon size={17} /> Go to Dashboard
                  </Link>
                ) : (
                  <>
                    <Link href="/login" className="btn pri lg">
                      <LogInIcon size={17} /> Login / Sign In
                    </Link>
                    <Link href="/signin" className="btn lg">
                      Official Sign In <ArrowRightIcon size={15} />
                    </Link>
                  </>
                )}
                <a href="#states" className="btn ghost lg">
                  Browse State Gazettes
                </a>
              </div>
            </div>

            <div className="card" style={{ background: '#fff', padding: '1.2rem 1.3rem', boxShadow: 'var(--shadow-sm)' }}>
              <label htmlFor="citizen-search" style={{ marginTop: 0 }}>
                Search state gazettes or published orders
              </label>
              <div style={{ position: 'relative' }}>
                <SearchIcon
                  size={16}
                  style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)', color: 'var(--mut)' }}
                />
                <input
                  id="citizen-search"
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Try Delhi, Tamil, 14/2026, Health…"
                  style={{ paddingLeft: '2.15rem' }}
                />
              </div>
              <div className="row" style={{ marginTop: '1rem', paddingTop: '0.85rem', borderTop: '1px solid var(--line)', justifyContent: 'space-between' }}>
                <div>
                  <div className="num" style={{ fontWeight: 700, fontSize: '1.2rem', color: 'var(--navy)' }}>
                    {orders.length}
                  </div>
                  <div className="mut" style={{ fontSize: '0.76rem' }}>Published orders</div>
                </div>
                <div>
                  <div className="num" style={{ fontWeight: 700, fontSize: '1.2rem', color: 'var(--navy)' }}>
                    {STATES.length}
                  </div>
                  <div className="mut" style={{ fontSize: '0.76rem' }}>State portals</div>
                </div>
                <div>
                  <div className="num" style={{ fontWeight: 700, fontSize: '1.2rem', color: 'var(--navy)' }}>
                    {Object.keys(LANGS).length}
                  </div>
                  <div className="mut" style={{ fontSize: '0.76rem' }}>Official languages</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <main className="public-container">
        {/* Platform Capabilities Overview */}
        <section style={{ marginBottom: '2.5rem' }}>
          <div className="row" style={{ justifyContent: 'space-between', marginBottom: '1rem' }}>
            <div>
              <h2 style={{ marginBottom: 2 }}>End-to-End Publishing Workflow</h2>
              <p className="mut" style={{ margin: 0 }}>
                Designed for Officials, Translation Reviewers, Super Administrators, and Citizens.
              </p>
            </div>
            {!user && (
              <Link href="/login" className="btn sm">
                Sign in to access your role dashboard <ArrowRightIcon size={14} />
              </Link>
            )}
          </div>

          <div className="kpi-grid" style={{ marginBottom: 0 }}>
            <div className="card">
              <div style={{ width: 34, height: 34, borderRadius: 8, background: 'var(--navy-tint)', color: 'var(--navy)', display: 'grid', placeItems: 'center', marginBottom: '0.6rem' }}>
                <UploadIcon size={17} />
              </div>
              <h3 style={{ fontSize: '0.98rem', marginBottom: '0.3rem' }}>1. Document Upload &amp; OCR</h3>
              <p className="mut" style={{ margin: 0, fontSize: '0.82rem' }}>
                Upload digital PDFs, scanned PDFs with automatic OCR, or DOCX files with SHA-256 deduplication.
              </p>
            </div>

            <div className="card">
              <div style={{ width: 34, height: 34, borderRadius: 8, background: 'var(--amber-soft)', color: 'var(--amber)', display: 'grid', placeItems: 'center', marginBottom: '0.6rem' }}>
                <GlobeIcon size={17} />
              </div>
              <h3 style={{ fontSize: '0.98rem', marginBottom: '0.3rem' }}>2. Multilingual Review</h3>
              <p className="mut" style={{ margin: 0, fontSize: '0.82rem' }}>
                Assigned language reviewers verify, edit, approve, or reject regional translations side by side.
              </p>
            </div>

            <div className="card">
              <div style={{ width: 34, height: 34, borderRadius: 8, background: 'var(--navy-tint)', color: 'var(--navy)', display: 'grid', placeItems: 'center', marginBottom: '0.6rem' }}>
                <ShieldIcon size={17} />
              </div>
              <h3 style={{ fontSize: '0.98rem', marginBottom: '0.3rem' }}>3. RBAC Governance</h3>
              <p className="mut" style={{ margin: 0, fontSize: '0.82rem' }}>
                Server-verified sessions and separation of duties ensure only authorized publishers release orders.
              </p>
            </div>

            <div className="card">
              <div style={{ width: 34, height: 34, borderRadius: 8, background: 'var(--grn-soft)', color: 'var(--grn)', display: 'grid', placeItems: 'center', marginBottom: '0.6rem' }}>
                <CheckCircleIcon size={17} />
              </div>
              <h3 style={{ fontSize: '0.98rem', marginBottom: '0.3rem' }}>4. Live State Gazette</h3>
              <p className="mut" style={{ margin: 0, fontSize: '0.82rem' }}>
                Published orders stream instantly via SSE to state pages with print-ready views and PDF downloads.
              </p>
            </div>
          </div>
        </section>

        {/* State Directory */}
        <section id="states">
          <div className="row" style={{ justifyContent: 'space-between', marginBottom: '1rem' }}>
            <div>
              <h2 style={{ marginBottom: 2 }}>Select State or Territory</h2>
              <p className="mut" style={{ margin: 0 }}>
                Browse orders published in your state&apos;s official regional languages.
              </p>
            </div>
            <span className="mut num">{filteredStates.length} of {STATES.length} portals</span>
          </div>

          {loading ? (
            <CardGridSkeleton count={8} />
          ) : error ? (
            <ErrorState title="Could not load state directory" message={error} onRetry={load} />
          ) : !filteredStates.length ? (
            <EmptyState
              icon={<MapPinIcon size={22} />}
              title="No matching state portals"
              description="No state or language matched your search query."
              action={
                <button type="button" className="btn" onClick={() => setSearch('')}>
                  Reset search
                </button>
              }
            />
          ) : (
            <div className="state-grid">
              {filteredStates.map((s) => {
                const count = orders.filter((o) => o.states.includes(s.code)).length;
                return (
                  <Link key={s.code} href={`/state/${s.code}`} className="state-card">
                    <div className="row" style={{ justifyContent: 'space-between' }}>
                      <span className="badge neutral num">{s.code}</span>
                      <span className="mut num" style={{ fontSize: '0.78rem', fontWeight: 600 }}>
                        {count} {count === 1 ? 'order' : 'orders'}
                      </span>
                    </div>
                    <div>
                      <h3 style={{ margin: 0, fontSize: '1.05rem', color: 'var(--navy)' }}>{s.name}</h3>
                      <div className="chips" style={{ marginTop: '0.45rem' }}>
                        {s.langs.map((l) => (
                          <span key={l} className="badge" style={{ fontSize: '0.72rem' }}>
                            {LANGS[l]}
                          </span>
                        ))}
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </section>

        {/* Latest Published Orders */}
        <section id="gazette" style={{ marginTop: '2.75rem' }}>
          <div className="row" style={{ justifyContent: 'space-between', marginBottom: '1rem' }}>
            <div>
              <h2 style={{ marginBottom: 2 }}>
                <span className="live green" />
                Latest Published Gazettes
              </h2>
              <p className="mut" style={{ margin: 0 }}>
                Real-time stream of verified orders across all states.
              </p>
            </div>
            <div className="chips">
              {['All', ...CATEGORIES].map((cat) => (
                <button
                  key={cat}
                  type="button"
                  className={`chip ${category === cat ? 'on' : ''}`}
                  onClick={() => setCategory(cat)}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <CardGridSkeleton count={3} />
          ) : !filteredOrders.length ? (
            <EmptyState
              icon={<FileTextIcon size={22} />}
              title={orders.length ? 'No orders match your filter' : 'Nothing published yet'}
              description={
                orders.length
                  ? 'Try clearing your search or selecting a different document category.'
                  : 'Orders appear here instantaneously the moment an authorized publisher releases them.'
              }
              action={
                orders.length ? (
                  <button
                    type="button"
                    className="btn"
                    onClick={() => {
                      setSearch('');
                      setCategory('All');
                    }}
                  >
                    Clear filters
                  </button>
                ) : null
              }
            />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              {filteredOrders.slice(0, 8).map((o) => (
                <article key={o.id} className="card card-hover">
                  <div className="row" style={{ justifyContent: 'space-between', marginBottom: '0.45rem' }}>
                    <div className="row" style={{ gap: '0.5rem' }}>
                      <CategoryBadge category={o.category} />
                      <span className="mut num" style={{ fontWeight: 600 }}>
                        {o.number}
                      </span>
                      <span className="mut">· {o.department}</span>
                    </div>
                    <span className="mut num" style={{ fontSize: '0.8rem' }}>
                      Published {fmt(o.publishedAt)}
                    </span>
                  </div>

                  {(() => {
                    const preview =
                      o.versions?.en ||
                      o.versions?.[o.sourceLanguage] ||
                      Object.values(o.versions || {})[0];
                    return (
                      <>
                        <h3 className="serif" style={{ fontSize: '1.15rem', color: 'var(--navy)', marginBottom: '0.4rem' }}>
                          {preview?.title}
                        </h3>

                        <p className="mut" style={{ margin: '0 0 0.75rem', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                          {preview?.text}
                        </p>
                      </>
                    );
                  })()}

                  <div className="row" style={{ justifyContent: 'space-between' }}>
                    <div className="chips">
                      {o.states.map((c) => (
                        <Link key={c} className="badge" href={`/state/${c}`}>
                          {STATES.find((s) => s.code === c)?.name || c}
                        </Link>
                      ))}
                      <span className="mut" style={{ fontSize: '0.78rem', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        <GlobeIcon size={13} />
                        {Object.keys(o.versions || {}).map((l) => LANGS[l] || l).join(', ')}
                      </span>
                    </div>

                    {o.states[0] && (
                      <Link href={`/state/${o.states[0]}`} className="btn sm">
                        Read in Gazette
                      </Link>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </main>
    </PublicLayout>
  );
}
