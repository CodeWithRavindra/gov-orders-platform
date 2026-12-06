import Link from 'next/link';
import { PublicLayout } from '@/components/portal/PublicLayout';
import { Breadcrumbs } from '@/components/portal/Breadcrumbs';
import { CheckCircleIcon, GlobeIcon, ShieldIcon, UploadIcon } from '@/components/ui/Icons';

export default function AboutPage() {
  return (
    <PublicLayout>
      <section className="public-hero" style={{ padding: '1.85rem 1.25rem' }}>
        <div className="public-hero-inner">
          <Breadcrumbs items={[{ label: 'About Us' }]} />
          <h1 style={{ margin: 0 }}>About Bharat Orders</h1>
          <p className="mut" style={{ maxWidth: 680, margin: '0.45rem 0 0', fontSize: '0.95rem' }}>
            Bridging language barriers between public administration and citizens through verified multilingual circular
            publishing.
          </p>
        </div>
      </section>

      <main className="public-container" style={{ maxWidth: 1020 }}>
        <div className="split" style={{ marginBottom: '1.5rem' }}>
          <div className="card">
            <h2 style={{ color: 'var(--navy)', fontSize: '1.15rem' }}>Portal Mission &amp; Purpose</h2>
            <p style={{ color: 'var(--ink-secondary)', lineHeight: 1.7 }}>
              Public circulars, advisories, and welfare guidelines are frequently released in a single administrative
              language, making timely comprehension difficult across linguistically diverse states. Bharat Orders provides a
              structured publication pipeline so departments can draft or upload source documents, generate assisted
              translations across 13 Indian languages, enforce human reviewer approval, and release verified multilingual
              records to citizens in real time.
            </p>
          </div>

          <div className="card">
            <h2 style={{ color: 'var(--navy)', fontSize: '1.15rem' }}>Transparency &amp; Accountability</h2>
            <p style={{ color: 'var(--ink-secondary)', lineHeight: 1.7 }}>
              Every published order maintains immutable linkage to its uploaded source file (stored with SHA-256 integrity
              checks in MongoDB GridFS), reviewer sign-off metadata, publication timestamps, and full staff audit trails.
              No unapproved or draft translation is ever displayed on the public portal.
            </p>
          </div>
        </div>

        <h2 style={{ fontSize: '1.2rem', marginBottom: '0.85rem' }}>How the Verification Workflow Works</h2>
        <div className="kpi-grid" style={{ marginBottom: '1.5rem' }}>
          <div className="kpi-card">
            <UploadIcon size={20} style={{ color: 'var(--gov-blue)' }} />
            <strong>1. Ingestion &amp; OCR</strong>
            <span className="mut" style={{ fontSize: '0.83rem' }}>
              Officials upload PDF, DOCX, TXT, or MD documents (or draft text) with duplicate hash checks and OCR fallback.
            </span>
          </div>
          <div className="kpi-card">
            <GlobeIcon size={20} style={{ color: 'var(--gov-blue)' }} />
            <strong>2. Multilingual Translation</strong>
            <span className="mut" style={{ fontSize: '0.83rem' }}>
              Background jobs translate paragraphs across selected target languages using Glossary and Translation Memory.
            </span>
          </div>
          <div className="kpi-card">
            <ShieldIcon size={20} style={{ color: 'var(--saffron)' }} />
            <strong>3. Human Review &amp; Separation</strong>
            <span className="mut" style={{ fontSize: '0.83rem' }}>
              Designated Language Reviewers verify accuracy; conflict-of-interest checks prevent self-publishing edits.
            </span>
          </div>
          <div className="kpi-card">
            <CheckCircleIcon size={20} style={{ color: 'var(--grn)' }} />
            <strong>4. Citizen Release</strong>
            <span className="mut" style={{ fontSize: '0.83rem' }}>
              Verified circulars go live across state portals, search directories, and real-time citizen alert streams.
            </span>
          </div>
        </div>

        <div className="card" style={{ background: 'var(--surface-muted)' }}>
          <h3 style={{ margin: '0 0 0.35rem', color: 'var(--navy)' }}>Portal Governance Notice</h3>
          <p className="mut" style={{ margin: 0, lineHeight: 1.65 }}>
            Bharat Orders is a configurable multilingual e-governance portal architecture. Deployed administrators control
            participating departments, regional languages, enabled states, and official contact channels via verified
            environment and system settings.
          </p>
          <div className="row" style={{ marginTop: '0.9rem' }}>
            <Link href="/orders" className="btn pri sm">Browse All Orders</Link>
            <Link href="/accessibility" className="btn sm">Accessibility Statement</Link>
            <Link href="/contact" className="btn ghost sm">Contact &amp; Enquiries</Link>
          </div>
        </div>
      </main>
    </PublicLayout>
  );
}
