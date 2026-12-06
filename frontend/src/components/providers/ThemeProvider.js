'use client';
import { createContext, useCallback, useContext, useEffect, useState } from 'react';

const STORAGE_KEY = 'bo_theme';
const ThemeContext = createContext({
  theme: 'system',
  resolvedTheme: 'light',
  setTheme: () => {},
});

function getSystemTheme() {
  if (typeof window === 'undefined' || !window.matchMedia) return 'light';
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function applyDomTheme(mode) {
  const resolved = mode === 'system' ? getSystemTheme() : mode === 'dark' ? 'dark' : 'light';
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.theme = resolved;
    document.documentElement.style.colorScheme = resolved;
  }
  return resolved;
}

export function ThemeProvider({ children }) {
  const [theme, setThemeState] = useState('system');
  const [resolvedTheme, setResolvedTheme] = useState('light');

  useEffect(() => {
    let saved = 'system';
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw === 'light' || raw === 'dark' || raw === 'system') saved = raw;
    } catch {}
    setThemeState(saved);
    setResolvedTheme(applyDomTheme(saved));

    if (!window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => {
      setThemeState((current) => {
        if (current === 'system') {
          setResolvedTheme(applyDomTheme('system'));
        }
        return current;
      });
    };
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  const setTheme = useCallback((nextMode) => {
    const valid = nextMode === 'light' || nextMode === 'dark' || nextMode === 'system' ? nextMode : 'system';
    setThemeState(valid);
    setResolvedTheme(applyDomTheme(valid));
    try {
      localStorage.setItem(STORAGE_KEY, valid);
    } catch {}
  }, []);

  return (
    <ThemeContext.Provider value={{ theme, resolvedTheme, setTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
