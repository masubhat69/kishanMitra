import { Link, Navigate } from 'react-router-dom';
import { useLanguage } from '../context/LanguageContext';
import { useAuth } from '../context/AuthContext';
import LangToggle from '../components/LangToggle';
import { WheatStalkMotif } from '../components/AgroArt';

export default function Home() {
  const { t, lang } = useLanguage();
  const ne = lang === 'ne';
  const { isAuthed, user } = useAuth();

  if (isAuthed) {
    return <Navigate to={user?.role === 'vendor' ? '/vendor' : '/farmer'} replace />;
  }

  return (
    <div className="landing-fullscreen">
      <div className="landing-overlay" aria-hidden="true" />
      <div className="landing-ambient-glow" aria-hidden="true" />

      {/* Top bar: KishanMitra branding top-left, language toggle & login top-right */}
      <header className="landing-topbar">
        <Link to="/" className="landing-brand" aria-label={t('appName')}>
          <span className="landing-brand-mark" aria-hidden="true">{t('brandShort')}</span>
          <span>{t('appName')}</span>
        </Link>

        <div className="landing-top-actions">
          <LangToggle />
          <Link to="/login" className="landing-login-btn">
            {t('nav.login')}
          </Link>
        </div>
      </header>

      {/* Main hero content on the left */}
      <main className="landing-hero-content">
        <span className="landing-kicker-pill">
          <WheatStalkMotif className="landing-kicker-wheat" />
          {ne ? 'कोशी प्रदेश · प्रत्यक्ष कृषि बजार' : 'Koshi Province · Direct Farm Marketplace'}
        </span>

        <h1 className="landing-headline">
          {ne ? (
            <>
              किसानले मूल्य तोक्छ ।
              <br />
              <span className="landing-headline-accent">व्यापारीले सिधै किन्छ ।</span>
            </>
          ) : (
            <>
              Farmers set the price.
              <br />
              <span className="landing-headline-accent">Vendors buy directly.</span>
            </>
          )}
        </h1>

        <Link to="/register" className="landing-cta-btn">
          <span>{ne ? 'सुरु गर्नुहोस्' : 'Get Started'}</span>
          <span className="landing-cta-arrow" aria-hidden="true">→</span>
        </Link>
      </main>

      {/* Bottom floating navigation (Home, Impact, About, Contact) */}
      <nav className="landing-bottom-nav" aria-label={t('nav.mainAria')}>
        <Link to="/" className="landing-bottom-link active">{t('nav.home')}</Link>
        <Link to="/impact" className="landing-bottom-link">{t('nav.impact')}</Link>
        <Link to="/about" className="landing-bottom-link">{t('nav.about')}</Link>
        <Link to="/contact" className="landing-bottom-link">{t('nav.contact')}</Link>
      </nav>
    </div>
  );
}
