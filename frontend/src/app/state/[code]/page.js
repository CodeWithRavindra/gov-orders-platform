'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { CATEGORIES, LANGS, RTL, STATES, fmt } from '@/lib/constants';
import { PublicLayout } from '@/components/portal/PublicLayout';
import { CategoryBadge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Skeleton } from '@/components/ui/Skeleton';
import { useToast } from '@/components/ui/ToastProvider';
import { ArrowLeftIcon, FileTextIcon, GlobeIcon, PrinterIcon, SearchIcon } from '@/components/ui/Icons';

export default function StatePage() {
  const { code } = useParams();
  const s = STATES.find((x) => x.code === code);
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [lang, setLang] = useState(s?.langs[0] || 'en');
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('All');
  const { toast } = useToast();

  const load = useCallback(async () => {
    if (!s) return;
    try {
      setError('');
      const r = await fetch(`/api/public?state=${code}&q=${encodeURIComponent(q)}`);
      if (!r.ok) throw new Error('Unable to fetch orders for this state.');
      const data = await r.json();
      setOrders(Array.isArray(data) ? data : []);
    } catch (e) {
      setError(e.message || 'Failed to load state gazette.');
    } finally {
      setLoading(false);
    }
  }, [code, q, s]);

  useEffect(() => {
    const h = setTimeout(load, 200);
    return () => clearTimeout(h);
  }, [load]);

  useEffect(() => {
    if (!s) return;
    const e = new EventSource('/api/stream');
    e.onmessage = (ev) => {
      try {
        const d = JSON.parse(ev.data);
        if (d.states?.includes(code)) {
          toast({
            type: 'success',
            title: `New order published in ${s.name}`,
            message: d.title,
          });
          load();
        }
      } catch {}
    };
    return () => e.close();
  }, [code, load, s, toast]);

  const visibleOrders = useMemo(() => {
    if (category === 'All') return orders;
    return orders.filter((o) => o.category === category);
  }, [orders, category]);

  if (!s) {
    return (
      <PublicLayout>
        <main className="public-container">
          <ErrorState
            title="Unknown state portal"
            message={`No state gazette found for code "${code}".`}
            onRetry={() => (location.href = '/')}
          />
        </main>
      </PublicLayout>
    );
  }

  return (
    <PublicLayout>
      <section className="public-hero no-print" style={{ padding: '1.85rem 1.25rem' }}>
        <div className="public-hero-inner">
          <Link href="/" className="mut" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, marginBottom: '0.75rem' }}>
            <ArrowLeftIcon size={14} /> All state portals
          </Link>

          <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-end' }}>
            <div>
              <div className="row" style={{ gap: '0.5rem', marginBottom: '0.35rem' }}>
                <span className="badge navy-solid num">{s.code}</span>
                <span className="badge success">
                  <span className="live green" style={{ marginRight: 2 }} />
                  Live updates active
                </span>
              </div>
              <h1 style={{ margin: 0 }}>{s.name} Gazette</h1>
              <p className="mut" style={{ margin: '0.35rem 0 0' }}>
                Official circulars and orders available in English and {s.langs.map((l) => LANGS[l]).join(', ')}.
              </p>
            </div>

            <div className="card" style={{ padding: '0.75rem 1.1rem', minWidth: 160 }}>
              <div className="mut" style={{ fontSize: '0.76rem' }}>Published Orders</div>
              <div className="num" style={{ fontSize: '1.5rem', fontWeight: 700, color: 'var(--navy)' }}>
                {orders.length}
              </div>
            </div>
          </div>
        </div>
      </section>

      <main className="public-container">
        <div className="card no-print" style={{ marginBottom: '1.25rem' }}>
          <div className="row" style={{ justifyContent: 'space-between', gap: '1rem' }}>
            <div style={{ flex: 1, minWidth: 220, position: 'relative' }}>
              <SearchIcon
                size={16}
                style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)', color: 'var(--mut)' }}
              />
              <input
                aria-label="Search orders"
                placeholder="Search by order number, title, department, or text…"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                style={{ paddingLeft: '2.15rem' }}
              />
            </div>

            <div className="row" style={{ gap: '0.5rem' }}>
              <span className="mut" style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: '0.82rem' }}>
                <GlobeIcon size={14} /> Reading language:
              </span>
              <div className="chips" role="group" aria-label="Language">
                {['en', ...s.langs].map((x) => (
                  <button
                    key={x}
                    type="button"
                    className={`chip ${lang === x ? 'on' : ''}`}
                    onClick={() => setLang(x)}
                  >
                    {LANGS[x]}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="chips" style={{ marginTop: '0.85rem', paddingTop: '0.75rem', borderTop: '1px solid var(--line)' }}>
            {['All', ...CATEGORIES].map((c) => (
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
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
            {[1, 2, 3].map((i) => (
              <div key={i} className="card">
                <Skeleton width="55%" height={20} style={{ marginBottom: 10 }} />
                <Skeleton width="35%" height={13} style={{ marginBottom: 14 }} />
                <Skeleton width="100%" height={14} style={{ marginBottom: 6 }} />
                <Skeleton width="88%" height={14} />
              </div>
            ))}
          </div>
        ) : error ? (
          <ErrorState title="Could not load state orders" message={error} onRetry={load} />
        ) : !visibleOrders.length ? (
          <EmptyState
            icon={<FileTextIcon size={22} />}
            title="No published orders match"
            description="New orders appear here automatically as soon as they are approved and published by a reviewer."
            action={
              q || category !== 'All' ? (
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    setQ('');
                    setCategory('All');
                  }}
                >
                  Clear filters
                </button>
              ) : null
            }
          />
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.95rem' }}>
            {visibleOrders.map((o, idx) => {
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
                          <span className="mut num" style={{ fontWeight: 600 }}>
                            {o.number}
                          </span>
                          <span className="mut">· {o.department}</span>
                        </div>
                        <div className="serif" style={{ fontSize: '1.15rem', fontWeight: 700, color: 'var(--navy)' }} dir={rtl ? 'rtl' : 'ltr'}>
                          {v?.title}
                        </div>
                      </div>
                      <span className="mut num" style={{ fontSize: '0.8rem' }}>
                        {fmt(o.publishedAt)}
                      </span>
                    </div>
                  </summary>

                  <div style={{ marginTop: '0.9rem', paddingTop: '0.9rem', borderTop: '1px solid var(--line)' }}>
                    {o.description && (
                      <p className="mut" style={{ margin: '0 0 0.65rem' }}>{o.description}</p>
                    )}
                    {(o.issueDate || o.effectiveDate) && (
                      <div className="mut num" style={{ fontSize: '0.8rem', marginBottom: '0.65rem' }}>
                        Issue Date: <strong>{o.issueDate || '—'}</strong> · Effective Date: <strong>{o.effectiveDate || '—'}</strong>
                      </div>
                    )}
                    {!o.versions?.[lang] && (
                      <div className="badge warning" style={{ marginBottom: '0.75rem' }}>
                        Not yet available in {LANGS[lang]} — displaying official English text.
                      </div>
                    )}
                    <p className="body" dir={rtl ? 'rtl' : 'ltr'}>
                      {v?.text}
                    </p>
                    <div className="row no-print" style={{ justifyContent: 'space-between', marginTop: '1.1rem', paddingTop: '0.85rem', borderTop: '1px solid var(--line)' }}>
                      <div className="chips">
                        <span className="mut" style={{ fontSize: '0.78rem' }}>Available in:</span>
                        {Object.keys(o.versions || {}).map((l) => (
                          <button
                            key={l}
                            type="button"
                            className={`chip ${lang === l ? 'on' : ''}`}
                            onClick={() => setLang(l)}
                            style={{ padding: '0.2rem 0.6rem', fontSize: '0.75rem' }}
                          >
                            {LANGS[l] || l}
                          </button>
                        ))}
                      </div>
                      <div className="row" style={{ gap: '0.5rem' }}>
                        <Link href={`/orders/${o.id}`} className="btn pri sm">
                          Full Document &amp; Verification
                        </Link>
                        {o.file && (
                          <a href={`/api/public/${o.id}/file?disposition=attachment`} className="btn sm">
                            Download Original ({o.file.ext?.toUpperCase()})
                          </a>
                        )}
                        <button type="button" className="btn sm" onClick={() => window.print()}>
                          <PrinterIcon size={14} /> Print Order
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
