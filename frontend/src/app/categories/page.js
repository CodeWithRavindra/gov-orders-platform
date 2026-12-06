'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { CATEGORIES } from '@/lib/constants';
import { PublicLayout } from '@/components/portal/PublicLayout';
import { Breadcrumbs } from '@/components/portal/Breadcrumbs';
import { OrderDirectoryBrowser } from '@/components/portal/OrderDirectoryBrowser';
import { ArrowRightIcon, LayersIcon } from '@/components/ui/Icons';

const CATEGORY_DESCRIPTIONS = {
  Circular: 'Operational instructions, procedural guidance, and administrative clarifications.',
  Order: 'Executive directions, statutory appointments, and formal government orders.',
  Notification: 'Statutory public notices, gazette notifications, and effective-date announcements.',
  Advisory: 'Public health, safety, compliance, and seasonal citizen advisories.',
  'Press Note': 'Verified public summaries and official informational press releases.',
  'Government Resolution': 'Policy decisions, committee formations, and state/department resolutions.',
  'Recruitment Notice': 'Public examination notifications, vacancy circulars, and service rules.',
  'Welfare Scheme': 'Citizen benefit guidelines, eligibility criteria, and implementation circulars.',
  'Policy Document': 'Long-form frameworks, digital governance standards, and policy drafts.',
};

export default function CategoriesPage() {
  const [stats, setStats] = useState(null);
  const [selectedCat, setSelectedCat] = useState('All');

  useEffect(() => {
    fetch('/api/public/stats')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setStats(d))
      .catch(() => {});
  }, []);

  const cats = stats?.categories?.length ? stats.categories : CATEGORIES;

  return (
    <PublicLayout>
      <section className="public-hero" style={{ padding: '1.85rem 1.25rem' }}>
        <div className="public-hero-inner">
          <Breadcrumbs items={[{ label: 'Document Categories' }]} />
          <h1 style={{ margin: 0 }}>Document Categories</h1>
          <p className="mut" style={{ maxWidth: 660, margin: '0.45rem 0 0', fontSize: '0.95rem' }}>
            Browse verified circulars, government resolutions, recruitment notices, welfare schemes, and official orders
            grouped by document type.
          </p>
        </div>
      </section>

      <main className="public-container">
        <div className="state-grid" style={{ marginBottom: '1.5rem' }}>
          {cats.map((c) => {
            const count = stats?.categoryCounts?.[c] ?? 0;
            const active = selectedCat === c;
            return (
              <button
                key={c}
                type="button"
                onClick={() => setSelectedCat(active ? 'All' : c)}
                className="state-card"
                style={{
                  textAlign: 'left',
                  cursor: 'pointer',
                  background: active ? 'var(--navy-tint)' : undefined,
                  borderColor: active ? 'var(--gov-blue)' : undefined,
                }}
              >
                <div className="row" style={{ justifyContent: 'space-between' }}>
                  <LayersIcon size={16} style={{ color: 'var(--gov-blue)' }} />
                  <span className="badge neutral num">{count} order{count === 1 ? '' : 's'}</span>
                </div>
                <strong style={{ color: 'var(--navy)', fontSize: '1rem' }}>{c}</strong>
                <div className="mut" style={{ fontSize: '0.82rem' }}>
                  {CATEGORY_DESCRIPTIONS[c] || 'Published public government documents.'}
                </div>
                <div className="row" style={{ justifyContent: 'space-between', marginTop: 'auto', paddingTop: '0.35rem' }}>
                  <span style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--navy)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    {active ? 'Showing selected (click to clear)' : 'View documents'} <ArrowRightIcon size={12} />
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        <OrderDirectoryBrowser
          initialCategory={selectedCat}
          departmentsList={stats?.departments || []}
          categoriesList={cats}
        />
      </main>
    </PublicLayout>
  );
}
