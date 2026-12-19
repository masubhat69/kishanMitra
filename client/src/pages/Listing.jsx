import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { api } from '../lib/api';
import { useLanguage } from '../context/LanguageContext';
import { cropLabel, districtLabel, riskLabel, localizedError } from '../lib/i18n';

export default function Listing() {
  const { id } = useParams();
  const { lang, t } = useLanguage();
  const ne = lang === 'ne';

  const [x, setItem] = useState(null);
  const [risk, setRisk] = useState(null);
  const [km, setKm] = useState(30);
  const [err, setErr] = useState('');

  useEffect(() => {
    api('/listings/' + id)
      .then((data) => {
        setItem(data);
        setKm(data.roadDistanceKm || 30);
      })
      .catch((e) => setErr(localizedError(e.message, ne)));
  }, [id, ne]);

  async function check() {
    setErr('');
    try {
      setRisk(
        await api('/market/spoilage', {
          method: 'POST',
          body: JSON.stringify({ crop: x.crop, harvestDate: x.harvestDate, distanceKm: Number(km) }),
        })
      );
    } catch (e) {
      setErr(localizedError(e.message, ne));
    }
  }

  if (!x) {
    return (
      <section className="page glass">
        <h1>{err || t('listing.loading')}</h1>
      </section>
    );
  }

  return (
    <section className="page glass detail-page">
      <p className="kicker">
        {districtLabel(x.district, ne)}
        {x.municipality ? ` · ${districtLabel(x.municipality, ne)}` : ''}
      </p>
      <h1>{cropLabel(x.crop, ne)}</h1>
      {(x.source === 'web_voice' || x.source === 'voice_call') && (
        <p className="voice-source-tag">🎙️ {t('listing.addedViaVoice')}</p>
      )}
      {x.image ? (
        <img className="detail-image" src={x.image} alt={cropLabel(x.crop, ne)} />
      ) : (
        <div className="detail-placeholder">
          🥬<span>{t('listing.noPhoto')}</span>
        </div>
      )}
      <h2>
        {t('common.npr')} {x.pricePerKg}
        {t('common.perKg')}
      </h2>
      <p>
        {x.availableKg} {t('common.kg')} {t('common.available')} · {t('listing.harvested')}{' '}
        {new Date(x.harvestDate).toLocaleDateString()}
      </p>
      <p>
        {t('market.farmerLabel')}: {x.farmer?.name} ·{' '}
        {districtLabel(x.farmer?.municipality, ne)}
        {x.farmer?.municipality ? ', ' : ''}
        {districtLabel(x.farmer?.district, ne)}
      </p>
      {x.description && <p>{x.description}</p>}
      {Number.isFinite(Number(x.latitude)) &&
        Number.isFinite(Number(x.longitude)) &&
        x.latitude !== null &&
        x.longitude !== null && (
          <p>
            <a
              className="btn btn-ghost"
              href={`https://www.google.com/maps?q=${x.latitude},${x.longitude}`}
              target="_blank"
              rel="noreferrer"
            >
              📍 {t('listing.viewMap')}
            </a>
          </p>
        )}
      <p className="muted">
        {t('listing.roadDistNote')} {x.roadDistanceKm || '—'} {t('common.km')}
      </p>
      {x.suggestedPrice && (
        <div className="price-hint">
          {t('listing.refBand')}: {t('common.npr')} {x.suggestedPrice.min}–{x.suggestedPrice.max}
          {t('common.perKg')} · {t('listing.typical')} {t('common.npr')} {x.suggestedPrice.typical}
          <small>{t('listing.demoPricesNote')}</small>
        </div>
      )}
      <div className="panel">
        <h2>{t('listing.freshnessTitle')}</h2>
        <p>{t('listing.freshnessDesc')}</p>
        <label>
          {t('listing.distanceLabel')}
          <input type="number" min="0" value={km} onChange={(e) => setKm(e.target.value)} />
        </label>
        <button type="button" className="btn btn-accent" onClick={check}>
          {t('listing.checkRisk')}
        </button>
        {err && <p className="error">{err}</p>}
        {risk && (
          <div className={`risk risk-${risk.risk.toLowerCase()}`}>
            <strong>
              {riskLabel(risk.risk, ne)} {t('listing.riskLabel')}
            </strong>
            <p>{ne ? risk.reasonNe : risk.reason}</p>
            <small>
              {risk.remainingDays} {t('listing.daysRemaining')} · {risk.estimatedTravelHours}{' '}
              {t('listing.travelHours')}
            </small>
            {risk.risk !== 'Low' && (
              <p>
                <strong>{t('listing.riskWarning')}</strong>
              </p>
            )}
          </div>
        )}
      </div>
      <Link className="btn btn-ghost" to="/marketplace">
        ← {t('listing.backToMarket')}
      </Link>
    </section>
  );
}
