import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import MangaControl from 'components/MangaControl';
import ErrorState from 'components/ErrorState';
import NotFound from './NotFound';
import 'pages/Reader.css';
import { ReaderSettings, KeyBindings, ReaderMode, ImageSizing, Page, Chapter, Metadata, StorageKey } from 'types/reader.types';
import { getPages, getChapters, getMetadata, pageImageUrl, HttpError, isValidMangafile, clearRequestCache } from 'utils/requests';
import { loadProgress, loadSettings, loadKeyBindings, resolveProgress, safeSet, saveProgress } from 'utils/storage';
import useTheme from 'hooks/useTheme';

type LoadState = { status: 'loading' } | { status: 'notfound' } | { status: 'error' }
  | { status: 'ready'; mangafile: string; chapterIndex: number; metadata: Metadata; chapters: Chapter[]; pages: Page[] };

const reducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
// 'auto' is NOT instant: per CSSOM it means "use the CSS
// scroll-behavior", and index.css sets `html { scroll-behavior:
// smooth }` — so every 'auto' scroll animated, including deep-link
// positioning and settle re-alignment. The settle machinery assumes
// instant positioning (programmaticScrollUntil only suppresses scroll
// events for 250ms; a smooth scroll to a deep page emits them well
// past that, so onScroll misread the animation as user input and
// settled on an intermediate page). Non-animated scrolls must say
// 'instant' explicitly; 'smooth' is only for explicit page turns.
const INSTANT = 'instant' as ScrollBehavior;
const scrollBehavior = (): ScrollBehavior => (reducedMotion() ? INSTANT : 'smooth');
const saveData = () =>
  typeof navigator !== 'undefined' &&
  !!(navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
const INTERACTIVE = 'button, a, select, input, textarea, [role="dialog"], [role="listbox"], [contenteditable]';

/* One page. Load/fail state is local so image loads don't re-render the
 * whole strip; the aspect-ratio reservation is never dropped pre-paint. */
const PageItem = memo(function PageItem(props: {
  index: number; total: number; src: string; mode: ReaderMode; sizing: ImageSizing; sizingClass: string;
  dir: 1 | -1; eager: boolean; ratio: number; seamless: boolean; registerRef: (i: number, el: HTMLDivElement | null) => void;
  onLoaded: (i: number, ratio: number) => void; onFailed: (i: number) => void;
}) {
  const { index, total, src, mode, sizing, sizingClass, dir, eager, ratio, seamless, registerRef, onLoaded, onFailed } = props;
  const [state, setState] = useState<'loading' | 'loaded' | 'failed'>('loading');
  const [ownRatio, setOwnRatio] = useState<number | null>(null);
  // Long-strip Image Size variants genuinely differ:
  //  Fit Width  — capped 56rem column, natural aspect.
  //  Fit Height — one viewport tall (width derived from aspect ratio,
  //               capped at 100% so narrow screens stay full-width).
  //  Original   — natural pixel width (capped at 100%) centred inside
  //               the same reserved aspect-ratio box Fit Width uses.
  //               The box NEVER resizes on load: shrinking it to
  //               fit-content when natural width < 56rem (typical
  //               desktop pages, and every manhwa page, which forces
  //               Original) shifted everything below up ~10-20% as
  //               lazy pages loaded above the viewport.
  const r = ownRatio ?? ratio;
  const stripStyle: React.CSSProperties =
    sizing === ImageSizing.fitHeight
      ? { aspectRatio: String(r), width: `min(100%, calc((100dvh - 1.5rem) * ${r}))` }
      : { aspectRatio: String(r), width: 'min(100%, 56rem)' };
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const [retried, setRetried] = useState(false);
  return (
    <div data-page-index={index} tabIndex={-1}
      ref={(el) => { wrapRef.current = el; registerRef(index, el); }}
      className={`page-wrap ${sizingClass}${seamless ? ' seamless' : mode === ReaderMode.longStrip && sizing === ImageSizing.original ? ' flex items-center justify-center' : ''}`}
      style={mode === ReaderMode.longStrip && !seamless ? stripStyle : undefined}>
      {retried && state === 'loading' && (
        <span role="status" className="sr-only">Reloading page {index + 1}…</span>
      )}
      {state === 'failed' ? (
        <div className="panel-surface bg-panelBackgroundColour p-6 text-center">
          <p className="regular">Page {index + 1} failed to load.</p>
          <button type="button" className="btn mt-2"
            onMouseDown={(e) => e.stopPropagation()} onTouchStart={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              // The button unmounts on retry: hand focus to the page
              // container (tabIndex -1) instead of dropping it to body.
              wrapRef.current?.focus({ preventScroll: true });
              setRetried(true); setState('loading');
            }}>Retry page</button>
        </div>
      ) : (
        <>
          <img src={src} alt={`Page ${index + 1} of ${total}`}
            loading={eager ? 'eager' : 'lazy'} decoding="async"
            fetchPriority={eager ? 'high' : 'auto'}
            className={`page-img ${mode === ReaderMode.singlePage
              ? 'w-full h-full object-contain'
              : seamless
                ? 'w-auto max-w-full h-auto block'
                : sizing === ImageSizing.original
                // Natural width centred in the reserved box (flex on
                // the wrap); max-h-full keeps it inside the box height
                // so load never changes layout height.
                ? 'w-auto max-w-full max-h-full h-auto block'
                : 'w-full h-auto block'} ${state === 'loaded' ? 'is-loaded' : ''}`}
            style={mode === ReaderMode.singlePage
              ? { animation: `${dir === 1 ? 'page-in-next' : 'page-in-prev'} var(--dur) var(--ease-out) both` } : undefined}
            onLoad={(e) => {
              const img = e.currentTarget;
              const r = img.naturalHeight ? img.naturalWidth / img.naturalHeight : ratio;
              setOwnRatio(r); setState('loaded'); onLoaded(index, r);
            }}
            onError={() => { setState('failed'); onFailed(index); }} />
          {!seamless && <span aria-hidden="true" className="page-num">{index + 1} / {total}</span>}
        </>
      )}
    </div>
  );
});

