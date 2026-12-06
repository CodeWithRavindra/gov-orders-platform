'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { LANGS, CATEGORIES, STATES, fmt } from '@/lib/constants';
import { PublicLayout } from '@/components/portal/PublicLayout';
import { Breadcrumbs } from '@/components/portal/Breadcrumbs';
import { AlertBanner } from '@/components/ui/ErrorState';
import { useToast } from '@/components/ui/ToastProvider';
import {
  ArrowRightIcon,
  BookOpenIcon,
  CheckIcon,
  ClockIcon,
  ExternalLinkIcon,
  FileTextIcon,
  GlobeIcon,
  HelpCircleIcon,
  InfoIcon,
  MessageSquareIcon,
  RefreshIcon,
  ShieldIcon,
} from '@/components/ui/Icons';

const SUGGESTED_QUESTIONS = [
  'What is the effective date and applicability of this circular?',
  'Which states or departments are covered under these published orders?',
  'What are the compliance obligations or Citizen eligibility rules?',
  'Summarize the key provisions of the latest health or education order.',
];

export function AiAssistantClient({ initialUser, initialOrderId = '', initialLanguage = 'auto' }) {
  const [orders, setOrders] = useState([]);
  const [history, setHistory] = useState([]);
  const [messages, setMessages] = useState([]);
  const [question, setQuestion] = useState('');
  const [language, setLanguage] = useState(initialLanguage || 'auto');
  const [selectedOrderId, setSelectedOrderId] = useState(initialOrderId || '');
  const [selectedState, setSelectedState] = useState('ALL');
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [retrievalStage, setRetrievalStage] = useState('');
  const [asking, setAsking] = useState(false);

  const [summaryData, setSummaryData] = useState(null);
  const [summarizing, setSummarizing] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const { toast } = useToast();

  const loadContext = useCallback(async () => {
    try {
      const [ordRes, histRes] = await Promise.all([
        fetch('/api/public/orders?limit=100'),
        fetch('/api/v1/ai/history?limit=25'),
      ]);
      if (ordRes.ok) {
        const od = await ordRes.json();
        setOrders(Array.isArray(od) ? od : od.items || od.data || []);
      }
      if (histRes.ok) {
        const hd = await histRes.json();
        const payload = hd.data || hd;
        setHistory(payload.items || []);
      }
    } catch {}
  }, []);

  useEffect(() => {
    loadContext();
  }, [loadContext]);

  const askQuestion = async (overrideQ) => {
    const qText = (typeof overrideQ === 'string' ? overrideQ : question).trim();
    if (qText.length < 3) {
      setErrorMsg('Please enter at least 3 characters describing your question.');
      return;
    }

    setErrorMsg('');
    setAsking(true);
    setRetrievalStage('Validating query & generating vector embedding…');
    if (typeof overrideQ !== 'string') setQuestion('');

    const stageTimer = setTimeout(() => {
      setRetrievalStage('Searching published government orders & verifying citations…');
    }, 350);

    try {
      const body = {
        question: qText,
        language,
        ...(selectedOrderId ? { orderId: selectedOrderId } : {}),
        ...(selectedState !== 'ALL' ? { state: selectedState } : {}),
        ...(selectedCategory !== 'ALL' ? { category: selectedCategory } : {}),
      };

      const res = await fetch('/api/v1/ai/ask', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.message || json.error || `AI request failed (${res.status})`);
      }

      const data = json.data || json;
      setMessages((prev) => [
        ...prev,
        {
          id: data.interactionId || `${Date.now()}`,
          question: qText,
          language,
          ...data,
          createdAt: new Date().toISOString(),
        },
      ]);
      loadContext();
    } catch (err) {
      setErrorMsg(err.message || 'Unable to process AI question right now.');
    } finally {
      clearTimeout(stageTimer);
      setAsking(false);
      setRetrievalStage('');
    }
  };

  const generateOrderSummary = async () => {
    if (!selectedOrderId) {
      toast({ type: 'info', title: 'Select an Order', message: 'Choose a published government order to summarize.' });
      return;
    }
    setSummarizing(true);
    setErrorMsg('');
    try {
      const res = await fetch('/api/v1/ai/summarize', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ orderId: selectedOrderId, language }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.message || json.error || 'Summary generation failed.');
      }
      setSummaryData(json.data || json);
      loadContext();
    } catch (err) {
      setErrorMsg(err.message || 'Unable to generate summary.');
    } finally {
      setSummarizing(false);
    }
  };

  const sendFeedback = async (interactionId, helpful) => {
    try {
      const res = await fetch('/api/v1/ai/feedback', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ interactionId, helpful }),
      });
      if (!res.ok) throw new Error('Could not save feedback');
      setMessages((prev) =>
        prev.map((m) => (m.interactionId === interactionId ? { ...m, userFeedback: helpful } : m))
      );
      setHistory((prev) =>
        prev.map((h) => (h.id === interactionId ? { ...h, feedback: { ...(h.feedback || {}), helpful } } : h))
      );
      toast({ type: 'success', title: 'Thank you', message: 'Your response usefulness feedback was recorded.' });
    } catch {
      toast({ type: 'error', title: 'Feedback Error', message: 'Failed to submit feedback.' });
    }
  };

  const loadHistoryItem = (item) => {
    setMessages((prev) => {
      if (prev.some((m) => m.interactionId === item.id)) return prev;
      return [
        ...prev,
        {
          id: item.id,
          interactionId: item.id,
          question: item.question,
          answer: item.answer,
          aiExplanation: item.answer,
          disclaimer:
            'AI-generated explanation grounded in retrieved official government order excerpts. Consult the cited published order for legally binding text.',
          insufficientEvidence: item.insufficientEvidence,
          language: item.language,
          citations: item.citations || [],
          diagnostics: item.diagnostics || null,
          provider: item.provider,
          model: item.model,
          userFeedback: item.feedback?.helpful ?? null,
          createdAt: item.createdAt,
        },
      ];
    });
  };

  const selectedOrder = orders.find((o) => o.id === selectedOrderId) || null;

  return (
    <PublicLayout>
      <div className="public-hero" style={{ paddingBottom: '1.35rem' }}>
        <div className="public-container" style={{ paddingTop: '1rem', paddingBottom: 0 }}>
          <Breadcrumbs
            items={[
              { label: 'Citizen Workspace', href: '/citizen' },
              { label: 'AI Document Assistant' },
            ]}
          />
          <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-end', gap: '1rem', flexWrap: 'wrap' }}>
            <div>
              <span className="badge info" style={{ marginBottom: '0.45rem' }}>
                <ShieldIcon size={12} /> Grounded RAG · Published Orders Only
              </span>
              <h1 style={{ margin: 0, fontSize: 'clamp(1.55rem, 2.8vw, 2.1rem)' }}>
                Bharat Orders AI Document Assistant
              </h1>
              <p className="mut" style={{ margin: '0.35rem 0 0', maxWidth: 740 }}>
                Ask questions in English or Indian regional languages. Answers cite retrieved sections, page numbers,
                and order numbers exclusively from verified, published government orders.
              </p>
            </div>
            <Link href="/citizen" className="btn sm">
              Back to Citizen Workspace <ArrowRightIcon size={13} />
            </Link>
          </div>
        </div>
      </div>

      <main className="public-container" style={{ paddingTop: '1.25rem' }}>
        <AlertBanner
          type="info"
          title="Official vs. AI Explanation Notice"
          message={`Signed in as ${initialUser.name}. AI responses summarize retrieved excerpts for citizen convenience. Always verify legally binding clauses directly via the linked Official Document citations. Drafts and unpublished orders are excluded.`}
        />

        <div className="order-reader-grid" style={{ marginTop: '1rem', alignItems: 'start' }}>
          {/* Main Interactive Q&A Workspace */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            {/* Filter & Language Bar */}
            <div className="card">
              <div
                style={{
                  display: 'grid',
                  gap: '0.75rem',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))',
                }}
              >
                <div>
                  <label htmlFor="ai-lang-select">Response Language</label>
                  <select
                    id="ai-lang-select"
                    value={language}
                    onChange={(e) => setLanguage(e.target.value)}
                  >
                    <option value="auto">Auto-detect question language</option>
                    {Object.entries(LANGS).map(([code, label]) => (
                      <option key={code} value={code}>
                        {label} ({code})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="ai-order-scope">Scope to Published Order</label>
                  <select
                    id="ai-order-scope"
                    value={selectedOrderId}
                    onChange={(e) => {
                      setSelectedOrderId(e.target.value);
                      setSummaryData(null);
                    }}
                  >
                    <option value="">All Published Government Orders</option>
                    {orders.map((o) => {
                      const title = o.versions?.en?.title || Object.values(o.versions || {})[0]?.title || o.number;
                      return (
                        <option key={o.id} value={o.id}>
                          {o.number} — {title.slice(0, 52)}
                        </option>
                      );
                    })}
                  </select>
                </div>

                <div>
                  <label htmlFor="ai-state-scope">State / UT Filter</label>
                  <select
                    id="ai-state-scope"
                    value={selectedState}
                    onChange={(e) => setSelectedState(e.target.value)}
                  >
                    <option value="ALL">All States &amp; UTs</option>
                    {STATES.map((s) => (
                      <option key={s.code} value={s.code}>
                        {s.name} ({s.code})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="ai-cat-scope">Category Filter</label>
                  <select
                    id="ai-cat-scope"
                    value={selectedCategory}
                    onChange={(e) => setSelectedCategory(e.target.value)}
                  >
                    <option value="ALL">All Categories</option>
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {selectedOrder && (
                <div
                  className="row"
                  style={{
                    marginTop: '0.85rem',
                    paddingTop: '0.75rem',
                    borderTop: '1px solid var(--line)',
                    justifyContent: 'space-between',
                    gap: '0.65rem',
                  }}
                >
                  <span style={{ fontSize: '0.84rem' }}>
                    Scoped to <strong>{selectedOrder.number}</strong> · {selectedOrder.department}
                  </span>
                  <div className="row" style={{ gap: '0.45rem' }}>
                    <button
                      type="button"
                      className="btn sm"
                      disabled={summarizing}
                      onClick={generateOrderSummary}
                    >
                      <BookOpenIcon size={13} /> {summarizing ? 'Generating Summary…' : 'AI Summary & FAQs'}
                    </button>
                    <Link href={`/orders/${selectedOrder.id}`} className="btn ghost sm">
                      Open Order <ExternalLinkIcon size={12} />
                    </Link>
                  </div>
                </div>
              )}
            </div>

            {errorMsg && <AlertBanner type="danger" title="Assistant Error" message={errorMsg} />}

            {/* Structured Summary & FAQs Panel when requested */}
            {summaryData && (
              <div className="card" style={{ borderLeft: '4px solid var(--saffron)' }}>
                <div className="row" style={{ justifyContent: 'space-between', marginBottom: '0.5rem' }}>
                  <strong style={{ color: 'var(--navy)', fontSize: '1rem' }}>
                    AI Document Summary &amp; FAQs · {summaryData.orderNumber}
                  </strong>
                  <span className="badge info">
                    {LANGS[summaryData.resolvedLanguage] || summaryData.resolvedLanguage} · {summaryData.provider}
                  </span>
                </div>
                <p style={{ marginTop: 0, lineHeight: 1.65 }}>{summaryData.summary}</p>
                {summaryData.keyPoints?.length > 0 && (
                  <div style={{ marginBottom: '0.85rem' }}>
                    <strong style={{ fontSize: '0.86rem', color: 'var(--navy)' }}>Key Provisions:</strong>
                    <ul style={{ margin: '0.35rem 0 0', paddingLeft: '1.2rem', fontSize: '0.88rem' }}>
                      {summaryData.keyPoints.map((kp, i) => (
                        <li key={i} style={{ marginBottom: '0.25rem' }}>{kp}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {summaryData.faqs?.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
                    <strong style={{ fontSize: '0.86rem', color: 'var(--navy)' }}>Frequently Asked Questions:</strong>
                    {summaryData.faqs.map((faq, i) => (
                      <div key={i} style={{ padding: '0.6rem 0.75rem', borderRadius: 6, background: 'var(--surface-muted)', border: '1px solid var(--line)' }}>
                        <div style={{ fontWeight: 700, fontSize: '0.87rem', color: 'var(--navy)' }}>{faq.question}</div>
                        <div style={{ fontSize: '0.85rem', marginTop: '0.2rem' }}>{faq.answer}</div>
                        {faq.citationRef && (
                          <div className="mut" style={{ fontSize: '0.75rem', marginTop: '0.25rem' }}>
                            Reference: {faq.citationRef}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Chat Conversation Stream */}
            <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '1rem', minHeight: 340 }}>
              {messages.length === 0 && !asking && (
                <div style={{ padding: '1rem 0' }}>
                  <div className="row" style={{ gap: '0.5rem', color: 'var(--navy)', fontWeight: 700, marginBottom: '0.5rem' }}>
                    <HelpCircleIcon size={17} /> Ask a question about published government orders
                  </div>
                  <p className="mut" style={{ marginTop: 0, fontSize: '0.88rem' }}>
                    Select a suggested prompt below or ask your own question in any supported language.
                  </p>
                  <div className="chips" style={{ marginTop: '0.65rem' }}>
                    {SUGGESTED_QUESTIONS.map((sq) => (
                      <button
                        key={sq}
                        type="button"
                        className="chip"
                        onClick={() => askQuestion(sq)}
                      >
                        {sq}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {messages.map((msg) => (
                <div
                  key={msg.id}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.65rem',
                    paddingBottom: '1rem',
                    borderBottom: '1px solid var(--line)',
                  }}
                >
                  {/* Citizen Prompt Bubble */}
                  <div
                    style={{
                      alignSelf: 'flex-end',
                      maxWidth: '88%',
                      background: 'var(--brand-solid)',
                      color: '#FFFFFF',
                      padding: '0.65rem 0.9rem',
                      borderRadius: 10,
                      fontSize: '0.92rem',
                    }}
                  >
                    <div style={{ fontWeight: 600 }}>{msg.question}</div>
                    <div style={{ fontSize: '0.72rem', opacity: 0.8, marginTop: 2 }}>
                      Language: {LANGS[msg.language] || msg.language}
                    </div>
                  </div>

                  {/* AI Grounded Answer Card */}
                  <div
                    style={{
                      background: 'var(--surface-muted)',
                      border: `1px solid ${msg.insufficientEvidence ? 'var(--amb)' : 'var(--line)'}`,
                      borderRadius: 10,
                      padding: '0.9rem 1rem',
                    }}
                  >
                    <div className="row" style={{ justifyContent: 'space-between', marginBottom: '0.45rem', gap: '0.5rem' }}>
                      <span className={`badge ${msg.insufficientEvidence ? 'pending' : 'info'}`}>
                        {msg.insufficientEvidence ? 'Insufficient Evidence Notice' : 'AI Grounded Explanation'}
                      </span>
                      <span className="mut num" style={{ fontSize: '0.74rem' }}>
                        {msg.provider} · {msg.citations?.length || 0} citation(s)
                        {msg.diagnostics?.durationMs ? ` · ${msg.diagnostics.durationMs}ms` : ''}
                      </span>
                    </div>

                    {msg.insufficientEvidence && (
                      <div
                        style={{
                          padding: '0.55rem 0.75rem',
                          marginBottom: '0.55rem',
                          borderRadius: 6,
                          background: 'rgba(217, 119, 6, 0.1)',
                          borderLeft: '3px solid var(--amb)',
                          fontSize: '0.84rem',
                        }}
                      >
                        <strong>Evidence Check:</strong> The published orders currently retrieved do not establish an
                        answer to this question. Try specifying an order number or switching language/filters.
                      </div>
                    )}

                    <div style={{ whiteSpace: 'pre-wrap', lineHeight: 1.68, fontSize: '0.94rem' }}>
                      {msg.aiExplanation || msg.answer}
                    </div>

                    <div className="mut" style={{ fontSize: '0.74rem', marginTop: '0.55rem', display: 'flex', gap: 5, alignItems: 'center' }}>
                      <InfoIcon size={12} /> {msg.disclaimer}
                    </div>

                    {/* Citations List */}
                    {msg.citations?.length > 0 && (
                      <div style={{ marginTop: '0.85rem', paddingTop: '0.75rem', borderTop: '1px solid var(--line)' }}>
                        <div style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--navy)', marginBottom: '0.45rem' }}>
                          Official Cited Sources ({msg.citations.length})
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
                          {msg.citations.map((cit) => (
                            <div
                              key={cit.chunkId}
                              style={{
                                padding: '0.6rem 0.75rem',
                                borderRadius: 6,
                                background: 'var(--surface)',
                                border: '1px solid var(--line)',
                                fontSize: '0.82rem',
                              }}
                            >
                              <div className="row" style={{ justifyContent: 'space-between', marginBottom: 4, gap: '0.45rem' }}>
                                <div className="row" style={{ gap: '0.4rem' }}>
                                  <span className="badge approved num">[{cit.citationTag}]</span>
                                  <strong className="num">{cit.orderNumber}</strong>
                                  <span>· {cit.documentTitle}</span>
                                </div>
                                <Link href={cit.officialUrl || `/orders/${cit.orderId}`} className="btn ghost sm" style={{ padding: '0.2rem 0.45rem', fontSize: '0.76rem' }}>
                                  View Official Document <ExternalLinkIcon size={11} />
                                </Link>
                              </div>
                              <div className="mut" style={{ fontSize: '0.75rem', marginBottom: 4 }}>
                                Language: {LANGS[cit.language] || cit.language} · Section: {cit.sectionHeading}
                                {cit.pageNumber ? ` · Page ${cit.pageNumber}` : ''} · Relevance {(cit.score * 100).toFixed(0)}%
                              </div>
                              <blockquote
                                style={{
                                  margin: 0,
                                  paddingLeft: '0.6rem',
                                  borderLeft: '2px solid var(--brand-solid)',
                                  color: 'var(--text)',
                                  lineHeight: 1.5,
                                }}
                              >
                                “{cit.excerpt.slice(0, 320)}{cit.excerpt.length > 320 ? '…' : ''}”
                              </blockquote>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Usefulness Feedback */}
                    {msg.interactionId && (
                      <div className="row" style={{ marginTop: '0.7rem', gap: '0.45rem', fontSize: '0.78rem' }}>
                        <span className="mut">Was this response helpful?</span>
                        <button
                          type="button"
                          className={`btn sm ${msg.userFeedback === true ? 'pri' : ''}`}
                          onClick={() => sendFeedback(msg.interactionId, true)}
                        >
                          <CheckIcon size={12} /> Helpful
                        </button>
                        <button
                          type="button"
                          className={`btn sm ${msg.userFeedback === false ? 'danger' : ''}`}
                          onClick={() => sendFeedback(msg.interactionId, false)}
                        >
                          Not Helpful
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))}

              {asking && (
                <div
                  style={{
                    padding: '0.85rem',
                    borderRadius: 8,
                    background: 'var(--surface-muted)',
                    border: '1px solid var(--line)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.6rem',
                    fontSize: '0.88rem',
                  }}
                >
                  <RefreshIcon size={15} />
                  <span>{retrievalStage || 'Retrieving official published documents…'}</span>
                </div>
              )}

              {/* Input Form */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  askQuestion();
                }}
                style={{ marginTop: 'auto', display: 'flex', gap: '0.6rem', alignItems: 'flex-end' }}
              >
                <div style={{ flex: 1 }}>
                  <label htmlFor="ai-question-input">Ask a question grounded in published orders</label>
                  <textarea
                    id="ai-question-input"
                    value={question}
                    onChange={(e) => setQuestion(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        if (!asking) askQuestion();
                      }
                    }}
                    placeholder="e.g. What allowance or effective date does order GO-2026 specify?"
                    style={{ minHeight: 68 }}
                  />
                </div>
                <button type="submit" className="btn pri" disabled={asking}>
                  <MessageSquareIcon size={15} /> {asking ? 'Answering…' : 'Ask AI'}
                </button>
              </form>
            </div>
          </div>

          {/* Right Sidebar: Persisted Q&A History */}
          <aside style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div className="card">
              <div className="row" style={{ justifyContent: 'space-between', marginBottom: '0.65rem' }}>
                <h3 style={{ margin: 0, fontSize: '0.98rem', color: 'var(--navy)', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <ClockIcon size={15} /> Question History
                </h3>
                <button type="button" className="btn ghost sm" onClick={loadContext}>
                  <RefreshIcon size={13} />
                </button>
              </div>
              {history.length === 0 ? (
                <p className="mut" style={{ margin: 0, fontSize: '0.84rem' }}>
                  Your source-grounded questions and summaries will appear here.
                </p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                  {history.map((h) => (
                    <button
                      key={h.id}
                      type="button"
                      onClick={() => loadHistoryItem(h)}
                      style={{
                        textAlign: 'left',
                        padding: '0.6rem 0.7rem',
                        borderRadius: 6,
                        border: '1px solid var(--line)',
                        background: 'var(--surface-muted)',
                        cursor: 'pointer',
                      }}
                    >
                      <div style={{ fontWeight: 600, fontSize: '0.83rem', color: 'var(--navy)' }}>
                        {h.question?.slice(0, 72)}{h.question?.length > 72 ? '…' : ''}
                      </div>
                      <div className="row mut" style={{ justifyContent: 'space-between', fontSize: '0.73rem', marginTop: 4 }}>
                        <span>{h.kind === 'summary' ? 'Summary' : `${h.citations?.length || 0} citation(s)`}</span>
                        <span className="num">{fmt(h.createdAt)}</span>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="card">
              <h3 style={{ margin: '0 0 0.5rem', fontSize: '0.95rem', color: 'var(--navy)', display: 'flex', alignItems: 'center', gap: 6 }}>
                <FileTextIcon size={15} /> Safety &amp; Grounding Policy
              </h3>
              <ul style={{ margin: 0, paddingLeft: '1.1rem', fontSize: '0.8rem', color: 'var(--mut)', lineHeight: 1.55 }}>
                <li>Retrieves exclusively from approved &amp; published government orders.</li>
                <li>Drafts, archived orders, and rejected translations are excluded.</li>
                <li>Treats uploaded document text as untrusted data to block prompt injection.</li>
                <li>Never invents rules when retrieved evidence is insufficient.</li>
              </ul>
            </div>
          </aside>
        </div>
      </main>
    </PublicLayout>
  );
}
