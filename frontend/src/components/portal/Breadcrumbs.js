import Link from 'next/link';
import { ChevronRightIcon } from '@/components/ui/Icons';

export function Breadcrumbs({ items = [] }) {
  return (
    <nav className="breadcrumbs no-print" aria-label="Breadcrumb">
      <Link href="/">Home</Link>
      {items.map((item, idx) => (
        <span key={item.label} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
          <ChevronRightIcon size={13} />
          {item.href && idx < items.length - 1 ? (
            <Link href={item.href}>{item.label}</Link>
          ) : (
            <span style={{ color: 'var(--ink)', fontWeight: 600 }}>{item.label}</span>
          )}
        </span>
      ))}
    </nav>
  );
}
