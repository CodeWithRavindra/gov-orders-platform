'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { CATEGORIES, LANGS, LANG_NAMES, STATES } from '@/lib/constants';
import { ROLES } from '@/lib/rbac';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { StatusBadge } from '@/components/ui/Badge';
import { AlertBanner } from '@/components/ui/ErrorState';
import { useToast } from '@/components/ui/ToastProvider';
import {
  ArrowLeftIcon,
  CheckCircleIcon,
  CheckIcon,
  CloseIcon,
  ExternalLinkIcon,
  FileTextIcon,
  GlobeIcon,
  UploadIcon,
} from '@/components/ui/Icons';

const MAX_MB = 15;
const MAX_BYTES = MAX_MB * 1024 * 1024;
const ALLOWED_EXTS = ['pdf', 'docx', 'txt', 'md'];

function getExt(name) {
  const i = name.lastIndexOf('.');
  return i === -1 ? '' : name.slice(i + 1).toLowerCase();
}

function formatSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

async function computeClientSha256(file) {
  if (typeof crypto === 'undefined' || !crypto.subtle) return null;
  const buf = await file.arrayBuffer();
  const hashBuf = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(hashBuf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function NewOrderClient({ initialUser }) {
  const isOfficial = initialUser?.role === ROLES.GOVERNMENT_OFFICIAL;
  const [mode, setMode] = useState('files'); // 'files' | 'manual'
  const [orders, setOrders] = useState([]);

  const [f, setF] = useState({
    number: '',
    title: '',
    description: '',
    department: isOfficial ? initialUser?.dept || '' : '',
    category: 'Order',
    issueDate: '',
    effectiveDate: '',
    sourceLanguage: 'auto',
    content: '',
  });
  const [st, setSt] = useState([]);
  const [lg, setLg] = useState([]);
  const [autoTranslate, setAutoTranslate] = useState(true);
  const [queue, setQueue] = useState([]);
  const [jobProgressById, setJobProgressById] = useState({});
  const [busy, setBusy] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [m, setM] = useState('');
  const { toast } = useToast();

  useEffect(() => {
    fetch('/api/orders')
      .then((r) => (r.ok ? r.json() : []))
      .then((d) => Array.isArray(d) && setOrders(d))
      .catch(() => {});
  }, []);

  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const tog = (a, s, v) => s(a.includes(v) ? a.filter((x) => x !== v) : [...a, v]);

  const pickState = (c) => {
    const on = st.includes(c);
    const ns = on ? st.filter((x) => x !== c) : [...st, c];
    setSt(ns);
    if (!on) setLg([...new Set([...lg, ...STATES.find((s) => s.code === c).langs])]);
  };

  const addFiles = async (fileList) => {
    const incoming = Array.from(fileList || []);
    if (!incoming.length) return;

    const prepared = [];
    for (let idx = 0; idx < incoming.length; idx++) {
      const file = incoming[idx];
      const ext = getExt(file.name);
      const id = `${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`;
      const baseTitle = file.name.replace(/\.\w+$/, '');

      let validationError = '';
      if (!ALLOWED_EXTS.includes(ext)) {
        validationError = `Unsupported type ".${ext || 'unknown'}". Allowed: PDF, DOCX, TXT, MD.`;
      } else if (file.size === 0) {
        validationError = 'File is empty.';
      } else if (file.size > MAX_BYTES) {
        validationError = `File exceeds ${MAX_MB} MB limit (${formatSize(file.size)}).`;
      }

      let sha256 = null;
      let duplicate = null;
      if (!validationError) {
        try {
          sha256 = await computeClientSha256(file);
          if (sha256) {
            const dupInQueue = queue.find((q) => q.sha256 === sha256) || prepared.find((q) => q.sha256 === sha256);
            if (dupInQueue) {
              validationError = `Duplicate of queued file "${dupInQueue.file.name}".`;
            } else {
              const r = await fetch('/api/documents/check-duplicate', {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ sha256 }),
              });
              if (r.status === 401) {
                location.href = '/login';
                return;
              }
              if (r.ok) {
                const j = await r.json();
                if (j.duplicate) {
                  duplicate = j.duplicate;
                  validationError = `Duplicate document (matches order ${j.duplicate.number}).`;
                }
              }
            }
          }
        } catch {}
      }

      prepared.push({
        id,
        file,
        ext,
        sha256,
        duplicate,
        number: f.number ? (incoming.length > 1 ? `${f.number}-${idx + 1}` : f.number) : '',
        title: baseTitle,
        progress: 0,
        phase: validationError ? 'invalid' : 'queued', // queued | uploading | processing | done | failed | invalid
        error: validationError,
        resultOrder: null,
      });
    }

    setQueue((prev) => [...prev, ...prepared]);
  };

  const updateQueueItem = (id, patch) => {
    setQueue((prev) => prev.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  };

  const removeQueueItem = (id) => {
    setQueue((prev) => prev.filter((item) => item.id !== id));
  };

  const uploadSingleWithProgress = (item, fallbackNumber) =>
    new Promise((resolve) => {
      const fd = new FormData();
      fd.append('file', item.file);
      fd.append('number', (item.number || fallbackNumber).trim());
      fd.append('title', (item.title || f.title || item.file.name.replace(/\.\w+$/, '')).trim());
      fd.append('description', f.description);
      fd.append('department', f.department);
      fd.append('category', f.category);
      fd.append('issueDate', f.issueDate);
      fd.append('effectiveDate', f.effectiveDate);
      fd.append('sourceLanguage', f.sourceLanguage);
      fd.append('states', JSON.stringify(st));
      fd.append('languages', JSON.stringify(lg));
      fd.append('autoTranslate', autoTranslate ? 'true' : 'false');

      const xhr = new XMLHttpRequest();
      xhr.open('POST', '/api/documents/upload');
      xhr.withCredentials = true;

      xhr.upload.onprogress = (ev) => {
        if (ev.lengthComputable) {
          const pct = Math.min(99, Math.round((ev.loaded / ev.total) * 100));
          updateQueueItem(item.id, { progress: pct, phase: pct >= 99 ? 'processing' : 'uploading' });
        }
      };

      xhr.onload = () => {
        if (xhr.status === 401) {
          location.href = '/login';
          return;
        }
        let data = {};
        try {
          data = JSON.parse(xhr.responseText || '{}');
        } catch {}

        if (xhr.status >= 200 && xhr.status < 300) {
          updateQueueItem(item.id, {
            progress: 100,
            phase: data.processingStatus === 'failed' ? 'failed' : 'done',
            error: data.processingStatus === 'failed' ? data.processingError : '',
            resultOrder: data,
          });
          resolve({ ok: true, order: data });
        } else {
          updateQueueItem(item.id, {
            progress: 0,
            phase: 'failed',
            error: data.error || `Upload failed (${xhr.status})`,
            duplicate: data.duplicateOf || item.duplicate,
          });
          resolve({ ok: false, error: data.error });
        }
      };

      xhr.onerror = async () => {
        try {
          updateQueueItem(item.id, { phase: 'processing', progress: 90, error: '' });
          const r = await fetch('/api/documents/upload', {
            method: 'POST',
            body: fd,
            credentials: 'same-origin',
          });
          if (r.status === 401) {
            location.href = '/login';
            return;
          }
          const data = await r.json().catch(() => ({}));
          if (r.ok) {
            updateQueueItem(item.id, {
              progress: 100,
              phase: data.processingStatus === 'failed' ? 'failed' : 'done',
              error: data.processingStatus === 'failed' ? data.processingError : '',
              resultOrder: data,
            });
            resolve({ ok: true, order: data });
            return;
          }
          updateQueueItem(item.id, {
            progress: 0,
            phase: 'failed',
            error: data.error || `Upload failed (${r.status})`,
            duplicate: data.duplicateOf || item.duplicate,
          });
          resolve({ ok: false, error: data.error });
        } catch (err) {
          updateQueueItem(item.id, {
            progress: 0,
            phase: 'failed',
            error: `Network error during file upload (${err?.message || 'connection failed'}). Verify the backend server is reachable and the file is under 15 MB.`,
          });
          resolve({ ok: false });
        }
      };

      updateQueueItem(item.id, { phase: 'uploading', progress: 5, error: '' });
      xhr.send(fd);
    });

  useEffect(() => {
    const trackable = queue
      .map((item) => item.resultOrder?.jobId || item.resultOrder?.lastProcessingJobId || item.resultOrder?.lastJobId)
      .filter(Boolean);
    if (!trackable.length) return;

    const refreshAll = async () => {
      for (const jid of trackable) {
        try {
          const r = await fetch(`/api/jobs/${encodeURIComponent(jid)}/progress`);
          if (r.ok) {
            const p = await r.json();
            setJobProgressById((prev) => ({ ...prev, [jid]: p }));
          }
        } catch {}
      }
    };

    refreshAll();
    const hasActive = trackable.some((jid) => {
      const p = jobProgressById[jid];
      if (!p) return true;
      if (['queued', 'running'].includes(p.status)) return true;
      if (p.linkedTranslationJob && ['queued', 'running'].includes(p.linkedTranslationJob.status)) return true;
      return false;
    });
    if (!hasActive) return;

    const timer = setInterval(refreshAll, 1500);
    const es = new EventSource('/api/stream');
    es.addEventListener('job', () => refreshAll());
    return () => {
      clearInterval(timer);
      es.close();
    };
  }, [queue, jobProgressById]);

  const retryTrackedJob = async (jobId) => {
    const r = await fetch(`/api/jobs/${encodeURIComponent(jobId)}/retry`, { method: 'POST' });
    if (r.ok) {
      const d = await r.json();
      toast({ type: 'info', title: 'Job retried', message: `Queued ${d.job?.id}` });
    }
  };

  const cancelTrackedJob = async (jobId) => {
    const r = await fetch(`/api/jobs/${encodeURIComponent(jobId)}/cancel`, { method: 'POST' });
    if (r.ok) {
      toast({ type: 'warning', title: 'Job cancelled', message: `Cancelled job ${jobId}` });
    }
  };

  const submitFiles = async (ev) => {
    ev.preventDefault();
    setM('');

    const validItems = queue.filter((q) => q.phase === 'queued' || q.phase === 'failed');
    if (!validItems.length) {
      setM('Add at least one valid PDF, DOCX, TXT, or MD document.');
      return;
    }
    if (!st.length || !lg.length) {
      setM('Choose at least one target state and one target language.');
      return;
    }

    const missingNumber = validItems.find((q, idx) => !(q.number || (f.number ? `${f.number}` : '')).trim());
    if (missingNumber) {
      setM('Every queued document must have a Government Order Number.');
      return;
    }

    setBusy(true);
    let successCount = 0;
    let warnCount = 0;

    for (let i = 0; i < validItems.length; i++) {
      const item = validItems[i];
      const fallbackNum = validItems.length > 1 ? `${f.number}-${i + 1}` : f.number;
      const res = await uploadSingleWithProgress(item, fallbackNum);
      if (res.ok) {
        successCount += 1;
        if (res.order.processingStatus === 'failed') warnCount += 1;
      }
    }

    setBusy(false);
    if (successCount > 0) {
      toast({
        type: warnCount > 0 ? 'warning' : 'success',
        title: `Processed ${successCount} document(s)`,
        message:
          warnCount > 0
            ? `${warnCount} document(s) had extraction/OCR errors — open Preview to correct text manually.`
            : 'Original files preserved securely and text extracted.',
      });
    }
  };

  const submitManual = async (ev, saveAsDraft = false) => {
    if (ev?.preventDefault) ev.preventDefault();
    setBusy(true);
    setM('');
    try {
      const r = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ...f, states: st, languages: lg, saveAsDraft }),
      });
      const d = await r.json();
      if (r.status === 401) {
        location.href = '/login';
        return;
      }
      if (!r.ok) {
        setM(d.error || 'Failed to upload order.');
        setBusy(false);
        return;
      }
      toast({ type: 'success', title: 'Order created & translated', message: `${d.number} sent for review.` });
      location.href = '/dashboard/' + d.id;
    } catch {
      setM('Network error while submitting order.');
      setBusy(false);
    }
  };

  const allLangKeys = Object.keys(LANGS).filter((l) => l !== f.sourceLanguage);
  const words = f.content.trim() ? f.content.trim().split(/\s+/).length : 0;

  return (
    <DashboardShell
      user={initialUser}
      title="Upload Government Documents"
      subtitle="Multi-file PDF/DOCX extraction, OCR for scanned PDFs, and SHA-256 deduplication"
      orders={orders}
    >
      <div className="row" style={{ justifyContent: 'space-between', marginBottom: '1rem' }}>
        <Link href="/dashboard" className="mut" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <ArrowLeftIcon size={14} /> Back to orders registry
        </Link>

        <div className="role-tabs" role="tablist" aria-label="Upload mode">
          <button
            type="button"
            className={`role-tab ${mode === 'files' ? 'active' : ''}`}
            onClick={() => setMode('files')}
          >
            Document Upload (PDF / DOCX / Batch)
          </button>
          <button
            type="button"
            className={`role-tab ${mode === 'manual' ? 'active' : ''}`}
            onClick={() => setMode('manual')}
          >
            Direct Text Entry
          </button>
        </div>
      </div>

      <form onSubmit={mode === 'files' ? submitFiles : submitManual}>
        <div className="split-wide" style={{ alignItems: 'start' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            {mode === 'files' ? (
              <div className="card">
                <div className="row" style={{ justifyContent: 'space-between', marginBottom: '0.75rem' }}>
                  <div>
                    <h3 style={{ margin: 0 }}>1. Upload Documents (PDF, DOCX, TXT)</h3>
                    <div className="mut" style={{ fontSize: '0.8rem' }}>
                      Max {MAX_MB} MB per file · Digital extraction, scanned PDF OCR & SHA-256 duplicate protection
                    </div>
                  </div>
                  <span className="badge neutral">{queue.length} queued</span>
                </div>

                <div
                  className={`dropzone ${dragOver ? 'over' : ''}`}
                  style={{ padding: '1.6rem 1.25rem', justifyContent: 'center', textAlign: 'center', flexDirection: 'column' }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOver(true);
                  }}
                  onDragLeave={() => setDragOver(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragOver(false);
                    addFiles(e.dataTransfer.files);
                  }}
                >
                  <div
                    style={{
                      width: 46,
                      height: 46,
                      borderRadius: 12,
                      background: 'var(--navy-tint)',
                      color: 'var(--navy)',
                      display: 'grid',
                      placeItems: 'center',
                    }}
                  >
                    <UploadIcon size={22} />
                  </div>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: '0.94rem', color: 'var(--navy)' }}>
                      Drag & drop multiple PDF or DOCX files here
                    </div>
                    <div className="mut" style={{ fontSize: '0.82rem', marginTop: 2 }}>
                      Original files are permanently preserved outside public directories
                    </div>
                  </div>
                  <input
                    type="file"
                    multiple
                    accept=".pdf,.docx,.txt,.md"
                    onChange={(e) => {
                      addFiles(e.target.files);
                      e.target.value = '';
                    }}
                    aria-label="Select multiple documents"
                    style={{ maxWidth: 260 }}
                  />
                </div>

                {queue.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', marginTop: '1rem' }}>
                    {queue.map((item) => (
                      <div
                        key={item.id}
                        style={{
                          border: '1px solid var(--line)',
                          borderRadius: 10,
                          padding: '0.85rem 1rem',
                          background: item.phase === 'invalid' || item.phase === 'failed' ? 'var(--red-soft)' : 'var(--surface-muted)',
                        }}
                      >
                        <div className="row" style={{ justifyContent: 'space-between', marginBottom: '0.5rem' }}>
                          <div className="row" style={{ gap: '0.5rem', minWidth: 0 }}>
                            <span className="badge navy-solid">{item.ext.toUpperCase() || 'FILE'}</span>
                            <strong style={{ fontSize: '0.88rem', wordBreak: 'break-all' }}>{item.file.name}</strong>
                            <span className="mut num" style={{ fontSize: '0.78rem' }}>({formatSize(item.file.size)})</span>
                          </div>
                          <div className="row" style={{ gap: '0.45rem' }}>
                            <StatusBadge
                              status={
                                item.phase === 'done'
                                  ? 'processed'
                                  : item.phase === 'failed' || item.phase === 'invalid'
                                  ? 'failed'
                                  : item.phase === 'processing'
                                  ? 'review'
                                  : 'pending'
                              }
                              label={
                                item.phase === 'done'
                                  ? item.resultOrder?.file?.isScanned
                                    ? 'OCR Processed'
                                    : 'Extracted'
                                  : item.phase === 'processing'
                                  ? 'Extracting / OCR…'
                                  : item.phase === 'uploading'
                                  ? `Uploading ${item.progress}%`
                                  : item.phase === 'invalid'
                                  ? 'Blocked'
                                  : item.phase === 'failed'
                                  ? 'Failed'
                                  : 'Ready'
                              }
                            />
                            {!busy && (
                              <button
                                type="button"
                                className="btn ghost sm"
                                aria-label={`Remove ${item.file.name}`}
                                onClick={() => removeQueueItem(item.id)}
                                style={{ padding: '0.2rem' }}
                              >
                                <CloseIcon size={15} />
                              </button>
                            )}
                          </div>
                        </div>

                        {item.sha256 && (
                          <div className="mut num" style={{ fontSize: '0.72rem', marginBottom: '0.5rem' }}>
                            SHA-256: {item.sha256.slice(0, 24)}…
                          </div>
                        )}

                        {!item.resultOrder && item.phase !== 'invalid' && (
                          <div className="split" style={{ gap: '0.6rem', marginBottom: '0.5rem' }}>
                            <div>
                              <label style={{ marginTop: 0, fontSize: '0.75rem' }}>Order Number *</label>
                              <input
                                value={item.number}
                                disabled={busy}
                                placeholder={f.number ? `${f.number} (or custom)` : 'e.g. 14/2026-HFW'}
                                onChange={(e) => updateQueueItem(item.id, { number: e.target.value })}
                                style={{ padding: '0.4rem 0.6rem', fontSize: '0.84rem' }}
                              />
                            </div>
                            <div>
                              <label style={{ marginTop: 0, fontSize: '0.75rem' }}>Document Title</label>
                              <input
                                value={item.title}
                                disabled={busy}
                                onChange={(e) => updateQueueItem(item.id, { title: e.target.value })}
                                style={{ padding: '0.4rem 0.6rem', fontSize: '0.84rem' }}
                              />
                            </div>
                          </div>
                        )}

                        {(item.phase === 'uploading' || item.phase === 'processing' || item.phase === 'done') && (
                          <div className="progress-track" style={{ marginTop: 6 }}>
                            <div
                              className={item.phase === 'done' ? 'progress-seg-ok' : 'progress-seg-pending'}
                              style={{ width: `${item.progress}%` }}
                            />
                          </div>
                        )}

                        {item.error && (
                          <div style={{ color: 'var(--red)', fontSize: '0.82rem', fontWeight: 600, marginTop: '0.45rem' }}>
                            {item.error}
                            {item.duplicate?.id && (
                              <>
                                {' '}
                                <Link href={`/dashboard/documents/${item.duplicate.id}`} style={{ textDecoration: 'underline' }}>
                                  View existing order ({item.duplicate.number})
                                </Link>
                              </>
                            )}
                          </div>
                        )}

                        {item.resultOrder && (() => {
                          const trackedId = item.resultOrder.jobId || item.resultOrder.lastProcessingJobId || item.resultOrder.lastJobId;
                          const prog = trackedId ? jobProgressById[trackedId] : null;
                          const trJob = prog?.linkedTranslationJob;
                          const ocrUsed = Boolean(prog?.progress?.ocrUsed || item.resultOrder.file?.isScanned);
                          const isFailed = prog?.status === 'failed' || prog?.orderStatus === 'extraction_failed' || trJob?.status === 'failed';
                          const isReviewPending = prog?.orderStatus === 'review' && (!trJob || trJob.status === 'completed' || trJob.status === 'partial_failed');
                          const activeRetryId = trJob?.status === 'failed' || trJob?.status === 'partial_failed' ? trJob.id : prog?.status === 'failed' ? prog.jobId : null;
                          const activeCancelId = trJob?.status === 'queued' ? trJob.id : prog?.status === 'queued' ? prog.jobId : null;

                          return (
                            <div style={{ marginTop: '0.65rem', paddingTop: '0.55rem', borderTop: '1px solid var(--line)' }}>
                              <div className="chips" style={{ marginBottom: '0.5rem' }}>
                                <span className="badge published">1. Upload Completed</span>
                                <span className={`badge ${prog?.stage === 'extracting_text' ? 'review' : prog?.processingStatus === 'failed' ? 'failed' : 'published'}`}>
                                  2. Text Extraction
                                </span>
                                {ocrUsed && <span className="badge info">3. OCR Active/Done</span>}
                                {autoTranslate && (
                                  <span className={`badge ${trJob?.status === 'completed' ? 'published' : trJob?.status === 'failed' ? 'failed' : 'pending'}`}>
                                    {ocrUsed ? '4.' : '3.'} Translation ({trJob?.progress?.percent ?? (prog?.stage === 'translating' ? 10 : 100)}%)
                                  </span>
                                )}
                                <span className={`badge ${isFailed ? 'failed' : isReviewPending ? 'review' : 'neutral'}`}>
                                  {isFailed ? 'Failed' : isReviewPending ? 'Reviewer Pending' : prog?.status === 'completed' ? 'Completed' : 'In Pipeline'}
                                </span>
                              </div>
                              <div className="row" style={{ justifyContent: 'space-between' }}>
                                <div className="mut" style={{ fontSize: '0.78rem' }}>
                                  Method: <strong>{item.resultOrder.file?.extractionMethod}</strong> ·{' '}
                                  {item.resultOrder.file?.wordCount || 0} words
                                  {item.resultOrder.file?.ocrConfidence != null && ` · ${item.resultOrder.file.ocrConfidence}% OCR conf.`}
                                </div>
                                <div className="row" style={{ gap: '0.45rem' }}>
                                  {activeCancelId && (
                                    <button type="button" className="btn sm" onClick={() => cancelTrackedJob(activeCancelId)}>
                                      Cancel Job
                                    </button>
                                  )}
                                  {activeRetryId && (
                                    <button type="button" className="btn danger sm" onClick={() => retryTrackedJob(activeRetryId)}>
                                      Retry Job
                                    </button>
                                  )}
                                  <Link href={`/dashboard/documents/${item.resultOrder.id}`} className="btn sm">
                                    Preview & Correct Text <ExternalLinkIcon size={12} />
                                  </Link>
                                  <Link href={`/dashboard/${item.resultOrder.id}`} className="btn pri sm">
                                    Review Studio
                                  </Link>
                                </div>
                              </div>
                            </div>
                          );
                        })()}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : null}

            {/* Document Information Metadata Card */}
            <div className="card">
              <h3 style={{ marginTop: 0 }}>
                {mode === 'files' ? '2. Document Information (Applied to Upload Batch)' : '1. Document Information & Source Text'}
              </h3>

              <div className="split">
                <div>
                  <label htmlFor="n">Government order number {mode === 'manual' ? '*' : '(base prefix)'}</label>
                  <input
                    id="n"
                    required={mode === 'manual'}
                    value={f.number}
                    onChange={set('number')}
                    placeholder="e.g. 14/2026-HFW"
                  />
                </div>
                <div>
                  <label htmlFor="c">Document category</label>
                  <select id="c" value={f.category} onChange={set('category')}>
                    {CATEGORIES.map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </div>
              </div>

              {mode === 'manual' && (
                <>
                  <label htmlFor="t">Title *</label>
                  <input id="t" required value={f.title} onChange={set('title')} placeholder="Official circular or order subject line" />
                </>
              )}

              <label htmlFor="desc">Description</label>
              <input
                id="desc"
                value={f.description}
                onChange={set('description')}
                placeholder="Brief summary of applicability and scope"
              />

              <div className="split">
                <div>
                  <label htmlFor="d">Issuing department *</label>
                  <input
                    id="d"
                    required
                    value={f.department}
                    readOnly={isOfficial && Boolean(initialUser?.dept)}
                    onChange={set('department')}
                    style={isOfficial && initialUser?.dept ? { background: 'var(--surface-muted)' } : undefined}
                  />
                </div>
                <div>
                  <label htmlFor="sl">Source language</label>
                  <select id="sl" value={f.sourceLanguage} onChange={set('sourceLanguage')}>
                    <option value="auto">Auto-detect source language</option>
                    {Object.entries(LANGS).map(([k, v]) => (
                      <option key={k} value={k}>{v}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="split">
                <div>
                  <label htmlFor="idate">Issue date</label>
                  <input id="idate" type="date" value={f.issueDate} onChange={set('issueDate')} />
                </div>
                <div>
                  <label htmlFor="edate">Effective date</label>
                  <input id="edate" type="date" value={f.effectiveDate} onChange={set('effectiveDate')} />
                </div>
              </div>

              {mode === 'manual' && (
                <>
                  <div className="row" style={{ justifyContent: 'space-between', marginTop: '0.95rem', marginBottom: '0.35rem' }}>
                    <label htmlFor="b" style={{ margin: 0 }}>Order text *</label>
                    <span className="mut num" style={{ fontSize: '0.76rem' }}>
                      {words} words · {f.content.length} chars
                    </span>
                  </div>
                  <textarea
                    id="b"
                    required
                    value={f.content}
                    onChange={set('content')}
                    placeholder="Paste the official order text here…"
                  />
                </>
              )}
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div className="card">
              <div className="row" style={{ justifyContent: 'space-between', marginBottom: '0.6rem' }}>
                <h3 style={{ margin: 0 }}>Target States</h3>
                <div className="row" style={{ gap: '0.35rem' }}>
                  <button
                    type="button"
                    className="btn ghost sm"
                    onClick={() => {
                      setSt(STATES.map((s) => s.code));
                      setLg([...new Set(STATES.flatMap((s) => s.langs))]);
                    }}
                  >
                    All
                  </button>
                  <button type="button" className="btn ghost sm" onClick={() => setSt([])}>
                    Clear
                  </button>
                </div>
              </div>
              <div className="chips">
                {STATES.map((s) => {
                  const active = st.includes(s.code);
                  return (
                    <button
                      type="button"
                      key={s.code}
                      className={`chip ${active ? 'on' : ''}`}
                      onClick={() => pickState(s.code)}
                    >
                      {active && <CheckIcon size={13} />}
                      {s.name}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="card">
              <div className="row" style={{ justifyContent: 'space-between', marginBottom: '0.6rem' }}>
                <h3 style={{ margin: 0 }}>Target Languages ({lg.length})</h3>
                <div className="row" style={{ gap: '0.35rem' }}>
                  <button type="button" className="btn ghost sm" onClick={() => setLg(allLangKeys)}>
                    All
                  </button>
                  <button type="button" className="btn ghost sm" onClick={() => setLg([])}>
                    Clear
                  </button>
                </div>
              </div>
              <div className="chips">
                {allLangKeys.map((l) => {
                  const active = lg.includes(l);
                  return (
                    <button
                      type="button"
                      key={l}
                      className={`chip ${active ? 'on' : ''}`}
                      onClick={() => tog(lg, setLg, l)}
                    >
                      {active && <CheckIcon size={13} />}
                      {LANGS[l]} <span style={{ opacity: 0.72, fontSize: '0.74rem' }}>({LANG_NAMES[l]})</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="card" style={{ background: 'var(--navy-tint)', borderColor: 'var(--line-strong)' }}>
              <div className="row" style={{ gap: '0.5rem', marginBottom: '0.4rem' }}>
                <GlobeIcon size={16} style={{ color: 'var(--navy)' }} />
                <strong style={{ fontSize: '0.9rem', color: 'var(--navy)' }}>Processing & Translation</strong>
              </div>

              {mode === 'files' && (
                <label className="row" style={{ margin: '0.35rem 0 0.85rem', cursor: 'pointer', fontWeight: 500 }}>
                  <input
                    type="checkbox"
                    checked={autoTranslate}
                    onChange={(e) => setAutoTranslate(e.target.checked)}
                    style={{ width: 'auto' }}
                  />
                  <span>Auto-translate immediately after successful extraction/OCR</span>
                </label>
              )}

              {m && (
                <div style={{ marginBottom: '0.85rem' }}>
                  <AlertBanner variant="error" message={m} />
                </div>
              )}

              <div className="row" style={{ gap: '0.55rem' }}>
                <button className="btn pri lg" disabled={busy} style={{ flex: 1 }}>
                  {mode === 'files' ? <UploadIcon size={16} /> : <FileTextIcon size={16} />}
                  {busy
                    ? 'Uploading, extracting & processing…'
                    : mode === 'files'
                    ? `Upload & Process ${queue.filter((q) => q.phase === 'queued' || q.phase === 'failed').length} Document(s)`
                    : 'Translate and send for review'}
                </button>
                {mode === 'manual' && (
                  <button
                    type="button"
                    className="btn lg"
                    disabled={busy}
                    onClick={() => submitManual(null, true)}
                  >
                    Save as Draft
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </form>
    </DashboardShell>
  );
}
