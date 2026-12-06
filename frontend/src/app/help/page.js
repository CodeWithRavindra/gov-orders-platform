import Link from 'next/link';
import { PublicLayout } from '@/components/portal/PublicLayout';
import { Breadcrumbs } from '@/components/portal/Breadcrumbs';

const FAQS = [
  {
    q: 'How do I search for a government order or circular?',
    a: 'Use the Search bar in the top header or visit Advanced Search (/search) and All Government Orders (/orders). You can search by order number, department, keywords, state, category, language availability, or publication date range.',
  },
  {
    q: 'How do I switch reading languages across the portal?',
    a: 'Use the language selector in the top utility bar to set your global reading preference across all 13 supported Unicode languages, or click a language pill directly inside any order reader card.',
  },
  {
    q: 'How do I download an official document or translated text?',
    a: 'Open any order via "Read & Verify" (/orders/[id]) or from your Citizen Dashboard. Click "Download Original" to retrieve the preserved source PDF/DOCX/TXT from storage, or click "Export TXT" to download the verified text in your chosen regional language.',
  },
  {
    q: 'How do accessibility features like Audio Read-Aloud and Dark Mode work?',
    a: 'Use the Light / Dark / System theme button in the header to switch themes cleanly without contrast loss. Inside any document reader or the Citizen Dashboard, click "Listen" to hear the order read aloud in the selected Indian language locale via your browser speech engine.',
  },
  {
    q: 'What if I notice an issue in a translation or broken download?',
    a: 'Sign in as a Citizen and use the "Report Issue / Feedback" button inside any order page or your Citizen Dashboard. Reports are stored securely for admin review without altering verified public records directly.',
  },
  {
    q: 'What is the difference between Citizen Sign In and Staff Sign In?',
    a: 'Citizens sign in via the User tab (/login?portal=user) to save bookmarks, organize folders, follow states, and track alerts. Department officials, translation reviewers, and Super Admins sign in via the Admin tab (/login?portal=admin).',
  },
];

export default function HelpPage() {
  return (
    <PublicLayout>
      <section className="public-hero" style={{ padding: '1.85rem 1.25rem' }}>
        <div className="public-hero-inner">
          <Breadcrumbs items={[{ label: 'Help Centre' }]} />
          <h1 style={{ margin: 0 }}>Help Centre &amp; User Guide</h1>
          <p className="mut" style={{ maxWidth: 660, margin: '0.45rem 0 0', fontSize: '0.95rem' }}>
            Step-by-step guidance on searching circulars, downloading files, switching languages, and using portal
            accessibility features.
          </p>
        </div>
      </section>

      <main className="public-container" style={{ maxWidth: 960 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem', marginBottom: '1.5rem' }}>
          {FAQS.map((item, idx) => (
            <details key={item.q} className="card" open={idx === 0}>
              <summary style={{ cursor: 'pointer', fontWeight: 700, color: 'var(--navy)', fontSize: '1rem' }}>
                {item.q}
              </summary>
              <p style={{ margin: '0.75rem 0 0', color: 'var(--ink-secondary)', lineHeight: 1.7 }}>
                {item.a}
              </p>
            </details>
          ))}
        </div>

        <div className="card" style={{ background: 'var(--surface-muted)' }}>
          <h3 style={{ margin: '0 0 0.35rem', color: 'var(--navy)' }}>Need further assistance?</h3>
          <p className="mut" style={{ margin: '0 0 0.85rem' }}>
            Submit a formal portal enquiry and track its resolution using your generated reference code.
          </p>
          <div className="row">
            <Link href="/contact" className="btn pri sm">Contact &amp; Enquiry Form</Link>
            <Link href="/accessibility" className="btn sm">Accessibility Controls</Link>
            <Link href="/search" className="btn ghost sm">Open Advanced Search</Link>
          </div>
        </div>
      </main>
    </PublicLayout>
  );
}
