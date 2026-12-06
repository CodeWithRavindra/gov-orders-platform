'use client';
import { useEffect, useState } from 'react';
import { PublicLayout } from '@/components/portal/PublicLayout';
import { Breadcrumbs } from '@/components/portal/Breadcrumbs';
import { LanguageSwitcher, ThemeSwitcher } from '@/components/ui/PortalControls';

export default function AccessibilityPage() {
  const [fontScale, setFontScale] = useState(100);

  useEffect(() => {
    try {
      const saved = Number(localStorage.getItem('bo_root_font_pct'));
      if (saved === 90 || saved === 100 || saved === 112) {
        setFontScale(saved);
        document.documentElement.style.fontSize = `${saved}%`;
      }
    } catch {}
  }, []);

  const changeFontSize = (pct) => {
    setFontScale(pct);
    document.documentElement.style.fontSize = `${pct}%`;
    try {
      localStorage.setItem('bo_root_font_pct', String(pct));
    } catch {}
  };

  return (
    <PublicLayout>
      <section className="public-hero" style={{ padding: '1.85rem 1.25rem' }}>
        <div className="public-hero-inner">
          <Breadcrumbs items={[{ label: 'Accessibility' }]} />
          <h1 style={{ margin: 0 }}>Accessibility Statement &amp; Display Controls</h1>
          <p className="mut" style={{ maxWidth: 680, margin: '0.45rem 0 0', fontSize: '0.95rem' }}>
            Adjust visual theme, reading text size, and language settings, and review keyboard navigation and screen
            reader support.
          </p>
        </div>
      </section>

      <main className="public-container" style={{ maxWidth: 960 }}>
        <div className="split" style={{ marginBottom: '1.25rem' }}>
          <div className="card">
            <h2 style={{ fontSize: '1.08rem', color: 'var(--navy)' }}>1. Color Theme &amp; Contrast</h2>
            <p className="mut" style={{ marginTop: 0 }}>
              Switch between Light, Dark, and System preference modes with preserved text contrast across all pages.
            </p>
            <ThemeSwitcher />
          </div>

          <div className="card">
            <h2 style={{ fontSize: '1.08rem', color: 'var(--navy)' }}>2. Global Reading Text Size</h2>
            <p className="mut" style={{ marginTop: 0 }}>
              Adjust base portal text scaling for comfortable reading.
            </p>
            <div className="chips">
              <button type="button" className={`btn sm ${fontScale === 90 ? 'pri' : ''}`} onClick={() => changeFontSize(90)}>
                A- Smaller (90%)
              </button>
              <button type="button" className={`btn sm ${fontScale === 100 ? 'pri' : ''}`} onClick={() => changeFontSize(100)}>
                A Default (100%)
              </button>
              <button type="button" className={`btn sm ${fontScale === 112 ? 'pri' : ''}`} onClick={() => changeFontSize(112)}>
                A+ Larger (112%)
              </button>
            </div>
          </div>
        </div>

        <div className="card" style={{ marginBottom: '1.25rem' }}>
          <h2 style={{ fontSize: '1.08rem', color: 'var(--navy)' }}>3. Preferred Language &amp; RTL Support</h2>
          <p className="mut" style={{ marginTop: 0 }}>
            Supports 13 Indian languages with Unicode rendering and automatic right-to-left (`dir="rtl"`) layout for Urdu.
          </p>
          <LanguageSwitcher id="acc-lang-select" />
        </div>

        <div className="card">
          <h2 style={{ fontSize: '1.08rem', color: 'var(--navy)' }}>4. Keyboard Navigation &amp; Screen Readers</h2>
          <ul style={{ margin: '0.5rem 0 0', paddingLeft: '1.25rem', color: 'var(--ink-secondary)', lineHeight: 1.75 }}>
            <li><strong>Skip to Content:</strong> Press <code>Tab</code> at page load to reveal the “Skip to main content” link.</li>
            <li><strong>Focus Indicators:</strong> High-visibility focus outlines are enabled across buttons, inputs, tabs, and links.</li>
            <li><strong>Screen-Reader Landmarks:</strong> Semantic headers, navigation landmarks, ARIA live regions for notifications, and labeled form controls are used throughout.</li>
            <li><strong>Read Aloud:</strong> Published circular pages and the Citizen Dashboard include built-in speech synthesis playback in regional locales.</li>
          </ul>
        </div>
      </main>
    </PublicLayout>
  );
}
