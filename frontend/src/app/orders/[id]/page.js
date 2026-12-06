'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { LANGS, RTL, STATES, fmt } from '@/lib/constants';
import { useLanguage } from '@/components/providers/LanguageProvider';
import { PublicLayout } from '@/components/portal/PublicLayout';
import { Breadcrumbs } from '@/components/portal/Breadcrumbs';
import { CategoryBadge } from '@/components/ui/Badge';
import { AlertBanner, ErrorState } from '@/components/ui/ErrorState';
import { CardGridSkeleton } from '@/components/ui/Skeleton';
import { useToast } from '@/components/ui/ToastProvider';
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  BookmarkIcon,
  CheckCircleIcon,
  ColumnsIcon,
  CopyIcon,
  DownloadIcon,
  EyeIcon,
  FileTextIcon,
  GlobeIcon,
  HistoryIcon,
  MessageSquareIcon,
  PrinterIcon,
  ShareIcon,
  ShieldIcon,
  VolumeIcon,
} from '@/components/ui/Icons';

const SPEECH_LOCALES = {
  en: 'en-IN', hi: 'hi-IN', bn: 'bn-IN', ta: 'ta-IN', te: 'te-IN',
  mr: 'mr-IN', gu: 'gu-IN', kn: 'kn-IN', ml: 'ml-IN', pa: 'pa-IN',
  or: 'or-IN', ur: 'ur-IN', as: 'as-IN',
};

const FONT_SCALES = {
  sm: { fontSize: '0.94rem', lineHeight: 1.62 },
  md: { fontSize: '1.04rem', lineHeight: 1.75 },
  lg: { fontSize: '1.16rem', lineHeight: 1.85 },
};

