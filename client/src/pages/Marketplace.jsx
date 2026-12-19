import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { useLanguage } from '../context/LanguageContext';
import { useAuth } from '../context/AuthContext';
import { cropLabel, districtLabel, localizedError } from '../lib/i18n';

const districts = [
  'Bhojpur', 'Dhankuta', 'Ilam', 'Jhapa', 'Khotang', 'Morang', 'Okhaldhunga',
  'Panchthar', 'Sankhuwasabha', 'Solukhumbu', 'Sunsari', 'Taplejung', 'Terhathum', 'Udayapur',
];

const cropPhotos = {
  tomato: 'https://images.unsplash.com/photo-1546094096-0df4bcaaa337?w=900&auto=format&fit=crop',
  potato: 'https://images.unsplash.com/photo-1518977676601-b53f82aba655?w=900&auto=format&fit=crop',
  cauliflower: 'https://images.unsplash.com/photo-1568584711075-3d021a7c3ca3?w=900&auto=format&fit=crop',
  cabbage: 'https://images.unsplash.com/photo-1594282486552-05b4d80fbb9f?w=900&auto=format&fit=crop',
  onion: 'https://images.unsplash.com/photo-1508747703725-719777637510?w=900&auto=format&fit=crop',
  carrot: 'https://images.unsplash.com/photo-1445282768818-728615cc910a?w=900&auto=format&fit=crop',
  cucumber: 'https://images.unsplash.com/photo-1604977042946-1eecc30f269e?w=900&auto=format&fit=crop',
  'leafy greens': 'https://images.unsplash.com/photo-1540420773420-3366772f4999?w=900&auto=format&fit=crop',
};

function cropPhoto(crop) {
  return cropPhotos[String(crop || '').toLowerCase()] || cropPhotos.tomato;
}

export default function Marketplace() {
  const { t, lang } = useLanguage();
  const { user, isAuthed } = useAuth();
  const ne = lang === 'ne';
  const nav = useNavigate();

  const [items, setItems] = useState([]);
  const [crop, setCrop] = useState('');
  const [district, setDistrict] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [maxDistance, setMaxDistance] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams();
    if (crop) params.set('crop', crop);
    if (district) params.set('district', district);
    if (maxPrice) params.set('maxPrice', maxPrice);
    if (maxDistance) params.set('maxDistanceKm', maxDistance);

    api('/listings?' + params.toString())
      .then((rows) => {
        if (active) {
          setItems(rows);
          setMessage('');
        }
      })
      .catch((e) => {
        if (active) setMessage(localizedError(e.message, ne));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [crop, district, maxPrice, maxDistance, ne]);

  async function book(x) {
    const q = prompt(`${t('common.available')}: ${x.availableKg} ${t('common.kg')}. ${t('dash.quantity')}?`);
    if (!q) return;
    const km = prompt(t('listing.distanceLabel'), String(x.roadDistanceKm || 30));
    if (km === null) return;
    try {
      setBusy(x._id);
      const r = await api('/orders', {
        method: 'POST',
        body: JSON.stringify({ listingId: x._id, quantityKg: Number(q), distanceKm: Number(km) }),
      });
      setMessage(t('dash.orderCreated'));
      nav('/checkout/' + r.order._id);
    } catch (e) {
      setMessage(localizedError(e.message, ne));
    } finally {
      setBusy('');
    }
  }

  return (
    <section className="page">
      <div className="market-header">
        <div>
          <p className="kicker">{t('appName')} · {t('market.kicker')}</p>
          <h1>{t('market.title')}</h1>
          <p className="lead">{t('market.lead')}</p>
        </div>
        <span className="orders-count">{items.length} {t('market.openListings')}</span>
      </div>

      <div className="filter-row">
        <input
          placeholder={t('market.searchCrop')}
          value={crop}
          onChange={(e) => setCrop(e.target.value)}
        />
        <select value={district} onChange={(e) => setDistrict(e.target.value)}>
          <option value="">{t('market.allDistricts')}</option>
          {districts.map((d) => (
            <option key={d} value={d}>{districtLabel(d, ne)}</option>
          ))}
        </select>
        <input
          type="number"
          min="1"
          placeholder={t('market.maxPrice')}
          value={maxPrice}
          onChange={(e) => setMaxPrice(e.target.value)}
        />
        <input
          type="number"
          min="1"
          placeholder={t('market.maxDistance')}
          value={maxDistance}
          onChange={(e) => setMaxDistance(e.target.value)}
        />
      </div>

      <p className="muted small">{t('market.priceRefNote')}</p>
      {message && <p className="notice">{message}</p>}

      {loading ? (
        <p className="empty-state">{t('common.loading')}</p>
      ) : (
        <div className="cards">
          {items.map((x) => (
            <article className="glass panel product-card" key={x._id}>
              <img
                className="crop-image"
                src={x.image && !String(x.image).endsWith('.svg') ? x.image : cropPhoto(x.crop)}
                alt={cropLabel(x.crop, ne)}
                loading="lazy"
              />
              <p className="kicker">
                {districtLabel(x.district, ne)}
                {x.municipality ? ` · ${districtLabel(x.municipality, ne)}` : ''}
              </p>
              <h2>{cropLabel(x.crop, ne)}</h2>
              <p>
                {x.availableKg} {t('common.kg')} {t('common.available')}
              </p>
              <h3>
                {t('common.npr')} {x.pricePerKg}
                {t('common.perKg')}
              </h3>
              <p className="muted">
                {t('market.farmerLabel')}: {x.farmer?.name || '—'}
              </p>
              {(x.source === 'web_voice' || x.source === 'voice_call') && (
                <p className="voice-source-tag">🎙️ {t('listing.addedViaVoice')}</p>
              )}
              <div className="product-actions">
                <Link className="btn btn-ghost" to={'/listing/' + x._id}>
                  {t('common.details')}
                </Link>
                {isAuthed && user?.role === 'vendor' ? (
                  <button
                    className="btn btn-confirm"
                    disabled={busy === x._id}
                    onClick={() => book(x)}
                  >
                    {busy === x._id ? '…' : t('market.bookPay')}
                  </button>
                ) : (
                  <Link className="btn btn-accent" to="/login">
                    {t('market.orderNow')}
                  </Link>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      {!loading && !items.length && <p className="empty-state">{t('market.noProduce')}</p>}
    </section>
  );
}
