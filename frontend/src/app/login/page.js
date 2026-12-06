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
  if (!nextParam.startsWith('/') || nextParam.startsWith('//')) return defaultDest;
  if (role === ROLES.CITIZEN && nextParam.startsWith('/dashboard')) return '/citizen';
  return nextParam;
}

const OAUTH_ERRORS = {
  google_not_configured:
    'Google OAuth is not configured yet. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in backend/.env or Vercel Environment Variables.',
  google_cancelled: 'Google sign-in was cancelled.',
  invalid_oauth_state: 'Security check failed (expired or invalid OAuth state). Please try again.',
  google_token_failed: 'Failed to exchange authorization code with Google.',
  email_unverified: 'Your Google account email must be verified before signing in.',
  account_deactivated: 'This account has been deactivated. Contact a Super Administrator.',
  admin_access_required:
    'This Google account does not have Admin/Staff access yet. Sign in as User, use official credentials (e.g. admin@gov.in), or add this email to ADMIN_GOOGLE_EMAILS.',
  google_failed: 'Google authentication failed. Please try again.',
};

function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" style={{ flexShrink: 0 }}>
      <path fill="#4285F4" d="M23.745 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-8.97z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z" />
      <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z" />
      <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z" />
    </svg>
  );
}

function LoginForm() {
  const searchParams = useSearchParams();
  const nextParam = searchParams.get('next');
  const portalParam = searchParams.get('portal');
  const oauthErrorCode = searchParams.get('error');
  const oauthErrorDetail = searchParams.get('detail');

  const initialPortal =
    portalParam === 'admin' || portalParam === 'user'
      ? portalParam
      : nextParam?.startsWith('/dashboard')
        ? 'admin'
        : 'user';

  const [portal, setPortal] = useState(initialPortal);
  const [e, setE] = useState('');
  const [p, setP] = useState('');
  const [m, setM] = useState(
    oauthErrorCode
      ? `${OAUTH_ERRORS[oauthErrorCode] || 'Sign-in error.'}${oauthErrorDetail ? ` (${oauthErrorDetail})` : ''}`
      : ''
  );
  const [busy, setBusy] = useState(false);
  const [existingUser, setExistingUser] = useState(null);
  const [googleEnabled, setGoogleEnabled] = useState(true);
  const [demoEnabled, setDemoEnabled] = useState(false);
  const { toast } = useToast();

  useEffect(() => {
    if (portalParam === 'admin' || portalParam === 'user') {
      setPortal(portalParam);
    }
  }, [portalParam]);

  useEffect(() => {
    if (oauthErrorCode) {
      setM(`${OAUTH_ERRORS[oauthErrorCode] || 'Google sign-in failed.'}${oauthErrorDetail ? ` (${oauthErrorDetail})` : ''}`);
    }
  }, [oauthErrorCode, oauthErrorDetail]);

  useEffect(() => {
    fetch('/api/auth')
      .then((r) => r.json())
      .then((d) => {
        if (d.user) setExistingUser(d.user);
        if (typeof d.googleEnabled === 'boolean') setGoogleEnabled(d.googleEnabled);
        if (typeof d.demoEnabled === 'boolean') {
          setDemoEnabled(d.demoEnabled);
          if (d.demoEnabled) {
            setE((prev) => prev || (initialPortal === 'admin' ? 'official@gov.in' : 'citizen@gov.in'));
          }
        }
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

  const selectPortal = (nextPortal) => {
    setPortal(nextPortal);
    setM('');
    if (demoEnabled && !p && (e === 'official@gov.in' || e === 'citizen@gov.in' || !e)) {
      setE(nextPortal === 'admin' ? 'official@gov.in' : 'citizen@gov.in');
    }
  };

  const startGoogleLogin = () => {
    const params = new URLSearchParams();
    params.set('portal', portal);
    if (nextParam) params.set('next', nextParam);
    location.href = `/api/auth/google?${params.toString()}`;
  };

  const fillDemo = (email, pass, demoPortal) => {
    setPortal(demoPortal);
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
                  {portal === 'admin'
                    ? 'Staff & Super Admin access for order publishing & translation workflow'
                    : 'Citizen portal to browse, search & read verified public orders'}
                </div>
              </div>
            </div>

            <div
              role="tablist"
              aria-label="Sign-in account type"
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: '0.45rem',
                padding: '0.3rem',
                borderRadius: 10,
                background: 'var(--bg-subtle)',
                border: '1px solid var(--line)',
                marginBottom: '0.9rem',
              }}
            >
              <button
                type="button"
                role="tab"
                aria-selected={portal === 'user'}
                className={`btn sm ${portal === 'user' ? 'pri' : ''}`}
                onClick={() => selectPortal('user')}
                style={{
                  justifyContent: 'center',
                  border: portal === 'user' ? undefined : 'none',
                  background: portal === 'user' ? undefined : 'transparent',
                }}
              >
                <GlobeIcon size={14} />
                <span>Sign in as User</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={portal === 'admin'}
                className={`btn sm ${portal === 'admin' ? 'pri' : ''}`}
                onClick={() => selectPortal('admin')}
                style={{
                  justifyContent: 'center',
                  border: portal === 'admin' ? undefined : 'none',
                  background: portal === 'admin' ? undefined : 'transparent',
                }}
              >
                <ShieldIcon size={14} />
                <span>Sign in as Admin</span>
              </button>
            </div>

            {m && (
              <div style={{ margin: '0.85rem 0' }}>
                <AlertBanner variant="error" message={m} />
              </div>
            )}

            <button
              type="button"
              className="btn lg"
              disabled={busy}
              onClick={startGoogleLogin}
              style={{
                width: '100%',
                marginTop: '0.2rem',
                justifyContent: 'center',
                gap: '0.65rem',
                fontWeight: 600,
              }}
            >
              <GoogleMark />
              <span>{portal === 'admin' ? 'Continue with Google as Admin' : 'Continue with Google as User'}</span>
            </button>

            {portal === 'admin' && (
              <div className="mut" style={{ fontSize: '0.73rem', marginTop: '0.4rem', textAlign: 'center' }}>
                Admin Google login requires an authorized staff role or email listed in <code>ADMIN_GOOGLE_EMAILS</code>.
              </div>
            )}

            {!googleEnabled && (
              <div className="mut" style={{ fontSize: '0.74rem', marginTop: '0.4rem', textAlign: 'center' }}>
                Set <code>GOOGLE_CLIENT_ID</code> &amp; <code>GOOGLE_CLIENT_SECRET</code> in environment variables to enable Google OAuth.
              </div>
            )}

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', margin: '1rem 0 0.3rem' }}>
              <div style={{ flex: 1, height: 1, background: 'var(--line)' }} />
              <span className="mut" style={{ fontSize: '0.76rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                or with email
              </span>
              <div style={{ flex: 1, height: 1, background: 'var(--line)' }} />
            </div>

            <label htmlFor="e">Email address</label>
            <input id="e" value={e} onChange={(x) => setE(x.target.value)} type="email" required autoComplete="email" />

            <label htmlFor="p">Password</label>
            <input id="p" value={p} onChange={(x) => setP(x.target.value)} type="password" required autoComplete="current-password" />

            <button className="btn pri lg" disabled={busy} style={{ marginTop: '1.2rem', width: '100%' }}>
              <LogInIcon size={16} />{' '}
              {busy
                ? 'Verifying credentials…'
                : portal === 'admin'
                  ? 'Sign in to Admin Dashboard'
                  : 'Sign in to User Portal'}
            </button>

            {demoEnabled && (
              <div style={{ marginTop: '1.35rem', paddingTop: '1rem', borderTop: '1px solid var(--line)' }}>
                <div className="mut" style={{ fontSize: '0.78rem', fontWeight: 600, marginBottom: '0.55rem' }}>
                  Quick-fill demo accounts (development / non-production):
                </div>
                <div className="split" style={{ gap: '0.55rem' }}>
                  <button
                    type="button"
                    className="btn sm"
                    onClick={() => fillDemo('admin@gov.in', 'admin123', 'admin')}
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
                    onClick={() => fillDemo('official@gov.in', 'official123', 'admin')}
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
                    onClick={() => fillDemo('reviewer@gov.in', 'reviewer123', 'admin')}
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
                    onClick={() => fillDemo('citizen@gov.in', 'citizen123', 'user')}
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
            )}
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
