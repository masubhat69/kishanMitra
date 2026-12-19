import { useState } from 'react';
import { NavLink, Link } from 'react-router-dom';
import { useLanguage } from '../context/LanguageContext';
import { useAuth } from '../context/AuthContext';
import LangToggle from './LangToggle';

export default function Navbar() {
  const { t, lang } = useLanguage();
  const ne = lang === 'ne';
  const { user, isAuthed, logout } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);

  const isVendor = isAuthed && user?.role === 'vendor';
  const isFarmer = isAuthed && user?.role === 'farmer';
  const brandTarget = isVendor ? '/vendor' : isFarmer ? '/farmer' : '/';

  const closeMenu = () => setMenuOpen(false);

  return (
    <header className="navbar">
      <div className="navbar-inner">
        <div className="nav-brand-row">
          <Link to={brandTarget} className="brand" aria-label={t('appName')} onClick={closeMenu}>
            <span className="brand-mark" aria-hidden="true">{t('brandShort')}</span>
            <span>{t('appName')}</span>
          </Link>

          <button
            type="button"
            className="nav-menu-toggle"
            onClick={() => setMenuOpen((o) => !o)}
            aria-expanded={menuOpen}
            aria-label={menuOpen ? t('nav.closeMenu') : t('nav.menu')}
          >
            {menuOpen ? '✕' : '☰'}
          </button>
        </div>

        <nav className={`nav-links ${menuOpen ? 'is-open' : ''}`} aria-label={t('nav.mainAria')}>
          {isVendor ? (
            <>
              <NavLink to="/vendor" end className="nav-link" onClick={closeMenu}>
                {ne ? 'उपलब्ध बाली' : 'Available Crops'}
              </NavLink>
              <NavLink to="/vendor/requests" className="nav-link" onClick={closeMenu}>
                {ne ? 'खरिद माग र सामूहिक खरिद' : 'Buying Requests & Collective'}
              </NavLink>
            </>
          ) : isFarmer ? (
            <>
              <NavLink to="/farmer" end className="nav-link" onClick={closeMenu}>
                {ne ? 'बाली बिक्री' : 'Sell Crops'}
              </NavLink>
              <NavLink to="/ai" className="nav-link" onClick={closeMenu}>
                {t('nav.ai')}
              </NavLink>
            </>
          ) : (
            <>
              <NavLink to="/" end className="nav-link" onClick={closeMenu}>
                {t('nav.home')}
              </NavLink>
              <NavLink to="/marketplace" className="nav-link" onClick={closeMenu}>
                {t('nav.marketplace')}
              </NavLink>
              <NavLink to="/impact" className="nav-link" onClick={closeMenu}>
                {t('nav.impact')}
              </NavLink>
              <NavLink to="/about" className="nav-link" onClick={closeMenu}>
                {t('nav.about')}
              </NavLink>
              <NavLink to="/contact" className="nav-link" onClick={closeMenu}>
                {t('nav.contact')}
              </NavLink>
            </>
          )}
        </nav>

        <div className={`nav-actions ${menuOpen ? 'is-open' : ''}`}>
          <LangToggle />
          {isAuthed ? (
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => {
                closeMenu();
                logout();
              }}
            >
              {user?.name ? `${user.name} · ` : ''}{t('nav.logout')}
            </button>
          ) : (
            <Link to="/login" className="btn btn-accent" onClick={closeMenu}>
              {t('nav.login')}
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
