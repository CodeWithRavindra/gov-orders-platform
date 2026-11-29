'use client';
import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ROLES } from '@/lib/rbac';
import { PublicLayout } from '@/components/portal/PublicLayout';
import { AlertBanner } from '@/components/ui/ErrorState';
import { useToast } from '@/components/ui/ToastProvider';
import { ArrowLeftIcon, DashboardIcon, GlobeIcon, LogInIcon, ShieldIcon, UserCheckIcon } from '@/components/ui/Icons';

function getSafeRedirect(nextParam, role) {
  const defaultDest = role === ROLES.CITIZEN ? '/citizen' : '/dashboard';
  if (!nextParam || typeof nextParam !== 'string') return defaultDest;
  // Prevent open redirect: only allow relative internal paths starting with single '/'
  if (!nextParam.startsWith('/') || nextParam.startsWith('//')) return defaultDest;
  if (role === ROLES.CITIZEN && nextParam.startsWith('/dashboard')) return '/citizen';
  return nextParam;
}

function LoginForm() {
  const searchParams = useSearchParams();
  const nextParam = searchParams.get('next');

  const [e, setE] = useState('official@gov.in');
  const [p, setP] = useState('');
  const [m, setM] = useState('');
  const [busy, setBusy] = useState(false);
  const [existingUser, setExistingUser] = useState(null);
  const { toast } = useToast();

  useEffect(() => {
    fetch('/api/auth')
      .then((r) => r.json())
      .then((d) => {
        if (d.user) setExistingUser(d.user);
      })
      .catch(() => {});
  }, []);

  const go = async (ev) => {
    ev.preventDefault();
    setBusy(true);
    setM('');
    try {
      const r = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: e, password: p }),
      });
      const j = await r.json().catch(() => ({}));
      if (r.ok) {
        const dest = getSafeRedirect(nextParam, j.user?.role);
        toast({
          type: 'success',
          title: 'Signed in',
          message: `Redirecting ${j.user?.name} to dashboard…`,
        });
        location.href = dest;
        return;
      }
      setM(j.error || `Authentication failed (HTTP ${r.status}).`);
    } catch {
      setM('Network error while contacting authentication service.');
    } finally {
      setBusy(false);
    }
  };

  const fillDemo = (email, pass) => {
    setE(email);
    setP(pass);
    setM('');
  };

  return (
    <PublicLayout>
      <main className="public-container" style={{ display: 'grid', placeItems: 'center', paddingTop: '2.5rem' }}>
        <div style={{ width: 'min(480px, 100%)' }}>
          <Link href="/" className="mut" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, marginBottom: '0.85rem' }}>
            <ArrowLeftIcon size={14} /> Back to Home Page
          </Link>

          {existingUser && (
            <div className="card" style={{ marginBottom: '0.9rem', borderLeft: '4px solid var(--grn)' }}>
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <div>
                  <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>Already signed in as {existingUser.name}</div>
                  <div className="mut" style={{ fontSize: '0.78rem' }}>{existingUser.email} ({existingUser.role})</div>
                </div>
                <Link
                  href={existingUser.role === ROLES.CITIZEN ? '/citizen' : '/dashboard'}
                  className="btn pri sm"
                >
                  <DashboardIcon size={14} /> Open Dashboard
                </Link>
              </div>
            </div>
          )}

          <form onSubmit={go} className="card" style={{ padding: '1.65rem' }}>
            <div className="row" style={{ gap: '0.75rem', marginBottom: '0.75rem' }}>
              <div
                style={{
                  width: 42,
                  height: 42,
                  borderRadius: 10,
                  background: 'var(--navy-tint)',
                  color: 'var(--navy)',
                  display: 'grid',
                  placeItems: 'center',
                }}
              >
                <ShieldIcon size={20} />
              </div>
              <div>
                <h2 style={{ margin: 0, fontSize: '1.25rem' }}>Login / Sign In</h2>
                <div className="mut" style={{ fontSize: '0.82rem' }}>
                  Sign in to access your role dashboard
                </div>
              </div>
            </div>

            {m && (
              <div style={{ margin: '0.85rem 0' }}>
                <AlertBanner variant="error" message={m} />
              </div>
            )}

            <label htmlFor="e">Email address</label>
            <input id="e" value={e} onChange={(x) => setE(x.target.value)} type="email" required autoComplete="email" />

            <label htmlFor="p">Password</label>
            <input id="p" value={p} onChange={(x) => setP(x.target.value)} type="password" required autoComplete="current-password" />

            <button className="btn pri lg" disabled={busy} style={{ marginTop: '1.2rem', width: '100%' }}>
              <LogInIcon size={16} /> {busy ? 'Verifying credentials…' : 'Sign in & Go to Dashboard'}
            </button>

            <div style={{ marginTop: '1.35rem', paddingTop: '1rem', borderTop: '1px solid var(--line)' }}>
              <div className="mut" style={{ fontSize: '0.78rem', fontWeight: 600, marginBottom: '0.55rem' }}>
                Quick-fill demo accounts (4 RBAC roles):
              </div>
              <div className="split" style={{ gap: '0.55rem' }}>
                <button
                  type="button"
                  className="btn sm"
                  onClick={() => fillDemo('admin@gov.in', 'admin123')}
                  style={{ justifyContent: 'flex-start', textAlign: 'left' }}
                >
                  <ShieldIcon size={14} />
                  <span>
                    <strong>Super Admin</strong>
                    <span className="mut" style={{ display: 'block', fontSize: '0.71rem' }}>admin@gov.in</span>
                  </span>
                </button>
                <button
                  type="button"
                  className="btn sm"
                  onClick={() => fillDemo('official@gov.in', 'official123')}
                  style={{ justifyContent: 'flex-start', textAlign: 'left' }}
                >
                  <UserCheckIcon size={14} />
                  <span>
                    <strong>Gov. Official</strong>
                    <span className="mut" style={{ display: 'block', fontSize: '0.71rem' }}>official@gov.in</span>
                  </span>
                </button>
                <button
                  type="button"
                  className="btn sm"
                  onClick={() => fillDemo('reviewer@gov.in', 'reviewer123')}
                  style={{ justifyContent: 'flex-start', textAlign: 'left' }}
                >
                  <UserCheckIcon size={14} />
                  <span>
                    <strong>Reviewer</strong>
                    <span className="mut" style={{ display: 'block', fontSize: '0.71rem' }}>reviewer@gov.in</span>
                  </span>
                </button>
                <button
                  type="button"
                  className="btn sm"
                  onClick={() => fillDemo('citizen@gov.in', 'citizen123')}
                  style={{ justifyContent: 'flex-start', textAlign: 'left' }}
                >
                  <GlobeIcon size={14} />
                  <span>
                    <strong>Citizen</strong>
                    <span className="mut" style={{ display: 'block', fontSize: '0.71rem' }}>citizen@gov.in</span>
                  </span>
                </button>
              </div>
            </div>
          </form>
        </div>
      </main>
    </PublicLayout>
  );
}

export default function Login() {
  return (
    <Suspense fallback={<PublicLayout><div className="public-container" /></PublicLayout>}>
      <LoginForm />
    </Suspense>
  );
}
