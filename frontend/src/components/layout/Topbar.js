'use client';
import Link from 'next/link';
import { PERMISSIONS, hasPermission } from '@/lib/rbac';
import { RoleBadge } from '@/components/ui/Badge';
import { ThemeSwitcher } from '@/components/ui/PortalControls';
import { MenuIcon, PlusIcon, SearchIcon } from '@/components/ui/Icons';
import { NotificationDropdown } from './NotificationDropdown';

export function Topbar({
  title,
  subtitle,
  user,
  searchQuery,
  onSearchChange,
  orders = [],
  liveEvents = [],
  onOpenMobileMenu,
}) {
  const canCreate = hasPermission(user, PERMISSIONS.ORDERS_CREATE);

  return (
    <header className="topbar">
      <button
        type="button"
        className="btn ghost mobile-only"
        onClick={onOpenMobileMenu}
        aria-label="Open navigation menu"
        style={{ padding: '0.4rem' }}
      >
        <MenuIcon size={20} />
      </button>

      <div style={{ minWidth: 0 }}>
        <div className="row" style={{ gap: '0.5rem', flexWrap: 'nowrap' }}>
          <h2 style={{ margin: 0, fontSize: '1.05rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {title}
          </h2>
          {user?.role && (
            <span className="desktop-only">
              <RoleBadge role={user.role} />
            </span>
          )}
        </div>
        {subtitle && (
          <div className="mut desktop-only" style={{ fontSize: '0.78rem', lineHeight: 1.2 }}>
            {subtitle}
          </div>
        )}
      </div>

      {typeof onSearchChange === 'function' && (
        <div className="desktop-only" style={{ position: 'relative', width: 260, marginLeft: '1rem' }}>
          <SearchIcon
            size={15}
            style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--mut)', pointerEvents: 'none' }}
          />
          <input
            type="search"
            value={searchQuery || ''}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Quick search orders…"
            aria-label="Quick search orders"
            style={{ paddingLeft: '2rem', paddingTop: '0.4rem', paddingBottom: '0.4rem', fontSize: '0.84rem' }}
          />
        </div>
      )}

      <div className="row sp" style={{ gap: '0.65rem', flexWrap: 'nowrap' }}>
        <ThemeSwitcher compact />
        <NotificationDropdown orders={orders} liveEvents={liveEvents} />

        {canCreate && (
          <Link href="/dashboard/new" className="btn pri sm">
            <PlusIcon size={15} />
            <span className="desktop-only">New Order</span>
          </Link>
        )}
      </div>
    </header>
  );
}
