import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { cropLabel, districtLabel, statusLabel, riskLabel, localizedError } from '../lib/i18n';
import VoiceCallModal from '../components/VoiceCallModal';
import { TerraceHillsBackdrop, WheatStalkMotif, CropSvg, AgroEmptyState } from '../components/AgroArt';

const crops = ['tomato', 'potato', 'cauliflower', 'cabbage', 'onion', 'leafy greens', 'cucumber', 'carrot'];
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

function DemandBoard({ mode, ne }) {
  const { t } = useLanguage();
  const [rows, setRows] = useState([]);
  const [mine, setMine] = useState([]);
  const [crop, setCrop] = useState('');
  const [qty, setQty] = useState('100');
  const [price, setPrice] = useState('');
  const [district, setDistrict] = useState('Morang');
  const [notes, setNotes] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  async function load() {
    try {
      const all = await api('/demands');
      setRows(all);
      if (mode === 'vendor') setMine(await api('/demands/mine'));
    } catch (e) {
      setMsg(localizedError(e.message, ne));
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  async function publish(e) {
    e.preventDefault();
    setBusy(true);
    setMsg('');
    try {
      await api('/demands', {
        method: 'POST',
        body: JSON.stringify({
          crop,
          quantityKg: Number(qty),
          targetPricePerKg: price === '' ? null : Number(price),
          district,
          notes,
        }),
      });
      setCrop('');
      setQty('100');
      setPrice('');
      setNotes('');
      setMsg(t('dash.requestPosted'));
      await load();
    } catch (e) {
      setMsg(localizedError(e.message, ne));
    } finally {
      setBusy(false);
    }
  }

  async function close(id) {
    try {
      await api('/demands/' + id, { method: 'PATCH', body: JSON.stringify({ status: 'fulfilled' }) });
      await load();
    } catch (e) {
      setMsg(localizedError(e.message, ne));
    }
  }

  async function remove(id) {
    try {
      await api('/demands/' + id, { method: 'DELETE' });
      await load();
    } catch (e) {
      setMsg(localizedError(e.message, ne));
    }
  }

  const list = mode === 'vendor' ? mine : rows;

  return (
    <section className="demand-board panel">
      <div className="demand-heading">
        <div>
          <span className="demand-leaf">✳</span>
          <p className="kicker">{t('dash.demandKicker')}</p>
          <h2>{mode === 'farmer' ? t('dash.farmerDemandTitle') : t('dash.vendorDemandTitle')}</h2>
          <p className="muted">{mode === 'farmer' ? t('dash.farmerDemandDesc') : t('dash.vendorDemandDesc')}</p>
        </div>
        <span className="demand-count">
          {rows.length} {t('dash.openRequests')}
        </span>
      </div>

      {mode === 'vendor' && (
        <form className="demand-form" onSubmit={publish}>
          <label>
            {t('dash.cropWanted')}
            <input required value={crop} onChange={(e) => setCrop(e.target.value)} placeholder={t('dash.cropPlaceholder')} />
          </label>
          <label>
            {t('dash.quantity')} ({t('common.kg')})
            <input required type="number" min="1" value={qty} onChange={(e) => setQty(e.target.value)} />
          </label>
          <label>
            {t('dash.targetPrice')}
            <input type="number" min="0" value={price} onChange={(e) => setPrice(e.target.value)} placeholder={t('common.npr')} />
          </label>
          <label>
            {t('auth.district')}
            <select value={district} onChange={(e) => setDistrict(e.target.value)}>
              {districts.map((d) => (
                <option key={d} value={d}>{districtLabel(d, ne)}</option>
              ))}
            </select>
          </label>
          <label className="demand-notes">
            {t('dash.notes')}
            <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={t('dash.notesPlaceholder')} />
          </label>
          <button className="btn btn-confirm" disabled={busy}>
            {busy ? '…' : t('dash.postRequest')}
          </button>
        </form>
      )}

      {msg && <p className="notice">{msg}</p>}

      <div className="demand-list">
        {list.map((r) => (
          <article className="demand-card" key={r._id}>
            <div className="demand-crop-icon">🌱</div>
            <div className="demand-info">
              <strong>{cropLabel(r.crop, ne)}</strong>
              <p>
                {r.quantityKg.toLocaleString()} {t('common.kg')} ·{' '}
                {r.targetPricePerKg != null
                  ? `${t('common.npr')} ${r.targetPricePerKg}${t('common.perKg')}`
                  : t('dash.priceNegotiable')}
              </p>
              <small>
                {mode === 'farmer' ? `${r.vendor?.businessName || r.vendor?.name || t('auth.vendor')} · ` : ''}
                {districtLabel(r.district, ne)}
                {r.notes ? ' · ' + r.notes : ''}
              </small>
            </div>
            <span className="demand-status">{statusLabel(r.status, ne)}</span>
            {mode === 'vendor' && r.status === 'open' && (
              <div className="demand-controls">
                <button className="btn btn-ghost" type="button" onClick={() => close(r._id)}>
                  {t('dash.markFulfilled')}
                </button>
                <button className="btn btn-cancel" type="button" onClick={() => remove(r._id)}>
                  {t('common.delete')}
                </button>
              </div>
            )}
          </article>
        ))}
        {!list.length && (
          <AgroEmptyState
            title={mode === 'farmer' ? t('dash.noDemandsFarmer') : t('dash.noDemandsVendor')}
          />
        )}
      </div>
    </section>
  );
}

function CollectiveSelling({ ne }) {
  const { t } = useLanguage();
  const [demands, setDemands] = useState([]);
  const [selected, setSelected] = useState('');
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  async function load() {
    try {
      const d = await api('/demands/mine');
      setDemands(d.filter((x) => x.status === 'open'));
    } catch (e) {
      setMsg(localizedError(e.message, ne));
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function match() {
    setBusy(true);
    setMsg('');
    setResult(null);
    try {
      const r = await api('/agent/collective-match', {
        method: 'POST',
        body: JSON.stringify({ demandId: selected }),
      });
      setResult(r);
      if (!r.ready) {
        setMsg(
          ne
            ? `अझै ${r.shortfallKg} केजी अपुग छ। थप मिल्ने उत्पादन सूची भएपछि प्रयास गर्नुहोस्।`
            : `Still ${r.shortfallKg} kg short. Add more compatible farmer listings.`
        );
      }
    } catch (e) {
      setMsg(localizedError(e.message, ne));
    } finally {
      setBusy(false);
    }
  }

  async function propose() {
    setBusy(true);
    try {
      await api('/agent/collective-proposals', {
        method: 'POST',
        body: JSON.stringify({ demandId: selected, participants: result.participants }),
      });
      setMsg(t('dash.collectiveSent'));
      setResult(null);
      await load();
    } catch (e) {
      setMsg(localizedError(e.message, ne));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="collective-panel panel">
      <div className="collective-head">
        <div>
          <p className="kicker">✦ {t('appName')} · {t('dash.collectiveKicker')}</p>
          <h2>{t('dash.collectiveTitle')}</h2>
          <p className="muted">{t('dash.collectiveDesc')}</p>
        </div>
        <span className="collective-mark">200 {t('common.kg')}</span>
      </div>
      <div className="collective-flow">
        <span>{t('dash.collectiveStep1')}</span>
        <b>→</b>
        <span>{t('dash.collectiveStep2')}</span>
        <b>→</b>
        <span>{t('dash.collectiveStep3')}</span>
      </div>
      <div className="collective-controls">
        <label>
          {t('dash.yourOpenDemand')}
          <select
            value={selected}
            onChange={(e) => {
              setSelected(e.target.value);
              setResult(null);
            }}
          >
            <option value="">{t('dash.selectDemand')}</option>
            {demands.map((d) => (
              <option value={d._id} key={d._id}>
                {cropLabel(d.crop, ne)} · {d.quantityKg} {t('common.kg')} · {districtLabel(d.district, ne)}
              </option>
            ))}
          </select>
        </label>
        <button className="btn btn-confirm" disabled={!selected || busy} onClick={match}>
          {busy ? t('dash.matching') : `✦ ${t('dash.findGroup')}`}
        </button>
      </div>
      {msg && <p className="notice">{msg}</p>}
      {result && (
        <div className="collective-result">
          <div className="collective-summary">
            <div>
              <small>{t('dash.collectiveSupply')}</small>
              <strong>
                {result.totalKg} / {result.demand.requestedKg} {t('common.kg')}
              </strong>
            </div>
            <div>
              <small>{t('dash.farmersMatched')}</small>
              <strong>{result.participants.length}</strong>
            </div>
            <div>
              <small>{t('dash.estimatedValue')}</small>
              <strong>
                {t('common.npr')} {Math.round(result.estimatedTotalNpr).toLocaleString()}
              </strong>
            </div>
          </div>
          {result.participants.map((p) => (
            <article className="collective-farmer" key={p.listingId}>
              <img src={cropPhoto(p.crop)} alt={cropLabel(p.crop, ne)} />
              <div>
                <strong>{p.farmer}</strong>
                <small>
                  {districtLabel(p.district, ne)} · {districtLabel(p.municipality || '', ne) || t('koshiProvince')}
                </small>
                <span>
                  {p.quantityKg} / {p.availableKg} {t('common.kg')} · {t('common.npr')} {p.pricePerKg}
                  {t('common.perKg')}
                </span>
              </div>
              <b>
                {t('common.npr')} {Math.round(p.lineTotal).toLocaleString()}
              </b>
            </article>
          ))}
          {result.ready ? (
            <button className="btn btn-confirm btn-lg" disabled={busy} onClick={propose}>
              {t('dash.sendForApproval')}
            </button>
          ) : (
            <p className="muted">{t('dash.collectiveNotReady')}</p>
          )}
          <p className="muted">{t('dash.collectiveNoReserve')}</p>
        </div>
      )}
    </section>
  );
}

function OrderCard({ o, ne, role }) {
  const { t } = useLanguage();
  return (
    <article className="order-card-organized">
      <div className="order-card-top">
        <div>
          <p className="kicker">
            {t('dash.orderLabel')} · {String(o._id).slice(-7).toUpperCase()}
          </p>
          <h3>
            {o.listing?.crop ? cropLabel(o.listing.crop, ne) : t('appName')}{' '}
            <span>
              · {o.quantityKg} {t('common.kg')}
            </span>
          </h3>
        </div>
        <span className={'order-status status-' + String(o.status || 'pending').replace(/_/g, '-')}>
          {statusLabel(o.status || 'pending', ne)}
        </span>
      </div>
      <div className="order-card-details">
        <div>
          <small>{role === 'farmer' ? t('dash.buyerLabel') : t('market.farmerLabel')}</small>
          <strong>
            {role === 'farmer'
              ? o.vendor?.businessName || o.vendor?.name || t('auth.vendor')
              : o.farmer?.name || t('auth.farmer')}
          </strong>
        </div>
        <div>
          <small>{t('dash.pricePerKg')}</small>
          <strong>
            {t('common.npr')} {o.pricePerKg || o.listing?.pricePerKg || '—'}
          </strong>
        </div>
        <div>
          <small>{t('dash.orderValue')}</small>
          <strong>
            {t('common.npr')} {Number(o.totalAmount || 0).toLocaleString()}
          </strong>
        </div>
        <div>
          <small>{t('dash.advanceAmount')}</small>
          <strong>
            {t('common.npr')} {Number(o.depositAmount || 0).toLocaleString()}
          </strong>
        </div>
      </div>
      <div className="order-card-foot">
        <span>
          {t('dash.paymentLabel')}: <b>{statusLabel(o.paymentStatus || 'pending', ne)}</b>
        </span>
        <span>{o.createdAt ? new Date(o.createdAt).toLocaleDateString() : ''}</span>
      </div>
    </article>
  );
}

function CollectiveInbox({ ne, role }) {
  const { t } = useLanguage();
  const [rows, setRows] = useState([]);
  const [msg, setMsg] = useState('');

  async function load() {
    try {
      setRows(await api('/agent/collective-proposals/mine'));
    } catch (e) {
      setMsg(localizedError(e.message, ne));
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function respond(id, approval) {
    try {
      await api('/agent/collective-proposals/' + id + '/approval', {
        method: 'PATCH',
        body: JSON.stringify({ approval }),
      });
      await load();
    } catch (e) {
      setMsg(localizedError(e.message, ne));
    }
  }

  async function confirm(id) {
    try {
      await api('/agent/collective-proposals/' + id + '/confirm', { method: 'PATCH' });
      await load();
    } catch (e) {
      setMsg(localizedError(e.message, ne));
    }
  }

  return (
    <section className="collective-inbox">
      <h2>{t('dash.collectiveApprovals')}</h2>
      {msg && <p className="notice">{msg}</p>}
      {rows.map((r) => (
        <article className="order-card-organized" key={r._id}>
          <div className="order-card-top">
            <div>
              <p className="kicker">{t('dash.collectiveOrder')}</p>
              <h3>
                {cropLabel(r.crop, ne)} · {r.totalKg} {t('common.kg')}
              </h3>
              <small>
                {t('auth.vendor')}: {r.vendor?.businessName || r.vendor?.name}
              </small>
            </div>
            <span className="order-status">{statusLabel(r.status, ne)}</span>
          </div>
          <div className="collective-approval-list">
            {r.participants.map((p, i) => (
              <div key={i}>
                <span>
                  {p.farmer?.name || t('auth.farmer')} · {p.quantityKg} {t('common.kg')}
                </span>
                <b>{statusLabel(p.approval, ne)}</b>
              </div>
            ))}
          </div>
          {role === 'vendor' && r.status === 'ready_for_vendor_confirmation' && (
            <button className="btn btn-confirm" onClick={() => confirm(r._id)}>
              {t('dash.confirmCollective')}
            </button>
          )}
          {role === 'farmer' &&
            r.status === 'awaiting_farmer_approval' &&
            r.participants.some((p) => p.approval === 'pending') && (
              <div className="product-actions">
                <button className="btn btn-confirm" onClick={() => respond(r._id, 'accepted')}>
                  {t('dash.acceptShare')}
                </button>
                <button className="btn btn-cancel" onClick={() => respond(r._id, 'declined')}>
                  {t('dash.decline')}
                </button>
              </div>
            )}
        </article>
      ))}
      {!rows.length && !msg && <p className="empty-state">{t('dash.noCollective')}</p>}
    </section>
  );
}

export function Farmer() {
  const { user } = useAuth();
  const { lang, t } = useLanguage();
  const ne = lang === 'ne';

  const [items, setItems] = useState([]);
  const [orders, setOrders] = useState([]);
  const [tab, setTab] = useState('market');
  const [callOpen, setCallOpen] = useState(false);
  const [err, setErr] = useState('');
  const [step, setStep] = useState(0);
  const [voice, setVoice] = useState(true);
  const [market, setMarket] = useState(null);
  const [photo, setPhoto] = useState(null);
  const [preview, setPreview] = useState('');
  const [busy, setBusy] = useState(false);
  const [agentBusy, setAgentBusy] = useState(false);
  const [agentResult, setAgentResult] = useState(null);
  const [form, setForm] = useState({
    crop: 'tomato',
    quantityKg: '100',
    pricePerKg: '70',
    harvestDate: new Date().toISOString().slice(0, 10),
    district: user?.district || 'Morang',
    municipality: user?.municipality || 'Biratnagar',
    roadDistanceKm: 25,
    farmLocation: '',
    latitude: '',
    longitude: '',
    description: '',
  });

  const say = (text) => {
    if (voice && 'speechSynthesis' in window) {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = ne ? 'ne-NP' : 'en-US';
      if (ne) {
        const vs = speechSynthesis.getVoices();
        u.voice = vs.find((v) => /^ne(-|_)/i.test(v.lang)) || vs.find((v) => /^hi(-|_)/i.test(v.lang)) || null;
      }
      speechSynthesis.speak(u);
    }
  };

  const dictate = () => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      setErr(t('dash.srUnavailable'));
      return;
    }
    const rec = new SR();
    rec.lang = ne ? 'ne-NP' : 'en-US';
    rec.interimResults = false;
    rec.onresult = (e) =>
      setForm((p) => ({ ...p, description: (p.description + ' ' + e.results[0][0].transcript).trim() }));
    rec.onerror = () => setErr(t('dash.srError'));
    rec.start();
  };

  async function load() {
    try {
      setItems(await api('/listings/mine/all'));
      setOrders(await api('/orders/mine'));
      setMarket(await api('/market/prices/' + form.crop));
    } catch (e) {
      setErr(localizedError(e.message, ne));
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    api('/market/prices/' + form.crop).then(setMarket).catch(() => {});
  }, [form.crop]);

  async function transcribeAudio(file) {
    if (!file) return;
    setErr('');
    const fd = new FormData();
    fd.append('audio', file);
    fd.append('language', ne ? 'ne' : 'en');
    try {
      const r = await api('/agent/transcribe', { method: 'POST', body: fd });
      setForm((p) => ({ ...p, description: (p.description + ' ' + r.text).trim() }));
    } catch (e) {
      setErr(localizedError(e.message, ne));
    }
  }

  const prompts = ne
    ? [
        'कुन बाली बिक्री गर्न चाहनुहुन्छ?',
        'कति किलो उपलब्ध छ?',
        'बाली कहिले टिप्नुभयो?',
        'प्रति किलो कति मूल्य चाहनुहुन्छ?',
        'फार्म कहाँ छ?',
        'बालीको फोटो थप्नुहोस्',
        'विवरण जाँच गरेर प्रकाशित गर्नुहोस्।',
      ]
    : [
        'Which crop are you selling?',
        'How many kilograms are available?',
        'When was it harvested?',
        'What price per kg do you want?',
        'Where is your farm located?',
        'Add a photo of your produce',
        'Review and publish your listing.',
      ];

  const roadKm = {
    Bhojpur: 210, Dhankuta: 75, Ilam: 130, Jhapa: 50, Khotang: 250, Morang: 25,
    Okhaldhunga: 300, Panchthar: 160, Sankhuwasabha: 170, Solukhumbu: 350,
    Sunsari: 35, Taplejung: 250, Terhathum: 130, Udayapur: 110,
  };

  function update(k, v) {
    setForm((p) => ({
      ...p,
      [k]: v,
      ...(k === 'crop'
        ? {
            pricePerKg: String(
              {
                tomato: 70, potato: 45, cauliflower: 60, cabbage: 42,
                onion: 68, 'leafy greens': 50, cucumber: 55, carrot: 60,
              }[v] || 70
            ),
          }
        : {}),
      ...(k === 'district' ? { roadDistanceKm: roadKm[v] || 25 } : {}),
    }));
  }

  async function captureFarmLocation() {
    setErr('');
    if (!navigator.geolocation) {
      setErr(t('dash.geoUnsupported'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setForm((p) => ({
          ...p,
          latitude: String(pos.coords.latitude),
          longitude: String(pos.coords.longitude),
          farmLocation: p.farmLocation || `${pos.coords.latitude.toFixed(5)}, ${pos.coords.longitude.toFixed(5)}`,
        }));
      },
      () => setErr(t('dash.geoDenied')),
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 }
    );
  }

  async function runFarmerAgent() {
    setErr('');
    setAgentBusy(true);
    setAgentResult(null);
    try {
      let photoDataUrl = '';
      if (photo) {
        photoDataUrl = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.onerror = reject;
          reader.readAsDataURL(photo);
        });
      }
      const result = await api('/agent/farmer-assist', {
        method: 'POST',
        body: JSON.stringify({ ...form, language: ne ? 'ne' : 'en', photoDataUrl }),
      });
      setAgentResult(result);
      if (result.crop) setForm((p) => ({ ...p, crop: result.crop }));
      if (result.suggestedPricePerKg) setForm((p) => ({ ...p, pricePerKg: String(result.suggestedPricePerKg) }));
      if (result.listingDescription) setForm((p) => ({ ...p, description: result.listingDescription }));
    } catch (e) {
      setErr(localizedError(e.message, ne));
    } finally {
      setAgentBusy(false);
    }
  }

  async function create() {
    setErr('');
    setBusy(true);
    try {
      const fd = new FormData();
      Object.entries(form).forEach(([k, v]) => fd.append(k, v));
      if (photo) fd.append('image', photo);
      await api('/listings', { method: 'POST', body: fd });
      setForm((p) => ({ ...p, description: '' }));
      setPhoto(null);
      setPreview('');
      setStep(0);
      await load();
      say(t('dash.publishedVoice'));
    } catch (e) {
      setErr(localizedError(e.message, ne));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="page farmer-workspace">
      <div className="farmer-tabs-row">
        <div className="dashboard-tabs">
          <button className={tab === 'market' ? 'active' : ''} onClick={() => setTab('market')}>
            🌱 {ne ? 'बाली बिक्री' : 'Sell Produce'}
          </button>
          <button className={tab === 'listings' ? 'active' : ''} onClick={() => setTab('listings')}>
            📋 {t('dash.myListings')} <span>{items.length}</span>
          </button>
          <button className={tab === 'orders' ? 'active' : ''} onClick={() => setTab('orders')}>
            📦 {t('dash.ordersTab')} <span>{orders.length}</span>
          </button>
        </div>
      </div>

      {tab === 'market' ? (
        <div className="farmer-wizard-wrap">
          <div className="farmer-wizard-clean farmer-wizard-studio glass agro-card-relative">
            <TerraceHillsBackdrop className="studio-terrace-bg" />
            <div className="wizard-top-clean">
              <span className="wizard-step-label">
                {ne ? `चरण ${step + 1} / ७` : `Step ${step + 1} / 7`}
              </span>
              <div className="wizard-voice-links">
                <button
                  className="wizard-text-btn"
                  type="button"
                  onClick={() => {
                    setVoice(!voice);
                    say(t('dash.voiceToggle'));
                  }}
                >
                  {voice ? (ne ? 'आवाज' : 'Voice On') : (ne ? 'आवाज बन्द' : 'Voice Off')}
                </button>
                <button className="wizard-text-btn" type="button" onClick={() => say(prompts[step])}>
                  {ne ? 'फेरि सुन्नुहोस्' : 'Listen Again'}
                </button>
              </div>
            </div>
            <div className="progress-clean">
              <span style={{ width: `${((step + 1) / 7) * 100}%` }} />
            </div>
            <h1 className="wizard-question-clean">{prompts[step]}</h1>

            {step === 6 && (
              <div className="agent-launch panel">
                <div>
                  <p className="kicker">{t('dash.aiBannerKicker')}</p>
                  <strong>{t('dash.aiAgentTitle')}</strong>
                  <p className="muted">{t('dash.aiAgentBody')}</p>
                </div>
                <button type="button" className="btn btn-confirm" disabled={agentBusy} onClick={runFarmerAgent}>
                  {agentBusy ? t('dash.analyzing') : t('dash.runAgent')}
                </button>
              </div>
            )}

            {agentResult && (
              <div className="agent-result panel">
                <p className="kicker">{t('dash.agentReport')}</p>
                <h3>{cropLabel(agentResult.crop, ne)}</h3>
                <p>
                  <b>{t('dash.suggestedPrice')}:</b>{' '}
                  {agentResult.suggestedPricePerKg
                    ? `${t('common.npr')} ${agentResult.suggestedPricePerKg}${t('common.perKg')}`
                    : t('dash.notAvailable')}
                </p>
                <p>
                  <b>{t('dash.freshnessRisk')}:</b>{' '}
                  {riskLabel(agentResult.freshnessRisk || agentResult.ruleBasedFreshness?.risk, ne)}
                </p>
                {agentResult.ruleBasedFreshness && (
                  <p>{ne ? agentResult.ruleBasedFreshness.reasonNe : agentResult.ruleBasedFreshness.reason}</p>
                )}
                <h4>{t('dash.potentialBuyers')}</h4>
                {(agentResult.buyerMatches || []).map((m, i) => (
                  <div className="agent-match" key={m.demandId || i}>
                    <strong>{m.vendor}</strong>
                    <span>
                      {cropLabel(m.crop, ne)} · {m.quantityKg} {t('common.kg')}
                    </span>
                    <small>
                      {m.offerPricePerKg
                        ? `${t('dash.suggestedOffer')}: ${t('common.npr')} ${m.offerPricePerKg}${t('common.perKg')}`
                        : t('dash.offerDiscuss')}
                    </small>
                  </div>
                ))}
                {!(agentResult.buyerMatches || []).length && <p>{t('dash.noBuyerMatches')}</p>}
              </div>
            )}

            <div className="wizard-input-clean">
              {step === 0 && (
                <div className="crop-choices-4col">
                  {crops.map((c) => (
                    <button
                      type="button"
                      className={`crop-choice-clean ${form.crop === c ? 'selected' : ''}`}
                      onClick={() => update('crop', c)}
                      key={c}
                    >
                      <CropSvg crop={c} className="crop-choice-icon" />
                      <span>{cropLabel(c, ne)}</span>
                    </button>
                  ))}
                </div>
              )}
              {step === 1 && (
                <label className="wizard-field-clean">
                  {t('dash.quantity')} ({t('common.kg')})
                  <input type="number" min="1" value={form.quantityKg} onChange={(e) => update('quantityKg', e.target.value)} />
                </label>
              )}
              {step === 2 && (
                <label className="wizard-field-clean">
                  {t('dash.harvestDate')}
                  <input type="date" value={form.harvestDate} onChange={(e) => update('harvestDate', e.target.value)} />
                </label>
              )}
              {step === 3 && (
                <div className="wizard-field-clean">
                  <label>
                    {t('dash.pricePerKg')}
                    <input type="number" min="1" value={form.pricePerKg} onChange={(e) => update('pricePerKg', e.target.value)} />
                  </label>
                  {market && (
                    <div className="price-hint">
                      {t('listing.refBand')}: {t('common.npr')} {market.min}–{market.max}
                      {t('common.perKg')} · {t('listing.typical')} {t('common.npr')} {market.typical}
                    </div>
                  )}
                </div>
              )}
              {step === 4 && (
                <div className="form-grid" style={{ width: '100%' }}>
                  <label>
                    {t('auth.district')}
                    <select value={form.district} onChange={(e) => update('district', e.target.value)}>
                      {districts.map((d) => (
                        <option key={d} value={d}>{districtLabel(d, ne)}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    {t('auth.municipality')}
                    <input value={form.municipality} onChange={(e) => update('municipality', e.target.value)} />
                  </label>
                  <label>
                    {t('dash.roadDistance')}
                    <input
                      type="number"
                      min="0"
                      value={form.roadDistanceKm}
                      onChange={(e) => update('roadDistanceKm', e.target.value)}
                    />
                  </label>
                  <label>
                    {t('dash.farmLocation')}
                    <input
                      value={form.farmLocation}
                      onChange={(e) => update('farmLocation', e.target.value)}
                      placeholder={t('dash.farmLocationPlaceholder')}
                    />
                  </label>
                  <div className="farm-pin-control form-span">
                    <button type="button" className="btn btn-ghost" onClick={captureFarmLocation}>
                      📍 {t('dash.useGps')}
                    </button>
                    <small>
                      {form.latitude && form.longitude
                        ? `📌 ${Number(form.latitude).toFixed(5)}, ${Number(form.longitude).toFixed(5)}`
                        : t('dash.gpsOptional')}
                    </small>
                  </div>
                </div>
              )}
              {step === 5 && (
                <label className="upload-box" style={{ width: '100%' }}>
                  📷 {t('dash.choosePhoto')}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) {
                        setPhoto(f);
                        setPreview(URL.createObjectURL(f));
                      }
                    }}
                  />
                  <small>{t('dash.photoLimit')}</small>
                  {preview && <img src={preview} alt={cropLabel(form.crop, ne)} className="upload-preview" />}
                </label>
              )}
              {step === 6 && (
                <div className="review-card">
                  <h3>
                    {cropLabel(form.crop, ne)} · {form.quantityKg} {t('common.kg')}
                  </h3>
                  <p>
                    {t('common.npr')} {form.pricePerKg}
                    {t('common.perKg')} · {form.harvestDate}
                  </p>
                  <p>
                    {districtLabel(form.municipality, ne)}, {districtLabel(form.district, ne)} ·{' '}
                    {form.farmLocation || t('dash.gpsOptional')}
                  </p>
                  <p>{photo?.name || t('dash.noPhotoSelected')}</p>
                  <label>
                    {t('dash.description')}
                    <textarea value={form.description} onChange={(e) => update('description', e.target.value)} />
                    <button type="button" className="btn btn-ghost" onClick={dictate}>
                      🎙️ {t('dash.dictateNepali')}
                    </button>
                    <label className="audio-upload">
                      {t('dash.transcribeAudio')}
                      <input
                        type="file"
                        accept="audio/*"
                        onChange={(e) => transcribeAudio(e.target.files?.[0])}
                      />
                      <small>{t('dash.audioLimit')}</small>
                    </label>
                  </label>
                </div>
              )}
            </div>

            {err && <p className="error">{err}</p>}

            <div className="wizard-actions-clean">
              {step > 0 && (
                <button className="btn btn-ghost" type="button" onClick={() => setStep(step - 1)}>
                  {t('common.back')}
                </button>
              )}
              {step < 6 ? (
                <button
                  className="btn btn-confirm wizard-next-btn"
                  type="button"
                  onClick={() => {
                    setStep(step + 1);
                    say(prompts[step + 1]);
                  }}
                >
                  {ne ? 'अर्को' : t('common.next')}
                </button>
              ) : (
                <button className="btn btn-confirm wizard-next-btn" disabled={busy} type="button" onClick={create}>
                  {busy ? '…' : t('dash.publish')}
                </button>
              )}
            </div>
          </div>
        </div>
      ) : tab === 'listings' ? (
        <div className="dashboard-grid">
          <div className="glass panel">
            <h2>{t('dash.myListings')}</h2>
            {items.length ? (
              items.map((x) => (
                <div className="mini-listing" key={x._id}>
                  <img
                    src={x.image && !String(x.image).endsWith('.svg') ? x.image : cropPhoto(x.crop)}
                    alt={cropLabel(x.crop, ne)}
                  />
                  <div>
                    <strong>{cropLabel(x.crop, ne)}</strong>
                    <p>
                      {x.availableKg} {t('common.kg')} · {t('common.npr')} {x.pricePerKg}
                      {t('common.perKg')}
                    </p>
                    <small>
                      {statusLabel(x.status, ne)}
                      {(x.source === 'web_voice' || x.source === 'voice_call') ? ` · 🎙️ ${t('listing.addedViaVoice')}` : ''}
                    </small>
                  </div>
                </div>
              ))
            ) : (
              <AgroEmptyState title={t('dash.noListings')} />
            )}
          </div>
          <DemandBoard mode="farmer" ne={ne} />
        </div>
      ) : (
        <div className="orders-room">
          <div className="orders-heading">
            <div>
              <p className="kicker">
                {t('appName')} · {t('dash.ordersManageKicker')}
              </p>
              <h2>{t('dash.incomingOrders')}</h2>
              <p className="muted">{t('dash.farmerOrdersDesc')}</p>
            </div>
            <span className="orders-count">
              {orders.length} {t('dash.ordersCount')}
            </span>
          </div>
          {orders.length ? (
            orders.map((o) => <OrderCard key={o._id} o={o} ne={ne} role="farmer" />)
          ) : (
            <AgroEmptyState title={t('dash.noOrders')} />
          )}
          <CollectiveInbox ne={ne} role="farmer" />
        </div>
      )}

      {/* Prominent floating Call KishanMitra button */}
      <button
        type="button"
        className="floating-call-btn"
        onClick={() => setCallOpen(true)}
      >
        📞 {ne ? 'किसानमित्रलाई कल गर्नुहोस्' : 'Call KishanMitra'}
      </button>

      {callOpen && (
        <VoiceCallModal
          ne={ne}
          onClose={() => setCallOpen(false)}
          onMarketplaceChanged={load}
        />
      )}
    </section>
  );
}

export function Vendor() {
  const { lang, t } = useLanguage();
  const ne = lang === 'ne';
  const nav = useNavigate();

  const [items, setItems] = useState([]);
  const [crop, setCrop] = useState('');
  const [district, setDistrict] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [sortBy, setSortBy] = useState('newest');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState('');

  async function load() {
    const params = new URLSearchParams();
    if (crop) params.set('crop', crop);
    if (district) params.set('district', district);
    if (maxPrice) params.set('maxPrice', maxPrice);
    const data = await api('/listings?' + params.toString());
    setItems(data);
  }

  useEffect(() => {
    load().catch((e) => setMessage(localizedError(e.message, ne)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [crop, district, maxPrice]);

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

  const sortedItems = [...items].sort((a, b) => {
    if (sortBy === 'price_asc') return Number(a.pricePerKg) - Number(b.pricePerKg);
    if (sortBy === 'price_desc') return Number(b.pricePerKg) - Number(a.pricePerKg);
    if (sortBy === 'qty_desc') return Number(b.availableKg) - Number(a.availableKg);
    if (sortBy === 'location') return String(a.district || '').localeCompare(String(b.district || ''));
    return new Date(b.createdAt) - new Date(a.createdAt);
  });

  // Featured listings: explicit featured flag, or highest-volume fresh active listings if none flagged yet
  const explicitFeatured = sortedItems.filter((x) => x.featured);
  const featuredItems = explicitFeatured.length ? explicitFeatured.slice(0, 3) : sortedItems.slice(0, 3);
  const featuredIds = new Set(featuredItems.map((x) => x._id));
  const regularItems = sortedItems.filter((x) => !featuredIds.has(x._id));

  function renderCropCard(x, isFeatured = false) {
    return (
      <article className={`glass panel product-card ${isFeatured ? 'featured-crop-card' : ''}`} key={x._id}>
        {isFeatured && (
          <span className="featured-badge">★ {ne ? 'विशेष बाली' : 'Featured'}</span>
        )}
        <div className="crop-image-wrap">
          <img
            className="crop-image"
            src={x.image && !String(x.image).endsWith('.svg') ? x.image : cropPhoto(x.crop)}
            alt={cropLabel(x.crop, ne)}
            loading="lazy"
          />
        </div>
        <p className="kicker">
          {districtLabel(x.district, ne)}
          {x.municipality ? ` · ${districtLabel(x.municipality, ne)}` : ''}
        </p>
        <h2>{cropLabel(x.crop, ne)}</h2>
        <p>
          {x.availableKg} {t('common.kg')} {t('common.available')} · {statusLabel(x.status, ne)}
        </p>
        <h3 className="price-pill-tag">
          {t('common.npr')} {x.pricePerKg}
          {t('common.perKg')}
        </h3>
        <p className="muted">
          {t('market.farmerLabel')}: {x.farmer?.name}
        </p>
        <div className="product-actions">
          <Link className="btn btn-ghost" to={'/listing/' + x._id}>
            {t('common.details')}
          </Link>
          <button className="btn btn-confirm" disabled={busy === x._id} onClick={() => book(x)}>
            {busy === x._id ? '…' : t('market.bookPay')}
          </button>
        </div>
      </article>
    );
  }

  return (
    <section className="page">
      <div className="market-header agro-hero-strip glass agro-card-relative">
        <TerraceHillsBackdrop className="studio-terrace-bg" />
        <div style={{ position: 'relative', zIndex: 1 }}>
          <p className="kicker">{t('appName')} · {ne ? 'व्यापारी बजार' : 'Vendor Marketplace'}</p>
          <h1>{ne ? 'उपलब्ध बालीहरू' : 'Available Crops'}</h1>
          <p className="lead">{t('market.lead')}</p>
        </div>
        <span className="orders-count" style={{ position: 'relative', zIndex: 1 }}>
          {items.length} {t('market.openListings')}
        </span>
      </div>

      <div className="filter-row">
        <input placeholder={t('market.searchCrop')} value={crop} onChange={(e) => setCrop(e.target.value)} />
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
        <select value={sortBy} onChange={(e) => setSortBy(e.target.value)} aria-label={ne ? 'क्रमबद्ध गर्नुहोस्' : 'Sort by'}>
          <option value="newest">{ne ? 'नयाँ पहिले' : 'Newest First'}</option>
          <option value="price_asc">{ne ? 'मूल्य: कम देखि बढी' : 'Price: Low to High'}</option>
          <option value="price_desc">{ne ? 'मूल्य: बढी देखि कम' : 'Price: High to Low'}</option>
          <option value="qty_desc">{ne ? 'परिमाण: बढी देखि कम' : 'Quantity: High to Low'}</option>
          <option value="location">{ne ? 'स्थान अनुसार' : 'Location (A–Z)'}</option>
        </select>
      </div>

      {message && <p className="notice">{message}</p>}

      {featuredItems.length > 0 && (
        <section className="featured-section">
          <h2 className="section-subtitle">★ {ne ? 'विशेष बाली सूची' : 'Featured Crop Listings'}</h2>
          <div className="cards">
            {featuredItems.map((x) => renderCropCard(x, true))}
          </div>
        </section>
      )}

      <section>
        <h2 className="section-subtitle">{ne ? 'सबै उपलब्ध बाली' : 'All Available Listings'}</h2>
        <div className="cards">
          {regularItems.map((x) => renderCropCard(x, false))}
        </div>
      </section>

      {!items.length && <AgroEmptyState title={t('market.noProduce')} />}
    </section>
  );
}

export function VendorRequests() {
  const { lang, t } = useLanguage();
  const ne = lang === 'ne';

  const [cycle, setCycle] = useState(null);
  const [orders, setOrders] = useState([]);
  const [err, setErr] = useState('');

  useEffect(() => {
    Promise.all([api('/agent/collective-cycle'), api('/orders/mine')])
      .then(([c, o]) => {
        setCycle(c);
        setOrders(o);
      })
      .catch((e) => setErr(localizedError(e.message, ne)));
  }, [ne]);

  const timelineSteps = ne
    ? ['१. माग संकलन', '२. परिमाण एकत्रीकरण', '३. पुष्टि', '४. आपूर्ति']
    : ['1. Request Collection', '2. Quantity Aggregation', '3. Confirmation', '4. Fulfilment'];

  return (
    <section className="page">
      <div className="market-header">
        <div>
          <p className="kicker">{t('appName')} · {ne ? 'खरिद व्यवस्थापन' : 'Vendor Procurement'}</p>
          <h1>{ne ? 'खरिद माग र साप्ताहिक सामूहिक खरिद' : 'Buying Requests & Weekly Collective'}</h1>
        </div>
      </div>

      {err && <p className="error">{err}</p>}

      {/* Section A: What I Want to Buy */}
      <DemandBoard mode="vendor" ne={ne} />

      {/* Section B: Weekly Collective Cycle */}
      <section className="glass panel weekly-cycle-panel agro-card-relative">
        <div className="collective-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <div className="auth-crop-emblem" aria-hidden="true">
              <WheatStalkMotif />
            </div>
            <div>
              <p className="kicker">{ne ? 'साप्ताहिक चक्र' : 'Weekly Collective Cycle'}</p>
              <h2>{ne ? 'साप्ताहिक सामूहिक खरिद चक्र' : 'Weekly Collective Procurement'}</h2>
              {cycle?.cycleEndsAt && (
                <p className="muted small">
                  {ne ? 'अन्तिम म्याद:' : 'Cycle Deadline:'}{' '}
                  {new Date(cycle.cycleEndsAt).toLocaleDateString()}
                </p>
              )}
            </div>
          </div>
          <span className="orders-count">
            {cycle?.proposalCount ?? 0} {ne ? 'सामूहिक प्रस्ताव' : 'Proposals'}
          </span>
        </div>

        {/* 4-step visual timeline */}
        <div className="collective-timeline">
          {timelineSteps.map((label, idx) => (
            <div key={label} className={`timeline-step ${idx === 0 ? 'active' : ''}`}>
              <span>{label}</span>
            </div>
          ))}
        </div>

        {/* Real aggregated opportunities from MongoDB */}
        {cycle?.opportunities?.length ? (
          <div className="cycle-opportunities">
            {cycle.opportunities.map((op) => (
              <div key={op.crop} className="cycle-op-card">
                <strong>{cropLabel(op.crop, ne)}</strong>
                <p className="small">
                  {ne ? 'माग:' : 'Demand:'} {op.demandKg} {t('common.kg')} ({op.demandCount}) ·{' '}
                  {ne ? 'उपलब्ध आपूर्ति:' : 'Available Supply:'} {op.supplyKg} {t('common.kg')} ({op.listingCount})
                </p>
                <small className="muted">
                  {op.districts.map((d) => districtLabel(d, ne)).join(', ')}
                </small>
              </div>
            ))}
          </div>
        ) : (
          <p className="muted">{ne ? 'यस हप्ताको लागि सामूहिक अवसर लोड हुँदैछ।' : 'No aggregated opportunities yet.'}</p>
        )}
      </section>

      <CollectiveSelling ne={ne} />
      <CollectiveInbox ne={ne} role="vendor" />

      {orders.length > 0 && (
        <div className="orders-room section-gap">
          <div className="orders-heading">
            <h2>{t('dash.vendorOrders')}</h2>
            <span className="orders-count">{orders.length} {t('dash.ordersCount')}</span>
          </div>
          {orders.map((o) => <OrderCard key={o._id} o={o} ne={ne} role="vendor" />)}
        </div>
      )}
    </section>
  );
}
