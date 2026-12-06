'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { CATEGORIES, LANGS, RTL, STATES, fmt } from '@/lib/constants';
import { useLanguage } from '@/components/providers/LanguageProvider';
import { CategoryBadge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { CardGridSkeleton } from '@/components/ui/Skeleton';
import { useToast } from '@/components/ui/ToastProvider';
import {
  ArrowRightIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  DownloadIcon,
  FileTextIcon,
  GlobeIcon,
  SearchIcon,
} from '@/components/ui/Icons';

export function OrderDirectoryBrowser({
  initialQuery = '',
  initialState = 'ALL',
  initialCategory = 'All',
  initialDepartment = 'All',
  departmentsList = [],
  categoriesList = CATEGORIES,
  pageSize = 10,
  recordHistoryForSignedIn = false,
}) {
  const { lang: globalLang } = useLanguage();
  const [q, setQ] = useState(initialQuery);
  const [debouncedQ, setDebouncedQ] = useState(initialQuery);
  const [stateCode, setStateCode] = useState(initialState);
  const [category, setCategory] = useState(initialCategory);
  const [department, setDepartment] = useState(initialDepartment);
  const [langFilter, setLangFilter] = useState('all');
  const [readLang, setReadLang] = useState(globalLang || 'en');
  const [sort, setSort] = useState('newest');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(1);

  const [result, setResult] = useState({ total: 0, page: 1, totalPages: 1, items: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const { toast } = useToast();

  useEffect(() => {
    setReadLang(globalLang || 'en');
  }, [globalLang]);

  useEffect(() => {
    setQ(initialQuery);
    setDebouncedQ(initialQuery);
  }, [initialQuery]);

  useEffect(() => {
    setStateCode(initialState);
  }, [initialState]);

  useEffect(() => {
    setCategory(initialCategory);
  }, [initialCategory]);

  useEffect(() => {
    setDepartment(initialDepartment);
  }, [initialDepartment]);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedQ(q);
      setPage(1);
    }, 220);
    return () => clearTimeout(t);
  }, [q]);

  const fetchOrders = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (debouncedQ.trim()) params.set('q', debouncedQ.trim());
      if (stateCode && stateCode !== 'ALL') params.set('state', stateCode);
      if (category && category !== 'All') params.set('category', category);
      if (department && department !== 'All') params.set('department', department);
      if (langFilter && langFilter !== 'all') params.set('lang', langFilter);
      if (dateFrom) params.set('from', dateFrom);
      if (dateTo) params.set('to', dateTo);
      params.set('sort', sort);
      params.set('page', String(page));
      params.set('limit', String(pageSize));

      const r = await fetch(`/api/public/search?${params.toString()}`);
      if (!r.ok) throw new Error('Unable to load government orders directory.');
      const data = await r.json();
      setResult(data);
    } catch (e) {
      setError(e.message || 'Search failed.');
    } finally {
      setLoading(false);
    }
  }, [debouncedQ, stateCode, category, department, langFilter, dateFrom, dateTo, sort, page, pageSize]);

  useEffect(() => {
    fetchOrders();
  }, [fetchOrders]);

  useEffect(() => {
    if (!recordHistoryForSignedIn || debouncedQ.trim().length < 2) return;
    fetch('/api/citizen/search-history', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ query: debouncedQ.trim() }),
    }).catch(() => {});
  }, [debouncedQ, recordHistoryForSignedIn]);

  useEffect(() => {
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
      fetchOrders();
    };
    return () => es.close();
  }, [fetchOrders, toast]);

  const resetFilters = () => {
    setQ('');
    setDebouncedQ('');
    setStateCode('ALL');
    setCategory('All');
    setDepartment('All');
    setLangFilter('all');
    setDateFrom('');
    setDateTo('');
    setSort('newest');
    setPage(1);
  };

  return (
    <div>
      <div className="card" style={{ marginBottom: '1.25rem' }}>
        <div
          style={{
            display: 'grid',
            gap: '0.75rem',
            gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
            alignItems: 'end',
          }}
        >
          <div>
            <label htmlFor="dir-q" style={{ marginTop: 0 }}>Search Keywords or Order #</label>
            <div style={{ position: 'relative' }}>
              <SearchIcon
                size={15}
                style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--mut)' }}
              />
              <input
                id="dir-q"
                type="search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Order #, title, department…"
                style={{ paddingLeft: '2rem' }}
              />
            </div>
          </div>

          <div>
            <label htmlFor="dir-state" style={{ marginTop: 0 }}>State / UT</label>
            <select
              id="dir-state"
              value={stateCode}
              onChange={(e) => {
                setStateCode(e.target.value);
                setPage(1);
              }}
            >
              <option value="ALL">All States &amp; UTs</option>
              {STATES.map((s) => (
                <option key={s.code} value={s.code}>
                  {s.name} ({s.code})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="dir-cat" style={{ marginTop: 0 }}>Category</label>
            <select
              id="dir-cat"
              value={category}
              onChange={(e) => {
                setCategory(e.target.value);
                setPage(1);
              }}
            >
              <option value="All">All categories</option>
              {categoriesList.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="dir-dept" style={{ marginTop: 0 }}>Department</label>
            <select
              id="dir-dept"
              value={department}
              onChange={(e) => {
                setDepartment(e.target.value);
                setPage(1);
              }}
            >
              <option value="All">All departments</option>
              {departmentsList.map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="dir-lang" style={{ marginTop: 0 }}>Display Language</label>
            <select
              id="dir-lang"
              value={readLang}
              onChange={(e) => setReadLang(e.target.value)}
            >
              {Object.entries(LANGS).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="dir-sort" style={{ marginTop: 0 }}>Sort By</label>
            <select
              id="dir-sort"
              value={sort}
              onChange={(e) => {
                setSort(e.target.value);
                setPage(1);
              }}
            >
              <option value="newest">Newest Published</option>
              {q.trim() && <option value="relevance">Relevance</option>}
              <option value="effective">Effective Date</option>
              <option value="languages">Most Languages</option>
              <option value="title">Title (A–Z)</option>
            </select>
          </div>
        </div>

        <div
          className="row"
          style={{
            marginTop: '0.85rem',
            paddingTop: '0.75rem',
            borderTop: '1px solid var(--line)',
            justifyContent: 'space-between',
          }}
        >
          <div className="row" style={{ gap: '0.6rem', flexWrap: 'wrap' }}>
            <label htmlFor="dir-lang-filter" style={{ margin: 0, fontSize: '0.78rem' }}>
              Must include translation:
            </label>
            <select
              id="dir-lang-filter"
              value={langFilter}
              onChange={(e) => {
                setLangFilter(e.target.value);
                setPage(1);
              }}
              style={{ width: 'auto', padding: '0.28rem 0.55rem', fontSize: '0.8rem' }}
            >
              <option value="all">Any language</option>
              {Object.entries(LANGS).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>

            <input
              type="date"
              aria-label="Published from date"
              value={dateFrom}
              onChange={(e) => {
                setDateFrom(e.target.value);
                setPage(1);
              }}
              style={{ width: 'auto', padding: '0.25rem 0.5rem', fontSize: '0.8rem' }}
            />
            <span className="mut" style={{ fontSize: '0.78rem' }}>to</span>
            <input
              type="date"
              aria-label="Published to date"
              value={dateTo}
              onChange={(e) => {
                setDateTo(e.target.value);
                setPage(1);
              }}
              style={{ width: 'auto', padding: '0.25rem 0.5rem', fontSize: '0.8rem' }}
            />
          </div>

          <div className="row" style={{ gap: '0.6rem' }}>
            <span className="mut num" style={{ fontSize: '0.82rem' }}>
              {result.total} document{result.total === 1 ? '' : 's'} found
            </span>
            <button type="button" className="btn ghost sm" onClick={resetFilters}>
              Reset
            </button>
          </div>
        </div>
      </div>

      {loading ? (
        <CardGridSkeleton count={4} />
      ) : error ? (
        <ErrorState title="Directory Unavailable" message={error} onRetry={fetchOrders} />
      ) : !result.items?.length ? (
        <EmptyState
          icon={<FileTextIcon size={22} />}
          title="No matching government orders found"
          description={
            q.trim()
              ? 'Try broader keywords, check spelling, or clear one of your active state, category, or date filters.'
              : 'Published circulars and official orders will appear here once approved and released.'
          }
          action={
            <button type="button" className="btn" onClick={resetFilters}>
              Clear All Filters
            </button>
          }
        />
      ) : (
        <>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
            {result.items.map((o) => {
              const v =
                o.versions?.[readLang] ||
                o.versions?.en ||
                o.versions?.[o.sourceLanguage] ||
                Object.values(o.versions || {})[0];
              const isRtl = RTL.includes(readLang) && Boolean(o.versions?.[readLang]);

              return (
                <article key={o.id} className="card card-hover">
                  <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.75rem' }}>
                    <div style={{ flex: 1, minWidth: 220 }}>
                      <div className="row" style={{ gap: '0.5rem', marginBottom: '0.35rem', flexWrap: 'wrap' }}>
                        <CategoryBadge category={o.category} />
                        <span className="badge published">
                          <span className="badge-dot" /> Published
                        </span>
                        <span className="mut num" style={{ fontWeight: 700 }}>{o.number}</span>
                        <span className="mut">· {o.department}</span>
                      </div>

                      <Link href={`/orders/${o.id}`} style={{ display: 'block' }}>
                        <h3
                          className="serif"
                          style={{ margin: '0.15rem 0 0.35rem', fontSize: '1.12rem', color: 'var(--navy)' }}
                          dir={isRtl ? 'rtl' : 'ltr'}
                        >
                          {v?.title}
                        </h3>
                      </Link>

                      <p
                        className="mut"
                        style={{ margin: 0, lineHeight: 1.55 }}
                        dir={isRtl ? 'rtl' : 'ltr'}
                      >
                        {(o.description || v?.text || '').slice(0, 210)}
                        {(o.description || v?.text || '').length > 210 ? '…' : ''}
                      </p>
                    </div>

                    <div style={{ textAlign: 'right', minWidth: 130 }}>
                      <div className="mut num" style={{ fontSize: '0.78rem' }}>
                        Published {fmt(o.publishedAt)}
                      </div>
                      {o.effectiveDate && (
                        <div className="mut num" style={{ fontSize: '0.74rem' }}>
                          Effective {fmt(o.effectiveDate)}
                        </div>
                      )}
                    </div>
                  </div>

                  <div
                    className="row"
                    style={{
                      justifyContent: 'space-between',
                      marginTop: '0.85rem',
                      paddingTop: '0.75rem',
                      borderTop: '1px solid var(--line)',
                      gap: '0.6rem',
                    }}
                  >
                    <div className="chips">
                      {(o.states || []).map((c) => (
                        <Link key={c} href={`/state/${c}`} className="badge">
                          {STATES.find((s) => s.code === c)?.name || c}
                        </Link>
                      ))}
                      <span className="mut" style={{ fontSize: '0.78rem', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        <GlobeIcon size={13} />
                        {Object.keys(o.versions || {}).map((l) => LANGS[l] || l).join(', ')}
                      </span>
                    </div>

                    <div className="row" style={{ gap: '0.45rem' }}>
                      {o.file && (
                        <a href={`/api/public/${o.id}/file?disposition=attachment`} className="btn sm">
                          <DownloadIcon size={13} /> {o.file.ext?.toUpperCase()}
                        </a>
                      )}
                      <Link href={`/orders/${o.id}`} className="btn pri sm">
                        Read &amp; Verify <ArrowRightIcon size={13} />
                      </Link>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          {result.totalPages > 1 && (
            <div className="row" style={{ justifyContent: 'space-between', marginTop: '1.25rem' }}>
              <span className="mut num" style={{ fontSize: '0.82rem' }}>
                Page {result.page} of {result.totalPages}
              </span>
              <div className="row" style={{ gap: '0.45rem' }}>
                <button
                  type="button"
                  className="btn sm"
                  disabled={result.page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  <ChevronLeftIcon size={14} /> Previous
                </button>
                <button
                  type="button"
                  className="btn sm"
                  disabled={result.page >= result.totalPages}
                  onClick={() => setPage((p) => Math.min(result.totalPages, p + 1))}
                >
                  Next <ChevronRightIcon size={14} />
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
