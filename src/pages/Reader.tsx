import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { InView } from 'react-intersection-observer';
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
  const [settings, setSettings] = useState<ReaderSettings>(loadSettings);
  const [keyBindings, setKeyBindingsState] = useState<KeyBindings>(loadKeyBindings);
  const [page, setPage] = useState(0);
  const [failedPages, setFailedPages] = useState<Set<number>>(new Set());
  const pageRefs = useRef<(HTMLDivElement | null)[]>([]);
  const positioned = useRef(false);
  const touchX = useRef<number | null>(null);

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
      pageRefs.current[page]?.scrollIntoView({ block: 'start' });
      positioned.current = true;
    }, 50);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  useEffect(() => {
    if (ready) saveProgress(mangafile, chapterIndex, page);
  }, [ready, mangafile, chapterIndex, page]);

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
    if (!ready || ready.pages.length === 0) return;
    if (page + 1 < ready.pages.length) {
      if (mode === ReaderMode.longStrip && clicked) scrollByPage(1);
      else updatePage(page + 1);
    } else if (settings.autoLoadChapter) nextChapter();
  }, [ready, page, mode, settings.autoLoadChapter, updatePage, nextChapter]);
  const previousPage = useCallback((clicked = false) => {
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
      <Helmet><title>{metadata?.title || 'Manga'} | Carrot Reader</title></Helmet>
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
      <div className="mangaimage-container" aria-busy={load.status === 'loading'}
        onMouseDown={(e) => { if (e.button === 0) (e.clientX < window.innerWidth / 2 ? previousPage(true) : nextPage(true)); }}
        onTouchStart={(e) => { touchX.current = e.touches[0].clientX; }}
        onTouchEnd={(e) => {
          if (touchX.current === null) return;
          const dx = e.changedTouches[0].clientX - touchX.current;
          touchX.current = null;
          if (Math.abs(dx) > 60) (dx < 0 ? nextPage() : previousPage());
        }}>
        {load.status === 'loading' && <p className="regular p-6" role="status">Loading chapter…</p>}
        {ready && pages.length === 0 && <p className="regular p-6">This chapter has no pages.</p>}
        {ready && pages.map((p, ind) => {
          const hidden = mode === ReaderMode.singlePage && ind !== page;
          if (hidden) return null;
          return (
            <InView as="div" key={p.name} threshold={0.5}
              ref={(el: unknown) => { pageRefs.current[ind] = el as HTMLDivElement | null; }}
              onChange={(inView) => {
                if (inView && positioned.current && mode === ReaderMode.longStrip && ind !== page) {
                  setPage(ind);
                  navigate(`/read/${mangafile}/${chapterIndex + 1}/${ind + 1}`, { replace: true });
                }
              }}
              className={sizingClass}>
              {failedPages.has(ind) ? (
                <div className="p-6 text-center">
                  <p className="regular">Page {ind + 1} failed to load.</p>
                  <button type="button" className="min-h-11 px-4 rounded bg-panelBackgroundColour mt-2"
                    onClick={(e) => { e.stopPropagation(); setFailedPages((s) => { const n = new Set(s); n.delete(ind); return n; }); }}>Retry page</button>
                </div>
              ) : (
                <img src={pageImageUrl(mangafile, chapters[chapterIndex].name, p.name)}
                  alt={`Page ${ind + 1}`}
                  loading={ind <= page + 1 ? 'eager' : 'lazy'} decoding="async"
                  fetchPriority={ind === page ? 'high' : 'auto'}
                  className="w-full h-full object-contain"
                  onError={() => setFailedPages((s) => new Set(s).add(ind))} />
              )}
            </InView>
          );
        })}
      </div>
    </div>
  );
}
