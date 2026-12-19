import { useLanguage } from '../context/LanguageContext';

// Temporary page body. Each later build step replaces one of these.
export default function Placeholder({ titleKey }) {
  const { t } = useLanguage();
  return (
    <section className="page glass">
      <h1 className="page-title">{t(titleKey)}</h1>
      <p className="muted">{t('page.comingSoon')}</p>
    </section>
  );
}
