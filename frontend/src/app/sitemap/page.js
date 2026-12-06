import Link from 'next/link';
import { STATES } from '@/lib/constants';
import { PublicLayout } from '@/components/portal/PublicLayout';
import { Breadcrumbs } from '@/components/portal/Breadcrumbs';

const GROUPS = [
  {
    title: 'Public Gazette & Discovery',
    links: [
      { href: '/', label: 'Home Portal' },
      { href: '/orders', label: 'All Government Orders Directory' },
      { href: '/search', label: 'Global Search Engine' },
      { href: '/states', label: 'State & UT Portals Directory' },
      { href: '/departments', label: 'Departments Directory' },
      { href: '/categories', label: 'Document Categories' },
      { href: '/notifications', label: 'Latest Notifications & Announcements' },
    ],
  },
  {
    title: 'Accounts & Workspaces',
    links: [
      { href: '/login?portal=user', label: 'Citizen Sign In' },
      { href: '/login?portal=admin', label: 'Government Staff Sign In' },
      { href: '/citizen', label: 'Citizen Personalized Dashboard (requires sign-in)' },
      { href: '/dashboard', label: 'Staff Publishing & Review Workspace (requires staff sign-in)' },
    ],
  },
  {
    title: 'Information, Support & Policies',
    links: [
      { href: '/about', label: 'About Bharat Orders' },
      { href: '/help', label: 'Help Centre & FAQs' },
      { href: '/contact', label: 'Contact & Public Enquiry Tracker' },
      { href: '/accessibility', label: 'Accessibility & Display Controls' },
      { href: '/privacy-policy', label: 'Privacy Policy' },
      { href: '/terms', label: 'Terms & Conditions' },
      { href: '/copyright', label: 'Copyright Policy' },
      { href: '/disclaimer', label: 'Disclaimer' },
    ],
  },
];

export default function SitemapPage() {
  return (
    <PublicLayout>
      <section className="public-hero" style={{ padding: '1.85rem 1.25rem' }}>
        <div className="public-hero-inner">
          <Breadcrumbs items={[{ label: 'Sitemap' }]} />
          <h1 style={{ margin: 0 }}>Portal Sitemap</h1>
          <p className="mut" style={{ maxWidth: 640, margin: '0.45rem 0 0', fontSize: '0.95rem' }}>
            Complete structured index of public pages, state portals, citizen tools, and policy documents.
          </p>
        </div>
      </section>

      <main className="public-container">
        <div className="split" style={{ marginBottom: '1.5rem' }}>
          {GROUPS.map((g) => (
            <div key={g.title} className="card">
              <h2 style={{ fontSize: '1.08rem', color: 'var(--navy)', marginBottom: '0.6rem' }}>{g.title}</h2>
              <ul style={{ margin: 0, paddingLeft: '1.15rem', lineHeight: 1.9 }}>
                {g.links.map((l) => (
                  <li key={l.href}>
                    <Link href={l.href} style={{ color: 'var(--gov-blue)', fontWeight: 500 }}>
                      {l.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}

          <div className="card">
            <h2 style={{ fontSize: '1.08rem', color: 'var(--navy)', marginBottom: '0.6rem' }}>Regional State Portals</h2>
            <div className="chips">
              {STATES.map((s) => (
                <Link key={s.code} href={`/state/${s.code}`} className="chip">
                  {s.name} ({s.code})
                </Link>
              ))}
            </div>
          </div>
        </div>
      </main>
    </PublicLayout>
  );
}
