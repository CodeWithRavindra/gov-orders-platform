'use client';
import Link from 'next/link';
import Nav from '@/components/Nav';

export function PublicLayout({ children }) {
  return (
    <div className="public-shell">
      <Nav />
      <div id="main-content" tabIndex={-1} style={{ flex: 1, display: 'flex', flexDirection: 'column', outline: 'none' }}>
        {children}
      </div>
      <footer className="public-footer no-print">
        <div className="footer-grid">
          <div>
            <div className="row" style={{ gap: '0.6rem', marginBottom: '0.65rem' }}>
              <span
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: 6,
                  background: '#1D5D91',
                  color: '#FFFFFF',
                  display: 'grid',
                  placeItems: 'center',
                  fontFamily: 'var(--font-serif)',
                  fontWeight: 700,
                }}
              >
                BO
              </span>
              <strong style={{ color: '#FFFFFF', fontSize: '1rem', fontFamily: 'var(--font-serif)' }}>
                Bharat Orders
              </strong>
            </div>
            <p style={{ margin: '0 0 0.65rem', lineHeight: 1.55, color: '#CBD5E1' }}>
              Multilingual digital portal for publishing, reviewing, and browsing public circulars, notifications,
              and state orders across 13 Indian languages.
            </p>
            <p style={{ margin: 0, fontSize: '0.76rem', color: '#94A3B8' }}>
              Configurable portal instance. Department details and official notices reflect verified database records
              published through authorized review workflows.
            </p>
          </div>

          <div>
            <div className="footer-heading">Document Directory</div>
            <div className="footer-links">
              <Link href="/orders">All Government Orders</Link>
              <Link href="/states">State &amp; UT Portals</Link>
              <Link href="/departments">Departments Directory</Link>
              <Link href="/categories">Document Categories</Link>
              <Link href="/notifications">Latest Notifications</Link>
              <Link href="/search">Advanced Search</Link>
            </div>
          </div>

          <div>
            <div className="footer-heading">Citizen &amp; Support</div>
            <div className="footer-links">
              <Link href="/login?portal=user">Citizen Sign In</Link>
              <Link href="/login?portal=admin">Department Staff Sign In</Link>
              <Link href="/about">About Bharat Orders</Link>
              <Link href="/help">Help Centre &amp; FAQs</Link>
              <Link href="/accessibility">Accessibility &amp; Contrast</Link>
              <Link href="/contact">Contact &amp; Enquiry Tracker</Link>
            </div>
          </div>

          <div>
            <div className="footer-heading">Policies &amp; Portal Map</div>
            <div className="footer-links">
              <Link href="/privacy-policy">Privacy Policy</Link>
              <Link href="/terms">Terms &amp; Conditions</Link>
              <Link href="/copyright">Copyright Policy</Link>
              <Link href="/disclaimer">Portal Disclaimer</Link>
              <Link href="/sitemap">Complete Sitemap</Link>
            </div>
          </div>
        </div>

        <div className="footer-bottom">
          <span>
            &copy; {new Date().getFullYear()} Bharat Orders Digital Portal · Open Public Information Initiative
          </span>
          <span>Supports 13 Unicode Languages · Light &amp; Dark Accessible Interface</span>
        </div>
      </footer>
    </div>
  );
}
