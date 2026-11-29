'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { PERMISSIONS, ROLES, hasPermission } from '@/lib/rbac';
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  CloseIcon,
  DashboardIcon,
  FileTextIcon,
  GlobeIcon,
  LogOutIcon,
  ShieldIcon,
  UploadIcon,
} from '@/components/ui/Icons';

export function Sidebar({
  user,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
  onSignOut,
  reviewCount = 0,
}) {
  const pathname = usePathname();
  const initials = (user?.name || 'GO')
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const canCreate = hasPermission(user, PERMISSIONS.ORDERS_CREATE);
  const isSuperAdmin = user?.role === ROLES.SUPER_ADMIN;

  const navItems = [
    {
      label: user?.role === ROLES.TRANSLATION_REVIEWER ? 'Assigned Tasks' : 'Orders Workspace',
      href: '/dashboard',
      icon: <DashboardIcon size={18} />,
      badge: user?.role === ROLES.TRANSLATION_REVIEWER && reviewCount > 0 ? reviewCount : null,
      active: pathname === '/dashboard',
    },
    ...(canCreate
      ? [
          {
            label: 'Upload Order',
            href: '/dashboard/new',
            icon: <UploadIcon size={18} />,
            active: pathname === '/dashboard/new',
          },
        ]
      : []),
    ...(isSuperAdmin
      ? [
          {
            label: 'Admin & Users',
            href: '/dashboard/admin',
            icon: <ShieldIcon size={18} />,
            active: pathname === '/dashboard/admin',
          },
        ]
      : []),
  ];

  return (
    <>
      <div className={`sidebar-backdrop ${mobileOpen ? 'open' : ''}`} onClick={onCloseMobile} />
      <aside className={`sidebar ${collapsed ? 'collapsed' : ''} ${mobileOpen ? 'open' : ''}`} aria-label="Primary navigation">
        <div className="sidebar-head">
          <Link href="/dashboard" className="sidebar-brand" onClick={onCloseMobile}>
            <span className="brand-emblem">BO</span>
            {!collapsed && (
              <span style={{ display: 'flex', flexDirection: 'column', lineHeight: 1.15 }}>
                <span>Bharat Orders</span>
                <span style={{ fontSize: '0.68rem', fontWeight: 500, color: '#94a3b8' }}>GovTech Console</span>
              </span>
            )}
          </Link>

          <button
            type="button"
            className="btn ghost sm desktop-only"
            onClick={onToggleCollapse}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            style={{ color: '#94a3b8', padding: '0.3rem' }}
          >
            {collapsed ? <ChevronRightIcon size={16} /> : <ChevronLeftIcon size={16} />}
          </button>

          <button
            type="button"
            className="btn ghost sm mobile-only"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
            style={{ color: '#cbd5e1', padding: '0.3rem' }}
          >
            <CloseIcon size={18} />
          </button>
        </div>

        <nav className="sidebar-nav">
          {!collapsed && <div className="sidebar-section">Operations</div>}
          {navItems.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={`sidebar-link ${item.active ? 'active' : ''}`}
              title={collapsed ? item.label : undefined}
              onClick={onCloseMobile}
            >
              {item.icon}
              {!collapsed && <span style={{ flex: 1 }}>{item.label}</span>}
              {!collapsed && item.badge && (
                <span
                  className="num"
                  style={{
                    background: 'var(--red-bright)',
                    color: '#fff',
                    fontSize: '0.7rem',
                    fontWeight: 700,
                    padding: '0.1rem 0.45rem',
                    borderRadius: 99,
                  }}
                >
                  {item.badge}
                </span>
              )}
            </Link>
          ))}

          {!collapsed && <div className="sidebar-section" style={{ marginTop: '0.65rem' }}>Citizen Portal</div>}
          <Link href="/" className="sidebar-link" title={collapsed ? 'Public Gazette Portal' : undefined} onClick={onCloseMobile}>
            <GlobeIcon size={18} />
            {!collapsed && <span>Public Gazette Portal</span>}
          </Link>
          <Link href="/state/DL" className="sidebar-link" title={collapsed ? 'State Gazettes' : undefined} onClick={onCloseMobile}>
            <FileTextIcon size={18} />
            {!collapsed && <span>State Gazettes</span>}
          </Link>
        </nav>

        <div className="sidebar-foot">
          <div className="sidebar-user">
            <div className="avatar">{initials}</div>
            {!collapsed && (
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ color: '#fff', fontWeight: 600, fontSize: '0.84rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {user?.name || 'Government Staff'}
                </div>
                <div style={{ fontSize: '0.73rem', color: '#94a3b8', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {user?.dept || user?.email}
                </div>
              </div>
            )}
          </div>
          <button
            type="button"
            className="sidebar-link"
            onClick={onSignOut}
            style={{ marginTop: '0.35rem', color: '#fca5a5' }}
            title={collapsed ? 'Sign out' : undefined}
          >
            <LogOutIcon size={17} />
            {!collapsed && <span>Sign out</span>}
          </button>
        </div>
      </aside>
    </>
  );
}
