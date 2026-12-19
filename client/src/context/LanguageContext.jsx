import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import translations from './translations';

const LanguageContext = createContext(null);

export function LanguageProvider({ children }) {
  const [lang, setLang] = useState(() => localStorage.getItem('KishanMitra_lang') || 'ne');

  useEffect(() => {
    localStorage.setItem('KishanMitra_lang', lang);
    document.documentElement.lang = lang === 'ne' ? 'ne' : 'en';
    document.title = lang === 'ne' ? 'किसान मित्र · कृषि बजार र एआई सहायक' : 'Kishan Mitra · Direct Farm Marketplace & AI Assistant';
  }, [lang]);

  const value = useMemo(() => {
    // t(key) falls back to English, then to the key itself, so a missing string is visible but never crashes.
    const t = (key) => translations[lang][key] ?? translations.en[key] ?? key;
    const toggleLang = () => setLang((l) => (l === 'en' ? 'ne' : 'en'));
    return { lang, setLang, toggleLang, t };
  }, [lang]);

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error('useLanguage must be used inside LanguageProvider');
  return ctx;
}
