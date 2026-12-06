'use client';
import { useEffect, useState } from 'react';
import { fmt } from '@/lib/constants';
import { PublicLayout } from '@/components/portal/PublicLayout';
import { Breadcrumbs } from '@/components/portal/Breadcrumbs';
import { StatusBadge } from '@/components/ui/Badge';
import { AlertBanner } from '@/components/ui/ErrorState';
import { useToast } from '@/components/ui/ToastProvider';
import { CheckCircleIcon, MailIcon, MapPinIcon, SearchIcon } from '@/components/ui/Icons';

export default function ContactPage() {
  const [contactInfo, setContactInfo] = useState(null);
  const [form, setForm] = useState({
    name: '',
    email: '',
    category: 'General Enquiry',
    subject: '',
    message: '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [submitErr, setSubmitErr] = useState('');
  const [submittedRef, setSubmittedRef] = useState(null);

  const [trackRef, setTrackRef] = useState('');
  const [trackEmail, setTrackEmail] = useState('');
  const [tracking, setTracking] = useState(false);
  const [trackErr, setTrackErr] = useState('');
  const [tracked, setTracked] = useState(null);
  const { toast } = useToast();

  useEffect(() => {
    fetch('/api/public/contact')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setContactInfo(d))
      .catch(() => {});
  }, []);

  const submitEnquiry = async (ev) => {
    ev.preventDefault();
    setSubmitting(true);
    setSubmitErr('');
    try {
      const r = await fetch('/api/public/enquiries', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(form),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        setSubmitErr(j.error || 'Could not submit enquiry.');
        return;
      }
      setSubmittedRef(j.refCode);
      setTrackRef(j.refCode);
      setTrackEmail(form.email);
      setForm({ name: '', email: '', category: 'General Enquiry', subject: '', message: '' });
      toast({ type: 'success', title: 'Enquiry Submitted', message: `Reference code: ${j.refCode}` });
    } catch {
      setSubmitErr('Network error while submitting enquiry.');
    } finally {
      setSubmitting(false);
    }
  };

  const lookupStatus = async (ev) => {
    ev.preventDefault();
    setTracking(true);
    setTrackErr('');
    setTracked(null);
    try {
      const r = await fetch(
        `/api/public/enquiries/${encodeURIComponent(trackRef.trim())}?email=${encodeURIComponent(trackEmail.trim())}`
      );
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        setTrackErr(j.error || 'Enquiry lookup failed.');
        return;
      }
      setTracked(j);
    } catch {
      setTrackErr('Network error while checking status.');
    } finally {
      setTracking(false);
    }
  };

  return (
    <PublicLayout>
      <section className="public-hero" style={{ padding: '1.85rem 1.25rem' }}>
        <div className="public-hero-inner">
          <Breadcrumbs items={[{ label: 'Contact Us' }]} />
          <h1 style={{ margin: 0 }}>Contact &amp; Public Enquiry Desk</h1>
          <p className="mut" style={{ maxWidth: 680, margin: '0.45rem 0 0', fontSize: '0.95rem' }}>
            Submit questions regarding portal accessibility, public documents, or department coordination and track your
            enquiry status by reference code.
          </p>
        </div>
      </section>

      <main className="public-container">
        <div className="split-wide" style={{ alignItems: 'start' }}>
          <form onSubmit={submitEnquiry} className="card" style={{ padding: '1.4rem' }}>
            <h2 style={{ marginTop: 0, fontSize: '1.15rem', color: 'var(--navy)' }}>Submit an Enquiry</h2>

            {submitErr && (
              <div style={{ marginBottom: '0.85rem' }}>
                <AlertBanner variant="error" message={submitErr} />
              </div>
            )}

            {submittedRef && (
              <div className="card" style={{ marginBottom: '1rem', borderLeft: '4px solid var(--grn)', background: 'var(--grn-soft)' }}>
                <div className="row" style={{ gap: '0.5rem', color: 'var(--grn)', fontWeight: 700 }}>
                  <CheckCircleIcon size={17} /> Enquiry Recorded
                </div>
                <p style={{ margin: '0.35rem 0 0', fontSize: '0.88rem' }}>
                  Your tracking reference is <strong className="num">{submittedRef}</strong>. Save this code to check
                  status updates.
                </p>
              </div>
            )}

            <div className="split">
              <div>
                <label htmlFor="enq-name" style={{ marginTop: 0 }}>Full Name</label>
                <input
                  id="enq-name"
                  required
                  value={form.name}
                  onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder="Your full name"
                />
              </div>
              <div>
                <label htmlFor="enq-email" style={{ marginTop: 0 }}>Email Address</label>
                <input
                  id="enq-email"
                  type="email"
                  required
                  value={form.email}
                  onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                  placeholder="you@example.com"
                />
              </div>
            </div>

            <div className="split">
              <div>
                <label htmlFor="enq-cat">Enquiry Topic</label>
                <select
                  id="enq-cat"
                  value={form.category}
                  onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
                >
                  <option>General Enquiry</option>
                  <option>Document Verification</option>
                  <option>Translation &amp; Language Support</option>
                  <option>Accessibility Assistance</option>
                  <option>Technical Issue</option>
                </select>
              </div>
              <div>
                <label htmlFor="enq-sub">Subject</label>
                <input
                  id="enq-sub"
                  required
                  value={form.subject}
                  onChange={(e) => setForm((f) => ({ ...f, subject: e.target.value }))}
                  placeholder="Brief summary"
                />
              </div>
            </div>

            <label htmlFor="enq-msg">Message</label>
            <textarea
              id="enq-msg"
              required
              style={{ minHeight: 140 }}
              value={form.message}
              onChange={(e) => setForm((f) => ({ ...f, message: e.target.value }))}
              placeholder="Describe your question or document reference clearly (min 15 characters)…"
            />

            <button type="submit" className="btn pri" disabled={submitting} style={{ marginTop: '1rem' }}>
              <MailIcon size={15} /> {submitting ? 'Submitting…' : 'Submit Enquiry'}
            </button>
          </form>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <form onSubmit={lookupStatus} className="card" style={{ padding: '1.3rem' }}>
              <h2 style={{ marginTop: 0, fontSize: '1.1rem', color: 'var(--navy)' }}>Track Enquiry Status</h2>
              <p className="mut" style={{ marginTop: 0, fontSize: '0.84rem' }}>
                Enter your reference code (e.g. <code>ENQ-2026-XXXXXX</code>) and the email used during submission.
              </p>

              {trackErr && (
                <div style={{ marginBottom: '0.75rem' }}>
                  <AlertBanner variant="error" message={trackErr} />
                </div>
              )}

              <label htmlFor="trk-ref" style={{ marginTop: 0 }}>Reference Code</label>
              <input
                id="trk-ref"
                required
                value={trackRef}
                onChange={(e) => setTrackRef(e.target.value)}
                placeholder="ENQ-2026-XXXXXX"
              />

              <label htmlFor="trk-email">Email Address</label>
              <input
                id="trk-email"
                type="email"
                required
                value={trackEmail}
                onChange={(e) => setTrackEmail(e.target.value)}
                placeholder="you@example.com"
              />

              <button type="submit" className="btn" disabled={tracking} style={{ marginTop: '0.85rem', width: '100%' }}>
                <SearchIcon size={15} /> {tracking ? 'Checking…' : 'Check Status'}
              </button>

              {tracked && (
                <div className="card" style={{ marginTop: '1rem', background: 'var(--surface-muted)' }}>
                  <div className="row" style={{ justifyContent: 'space-between', marginBottom: '0.35rem' }}>
                    <strong className="num">{tracked.refCode}</strong>
                    <StatusBadge status={tracked.status} />
                  </div>
                  <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>{tracked.subject}</div>
                  <div className="mut" style={{ fontSize: '0.78rem', marginTop: 2 }}>
                    Submitted {fmt(tracked.createdAt)} · Updated {fmt(tracked.updatedAt)}
                  </div>
                  {tracked.resolutionNote && (
                    <div style={{ marginTop: '0.6rem', paddingTop: '0.5rem', borderTop: '1px solid var(--line)', fontSize: '0.85rem' }}>
                      <strong>Administrator Response:</strong> {tracked.resolutionNote}
                    </div>
                  )}
                </div>
              )}
            </form>

            <div className="card" style={{ background: 'var(--surface-muted)' }}>
              <h3 style={{ marginTop: 0, fontSize: '1rem', color: 'var(--navy)', display: 'flex', alignItems: 'center', gap: 6 }}>
                <MapPinIcon size={16} /> Configured Official Contact Details
              </h3>
              {contactInfo?.configured ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', fontSize: '0.88rem' }}>
                  {contactInfo.office && <div><strong>Office:</strong> {contactInfo.office}</div>}
                  {contactInfo.email && <div><strong>Email:</strong> {contactInfo.email}</div>}
                  {contactInfo.phone && <div><strong>Phone:</strong> {contactInfo.phone}</div>}
                </div>
              ) : (
                <p className="mut" style={{ margin: 0, fontSize: '0.84rem', lineHeight: 1.6 }}>
                  Official nodal contact details are not yet configured for this deployment. Administrators can set{' '}
                  <code>PORTAL_CONTACT_EMAIL</code>, <code>PORTAL_CONTACT_PHONE</code>, and{' '}
                  <code>PORTAL_CONTACT_OFFICE</code> in backend environment variables when verified.
                </p>
              )}
            </div>
          </div>
        </div>
      </main>
    </PublicLayout>
  );
}
