import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useLanguage } from '../context/LanguageContext';

function StatusPanel() {
  const { t } = useLanguage();
  const [health, setHealth] = useState({ state: 'loading' });

  useEffect(() => {
    fetch('/api/health')
      .then((r) => r.json())
      .then((data) => setHealth({ state: 'ok', data }))
      .catch(() => setHealth({ state: 'down' }));
  }, []);

  const apiOk = health.state === 'ok';
  const dbOk = apiOk && health.data.database === 'connected';

  return (
    <aside className="status glass" aria-live="polite">
      <h2 className="status-title">{t('status.title')}</h2>
      <p>
        <span className={`dot ${apiOk ? 'dot-on' : 'dot-off'}`} />
        {t('status.api')}: {health.state === 'loading' ? t('common.loading') : apiOk ? t('status.ok') : t('status.down')}
      </p>
      <p>
        <span className={`dot ${dbOk ? 'dot-on' : 'dot-off'}`} />
        {t('status.db')}: {health.state === 'loading' ? t('common.loading') : dbOk ? t('status.ok') : t('status.dbDown')}
      </p>
    </aside>
  );
}

export default function Home() {
  const { t } = useLanguage();
  const features = ['f1', 'f2', 'f3', 'f4'];

  return (
    <>
      <section className="hero">
        <div className="hero-copy">
          <p className="kicker">{t('home.kicker')}</p>
          <h1 className="hero-title">{t('home.title')}</h1>
          <p className="lead">{t('home.lead')}</p>
          <div className="hero-actions">
            <Link to="/register?role=farmer" className="btn btn-accent btn-lg">{t('home.ctaFarmer')}</Link>
            <Link to="/register?role=vendor" className="btn btn-ghost btn-lg">{t('home.ctaVendor')}</Link>
          </div>
        </div>
        <div className="price-gap glass" aria-label={t('home.storyTitle')}>
          <h2 className="price-gap-title">{t('home.storyTitle')}</h2>
          <p className="muted">{t('home.storyBody')}</p>
          <div className="price-gap-row">
            <div>
              <span className="price-label">{t('home.farmGate')}</span>
              <span className="price-num">NPR 20</span>
            </div>
            <span className="price-arrow" aria-hidden="true">→</span>
            <div>
              <span className="price-label">{t('home.kathmandu')}</span>
              <span className="price-num price-num-high">NPR 80</span>
            </div>
          </div>
          <p className="muted small">{t('home.perKg')}. {t('home.farmerSees')}</p><p className="market-stamp">📍 Biratnagar, Morang · Koshi Province</p>
        </div>
      </section>

      <section className="features">
        {features.map((f) => (
          <article key={f} className="feature glass">
            <h3>{t(`home.${f}Title`)}</h3>
            <p className="muted">{t(`home.${f}Body`)}</p>
          </article>
        ))}
      </section>

      <StatusPanel />
    </>
  );
}
