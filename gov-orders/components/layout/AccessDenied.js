import Link from 'next/link';
import { ArrowLeftIcon, ShieldIcon } from '@/components/ui/Icons';

export function AccessDenied({
  title = '403 — Access Denied',
  message = 'You do not have permission to view this resource.',
  backHref = '/dashboard',
  backLabel = 'Return to workspace',
}) {
  return (
    <div style={{ minHeight: '70vh', display: 'grid', placeItems: 'center', padding: '1.5rem' }}>
      <div
        className="card"
        role="alert"
        style={{
          maxWidth: 480,
          width: '100%',
          textAlign: 'center',
          padding: '2.25rem 1.75rem',
          borderColor: 'var(--red-border)',
        }}
      >
        <div
          style={{
            width: 52,
            height: 52,
            borderRadius: 12,
            background: 'var(--red-soft)',
            color: 'var(--red)',
            display: 'grid',
            placeItems: 'center',
            margin: '0 auto 0.9rem',
          }}
        >
          <ShieldIcon size={24} />
        </div>
        <h2 style={{ margin: '0 0 0.4rem', color: 'var(--ink)' }}>{title}</h2>
        <p className="mut" style={{ margin: '0 0 1.25rem' }}>
          {message}
        </p>
        <Link href={backHref} className="btn pri">
          <ArrowLeftIcon size={15} /> {backLabel}
        </Link>
      </div>
    </div>
  );
}
