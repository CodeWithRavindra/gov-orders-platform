'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { LANGS, STATES, fmt } from '@/lib/constants';
import { PERMISSIONS, hasAnyPermission } from '@/lib/rbac';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { CategoryBadge, StatusBadge } from '@/components/ui/Badge';
import { AlertBanner, ErrorState } from '@/components/ui/ErrorState';
import { ReviewSkeleton } from '@/components/ui/Skeleton';
import { useToast } from '@/components/ui/ToastProvider';
import {
  ArrowLeftIcon,
  CheckCircleIcon,
  ExternalLinkIcon,
  FileTextIcon,
  RefreshIcon,
} from '@/components/ui/Icons';

function formatBytes(bytes) {
  if (!bytes) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function DocumentPreviewClient({ orderId, initialUser }) {
  const [o, setO] = useState(null);
  const [orders, setOrders] = useState([]);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const { toast } = useToast();

  const load = useCallback(async () => {
    try {
      setErr('');
      const [oRes, lRes] = await Promise.all([
        fetch(`/api/orders/${orderId}`),
        fetch('/api/orders'),
      ]);
      if (oRes.status === 401) {
        location.href = '/login';
        return;
      }
      const oData = await oRes.json();
      if (!oRes.ok) {
        setErr(oData.error || 'Document unavailable.');
      } else {
        setO(oData);
        setTitle(oData.title || '');
        setContent(oData.content || '');
      }
      if (lRes.ok) {
        const lData = await lRes.json();
        if (Array.isArray(lData)) setOrders(lData);
      }
    } catch {
      setErr('Failed to load document preview.');
    } finally {
      setLoading(false);
    }
  }, [orderId]);

  useEffect(() => {
    load();
  }, [load]);

  const canCorrect = hasAnyPermission(initialUser, [
    PERMISSIONS.ORDERS_METADATA_UPDATE,
    PERMISSIONS.ORDERS_CREATE,
  ]);

  const saveCorrection = async (translateNow) => {
    setBusy(true);
    try {
      const r = await fetch(`/api/orders/${orderId}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'correct_text', title, content, translateNow }),
      });
      const j = await r.json();
      if (!r.ok) {
        toast({ type: 'error', title: 'Correction failed', message: j.error });
      } else {
        setO(j);
        toast({
          type: 'success',
          title: translateNow
            ? j.job
              ? 'Text saved & translation job queued'
              : 'Text saved & translations generated'
            : 'Extracted text saved',
        });
      }
    } finally {
      setBusy(false);
    }
  };

  const reprocessFile = async () => {
    setBusy(true);
    try {
      const r = await fetch(`/api/orders/${orderId}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'reprocess' }),
      });
      const j = await r.json();
      if (!r.ok) {
        toast({ type: 'error', title: 'Re-processing failed', message: j.error });
      } else {
        setO(j);
        setContent(j.content || '');
        toast({
          type: j.processingStatus === 'failed' ? 'warning' : 'success',
          title: j.processingStatus === 'failed' ? 'Extraction still failed' : 'Extraction succeeded',
          message: j.processingError || `Extracted via ${j.file?.extractionMethod}`,
        });
      }
    } finally {
      setBusy(false);
    }
  };

  const isDirty = Boolean(o && (title !== (o.title || '') || content !== (o.content || '')));
  const pub = o?.status === 'published';

  return (
    <DashboardShell
      user={initialUser}
      title={o ? `Preview: ${o.number}` : 'Document Preview'}
      subtitle="Original file verification, metadata & extracted text inspection"
      orders={orders}
    >
      <div className="row" style={{ justifyContent: 'space-between', marginBottom: '0.9rem' }}>
        <Link href="/dashboard" className="mut" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <ArrowLeftIcon size={14} /> Back to orders registry
        </Link>
        {o && (
          <div className="row" style={{ gap: '0.5rem' }}>
            {o.file?.storedName && (
              <a
                href={`/api/documents/${o.id}/file?disposition=attachment`}
                className="btn sm"
              >
                Download Original ({o.file.ext?.toUpperCase()})
              </a>
            )}
            <Link href={`/dashboard/${o.id}`} className="btn pri sm">
              Translation Studio <ExternalLinkIcon size={13} />
            </Link>
          </div>
        )}
      </div>

      {loading ? (
        <ReviewSkeleton />
      ) : err || !o ? (
        <ErrorState title="Document Preview Unavailable" message={err || 'Not found.'} onRetry={load} />
      ) : (
        <>
          {o.processingStatus === 'failed' && (
            <div style={{ marginBottom: '1rem' }}>
              <AlertBanner
                variant="error"
                title="Document Extraction / OCR Failed"
                message={`${o.processingError || 'Automatic extraction failed.'} The original uploaded file is preserved safely. You can re-run extraction or manually enter/correct the extracted text below.`}
              />
            </div>
          )}

          {/* Document Information Card */}
          <div className="card" style={{ marginBottom: '1rem' }}>
            <div className="row" style={{ justifyContent: 'space-between', marginBottom: '0.85rem' }}>
              <div>
                <div className="row" style={{ gap: '0.5rem', marginBottom: '0.35rem' }}>
                  <StatusBadge status={o.status} />
                  <StatusBadge status={o.processingStatus} />
                  <CategoryBadge category={o.category} />
                  {o.file?.isScanned && <span className="badge warning">Scanned PDF (OCR)</span>}
                </div>
                <h1 className="serif" style={{ margin: 0, fontSize: '1.35rem', color: 'var(--navy)' }}>
                  {o.title}
                </h1>
                {o.description && (
                  <p className="mut" style={{ margin: '0.35rem 0 0' }}>{o.description}</p>
                )}
              </div>
            </div>

            <div
              style={{
                display: 'grid',
                gap: '0.75rem 1.25rem',
                gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
                paddingTop: '0.85rem',
                borderTop: '1px solid var(--line)',
                fontSize: '0.84rem',
              }}
            >
              <div><div className="mut" style={{ fontSize: '0.74rem' }}>Order Number</div><strong className="num">{o.number}</strong></div>
              <div><div className="mut" style={{ fontSize: '0.74rem' }}>Issuing Department</div><strong>{o.department}</strong></div>
              <div><div className="mut" style={{ fontSize: '0.74rem' }}>Uploaded By</div><strong>{o.createdBy}</strong> <span className="mut">({fmt(o.createdAt)})</span></div>
              <div><div className="mut" style={{ fontSize: '0.74rem' }}>Issue / Effective Date</div><strong className="num">{o.issueDate || '—'} / {o.effectiveDate || '—'}</strong></div>
              <div><div className="mut" style={{ fontSize: '0.74rem' }}>Source Language</div><strong>{LANGS[o.sourceLanguage || 'en'] || o.sourceLanguage}</strong></div>
              <div><div className="mut" style={{ fontSize: '0.74rem' }}>Target Languages</div><strong>{(o.languages || []).map((l) => LANGS[l] || l).join(', ')}</strong></div>
              <div><div className="mut" style={{ fontSize: '0.74rem' }}>Target States</div><strong>{(o.states || []).map((c) => STATES.find((s) => s.code === c)?.name || c).join(', ')}</strong></div>
              <div>
                <div className="mut" style={{ fontSize: '0.74rem' }}>Original File</div>
                {o.file ? (
                  <span>
                    <strong>{o.file.originalName}</strong>{' '}
                    <span className="mut num">({formatBytes(o.file.size)})</span>
                  </span>
                ) : (
                  <span className="mut">Manual text entry</span>
                )}
              </div>
              {o.file && (
                <>
                  <div>
                    <div className="mut" style={{ fontSize: '0.74rem' }}>Extraction Method</div>
                    <strong>{o.file.extractionMethod}</strong>
                    {o.file.ocrConfidence != null && <span className="mut num"> · {o.file.ocrConfidence}% OCR conf.</span>}
                  </div>
                  <div>
                    <div className="mut" style={{ fontSize: '0.74rem' }}>Pages / Words</div>
                    <strong className="num">{o.file.pageCount ?? '—'} pages · {o.file.wordCount ?? 0} words</strong>
                  </div>
                  <div style={{ gridColumn: '1 / -1' }}>
                    <div className="mut" style={{ fontSize: '0.74rem' }}>Immutable SHA-256 Fingerprint</div>
                    <code style={{ fontSize: '0.76rem', color: 'var(--navy)', wordBreak: 'break-all' }}>{o.file.sha256}</code>
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Split Preview: Original Document vs Extracted Text Editor */}
          <div className="split" style={{ alignItems: 'start' }}>
            <div className="card">
              <div className="row" style={{ justifyContent: 'space-between', marginBottom: '0.75rem', paddingBottom: '0.65rem', borderBottom: '1px solid var(--line)' }}>
                <h3 style={{ margin: 0 }}>Original Uploaded Document</h3>
                {o.file?.storedName && (
                  <div className="row" style={{ gap: '0.4rem' }}>
                    {canCorrect && !pub && (
                      <button type="button" className="btn sm" disabled={busy} onClick={reprocessFile}>
                        <RefreshIcon size={13} /> Re-extract
                      </button>
                    )}
                    <a href={`/api/documents/${o.id}/file?disposition=attachment`} className="btn sm">
                      Download
                    </a>
                  </div>
                )}
              </div>

              {o.file?.ext === 'pdf' ? (
                <iframe
                  title={`PDF preview for ${o.number}`}
                  src={`/api/documents/${o.id}/file?disposition=inline`}
                  style={{
                    width: '100%',
                    height: 540,
                    border: '1px solid var(--line)',
                    borderRadius: 8,
                    background: 'var(--surface-muted)',
                  }}
                />
              ) : o.file ? (
                <div style={{ padding: '1.5rem', textAlign: 'center', background: 'var(--surface-muted)', borderRadius: 8, border: '1px solid var(--line)' }}>
                  <FileTextIcon size={32} style={{ color: 'var(--navy)' }} />
                  <h4 style={{ margin: '0.6rem 0 0.25rem' }}>{o.file.originalName}</h4>
                  <p className="mut" style={{ margin: '0 0 1rem' }}>
                    Immutable {o.file.ext?.toUpperCase()} original preserved safely ({formatBytes(o.file.size)}).
                  </p>
                  <a href={`/api/documents/${o.id}/file?disposition=attachment`} className="btn pri sm">
                    Download Original {o.file.ext?.toUpperCase()}
                  </a>
                </div>
              ) : (
                <p className="mut">This order was created directly via text entry without a binary attachment.</p>
              )}
            </div>

            <div className="card">
              <div className="row" style={{ justifyContent: 'space-between', marginBottom: '0.65rem', paddingBottom: '0.65rem', borderBottom: '1px solid var(--line)' }}>
                <div className="row" style={{ gap: '0.5rem' }}>
                  <h3 style={{ margin: 0 }}>Extracted Source Text</h3>
                  <StatusBadge status={o.processingStatus} />
                </div>
                {isDirty && !pub && <span className="badge warning">Unsaved correction</span>}
              </div>

              <label htmlFor="prev-title">Document Title</label>
              <input
                id="prev-title"
                disabled={pub || !canCorrect}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />

              <label htmlFor="prev-content">Extracted / Corrected Text (paragraphs & numbering preserved)</label>
              <textarea
                id="prev-content"
                disabled={pub || !canCorrect}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="Extracted document text appears here. If OCR or extraction failed, enter or correct the official text manually."
                style={{ minHeight: 380, fontFamily: 'var(--font-serif)' }}
              />

              {!pub && canCorrect && (
                <div className="row" style={{ justifyContent: 'space-between', marginTop: '1rem', paddingTop: '0.85rem', borderTop: '1px solid var(--line)' }}>
                  <button
                    type="button"
                    className="btn"
                    disabled={busy || !content.trim()}
                    onClick={() => saveCorrection(false)}
                  >
                    Save Corrected Text
                  </button>
                  <button
                    type="button"
                    className="btn pri"
                    disabled={busy || !content.trim()}
                    onClick={() => saveCorrection(true)}
                  >
                    <CheckCircleIcon size={15} /> {busy ? 'Translating…' : 'Save & Run Translations'}
                  </button>
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </DashboardShell>
  );
}
