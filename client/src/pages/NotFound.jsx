import { Link } from 'react-router-dom';
import { useLanguage } from '../context/LanguageContext';

export default function NotFound() {
  const { t } = useLanguage();
  return (
    <section className="page glass">
      <h1 className="page-title">{t('page.notFound')}</h1>
      <Link to="/" className="btn btn-accent">{t('page.goHome')}</Link>
    </section>
  );
}