export default function Reader() {
  const params = useParams();
  const mangafile = params.mangafile || '';
  const chapterParam = Number(params.chapter);
  const pageParam = Number(params.page);
  const navigate = useNavigate();
  const [theme, setTheme] = useTheme();
  const [load, setLoad] = useState<LoadState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [settings, setSettings] = useState<ReaderSettings>(() => {
    const loaded = loadSettings();
    return typeof window !== 'undefined' && window.innerWidth < 768 ? { ...loaded, menuOpen: false } : loaded;
  });
  const [keyBindings, setKeyBindingsState] = useState<KeyBindings>(loadKeyBindings);
  const [page, setPage] = useState(0);
  const [flash, setFlash] = useState<{ side: 'left' | 'right'; key: number } | null>(null);
  const [dir, setDir] = useState<1 | -1>(1);
  const [announce, setAnnounce] = useState('');
  const [firstRatio, setFirstRatio] = useState(2 / 3);
  const [isSettled, setIsSettled] = useState(false);
  const pageRefs = useRef<(HTMLDivElement | null)[]>([]);
  const positioned = useRef(false);
  const settled = useRef(false);
  const moved = useRef(false);
  const userScrolled = useRef(false);
  const loadedSet = useRef<Set<number>>(new Set());
  const spyQuietUntil = useRef(0);
  const touchStart = useRef<{ x: number; y: number; t: number; multi: boolean } | null>(null);
  const mouseStart = useRef<{ x: number; y: number; t: number } | null>(null);
  const lastTouchNav = useRef(0);
  const pageRef = useRef(0);
  const navTimer = useRef<number | undefined>(undefined);
  const settleQuietTimer = useRef<number | undefined>(undefined);
  const settleMaxTimer = useRef<number | undefined>(undefined);
  const programmaticScrollUntil = useRef(0);
  const navToken = useRef(0);
  const startPage = useRef(0);
  const userModeChange = useRef(false);
  const userSizingChange = useRef(false);
  const announcedChapter = useRef('');
  const announceTimer = useRef<number | undefined>(undefined);
  const prevChapterToken = useRef(0);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const chapterKey = `${mangafile}/${chapterParam}`;
  const chapterKeyRef = useRef(chapterKey);
  chapterKeyRef.current = chapterKey;
  pageRef.current = page;

  const chapterIndex = Number.isInteger(chapterParam) ? chapterParam - 1 : -1;
  // Ready state is tagged with the route it was loaded for: after a
  // chapter/title navigation the previous chapter's data must never be
  // derived against the new params (progress, announce, page render)
  // in the render before the load effect runs.
  const ready = load.status === 'ready' && load.mangafile === mangafile && load.chapterIndex === chapterIndex
    ? load : null;
  const staleReady = load.status === 'ready' && !ready;
  const isManga = (ready?.metadata.type || 'manga') === 'manga';
  const mode = isManga ? settings.readerMode : ReaderMode.longStrip;
  const sizing = isManga ? settings.imageSizing : ImageSizing.original;

  const pageInvalid = !Number.isInteger(pageParam) || pageParam < 1;
  useEffect(() => {
    if (!isValidMangafile(mangafile) || chapterIndex < 0 || pageInvalid) {
      // Clear any ready state so Back to a valid page re-runs this effect
      // (pageInvalid flips) and recovers instead of sticking on 404.
      positioned.current = false; settled.current = false; setIsSettled(false);
      window.clearTimeout(navTimer.current);
      window.clearTimeout(settleQuietTimer.current);
      window.clearTimeout(settleMaxTimer.current);
      window.clearTimeout(announceTimer.current);
      navToken.current += 1;
      prevChapterToken.current += 1;
      setLoad({ status: 'notfound' }); return;
    }
    const ctrl = new AbortController();
    window.clearTimeout(navTimer.current);
    window.clearTimeout(settleQuietTimer.current);
    window.clearTimeout(settleMaxTimer.current);
    navToken.current += 1;
    prevChapterToken.current += 1; // a load supersedes any pending prev-chapter lookup
    positioned.current = false; settled.current = false; setIsSettled(false); moved.current = false;
    userScrolled.current = false; loadedSet.current = new Set();
    setLoad({ status: 'loading' });
    (async () => {
      try {
        const [metadata, chapters] = await Promise.all([getMetadata(mangafile, ctrl.signal), getChapters(mangafile, ctrl.signal)]);
        if (chapterIndex >= chapters.length) { if (!ctrl.signal.aborted) setLoad({ status: 'notfound' }); return; }
        const pages = await getPages(mangafile, chapters[chapterIndex].name, ctrl.signal);
        if (ctrl.signal.aborted) return;
        const start = Math.min(pageParam - 1, Math.max(pages.length - 1, 0));
        pageRef.current = start;
        startPage.current = start;
        setPage(start);
        setLoad({ status: 'ready', mangafile, chapterIndex, metadata, chapters, pages });
        // Correct an out-of-range page URL in place (no history entry).
        if (pageParam !== start + 1) {
          navigate(`/read/${mangafile}/${chapterIndex + 1}/${start + 1}`, { replace: true });
        }
      } catch (err) {
        if (ctrl.signal.aborted) return;
        setLoad(err instanceof HttpError && err.status === 404 ? { status: 'notfound' } : { status: 'error' });
      }
    })();
    return () => ctrl.abort();
    // pageParam intentionally excluded: page-only changes sync below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mangafile, chapterIndex, attempt, pageInvalid]);

  const scrollToPage = useCallback((index: number, behavior: ScrollBehavior = INSTANT) => {
    // Scroll events caused by this call must not count as user scrolls
    // for settle purposes.
    programmaticScrollUntil.current = Date.now() + (behavior === 'smooth' ? 900 : 250);
    pageRefs.current[index]?.scrollIntoView({ block: 'start', behavior });
  }, []);

  const clearSettleTimers = useCallback(() => {
    window.clearTimeout(settleQuietTimer.current);
    window.clearTimeout(settleMaxTimer.current);
  }, []);
  /* Explicit navigation wins over deep-link settling: cancel the settle
   * timers and mark settled (callers set their own spy-quiet window for
   * the scroll they are about to do). */
  const cancelSettle = useCallback(() => {
    clearSettleTimers();
    if (!settled.current) { settled.current = true; setIsSettled(true); }
  }, [clearSettleTimers]);
  /* A pending debounced syncPage navigate must never overwrite an
   * explicit navigation that happened after it was scheduled. */
  const invalidateSync = useCallback(() => {
    window.clearTimeout(navTimer.current);
    navToken.current += 1;
  }, []);

  /* Deep-link positioning with an attainable settle: we do NOT wait for
   * every page above the target (lazy images may never load). Settle
   * when the target page itself has loaded + a short quiet period, when
   * the user scrolls (any scroll: wheel/touch/scrollbar/keyboard, via
   * the scroll event), or after ~2.5s at the latest. */
  const settleNow = useCallback((opts: { recompute?: boolean } = {}) => {
    if (settled.current) return;
    settled.current = true; setIsSettled(true);
    clearSettleTimers();
    spyQuietUntil.current = 0;
    if (opts.recompute) {
      // Recompute the current page from the actual scroll position.
      const mid = window.innerHeight / 2;
      let current = -1;
      pageRefs.current.forEach((el, i) => {
        if (el && el.getBoundingClientRect().top <= mid) current = i;
      });
      if (current >= 0 && current !== pageRef.current) {
        pageRef.current = current;
        moved.current = current !== startPage.current;
        setPage(current);
        navigate(`/read/${mangafile}/${chapterIndex + 1}/${current + 1}`, { replace: true });
      }
    }
  }, [clearSettleTimers, mangafile, chapterIndex, navigate]);

  useEffect(() => {
    if (!ready || positioned.current) return;
    positioned.current = true;
    if (ready.pages.length === 0) { settleNow(); return; } // zero-page: immediate
    spyQuietUntil.current = Date.now() + 2600;
    programmaticScrollUntil.current = Date.now() + 300; // ignore restoration scroll
    const t = window.setTimeout(() => {
      // Keyboard/scrollbar input during the settle window wins: never
      // yank the scroll back to the deep-link target.
      if (!userScrolled.current && !settled.current) scrollToPage(pageRef.current);
    }, 50);
    settleMaxTimer.current = window.setTimeout(() => {
      if (!userScrolled.current) scrollToPage(pageRef.current);
      settleNow({ recompute: userScrolled.current });
    }, 2500);
    if (loadedSet.current.has(pageRef.current)) {
      settleQuietTimer.current = window.setTimeout(() => settleNow(), 350);
    }
    return () => { window.clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  /* User scroll settles immediately (scrollbar drags and keyboard
   * scrolling produce no wheel/touchmove, hence the scroll event;
   * programmatic scrolls are excluded by timestamp). */
  useEffect(() => {
    if (!ready) return;
    const onScroll = () => {
      if (settled.current || Date.now() < programmaticScrollUntil.current) return;
      userScrolled.current = true;
      settleNow({ recompute: true });
    };
    // Direct user input during a programmatic-scroll window still
    // counts as a user scroll (the scroll event itself is suppressed
    // by timestamp, so record it from the input events).
    const onUserInput = (e: Event) => {
      // Ctrl+wheel is pinch-zoom, multi-touch is pinch, and input aimed
      // at the menu/dialog/listbox is not page scrolling — none of
      // those may settle (and recompute the page) under the user.
      if (e instanceof WheelEvent && e.ctrlKey) return;
      if (e instanceof TouchEvent && e.touches.length > 1) return;
      const t = e.target as HTMLElement | null;
      if (t?.closest('#reader-menu, .menuWrapper, [role="dialog"], [role="listbox"]')) return;
      userScrolled.current = true; settleNow({ recompute: true });
    };
    const onKeyScroll = (e: KeyboardEvent) => {
      // Keyboard scrolling (no wheel/touchmove fires): settle as user
      // input. Arrows are page-turn shortcuts handled elsewhere.
      if (!['PageDown', 'PageUp', 'Home', 'End', ' '].includes(e.key)) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      if (e.key === ' ' && t?.closest(INTERACTIVE)) return; // space activates the control, not a scroll
      onUserInput(e);
    };
    const onScrollbarPointer = (e: PointerEvent) => {
      // Pointer down in the scrollbar gutter (outside the client area)
      // is a scrollbar drag: user input even before any scroll event.
      if (e.clientX > document.documentElement.clientWidth) onUserInput(e);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('wheel', onUserInput, { passive: true });
    window.addEventListener('touchmove', onUserInput, { passive: true });
    window.addEventListener('keydown', onKeyScroll);
    window.addEventListener('pointerdown', onScrollbarPointer, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('wheel', onUserInput);
      window.removeEventListener('touchmove', onUserInput);
      window.removeEventListener('keydown', onKeyScroll);
      window.removeEventListener('pointerdown', onScrollbarPointer);
    };
  }, [ready, settleNow]);

  const scheduleQuietSettle = useCallback(() => {
    window.clearTimeout(settleQuietTimer.current);
    settleQuietTimer.current = window.setTimeout(() => {
      if (!userScrolled.current) scrollToPage(pageRef.current);
      settleNow({ recompute: userScrolled.current });
    }, 350);
  }, [scrollToPage, settleNow]);
  const onPageFailed = useCallback((index: number) => {
    loadedSet.current.add(index); // resolved for settle purposes
    if (!settled.current && index === pageRef.current) scheduleQuietSettle();
  }, [scheduleQuietSettle]);
  const onPageLoaded = useCallback((index: number, ratio: number) => {
    loadedSet.current.add(index);
    if (index === 0) setFirstRatio((r) => (Math.abs(r - ratio) > 0.01 ? ratio : r));
    if (settled.current) return;
    if (index === pageRef.current) {
      // Target loaded: settle after a short quiet period (reset by
      // further loads above that shift layout).
      scheduleQuietSettle();
    } else if (index < pageRef.current && !userScrolled.current) {
      scrollToPage(pageRef.current); // keep target aligned while waiting
      if (loadedSet.current.has(pageRef.current)) scheduleQuietSettle();
    }
  }, [scrollToPage, scheduleQuietSettle]);

  /* Progress: never save before settling, and opening a chapter must not
   * regress saved progress — only forward movement, or any movement the
   * user actually made. */
  useEffect(() => {
    if (!ready || !isSettled) return;
    const existing = resolveProgress(loadProgress()[mangafile], ready.chapters);
    const forward = !existing || chapterIndex > existing.chapter ||
      (chapterIndex === existing.chapter && page >= existing.page);
    if (forward || moved.current) {
      saveProgress(mangafile, chapterIndex, page, {
        chapterName: ready.chapters[chapterIndex]?.name,
        pages: ready.pages.length,
      });
    }
  }, [ready, mangafile, chapterIndex, page, isSettled]);

  const announcePage = useCallback((index: number, total: number, chapterLabel?: string) => {
    window.clearTimeout(announceTimer.current);
    announceTimer.current = window.setTimeout(() => {
      setAnnounce(`${chapterLabel ? `Chapter ${chapterLabel}, ` : ''}page ${index + 1} of ${total}`);
    }, 500);
  }, []);
  /* Announce chapter changes (not the initial chapter). */
  useEffect(() => {
    if (!ready) return;
    const label = ready.chapters[chapterIndex]?.label ?? String(chapterIndex + 1);
    const key = `${mangafile}/${chapterIndex}`;
    if (announcedChapter.current && announcedChapter.current !== key) {
      announcePage(pageRef.current, ready.pages.length, label);
    }
    announcedChapter.current = key;
  }, [ready, mangafile, chapterIndex, announcePage]);

  const syncPage = useCallback((current: number) => {
    if (current < 0 || current === pageRef.current) return;
    pageRef.current = current;
    moved.current = current !== startPage.current;
    setPage(current);
    window.clearTimeout(navTimer.current);
    const token = navToken.current;
    const key = chapterKeyRef.current;
    navTimer.current = window.setTimeout(() => {
      // A chapter/title change since scheduling invalidates this navigate.
      if (token !== navToken.current || chapterKeyRef.current !== key) return;
      navigate(`/read/${mangafile}/${chapterIndex + 1}/${current + 1}`, { replace: true });
    }, 300);
  }, [mangafile, chapterIndex, navigate]);

  const updateSettings = useCallback((patch: Partial<ReaderSettings>) => {
    if (patch.readerMode) userModeChange.current = true;
    if (patch.imageSizing) userSizingChange.current = true;
    if (patch.colourTheme) setTheme(patch.colourTheme);
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      safeSet(StorageKey.carrotSettings, JSON.stringify(next));
      return next;
    });
  }, [setTheme]);

  /* Scroll-spy (long-strip). */
  useEffect(() => {
    if (!ready || mode !== ReaderMode.longStrip) return;
    const io = new IntersectionObserver((entries) => {
      if (!positioned.current || !settled.current || Date.now() < spyQuietUntil.current) return;
      for (const e of entries) {
        if (e.isIntersecting) syncPage(Number((e.target as HTMLElement).dataset.pageIndex));
      }
    }, { rootMargin: '-45% 0px -45% 0px', threshold: 0 });
    pageRefs.current.forEach((el) => { if (el) io.observe(el); });
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        if (!settled.current) return;
        if (Date.now() < spyQuietUntil.current) return;
        const mid = window.innerHeight / 2;
        let current = -1;
        pageRefs.current.forEach((el, i) => {
          if (el && el.getBoundingClientRect().top <= mid) current = i;
        });
        syncPage(current);
      });
    };
    const onUserScroll = () => { userScrolled.current = true; }; // moved only on actual page change
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('wheel', onUserScroll, { passive: true });
    window.addEventListener('touchmove', onUserScroll, { passive: true });
    return () => {
      io.disconnect();
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('wheel', onUserScroll);
      window.removeEventListener('touchmove', onUserScroll);
      cancelAnimationFrame(raf);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, mode, syncPage]);

  /* Mode switch: restore position after render, re-arm the spy. */
  const prevMode = useRef(mode);
  useEffect(() => {
    if (prevMode.current === mode) return;
    prevMode.current = mode;
    // Loading->ready flip (e.g. manhwa forced long-strip) is not a user
    // mode change: it must not force-settle deep-link positioning.
    if (!userModeChange.current) return;
    userModeChange.current = false;
    if (!ready) return;
    spyQuietUntil.current = Date.now() + 800;
    clearSettleTimers();
    settled.current = true; setIsSettled(true);
    const t = window.setTimeout(() => {
      if (mode === ReaderMode.longStrip) scrollToPage(pageRef.current);
      else window.scrollTo({ top: 0, behavior: INSTANT });
    }, 60);
    return () => window.clearTimeout(t);
  }, [mode, ready, scrollToPage, clearSettleTimers]);

  /* Image Size switch: every page box changes height, so scrollY
   * alone lands on a different page (and the spy then syncs
   * page/URL/progress to wherever it landed). Mirror the mode-switch
   * restore: re-align to the current page after render, spy-quiet. */
  const prevSizing = useRef(sizing);
  useEffect(() => {
    if (prevSizing.current === sizing) return;
    prevSizing.current = sizing;
    // Loading->ready flip (manhwa forced Original) is not a user
    // sizing change: it must not force-settle deep-link positioning.
    if (!userSizingChange.current) return;
    userSizingChange.current = false;
    if (!ready) return;
    spyQuietUntil.current = Date.now() + 800;
    clearSettleTimers();
    settled.current = true; setIsSettled(true);
    const t = window.setTimeout(() => {
      if (mode === ReaderMode.longStrip) scrollToPage(pageRef.current);
      else window.scrollTo({ top: 0, behavior: INSTANT });
    }, 60);
    return () => window.clearTimeout(t);
  }, [sizing, mode, ready, scrollToPage, clearSettleTimers]);

  /* Resize/orientation: page box heights scale with viewport width,
   * so the same position loss happens without a settings change.
   * Width-change only (mobile URL-bar show/hide changes height on
   * scroll and must never yank the reader), debounced, and only once
   * settled — deep-link positioning owns the scroll before that. */
  useEffect(() => {
    if (!ready || mode !== ReaderMode.longStrip) return;
    let lastWidth = window.innerWidth;
    let t: number | undefined;
    const onResize = () => {
      if (window.innerWidth === lastWidth) return;
      lastWidth = window.innerWidth;
      window.clearTimeout(t);
      t = window.setTimeout(() => {
        if (!settled.current || !positioned.current) return;
        spyQuietUntil.current = Date.now() + 800;
        scrollToPage(pageRef.current);
      }, 200);
    };
    window.addEventListener('resize', onResize);
    return () => { window.removeEventListener('resize', onResize); window.clearTimeout(t); };
  }, [ready, mode, scrollToPage]);

  /* Page-only URL change while mounted (back/forward, pasted link). */
  useEffect(() => {
    // Not gated on isSettled: an explicit page URL change pre-settle is
    // explicit navigation and must win over deep-link positioning.
    if (!ready) return;
    if (!Number.isInteger(pageParam) || pageParam < 1) return;
    const target = Math.min(pageParam - 1, Math.max(ready.pages.length - 1, 0));
    if (pageParam !== target + 1) {
      navigate(`/read/${mangafile}/${chapterIndex + 1}/${target + 1}`, { replace: true });
    }
    if (target !== pageRef.current) {
      prevChapterToken.current += 1;
      invalidateSync();
      cancelSettle();
      pageRef.current = target;
      startPage.current = target;
      moved.current = false;
      setPage(target);
      if (mode === ReaderMode.longStrip) {
        spyQuietUntil.current = Date.now() + 800;
        scrollToPage(target);
      } else {
        window.scrollTo({ top: 0, behavior: INSTANT });
      }
    }
  }, [pageParam, ready, isSettled, mode, scrollToPage, navigate, mangafile, chapterIndex, invalidateSync, cancelSettle]);

  const goChapter = useCallback((index: number, targetPage = 1) => {
    prevChapterToken.current += 1; // explicit nav supersedes pending prev-chapter lookup
    invalidateSync();
    cancelSettle();
    navigate(`/read/${mangafile}/${index + 1}/${targetPage}`);
  }, [mangafile, navigate, invalidateSync, cancelSettle]);

  const updatePage = useCallback((next: number, scroll = true) => {
    if (!ready || next < 0 || next >= ready.pages.length) return;
    prevChapterToken.current += 1;
    invalidateSync();
    cancelSettle();
    moved.current = next !== startPage.current;
    pageRef.current = next;
    setPage(next);
    announcePage(next, ready.pages.length, ready.chapters[chapterIndex]?.label);
    navigate(`/read/${mangafile}/${chapterIndex + 1}/${next + 1}`, { replace: true });
    if (scroll && mode === ReaderMode.longStrip) {
      spyQuietUntil.current = Date.now() + 800;
      requestAnimationFrame(() => scrollToPage(next, scrollBehavior()));
    } else if (scroll) {
      window.scrollTo({ top: 0, behavior: INSTANT }); // single-page turn: top
    }
  }, [ready, mangafile, chapterIndex, navigate, mode, scrollToPage, announcePage, invalidateSync, cancelSettle]);

  const nextChapter = useCallback(() => {
    if (ready && chapterIndex + 1 < ready.chapters.length) goChapter(chapterIndex + 1, 1);
  }, [ready, chapterIndex, goChapter]);

  const previousChapter = useCallback(async (toLastPage = false) => {
    if (!ready || chapterIndex <= 0) return;
    if (!toLastPage) { goChapter(chapterIndex - 1, 1); return; }
    const token = ++prevChapterToken.current;
    const key = chapterKeyRef.current;
    try {
      const prev = await getPages(mangafile, ready.chapters[chapterIndex - 1].name);
      if (!mounted.current || token !== prevChapterToken.current || chapterKeyRef.current !== key) return;
      goChapter(chapterIndex - 1, Math.max(prev.length, 1));
    } catch {
      if (!mounted.current || token !== prevChapterToken.current || chapterKeyRef.current !== key) return;
      goChapter(chapterIndex - 1, 1);
    }
  }, [ready, chapterIndex, goChapter, mangafile]);

  // Long-strip click/hotkey turns scroll ~85% of a viewport, NOT to the
  // next page top: manhwa slices are thousands of px tall, so a page-top
  // jump skips most of the chapter. Only at the very bottom does a turn
  // advance the chapter. Menu page buttons keep true page jumps.
  const nextPage = useCallback((scrollStep = false) => {
    setDir(1);
    if (!ready) return;
    if (ready.pages.length === 0) { if (settings.autoLoadChapter) nextChapter(); return; }
    if (mode === ReaderMode.longStrip && scrollStep) {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      if (window.scrollY >= max - 4) { if (settings.autoLoadChapter) nextChapter(); return; }
      cancelSettle();
      userScrolled.current = true;
      window.scrollBy({ top: window.innerHeight * 0.85, behavior: scrollBehavior() });
      return;
    }
    if (page + 1 < ready.pages.length) updatePage(page + 1);
    else if (settings.autoLoadChapter) nextChapter();
  }, [ready, page, mode, settings.autoLoadChapter, updatePage, nextChapter, cancelSettle]);

  const previousPage = useCallback((scrollStep = false) => {
    setDir(-1);
    if (!ready) return;
    if (ready.pages.length === 0) { if (settings.autoLoadChapter) void previousChapter(true); return; }
    if (mode === ReaderMode.longStrip && scrollStep) {
      if (window.scrollY <= 4) { if (settings.autoLoadChapter) void previousChapter(true); return; }
      cancelSettle();
      userScrolled.current = true;
      window.scrollBy({ top: -window.innerHeight * 0.85, behavior: scrollBehavior() });
      return;
    }
    if (page > 0) updatePage(page - 1);
    else if (settings.autoLoadChapter) void previousChapter(true);
  }, [ready, page, mode, settings.autoLoadChapter, updatePage, previousChapter, cancelSettle]);

  /* Preload neighbours (single-page) + next chapter near the end. */
  useEffect(() => {
    if (!ready || saveData()) return;
    const preload = (src: string) => { const img = new Image(); img.src = src; };
    if (mode === ReaderMode.singlePage) {
      [page + 1, page - 1].forEach((i) => {
        if (ready.pages[i] && ready.chapters[chapterIndex]) preload(pageImageUrl(mangafile, ready.chapters[chapterIndex].name, ready.pages[i].name));
      });
    }
    if (page >= ready.pages.length - 3 && chapterIndex + 1 < ready.chapters.length) {
      const next = ready.chapters[chapterIndex + 1];
      getPages(mangafile, next.name).then((pages) => {
        pages.slice(0, 2).forEach((p) => preload(pageImageUrl(mangafile, next.name, p.name)));
      }).catch(() => { /* prefetch only */ });
    }
  }, [ready, page, mode, mangafile, chapterIndex]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      if (document.querySelector('[role="dialog"], [role="listbox"]')) return;
      if (t?.closest('[role="listbox"], [role="option"], [role="dialog"]')) return;
      if (e.key === ' ') return; // space activates controls / scrolls; never a shortcut
      const interactive = !!t?.closest('button, a, [role="button"], [role="listbox"], [role="option"]');
      const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      // Arrows must not hijack focused controls (buttons, listbox, links).
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        if (interactive) return;
        e.preventDefault();
        if (e.key === 'ArrowLeft') previousPage(true); else nextPage(true);
      }
      else if (!interactive && keyBindings.previousPage && key === keyBindings.previousPage) { e.preventDefault(); previousPage(true); }
      else if (!interactive && keyBindings.nextPage && key === keyBindings.nextPage) { e.preventDefault(); nextPage(true); }
      else if (!interactive && keyBindings.previousChapter && key === keyBindings.previousChapter) void previousChapter();
      else if (!interactive && keyBindings.nextChapter && key === keyBindings.nextChapter) nextChapter();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [keyBindings, previousPage, nextPage, previousChapter, nextChapter]);

  const setKeyBindings = useCallback((patch: Partial<KeyBindings>) => {
    setKeyBindingsState((prev) => {
      const next = { ...prev, ...patch };
      safeSet(StorageKey.carrotKeyBindings, JSON.stringify(next));
      return next;
    });
  }, []);

  useEffect(() => () => {
    window.clearTimeout(navTimer.current);
    window.clearTimeout(announceTimer.current);
    window.clearTimeout(settleQuietTimer.current);
    window.clearTimeout(settleMaxTimer.current);
  }, []);
  const registerRef = useCallback((i: number, el: HTMLDivElement | null) => {
    pageRefs.current[i] = el;
  }, []);

  if (load.status === 'notfound') return <NotFound />;
  if (load.status === 'error') return <ErrorState message="Could not load this chapter. The files server may be unreachable." onRetry={() => { clearRequestCache(); setAttempt((a) => a + 1); }} />;

  const metadata = ready?.metadata;
  const chapters = ready?.chapters || [];
  const pages = ready?.pages || [];
  const sizingClass = sizing === ImageSizing.fitHeight ? 'FitHeight' : sizing === ImageSizing.fitWidth ? 'FitWidth' : '';
  const atEnd = ready && (pages.length === 0 || page >= pages.length - 1);
  const showEndCard = ready && (mode === ReaderMode.longStrip || atEnd);

  const turn = (clientX: number) => {
    const left = clientX < window.innerWidth / 2;
    setFlash({ side: left ? 'left' : 'right', key: Date.now() });
    if (left) previousPage(true); else nextPage(true);
  };

  return (
    <div>
      <Helmet>
        <title>{metadata?.title ? `${metadata.title} chapter ${chapters[chapterIndex]?.label ?? chapterIndex + 1} | KaratsubaScans` : 'Reader | KaratsubaScans'}</title>
        <meta name="robots" content="noindex, follow" />
      </Helmet>
      <h1 className="sr-only">
        {metadata?.title || 'Manga'} — chapter {chapters[chapterIndex]?.label ?? chapterIndex + 1}
        {pages.length ? `, page ${page + 1} of ${pages.length}` : ''}
      </h1>
      <p role="status" aria-live="polite" className="sr-only">{announce}</p>
      <MangaControl
        mangaName={metadata?.title || 'Manga'} mangafile={mangafile} mangaType={metadata?.type}
        readerSettings={{ ...settings, colourTheme: theme }} updateReaderSettings={updateSettings}
        keyBindings={keyBindings} setKeyBindings={setKeyBindings}
        chapter={chapterIndex} chapters={chapters}
        nextChapter={nextChapter} previousChapter={() => void previousChapter()}
        updateChapter={(n) => goChapter(n, 1)}
        page={page} pages={pages}
        nextPage={() => nextPage()} previousPage={() => previousPage()}
        updatePage={(n) => updatePage(n)}
      />
      <div className={`mangaimage-container ${mode === ReaderMode.longStrip ? 'is-strip' : 'is-single'}${!isManga ? ' is-seamless' : ''}`}
        aria-busy={load.status === 'loading' || staleReady} key={chapterIndex}
        onMouseDown={(e) => {
          if (e.button !== 0) return;
          mouseStart.current = { x: e.clientX, y: e.clientY, t: Date.now() };
        }}
        onMouseUp={(e) => {
          const start = mouseStart.current;
          mouseStart.current = null;
          if (!start || Date.now() - lastTouchNav.current < 700) return;
          // Drags / text selection must not turn the page.
          if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > 8) return;
          if ((e.target as HTMLElement).closest(INTERACTIVE)) return;
          if (window.getSelection()?.toString()) return;
          turn(e.clientX);
        }}
        onTouchStart={(e) => {
          touchStart.current = {
            x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now(),
            multi: e.touches.length > 1,
          };
        }}
        onTouchMove={(e) => {
          if (touchStart.current && e.touches.length > 1) touchStart.current.multi = true;
        }}
        onTouchEnd={(e) => {
          const start = touchStart.current;
          touchStart.current = null;
          if (!start || start.multi || e.touches.length > 0) return; // pinch etc.
          const dx = e.changedTouches[0].clientX - start.x;
          const dy = e.changedTouches[0].clientY - start.y;
          if ((e.target as HTMLElement).closest(INTERACTIVE)) return;
          if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) {
            // Swipe turns pages in single-page mode; in long-strip it is a
            // no-op so vertical scrolling is never hijacked.
            if (mode === ReaderMode.singlePage) {
              lastTouchNav.current = Date.now();
              if (dx < 0) nextPage(); else previousPage();
            }
          } else if (Math.abs(dx) < 12 && Math.abs(dy) < 12 && Date.now() - start.t < 350) {
            lastTouchNav.current = Date.now();
            turn(e.changedTouches[0].clientX);
          }
        }}>
        {(load.status === 'loading' || staleReady) && (
          <div className="flex w-full flex-col items-center gap-4 p-6" role="status" aria-label="Loading chapter">
            <div className="skeleton aspect-[2/3] w-[min(92vw,34rem)]" />
            <p className="subtitle">Loading chapter…</p>
          </div>
        )}
        {ready && pages.length === 0 && <p className="regular p-6">This chapter has no pages.</p>}
        {ready && pages.map((p, ind) => {
          if (mode === ReaderMode.singlePage && ind !== page) return null;
          return (
            <PageItem key={`${chapterIndex}-${p.name}`} index={ind} total={pages.length}
              src={pageImageUrl(mangafile, chapters[chapterIndex]?.name ?? '', p.name)}
              mode={mode} sizing={sizing} sizingClass={sizingClass} dir={dir}
              eager={Math.abs(ind - page) <= 1} ratio={firstRatio} seamless={!isManga}
              registerRef={registerRef} onLoaded={onPageLoaded} onFailed={onPageFailed} />
          );
        })}
        {showEndCard && (
          <div className="end-card panel-surface"
            onMouseDown={(e) => e.stopPropagation()} onTouchStart={(e) => e.stopPropagation()}>
            <p className="eyebrow">End of chapter {chapters[chapterIndex]?.label}</p>
            <p className="pt-1 text-lg font-bold">{metadata?.title}</p>
            <div className="flex flex-wrap justify-center gap-3 pt-4">
              {chapterIndex > 0 && <button type="button" className="btn" onClick={() => void previousChapter()}>← Previous chapter</button>}
              <Link className="btn" to={`/manga/${mangafile}/`}>All chapters</Link>
              {chapterIndex + 1 < chapters.length
                ? <button type="button" className="btn btn-accent" onClick={nextChapter}>Next chapter →</button>
                : <span className="chip">You are all caught up</span>}
            </div>
          </div>
        )}
      </div>
      {flash && (
        <div key={flash.key} aria-hidden="true" className="tap-flash"
          style={{ [flash.side]: 0, background: `linear-gradient(to ${flash.side === 'left' ? 'right' : 'left'}, color-mix(in srgb, var(--accent) 55%, transparent), transparent)` } as React.CSSProperties} />
      )}
      {ready && pages.length > 0 && (
        <div className="reader-progress" role="progressbar" aria-valuenow={page + 1} aria-valuemin={1}
          aria-valuemax={pages.length} aria-label={`Page ${page + 1} of ${pages.length}`}>
          <div style={{ width: `${((page + 1) / pages.length) * 100}%` }} />
        </div>
      )}
    </div>
  );
}
