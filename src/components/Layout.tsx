import { ReactNode, useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import Logo from 'assets/logo/logo.svg';
import './Layout.css';
import useTheme from 'hooks/useTheme';
import colourThemes from 'types/theme.types';
import { StorageKey } from 'types/reader.types';
import { safeGet, safeSet } from 'utils/storage';

export default function Layout({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const [theme, setTheme] = useTheme();
  const [scrolled, setScrolled] = useState(false);
  const isReader = pathname.startsWith('/read/');
  useEffect(() => { if (!isReader) window.scrollTo(0, 0); }, [pathname, isReader]);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  const changeTheme = (name: string) => {
    setTheme(name);
    // Keep reader settings in sync so the reader doesn't revert the theme.
    try {
      const raw = safeGet(StorageKey.carrotSettings);
      const parsed = raw ? JSON.parse(raw) as Record<string, unknown> : {};
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        safeSet(StorageKey.carrotSettings, JSON.stringify({ ...parsed, colourTheme: name }));
      }
    } catch { /* storage unavailable */ }
  };
  // Route-enter animation key: remount per page (not per reader page turn).
  const routeKey = isReader ? pathname.split('/').slice(0, 4).join('/') : pathname;
  return (
    <div className="flex min-h-dvh flex-col">
      {!isReader && (
        <header className={`nav glass ${scrolled ? 'is-scrolled' : ''}`}>
          <div className="nav-inner">
            <Link to="/" aria-label="Carrot home" className="brand flex items-center gap-3 min-h-11">
              <img src={Logo} alt="" width={44} height={44} className="brand-logo" />
              <span className="leading-tight">
                <span className="brand-word block text-lg font-extrabold tracking-tight text-primaryColour">
                  Carrot<span style={{ color: 'var(--accent-strong)' }}>.</span>
                </span>
                <span className="hidden sm:block text-xs font-semibold uppercase tracking-widest opacity-70">
                  KaratsubaScans Reader
                </span>
              </span>
            </Link>
            <nav aria-label="Primary" className="ml-auto flex items-center gap-1 sm:gap-2">
              <Link to="/" className={`link-underline min-h-11 inline-flex items-center px-2 font-semibold ${pathname === '/' ? 'is-active' : ''}`}>
                Library
              </Link>
              <label className="sr-only" htmlFor="header-theme">Colour theme</label>
              <select id="header-theme" className="dropdown max-w-[6.75rem] sm:max-w-none" value={theme}
                onChange={(e) => changeTheme(e.currentTarget.value)}>
                {Object.keys(colourThemes).map((t) => <option value={t} key={t}>{t}</option>)}
              </select>
            </nav>
          </div>
        </header>
      )}
      <main key={routeKey} className="page-enter flex-1">{children}</main>
      {!isReader && (
        <footer className="mt-16 border-t" style={{ borderColor: 'var(--hairline)' }}>
          <div className="mx-auto w-full max-w-6xl px-4 sm:px-6 py-8 pb-[max(2rem,env(safe-area-inset-bottom))] flex flex-col sm:flex-row flex-wrap sm:items-center gap-x-6 gap-y-2">
            <span className="flex items-center gap-2 font-bold">
              <img src={Logo} alt="" width={28} height={28} />
              Carrot — KaratsubaScans
            </span>
            <span className="subtitle">Open-source online manga reader.</span>
            <nav aria-label="Footer" className="sm:ml-auto flex gap-4">
              <Link to="/" className="footer-link link-underline min-h-11 inline-flex items-center font-semibold">Library</Link>
              <a href="https://github.com/KaratsubaScans/Carrot" target="_blank" rel="noreferrer"
                className="footer-link link-underline min-h-11 inline-flex items-center font-semibold">GitHub</a>
            </nav>
          </div>
        </footer>
      )}
    </div>
  );
}
