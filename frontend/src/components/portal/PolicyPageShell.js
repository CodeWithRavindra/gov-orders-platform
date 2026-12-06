import Link from 'next/link';
import { PublicLayout } from '@/components/portal/PublicLayout';
import { Breadcrumbs } from '@/components/portal/Breadcrumbs';

export function PolicyPageShell({ title, subtitle, breadcrumbLabel, effectiveNote, sections = [] }) {
  return (
    <PublicLayout>
      <section className="public-hero" style={{ padding: '2rem 1.25rem' }}>
        <div className="public-hero-inner">
          <Breadcrumbs items={[{ label: breadcrumbLabel || title }]} />
          <h1 style={{ margin: 0 }}>{title}</h1>
          {subtitle && (
            <p className="mut" style={{ maxWidth: 680, margin: '0.45rem 0 0', fontSize: '0.95rem' }}>
              {subtitle}
            </p>
          )}
        </div>
      </section>

      <main className="public-container" style={{ maxWidth: 920 }}>
        <div className="card" style={{ padding: '1.5rem 1.75rem' }}>
          {effectiveNote && (
            <div className="badge info" style={{ marginBottom: '1rem' }}>
              {effectiveNote}
            </div>
          )}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.35rem' }}>
            {sections.map((sec) => (
              <section key={sec.heading}>
                <h2 style={{ fontSize: '1.1rem', color: 'var(--navy)', marginBottom: '0.35rem' }}>
                  {sec.heading}
                </h2>
                <p style={{ margin: 0, color: 'var(--ink-secondary)', lineHeight: 1.7 }}>
                  {sec.body}
                </p>
              </section>
            ))}
          </div>

          <div className="row" style={{ marginTop: '1.75rem', paddingTop: '1rem', borderTop: '1px solid var(--line)' }}>
            <Link href="/" className="btn sm">Return to Home</Link>
            <Link href="/contact" className="btn ghost sm">Submit Portal Enquiry</Link>
            <Link href="/help" className="btn ghost sm">Help Centre</Link>
          </div>
        </div>
      </main>
    </PublicLayout>
  );
}
