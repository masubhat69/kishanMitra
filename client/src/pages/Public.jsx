import { useEffect, useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { api } from '../lib/api';
import { useLanguage } from '../context/LanguageContext';

export function Impact() {
  const [d, setData] = useState(null);
  useEffect(() => {
    api('/impact').then(setData).catch(() => {});
  }, []);
  const { t } = useLanguage();

  const stats = [
    [t('impact.listings'), d?.listings ?? '—'],
    [t('impact.orders'), d?.orders ?? '—'],
    [t('impact.kgTraded'), d?.kgTraded ?? '—'],
    [t('impact.extraIncome'), d ? `${t('common.npr')} ${d.estimatedExtraNpr}` : '—'],
  ];

  return (
    <section className="page public-section-animate">
      <div className="public-hero-band glass">
        <div className="public-botanical-accent" aria-hidden="true">🌾</div>
        <p className="kicker">{t('appName')} · {t('impact.kicker')}</p>
        <h1>{t('impact.title')}</h1>
      </div>
      <div className="cards impact-cards-grid">
        {stats.map(([label, val]) => (
          <div className="glass panel impact-stat-card" key={label}>
            <p className="muted">{label}</p>
            <h2 className="impact-stat-value">{val}</h2>
          </div>
        ))}
      </div>
      <p className="muted">{d ? t('impact.note') : t('impact.loadingNote')}</p>
    </section>
  );
}

export function About() {
  const { t } = useLanguage();
  return (
    <section className="page glass public-rich-card public-section-animate">
      <div className="public-botanical-accent" aria-hidden="true">🌱</div>
      <p className="kicker">{t('about.kicker')}</p>
      <h1>{t('about.title')}</h1>
      <p className="lead">{t('about.lead')}</p>
      <p>{t('about.body')}</p>
      <div className="about-quote-box">
        <p>“{t('footer.slogan')}”</p>
        <p className="muted">{t('footer.love')}</p>
      </div>
    </section>
  );
}

export function Contact() {
  const { t, lang } = useLanguage();
  const ne = lang === 'ne';

  return (
    <section className="page glass public-rich-card public-section-animate">
      <div className="public-botanical-accent" aria-hidden="true">🌿</div>
      <p className="kicker">{t('contact.kicker')}</p>
      <h1>{t('contact.title')}</h1>
      <p className="lead">{t('contact.body')}</p>
      <p className="muted">
        {ne
          ? 'कृषि बजार, किसान सूचीकरण वा व्यापारी साझेदारी सम्बन्धी कुनै पनि प्रश्नको लागि हामीलाई सिधै सम्पर्क गर्नुहोस्।'
          : 'Reach out directly for questions about farm listings, vendor onboarding, or local agricultural partnerships.'}
      </p>

      <div className="contact-info-grid">
        <article className="contact-info-card">
          <div className="contact-icon-badge" aria-hidden="true">📞</div>
          <div>
            <small className="kicker">{ne ? 'फोन (अस्थायी)' : 'Phone (Placeholder)'}</small>
            <strong>+977-98XXXXXXXX</strong>
            <p className="muted small">
              {ne ? 'आइतबार – शुक्रबार, बिहान ९:०० – साँझ ५:००' : 'Sun – Fri, 9:00 AM – 5:00 PM NST'}
            </p>
          </div>
        </article>

        <article className="contact-info-card">
          <div className="contact-icon-badge terracotta" aria-hidden="true">✉️</div>
          <div>
            <small className="kicker">{ne ? 'इमेल (अस्थायी)' : 'Email (Placeholder)'}</small>
            <strong>
              <a href="mailto:hello@kishanmitra.example">hello@kishanmitra.example</a>
            </strong>
            <p className="muted small">
              {ne ? 'छिटो सहयोग र सुझावको लागि इमेल गर्नुहोस्' : 'Write to us for support and feedback'}
            </p>
          </div>
        </article>
      </div>

      <div className="contact-card">
        <strong>{t('contact.focusTitle')}</strong>
        <p>{t('contact.focusBody')}</p>
        <small className="muted">
          {t('contact.note')}{' '}
          {ne
            ? '· माथिका फोन र इमेल विवरणहरू अस्थायी (editable placeholder) हुन्।'
            : '· Phone and email above are temporary editable placeholders.'}
        </small>
      </div>
    </section>
  );
}

export function Payment({ success }) {
  const [params] = useSearchParams();
  const { t } = useLanguage();
  const id = params.get('order');

  return (
    <section className="page glass payment-page public-section-animate">
      <div className="payment-mark">{success ? '✓' : '!'}</div>
      <p className="kicker">{t('appName')} · {t('pay.kicker')}</p>
      <h1>{success ? t('pay.successTitle') : t('pay.failTitle')}</h1>
      <p>{success ? t('pay.successBody') : t('pay.failBody')}</p>
      {id && (
        <p className="muted">
          {t('pay.orderRef')}: {id}
        </p>
      )}
      <div className="demo-receipt">
        <strong>{t('pay.receiptTitle')}</strong>
        <p>{t('pay.receiptBody')}</p>
      </div>
      <Link to="/marketplace" className="btn btn-confirm">
        {t('pay.return')}
      </Link>
    </section>
  );
}
