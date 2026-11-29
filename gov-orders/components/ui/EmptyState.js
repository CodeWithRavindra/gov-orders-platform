import { FileTextIcon } from './Icons';

export function EmptyState({ icon, title, description, action }) {
  return (
    <div
      className="card"
      style={{
        textAlign: 'center',
        padding: '2.75rem 1.5rem',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: '0.65rem',
      }}
    >
      <div
        style={{
          width: 48,
          height: 48,
          borderRadius: 12,
          background: 'var(--navy-tint)',
          color: 'var(--navy)',
          display: 'grid',
          placeItems: 'center',
          marginBottom: '0.25rem',
        }}
      >
        {icon || <FileTextIcon size={22} />}
      </div>
      <h3 style={{ margin: 0, fontSize: '1.05rem' }}>{title}</h3>
      {description && (
        <p className="mut" style={{ maxWidth: 440, margin: 0 }}>
          {description}
        </p>
      )}
      {action && <div style={{ marginTop: '0.5rem' }}>{action}</div>}
    </div>
  );
}
