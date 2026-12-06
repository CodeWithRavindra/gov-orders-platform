'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { STATES, fmt } from '@/lib/constants';
import { PublicLayout } from '@/components/portal/PublicLayout';
import { Breadcrumbs } from '@/components/portal/Breadcrumbs';
import { StatusBadge } from '@/components/ui/Badge';
import { AlertBanner, ErrorState } from '@/components/ui/ErrorState';
import { useToast } from '@/components/ui/ToastProvider';
import {
  CheckCircleIcon,
  CopyIcon,
  DownloadIcon,
  ExternalLinkIcon,
  FileTextIcon,
  HistoryIcon,
  ShieldIcon,
} from '@/components/ui/Icons';

const VALIDITY_THEME = {
  VALID: { label: 'Authentic · Valid Public Gazette Record', badge: 'published', color: 'var(--grn)' },
  AMENDED: { label: 'Authentic · Amended (Active Updated Version)', badge: 'amended', color: 'var(--brand-solid)' },
  SUPERSEDED: { label: 'Superseded by Newer Government Order', badge: 'superseded', color: 'var(--amb)' },
  SUPERSEDED_VERSION: { label: 'Historical Version · Newer Amendment Exists', badge: 'superseded', color: 'var(--amb)' },
  WITHDRAWN: { label: 'Withdrawn · No Longer Active', badge: 'withdrawn', color: 'var(--red)' },
  UNPUBLISHED: { label: 'Not Published to Public Gazette', badge: 'pending', color: 'var(--amb)' },
  NOT_FOUND: { label: 'Verification Record Not Found', badge: 'failed', color: 'var(--red)' },
};

