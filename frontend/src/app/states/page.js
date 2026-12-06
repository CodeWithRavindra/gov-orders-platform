'use client';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { LANGS, STATES } from '@/lib/constants';
import { PublicLayout } from '@/components/portal/PublicLayout';
import { Breadcrumbs } from '@/components/portal/Breadcrumbs';
import { ArrowRightIcon, MapPinIcon, SearchIcon } from '@/components/ui/Icons';

export default function StatesDirectoryPage() {
  const [stats, setStats] = useState(null);
  const [q, setQ] = useState('');

  useEffect(() => {
    fetch('/api/public/stats')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setStats(d))
      .catch(() => {});
  }, []);

  const filtered = useMemo(() => {
    const query = q.trim().toLowerCase();
    if (!query) return STATES;
    return STATES.filter(
      (s) =>
        s.name.toLowerCase().includes(query) ||
        s.code.toLowerCase().includes(query) ||
        s.langs.some((l) => (LANGS[l] || '').toLowerCase().includes(query))
    );
  }, [q]);

  return (
    <PublicLayout>
      <section className="public-hero" style={{ padding: '1.85rem 1.25rem' }}>
        <div className="public-hero-inner">
          <Breadcrumbs items={[{ label: 'State & UT Portals' }]} />
          <h1 style={{ margin: 0 }}>State &amp; Union Territory Portals</h1>
          <p className="mut" style={{ maxWidth: 660, margin: '0.45rem 0 0', fontSize: '0.95rem' }}>
            Select a regional portal to access verified circulars, official orders, and notifications translated into the
            state&apos;s primary languages.
          </p>
        </div>
      </section>

      <main className="public-container">
        <div className="card" style={{ marginBottom: '1.25rem', maxWidth: 460 }}>
          <label htmlFor="st-search" style={{ marginTop: 0 }}>Filter States, UTs, or Regional Languages</label>
          <div style={{ position: 'relative' }}>
            <SearchIcon
              size={15}
              style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--mut)' }}
            />
            <input
              id="st-search"
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Try Maharashtra, Tamil, DL…"
              style={{ paddingLeft: '2rem' }}
            />
          </div>
        </div>

        <div className="state-grid">
          {filtered.map((s) => {
            const count = stats?.stateCounts?.[s.code] ?? 0;
            return (
              <Link className="state-card" key={s.code} href={`/state/${s.code}`}>
                <div className="row" style={{ justifyContent: 'space-between' }}>
                  <span className="row" style={{ gap: '0.45rem' }}>
                    <MapPinIcon size={16} style={{ color: 'var(--gov-blue)' }} />
                    <strong style={{ fontSize: '1.05rem', color: 'var(--navy)' }}>{s.name}</strong>
                  </span>
                  <span className="badge neutral">{s.code}</span>
                </div>
                <div className="chips">
                  {s.langs.map((l) => (
                    <span key={l} className="badge">{LANGS[l]}</span>
                  ))}
                </div>
                <div className="row" style={{ justifyContent: 'space-between', marginTop: 'auto', paddingTop: '0.45rem' }}>
                  <span className="num" style={{ fontSize: '0.84rem', fontWeight: 600, color: count ? 'var(--grn)' : 'var(--mut)' }}>
                    {count} published order{count === 1 ? '' : 's'}
                  </span>
                  <span style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--navy)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    Enter Portal <ArrowRightIcon size={13} />
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      </main>
    </PublicLayout>
  );
}
