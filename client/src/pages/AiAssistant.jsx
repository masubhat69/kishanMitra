import { Link } from 'react-router-dom';
import { useLanguage } from '../context/LanguageContext';
import { useAuth } from '../context/AuthContext';

export default function AiAssistant() {
  const { t, lang, setLang } = useLanguage();
  const { user, isAuthed } = useAuth();
  const isFarmer = isAuthed && user?.role === 'farmer';

  const capabilities = [
    { key: 'sell', icon: '🌾', title: t('ai.cap1Title'), desc: t('ai.cap1Desc') },
    { key: 'buyers', icon: '🤝', title: t('ai.cap2Title'), desc: t('ai.cap2Desc') },
    { key: 'prices', icon: '📊', title: t('ai.cap3Title'), desc: t('ai.cap3Desc') },
    { key: 'collective', icon: '🧺', title: t('ai.cap4Title'), desc: t('ai.cap4Desc') },
    { key: 'freshness', icon: '🥬', title: t('ai.cap5Title'), desc: t('ai.cap5Desc') },
  ];

  return (
    <section className="page ai-entry-page">
      <div className="ai-entry-hero glass">
        <div className="ai-entry-top">
          <p className="kicker">✦ {t('ai.entryKicker')}</p>
          <div className="ai-lang-switch" role="group" aria-label={t('lang.label')}>
            <button
              type="button"
              className={`ai-lang-pill ${lang === 'ne' ? 'active' : ''}`}
              onClick={() => setLang('ne')}
            >
              {t('lang.ne')}
            </button>
            <button
              type="button"
              className={`ai-lang-pill ${lang === 'en' ? 'active' : ''}`}
              onClick={() => setLang('en')}
            >
              {t('lang.en')}
            </button>
          </div>
        </div>

        <h1 className="ai-entry-title">{t('ai.entryTitle')}</h1>
        <p className="lead">{t('ai.entryLead')}</p>

        <div className="ai-entry-actions">
          <Link to="/ai/voice" className="btn btn-confirm btn-lg">
            🎙️ {t('ai.startVoice')}
          </Link>
          <Link to="/ai/voice?mode=text" className="btn btn-ghost btn-lg">
            ⌨️ {t('ai.useText')}
          </Link>
          <Link to="/marketplace" className="btn btn-ghost">
            ← {t('ai.backToMarket')}
          </Link>
        </div>

        {!isFarmer && (
          <div className="notice ai-login-banner">
            <p>{t('ai.loginNotice')}</p>
            <Link to="/login" className="btn btn-accent">
              {t('ai.loginCta')}
            </Link>
          </div>
        )}

        <div className="ai-how-strip">
          <span>{t('ai.howStep1')}</span>
          <b aria-hidden="true">→</b>
          <span>{t('ai.howStep2')}</span>
          <b aria-hidden="true">→</b>
          <span>{t('ai.howStep3')}</span>
        </div>
      </div>

      <div className="ai-cap-section">
        <p className="kicker">{t('ai.capKicker')}</p>
        <h2>{t('ai.capTitle')}</h2>
        <div className="ai-cap-grid">
          {capabilities.map((cap) => (
            <article key={cap.key} className="glass ai-cap-card">
              <div className="ai-cap-icon" aria-hidden="true">{cap.icon}</div>
              <h3>{cap.title}</h3>
              <p className="muted">{cap.desc}</p>
              <Link to={`/ai/voice?prompt=${cap.key}`} className="btn btn-ghost ai-cap-btn">
                {t('ai.tryIt')} →
              </Link>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