function formatBytes(bytes = 0) {
  if (!bytes) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function PublicOrderDetailPage() {
  const { id } = useParams();
  const { lang: globalLang } = useLanguage();
  const [doc, setDoc] = useState(null);
  const [user, setUser] = useState(null);
  const [savedIds, setSavedIds] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [activeLang, setActiveLang] = useState('en');
  const [compareMode, setCompareMode] = useState(false);
  const [fontScale, setFontScale] = useState('md');
  const [showPdfPreview, setShowPdfPreview] = useState(false);
  const [speaking, setSpeaking] = useState(false);

  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [fbType, setFbType] = useState('incorrect_translation');
  const [fbDetails, setFbDetails] = useState('');
  const [fbBusy, setFbBusy] = useState(false);
  const [fbErr, setFbErr] = useState('');

  const [aiSummary, setAiSummary] = useState(null);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiErr, setAiErr] = useState('');

  const { toast } = useToast();

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [docRes, authRes] = await Promise.all([
        fetch(`/api/public/doc/${encodeURIComponent(id)}`),
        fetch('/api/auth'),
      ]);
      if (!docRes.ok) {
        const j = await docRes.json().catch(() => ({}));
        throw new Error(j.error || 'Published government order not found.');
      }
      const orderData = await docRes.json();
      setDoc(orderData);
      const preferred = orderData.versions?.[globalLang]
        ? globalLang
        : orderData.versions?.en
          ? 'en'
          : orderData.sourceLanguage || 'en';
      setActiveLang(preferred);

      if (authRes.ok) {
        const a = await authRes.json();
        setUser(a.user || null);
        if (a.user) {
          fetch(`/api/citizen/viewed/${encodeURIComponent(id)}`, { method: 'POST' })
            .then((r) => (r.ok ? r.json() : null))
            .then((p) => {
              if (p?.savedOrderIds) setSavedIds(p.savedOrderIds);
            })
            .catch(() => {});
        }
      }
    } catch (e) {
      setError(e.message || 'Unable to load government order.');
    } finally {
      setLoading(false);
    }
  }, [id, globalLang]);

  useEffect(() => {
    load();
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [load]);

  const toggleBookmark = async () => {
    if (!user || !doc) return;
    const isSaved = savedIds.includes(doc.id);
    const r = await fetch(`/api/citizen/bookmarks/${encodeURIComponent(doc.id)}`, {
      method: isSaved ? 'DELETE' : 'POST',
    });
    if (r.ok) {
      const updated = await r.json();
      setSavedIds(updated.savedOrderIds || []);
      toast({
        type: 'success',
        title: isSaved ? 'Bookmark Removed' : 'Order Saved',
        message: isSaved ? 'Removed from your Citizen Dashboard bookmarks.' : 'Saved to your Citizen Dashboard.',
      });
    }
  };

  const trackDownload = (format) => {
    if (!user || !doc) return;
    fetch(`/api/citizen/downloaded/${encodeURIComponent(doc.id)}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ format }),
    }).catch(() => {});
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      toast({ type: 'success', title: 'Link Copied', message: 'Permanent document link copied to clipboard.' });
    } catch {
      toast({ type: 'error', title: 'Copy Failed', message: 'Browser blocked clipboard access.' });
    }
  };

  const shareDocument = async () => {
    if (!doc) return;
    const title = doc.versions?.[activeLang]?.title || doc.number;
    if (navigator.share) {
      try {
        await navigator.share({ title: `${doc.number} — ${title}`, url: window.location.href });
        return;
      } catch {}
    }
    copyLink();
  };

  const exportTxt = () => {
    if (!doc) return;
    const v = doc.versions?.[activeLang] || Object.values(doc.versions || {})[0];
    const text = [
      `${doc.number} — ${v?.title || ''}`,
      `Department: ${doc.department}`,
      `Category: ${doc.category}`,
      `Published: ${fmt(doc.publishedAt)}`,
      doc.effectiveDate ? `Effective: ${fmt(doc.effectiveDate)}` : '',
      `Language: ${LANGS[activeLang] || activeLang}`,
      '',
      doc.description ? `${doc.description}\n` : '',
      v?.text || '',
    ].filter(Boolean).join('\n');

    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${String(doc.number || doc.id).replace(/[^a-z0-9-_]+/gi, '_')}_${activeLang}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    trackDownload(`txt-${activeLang}`);
  };

  const toggleSpeech = () => {
    if (!doc || typeof window === 'undefined' || !('speechSynthesis' in window)) {
      toast({ type: 'error', title: 'Audio Unavailable', message: 'Browser speech synthesis is unsupported.' });
      return;
    }
    if (speaking) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }
    const v = doc.versions?.[activeLang] || Object.values(doc.versions || {})[0];
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(`${v?.title || ''}. ${v?.text || ''}`);
    u.lang = SPEECH_LOCALES[activeLang] || 'en-IN';
    u.onend = () => setSpeaking(false);
    u.onerror = () => setSpeaking(false);
    setSpeaking(true);
    window.speechSynthesis.speak(u);
  };

  const submitFeedback = async (ev) => {
    ev.preventDefault();
    setFbBusy(true);
    setFbErr('');
    try {
      const r = await fetch('/api/citizen/feedback', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          orderId: doc.id,
          issueType: fbType,
          lang: activeLang,
          details: fbDetails,
        }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        setFbErr(j.error || 'Could not submit feedback.');
        return;
      }
      setFbDetails('');
      setFeedbackOpen(false);
      toast({
        type: 'success',
        title: 'Feedback Recorded',
        message: 'Thank you. Your report has been queued for administrator review.',
      });
    } catch {
      setFbErr('Network error while submitting feedback.');
    } finally {
      setFbBusy(false);
    }
  };

  if (loading) {
    return (
      <PublicLayout>
        <main className="public-container"><CardGridSkeleton count={3} /></main>
      </PublicLayout>
    );
  }

  if (error || !doc) {
    return (
      <PublicLayout>
        <main className="public-container">
          <ErrorState title="Document Unavailable" message={error || 'Order not found.'} onRetry={load} />
        </main>
      </PublicLayout>
    );
  }

  const availableLangs = Object.keys(doc.versions || {});
  const resolvedLang = doc.versions?.[activeLang]
    ? activeLang
    : doc.versions?.en
      ? 'en'
      : availableLangs[0] || doc.sourceLanguage;
  const activeVersion = doc.versions?.[resolvedLang];
  const isRtl = RTL.includes(resolvedLang);

  const sourceLang = doc.sourceLanguage || 'en';
  const refLang = resolvedLang !== sourceLang && doc.versions?.[sourceLang]
    ? sourceLang
    : availableLangs.find((k) => k !== resolvedLang) || resolvedLang;
  const refVersion = doc.versions?.[refLang];
  const isSaved = savedIds.includes(doc.id);
  const textStyle = FONT_SCALES[fontScale] || FONT_SCALES.md;

  return (
    <PublicLayout>
      <section className="public-hero no-print" style={{ padding: '1.65rem 1.25rem' }}>
        <div className="public-hero-inner">
          <Breadcrumbs
            items={[
              { label: 'All Orders', href: '/orders' },
              { label: doc.number },
            ]}
          />

          <div className="row" style={{ gap: '0.5rem', marginBottom: '0.55rem' }}>
            <CategoryBadge category={doc.category} />
            <span className="badge num" style={{ fontWeight: 700 }}>{doc.number}</span>
            {doc.verification?.verified && (
              <span className="badge published">
                <CheckCircleIcon size={12} /> Verified Published Order
              </span>
            )}
          </div>

          <h1 style={{ margin: 0, maxWidth: '30ch', fontSize: 'clamp(1.5rem, 3vw, 2.25rem)' }} dir={isRtl ? 'rtl' : 'ltr'}>
            {activeVersion?.title}
          </h1>

          <p className="mut" style={{ margin: '0.45rem 0 0' }}>
            Issued by <strong style={{ color: 'var(--ink)' }}>{doc.department}</strong> · Published{' '}
            <span className="num">{fmt(doc.publishedAt)}</span>
            {doc.effectiveDate && <> · Effective <span className="num">{fmt(doc.effectiveDate)}</span></>}
          </p>
        </div>
      </section>

      <main className="public-container">
        <div className="split-wide" style={{ alignItems: 'start' }}>
          {/* Primary Reading Column */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            {/* Action & Accessibility Toolbar */}
            <div className="card no-print">
              <div className="row" style={{ justifyContent: 'space-between', marginBottom: '0.75rem', gap: '0.6rem' }}>
                <div className="chips">
                  <span className="mut" style={{ fontSize: '0.78rem', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <GlobeIcon size={13} /> Languages ({availableLangs.length}):
                  </span>
                  {availableLangs.map((code) => (
                    <button
                      key={code}
                      type="button"
                      className={`chip ${resolvedLang === code ? 'on' : ''}`}
                      onClick={() => setActiveLang(code)}
                    >
                      {LANGS[code] || code}
                    </button>
                  ))}
                </div>

                <div className="role-tabs" aria-label="Reading text size">
                  <button type="button" className={`role-tab ${fontScale === 'sm' ? 'active' : ''}`} onClick={() => setFontScale('sm')}>A-</button>
                  <button type="button" className={`role-tab ${fontScale === 'md' ? 'active' : ''}`} onClick={() => setFontScale('md')}>A</button>
                  <button type="button" className={`role-tab ${fontScale === 'lg' ? 'active' : ''}`} onClick={() => setFontScale('lg')}>A+</button>
                </div>
              </div>

              <div className="row" style={{ gap: '0.45rem', paddingTop: '0.65rem', borderTop: '1px solid var(--line)' }}>
                {availableLangs.length > 1 && (
                  <button type="button" className={`btn sm ${compareMode ? 'pri' : ''}`} onClick={() => setCompareMode((v) => !v)}>
                    <ColumnsIcon size={13} /> {compareMode ? 'Single View' : 'Bilingual Compare'}
                  </button>
                )}
                <button type="button" className={`btn sm ${speaking ? 'danger' : ''}`} onClick={toggleSpeech}>
                  <VolumeIcon size={13} /> {speaking ? 'Stop Audio' : 'Listen Aloud'}
                </button>
                {user && (
                  <button type="button" className={`btn sm ${isSaved ? 'pri' : ''}`} onClick={toggleBookmark}>
                    <BookmarkIcon size={13} filled={isSaved} /> {isSaved ? 'Saved' : 'Save'}
                  </button>
                )}
                <button type="button" className="btn sm" onClick={exportTxt}>
                  <DownloadIcon size={13} /> Export TXT
                </button>
                {doc.file && (
                  <a
                    href={`/api/public/${doc.id}/file?disposition=attachment`}
                    className="btn sm"
                    onClick={() => trackDownload(doc.file.ext || 'file')}
                  >
                    <DownloadIcon size={13} /> Original ({doc.file.ext?.toUpperCase()})
                  </a>
                )}
                <button type="button" className="btn sm" onClick={copyLink}>
                  <CopyIcon size={13} /> Copy Link
                </button>
                <button type="button" className="btn sm" onClick={shareDocument}>
                  <ShareIcon size={13} /> Share
                </button>
                <button type="button" className="btn sm" onClick={() => window.print()}>
                  <PrinterIcon size={13} /> Print
                </button>
              </div>
            </div>

            {/* Document Body */}
            <article className="card" style={{ padding: '1.5rem' }}>
              {doc.description && (
                <div className="card" style={{ background: 'var(--surface-muted)', marginBottom: '1rem' }}>
                  <strong style={{ fontSize: '0.82rem', color: 'var(--navy)' }}>Executive Summary</strong>
                  <p className="mut" style={{ margin: '0.25rem 0 0' }}>{doc.description}</p>
                </div>
              )}

              {compareMode && refVersion && refLang !== resolvedLang ? (
                <div className="split" style={{ gap: '1rem' }}>
                  <div className="card" style={{ background: 'var(--surface-muted)' }}>
                    <div className="mut" style={{ fontSize: '0.76rem', fontWeight: 700, marginBottom: '0.4rem' }}>
                      {LANGS[resolvedLang] || resolvedLang}
                    </div>
                    <h3 className="serif" style={{ color: 'var(--navy)' }} dir={isRtl ? 'rtl' : 'ltr'}>
                      {activeVersion?.title}
                    </h3>
                    <p className="body" style={textStyle} dir={isRtl ? 'rtl' : 'ltr'}>
                      {activeVersion?.text}
                    </p>
                  </div>
                  <div className="card" style={{ background: 'var(--surface-muted)' }}>
                    <div className="mut" style={{ fontSize: '0.76rem', fontWeight: 700, marginBottom: '0.4rem' }}>
                      Reference · {LANGS[refLang] || refLang}
                    </div>
                    <h3 className="serif" style={{ color: 'var(--navy)' }} dir={RTL.includes(refLang) ? 'rtl' : 'ltr'}>
                      {refVersion?.title}
                    </h3>
                    <p className="body" style={textStyle} dir={RTL.includes(refLang) ? 'rtl' : 'ltr'}>
                      {refVersion?.text}
                    </p>
                  </div>
                </div>
              ) : (
                <div dir={isRtl ? 'rtl' : 'ltr'}>
                  <h2 className="serif" style={{ color: 'var(--navy)', marginBottom: '0.75rem' }}>
                    {activeVersion?.title}
                  </h2>
                  <p className="body" style={textStyle}>
                    {activeVersion?.text}
                  </p>
                </div>
              )}
            </article>

            {/* Original PDF Preview */}
            {doc.file && (
              <div className="card no-print">
                <div className="row" style={{ justifyContent: 'space-between', marginBottom: showPdfPreview ? '0.85rem' : 0 }}>
                  <div>
                    <strong style={{ color: 'var(--navy)' }}>Attached Source Document</strong>
                    <div className="mut" style={{ fontSize: '0.8rem' }}>
                      {doc.file.originalName} · {doc.file.ext?.toUpperCase()} · {formatBytes(doc.file.size)}
                      {doc.file.pageCount ? ` · ${doc.file.pageCount} pages` : ''}
                    </div>
                  </div>
                  <div className="row" style={{ gap: '0.5rem' }}>
                    {doc.file.ext === 'pdf' && (
                      <button type="button" className="btn sm" onClick={() => setShowPdfPreview((v) => !v)}>
                        <EyeIcon size={13} /> {showPdfPreview ? 'Hide PDF Preview' : 'Preview PDF'}
                      </button>
                    )}
                    <a
                      href={`/api/public/${doc.id}/file?disposition=inline`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn sm"
                      onClick={() => trackDownload('inline-preview')}
                    >
                      Open in New Tab
                    </a>
                  </div>
                </div>

                {showPdfPreview && doc.file.ext === 'pdf' && (
                  <iframe
                    title={`Original PDF for ${doc.number}`}
                    src={`/api/public/${doc.id}/file?disposition=inline`}
                    style={{
                      width: '100%',
                      height: 540,
                      border: '1px solid var(--line)',
                      borderRadius: 8,
                      background: 'var(--surface-muted)',
                    }}
                  />
                )}
              </div>
            )}

            {/* Version History */}
            {doc.versionHistory?.length > 0 && (
              <div className="card">
                <h3 style={{ fontSize: '1rem', color: 'var(--navy)', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <HistoryIcon size={16} /> Publication &amp; Revision History
                </h3>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem', marginTop: '0.65rem' }}>
                  {doc.versionHistory.map((h, i) => (
                    <div key={`${h.at}-${i}`} className="row" style={{ justifyContent: 'space-between', fontSize: '0.84rem', paddingBottom: '0.45rem', borderBottom: '1px solid var(--line)' }}>
                      <span><strong>{h.action}</strong></span>
                      <span className="mut num">{fmt(h.at)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* AI Document Summary & FAQs (Grounded RAG) */}
            <div className="card no-print" style={{ borderLeft: '4px solid var(--brand-solid)' }}>
              <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                <h3 style={{ margin: 0, fontSize: '1rem', color: 'var(--navy)', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <MessageSquareIcon size={16} /> AI Summary &amp; Frequently Asked Questions
                </h3>
                <div className="row" style={{ gap: '0.45rem' }}>
                  {user ? (
                    <button
                      type="button"
                      className="btn sm pri"
                      disabled={aiBusy}
                      onClick={async () => {
                        setAiBusy(true);
                        setAiErr('');
                        try {
                          const r = await fetch('/api/v1/ai/summarize', {
                            method: 'POST',
                            headers: { 'content-type': 'application/json' },
                            body: JSON.stringify({ orderId: doc.id, language: activeLang }),
                          });
                          const j = await r.json().catch(() => ({}));
                          if (!r.ok) throw new Error(j.message || j.error || 'Summary unavailable.');
                          setAiSummary(j.data || j);
                        } catch (err) {
                          setAiErr(err.message || 'Could not generate AI summary.');
                        } finally {
                          setAiBusy(false);
                        }
                      }}
                    >
                      {aiBusy ? 'Summarizing…' : aiSummary ? 'Regenerate AI Summary' : 'Generate AI Summary & FAQs'}
                    </button>
                  ) : (
                    <Link href={`/login?portal=user&next=${encodeURIComponent(`/orders/${doc.id}`)}`} className="btn sm pri">
                      Sign in for AI Summary
                    </Link>
                  )}
                  <Link href={`/citizen/assistant?orderId=${encodeURIComponent(doc.id)}&lang=${encodeURIComponent(activeLang)}`} className="btn sm">
                    Ask AI Assistant <ArrowRightIcon size={12} />
                  </Link>
                </div>
              </div>
              <p className="mut" style={{ fontSize: '0.8rem', margin: '0.4rem 0 0' }}>
                AI explanations are derived solely from verified published order text. Verify binding clauses above.
              </p>
              {aiErr && <AlertBanner type="danger" message={aiErr} />}
              {aiSummary && (
                <div style={{ marginTop: '0.8rem', display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                  <p style={{ margin: 0, lineHeight: 1.6 }}>{aiSummary.summary}</p>
                  {aiSummary.faqs?.length > 0 && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                      {aiSummary.faqs.map((faq, idx) => (
                        <div key={idx} style={{ padding: '0.55rem 0.7rem', borderRadius: 6, background: 'var(--surface-muted)', border: '1px solid var(--line)', fontSize: '0.84rem' }}>
                          <div style={{ fontWeight: 700, color: 'var(--navy)' }}>{faq.question}</div>
                          <div style={{ marginTop: 2 }}>{faq.answer}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Right Verification, Metadata, Feedback & Related Sidebar */}
          <aside style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            {/* Backend-Confirmed Verification Panel */}
            <div className="verify-panel">
              <div className="row" style={{ gap: '0.5rem', color: 'var(--grn)', fontWeight: 700, marginBottom: '0.5rem' }}>
                <ShieldIcon size={18} />
                <span>Document Verification Status</span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', fontSize: '0.84rem' }}>
                <div>
                  <strong>Status:</strong>{' '}
                  {doc.verification?.verified ? 'Published & Active in Public Gazette' : 'Pending Backend Verification'}
                </div>
                <div>
                  <strong>Translation Review:</strong>{' '}
                  {doc.verification?.allTranslationsReviewed
                    ? `All ${doc.verification.approvedLanguageCount} target translation(s) reviewer-approved`
                    : `${doc.verification?.approvedLanguageCount || 0} translation(s) approved`}
                </div>
                <div>
                  <strong>Original Language:</strong> {LANGS[doc.sourceLanguage] || doc.sourceLanguage}
                </div>
                <div>
                  <strong>Last Updated:</strong>{' '}
                  <span className="num">{fmt(doc.verification?.lastUpdatedAt || doc.publishedAt)}</span>
                </div>
                {doc.verification?.fileChecksum && (
                  <div style={{ wordBreak: 'break-all' }}>
                    <strong>Source SHA-256:</strong>{' '}
                    <code style={{ fontSize: '0.73rem' }}>{doc.verification.fileChecksum.slice(0, 20)}…</code>
                  </div>
                )}
                {doc.verification?.currentVersionId && (
                  <div>
                    <strong>Version:</strong>{' '}
                    <span className="num">
                      v{doc.verification.currentVersionNumber || 1} ({doc.verification.lifecycleState || 'PUBLISHED'})
                    </span>
                  </div>
                )}
                <div className="no-print" style={{ marginTop: '0.45rem', paddingTop: '0.55rem', borderTop: '1px solid var(--line)', display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                  <img
                    src={`/api/public/verify/${encodeURIComponent(doc.id)}/qr`}
                    alt={`QR verification code for ${doc.number}`}
                    width={72}
                    height={72}
                    style={{ background: '#FFFFFF', padding: 4, borderRadius: 6, border: '1px solid var(--line)' }}
                  />
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 700, fontSize: '0.79rem', color: 'var(--navy)' }}>QR Authenticity Seal</div>
                    <Link href={`/verify/${doc.id}`} style={{ fontSize: '0.77rem', textDecoration: 'underline', color: 'var(--brand-solid)' }}>
                      Open Public Verification Page
                    </Link>
                  </div>
                </div>
              </div>
            </div>

            {/* Metadata Card */}
            <div className="card">
              <h3 style={{ fontSize: '0.98rem', color: 'var(--navy)', marginBottom: '0.6rem' }}>
                Document Metadata
              </h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', fontSize: '0.84rem' }}>
                <div><span className="mut">Reference No:</span> <strong className="num">{doc.number}</strong></div>
                <div><span className="mut">Department:</span> <strong>{doc.department}</strong></div>
                <div><span className="mut">Category:</span> <strong>{doc.category}</strong></div>
                {doc.issueDate && <div><span className="mut">Issue Date:</span> <span className="num">{fmt(doc.issueDate)}</span></div>}
                {doc.effectiveDate && <div><span className="mut">Effective Date:</span> <span className="num">{fmt(doc.effectiveDate)}</span></div>}
                <div><span className="mut">Published:</span> <span className="num">{fmt(doc.publishedAt)}</span></div>
                <div style={{ marginTop: '0.25rem' }}>
                  <div className="mut" style={{ marginBottom: '0.35rem' }}>Applicable States:</div>
                  <div className="chips">
                    {(doc.states || []).map((c) => (
                      <Link key={c} href={`/state/${c}`} className="badge">
                        {STATES.find((s) => s.code === c)?.name || c}
                      </Link>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Citizen Feedback Card */}
            <div className="card no-print">
              <h3 style={{ fontSize: '0.98rem', color: 'var(--navy)', display: 'flex', alignItems: 'center', gap: 6 }}>
                <MessageSquareIcon size={16} /> Report an Issue or Feedback
              </h3>
              <p className="mut" style={{ fontSize: '0.82rem', marginTop: 0 }}>
                Spot an incorrect translation, inaccessible document, or broken download? Submit a report for admin review.
              </p>

              {user ? (
                !feedbackOpen ? (
                  <button type="button" className="btn sm" style={{ width: '100%' }} onClick={() => setFeedbackOpen(true)}>
                    Report Translation / Document Issue
                  </button>
                ) : (
                  <form onSubmit={submitFeedback}>
                    {fbErr && (
                      <div style={{ marginBottom: '0.6rem' }}>
                        <AlertBanner variant="error" message={fbErr} />
                      </div>
                    )}
                    <label htmlFor="fb-type" style={{ marginTop: 0 }}>Issue Type</label>
                    <select id="fb-type" value={fbType} onChange={(e) => setFbType(e.target.value)}>
                      <option value="incorrect_translation">Incorrect Translation</option>
                      <option value="inaccessible_document">Inaccessible Document / Screen Reader Issue</option>
                      <option value="broken_download">Broken Download or Attachment</option>
                      <option value="general_feedback">General Document Feedback</option>
                    </select>

                    <label htmlFor="fb-details">Details</label>
                    <textarea
                      id="fb-details"
                      required
                      style={{ minHeight: 96 }}
                      value={fbDetails}
                      onChange={(e) => setFbDetails(e.target.value)}
                      placeholder="Describe the section, language, or accessibility issue…"
                    />

                    <div className="row" style={{ marginTop: '0.65rem', gap: '0.45rem' }}>
                      <button type="submit" className="btn pri sm" disabled={fbBusy}>
                        {fbBusy ? 'Submitting…' : 'Submit Report'}
                      </button>
                      <button type="button" className="btn ghost sm" onClick={() => setFeedbackOpen(false)}>
                        Cancel
                      </button>
                    </div>
                  </form>
                )
              ) : (
                <Link href={`/login?portal=user&next=${encodeURIComponent(`/orders/${doc.id}`)}`} className="btn sm" style={{ width: '100%' }}>
                  Sign in as Citizen to Submit Feedback
                </Link>
              )}
            </div>

            {/* Related Government Orders */}
            {doc.relatedOrders?.length > 0 && (
              <div className="card no-print">
                <h3 style={{ fontSize: '0.98rem', color: 'var(--navy)', marginBottom: '0.6rem' }}>
                  Related Government Orders
                </h3>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                  {doc.relatedOrders.map((rel) => {
                    const relTitle = rel.versions?.en?.title || Object.values(rel.versions || {})[0]?.title || rel.number;
                    return (
                      <Link key={rel.id} href={`/orders/${rel.id}`} style={{ paddingBottom: '0.5rem', borderBottom: '1px solid var(--line)' }}>
                        <div className="mut num" style={{ fontSize: '0.75rem', fontWeight: 700 }}>{rel.number}</div>
                        <div style={{ fontSize: '0.86rem', fontWeight: 600, color: 'var(--navy)' }}>{relTitle}</div>
                        <div className="mut" style={{ fontSize: '0.75rem' }}>{rel.department}</div>
                      </Link>
                    );
                  })}
                </div>
              </div>
            )}

            <Link href="/orders" className="btn ghost sm no-print">
              <ArrowLeftIcon size={14} /> Back to All Orders <ArrowRightIcon size={12} style={{ opacity: 0 }} />
            </Link>
          </aside>
        </div>
      </main>
    </PublicLayout>
  );
}
