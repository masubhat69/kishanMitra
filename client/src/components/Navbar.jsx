import { NavLink, Link } from 'react-router-dom';
import { useLanguage } from '../context/LanguageContext';
import { useAuth } from '../context/AuthContext';
import LangToggle from './LangToggle';

export default function Navbar() {
  const { t } = useLanguage();
  const { user, isAuthed, logout } = useAuth();

  const links = [
    ['/', 'nav.home'],
    ['/farmer', 'nav.farmer'],
    ['/vendor', 'nav.vendor'],
    ['/impact', 'nav.impact'],
    ['/about', 'nav.about'],
    ['/contact', 'nav.contact'],
  ];

  return (
    <header className="navbar glass">
      <Link to="/" className="brand" aria-label="KishanMitra home">
        <span className="brand-mark" aria-hidden="true">उ</span>
        <span className="brand-name">{t('appName')}</span>
      </Link>
      <nav className="nav-links" aria-label="Main">
        {links.map(([to, key]) => (
          <NavLink key={to} to={to} end={to === '/'} className="nav-link">
            {t(key)}
          </NavLink>
        ))}
      </nav>
      <div className="nav-actions">
        <LangToggle />
        {isAuthed ? (
          <button type="button" className="btn btn-ghost" onClick={logout}>
            {user?.name ? `${user.name} · ` : ''}{t('nav.logout')}
          </button>
        ) : (
          <>
            <Link to="/login" className="btn btn-ghost">{t('nav.login')}</Link>
            <Link to="/register" className="btn btn-accent">{t('nav.register')}</Link>
          </>
        )}
      </div>
    </header>
  );
}
