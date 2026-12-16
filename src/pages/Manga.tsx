import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useNavigationType, useParams } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { Metadata, Chapter } from 'types/reader.types';
import { getMetadata, getChapters, HttpError, isValidMangafile, clearRequestCache } from 'utils/requests';
import { PLACEHOLDER_IMG } from 'config';
import ErrorState from 'components/ErrorState';
import Reveal from 'components/Reveal';
import NotFound from './NotFound';
import { progressFraction, resolveProgress } from 'utils/storage';
import useProgress from 'hooks/useProgress';

type State = { status: 'loading' } | { status: 'notfound' } | { status: 'error' }
  | { status: 'ready'; metadata: Metadata; chapters: Chapter[]; degraded?: string };

/* Per-route scroll memory. On POP (back/forward) with a cold data cache
 * the browser restores scroll against the short loading skeleton and
 * clamps it to ~0; recording the position per route and re-applying it
 * once the chapter grid has rendered makes restoration land. */
const scrollMemory = new Map<string, number>();
function rememberedScroll(pathname: string): number | undefined {
  const mem = scrollMemory.get(pathname);
  if (mem !== undefined) return mem;
  try {
    const raw = sessionStorage.getItem(`carrot-scroll:${pathname}`);
    return raw === null ? undefined : Number(raw);
  } catch { return undefined; }
}
function rememberScroll(pathname: string, y: number) {
  scrollMemory.set(pathname, y);
  try { sessionStorage.setItem(`carrot-scroll:${pathname}`, String(Math.round(y))); } catch { /* optional */ }
}
export default function Manga() {
  const { mangafile = '' } = useParams();
  const [state, setState] = useState<State>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [desc, setDesc] = useState(false);
  const [jump, setJump] = useState('');
  const [showFullDesc, setShowFullDesc] = useState(false);
  const [jumpError, setJumpError] = useState('');
  const [descClamped, setDescClamped] = useState(false);
  const descRef = useRef<HTMLParagraphElement>(null);
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const navigationType = useNavigationType();
  const progressMap = useProgress();
  const restoredFor = useRef<string | null>(null);
  // Expand control whenever the synopsis is actually clamped
  // (measured overflow, re-checked on resize), not by char count.
  useLayoutEffect(() => {
    const el = descRef.current;
    if (!el || showFullDesc) return;
    const measure = () => setDescClamped(el.scrollHeight > el.clientHeight + 1);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [state, showFullDesc]);
  useEffect(() => { setShowFullDesc(false); }, [mangafile]);
  // Record scroll for this route, but only once real content is up:
  // recording against the loading skeleton would overwrite the saved
  // position with the browser's clamped restoration value.
  useEffect(() => {
    if (state.status !== 'ready') return;
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => rememberScroll(pathname, window.scrollY));
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      cancelAnimationFrame(raf);
      rememberScroll(pathname, window.scrollY);
    };
  }, [state.status, pathname]);
  // POP restoration once ready (cold cache: content arrives after the
  // browser already tried and clamped). Retry briefly while images /
  // grid settle to full height; any user input cancels.
  useLayoutEffect(() => {
    if (state.status !== 'ready' || navigationType !== 'POP') return;
    if (restoredFor.current === pathname) return;
    const target = rememberedScroll(pathname);
    if (target === undefined || target <= 0) { restoredFor.current = pathname; return; }
    restoredFor.current = pathname;
    let cancelled = false;
    const cancel = () => { cancelled = true; };
    window.addEventListener('wheel', cancel, { passive: true, once: true });
    window.addEventListener('touchmove', cancel, { passive: true, once: true });
    window.addEventListener('keydown', cancel, { once: true });
    const apply = () => {
      if (cancelled) return;
      if (Math.abs(window.scrollY - target) > 2) {
        window.scrollTo({ top: target, left: 0, behavior: 'instant' as ScrollBehavior });
      }
    };
    apply();
    const raf = requestAnimationFrame(apply);
    const t = window.setTimeout(apply, 350);
    return () => {
      cancelAnimationFrame(raf); window.clearTimeout(t);
      window.removeEventListener('wheel', cancel);
      window.removeEventListener('touchmove', cancel);
      window.removeEventListener('keydown', cancel);
    };
  }, [state.status, navigationType, pathname]);
  // Remove prerendered JSON-LD once mounted; Helmet emits the live copy.
  useEffect(() => { document.getElementById('ld-comicseries')?.remove(); }, []);
  useEffect(() => {
    if (!isValidMangafile(mangafile)) { setState({ status: 'notfound' }); return; }
    const ctrl = new AbortController();
    setState({ status: 'loading' });
    (async () => {
      // Metadata and chapters fail independently: metadata-404 with
      // chapters present renders a placeholder title; chapters-404 with
      // metadata present renders the title with a no-chapters state.
      // NotFound only when both are missing.
      const [meta, chaps] = await Promise.allSettled([
        getMetadata(mangafile, ctrl.signal), getChapters(mangafile, ctrl.signal),
      ]);
      if (ctrl.signal.aborted) return;
      const is404 = (r: PromiseSettledResult<unknown>) =>
        r.status === 'rejected' && r.reason instanceof HttpError && r.reason.status === 404;
      if (meta.status === 'rejected' && chaps.status === 'rejected') {
        setState(is404(meta) && is404(chaps) ? { status: 'notfound' } : { status: 'error' });
        return;
      }
      const metadata: Metadata = meta.status === 'fulfilled' ? meta.value : {
        title: mangafile.replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
        cover_image: PLACEHOLDER_IMG, type: 'manga',
        description: 'Details for this title could not be loaded.',
      };
      const chapters = chaps.status === 'fulfilled' ? chaps.value : [];
      const degraded = meta.status === 'rejected'
        ? 'Title details could not be loaded — showing a placeholder.'
        : chaps.status === 'rejected'
          ? 'The chapter list could not be loaded.'
          : undefined;
      setState({ status: 'ready', metadata, chapters, degraded });
    })();
    return () => ctrl.abort();
  }, [mangafile, attempt]);
  const chapters = useMemo(() => state.status === 'ready'
    ? state.chapters.map((c, i) => ({ ...c, index: i })).sort((a, b) => desc ? b.index - a.index : a.index - b.index)
    : [], [state, desc]);
  if (state.status === 'notfound') return <NotFound />;
  if (state.status === 'error') return (
    <>
      <Helmet>
        <title>Manga | KaratsubaScans</title>
        <link rel="canonical" href={`https://karatsubascans.com/manga/${mangafile}/`} />
        <meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1" />
      </Helmet>
      <ErrorState message="Could not load this title. The files server may be unreachable." onRetry={() => { clearRequestCache(); setAttempt((a) => a + 1); }} />
    </>
  );
  const rawProgress = progressMap[mangafile];
  const cover = state.status === 'ready' ? (state.metadata.cover_image || PLACEHOLDER_IMG) : PLACEHOLDER_IMG;
  // og:image / JSON-LD image must be absolute; placeholder is root-relative.
  const coverAbsolute = cover.startsWith('/') ? `https://karatsubascans.com${cover}` : cover;
  const total = state.status === 'ready' ? state.chapters.length : 0;
  // Clamp saved progress to the chapters that exist now.
  const progress = state.status === 'ready'
    ? resolveProgress(rawProgress, state.chapters) : undefined;
  const pct = progress && total ? Math.round(progressFraction(progress, total) * 100) : 0;
  const jumpIdx = state.status === 'ready' && jump
    ? state.chapters.findIndex((c) => Number(c.label) === Number(jump)) : -1;
  return (
    <div className="mx-auto w-full max-w-6xl px-4 sm:px-6 text-textOnBackground">
      <Helmet>
        <title>{state.status === 'ready' ? `Read ${state.metadata.title} online | KaratsubaScans` : 'Manga | KaratsubaScans'}</title>
        <link rel="canonical" href={`https://karatsubascans.com/manga/${mangafile}/`} />
        <meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1" />
        {state.status === 'ready' && <>
          <meta name="description" content={(state.metadata.description || `Read ${state.metadata.title} chapters online free at KaratsubaScans.`).replace(/\s+/g, ' ').slice(0, 155)} />
          <meta property="og:type" content="book" />
          <meta property="og:title" content={`Read ${state.metadata.title} online | KaratsubaScans`} />
          <meta property="og:url" content={`https://karatsubascans.com/manga/${mangafile}/`} />
          <meta property="og:image" content={coverAbsolute} />
          <meta property="og:image:alt" content={`${state.metadata.title} cover`} />
          <meta property="og:site_name" content="KaratsubaScans" />
          <meta property="og:locale" content="en_US" />
          <meta property="og:description" content={(state.metadata.description || `Read ${state.metadata.title} chapters online free at KaratsubaScans.`).replace(/\s+/g, ' ').slice(0, 155)} />
          <meta name="twitter:card" content="summary_large_image" />
          <meta name="twitter:description" content={(state.metadata.description || `Read ${state.metadata.title} chapters online free at KaratsubaScans.`).replace(/\s+/g, ' ').slice(0, 155)} />
          <meta name="twitter:image:alt" content={`${state.metadata.title} cover`} />
          <meta name="twitter:title" content={`Read ${state.metadata.title} online | KaratsubaScans`} />
          <meta name="twitter:image" content={coverAbsolute} />
          <script type="application/ld+json">{JSON.stringify({
            '@context': 'https://schema.org', '@type': 'ComicSeries',
            name: state.metadata.title, description: state.metadata.description || '',
            image: coverAbsolute, url: `https://karatsubascans.com/manga/${mangafile}/`,
            numberOfEpisodes: total,
            ...(state.metadata.author ? { author: { '@type': 'Person', name: state.metadata.author } } : {}),
            publisher: { '@type': 'Organization', name: 'KaratsubaScans', url: 'https://karatsubascans.com' },
            // Escape '<' so a title/description containing '</script>'
            // can never break out of the JSON-LD block.
          }).replace(/</g, '\\u003c')}</script>
        </>}
      </Helmet>
      <div className="nav-spacer" />
      <Link to="/" className="link-underline mt-4 inline-flex min-h-11 items-center gap-1 font-semibold">
        <span aria-hidden="true">←</span> Library
      </Link>
      {state.status === 'loading' ? (
        <div aria-busy="true" className="pt-2">
          <span role="status" className="sr-only">Loading title…</span>
          <div aria-hidden="true" className="skeleton h-64 sm:h-72" />
          <div aria-hidden="true" className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 pt-6">
            {Array.from({ length: 8 }).map((_, i) => <div key={i} className="skeleton h-14" style={{ animationDelay: `${i * 60}ms` }} />)}
          </div>
        </div>
      ) : (
        <>
          {state.degraded && (
            <div role="alert" className="panel-surface mt-3 flex flex-wrap items-center gap-3 rounded-card bg-panelBackgroundColour px-4 py-2"
              style={{ border: '1px solid var(--hairline)' }}>
              <p className="regular text-sm">{state.degraded}</p>
              <button type="button" className="btn ml-auto"
                onClick={() => {
                  // Banner unmounts and the loading skeleton swaps in:
                  // focus the persistent <main>, not <body>.
                  document.getElementById('main')?.focus({ preventScroll: true });
                  clearRequestCache(); setAttempt((a) => a + 1);
                }}>Retry</button>
            </div>
          )}
          {/* Hero with blurred cover backdrop */}
          <section className="panel-surface relative mt-2 overflow-hidden rounded-cardlg" style={{ boxShadow: 'var(--shadow-lg)' }}>
            <img src={cover} alt="" aria-hidden="true" referrerPolicy="no-referrer"
              onError={(e) => { e.currentTarget.style.display = 'none'; }}
              className="absolute inset-0 h-full w-full scale-110 object-cover"
              style={{ filter: 'blur(28px) saturate(1.3)', opacity: 0.35 }} />
            <div aria-hidden="true" className="absolute inset-0"
              style={{ background: 'linear-gradient(100deg, color-mix(in srgb, var(--panelBackgroundColour) 96%, transparent) 30%, color-mix(in srgb, var(--panelBackgroundColour) 94%, transparent))' }} />
            <div className="relative grid grid-cols-[7rem_1fr] gap-x-4 gap-y-3 p-4 sm:grid-cols-[13rem_1fr] sm:gap-x-6 sm:p-8">
              <img src={cover} alt={`${state.metadata.title} cover`}
                loading="eager" decoding="async" referrerPolicy="no-referrer" width={288} height={432}
                className="row-span-2 w-28 rounded-card object-cover aspect-[2/3] sm:w-52"
                style={{ boxShadow: 'var(--shadow-lg)', animation: 'pop-in var(--dur-slow) var(--ease-spring) both' }}
                onError={(e) => { if (e.currentTarget.src !== window.location.origin + PLACEHOLDER_IMG) e.currentTarget.src = PLACEHOLDER_IMG; }} />
              <div className="panel-surface min-w-0 flex-1 rounded-card bg-panelBackgroundColour p-3 sm:p-4" style={{ animation: 'rise-in var(--dur-slow) var(--ease-out) 80ms both' }}>
                <p className="eyebrow">{state.metadata.group || 'KaratsubaScans'}{state.metadata.type ? ` · ${state.metadata.type}` : ''}</p>
                <h1 className="heading mt-1" style={{ fontSize: 'clamp(1.45rem, 4vw, 2.5rem)' }}>{state.metadata.title}</h1>
                {state.metadata.author && <p className="subtitle pt-1">by {state.metadata.author}</p>}
                <div className="flex flex-wrap gap-1.5 pt-3">
                  <span className="chip">{total} chapter{total === 1 ? '' : 's'}</span>
                  {total > 0 && <span className="chip">Latest: ch. {state.chapters[total - 1].label}</span>}
                  {progress && <span className="chip">Progress: {pct}%</span>}
                </div>
              </div>
              <div className="panel-surface col-span-2 min-w-0 rounded-card bg-panelBackgroundColour p-3 sm:col-span-1 sm:col-start-2 sm:p-4">
                <p ref={descRef} id="synopsis" className={`regular max-w-2xl ${showFullDesc ? '' : 'clamp-4'}`}>{state.metadata.description || 'No description available.'}</p>
                {(descClamped || showFullDesc) && (
                  <button type="button" className="link-underline min-h-11 font-semibold text-sm" aria-expanded={showFullDesc} aria-controls="synopsis"
                    onClick={() => setShowFullDesc((v) => !v)}>{showFullDesc ? 'Show less' : 'Read more'}</button>
                )}
                {progress && (
                  <div className="mt-4 h-2 max-w-md overflow-hidden rounded-full" style={{ background: 'color-mix(in srgb, var(--textOnPanel) 15%, transparent)' }}
                    role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Reading progress">
                    <div className="h-full rounded-full" style={{ width: `${pct}%`, background: 'linear-gradient(90deg, #fbbf24, var(--accent-strong))', transition: 'width 700ms var(--ease-out)' }} />
                  </div>
                )}
                <div className="flex flex-col gap-2.5 pt-4 sm:flex-row sm:flex-wrap">
                  {progress ? (
                    <Link className="btn btn-accent w-full sm:w-auto" to={`/read/${mangafile}/${progress.chapter + 1}/${progress.page + 1}`}>
                      Continue ch. {state.chapters[progress.chapter]?.label ?? progress.chapter + 1} · p. {progress.page + 1}
                    </Link>
                  ) : total > 0 && (
                    <Link className="btn btn-accent w-full sm:w-auto" to={`/read/${mangafile}/1/1`}>Start reading</Link>
                  )}
                  {total > 0 && (
                    <Link className="btn w-full sm:w-auto" to={`/read/${mangafile}/${total}/1`}>Latest chapter</Link>
                  )}
                </div>
              </div>
            </div>
          </section>

          {/* Sticky chapter toolbar */}
          <div className="chapter-toolbar glass sticky z-20 -mx-2 mt-8 flex flex-wrap items-center gap-3 rounded-card px-4 py-2"
            style={{ top: 'calc(3.5rem + env(safe-area-inset-top))', boxShadow: 'var(--shadow-md)', border: '1px solid var(--hairline)' }}>
            <h2 className="text-base font-bold sm:text-lg">Chapters <span className="text-muted">({total})</span></h2>
            <button type="button" className="btn" aria-pressed={desc} onClick={() => setDesc((d) => !d)}>
              <span aria-hidden="true" className="inline-block transition-transform duration-300 ease-spring" style={{ transform: desc ? 'rotate(180deg)' : 'none' }}>↓</span>
              {desc ? 'Newest first' : 'Oldest first'}
            </button>
            <form className="ml-auto flex min-w-0 flex-1 items-center justify-end gap-2 sm:flex-none"
              onSubmit={(e) => {
                e.preventDefault();
                if (jumpIdx >= 0) { setJumpError(''); navigate(`/read/${mangafile}/${jumpIdx + 1}/1`); }
                else setJumpError(jump ? `No chapter ${jump} in this title.` : 'Enter a chapter number.');
              }}>
              <label className="hidden text-sm text-muted sm:block" htmlFor="jump">Jump to chapter</label>
              <input id="jump" aria-label="Jump to chapter" inputMode="decimal" pattern="[0-9]*\.?[0-9]*" placeholder="Ch. #"
                aria-describedby={jumpError ? 'jump-error' : undefined} aria-invalid={jumpError ? true : undefined}
                className="dropdown w-[4.5rem] min-w-0 sm:w-24" value={jump}
                onChange={(e) => { setJump(e.currentTarget.value); setJumpError(''); }} />
              <button type="submit" className="btn btn-accent">Go</button>
            </form>
            {jumpError && <p id="jump-error" role="alert" className="w-full text-right text-sm font-semibold">{jumpError}</p>}
          </div>

          <div className="grid grid-cols-2 gap-3 pt-4 sm:grid-cols-3 lg:grid-cols-4" key={desc ? 'desc' : 'asc'}>
            {chapters.map((c, i) => {
              const read = !!progress && c.index < progress.chapter;
              const current = !!progress && c.index === progress.chapter;
              return (
                <Reveal key={c.name} delay={Math.min(i, 29) * 18}>
                  <Link to={`/read/${mangafile}/${c.index + 1}/1`}
                    aria-current={current ? 'true' : undefined}
                    className="chapter-link panel-surface group flex min-h-14 items-center gap-3 rounded-card bg-panelBackgroundColour px-4 py-2"
                    style={{
                      border: `1px solid ${current ? 'var(--accent)' : 'var(--hairline)'}`,
                      boxShadow: current ? 'var(--shadow-accent)' : 'var(--shadow-sm)',
                      transition: 'transform var(--dur-fast) var(--ease-spring), box-shadow var(--dur) var(--ease-out)',
                    }}
                    onMouseEnter={(e) => { e.currentTarget.style.transform = 'translateY(-3px) translateX(2px)'; }}
                    onMouseLeave={(e) => { e.currentTarget.style.transform = ''; }}>
                    <span aria-hidden="true" className="flex h-9 min-w-9 flex-none items-center justify-center rounded-full px-1 text-xs font-extrabold"
                      style={current
                        ? { background: 'var(--accent)', color: 'var(--accent-ink)' }
                        : { background: 'var(--textOnPanel)', color: 'var(--panelBackgroundColour)' }}>
                      {read ? '✓' : c.label}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-[15px] font-semibold">Chapter {c.label}</span>
                      <span className={`block text-xs font-semibold ${current ? 'accent-text' : 'text-muted'}`}>
                        {current ? `Reading · page ${progress.page + 1}` : read ? 'Read' : 'Unread'}
                      </span>
                    </span>
                    <span aria-hidden="true" className="ml-auto opacity-0 transition-all duration-200 group-hover:translate-x-1 group-hover:opacity-100 group-focus-visible:opacity-100">→</span>
                  </Link>
                </Reveal>
              );
            })}
          </div>
          {total === 0 && <p className="regular py-10 text-center">No chapters yet.</p>}
        </>
      )}
    </div>
  );
}
