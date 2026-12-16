import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import ErrorState from 'components/ErrorState';
import Reveal from 'components/Reveal';
import { Title } from 'types/home.types';
import { getTitleNames, getMetadata, getChapters, clearRequestCache } from 'utils/requests';
import { PLACEHOLDER_IMG } from 'config';
import { progressFraction, resolveProgress } from 'utils/storage';
import useProgress from 'hooks/useProgress';
import Logo from 'assets/logo/logo.svg';

type Card = Title & { chapters: number; latest: string; labels: string[]; names: string[]; degraded?: boolean };
type State = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; groups: [string, Card[]][]; degraded: number };
type Sort = 'title' | 'recent' | 'chapters';

export default function Home() {
  const [state, setState] = useState<State>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [sort, setSort] = useState<Sort>('title');
  const [query, setQuery] = useState('');
  const progress = useProgress();
  const load = useCallback(async (signal: AbortSignal) => {
    setState({ status: 'loading' });
    try {
      const names = await getTitleNames(signal);
      const results = await Promise.all(names.map(async (name) => {
        const [meta, chaps] = await Promise.allSettled([
          getMetadata(name, signal), getChapters(name, signal),
        ]);
        const chs = chaps.status === 'fulfilled' ? chaps.value : [];
        const base = {
          mangafile: name, chapters: chs.length,
          latest: chs.length ? chs[chs.length - 1].label : '',
          labels: chs.map((c) => c.label), names: chs.map((c) => c.name),
        };
        if (meta.status === 'fulfilled') {
          return {
            card: {
              ...base, title: meta.value.title,
              image: meta.value.cover_image || PLACEHOLDER_IMG,
              group: meta.value.group || 'Other',
              degraded: chaps.status === 'rejected',
            } as Card,
            metaOk: true, chapOk: chaps.status === 'fulfilled',
          };
        }
        // Metadata failure: placeholder card (marked degraded) so the
        // title stays reachable — but only while some titles succeed.
        return {
          card: {
            ...base,
            title: name.replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
            image: PLACEHOLDER_IMG, group: 'Other', degraded: true,
          } as Card,
          metaOk: false, chapOk: chaps.status === 'fulfilled',
        };
      }));
      // All-fail is an error state, not a library of placeholders: if no
      // title produced metadata AND no chapter listing loaded, the files
      // server is effectively down.
      if (names.length && results.every((r) => !r.metaOk && !r.chapOk)) {
        throw new Error('all titles failed to load');
      }
      const byGroup = new Map<string, Card[]>();
      for (const r of results) {
        const arr = byGroup.get(r.card.group) || [];
        arr.push(r.card); byGroup.set(r.card.group, arr);
      }
      const degraded = results.filter((r) => r.card.degraded).length;
      const groups = [...byGroup.entries()]
        .sort((a, b) => (a[0] === 'Other' ? 1 : b[0] === 'Other' ? -1 : a[0].localeCompare(b[0]))) as [string, Card[]][];
      if (!signal.aborted) setState({ status: 'ready', groups, degraded });
    } catch {
      if (!signal.aborted) setState({ status: 'error', message: 'Could not load the title list. The files server may be unreachable.' });
    }
  }, []);
  useEffect(() => {
    const ctrl = new AbortController();
    void load(ctrl.signal);
    return () => ctrl.abort();
  }, [load, attempt]);

  const groups = useMemo(() => {
    if (state.status !== 'ready') return [];
    const by = (a: Card, b: Card) =>
      sort === 'chapters' ? b.chapters - a.chapters
      : sort === 'recent' ? (progress[b.mangafile]?.updatedAt || 0) - (progress[a.mangafile]?.updatedAt || 0)
      : a.title.localeCompare(b.title);
    const norm = (v: string) => v.toLowerCase().normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '').replace(/['’‘`´]/g, '');
    const q = norm(query.trim());
    return state.groups
      .map(([g, ts]) => [g, ts.filter((t) => !q || norm(t.title).includes(q) || norm(t.mangafile.replace(/[_-]+/g, ' ')).includes(q)).sort(by)] as [string, Card[]])
      .filter(([, ts]) => ts.length > 0);
  }, [state, sort, progress, query]);

  if (state.status === 'error') return <ErrorState message={state.message} onRetry={() => { clearRequestCache(); setAttempt((a) => a + 1); }} />;
  const total = state.status === 'ready' ? state.groups.reduce((n, [, ts]) => n + ts.length, 0) : 0;
  const reading = state.status === 'ready'
    ? state.groups.flatMap(([, ts]) => ts).filter((t) => {
        const p = resolveProgress(progress[t.mangafile], t.names.map((name) => ({ name })));
        if (!p || t.chapters === 0) return false;
        const finished = p.chapter >= t.chapters - 1 && !!p.pages && p.page >= p.pages - 1;
        return !finished;
      }).length
    : 0;
  const totalChapters = state.status === 'ready' ? state.groups.reduce((n, [, ts]) => n + ts.reduce((m, t) => m + t.chapters, 0), 0) : 0;
  return (
    <div className="mx-auto w-full max-w-6xl px-4 sm:px-6 text-textOnBackground">
      <Helmet>
        <title>KaratsubaScans — Read Manga Online | Carrot Reader</title>
        <meta name="description" content="KaratsubaScans scanlations, free to read online in the Carrot manga reader. Girl's Last Tour, Mob Psycho 100 and more translated manga." />
        <link rel="canonical" href="https://karatsubascans.com/" />
        <meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1" />
        <meta property="og:site_name" content="KaratsubaScans" />
        <meta property="og:title" content="KaratsubaScans — Read Manga Online" />
        <meta property="og:type" content="website" />
        <meta property="og:url" content="https://karatsubascans.com/" />
        <meta property="og:locale" content="en_US" />
        <meta property="og:description" content="Free scanlated manga chapters in the Carrot reader — Girl's Last Tour, Mob Psycho 100 and more." />
        <meta property="og:image" content="https://karatsubascans.com/og.jpg" />
        <meta property="og:image:alt" content="Carrot, the KaratsubaScans manga reader" />
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:title" content="KaratsubaScans — Read Manga Online" />
        <meta name="twitter:description" content="Free scanlated manga chapters in the Carrot reader." />
        <meta name="twitter:image" content="https://karatsubascans.com/og.jpg" />
        <meta name="twitter:image:alt" content="Carrot, the KaratsubaScans manga reader" />
      </Helmet>
      <div className="nav-spacer" />
      {/* Hero */}
      <section className="panel-surface relative overflow-hidden rounded-cardlg mt-4 sm:mt-6 px-5 py-6 sm:px-10 sm:py-9"
        style={{ background: 'linear-gradient(120deg, color-mix(in srgb, var(--accent) 3%, var(--panelBackgroundColour)), var(--panelBackgroundColour) 60%)', boxShadow: 'var(--shadow-md)' }}>
        <p className="eyebrow">KaratsubaScans</p>
        <h1 className="heading mt-1" style={{ fontSize: 'clamp(1.65rem, 4.5vw, 2.6rem)' }}>
          Read your favourite<br />manga with ease<span style={{ color: 'var(--accent-text-on-panel)' }}>.</span>
        </h1>
        <p className="regular mt-2 max-w-xl text-muted">
          {state.status === 'ready'
            ? `${total} title${total === 1 ? '' : 's'} in the library${reading ? ` · ${reading} in progress` : ''}. Pick up right where you left off.`
            : 'Loading the library…'}
        </p>
        {state.status === 'ready' && (
          <div className="relative z-10 flex flex-wrap gap-2 pt-5" aria-label="Library statistics">
            <span className="chip">{total} title{total === 1 ? '' : 's'}</span>
            <span className="chip">{totalChapters} chapters</span>
            {reading > 0 && <span className="chip">{reading} in progress</span>}
          </div>
        )}
      </section>

      <div className="flex flex-wrap items-center gap-3 pt-7 pb-2">
        <h2 className="title">Library</h2>
        <label className="sr-only" htmlFor="search">Search titles</label>
        <input id="search" type="search" placeholder="Search titles…" value={query}
          onChange={(e) => setQuery(e.currentTarget.value)}
          className="dropdown order-3 w-full sm:order-none sm:ml-2 sm:w-52" style={{ paddingRight: '0.75rem' }} />
        <div className="ml-auto flex max-w-full flex-wrap items-center gap-2" role="group" aria-label="Sort titles">
          {([['title', 'A–Z'], ['recent', 'Recently read'], ['chapters', 'Most chapters']] as [Sort, string][]).map(([v, label]) => (
            <button key={v} type="button" aria-pressed={sort === v} onClick={() => setSort(v)}
              className={`btn flex-none px-3 sm:px-4 ${sort === v ? 'btn-accent' : ''}`} style={{ minHeight: 44 }}>{label}</button>
          ))}
        </div>
      </div>

      {state.status === 'ready' && state.degraded > 0 && (
        <div role="alert" className="panel-surface mt-3 flex flex-wrap items-center gap-3 rounded-card bg-panelBackgroundColour px-4 py-2"
          style={{ border: '1px solid var(--hairline)' }}>
          <p className="regular text-sm">
            {state.degraded} title{state.degraded === 1 ? '' : 's'} could not be fully loaded — showing placeholders.
          </p>
          <button type="button" className="btn ml-auto"
            onClick={() => {
              // Banner unmounts and the loading skeleton swaps in:
              // focus the persistent <main>, not <body>.
              document.getElementById('main')?.focus({ preventScroll: true });
              clearRequestCache(); setAttempt((a) => a + 1);
            }}>Retry</button>
        </div>
      )}
      <p role="status" aria-live="polite" className="sr-only">
        {state.status === 'ready' ? `${groups.reduce((n, [, ts]) => n + ts.length, 0)} titles shown${query ? ` matching “${query}”` : ''}` : ''}
      </p>
      {state.status === 'loading' ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4 sm:gap-5 py-4" aria-busy="true">
          <span role="status" className="sr-only">Loading titles…</span>
          {Array.from({ length: 10 }).map((_, i) => (
            <div key={i} aria-hidden="true" style={{ animationDelay: `${i * 70}ms` }} className="skeleton aspect-[2/3]" />
          ))}
        </div>
      ) : groups.length === 0 ? (
        <div className="py-16 text-center" style={{ animation: 'pop-in var(--dur-slow) var(--ease-spring) both' }}>
          <img src={Logo} alt="" width={72} height={72} className="mx-auto opacity-60" />
          <p className="regular pt-4">{query ? `No titles match “${query}”.` : 'No titles found yet.'}</p>
          {query && (
            <button type="button" className="btn mt-3"
              onClick={() => {
                // Button unmounts once the query clears: return focus
                // to the search input (the live region above announces
                // the restored title count).
                document.getElementById('search')?.focus({ preventScroll: true });
                setQuery('');
              }}>Clear search</button>
          )}
        </div>
      ) : (
        groups.map(([group, titles]) => (
          <section key={group} className="pt-6">
            <Reveal>
              <div className="flex items-baseline gap-3">
                <h3 className="title">{group}</h3>
                <span className="chip">{titles.length} title{titles.length === 1 ? '' : 's'}</span>
                <span className="flex-1 border-t" style={{ borderColor: 'var(--hairline)' }} aria-hidden="true" />
              </div>
            </Reveal>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4 sm:gap-5 py-4">
              {titles.map((item, i) => {
                // Re-anchor by chapter name, clamp to existing chapters.
                const p = resolveProgress(progress[item.mangafile], item.names.map((name) => ({ name })));
                const pct = p && item.chapters ? Math.round(progressFraction(p, item.chapters) * 100) : 0;
                const continueLabel = p ? (item.labels[p.chapter] ?? String(p.chapter + 1)) : '';
                // Finished = last chapter, last page (same test as the
                // hero in-progress count): offer a re-read from ch. 1
                // instead of a "Continue" at 100%.
                const finished = !!p && item.chapters > 0 && p.chapter >= item.chapters - 1
                  && !!p.pages && p.page >= p.pages - 1;
                return (
                  <Reveal key={item.mangafile} delay={Math.min(i, 9) * 60}>
                    <article className="group relative overflow-hidden rounded-card bg-panelBackgroundColour"
                      style={{ boxShadow: 'var(--shadow-sm)', transition: 'transform var(--dur) var(--ease-out), box-shadow var(--dur) var(--ease-out)' }}
                      onMouseEnter={(e) => { e.currentTarget.style.transform = 'translateY(-5px)'; e.currentTarget.style.boxShadow = 'var(--shadow-lg)'; }}
                      onMouseLeave={(e) => { e.currentTarget.style.transform = ''; e.currentTarget.style.boxShadow = 'var(--shadow-sm)'; }}>
                      <Link to={`/manga/${item.mangafile}/`} className="card-link block" aria-label={`${item.title}${item.chapters ? `, ${item.chapters} chapters` : ''}${item.latest ? `, latest chapter ${item.latest}` : ''}${p ? `, ${pct}% read` : ''}`}>
                        <span className="relative block aspect-[2/3] overflow-hidden">
                          <img src={item.image} alt={`${item.title} cover`} loading={i < 2 ? 'eager' : 'lazy'} fetchPriority={i < 2 ? 'high' : 'auto'} decoding="async" referrerPolicy="no-referrer"
                            width={400} height={600}
                            className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 ease-out2 group-hover:scale-105 group-active:scale-[1.02]"
                            onError={(e) => { if (e.currentTarget.src !== window.location.origin + PLACEHOLDER_IMG) e.currentTarget.src = PLACEHOLDER_IMG; }} />
                          <span aria-hidden="true" className="card-sheen pointer-events-none absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/25 to-transparent" />
                          <span aria-hidden="true" className="absolute inset-0"
                            style={{ background: 'linear-gradient(to top, rgb(0 0 0 / 0.96) 0%, rgb(0 0 0 / 0.88) 45%, rgb(0 0 0 / 0.45) 70%, transparent 100%)' }} />
                          {item.latest && (
                            <span className="chip absolute right-2 top-2" style={{ background: 'rgb(0 0 0 / 0.65)', color: '#fff', borderColor: 'transparent', backdropFilter: 'blur(6px)' }}>
                              Latest ch. {item.latest}
                            </span>
                          )}
                          <span className={`absolute inset-x-0 bottom-0 p-3 text-white ${p ? 'pb-14' : ''}`}>
                            <span className="clamp-2 block text-[15px] font-bold leading-snug" style={{ textShadow: '0 1px 8px rgb(0 0 0 / 0.6)' }}>{item.title}</span>
                            <span className="block pt-0.5 text-xs font-semibold">
                              {item.chapters ? `${item.chapters} chapter${item.chapters === 1 ? '' : 's'}` : '\u00a0'}
                              {p ? ` · ${pct}% read` : ''}
                              {item.degraded ? ' · details unavailable' : ''}
                            </span>
                          </span>
                        </span>
                      </Link>
                      {p && (
                        <>
                          <Link to={finished ? `/read/${item.mangafile}/1/1` : `/read/${item.mangafile}/${p.chapter + 1}/${p.page + 1}`}
                            aria-label={finished ? `Finished ${item.title} — read again from chapter 1` : `Continue ${item.title} chapter ${continueLabel}`}
                            className="btn btn-accent card-continue absolute inset-x-3 bottom-3 min-h-11"
                            style={{ boxShadow: 'var(--shadow-accent)' }}>
                            {finished ? 'Finished — read again' : `Continue ch. ${continueLabel}`}
                          </Link>
                          <div className="absolute inset-x-0 bottom-0 h-1" style={{ background: 'rgb(0 0 0 / 0.35)' }}
                            role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={`${item.title} reading progress`}>
                            <div className="h-full" style={{ width: `${Math.max(pct, 3)}%`, background: 'linear-gradient(90deg, #fbbf24, var(--accent-strong))', transition: 'width 700ms var(--ease-out)' }} />
                          </div>
                        </>
                      )}
                    </article>
                  </Reveal>
                );
              })}
            </div>
          </section>
        ))
      )}
    </div>
  );
}
