export function Skeleton({ width = '100%', height = 16, radius = 6, style = {} }) {
  return <div className="skeleton" style={{ width, height, borderRadius: radius, ...style }} aria-hidden="true" />;
}

export function KpiGridSkeleton({ count = 4 }) {
  return (
    <div className="kpi-grid">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="kpi-card">
          <Skeleton width="45%" height={12} />
          <Skeleton width="35%" height={28} />
          <Skeleton width="65%" height={12} />
        </div>
      ))}
    </div>
  );
}

export function TableSkeleton({ rows = 5 }) {
  return (
    <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
      <div style={{ padding: '0.9rem 1.1rem', borderBottom: '1px solid var(--line)', display: 'flex', gap: '1rem' }}>
        <Skeleton width={180} height={18} />
        <Skeleton width={110} height={18} style={{ marginLeft: 'auto' }} />
      </div>
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} style={{ padding: '0.95rem 1.1rem', borderBottom: '1px solid var(--line)', display: 'grid', gridTemplateColumns: '2.5fr 1.2fr 1fr 1fr', gap: '1rem', alignItems: 'center' }}>
          <div>
            <Skeleton width="72%" height={15} style={{ marginBottom: 6 }} />
            <Skeleton width="48%" height={12} />
          </div>
          <Skeleton width="85%" height={14} />
          <Skeleton width={76} height={22} radius={99} />
          <Skeleton width={80} height={14} />
        </div>
      ))}
    </div>
  );
}

export function CardGridSkeleton({ count = 8 }) {
  return (
    <div className="state-grid">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="state-card">
          <Skeleton width="30%" height={12} />
          <Skeleton width="65%" height={18} />
          <Skeleton width="50%" height={13} />
        </div>
      ))}
    </div>
  );
}

export function ReviewSkeleton() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <div className="card">
        <Skeleton width="45%" height={24} style={{ marginBottom: 8 }} />
        <Skeleton width="30%" height={14} />
      </div>
      <div className="split">
        <div className="card" style={{ minHeight: 340 }}>
          <Skeleton width="40%" height={18} style={{ marginBottom: 14 }} />
          <Skeleton width="100%" height={14} style={{ marginBottom: 8 }} />
          <Skeleton width="95%" height={14} style={{ marginBottom: 8 }} />
          <Skeleton width="88%" height={14} style={{ marginBottom: 8 }} />
          <Skeleton width="92%" height={14} />
        </div>
        <div className="card" style={{ minHeight: 340 }}>
          <Skeleton width="40%" height={18} style={{ marginBottom: 14 }} />
          <Skeleton width="100%" height={38} style={{ marginBottom: 12 }} />
          <Skeleton width="100%" height={210} />
        </div>
      </div>
    </div>
  );
}
