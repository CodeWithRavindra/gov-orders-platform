'use client';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { PublicLayout } from '@/components/portal/PublicLayout';
import { Breadcrumbs } from '@/components/portal/Breadcrumbs';
import { OrderDirectoryBrowser } from '@/components/portal/OrderDirectoryBrowser';
import { ArrowRightIcon, BuildingIcon, SearchIcon } from '@/components/ui/Icons';

export default function DepartmentsDirectoryPage() {
  const [stats, setStats] = useState(null);
  const [selectedDept, setSelectedDept] = useState('All');
  const [search, setSearch] = useState('');

  useEffect(() => {
    fetch('/api/public/stats')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setStats(d))
      .catch(() => {});
  }, []);

  const departments = useMemo(() => {
    const list = stats?.departments || [];
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter((d) => d.toLowerCase().includes(q));
  }, [stats, search]);

  return (
    <PublicLayout>
      <section className="public-hero" style={{ padding: '1.85rem 1.25rem' }}>
        <div className="public-hero-inner">
          <Breadcrumbs items={[{ label: 'Departments' }]} />
          <h1 style={{ margin: 0 }}>Departments Directory</h1>
          <p className="mut" style={{ maxWidth: 660, margin: '0.45rem 0 0', fontSize: '0.95rem' }}>
            Explore participating ministries and public departments and view verified documents issued by each unit.
          </p>
        </div>
      </section>

      <main className="public-container">
        <div className="card" style={{ marginBottom: '1.25rem' }}>
          <div className="row" style={{ justifyContent: 'space-between', marginBottom: '0.85rem' }}>
            <h2 style={{ margin: 0, fontSize: '1.1rem' }}>Participating Departments ({departments.length})</h2>
            <div style={{ position: 'relative', width: 260 }}>
              <SearchIcon
                size={15}
                style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--mut)' }}
              />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter departments…"
                aria-label="Filter departments"
                style={{ paddingLeft: '2rem' }}
              />
            </div>
          </div>

          <div className="state-grid">
            {departments.map((dept) => {
              const count = stats?.departmentCounts?.[dept] ?? 0;
              const isSelected = selectedDept === dept;
              return (
                <button
                  key={dept}
                  type="button"
                  onClick={() => setSelectedDept(isSelected ? 'All' : dept)}
                  className="state-card"
                  style={{
                    textAlign: 'left',
                    cursor: 'pointer',
                    borderColor: isSelected ? 'var(--gov-blue)' : undefined,
                    background: isSelected ? 'var(--navy-tint)' : undefined,
                  }}
                >
                  <div className="row" style={{ justifyContent: 'space-between' }}>
                    <BuildingIcon size={17} style={{ color: 'var(--gov-blue)' }} />
                    <span className="badge neutral num">{count} published</span>
                  </div>
                  <strong style={{ color: 'var(--navy)', fontSize: '0.95rem' }}>{dept}</strong>
                  <span style={{ fontSize: '0.78rem', color: 'var(--mut)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    {isSelected ? 'Showing orders below (click to clear)' : 'Filter directory below'}
                    <ArrowRightIcon size={12} />
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <OrderDirectoryBrowser
          initialDepartment={selectedDept}
          departmentsList={stats?.departments || []}
          categoriesList={stats?.categories}
        />
      </main>
    </PublicLayout>
  );
}
