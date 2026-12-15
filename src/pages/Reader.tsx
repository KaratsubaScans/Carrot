import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useNavigate, useParams } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import MangaControl from 'components/MangaControl';
import ErrorState from 'components/ErrorState';
import NotFound from './NotFound';
import 'pages/Reader.css';
import { ReaderSettings, KeyBindings, ReaderMode, ImageSizing, Page, Chapter, Metadata, StorageKey } from 'types/reader.types';
import { getPages, getChapters, getMetadata, pageImageUrl, HttpError, isValidMangafile } from 'utils/requests';
import { loadSettings, loadKeyBindings, safeSet, saveProgress } from 'utils/storage';
import { applyTheme } from 'hooks/useTheme';

type LoadState = { status: 'loading' } | { status: 'notfound' } | { status: 'error' }
  | { status: 'ready'; metadata: Metadata; chapters: Chapter[]; pages: Page[] };

export default function Reader() {
  const params = useParams();
  const mangafile = params.mangafile || '';
  const chapterParam = Number(params.chapter);
  const pageParam = Number(params.page);
  const navigate = useNavigate();
  const [load, setLoad] = useState<LoadState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [settings, setSettings] = useState<ReaderSettings>(() => {
    const loaded = loadSettings();
    // Start with the menu closed on phones: it would cover most of the page.
    // (Initial state only — the stored preference is not overwritten.)
    return typeof window !== 'undefined' && window.innerWidth < 768 ? { ...loaded, menuOpen: false } : loaded;
  });
  const [keyBindings, setKeyBindingsState] = useState<KeyBindings>(loadKeyBindings);
  const [page, setPage] = useState(0);
  const [failedPages, setFailedPages] = useState<Set<number>>(new Set());
  const [loadedPages, setLoadedPages] = useState<Set<number>>(new Set());
  const [flash, setFlash] = useState<{ side: 'left' | 'right'; key: number } | null>(null);
  const [barVisible, setBarVisible] = useState(true);
  const [dir, setDir] = useState<1 | -1>(1);
  const barTimer = useRef<number | undefined>(undefined);
  const pokeBar = useCallback(() => {
    setBarVisible(true);
    window.clearTimeout(barTimer.current);
    barTimer.current = window.setTimeout(() => setBarVisible(false), 2800);
  }, []);
  useEffect(() => { pokeBar(); return () => window.clearTimeout(barTimer.current); }, [pokeBar]);
  const pageRefs = useRef<(HTMLDivElement | null)[]>([]);
  const positioned = useRef(false);
  const spyQuietUntil = useRef(0);
  const touchX = useRef<number | null>(null);
  const touchStart = useRef<{ x: number; y: number; t: number } | null>(null);
  const lastTouchNav = useRef(0);
  const menuOpenedAt = useRef(0);
  const pageRef = useRef(0);
  pageRef.current = page;

  const chapterIndex = Number.isInteger(chapterParam) ? chapterParam - 1 : -1;

  useEffect(() => { applyTheme(settings.colourTheme); }, [settings.colourTheme]);

  useEffect(() => {
    if (!isValidMangafile(mangafile) || chapterIndex < 0 || !Number.isInteger(pageParam) || pageParam < 1) {
      setLoad({ status: 'notfound' }); return;
    }
    const ctrl = new AbortController();
    positioned.current = false;
    setLoad({ status: 'loading' });
    setFailedPages(new Set());
    setLoadedPages(new Set());
    (async () => {
      try {
        const [metadata, chapters] = await Promise.all([getMetadata(mangafile, ctrl.signal), getChapters(mangafile, ctrl.signal)]);
        if (chapterIndex >= chapters.length) { if (!ctrl.signal.aborted) setLoad({ status: 'notfound' }); return; }
        const pages = await getPages(mangafile, chapters[chapterIndex].name, ctrl.signal);
        if (ctrl.signal.aborted) return;
        setPage(Math.min(pageParam - 1, Math.max(pages.length - 1, 0)));
        setLoad({ status: 'ready', metadata, chapters, pages });
      } catch (err) {
        if (ctrl.signal.aborted) return;
        setLoad(err instanceof HttpError && err.status === 404 ? { status: 'notfound' } : { status: 'error' });
      }
    })();
    return () => ctrl.abort();
    // pageParam intentionally excluded: page changes within a chapter don't refetch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mangafile, chapterIndex, attempt]);

  const ready = load.status === 'ready' ? load : null;
  const isManga = ready?.metadata.type === 'manga';
  const mode = isManga ? settings.readerMode : ReaderMode.longStrip;
  const sizing = isManga ? settings.imageSizing : ImageSizing.original;

  // Initial scroll to the deep-linked page once images exist.
  useEffect(() => {
    if (!ready || positioned.current) return;
    const t = window.setTimeout(() => {
      positioned.current = true;
      // Don't let the spy fight the initial (smooth) scroll to a deep link.
      spyQuietUntil.current = Date.now() + 800;
      pageRefs.current[page]?.scrollIntoView({ block: 'start' });
    }, 50);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  useEffect(() => {
    if (ready) saveProgress(mangafile, chapterIndex, page);
  }, [ready, mangafile, chapterIndex, page]);

  // Scroll-spy (long-strip): a single IntersectionObserver with a centre
  // band over the page elements, plus an rAF scroll fallback for fast
  // scrolls / the end card. NOTE: page elements are plain divs — the old
  // code passed a ref to react-intersection-observer's <InView> class
  // component, so the ref received the component instance, scrollIntoView
  // threw, `positioned` stayed false, and page state never advanced.
  const syncPage = useCallback((current: number) => {
    if (current < 0 || current === pageRef.current) return;
    pageRef.current = current;
    setPage(current);
    navigate(`/read/${mangafile}/${chapterIndex + 1}/${current + 1}`, { replace: true });
  }, [mangafile, chapterIndex, navigate]);

  useEffect(() => {
    if (!ready || mode !== ReaderMode.longStrip) return;
    const io = new IntersectionObserver((entries) => {
      if (!positioned.current || Date.now() < spyQuietUntil.current) return;
      for (const e of entries) {
        if (e.isIntersecting) syncPage(Number((e.target as HTMLElement).dataset.pageIndex));
      }
    }, { rootMargin: '-45% 0px -45% 0px', threshold: 0 });
    pageRefs.current.forEach((el) => { if (el) io.observe(el); });
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        if (!positioned.current || Date.now() < spyQuietUntil.current) return;
        const mid = window.innerHeight / 2;
        let current = -1;
        pageRefs.current.forEach((el, i) => {
          if (el && el.getBoundingClientRect().top <= mid) current = i;
        });
        syncPage(current);
        // Auto-hide the menu once the reader is actually scrolling
        // (not in the first moments after opening it).
        if (settings.menuOpen && window.scrollY > 160 && Date.now() - menuOpenedAt.current > 1200) {
          updateSettings({ menuOpen: false });
        }
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => { io.disconnect(); window.removeEventListener('scroll', onScroll); cancelAnimationFrame(raf); };
    // updateSettings/settings.menuOpen read fresh via closure re-subscribe
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, mode, syncPage, settings.menuOpen]);

  useEffect(() => { if (settings.menuOpen) menuOpenedAt.current = Date.now(); }, [settings.menuOpen]);

  const goChapter = useCallback((index: number, targetPage = 1) => {
    navigate(`/read/${mangafile}/${index + 1}/${targetPage}`);
  }, [mangafile, navigate]);

  const updatePage = useCallback((next: number, scroll = true) => {
    if (!ready || next < 0 || next >= ready.pages.length) return;
    setPage(next);
    navigate(`/read/${mangafile}/${chapterIndex + 1}/${next + 1}`, { replace: true });
    if (scroll) pageRefs.current[next]?.scrollIntoView({ block: 'start' });
  }, [ready, mangafile, chapterIndex, navigate]);

  const nextChapter = useCallback(() => {
    if (ready && chapterIndex + 1 < ready.chapters.length) goChapter(chapterIndex + 1, 1);
  }, [ready, chapterIndex, goChapter]);
  const previousChapter = useCallback(async (toLastPage = false) => {
    if (!ready || chapterIndex <= 0) return;
    if (!toLastPage) { goChapter(chapterIndex - 1, 1); return; }
    try {
      const prev = await getPages(mangafile, ready.chapters[chapterIndex - 1].name);
      goChapter(chapterIndex - 1, Math.max(prev.length, 1));
    } catch { goChapter(chapterIndex - 1, 1); }
  }, [ready, chapterIndex, goChapter, mangafile]);

  const scrollByPage = (dir: 1 | -1) => window.scrollBy({ top: dir * window.innerHeight * 0.8, behavior: 'smooth' });
  const nextPage = useCallback((clicked = false) => {
    setDir(1);
    if (!ready || ready.pages.length === 0) return;
    if (page + 1 < ready.pages.length) {
      if (mode === ReaderMode.longStrip && clicked) scrollByPage(1);
      else updatePage(page + 1);
    } else if (settings.autoLoadChapter) nextChapter();
  }, [ready, page, mode, settings.autoLoadChapter, updatePage, nextChapter]);
  const previousPage = useCallback((clicked = false) => {
    setDir(-1);
    if (!ready || ready.pages.length === 0) return;
    if (page > 0) {
      if (mode === ReaderMode.longStrip && clicked) scrollByPage(-1);
      else updatePage(page - 1);
    } else if (settings.autoLoadChapter) void previousChapter(true);
  }, [ready, page, mode, settings.autoLoadChapter, updatePage, previousChapter]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      if (document.querySelector('[role="dialog"]')) return;
      const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      if (key === keyBindings.previousPage || key === 'ArrowLeft') { e.preventDefault(); previousPage(); }
      else if (key === keyBindings.nextPage || key === 'ArrowRight') { e.preventDefault(); nextPage(); }
      else if (key === keyBindings.previousChapter) void previousChapter();
      else if (key === keyBindings.nextChapter) nextChapter();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [keyBindings, previousPage, nextPage, previousChapter, nextChapter]);

  const updateSettings = useCallback((patch: Partial<ReaderSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      safeSet(StorageKey.carrotSettings, JSON.stringify(next));
      if (patch.colourTheme) safeSet(StorageKey.carrotTheme, patch.colourTheme);
      return next;
    });
  }, []);
  const setKeyBindings = useCallback((patch: Partial<KeyBindings>) => {
    setKeyBindingsState((prev) => {
      const next = { ...prev, ...patch };
      safeSet(StorageKey.carrotKeyBindings, JSON.stringify(next));
      return next;
    });
  }, []);

  if (load.status === 'notfound') return <NotFound />;
  if (load.status === 'error') return <ErrorState message="Could not load this chapter. The files server may be unreachable." onRetry={() => setAttempt((a) => a + 1)} />;

  const metadata = ready?.metadata;
  const chapters = ready?.chapters || [];
  const pages = ready?.pages || [];
  const sizingClass = sizing === ImageSizing.fitHeight ? 'FitHeight' : sizing === ImageSizing.fitWidth ? 'FitWidth' : '';

  return (
    <div>
      <Helmet>
        <title>{metadata?.title ? `${metadata.title} chapter ${chapters[chapterIndex]?.label ?? chapterIndex + 1} | KaratsubaScans` : 'Reader | KaratsubaScans'}</title>
        <meta name="robots" content="noindex, follow" />
      </Helmet>
      <MangaControl
        mangaName={metadata?.title || 'Manga'} mangafile={mangafile} mangaType={metadata?.type}
        readerSettings={settings} updateReaderSettings={updateSettings}
        keyBindings={keyBindings} setKeyBindings={setKeyBindings}
        chapter={chapterIndex} chapters={chapters}
        nextChapter={nextChapter} previousChapter={() => void previousChapter()}
        updateChapter={(n) => goChapter(n, 1)}
        page={page} pages={pages}
        nextPage={() => nextPage()} previousPage={() => previousPage()}
        updatePage={(n) => updatePage(n)}
      />
      <div className="mangaimage-container" aria-busy={load.status === 'loading'} key={chapterIndex}
        onMouseMove={pokeBar}
        onMouseDown={(e) => {
          if (e.button !== 0 || Date.now() - lastTouchNav.current < 700) return;
          const left = e.clientX < window.innerWidth / 2;
          setFlash({ side: left ? 'left' : 'right', key: Date.now() });
          if (left) previousPage(true); else nextPage(true);
        }}
        onTouchStart={(e) => {
          touchX.current = e.touches[0].clientX;
          touchStart.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now() };
          pokeBar();
        }}
        onTouchEnd={(e) => {
          const start = touchStart.current;
          touchStart.current = null; touchX.current = null;
          if (!start) return;
          const dx = e.changedTouches[0].clientX - start.x;
          const dy = e.changedTouches[0].clientY - start.y;
          if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy)) {
            lastTouchNav.current = Date.now();
            (dx < 0 ? nextPage() : previousPage());
          } else if (Math.abs(dx) < 12 && Math.abs(dy) < 12 && Date.now() - start.t < 350
            && !(e.target as HTMLElement).closest('button, a, select, input')) {
            // Tap left/right half to turn, like the mouse handler.
            lastTouchNav.current = Date.now();
            const left = e.changedTouches[0].clientX < window.innerWidth / 2;
            setFlash({ side: left ? 'left' : 'right', key: Date.now() });
            if (left) previousPage(true); else nextPage(true);
          }
        }}>
        {load.status === 'loading' && (
          <div className="flex w-full flex-col items-center gap-4 p-6" role="status" aria-label="Loading chapter">
            <div className="skeleton aspect-[2/3] w-[min(92vw,34rem)]" />
            <p className="subtitle">Loading chapter…</p>
          </div>
        )}
        {ready && pages.length === 0 && <p className="regular p-6">This chapter has no pages.</p>}
        {ready && pages.map((p, ind) => {
          const hidden = mode === ReaderMode.singlePage && ind !== page;
          if (hidden) return null;
          return (
            <div key={p.name} data-page-index={ind}
              ref={(el) => { pageRefs.current[ind] = el; }}
              className={`page-wrap ${sizingClass}`}
              style={mode === ReaderMode.longStrip && !loadedPages.has(ind) && !failedPages.has(ind)
                ? { minHeight: '70dvh', width: 'min(100%, 56rem)' } : undefined}>
              {failedPages.has(ind) ? (
                <div className="p-6 text-center">
                  <p className="regular">Page {ind + 1} failed to load.</p>
                  <button type="button" className="min-h-11 px-4 rounded bg-panelBackgroundColour mt-2"
                    onClick={(e) => { e.stopPropagation(); setFailedPages((s) => { const n = new Set(s); n.delete(ind); return n; }); }}>Retry page</button>
                </div>
              ) : (
                <>
                  <img key={`${chapterIndex}-${ind}`} src={pageImageUrl(mangafile, chapters[chapterIndex].name, p.name)}
                    alt={`Page ${ind + 1}`}
                    loading={ind <= page + 1 ? 'eager' : 'lazy'} decoding="async"
                    fetchPriority={ind === page ? 'high' : 'auto'}
                    className={`page-img w-full h-full object-contain ${loadedPages.has(ind) ? 'is-loaded' : ''}`}
                    style={mode === ReaderMode.singlePage ? { animation: `${dir === 1 ? 'page-in-next' : 'page-in-prev'} var(--dur) var(--ease-out) both` } : undefined}
                    onLoad={() => setLoadedPages((s) => new Set(s).add(ind))}
                    onError={() => setFailedPages((s) => new Set(s).add(ind))} />
                  {mode === ReaderMode.longStrip && (
                    <span aria-hidden="true" className="page-num">{ind + 1} / {pages.length}</span>
                  )}
                </>
              )}
            </div>
          );
        })}
        {ready && pages.length > 0 && mode === ReaderMode.longStrip && (
          <div className="end-card" onMouseDown={(e) => e.stopPropagation()}>
            <p className="eyebrow">End of chapter {chapters[chapterIndex]?.label}</p>
            <p className="pt-1 text-lg font-bold">{metadata?.title}</p>
            <div className="flex flex-wrap justify-center gap-3 pt-4">
              {chapterIndex > 0 && <button type="button" className="btn" onClick={() => void previousChapter()}>← Previous chapter</button>}
              <Link className="btn" to={`/manga/${mangafile}`}>All chapters</Link>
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
        <>
          <div className="reader-progress" role="progressbar" aria-valuenow={page + 1} aria-valuemin={1}
            aria-valuemax={pages.length} aria-label={`Page ${page + 1} of ${pages.length}`}>
            <div style={{ width: `${((page + 1) / pages.length) * 100}%` }} />
          </div>
          <div className={`reader-bar glass ${barVisible && !settings.menuOpen ? 'is-visible' : ''}`}
            onMouseDown={(e) => e.stopPropagation()} onTouchStart={(e) => e.stopPropagation()}>
            <button type="button" className="icon-btn" aria-label="Previous page" onClick={() => previousPage()}>‹</button>
            <span className="min-w-14 sm:min-w-20 text-center text-[15px] font-bold tabular-nums whitespace-nowrap" aria-live="polite">
              {page + 1} <span className="opacity-60">/ {pages.length}</span>
            </span>
            <button type="button" className="icon-btn" aria-label="Next page" onClick={() => nextPage()}>›</button>
            <span className="hidden sm:block h-6 w-px" style={{ background: 'var(--hairline)' }} aria-hidden="true" />
            <span className="hidden sm:block subtitle">Ch. {chapters[chapterIndex]?.label}</span>
            {chapterIndex + 1 < chapters.length && (
              <button type="button" className="btn btn-accent flex-none px-3 sm:px-4" onClick={nextChapter}>Next ch. →</button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
