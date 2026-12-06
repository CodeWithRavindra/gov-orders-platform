'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ROLES } from '@/lib/rbac';
import { RoleBadge } from './ui/Badge';
import { LanguageSwitcher, ThemeSwitcher } from './ui/PortalControls';
import {
  DashboardIcon,
  GlobeIcon,
  LogInIcon,
  LogOutIcon,
  MenuIcon,
  SearchIcon,
  ShieldIcon,
  CloseIcon,
} from './ui/Icons';

const PORTAL_LINKS = [
  { href: '/', label: 'Home' },
  { href: '/orders', label: 'All Orders' },
  { href: '/states', label: 'State Portals' },
  { href: '/departments', label: 'Departments' },
  { href: '/categories', label: 'Categories' },
  { href: '/notifications', label: 'Notifications' },
  { href: '/citizen/assistant', label: 'AI Assistant' },
  { href: '/about', label: 'About Us' },
  { href: '/help', label: 'Help Centre' },
  { href: '/contact', label: 'Contact Us' },
];

export default function Nav() {
  const pathname = usePathname();
  const router = useRouter();
  const [u, setU] = useState(null);
  const [q, setQ] = useState('');
  const [mobileMenu, setMobileMenu] = useState(false);

  useEffect(() => {
    fetch('/api/auth')
      .then((r) => r.json())
      .then((d) => setU(d.user || null))
      .catch(() => {});
  }, []);

  const out = async () => {
    await fetch('/api/auth', { method: 'DELETE' });
    location.href = '/';
  };

  const onSearch = (e) => {
    e.preventDefault();
    const term = q.trim();
    router.push(term ? `/search?q=${encodeURIComponent(term)}` : '/search');
    setMobileMenu(false);
  };

  const dashHref = u?.role === ROLES.CITIZEN ? '/citizen' : '/dashboard';

  return (
    <header className="public-header no-print">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>
      <div className="tri" />

      {/* Top Accessibility, Language & Theme Utility Bar */}
      <div className="gov-utility-bar">
        <div className="gov-utility-inner">
          <div className="row" style={{ gap: '0.65rem' }}>
            <span style={{ fontWeight: 600 }}>Bharat Orders · Multilingual Gazette &amp; Public Circulars</span>
            <span className="desktop-only" style={{ opacity: 0.65 }}>|</span>
            <Link href="/accessibility" className="desktop-only" style={{ textDecoration: 'underline' }}>
              Accessibility &amp; Screen Reader
            </Link>
            <Link href="/sitemap" className="desktop-only" style={{ textDecoration: 'underline' }}>
              Sitemap
            </Link>
          </div>
          <div className="row" style={{ gap: '0.5rem' }}>
            <LanguageSwitcher compact id="header-lang-select" />
            <ThemeSwitcher compact />
          </div>
        </div>
      </div>

      {/* Main Header Row */}
      <div className="public-header-inner">
        <Link href="/" className="row" style={{ gap: '0.7rem', marginRight: 'auto', minWidth: 0 }}>
          <span
            style={{
              width: 38,
              height: 38,
              borderRadius: 8,
              background: 'var(--brand-solid)',
              color: '#FFFFFF',
              display: 'grid',
              placeItems: 'center',
              fontFamily: 'var(--font-serif)',
              fontWeight: 700,
              fontSize: '1rem',
              borderBottom: '3px solid var(--saffron)',
              flexShrink: 0,
            }}
          >
            BO
          </span>
          <div style={{ minWidth: 0 }}>
            <div
              style={{
                fontFamily: 'var(--font-serif)',
                fontWeight: 700,
                fontSize: '1.14rem',
                color: 'var(--navy)',
                lineHeight: 1.15,
              }}
            >
              Bharat Orders
            </div>
            <div className="mut" style={{ fontSize: '0.73rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              Digital Circulars, Gazette &amp; Citizen Portal
            </div>
          </div>
        </Link>

        {/* Global Search Bar (Desktop) */}
        <form onSubmit={onSearch} className="desktop-only" style={{ position: 'relative', width: 250 }}>
          <SearchIcon
            size={15}
            style={{
              position: 'absolute',
              left: 10,
              top: '50%',
              transform: 'translateY(-50%)',
              color: 'var(--mut)',
              pointerEvents: 'none',
            }}
          />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search orders, states…"
            aria-label="Search government orders"
            style={{ paddingLeft: '2rem', paddingTop: '0.38rem', paddingBottom: '0.38rem', fontSize: '0.82rem' }}
          />
        </form>

        <div className="row" style={{ gap: '0.45rem' }}>
          {u ? (
            <>
              <span className="desktop-only">
                <RoleBadge role={u.role} />
              </span>
              <Link href={dashHref} className="btn pri sm">
                <DashboardIcon size={14} /> Dashboard
              </Link>
              <button type="button" className="btn sm" onClick={out}>
                <LogOutIcon size={14} /> <span className="desktop-only">Sign out ({u.name.split(' ')[0]})</span>
              </button>
            </>
          ) : (
            <>
              <Link href="/login?portal=user" className="btn sm desktop-only">
                <GlobeIcon size={14} /> Citizen Sign In
              </Link>
              <Link href="/login?portal=admin" className="btn pri sm">
                <ShieldIcon size={14} /> Staff Sign In
              </Link>
            </>
          )}

          <button
            type="button"
            className="btn ghost sm mobile-only"
            onClick={() => setMobileMenu((v) => !v)}
            aria-label={mobileMenu ? 'Close portal menu' : 'Open portal menu'}
            aria-expanded={mobileMenu}
          >
            {mobileMenu ? <CloseIcon size={18} /> : <MenuIcon size={18} />}
          </button>
        </div>
      </div>

      {/* Primary Portal Navigation Bar */}
      <nav className="public-nav-bar desktop-only" aria-label="Main Portal Navigation">
        <div className="public-nav-inner">
          {PORTAL_LINKS.map((item) => {
            const active =
              item.href === '/'
                ? pathname === '/'
                : pathname === item.href || pathname?.startsWith(`${item.href}/`);
            return (
              <Link key={item.href} href={item.href} className={`nav-pill ${active ? 'active' : ''}`}>
                {item.label}
              </Link>
            );
          })}
          <Link
            href="/search"
            className={`nav-pill sp ${pathname === '/search' ? 'active' : ''}`}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
          >
            <SearchIcon size={13} /> Advanced Search
          </Link>
        </div>
      </nav>

      {/* Mobile Drawer */}
      {mobileMenu && (
        <div
          className="mobile-only"
          style={{
            display: 'block',
            padding: '0.85rem 1.25rem 1rem',
            borderTop: '1px solid var(--line)',
            background: 'var(--surface)',
          }}
        >
          <form onSubmit={onSearch} style={{ position: 'relative', marginBottom: '0.75rem' }}>
            <SearchIcon
              size={15}
              style={{
                position: 'absolute',
                left: 10,
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--mut)',
                pointerEvents: 'none',
              }}
            />
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search orders, states, departments…"
              aria-label="Search government orders"
              style={{ paddingLeft: '2rem' }}
            />
          </form>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.4rem' }}>
            {PORTAL_LINKS.map((item) => {
              const active = item.href === '/' ? pathname === '/' : pathname?.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileMenu(false)}
                  className={`nav-pill ${active ? 'active' : ''}`}
                >
                  {item.label}
                </Link>
              );
            })}
            <Link href="/search" onClick={() => setMobileMenu(false)} className="nav-pill">
              Search
            </Link>
            {!u && (
              <Link href="/login?portal=user" onClick={() => setMobileMenu(false)} className="nav-pill">
                <LogInIcon size={13} /> Citizen Sign In
              </Link>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
