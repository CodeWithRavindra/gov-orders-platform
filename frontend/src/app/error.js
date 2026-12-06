'use client';
import Link from 'next/link';
import { PublicLayout } from '@/components/portal/PublicLayout';
import { AlertCircleIcon, RefreshIcon } from '@/components/ui/Icons';

export default function GlobalError({ error, reset }) {
  return (
    <PublicLayout>
      <main className="public-container" style={{ display: 'grid', placeItems: 'center', paddingTop: '4rem' }}>
        <div className="card" style={{ maxWidth: 520, textAlign: 'center', padding: '2rem 1.75rem' }}>
          <div
            style={{
              width: 50,
              height: 50,
              margin: '0 auto 0.9rem',
              borderRadius: '50%',
              background: 'var(--red-soft)',
              color: 'var(--red)',
              display: 'grid',
              placeItems: 'center',
            }}
          >
            <AlertCircleIcon size={24} />
          </div>
          <h1 style={{ fontSize: '1.45rem', color: 'var(--navy)', margin: '0 0 0.45rem' }}>
            Unexpected Portal Error
          </h1>
          <p className="mut" style={{ margin: '0 0 1.25rem' }}>
            {error?.message || 'An unexpected error occurred while rendering this page.'}
          </p>
          <div className="row" style={{ justifyContent: 'center', gap: '0.65rem' }}>
            <button type="button" className="btn pri" onClick={() => reset?.()}>
              <RefreshIcon size={15} /> Try Again
            </button>
            <Link href="/" className="btn">Return Home</Link>
          </div>
        </div>
      </main>
    </PublicLayout>
  );
}
