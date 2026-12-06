'use client';
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { LANGS, RTL } from '@/lib/constants';

const STORAGE_KEY = 'bo_lang';
const LanguageContext = createContext({
  lang: 'en',
  isRtl: false,
  setLang: () => {},
});

export function LanguageProvider({ children }) {
  const [lang, setLangState] = useState('en');

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw && LANGS[raw]) {
        setLangState(raw);
        document.documentElement.lang = raw;
      }
    } catch {}
  }, []);

  const setLang = useCallback((next) => {
    if (!next || !LANGS[next]) return;
    setLangState(next);
    if (typeof document !== 'undefined') {
      document.documentElement.lang = next;
    }
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {}
  }, []);

  return (
    <LanguageContext.Provider value={{ lang, isRtl: RTL.includes(lang), setLang }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  return useContext(LanguageContext);
}
