'use client';
import Nav from '@/components/Nav';

export function PublicLayout({ children }) {
  return (
    <div className="public-shell">
      <Nav />
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>{children}</div>
      <footer className="public-footer">
        <div
          style={{
            maxWidth: 1200,
            margin: '0 auto',
            display: 'flex',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.75rem',
          }}
        >
          <span>
            <strong style={{ color: 'var(--navy)' }}>Bharat Orders</strong> · Public Citizen Information Portal
          </span>
          <span>Real-time multilingual government orders & state circulars</span>
        </div>
      </footer>
    </div>
  );
}
