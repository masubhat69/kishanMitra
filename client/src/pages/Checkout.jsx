import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../lib/api';
import { useLanguage } from '../context/LanguageContext';
import { cropLabel, localizedError } from '../lib/i18n';

export default function Checkout() {
  const { id } = useParams();
  const nav = useNavigate();
  const { lang, t } = useLanguage();
  const ne = lang === 'ne';

  const [order, setOrder] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api('/orders/' + id)
      .then(setOrder)
      .catch((e) => setErr(localizedError(e.message, ne)));
  }, [id, ne]);

  async function pay(ok) {
    setBusy(true);
    setErr('');
    try {
      await api(`/orders/${id}/${ok ? 'demo-payment' : 'demo-fail'}`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      nav((ok ? '/payment-success' : '/payment-failed') + '?order=' + id);
    } catch (e) {
      setErr(localizedError(e.message, ne));
    } finally {
      setBusy(false);
    }
  }

  if (err && !order) {
    return (
      <section className="page glass">
        <h1>{err}</h1>
      </section>
    );
  }
  if (!order) {
    return (
      <section className="page glass">
        <h1>{t('checkout.loading')}</h1>
      </section>
    );
  }

  return (
    <section className="page glass checkout-page">
      <div className="esewa-brand">
        <span className="esewa-symbol">e</span>
        <div>
          <strong>{ne ? 'ई-सेवा' : 'eSewa'}</strong>
          <small>{t('checkout.brandSub')}</small>
        </div>
        <span className="demo-pill">{t('checkout.demoPill')}</span>
      </div>
      <p className="kicker">{t('checkout.kicker')}</p>
      <h1>{t('checkout.title')}</h1>
      <p className="lead">{t('checkout.lead')}</p>
      <div className="checkout-summary">
        <div>
          <span>{t('checkout.produce')}</span>
          <strong>
            {order.itemName || (order.listing?.crop ? cropLabel(order.listing.crop, ne) : t('appName'))}
          </strong>
        </div>
        <div>
          <span>{t('checkout.quantity')}</span>
          <strong>
            {order.quantityKg} {order.unit || t('common.kg')}
          </strong>
        </div>
        {order.productSubtotal != null && (
          <div>
            <span>{ne ? 'सामानको मूल्य' : 'Product Subtotal'}</span>
            <strong>
              {t('common.npr')} {Number(order.productSubtotal).toLocaleString('en-IN')}
            </strong>
          </div>
        )}
        <div>
          <span>{ne ? 'ढुवानी शुल्क' : 'Logistics Fee'}</span>
          <strong>
            {order.logisticsFee !== null && order.logisticsFee !== undefined
              ? `${t('common.npr')} ${Number(order.logisticsFee).toLocaleString('en-IN')}`
              : ne ? 'डेलिभरी शुल्क बाँकी' : 'Delivery fee pending'}
          </strong>
        </div>
        {order.transactionFee != null && (
          <div>
            <span>{ne ? 'प्लेटफर्म सेवा शुल्क (२%)' : 'Platform Transaction Fee (2%)'}</span>
            <strong>
              {t('common.npr')} {Number(order.transactionFee).toLocaleString('en-IN')}
            </strong>
          </div>
        )}
        <div>
          <span>{t('checkout.total')}</span>
          <strong>
            {order.totalAmount !== null && order.totalAmount !== undefined
              ? `${t('common.npr')} ${Number(order.totalAmount).toLocaleString('en-IN')}`
              : `${t('common.npr')} ${Number(order.payableSubtotalPlusFee || 0).toLocaleString('en-IN')} (${ne ? 'ढुवानी बाहेक' : 'excl. delivery'})`}
          </strong>
        </div>
        <div className="deposit-line">
          <span>{t('checkout.deposit')}</span>
          <strong>
            {t('common.npr')} {order.depositAmount?.toLocaleString('en-IN')}
          </strong>
        </div>
      </div>
      <div className="checkout-note">🔒 {t('checkout.note')}</div>
      {err && <p className="error">{err}</p>}
      <button
        type="button"
        className="btn btn-confirm btn-lg checkout-pay"
        disabled={busy || order.paymentStatus !== 'pending'}
        onClick={() => pay(true)}
      >
        {busy
          ? '…'
          : `${t('checkout.payBtn')} (${t('common.npr')} ${order.depositAmount})`}
      </button>
      <button
        type="button"
        className="btn btn-cancel checkout-fail"
        disabled={busy || order.paymentStatus !== 'pending'}
        onClick={() => pay(false)}
      >
        {t('checkout.failBtn')}
      </button>
      <p className="muted small">{t('checkout.footer')}</p>
    </section>
  );
}