export default function PublicVerifyOrderPage() {
  const { id } = useParams();
  const searchParams = useSearchParams();
  const requestedV = searchParams?.get('v') || '';

  const [info, setInfo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const { toast } = useToast();

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = requestedV ? `?v=${encodeURIComponent(requestedV)}` : '';
      const r = await fetch(`/api/public/verify/${encodeURIComponent(id)}${qs}`);
      const data = await r.json().catch(() => ({}));
      if (r.status === 404 && !data.exists) {
        setInfo(data);
        return;
      }
      if (!r.ok && !data.validityStatus) {
        throw new Error(data.error || 'Verification service unavailable.');
      }
      setInfo(data);
    } catch (err) {
      setError(err.message || 'Unable to verify document.');
    } finally {
      setLoading(false);
    }
  }, [id, requestedV]);

  useEffect(() => {
    load();
  }, [load]);

  const theme = VALIDITY_THEME[info?.validityStatus] || VALIDITY_THEME.UNPUBLISHED;
  const qrImgSrc = `/api/public/verify/${encodeURIComponent(id)}/qr${requestedV ? `?v=${encodeURIComponent(requestedV)}` : ''}`;

  const copySha = async () => {
    if (!info?.sha256) return;
    try {
      await navigator.clipboard.writeText(info.sha256);
      toast({ type: 'success', title: 'Checksum Copied', message: 'SHA-256 checksum copied to clipboard.' });
    } catch {}
  };

  return (
    <PublicLayout>
      <div className="public-hero" style={{ paddingBottom: '1.35rem' }}>
        <div className="public-container" style={{ paddingTop: '1rem', paddingBottom: 0 }}>
          <Breadcrumbs
            items={[
              { label: 'All Orders', href: '/orders' },
              { label: 'Document Authenticity Verification' },
            ]}
          />
          <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-end', gap: '1rem', flexWrap: 'wrap' }}>
            <div>
              <span className="badge info" style={{ marginBottom: '0.45rem' }}>
                <ShieldIcon size={12} /> Cryptographic &amp; Registry Verification
              </span>
              <h1 style={{ margin: 0, fontSize: 'clamp(1.5rem, 2.8vw, 2.1rem)' }}>
                Official Order Verification
              </h1>
              <p className="mut" style={{ margin: '0.3rem 0 0' }}>
                Public QR registry confirming official publication status, immutable version, SHA-256 fingerprint,
                and amendment/supersession notices.
              </p>
            </div>
            {info?.verified && (
              <Link href={`/orders/${info.orderId}`} className="btn pri sm">
                <FileTextIcon size={14} /> Open Full Order Reader <ExternalLinkIcon size={12} />
              </Link>
            )}
          </div>
        </div>
      </div>

      <main className="public-container" style={{ paddingTop: '1.25rem' }}>
        {loading ? (
          <div className="card">Verifying official document registry…</div>
        ) : error ? (
          <ErrorState title="Verification Error" message={error} onRetry={load} />
        ) : !info?.exists || info.validityStatus === 'UNPUBLISHED' ? (
          <AlertBanner
            type="warning"
            title={theme.label}
            message={
              info?.message ||
              'No published government order matches this QR identifier, or the document has not been published.'
            }
          />
        ) : (
          <div className="order-reader-grid" style={{ alignItems: 'start' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              {/* Primary Verification Seal Card */}
              <div className="card" style={{ borderLeft: `5px solid ${theme.color}` }}>
                <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                  <div className="row" style={{ gap: '0.5rem', color: theme.color, fontWeight: 700, fontSize: '1.05rem' }}>
                    <CheckCircleIcon size={20} />
                    <span>{theme.label}</span>
                  </div>
                  <StatusBadge status={info.validityStatus} />
                </div>

                {info.validityStatus === 'WITHDRAWN' && (
                  <AlertBanner
                    type="danger"
                    title="Order Withdrawn"
                    message={`This order was officially withdrawn on ${fmt(info.withdrawnInfo?.at)}${info.withdrawnInfo?.reason ? `: ${info.withdrawnInfo.reason}` : '.'}`}
                  />
                )}

                {info.validityStatus === 'SUPERSEDED' && (
                  <AlertBanner
                    type="warning"
                    title="Order Superseded"
                    message={`This order has been superseded${info.supersededBy?.orderNumber ? ` by ${info.supersededBy.orderNumber}` : ''}${info.supersededBy?.reason ? ` (${info.supersededBy.reason})` : ''}.`}
                  />
                )}

                {info.validityStatus === 'SUPERSEDED_VERSION' && (
                  <AlertBanner
                    type="info"
                    title="Viewing Archived Immutable Snapshot"
                    message={`You inspected v${info.inspectedVersionNumber}. The latest active official version is v${info.currentVersionNumber}.`}
                  />
                )}

                <div
                  style={{
                    display: 'grid',
                    gap: '0.85rem',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                    marginTop: '0.75rem',
                  }}
                >
                  <div>
                    <div className="mut" style={{ fontSize: '0.75rem' }}>Official Order Number</div>
                    <strong className="num" style={{ fontSize: '1.05rem', color: 'var(--navy)' }}>{info.orderNumber}</strong>
                  </div>
                  <div>
                    <div className="mut" style={{ fontSize: '0.75rem' }}>Issuing Department</div>
                    <strong>{info.department}</strong>
                  </div>
                  <div>
                    <div className="mut" style={{ fontSize: '0.75rem' }}>Publication Timestamp</div>
                    <strong className="num">{fmt(info.publishedAt)}</strong>
                  </div>
                  <div>
                    <div className="mut" style={{ fontSize: '0.75rem' }}>Current Version / Inspected</div>
                    <strong className="num">
                      v{info.currentVersionNumber} ({info.currentVersionId})
                      {info.inspectedVersionNumber !== info.currentVersionNumber
                        ? ` · Viewing v${info.inspectedVersionNumber}`
                        : ''}
                    </strong>
                  </div>
                </div>

                <div style={{ marginTop: '1rem', paddingTop: '0.85rem', borderTop: '1px solid var(--line)' }}>
                  <div className="mut" style={{ fontSize: '0.75rem', marginBottom: 4 }}>Document Title</div>
                  <div style={{ fontWeight: 700, color: 'var(--navy)', fontSize: '1.02rem' }}>{info.title}</div>
                  {info.amendmentNote && (
                    <div style={{ marginTop: '0.45rem', fontSize: '0.85rem' }}>
                      <strong>Amendment Summary:</strong> {info.amendmentNote}
                    </div>
                  )}
                  {info.supersededBy?.orderId && (
                    <div style={{ marginTop: '0.5rem' }}>
                      <Link href={`/verify/${info.supersededBy.orderId}`} className="btn sm">
                        Verify Replacement Order {info.supersededBy.orderNumber || ''} <ExternalLinkIcon size={12} />
                      </Link>
                    </div>
                  )}
                </div>

                <div style={{ marginTop: '1rem', paddingTop: '0.85rem', borderTop: '1px solid var(--line)' }}>
                  <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                    <span className="mut" style={{ fontSize: '0.75rem' }}>SHA-256 Document Integrity Checksum</span>
                    <button type="button" className="btn ghost sm" onClick={copySha}>
                      <CopyIcon size={12} /> Copy SHA-256
                    </button>
                  </div>
                  <code
                    style={{
                      display: 'block',
                      padding: '0.55rem 0.7rem',
                      borderRadius: 6,
                      background: 'var(--surface-muted)',
                      border: '1px solid var(--line)',
                      wordBreak: 'break-all',
                      fontSize: '0.78rem',
                    }}
                  >
                    {info.sha256}
                  </code>
                  {info.contentSha256 && info.contentSha256 !== info.sha256 && (
                    <div className="mut" style={{ fontSize: '0.73rem', marginTop: 6, wordBreak: 'break-all' }}>
                      Published Content &amp; Approved Translations Hash: <code>{info.contentSha256}</code>
                    </div>
                  )}
                </div>

                {info.states?.length > 0 && (
                  <div className="chips" style={{ marginTop: '0.85rem' }}>
                    {info.states.map((c) => (
                      <Link key={c} href={`/state/${c}`} className="badge neutral">
                        {STATES.find((s) => s.code === c)?.name || c}
                      </Link>
                    ))}
                  </div>
                )}
              </div>

              {/* Immutable Versions Timeline */}
              {info.versions?.length > 0 && (
                <div className="card">
                  <h3 style={{ margin: '0 0 0.75rem', fontSize: '1rem', color: 'var(--navy)', display: 'flex', alignItems: 'center', gap: 6 }}>
                    <HistoryIcon size={16} /> Immutable Published Versions ({info.versions.length})
                  </h3>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
                    {info.versions.map((ver) => {
                      const active = Number(ver.versionNumber) === Number(info.inspectedVersionNumber);
                      return (
                        <div
                          key={ver.versionId}
                          className="row"
                          style={{
                            justifyContent: 'space-between',
                            padding: '0.6rem 0.75rem',
                            borderRadius: 6,
                            border: `1px solid ${active ? 'var(--brand-solid)' : 'var(--line)'}`,
                            background: active ? 'var(--surface-muted)' : 'transparent',
                            gap: '0.5rem',
                          }}
                        >
                          <div>
                            <div className="row" style={{ gap: '0.45rem' }}>
                              <strong className="num">v{ver.versionNumber}</strong>
                              <StatusBadge status={ver.validityStatus} />
                              <span className="mut num" style={{ fontSize: '0.75rem' }}>{fmt(ver.publishedAt)}</span>
                            </div>
                            <div style={{ fontSize: '0.83rem', marginTop: 2 }}>{ver.changeSummary}</div>
                            <div className="mut num" style={{ fontSize: '0.72rem' }}>SHA-256: {ver.sha256?.slice(0, 20)}…</div>
                          </div>
                          <Link href={`/verify/${info.orderId}?v=${ver.versionNumber}`} className="btn sm">
                            {active ? 'Inspecting' : `Inspect v${ver.versionNumber}`}
                          </Link>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* QR Code Seal Sidebar */}
            <aside style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div className="card" style={{ textAlign: 'center' }}>
                <h3 style={{ margin: '0 0 0.5rem', fontSize: '0.98rem', color: 'var(--navy)' }}>
                  Official Verification QR Code
                </h3>
                <p className="mut" style={{ fontSize: '0.78rem', marginTop: 0 }}>
                  Scan to verify this gazette record on Bharat Orders. Encodes only the stable verification URL.
                </p>
                <div
                  style={{
                    display: 'inline-block',
                    padding: '0.65rem',
                    borderRadius: 10,
                    background: '#FFFFFF',
                    border: '1px solid var(--line)',
                  }}
                >
                  <img
                    src={qrImgSrc}
                    alt={`QR verification code for ${info.orderNumber}`}
                    width={190}
                    height={190}
                  />
                </div>
                <div className="mut" style={{ fontSize: '0.72rem', marginTop: '0.5rem', wordBreak: 'break-all' }}>
                  {info.verificationUrl}
                </div>
                <div className="row" style={{ justifyContent: 'center', marginTop: '0.75rem', gap: '0.5rem' }}>
                  <a href={qrImgSrc} download={`${info.orderNumber}_verify_qr.svg`} className="btn sm">
                    <DownloadIcon size={13} /> Download QR SVG
                  </a>
                </div>
              </div>
            </aside>
          </div>
        )}
      </main>
    </PublicLayout>
  );
}
