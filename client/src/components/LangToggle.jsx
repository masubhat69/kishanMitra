import { useLanguage } from '../context/LanguageContext';

export default function LangToggle() {
  const { toggleLang, t, lang } = useLanguage();
  return (
    <button
      type="button"
      className="lang-toggle"
      onClick={toggleLang}
      aria-label={lang === 'en' ? 'Switch to Nepali' : 'Switch to English'}
    >
      {t('lang.toggle')}
    </button>
  );
}
