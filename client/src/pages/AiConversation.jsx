import { Link, useSearchParams } from 'react-router-dom';
import { useLanguage } from '../context/LanguageContext';
import { useAuth } from '../context/AuthContext';
import VoiceAssistant from '../components/VoiceAssistant';

export default function AiConversation() {
  const { t, lang, setLang } = useLanguage();
  const { user, isAuthed } = useAuth();
  const [params] = useSearchParams();
  const canUseAssistant = isAuthed && Boolean(user);
  const mode = params.get('mode') === 'text' ? 'text' : 'voice';
  const promptKey = params.get('prompt') || '';

  return (
    <section className="page ai-conv-page">
      <div className="ai-conv-topbar">
        <div className="ai-conv-nav">
          <Link to="/ai" className="btn btn-ghost">
            ← {t('ai.backToEntry')}
          </Link>
          <Link to="/marketplace" className="btn btn-ghost">
            {t('nav.marketplace')}
          </Link>
        </div>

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

      {!canUseAssistant ? (
        <div className="glass panel ai-auth-gate">
          <p className="kicker">✦ {t('ai.convKicker')}</p>
          <h1>{t('ai.entryTitle')}</h1>
          <p className="lead">{t('ai.loginNotice')}</p>
          <div className="ai-entry-actions">
            <Link to="/login" className="btn btn-confirm btn-lg">
              {t('ai.loginCta')}
            </Link>
            <Link to="/register?role=farmer" className="btn btn-accent btn-lg">
              {t('auth.createAccount')}
            </Link>
          </div>
        </div>
      ) : (
        <VoiceAssistant
          ne={lang === 'ne'}
          initialMode={mode}
          initialPromptKey={promptKey}
          standalone
        />
      )}
    </section>
  );
}
