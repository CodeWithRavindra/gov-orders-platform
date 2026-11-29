'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ROLES } from '@/lib/rbac';
import { RoleBadge } from './ui/Badge';
import { DashboardIcon, GlobeIcon, LogInIcon, LogOutIcon } from './ui/Icons';

export default function Nav() {
  const [u, setU] = useState(null);

  useEffect(() => {
    fetch('/api/auth')
      .then((r) => r.json())
      .then((d) => setU(d.user))
      .catch(() => {});
  }, []);

  const out = async () => {
    await fetch('/api/auth', { method: 'DELETE' });
    location.href = '/';
  };

  const dashHref = u?.role === ROLES.CITIZEN ? '/citizen' : '/dashboard';

  return (
    <header className="public-header">
      <div className="tri" />
      <div className="public-header-inner">
        <Link href="/" className="row" style={{ gap: '0.7rem', marginRight: 'auto' }}>
          <span
            style={{
              width: 34,
              height: 34,
              borderRadius: 8,
              background: 'var(--navy)',
              color: '#fff',
              display: 'grid',
              placeItems: 'center',
              fontFamily: 'var(--font-serif)',
              fontWeight: 700,
              fontSize: '0.95rem',
            }}
          >
            BO
          </span>
          <div>
            <div style={{ fontFamily: 'var(--font-serif)', fontWeight: 700, fontSize: '1.1rem', color: 'var(--navy)', lineHeight: 1.1 }}>
              Bharat Orders
            </div>
            <div className="mut" style={{ fontSize: '0.74rem' }}>
              Official Public Gazette &amp; Multilingual Circulars
            </div>
          </div>
        </Link>

        <div className="row" style={{ gap: '0.55rem' }}>
          <Link href="/#states" className="btn ghost sm desktop-only">
            <GlobeIcon size={15} /> States Directory
          </Link>
          <Link href="/#gazette" className="btn ghost sm desktop-only">
            Published Orders
          </Link>
          {u ? (
            <>
              <span className="desktop-only">
                <RoleBadge role={u.role} />
              </span>
              <Link href={dashHref} className="btn pri sm">
                <DashboardIcon size={15} /> Dashboard
              </Link>
              <button type="button" className="btn sm" onClick={out}>
                <LogOutIcon size={15} /> Sign out ({u.name.split(' ')[0]})
              </button>
            </>
          ) : (
            <>
              <Link href="/login" className="btn sm">
                Log in
              </Link>
              <Link href="/signin" className="btn pri sm">
                <LogInIcon size={15} /> Sign in
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
