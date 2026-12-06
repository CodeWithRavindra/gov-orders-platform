import { AlertCircleIcon, RefreshIcon } from './Icons';

export function AlertBanner({ variant = 'error', title, message, action }) {
  const styles = {
    error: { bg: 'var(--red-soft)', border: 'var(--red-border)', color: 'var(--red)' },
    warning: { bg: 'var(--amber-soft)', border: 'var(--amber-border)', color: 'var(--amber)' },
    info: { bg: 'var(--navy-tint)', border: 'var(--line-strong)', color: 'var(--navy)' },
    success: { bg: 'var(--grn-soft)', border: 'var(--grn-border)', color: 'var(--grn)' },
  }[variant] || { bg: 'var(--red-soft)', border: 'var(--red-border)', color: 'var(--red)' };

  return (
    <div
      role="alert"
      style={{
        background: styles.bg,
        border: `1px solid ${styles.border}`,
        color: styles.color,
        borderRadius: 'var(--radius)',
        padding: '0.85rem 1rem',
        display: 'flex',
        alignItems: 'flex-start',
        gap: '0.7rem',
      }}
    >
      <AlertCircleIcon size={18} style={{ marginTop: 2 }} />
      <div style={{ flex: 1, minWidth: 0 }}>
        {title && <div style={{ fontWeight: 700, fontSize: '0.88rem' }}>{title}</div>}
        {message && <div style={{ fontSize: '0.86rem' }}>{message}</div>}
      </div>
      {action}
    </div>
  );
}

export function ErrorState({ title = 'Unable to load data', message, onRetry }) {
  return (
    <div
      className="card"
      role="alert"
      style={{
        textAlign: 'center',
        padding: '2.5rem 1.5rem',
        borderColor: 'var(--red-border)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: '0.6rem',
      }}
    >
      <div
        style={{
          width: 48,
          height: 48,
          borderRadius: 12,
          background: 'var(--red-soft)',
          color: 'var(--red)',
          display: 'grid',
          placeItems: 'center',
        }}
      >
        <AlertCircleIcon size={22} />
      </div>
      <h3 style={{ margin: 0 }}>{title}</h3>
      {message && (
        <p className="mut" style={{ maxWidth: 440, margin: 0 }}>
          {message}
        </p>
      )}
      {onRetry && (
        <button type="button" className="btn pri" onClick={onRetry} style={{ marginTop: '0.5rem' }}>
          <RefreshIcon size={15} /> Try again
        </button>
      )}
    </div>
  );
}
