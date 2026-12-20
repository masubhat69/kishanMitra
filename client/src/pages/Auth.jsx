import { useState } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { districtLabel, localizedError } from '../lib/i18n';
import { WheatStalkMotif } from '../components/AgroArt';

const districts = [
  'Bhojpur', 'Dhankuta', 'Ilam', 'Jhapa', 'Khotang', 'Morang', 'Okhaldhunga',
  'Panchthar', 'Sankhuwasabha', 'Solukhumbu', 'Taplejung', 'Terhathum', 'Udayapur', 'Sunsari',
];

export function AuthPage({ register = false }) {
  const [params] = useSearchParams();
  const [form, setForm] = useState({
    name: '',
    phone: '',
    password: '',
    role: params.get('role') || 'farmer',
    district: 'Morang',
    municipality: 'Biratnagar',
    businessName: '',
  });
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const { login } = useAuth();
  const nav = useNavigate();
  const { lang, t } = useLanguage();
  const ne = lang === 'ne';

  const change = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    setBusy(true);
    try {
      const data = await api('/auth/' + (register ? 'register' : 'login'), {
        method: 'POST',
        body: JSON.stringify(form),
      });
      login(data.user, data.token);
      if (register) {
        setSuccessMsg(
          ne
            ? `स्वागत छ, ${data.user.name}! तपाईंको खाता सफलतापूर्वक तयार भयो।`
            : `Welcome, ${data.user.name}! Your account has been created.`
        );
        setTimeout(() => {
          nav(data.user.role === 'farmer' ? '/farmer' : '/vendor');
        }, 650);
      } else {
        nav(data.user.role === 'farmer' ? '/farmer' : '/vendor');
      }
    } catch (err) {
      setError(localizedError(err.message, ne));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-showcase">
      <section className="page glass auth-page public-section-animate">
        <div className="auth-header-row">
          <div>
            <p className="kicker">{t('appName')} · {t('koshiProvince')}</p>
            <h1>
              {register
                ? (ne ? 'किसानमित्रमा स्वागत छ' : t('auth.registerTitle'))
                : t('auth.loginTitle')}
            </h1>
            <p className="lead">{register ? t('auth.registerLead') : t('auth.loginLead')}</p>
          </div>
          <div className="auth-crop-emblem" aria-hidden="true">
            <WheatStalkMotif />
          </div>
        </div>

        {successMsg && (
          <div className="auth-success-box" role="status">
            <span>✓</span>
            <strong>{successMsg}</strong>
          </div>
        )}

        <form className="form-grid" onSubmit={submit}>
          {register && (
            <div className="form-span">
              <span className="role-section-label">{t('auth.role')}</span>
              <div className="role-cards" role="radiogroup" aria-label={t('auth.role')}>
                <button
                  type="button"
                  role="radio"
                  aria-checked={form.role === 'farmer'}
                  className={`role-card ${form.role === 'farmer' ? 'selected' : ''}`}
                  onClick={() => setForm({ ...form, role: 'farmer' })}
                >
                  <span className="role-card-icon" aria-hidden="true">🌱</span>
                  <div>
                    <strong>{t('auth.farmer')}</strong>
                    <small>{ne ? 'बालीको मूल्य तोक्नुहोस् र सिधै बेच्नुहोस्' : 'Set your crop prices & sell directly'}</small>
                  </div>
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={form.role === 'vendor'}
                  className={`role-card ${form.role === 'vendor' ? 'selected' : ''}`}
                  onClick={() => setForm({ ...form, role: 'vendor' })}
                >
                  <span className="role-card-icon terracotta" aria-hidden="true">🧺</span>
                  <div>
                    <strong>{t('auth.vendor')}</strong>
                    <small>{ne ? 'ताजा उत्पादन किन्नुहोस् र माग राख्नुहोस्' : 'Source fresh produce & post requests'}</small>
                  </div>
                </button>
              </div>
            </div>
          )}

          {register && (
            <label>
              {t('auth.fullName')}
              <input name="name" required value={form.name} onChange={change} />
            </label>
          )}
          <label>
            {t('auth.phone')}
            <input name="phone" required value={form.phone} onChange={change} inputMode="tel" />
          </label>
          <label>
            {t('auth.password')}
            <input name="password" type="password" minLength="8" required value={form.password} onChange={change} />
          </label>
          {register && (
            <>
              <label>
                {t('auth.district')}
                <select
                  name="district"
                  value={form.district}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      district: e.target.value,
                      municipality: e.target.value === 'Morang' ? 'Biratnagar' : '',
                    })
                  }
                >
                  {districts.map((d) => (
                    <option key={d} value={d}>{districtLabel(d, ne)}</option>
                  ))}
                </select>
              </label>
              <label>
                {t('auth.municipality')}
                <input
                  name="municipality"
                  value={form.municipality}
                  onChange={change}
                  placeholder={t('auth.municipalityPlaceholder')}
                />
              </label>
              {form.role === 'vendor' && (
                <label className="form-span">
                  {t('auth.businessName')}
                  <input name="businessName" value={form.businessName} onChange={change} />
                </label>
              )}
            </>
          )}
          {error && <p className="error form-span">{error}</p>}
          <button className="btn btn-confirm btn-lg form-span" disabled={busy}>
            {busy ? t('common.pleaseWait') : register ? t('auth.createAccount') : t('auth.loginBtn')}
          </button>
        </form>

        <p className="muted">
          {register ? t('auth.alreadyRegistered') : t('auth.newHere')}
          <Link to={register ? '/login' : '/register'} className="auth-switch-link">
            {register ? t('nav.login') : t('auth.createAccount')}
          </Link>
        </p>
      </section>
    </div>
  );
}
