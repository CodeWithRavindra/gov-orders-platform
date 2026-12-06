import Link from 'next/link';
import { PublicLayout } from '@/components/portal/PublicLayout';
import { AlertTriangleIcon, ArrowLeftIcon, SearchIcon } from '@/components/ui/Icons';

export default function NotFound() {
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
              background: 'var(--amber-soft)',
              color: 'var(--amber)',
              display: 'grid',
              placeItems: 'center',
            }}
          >
            <AlertTriangleIcon size={24} />
          </div>
          <div className="badge warning" style={{ marginBottom: '0.6rem' }}>HTTP 404</div>
          <h1 style={{ fontSize: '1.5rem', color: 'var(--navy)', margin: '0 0 0.45rem' }}>
            Page or Document Not Found
          </h1>
          <p className="mut" style={{ margin: '0 0 1.25rem' }}>
            The government portal link you requested does not exist, has moved, or the circular has been unpublished or
            archived.
          </p>
          <div className="row" style={{ justifyContent: 'center', gap: '0.65rem' }}>
            <Link href="/" className="btn pri">
              <ArrowLeftIcon size={15} /> Back to Home
            </Link>
            <Link href="/search" className="btn">
              <SearchIcon size={15} /> Search Orders
            </Link>
          </div>
        </div>
      </main>
    </PublicLayout>
  );
}
