'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { LANGS, LANG_NAMES, RTL, STATES, fmt } from '@/lib/constants';
import { PERMISSIONS, ROLES, evaluatePublishPermission, hasAnyPermission, hasPermission } from '@/lib/rbac';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { CategoryBadge, StatusBadge } from '@/components/ui/Badge';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { AlertBanner, ErrorState } from '@/components/ui/ErrorState';
import { TranslationProgress } from '@/components/ui/ProgressBar';
import { ReviewSkeleton } from '@/components/ui/Skeleton';
import { useToast } from '@/components/ui/ToastProvider';
import {
  ArrowLeftIcon,
  CheckCircleIcon,
  ExternalLinkIcon,
  FileTextIcon,
  GlobeIcon,
  RefreshIcon,
} from '@/components/ui/Icons';

export function ReviewOrderClient({ orderId, initialUser }) {
  const [o, setO] = useState(null);
  const [u, setU] = useState(initialUser);
  const [orders, setOrders] = useState([]);
  const [reviewers, setReviewers] = useState([]);
  const [jobs, setJobs] = useState([]);
  const [lang, setLang] = useState(null);
  const [d, setD] = useState({ title: '', text: '' });
  const [viewMode, setViewMode] = useState('document'); // 'document' | 'paragraphs'
  const [loading, setLoading] = useState(true);
  const [loadErr, setLoadErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [m, setM] = useState('');
  const [confirmState, setConfirmState] = useState(null);
  const [rejectReason, setRejectReason] = useState('');
  const [rejectModal, setRejectModal] = useState(false);
  const [scheduleAt, setScheduleAt] = useState('');
  const [amendModal, setAmendModal] = useState(false);
  const [amendDraft, setAmendDraft] = useState({ title: '', content: '', changeSummary: '' });
  const [supersedeModal, setSupersedeModal] = useState(false);
  const [supersedeForm, setSupersedeForm] = useState({ supersededByNumber: '', reason: '' });
  const [withdrawModal, setWithdrawModal] = useState(false);
  const [withdrawReason, setWithdrawReason] = useState('');
  const [immutableVersions, setImmutableVersions] = useState([]);
  const lastSyncedKeyRef = useRef('');
  const dirtyRef = useRef(false);
  const { toast } = useToast();

  const load = useCallback(async () => {
    try {
      setLoadErr('');
      const requests = [
        fetch('/api/auth'),
        fetch('/api/orders/' + orderId),
        fetch('/api/orders'),
        fetch('/api/translations/jobs?orderId=' + orderId),
      ];
      if (initialUser?.role === ROLES.SUPER_ADMIN) {
        requests.push(fetch('/api/admin/users'));
      }
      const [authRes, orderRes, listRes, jobsRes, usersRes] = await Promise.all(requests);
      if (orderRes.status === 401) {
        location.href = '/login';
        return;
      }
      const authData = await authRes.json();
      if (!authData?.user) {
        location.href = '/login';
        return;
      }
      const orderData = await orderRes.json();
      if (!orderRes.ok) {
        setLoadErr(orderData.error || 'Order not found.');
      } else {
        setO(orderData);
        setLang((prev) => prev || orderData.languages?.[0]);
      }
      setU(authData.user);
      if (listRes.ok) {
        const listData = await listRes.json();
        if (Array.isArray(listData)) setOrders(listData);
      }
      if (jobsRes.ok) {
        const jData = await jobsRes.json();
        setJobs(jData.jobs || []);
      }
      try {
        const vRes = await fetch('/api/orders/' + orderId + '/versions');
        if (vRes.ok) {
          const vd = await vRes.json();
          setImmutableVersions(vd.versions || []);
        }
      } catch {}
      if (usersRes?.ok) {
        const uData = await usersRes.json();
        setReviewers(
          (uData.users || []).filter(
            (x) => x.role === ROLES.TRANSLATION_REVIEWER && x.active !== false
          )
        );
      }
    } catch {
      setLoadErr('Unable to load order details.');
    } finally {
      setLoading(false);
    }
  }, [orderId, initialUser?.role]);

  useEffect(() => {
    load();
  }, [load]);

  const latestJob = jobs[0];
  useEffect(() => {
    const es = new EventSource('/api/stream');
    es.addEventListener('job', (ev) => {
      try {
        const d = JSON.parse(ev.data);
        if (d.orderId === orderId) load();
      } catch {}
    });
    const timer =
      latestJob && ['queued', 'running'].includes(latestJob.status)
        ? setInterval(load, 1500)
        : null;
    return () => {
      if (timer) clearInterval(timer);
      es.close();
    };
  }, [latestJob, orderId, load]);

  useEffect(() => {
    const t = o?.translations?.[lang];
    dirtyRef.current = Boolean(t && (d.text !== (t.text || '') || d.title !== (t.title || '')));
  }, [o, lang, d.text, d.title]);

  useEffect(() => {
    const t = o?.translations?.[lang];
    if (!t) return;
    const syncKey = `${o?.id}:${lang}:${t.updatedAt || ''}`;
    const langChanged = !lastSyncedKeyRef.current.startsWith(`${o?.id}:${lang}:`);
    if (langChanged || (!dirtyRef.current && lastSyncedKeyRef.current !== syncKey)) {
      lastSyncedKeyRef.current = syncKey;
      setD({ title: t.title || '', text: t.text || '' });
    }
  }, [o, lang]);

  const act = async (action, extra = {}) => {
    setBusy(true);
    setM('');
    try {
      const r = await fetch('/api/orders/' + orderId, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          action,
          lang,
          ...(o?.recordVersion ? { expectedVersion: o.recordVersion } : {}),
          ...extra,
        }),
      });
      const j = await r.json();
      if (!r.ok) {
        setM(j.error || j.message || 'Action failed.');
        toast({ type: 'error', title: 'Action denied', message: j.error || j.message || 'Unable to update order.' });
      } else {
        setO(j);
        load();
        const labels = {
          edit: `Saved ${LANG_NAMES[lang] || lang} edits`,
          approve: `Approved ${LANG_NAMES[lang] || lang} version & updated Translation Memory`,
          reject: `Rejected ${LANG_NAMES[lang] || lang} version`,
          retranslate: `Re-translated ${LANG_NAMES[lang] || lang} draft`,
          retry_paragraph: `Retried paragraph translation`,
          request_publication: 'Publication request sent to Super Admin',
          assign_reviewer: `Assigned reviewer: ${j.assignedReviewerName || 'Unassigned'}`,
          publish: `Published live to ${j.states?.length || 0} state(s)`,
          schedule_publish: 'Publication scheduled',
          reschedule_publish: 'Publication rescheduled',
          cancel_schedule: 'Scheduled publication cancelled',
          amend: 'Published new immutable amendment version',
          supersede: 'Marked order as superseded',
          withdraw: 'Withdrew order from public gazette',
          unpublish: 'Order moved back to review',
        };
        toast({ type: 'success', title: labels[action] || 'Updated' });
      }
    } catch {
      setM('Network error while saving changes.');
    } finally {
      setBusy(false);
      setConfirmState(null);
      setRejectModal(false);
      setRejectReason('');
    }
  };

  const enqueueBackgroundAll = async (onlyFailed = false) => {
    setBusy(true);
    try {
      const r = await fetch('/api/translations/jobs', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ orderId, onlyFailed }),
      });
      const j = await r.json();
      if (!r.ok) {
        toast({ type: 'error', title: 'Could not queue translation job', message: j.error });
      } else {
        toast({ type: 'info', title: 'Background translation queued', message: `Job ${j.job.id} started` });
        load();
      }
    } finally {
      setBusy(false);
    }
  };

  const retryFailedJob = async (jobId) => {
    setBusy(true);
    try {
      const r = await fetch(`/api/translations/jobs/${jobId}/retry`, { method: 'POST' });
      const j = await r.json();
      if (!r.ok) toast({ type: 'error', title: 'Retry failed', message: j.error });
      else {
        toast({ type: 'info', title: 'Retrying failed translations', message: `Job ${j.job.id} queued` });
        load();
      }
    } finally {
      setBusy(false);
    }
  };

  const applyParagraphSuggestion = (idx, suggestionText) => {
    const paras = (d.text || '').split(/\n{2,}/);
    while (paras.length <= idx) paras.push('');
    paras[idx] = suggestionText;
    setD({ ...d, text: paras.join('\n\n') });
    toast({ type: 'info', title: `Applied TM suggestion to paragraph ${idx + 1}`, message: 'Click Save edits to persist.' });
  };

  const t = o?.translations?.[lang];
  const pub = o?.status === 'published';
  const appr = o ? Object.values(o.translations || {}).filter((x) => x.status === 'approved').length : 0;
  const totalLangs = o?.languages?.length || 0;
  const isDirty = Boolean(t && (d.text !== (t.text || '') || d.title !== (t.title || '')));

  const canEditTranslation = hasAnyPermission(u, [PERMISSIONS.TRANSLATIONS_EDIT, PERMISSIONS.ORDERS_TRANSLATE]);
  const canApprove = hasPermission(u, PERMISSIONS.TRANSLATIONS_APPROVE);
  const canReject = hasPermission(u, PERMISSIONS.TRANSLATIONS_REJECT);
  const canRequestPub = hasPermission(u, PERMISSIONS.ORDERS_REQUEST_PUBLICATION);
  const canAssignReviewer = hasPermission(u, PERMISSIONS.REVIEWER_ASSIGN);
  const canUnpublish = hasAnyPermission(u, [PERMISSIONS.ORDERS_UNPUBLISH, PERMISSIONS.ORDERS_PUBLISH]);
  const pubEval = o ? evaluatePublishPermission(u, o) : { allowed: false, reason: '' };

  const quality = t?.quality;

  return (
    <DashboardShell
      user={u}
      title={o ? `Order ${o.number}` : 'Order Review Studio'}
      subtitle={o ? o.department : 'Intelligent translation & review studio'}
      orders={orders}
    >
      <div className="row" style={{ justifyContent: 'space-between', marginBottom: '0.85rem' }}>
        <Link href="/dashboard" className="mut" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <ArrowLeftIcon size={14} /> All orders
        </Link>
        {o && (
          <div className="row" style={{ gap: '0.5rem' }}>
            {!pub && canEditTranslation && o.processingStatus !== 'failed' && (
              <button type="button" className="btn sm" disabled={busy} onClick={() => enqueueBackgroundAll(false)}>
                <RefreshIcon size={13} /> Run Background Batch
              </button>
            )}
            <Link href={`/dashboard/documents/${o.id}`} className="btn sm">
              <FileTextIcon size={14} /> Document Preview
            </Link>
            {o.file?.storedName && (
              <a href={`/api/documents/${o.id}/file?disposition=attachment`} className="btn sm">
                Download Original ({o.file.ext?.toUpperCase()})
              </a>
            )}
          </div>
        )}
      </div>

      {loading ? (
        <ReviewSkeleton />
      ) : loadErr || !o ? (
        <ErrorState title="Access Denied or Order Unavailable" message={loadErr || 'Order not found.'} onRetry={load} />
      ) : (
        <>
          {o.processingStatus === 'failed' && (
            <div style={{ marginBottom: '1rem' }}>
              <AlertBanner
                variant="error"
                title="Extraction / OCR Failed"
                message={o.processingError || 'Source text extraction failed.'}
                action={
                  <Link href={`/dashboard/documents/${o.id}`} className="btn sm danger">
                    Correct Extracted Text
                  </Link>
                }
              />
            </div>
          )}

          {/* Background Translation Job Progress Banner */}
          {latestJob && (
            <div className="card" style={{ marginBottom: '1rem', borderLeft: `4px solid ${latestJob.status === 'failed' || latestJob.status === 'partial_failed' ? 'var(--red)' : latestJob.status === 'completed' ? 'var(--grn)' : 'var(--amber)'}` }}>
              <div className="row" style={{ justifyContent: 'space-between', marginBottom: '0.5rem' }}>
                <div className="row" style={{ gap: '0.5rem' }}>
                  <strong style={{ fontSize: '0.9rem' }}>Background Translation Job ({latestJob.id})</strong>
                  <StatusBadge status={latestJob.status === 'completed' ? 'published' : latestJob.status === 'failed' || latestJob.status === 'partial_failed' ? 'failed' : 'review'} label={latestJob.status.replace('_', ' ')} />
                </div>
                <div className="row" style={{ gap: '0.5rem' }}>
                  <span className="num mut" style={{ fontSize: '0.8rem' }}>{latestJob.progress?.percent || 0}% complete</span>
                  {(latestJob.status === 'failed' || latestJob.status === 'partial_failed') && !pub && canEditTranslation && (
                    <button type="button" className="btn danger sm" disabled={busy} onClick={() => retryFailedJob(latestJob.id)}>
                      <RefreshIcon size={13} /> Retry Failed Jobs
                    </button>
                  )}
                </div>
              </div>
              <div className="progress-track" style={{ marginBottom: '0.6rem' }}>
                <div
                  className={latestJob.status === 'failed' ? 'progress-seg-fail' : latestJob.status === 'completed' ? 'progress-seg-ok' : 'progress-seg-pending'}
                  style={{ width: `${latestJob.progress?.percent || 0}%` }}
                />
              </div>
              <div className="chips" style={{ gap: '0.4rem' }}>
                {Object.entries(latestJob.perLanguage || {}).map(([lc, info]) => (
                  <span key={lc} className={`badge ${info.status === 'completed' ? 'approved' : info.status === 'failed' || info.status === 'partial_failed' ? 'failed' : 'pending'}`} style={{ fontSize: '0.72rem' }}>
                    {LANGS[lc] || lc}: {info.completedParagraphs}/{info.totalParagraphs} ({info.status})
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Header Card */}
          <div className="card" style={{ marginBottom: '1rem' }}>
            <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div>
                <div className="row" style={{ gap: '0.5rem', marginBottom: '0.45rem' }}>
                  <StatusBadge status={o.status} />
                  {o.lifecycleState && <span className="badge info num">{o.lifecycleState}</span>}
                  {o.currentVersionNumber > 0 && <span className="badge approved num">v{o.currentVersionNumber}</span>}
                  <span className="badge neutral num" title="Optimistic Concurrency Record Version">rev #{o.recordVersion || 1}</span>
                  {o.processingStatus && <StatusBadge status={o.processingStatus} />}
                  <CategoryBadge category={o.category} />
                  <span className="mut num" style={{ fontWeight: 600 }}>{o.number}</span>
                  <span className="mut">· {o.department}</span>
                  <span className="mut num">· Uploaded {fmt(o.createdAt)}</span>
                </div>
                <h1 className="serif" style={{ fontSize: '1.45rem', color: 'var(--navy)', margin: 0 }}>
                  {o.title}
                </h1>
                {o.description && <p className="mut" style={{ margin: '0.3rem 0 0' }}>{o.description}</p>}
                <div className="mut" style={{ fontSize: '0.8rem', marginTop: 6 }}>
                  Source: <strong>{LANGS[o.sourceLanguage || 'en']}</strong>
                  {o.detectedSourceLanguage && (
                    <> (Detected: {o.detectedSourceLanguage.name}, {Math.round(o.detectedSourceLanguage.confidence * 100)}%)</>
                  )}
                  {' '}· Reviewer: <strong>{o.assignedReviewerName || 'Unassigned'}</strong>
                  {o.publicationRequested && !pub && (
                    <span className="badge warning" style={{ marginLeft: 8 }}>
                      Publication requested by {o.publicationRequestedBy}
                    </span>
                  )}
                </div>
              </div>

              <div className="row" style={{ gap: '0.6rem' }}>
                {o.status === 'draft' && (
                  <button
                    type="button"
                    className="btn pri"
                    disabled={busy}
                    onClick={() => act('submit_draft')}
                  >
                    Submit Draft &amp; Translate
                  </button>
                )}
                {!pub && o.status !== 'archived' && o.status !== 'draft' && canRequestPub && u?.role === ROLES.GOVERNMENT_OFFICIAL && (
                  <button
                    type="button"
                    className="btn"
                    disabled={busy || o.publicationRequested || o.processingStatus === 'failed'}
                    onClick={() => act('request_publication')}
                  >
                    {o.publicationRequested ? 'Publication Requested' : 'Request Publication'}
                  </button>
                )}

                {o.status === 'archived' ? (
                  canUnpublish && (
                    <button type="button" className="btn" disabled={busy} onClick={() => act('restore')}>
                      Restore to Review
                    </button>
                  )
                ) : pub ? (
                  canUnpublish && (
                    <>
                      <Link href={`/verify/${o.id}`} target="_blank" className="btn sm">
                        QR Verify Page <ExternalLinkIcon size={12} />
                      </Link>
                      <button
                        type="button"
                        className="btn sm"
                        disabled={busy}
                        onClick={() => {
                          setAmendDraft({ title: o.title, content: o.content, changeSummary: '' });
                          setAmendModal(true);
                        }}
                      >
                        Amend (Publish v{(o.currentVersionNumber || 1) + 1})
                      </button>
                      <button type="button" className="btn sm" disabled={busy} onClick={() => setSupersedeModal(true)}>
                        Supersede
                      </button>
                      <button type="button" className="btn danger sm" disabled={busy} onClick={() => setWithdrawModal(true)}>
                        Withdraw
                      </button>
                      <button
                        type="button"
                        className="btn danger sm"
                        disabled={busy}
                        onClick={() =>
                          setConfirmState({
                            title: 'Unpublish this government order?',
                            description:
                              'This order will immediately be removed from public state gazette portals and returned to review.',
                            confirmLabel: 'Unpublish order',
                            variant: 'danger',
                            action: 'unpublish',
                          })
                        }
                      >
                        Unpublish
                      </button>
                      <button
                        type="button"
                        className="btn sm"
                        disabled={busy}
                        onClick={() =>
                          setConfirmState({
                            title: 'Archive this government order?',
                            description:
                              'Archiving removes this order from public gazettes and moves it to archived status.',
                            confirmLabel: 'Archive order',
                            variant: 'danger',
                            action: 'archive',
                          })
                        }
                      >
                        Archive
                      </button>
                    </>
                  )
                ) : o.status === 'scheduled' ? (
                  canUnpublish && (
                    <div className="row" style={{ gap: '0.5rem', flexWrap: 'wrap' }}>
                      <span className="badge pending num">Scheduled: {fmt(o.scheduledPublishAt)}</span>
                      <button type="button" className="btn danger sm" disabled={busy} onClick={() => act('cancel_schedule', { reason: 'Cancelled by administrator' })}>
                        Cancel Schedule
                      </button>
                    </div>
                  )
                ) : (
                  <div className="row" style={{ gap: '0.5rem', flexWrap: 'wrap' }}>
                    {pubEval.allowed && appr >= totalLangs && o.status !== 'draft' && o.status !== 'withdrawn' && o.status !== 'superseded' && (
                      <div className="row" style={{ gap: '0.35rem' }}>
                        <input
                          type="datetime-local"
                          value={scheduleAt}
                          onChange={(e) => setScheduleAt(e.target.value)}
                          aria-label="Schedule publication date and time"
                          style={{ width: 'auto', padding: '0.3rem 0.45rem', fontSize: '0.78rem' }}
                        />
                        <button
                          type="button"
                          className="btn sm"
                          disabled={busy || !scheduleAt}
                          onClick={() => act('schedule_publish', { publishAt: new Date(scheduleAt).toISOString() })}
                        >
                          Schedule
                        </button>
                      </div>
                    )}
                    <button
                      type="button"
                      className="btn ok"
                      disabled={busy || o.status === 'draft' || o.status === 'withdrawn' || o.status === 'superseded' || appr < totalLangs || !pubEval.allowed || o.processingStatus === 'failed'}
                      title={!pubEval.allowed ? pubEval.reason : appr < totalLangs ? 'Approve all languages first' : ''}
                      onClick={() =>
                        setConfirmState({
                          title: `Publish to ${o.states.length} state portal${o.states.length > 1 ? 's' : ''}?`,
                          description: 'Citizens across the selected states will receive this verified order live in real time.',
                          confirmLabel: 'Publish live',
                          variant: 'ok',
                          action: 'publish',
                        })
                      }
                    >
                      <CheckCircleIcon size={16} />
                      Publish to {o.states.length} state{o.states.length > 1 ? 's' : ''}
                    </button>
                  </div>
                )}
              </div>
            </div>

            <div className="row" style={{ justifyContent: 'space-between', marginTop: '1rem', paddingTop: '0.9rem', borderTop: '1px solid var(--line)' }}>
              <div style={{ minWidth: 240, flex: '0 1 320px' }}>
                <TranslationProgress translations={o.translations} languages={o.languages} />
              </div>

              {canAssignReviewer && (
                <div className="row" style={{ gap: '0.45rem' }}>
                  <label htmlFor="assign-rev" style={{ margin: 0, fontSize: '0.8rem' }}>Assigned Reviewer:</label>
                  <select
                    id="assign-rev"
                    value={o.assignedReviewerId || ''}
                    disabled={busy}
                    onChange={(e) => act('assign_reviewer', { reviewerId: e.target.value })}
                    style={{ width: 'auto', padding: '0.32rem 0.55rem', fontSize: '0.82rem' }}
                  >
                    <option value="">Unassigned</option>
                    {reviewers.map((rev) => (
                      <option key={rev.id} value={rev.id}>{rev.name}</option>
                    ))}
                  </select>
                </div>
              )}

              {!pub && !pubEval.allowed && <span className="badge warning">{pubEval.reason}</span>}

              {pub && (
                <div className="chips">
                  <span className="mut" style={{ fontSize: '0.8rem', fontWeight: 600 }}>Live on:</span>
                  {o.states.map((c) => (
                    <Link key={c} className="badge published" href={`/state/${c}`}>
                      {STATES.find((s) => s.code === c)?.name || c} <ExternalLinkIcon size={11} />
                    </Link>
                  ))}
                </div>
              )}
            </div>
          </div>

          {m && (
            <div style={{ marginBottom: '1rem' }}>
              <AlertBanner variant="error" message={m} />
            </div>
          )}

          {/* Language Selector + View Mode Switch */}
          <div className="card" style={{ padding: '0.8rem 1rem', marginBottom: '1rem' }}>
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <div className="chips" role="tablist" aria-label="Translation languages">
                {o.languages.map((l) => {
                  const lt = o.translations?.[l];
                  const active = lang === l;
                  return (
                    <button
                      key={l}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      className={`chip ${active ? 'on' : ''}`}
                      onClick={() => setLang(l)}
                    >
                      <span>{LANGS[l]}</span>
                      <span
                        className="badge-dot"
                        style={{
                          background:
                            lt?.status === 'approved'
                              ? 'var(--grn)'
                              : lt?.status === 'failed' || lt?.status === 'rejected'
                              ? 'var(--red-bright)'
                              : 'var(--saffron)',
                        }}
                      />
                    </button>
                  );
                })}
              </div>

              <div className="row" style={{ gap: '0.75rem' }}>
                <div className="role-tabs">
                  <button type="button" className={`role-tab ${viewMode === 'document' ? 'active' : ''}`} onClick={() => setViewMode('document')}>
                    Full Document Editor
                  </button>
                  <button type="button" className={`role-tab ${viewMode === 'paragraphs' ? 'active' : ''}`} onClick={() => setViewMode('paragraphs')}>
                    Paragraphs, TM &amp; Glossary
                  </button>
                </div>
                <span className="mut" style={{ fontSize: '0.78rem', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <GlobeIcon size={14} /> {appr}/{totalLangs} approved
                </span>
              </div>
            </div>
          </div>

          {/* Quality & Consistency Diagnostics Card */}
          {t && quality && (
            <div className="card" style={{ marginBottom: '1rem', background: 'var(--surface-muted)' }}>
              <div className="row" style={{ justifyContent: 'space-between', marginBottom: '0.5rem' }}>
                <div className="row" style={{ gap: '0.5rem' }}>
                  <strong style={{ fontSize: '0.9rem' }}>Translation Quality &amp; Consistency</strong>
                  <span
                    className={`badge ${
                      quality.rating === 'good' ? 'published' : quality.rating === 'fair' ? 'review' : 'failed'
                    } num`}
                  >
                    Score: {quality.score}/100 ({quality.rating.replace('_', ' ')})
                  </span>
                  {t.status !== 'approved' && (
                    <span className="badge neutral">AI Draft — requires reviewer approval</span>
                  )}
                </div>
                <div className="mut num" style={{ fontSize: '0.76rem' }}>
                  Provider: <strong>{t.provider || t.engine || 'MyMemory'}</strong>
                  {t.model && <> · Model: <code>{t.model}</code></>}
                  {t.updatedAt && <> · Updated {fmt(t.updatedAt)}</>}
                </div>
              </div>

              {quality.untranslatedParagraphs?.length > 0 && (
                <div style={{ color: 'var(--red)', fontSize: '0.82rem', fontWeight: 600 }}>
                  Untranslated paragraph(s) detected: #{quality.untranslatedParagraphs.join(', #')}
                </div>
              )}
              {quality.missingContent?.map((msg, i) => (
                <div key={`mc-${i}`} style={{ color: 'var(--red)', fontSize: '0.82rem' }}>• {msg}</div>
              ))}
              {quality.consistencyIssues?.map((msg, i) => (
                <div key={`ci-${i}`} style={{ color: 'var(--amber)', fontSize: '0.82rem' }}>• {msg}</div>
              ))}
              {!quality.untranslatedParagraphs?.length &&
                !quality.missingContent?.length &&
                !quality.consistencyIssues?.length && (
                  <div style={{ color: 'var(--grn)', fontSize: '0.82rem', fontWeight: 600 }}>
                    ✓ All dates, numbers, reference codes, section numbering, and glossary terms verified consistent.
                  </div>
                )}
            </div>
          )}

          {t && viewMode === 'document' && (
            <div className="split" style={{ alignItems: 'start' }}>
              <div className="card">
                <div className="row" style={{ justifyContent: 'space-between', marginBottom: '0.75rem', paddingBottom: '0.65rem', borderBottom: '1px solid var(--line)' }}>
                  <h3 style={{ margin: 0 }}>Original Document ({LANGS[o.sourceLanguage || 'en']})</h3>
                  <span className="badge neutral">Source Reference</span>
                </div>
                <div className="serif" style={{ fontWeight: 700, fontSize: '1.08rem', color: 'var(--navy)' }}>
                  {o.title}
                </div>
                <p className="body">{o.content || 'No extracted source text yet.'}</p>
              </div>

              <div className="card">
                <div className="row" style={{ justifyContent: 'space-between', marginBottom: '0.65rem', paddingBottom: '0.65rem', borderBottom: '1px solid var(--line)' }}>
                  <div className="row" style={{ gap: '0.5rem' }}>
                    <h3 style={{ margin: 0 }}>{LANGS[lang]}</h3>
                    <span className="mut" style={{ fontSize: '0.8rem' }}>({LANG_NAMES[lang]})</span>
                    <StatusBadge status={t.status} />
                  </div>
                  <div className="row" style={{ gap: '0.45rem' }}>
                    {isDirty && !pub && <span className="badge warning">Unsaved edits</span>}
                    <span className="badge neutral">{t.provider || t.engine || 'Translator'}</span>
                  </div>
                </div>

                {t.status === 'rejected' && t.rejectionReason && (
                  <div style={{ marginBottom: '0.85rem' }}>
                    <AlertBanner variant="error" title="Translation rejected" message={t.rejectionReason} />
                  </div>
                )}

                {t.error && (
                  <div style={{ marginBottom: '0.85rem' }}>
                    <AlertBanner
                      variant="error"
                      title="Translation error"
                      message={`${t.error}. Retry translation or edit the draft manually below.`}
                    />
                  </div>
                )}

                <label htmlFor="tt">Translated Title</label>
                <input
                  id="tt"
                  dir={RTL.includes(lang) ? 'rtl' : 'ltr'}
                  disabled={pub || !canEditTranslation}
                  value={d.title}
                  onChange={(e) => setD({ ...d, title: e.target.value })}
                />

                <label htmlFor="tx">Translated Order Text</label>
                <textarea
                  id="tx"
                  dir={RTL.includes(lang) ? 'rtl' : 'ltr'}
                  disabled={pub || !canEditTranslation}
                  value={d.text}
                  onChange={(e) => setD({ ...d, text: e.target.value })}
                  style={{ minHeight: 320 }}
                />

                {!pub && (
                  <div className="row" style={{ marginTop: '1rem', paddingTop: '0.9rem', borderTop: '1px solid var(--line)', justifyContent: 'space-between' }}>
                    <div className="row" style={{ gap: '0.5rem' }}>
                      {canEditTranslation && (
                        <button type="button" className="btn" disabled={busy || !isDirty} onClick={() => act('edit', d)}>
                          Save edits
                        </button>
                      )}
                      {canApprove && (
                        <button
                          type="button"
                          className="btn ok"
                          disabled={busy || t.status === 'approved' || isDirty || !d.text.trim()}
                          onClick={() => act('approve')}
                        >
                          <CheckCircleIcon size={15} />
                          {t.status === 'approved' ? 'Approved' : 'Approve'}
                        </button>
                      )}
                      {canReject && (
                        <button type="button" className="btn danger" disabled={busy || isDirty} onClick={() => setRejectModal(true)}>
                          Reject
                        </button>
                      )}
                    </div>

                    {canEditTranslation && (
                      <button
                        type="button"
                        className="btn"
                        disabled={busy || o.processingStatus === 'failed'}
                        onClick={() =>
                          setConfirmState({
                            title: `Re-translate ${LANG_NAMES[lang] || lang} version?`,
                            description: 'Replaces the current draft with a fresh paragraph-by-paragraph translation (using TM & Glossary) and resets status to pending.',
                            confirmLabel: 'Re-translate draft',
                            variant: 'pri',
                            action: 'retranslate',
                          })
                        }
                      >
                        <RefreshIcon size={14} /> {busy ? 'Working…' : 'Re-translate'}
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {t && viewMode === 'paragraphs' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
              {!(t.paragraphs || []).length ? (
                <div className="card">
                  <p className="mut" style={{ margin: 0 }}>
                    No paragraph breakdown stored yet for this version. Run Re-translate to generate paragraph-level TM &amp; glossary insights.
                  </p>
                </div>
              ) : (
                t.paragraphs.map((p, idx) => (
                  <div key={idx} className="card">
                    <div className="row" style={{ justifyContent: 'space-between', marginBottom: '0.6rem' }}>
                      <div className="row" style={{ gap: '0.45rem' }}>
                        <strong className="num">Paragraph {idx + 1}</strong>
                        <StatusBadge
                          status={p.status === 'failed' ? 'failed' : p.status === 'tm_exact' ? 'approved' : 'review'}
                          label={p.status === 'tm_exact' ? `TM Exact Match (v${p.tmMatch?.version || 1})` : p.status}
                        />
                        {p.glossaryMatches?.map((gm) => (
                          <span key={gm.id} className="badge neutral" style={{ fontSize: '0.72rem' }}>
                            Glossary: {gm.sourceTerm} → {gm.targetTerm}
                          </span>
                        ))}
                      </div>
                      {!pub && canEditTranslation && (
                        <button
                          type="button"
                          className="btn sm"
                          disabled={busy}
                          onClick={() => act('retry_paragraph', { paragraphIndex: idx })}
                        >
                          <RefreshIcon size={12} /> Retry paragraph
                        </button>
                      )}
                    </div>

                    <div className="split" style={{ gap: '0.85rem' }}>
                      <div style={{ background: 'var(--surface-muted)', padding: '0.75rem', borderRadius: 8, border: '1px solid var(--line)' }}>
                        <div className="mut" style={{ fontSize: '0.72rem', marginBottom: 4 }}>Source</div>
                        <div style={{ whiteSpace: 'pre-wrap', fontFamily: 'var(--font-serif)' }}>{p.source}</div>
                      </div>
                      <div style={{ background: 'var(--surface)', padding: '0.75rem', borderRadius: 8, border: '1px solid var(--line)' }} dir={RTL.includes(lang) ? 'rtl' : 'ltr'}>
                        <div className="mut" style={{ fontSize: '0.72rem', marginBottom: 4 }}>
                          Translation ({p.provider || 'Provider'})
                        </div>
                        {p.error ? (
                          <div style={{ color: 'var(--red)', fontWeight: 600 }}>{p.error}</div>
                        ) : (
                          <div style={{ whiteSpace: 'pre-wrap', fontFamily: 'var(--font-serif)' }}>{p.translated}</div>
                        )}
                      </div>
                    </div>

                    {p.tmSuggestions?.length > 0 && !pub && (
                      <div style={{ marginTop: '0.75rem', paddingTop: '0.65rem', borderTop: '1px solid var(--line)' }}>
                        <div className="mut" style={{ fontSize: '0.76rem', fontWeight: 600, marginBottom: '0.35rem' }}>
                          Similar Translation Memory Suggestions:
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                          {p.tmSuggestions.map((sug) => (
                            <div key={sug.memoryId} className="row" style={{ justifyContent: 'space-between', background: 'var(--navy-tint)', padding: '0.45rem 0.7rem', borderRadius: 6 }}>
                              <div style={{ fontSize: '0.8rem', flex: 1 }}>
                                <span className="badge navy-solid num" style={{ marginRight: 6 }}>{sug.similarity}% match</span>
                                <span>{sug.translatedText}</span>
                                <span className="mut" style={{ marginLeft: 6 }}>({sug.orderNumber} v{sug.version})</span>
                              </div>
                              <button
                                type="button"
                                className="btn sm"
                                onClick={() => {
                                  applyParagraphSuggestion(idx, sug.translatedText);
                                  setViewMode('document');
                                }}
                              >
                                Apply
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          )}

          <ConfirmDialog
            open={Boolean(confirmState)}
            title={confirmState?.title}
            description={confirmState?.description}
            confirmLabel={confirmState?.confirmLabel}
            variant={confirmState?.variant || 'pri'}
            busy={busy}
            onCancel={() => setConfirmState(null)}
            onConfirm={() => confirmState && act(confirmState.action)}
          />

          {immutableVersions.length > 0 && (
            <div className="card" style={{ marginTop: '1rem' }}>
              <div className="row" style={{ justifyContent: 'space-between', marginBottom: '0.5rem' }}>
                <strong style={{ color: 'var(--navy)' }}>Immutable Published Versions ({immutableVersions.length})</strong>
                <Link href={`/verify/${o.id}`} target="_blank" className="btn ghost sm">
                  Verify Registry <ExternalLinkIcon size={12} />
                </Link>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', fontSize: '0.82rem' }}>
                {immutableVersions.map((v) => (
                  <div key={v.versionId} className="row" style={{ justifyContent: 'space-between', padding: '0.45rem 0.65rem', background: 'var(--surface-muted)', borderRadius: 6 }}>
                    <span>
                      <strong className="num">v{v.versionNumber}</strong> · {v.changeSummary} (Published by {v.publishedBy})
                    </span>
                    <span className="mut num">{fmt(v.publishedAt)} · {v.sha256?.slice(0, 12)}…</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {amendModal && (
            <div className="modal-backdrop" role="dialog" aria-modal="true" onClick={() => !busy && setAmendModal(false)}>
              <div className="modal-card" onClick={(e) => e.stopPropagation()}>
                <h3 style={{ marginTop: 0 }}>Publish Immutable Amendment (v{(o?.currentVersionNumber || 1) + 1})</h3>
                <p className="mut">Prior published versions remain preserved intact in version history.</p>
                <label htmlFor="am-sum">Change summary (required)</label>
                <input id="am-sum" value={amendDraft.changeSummary} onChange={(e) => setAmendDraft({ ...amendDraft, changeSummary: e.target.value })} placeholder="e.g. Updated subsidy cap in Section 1" />
                <label htmlFor="am-title">Updated Title</label>
                <input id="am-title" value={amendDraft.title} onChange={(e) => setAmendDraft({ ...amendDraft, title: e.target.value })} />
                <label htmlFor="am-content">Amended Official Text</label>
                <textarea id="am-content" style={{ minHeight: 120 }} value={amendDraft.content} onChange={(e) => setAmendDraft({ ...amendDraft, content: e.target.value })} />
                <div className="row" style={{ justifyContent: 'flex-end', marginTop: '1rem' }}>
                  <button type="button" className="btn" onClick={() => setAmendModal(false)}>Cancel</button>
                  <button
                    type="button"
                    className="btn pri"
                    disabled={busy || amendDraft.changeSummary.trim().length < 3}
                    onClick={async () => {
                      await act('amend', amendDraft);
                      setAmendModal(false);
                    }}
                  >
                    Publish Amendment
                  </button>
                </div>
              </div>
            </div>
          )}

          {supersedeModal && (
            <div className="modal-backdrop" role="dialog" aria-modal="true" onClick={() => !busy && setSupersedeModal(false)}>
              <div className="modal-card" onClick={(e) => e.stopPropagation()}>
                <h3 style={{ marginTop: 0 }}>Mark Order as Superseded</h3>
                <label htmlFor="sup-num">Replacement Order Number</label>
                <input id="sup-num" value={supersedeForm.supersededByNumber} onChange={(e) => setSupersedeForm({ ...supersedeForm, supersededByNumber: e.target.value })} placeholder="e.g. GO-2026-999" />
                <label htmlFor="sup-reason">Supersession Reason</label>
                <input id="sup-reason" value={supersedeForm.reason} onChange={(e) => setSupersedeForm({ ...supersedeForm, reason: e.target.value })} placeholder="Replaced by revised 2026 framework" />
                <div className="row" style={{ justifyContent: 'flex-end', marginTop: '1rem' }}>
                  <button type="button" className="btn" onClick={() => setSupersedeModal(false)}>Cancel</button>
                  <button
                    type="button"
                    className="btn danger"
                    disabled={busy}
                    onClick={async () => {
                      await act('supersede', supersedeForm);
                      setSupersedeModal(false);
                    }}
                  >
                    Confirm Supersede
                  </button>
                </div>
              </div>
            </div>
          )}

          {withdrawModal && (
            <div className="modal-backdrop" role="dialog" aria-modal="true" onClick={() => !busy && setWithdrawModal(false)}>
              <div className="modal-card" onClick={(e) => e.stopPropagation()}>
                <h3 style={{ marginTop: 0 }}>Withdraw Order</h3>
                <p className="mut">Public directory search will remove this order and QR verification will show WITHDRAWN.</p>
                <label htmlFor="wd-reason">Withdrawal Reason (required)</label>
                <input id="wd-reason" value={withdrawReason} onChange={(e) => setWithdrawReason(e.target.value)} placeholder="e.g. Superseded pending policy revision" />
                <div className="row" style={{ justifyContent: 'flex-end', marginTop: '1rem' }}>
                  <button type="button" className="btn" onClick={() => setWithdrawModal(false)}>Cancel</button>
                  <button
                    type="button"
                    className="btn danger"
                    disabled={busy || withdrawReason.trim().length < 3}
                    onClick={async () => {
                      await act('withdraw', { reason: withdrawReason });
                      setWithdrawModal(false);
                    }}
                  >
                    Confirm Withdrawal
                  </button>
                </div>
              </div>
            </div>
          )}

          {rejectModal && (
            <div className="modal-backdrop" role="dialog" aria-modal="true" onClick={() => !busy && setRejectModal(false)}>
              <div className="modal-card" onClick={(e) => e.stopPropagation()}>
                <h3 style={{ marginTop: 0 }}>Reject {LANG_NAMES[lang] || lang} translation</h3>
                <p className="mut">Provide a brief reason for revision so the department or translator can fix it.</p>
                <label htmlFor="rej-reason">Rejection reason</label>
                <input
                  id="rej-reason"
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  placeholder="e.g. Incorrect section reference or terminology"
                />
                <div className="row" style={{ justifyContent: 'flex-end', marginTop: '1.1rem' }}>
                  <button type="button" className="btn" disabled={busy} onClick={() => setRejectModal(false)}>Cancel</button>
                  <button type="button" className="btn danger" disabled={busy} onClick={() => act('reject', { reason: rejectReason || 'Revision required' })}>
                    {busy ? 'Rejecting…' : 'Confirm Reject'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </DashboardShell>
  );
}
