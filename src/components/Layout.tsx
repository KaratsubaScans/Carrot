import { ReactNode, Suspense, lazy, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigationType } from 'react-router-dom';
import Logo from 'assets/logo/logo.svg';
import './Layout.css';
import useTheme from 'hooks/useTheme';
const ThemePicker = lazy(() => import('components/ThemePicker'));

export default function Layout({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const navigationType = useNavigationType();
  const [theme, setTheme] = useTheme();
  const [scrolled, setScrolled] = useState(false);
  const isReader = pathname.startsWith('/read/');
  // PUSH/REPLACE: start at top. POP (back/forward): leave scroll to the
  // browser's restoration — never yank the user to the top.
  useEffect(() => {
    if (!isReader && navigationType !== 'POP') window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
  }, [pathname, isReader, navigationType]);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  // Route-enter animation key: remount per page (not per reader page turn).
  const routeKey = isReader ? pathname.split('/').slice(0, 4).join('/') : pathname;
  const mainRef = useRef<HTMLElement>(null);
  const prevRouteKey = useRef<string | null>(null);
  useEffect(() => {
    if (prevRouteKey.current === null) { prevRouteKey.current = routeKey; return; }
    if (prevRouteKey.current === routeKey) return; // reader page turn: no focus move
    prevRouteKey.current = routeKey;
    if (navigationType === 'POP') return; // back/forward: keep focus/scroll
    // PUSH: wait for the page's h1 (lazy chunk + data) before focusing,
    // up to a sane deadline, then fall back to <main>.
    let raf = 0;
    let aborted = false;
    const deadline = Date.now() + 2000;
    // Any user input aborts the hunt: never steal focus from someone
    // already tabbing/clicking. Also only focus while focus is still on
    // <body>/<main> (i.e. nobody has claimed it).
    const abort = () => { aborted = true; cancelAnimationFrame(raf); };
    window.addEventListener('keydown', abort, { once: true });
    window.addEventListener('pointerdown', abort, { once: true });
    const focusUnclaimed = () => {
      const a = document.activeElement;
      return !a || a === document.body || a === mainRef.current;
    };
    const tryFocus = () => {
      if (aborted || !focusUnclaimed()) return;
      const h1 = mainRef.current?.querySelector<HTMLElement>('h1');
      if (h1) { h1.setAttribute('tabindex', '-1'); h1.focus({ preventScroll: true }); return; }
      if (Date.now() < deadline) { raf = requestAnimationFrame(tryFocus); return; }
      if (focusUnclaimed()) mainRef.current?.focus({ preventScroll: true });
    };
    raf = requestAnimationFrame(tryFocus);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', abort);
      window.removeEventListener('pointerdown', abort);
    };
  }, [routeKey, navigationType]);
  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#main" className="skip-link">Skip to content</a>
      {!isReader && (
        <header className={`nav glass ${scrolled ? 'is-scrolled' : ''}`}>
          <div className="nav-inner">
            <Link to="/" aria-label="Carrot home" className="brand flex items-center gap-2.5 min-h-11">
              <img src={Logo} alt="" width={38} height={38} className="brand-logo" />
              <span className="leading-tight">
                <span className="brand-word block text-lg font-extrabold tracking-tight text-textOnPanel">
                  Carrot<span style={{ color: 'var(--accent-text-on-panel)' }}>.</span>
                </span>
                <span className="hidden sm:block text-[11px] font-semibold uppercase tracking-widest text-muted">
                  KaratsubaScans Reader
                </span>
              </span>
            </Link>
            <nav aria-label="Primary" className="ml-auto flex items-center gap-1 sm:gap-2">
              <Link to="/" aria-current={pathname === '/' ? 'page' : undefined} className={`link-underline min-h-11 inline-flex items-center px-2 font-semibold ${pathname === '/' ? 'is-active' : ''}`}>
                Library
              </Link>
              <Suspense fallback={<button type="button" className="dropdown flex items-center gap-2 pr-8 text-left max-w-[11rem]" style={{ minHeight: 44, height: 44 }} aria-label={`Colour theme: ${theme}`}><span className="flex-1 truncate">{theme}</span></button>}>
                <ThemePicker id="header-theme" compact value={theme} onChange={setTheme} />
              </Suspense>
            </nav>
          </div>
        </header>
      )}
      <main id="main" ref={mainRef} key={routeKey} tabIndex={-1} className="page-enter flex-1">{children}</main>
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
