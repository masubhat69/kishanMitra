import { Link } from 'react-router-dom';
import { useLanguage } from '../context/LanguageContext';

export default function Footer() {
  const { t } = useLanguage();
  return (
    <footer className="footer">
      <div className="footer-inner">
        <span>{t('footer.slogan')}</span>
        <nav className="footer-links" aria-label="Footer">
          <Link to="/marketplace">{t('nav.marketplace')}</Link>
          <Link to="/impact">{t('nav.impact')}</Link>
          <Link to="/about">{t('nav.about')}</Link>
          <Link to="/contact">{t('nav.contact')}</Link>
        </nav>
      </div>
    </footer>
  );
}
