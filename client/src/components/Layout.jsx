import { useEffect, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { io } from 'socket.io-client';
import Navbar from './Navbar';
import Footer from './Footer';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { cropLabel, districtLabel } from '../lib/i18n';

export default function Layout() {
  const { user, isAuthed } = useAuth();
  const { lang, t } = useLanguage();
  const ne = lang === 'ne';
  const { pathname } = useLocation();
  const [notice, setNotice] = useState('');

  const isLandingFullscreen = pathname === '/' && !isAuthed;

  useEffect(() => {
    const socket = io({ transports: ['websocket', 'polling'] });
    if (user?.id) socket.emit('join', user.id);
    socket.on('listing:new', (d) => {
      const crop = cropLabel(d?.crop, ne);
      const dist = districtLabel(d?.district, ne);
      setNotice(
        ne
          ? `${dist} बाट नयाँ ${crop} उत्पादन सूचीबद्ध भयो।`
          : `New ${crop} listing added in ${dist}.`
      );
      setTimeout(() => setNotice(''), 6000);
    });
    socket.on('order:updated', () => {
      setNotice(
        ne ? 'अर्डरमा नयाँ अद्यावधिक उपलब्ध छ।' : 'A new order update is available.'
      );
      setTimeout(() => setNotice(''), 6000);
    });
    return () => socket.disconnect();
  }, [user?.id, ne]);

  if (isLandingFullscreen) {
    return <Outlet />;
  }

  return (
    <div className="app-shell">
      <Navbar />
      {notice && (
        <div className="live-notice" role="status">
          {notice}
          <button type="button" onClick={() => setNotice('')} aria-label={t('common.dismiss')}>×</button>
        </div>
      )}
      <main className="main">
        <Outlet />
      </main>
      <Footer />
    </div>
  );
}
