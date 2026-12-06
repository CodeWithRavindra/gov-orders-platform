'use client';
import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { PublicLayout } from '@/components/portal/PublicLayout';
import { Breadcrumbs } from '@/components/portal/Breadcrumbs';
import { OrderDirectoryBrowser } from '@/components/portal/OrderDirectoryBrowser';
import { useEffect, useState } from 'react';

function OrdersDirectoryInner() {
  const sp = useSearchParams();
  const [meta, setMeta] = useState({ departments: [], categories: [] });

  useEffect(() => {
    fetch('/api/public/stats')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) setMeta({ departments: d.departments || [], categories: d.categories || [] });
      })
      .catch(() => {});
  }, []);

  return (
    <PublicLayout>
      <section className="public-hero" style={{ padding: '1.85rem 1.25rem' }}>
        <div className="public-hero-inner">
          <Breadcrumbs items={[{ label: 'All Government Orders' }]} />
          <h1 style={{ margin: 0 }}>All Government Orders Directory</h1>
          <p className="mut" style={{ maxWidth: 680, margin: '0.45rem 0 0', fontSize: '0.95rem' }}>
            Browse, filter, sort, and verify published circulars, notifications, resolutions, and orders across states,
            departments, and supported languages.
          </p>
        </div>
      </section>

      <main className="public-container">
        <OrderDirectoryBrowser
          initialQuery={sp.get('q') || ''}
          initialState={sp.get('state') || 'ALL'}
          initialCategory={sp.get('category') || 'All'}
          initialDepartment={sp.get('department') || 'All'}
          departmentsList={meta.departments}
          categoriesList={meta.categories.length ? meta.categories : undefined}
        />
      </main>
    </PublicLayout>
  );
}

export default function OrdersDirectoryPage() {
  return (
    <Suspense fallback={<PublicLayout><div className="public-container" /></PublicLayout>}>
      <OrdersDirectoryInner />
    </Suspense>
  );
}
