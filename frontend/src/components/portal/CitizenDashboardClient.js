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
import { FileTextIcon, GlobeIcon, PrinterIcon, SearchIcon } from '@/components/ui/Icons';

export function CitizenDashboardClient({ initialUser }) {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [stateCode, setStateCode] = useState('ALL');
  const [category, setCategory] = useState('All');
  const [lang, setLang] = useState('en');
  const { toast } = useToast();

  const load = useCallback(async () => {
    try {
      setError('');
      const r = await fetch('/api/public');
      if (!r.ok) throw new Error('Unable to load published orders.');
      const data = await r.json();
      setOrders(Array.isArray(data) ? data : []);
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
    return () => es.close();
  }, [load, toast]);

  const filtered = useMemo(() => {
    const query = q.trim().toLowerCase();
    return orders.filter((o) => {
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
  }, [orders, q, stateCode, category]);

  return (
    <PublicLayout>
      <section className="public-hero no-print" style={{ padding: '2rem 1.25rem' }}>
        <div className="public-hero-inner">
          <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-end' }}>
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
                Citizen Dashboard · Browse, search, read in regional languages, print, and download published government orders.
              </p>
            </div>

            <div className="row" style={{ gap: '0.85rem' }}>
              <div className="card" style={{ padding: '0.75rem 1.1rem', minWidth: 150 }}>
                <div className="mut" style={{ fontSize: '0.76rem' }}>Published Orders</div>
                <div className="num" style={{ fontSize: '1.5rem', fontWeight: 700, color: 'var(--navy)' }}>
                  {orders.length}
                </div>
              </div>
              <div className="card" style={{ padding: '0.75rem 1.1rem', minWidth: 150 }}>
                <div className="mut" style={{ fontSize: '0.76rem' }}>State Portals</div>
                <div className="num" style={{ fontSize: '1.5rem', fontWeight: 700, color: 'var(--navy)' }}>
                  {STATES.length}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <main className="public-container">
        <div className="card no-print" style={{ marginBottom: '1.25rem' }}>
          <div
            style={{
              display: 'grid',
              gap: '0.75rem',
              gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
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
              <select id="cd-lang" value={lang} onChange={(e) => setLang(e.target.value)}>
                {Object.entries(LANGS).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {loading ? (
          <CardGridSkeleton count={4} />
        ) : error ? (
          <ErrorState title="Could not load Citizen Dashboard" message={error} onRetry={load} />
        ) : !filtered.length ? (
          <EmptyState
            icon={<FileTextIcon size={22} />}
            title={orders.length ? 'No published orders match your filters' : 'No published documents yet'}
            description={
              orders.length
                ? 'Try resetting your state, category, or search filters.'
                : 'Verified government orders will appear here the moment they are published.'
            }
            action={
              orders.length ? (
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
              const v =
                o.versions?.[lang] ||
                o.versions?.en ||
                o.versions?.[o.sourceLanguage] ||
                Object.values(o.versions || {})[0];
              const rtl = RTL.includes(lang) && Boolean(o.versions?.[lang]);
              return (
                <details className="card" key={o.id} open={idx === 0}>
                  <summary style={{ listStyle: 'none', cursor: 'pointer' }}>
                    <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
                      <div>
                        <div className="row" style={{ gap: '0.5rem', marginBottom: '0.35rem' }}>
                          <CategoryBadge category={o.category} />
                          <span className="mut num" style={{ fontWeight: 600 }}>{o.number}</span>
                          <span className="mut">· {o.department}</span>
                        </div>
                        <div className="serif" style={{ fontSize: '1.12rem', fontWeight: 700, color: 'var(--navy)' }} dir={rtl ? 'rtl' : 'ltr'}>
                          {v?.title}
                        </div>
                      </div>
                      <span className="mut num" style={{ fontSize: '0.8rem' }}>
                        Published {fmt(o.publishedAt)}
                      </span>
                    </div>
                  </summary>

                  <div style={{ marginTop: '0.9rem', paddingTop: '0.9rem', borderTop: '1px solid var(--line)' }}>
                    {o.description && <p className="mut" style={{ margin: '0 0 0.6rem' }}>{o.description}</p>}
                    {!o.versions?.[lang] && (
                      <div className="badge warning" style={{ marginBottom: '0.7rem' }}>
                        Not yet available in {LANGS[lang]} — displaying official English text.
                      </div>
                    )}
                    <p className="body" dir={rtl ? 'rtl' : 'ltr'}>{v?.text}</p>
                    <div className="row no-print" style={{ justifyContent: 'space-between', marginTop: '1rem', paddingTop: '0.85rem', borderTop: '1px solid var(--line)' }}>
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
                      <div className="row" style={{ gap: '0.5rem' }}>
                        {o.file && (
                          <a href={`/api/public/${o.id}/file?disposition=attachment`} className="btn sm">
                            Download Original ({o.file.ext?.toUpperCase()})
                          </a>
                        )}
                        <button type="button" className="btn sm" onClick={() => window.print()}>
                          <PrinterIcon size={14} /> Print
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
