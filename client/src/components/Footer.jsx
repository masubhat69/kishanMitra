import { useLanguage } from '../context/LanguageContext';

export default function Footer() {
  const { t } = useLanguage();
  return (
    <footer className="footer">
      <p className="footer-slogan">{t('footer.slogan')}</p>
      <p className="footer-love">{t('footer.love')}</p>
    </footer>
  );
}
