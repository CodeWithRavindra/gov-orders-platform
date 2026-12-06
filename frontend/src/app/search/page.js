'use client';
import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { PublicLayout } from '@/components/portal/PublicLayout';
import { Breadcrumbs } from '@/components/portal/Breadcrumbs';
import { OrderDirectoryBrowser } from '@/components/portal/OrderDirectoryBrowser';
import { ClockIcon, SearchIcon } from '@/components/ui/Icons';

function SearchPageInner() {
  const sp = useSearchParams();
  const router = useRouter();
  const initialQ = sp.get('q') || '';
  const [term, setTerm] = useState(initialQ);
  const [suggestions, setSuggestions] = useState({ orders: [], states: [] });
  const [user, setUser] = useState(null);
  const [history, setHistory] = useState([]);
  const [meta, setMeta] = useState({ departments: [], categories: [] });

  useEffect(() => {
    setTerm(initialQ);
  }, [initialQ]);

  useEffect(() => {
    fetch('/api/public/stats')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) setMeta({ departments: d.departments || [], categories: d.categories || [] });
      })
      .catch(() => {});

    fetch('/api/auth')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.user) {
          setUser(d.user);
          fetch('/api/citizen/preferences')
            .then((pr) => (pr.ok ? pr.json() : null))
            .then((p) => setHistory(Array.isArray(p?.searchHistory) ? p.searchHistory : []))
            .catch(() => {});
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const q = term.trim();
    if (q.length < 2) {
      setSuggestions({ orders: [], states: [] });
      return;
    }
    const timer = setTimeout(() => {
      fetch(`/api/public/search?suggest=1&q=${encodeURIComponent(q)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (d) setSuggestions({ orders: d.orders || [], states: d.states || [] });
        })
        .catch(() => {});
    }, 180);
    return () => clearTimeout(timer);
  }, [term]);

  const applyQuickQuery = (q) => {
    setTerm(q);
    router.push(q ? `/search?q=${encodeURIComponent(q)}` : '/search');
  };

  const clearHistory = async () => {
    setHistory([]);
    await fetch('/api/citizen/search-history', { method: 'DELETE' }).catch(() => {});
  };

  return (
    <PublicLayout>
      <section className="public-hero" style={{ padding: '1.85rem 1.25rem' }}>
        <div className="public-hero-inner">
          <Breadcrumbs items={[{ label: 'Search' }]} />
          <h1 style={{ margin: 0 }}>Global Gazette &amp; Circular Search</h1>
          <p className="mut" style={{ maxWidth: 680, margin: '0.45rem 0 0', fontSize: '0.95rem' }}>
            Search across order numbers, titles, issuing departments, state portals, full extracted text, and verified
            translations.
          </p>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              applyQuickQuery(term.trim());
            }}
            className="row"
            style={{ marginTop: '1rem', maxWidth: 680, gap: '0.5rem', flexWrap: 'nowrap' }}
          >
            <div style={{ position: 'relative', flex: 1 }}>
              <SearchIcon
                size={16}
                style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)', color: 'var(--mut)' }}
              />
              <input
                type="search"
                value={term}
                onChange={(e) => setTerm(e.target.value)}
                placeholder="Search order #, keyword, state, or department…"
                aria-label="Global search query"
                style={{ paddingLeft: '2.2rem' }}
              />
            </div>
            <button type="submit" className="btn pri">Search</button>
          </form>

          {(suggestions.orders.length > 0 || suggestions.states.length > 0) && (
            <div className="chips" style={{ marginTop: '0.65rem' }}>
              <span className="mut" style={{ fontSize: '0.76rem' }}>Suggestions:</span>
              {suggestions.states.map((s) => (
                <Link key={s.code} href={`/state/${s.code}`} className="chip">
                  {s.name} ({s.code})
                </Link>
              ))}
              {suggestions.orders.map((o) => (
                <Link key={o.id} href={`/orders/${o.id}`} className="chip">
                  {o.number} · {o.title.slice(0, 42)}
                </Link>
              ))}
            </div>
          )}

          {history.length > 0 && (
            <div className="chips" style={{ marginTop: '0.65rem' }}>
              <span className="mut" style={{ fontSize: '0.76rem', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <ClockIcon size={12} /> Recent searches:
              </span>
              {history.slice(0, 6).map((h) => (
                <button
                  key={h.query}
                  type="button"
                  className="chip"
                  onClick={() => applyQuickQuery(h.query)}
                >
                  {h.query}
                </button>
              ))}
              <button type="button" className="btn ghost sm" onClick={clearHistory}>
                Clear history
              </button>
            </div>
          )}
        </div>
      </section>

      <main className="public-container">
        <OrderDirectoryBrowser
          initialQuery={initialQ}
          initialState={sp.get('state') || 'ALL'}
          initialCategory={sp.get('category') || 'All'}
          initialDepartment={sp.get('department') || 'All'}
          departmentsList={meta.departments}
          categoriesList={meta.categories.length ? meta.categories : undefined}
          recordHistoryForSignedIn={Boolean(user)}
        />
      </main>
    </PublicLayout>
  );
}

export default function SearchPage() {
  return (
    <Suspense fallback={<PublicLayout><div className="public-container" /></PublicLayout>}>
      <SearchPageInner />
    </Suspense>
  );
}
