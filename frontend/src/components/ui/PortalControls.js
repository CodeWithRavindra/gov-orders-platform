'use client';
import { LANGS } from '@/lib/constants';
import { useTheme } from '@/components/providers/ThemeProvider';
import { useLanguage } from '@/components/providers/LanguageProvider';
import { GlobeIcon, MonitorIcon, MoonIcon, SunIcon } from '@/components/ui/Icons';

export function ThemeSwitcher({ compact = false }) {
  const { theme, setTheme } = useTheme();

  if (compact) {
    const cycle = theme === 'light' ? 'dark' : theme === 'dark' ? 'system' : 'light';
    const IconComp = theme === 'dark' ? MoonIcon : theme === 'light' ? SunIcon : MonitorIcon;
    const label = theme === 'dark' ? 'Dark' : theme === 'light' ? 'Light' : 'Auto';
    return (
      <button
        type="button"
        className="btn sm"
        onClick={() => setTheme(cycle)}
        aria-label={`Color theme: ${label}. Click to switch.`}
        title={`Theme: ${label} (click to cycle Light / Dark / System)`}
      >
        <IconComp size={14} />
        <span className="desktop-only">{label}</span>
      </button>
    );
  }

  return (
    <div className="role-tabs" role="group" aria-label="Color theme mode">
      <button
        type="button"
        className={`role-tab ${theme === 'light' ? 'active' : ''}`}
        onClick={() => setTheme('light')}
        title="Light Mode"
        aria-pressed={theme === 'light'}
      >
        <span className="row" style={{ gap: '0.25rem' }}>
          <SunIcon size={13} /> Light
        </span>
      </button>
      <button
        type="button"
        className={`role-tab ${theme === 'dark' ? 'active' : ''}`}
        onClick={() => setTheme('dark')}
        title="Dark Mode"
        aria-pressed={theme === 'dark'}
      >
        <span className="row" style={{ gap: '0.25rem' }}>
          <MoonIcon size={13} /> Dark
        </span>
      </button>
      <button
        type="button"
        className={`role-tab ${theme === 'system' ? 'active' : ''}`}
        onClick={() => setTheme('system')}
        title="Follow System Theme"
        aria-pressed={theme === 'system'}
      >
        <span className="row" style={{ gap: '0.25rem' }}>
          <MonitorIcon size={13} /> System
        </span>
      </button>
    </div>
  );
}

export function LanguageSwitcher({ compact = false, id = 'global-lang-select' }) {
  const { lang, setLang } = useLanguage();

  return (
    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
      {!compact && <GlobeIcon size={14} style={{ color: 'var(--mut)' }} />}
      <select
        id={id}
        aria-label="Preferred portal language"
        value={lang}
        onChange={(e) => setLang(e.target.value)}
        style={{
          width: 'auto',
          padding: compact ? '0.32rem 0.55rem' : '0.4rem 0.65rem',
          fontSize: '0.8rem',
          fontWeight: 600,
        }}
      >
        {Object.entries(LANGS).map(([code, label]) => (
          <option key={code} value={code}>
            {label}
          </option>
        ))}
      </select>
    </div>
  );
}
