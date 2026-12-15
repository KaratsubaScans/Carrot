import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import ErrorState from 'components/ErrorState';
import Reveal from 'components/Reveal';
import { Title } from 'types/home.types';
import { getTitleNames, getMetadata, getChapters } from 'utils/requests';
import { PLACEHOLDER_IMG } from 'config';
import { loadProgress } from 'utils/storage';
import Logo from 'assets/logo/logo.svg';

type Card = Title & { chapters: number; latest: string };
type State = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; groups: [string, Card[]][] };
type Sort = 'title' | 'recent' | 'chapters';

export default function Home() {
  const [state, setState] = useState<State>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [sort, setSort] = useState<Sort>('title');
  const progress = loadProgress();
  const load = useCallback(async (signal: AbortSignal) => {
    setState({ status: 'loading' });
    try {
      const names = await getTitleNames(signal);
      const results = await Promise.allSettled(names.map(async (name) => {
        const [m, chs] = await Promise.all([
          getMetadata(name, signal),
          getChapters(name, signal).catch(() => []),
        ]);
        return {
          title: m.title, image: m.cover_image || PLACEHOLDER_IMG, group: m.group || 'Other',
          mangafile: name, chapters: chs.length, latest: chs.length ? chs[chs.length - 1].label : '',
        } as Card;
      }));
      const byGroup = new Map<string, Card[]>();
      for (const r of results) {
        if (r.status !== 'fulfilled') continue;
        const arr = byGroup.get(r.value.group) || [];
        arr.push(r.value); byGroup.set(r.value.group, arr);
      }
      const groups = [...byGroup.entries()]
        .sort((a, b) => (a[0] === 'Other' ? 1 : b[0] === 'Other' ? -1 : a[0].localeCompare(b[0]))) as [string, Card[]][];
      if (!signal.aborted) setState({ status: 'ready', groups });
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
    return state.groups.map(([g, ts]) => [g, [...ts].sort(by)] as [string, Card[]]);
  }, [state, sort, progress]);

  if (state.status === 'error') return <ErrorState message={state.message} onRetry={() => setAttempt((a) => a + 1)} />;
  const total = groups.reduce((n, [, ts]) => n + ts.length, 0);
  const reading = Object.keys(progress).length;
  const totalChapters = groups.reduce((n, [, ts]) => n + ts.reduce((m, t) => m + t.chapters, 0), 0);
  return (
    <div className="mx-auto w-full max-w-6xl px-4 sm:px-6 text-secondaryColour">
      <Helmet><title>Home | Carrot Reader</title></Helmet>
      <div className="nav-spacer" />
      {/* Hero */}
      <section className="relative overflow-hidden rounded-cardlg mt-4 sm:mt-6 px-5 py-8 sm:px-10 sm:py-10"
        style={{ background: 'linear-gradient(120deg, color-mix(in srgb, var(--accent) 22%, var(--panelBackgroundColour)), var(--panelBackgroundColour) 60%)', boxShadow: 'var(--shadow-md)' }}>
        <img src={Logo} alt="" width={150} height={150} aria-hidden="true"
          className="pointer-events-none absolute right-0 -bottom-6 w-24 h-24 opacity-20 sm:-right-4 sm:-bottom-8 sm:w-[150px] sm:h-[150px] sm:opacity-40"
          style={{ animation: 'float-slow 6s ease-in-out infinite' }} />
        <p className="eyebrow">KaratsubaScans</p>
        <h1 className="heading mt-1" style={{ fontSize: 'clamp(2rem, 5vw, 3rem)' }}>
          Read your favourite<br />manga with ease<span style={{ color: 'var(--accent-strong)' }}>.</span>
        </h1>
        <p className="regular mt-3 max-w-xl opacity-80">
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

      <div className="flex flex-wrap items-center gap-3 pt-8 pb-2">
        <h2 className="title">Library</h2>
        <div className="ml-auto flex max-w-full items-center gap-2 overflow-x-auto no-scrollbar" role="group" aria-label="Sort titles">
          {([['title', 'A–Z'], ['recent', 'Recently read'], ['chapters', 'Most chapters']] as [Sort, string][]).map(([v, label]) => (
            <button key={v} type="button" aria-pressed={sort === v} onClick={() => setSort(v)}
              className={`btn flex-none px-3 sm:px-4 ${sort === v ? 'btn-accent' : ''}`} style={{ minHeight: 44 }}>{label}</button>
          ))}
        </div>
      </div>

      {state.status === 'loading' ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4 sm:gap-5 py-4" aria-busy="true" aria-label="Loading titles">
          {Array.from({ length: 10 }).map((_, i) => (
            <div key={i} style={{ animationDelay: `${i * 70}ms` }} className="skeleton aspect-[2/3]" />
          ))}
        </div>
      ) : groups.length === 0 ? (
        <div className="py-16 text-center" style={{ animation: 'pop-in var(--dur-slow) var(--ease-spring) both' }}>
          <img src={Logo} alt="" width={72} height={72} className="mx-auto opacity-60" />
          <p className="regular pt-4">No titles found yet.</p>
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
                const p = progress[item.mangafile];
                const pct = p && item.chapters ? Math.min(100, Math.round(((p.chapter + 1) / item.chapters) * 100)) : 0;
                return (
                  <Reveal key={item.mangafile} delay={Math.min(i, 9) * 60} className="h-full">
                    <article className="group relative flex h-full flex-col overflow-hidden rounded-card bg-panelBackgroundColour"
                      style={{ boxShadow: 'var(--shadow-sm)', transition: 'transform var(--dur) var(--ease-out), box-shadow var(--dur) var(--ease-out)' }}
                      onMouseEnter={(e) => { e.currentTarget.style.transform = 'translateY(-6px)'; e.currentTarget.style.boxShadow = 'var(--shadow-lg)'; }}
                      onMouseLeave={(e) => { e.currentTarget.style.transform = ''; e.currentTarget.style.boxShadow = 'var(--shadow-sm)'; }}>
                      <Link to={`/manga/${item.mangafile}`} className="block" aria-label={`${item.title}${item.chapters ? `, ${item.chapters} chapters` : ''}`}>
                        <span className="relative block aspect-[2/3] overflow-hidden">
                          <img src={item.image} alt={`${item.title} cover`} loading="lazy" decoding="async" referrerPolicy="no-referrer"
                            width={400} height={600}
                            className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 ease-out2 group-hover:scale-110 group-active:scale-105"
                            onError={(e) => { if (e.currentTarget.src !== window.location.origin + PLACEHOLDER_IMG) e.currentTarget.src = PLACEHOLDER_IMG; }} />
                          <span aria-hidden="true" className="card-sheen pointer-events-none absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/25 to-transparent" />
                          <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-2/5 bg-gradient-to-t from-black/75 via-black/30 to-transparent" />
                          {item.latest && (
                            <span className="chip absolute right-2 top-2" style={{ background: 'rgb(0 0 0 / 0.55)', color: '#fff', borderColor: 'transparent', backdropFilter: 'blur(6px)' }}>
                              Ch. {item.latest}
                            </span>
                          )}
                          <span className="absolute inset-x-0 bottom-0 p-3 text-white">
                            <span className="clamp-2 block font-bold leading-snug" style={{ textShadow: '0 1px 8px rgb(0 0 0 / 0.6)' }}>{item.title}</span>
                            <span className="block text-xs font-semibold opacity-85">
                              {item.chapters ? `${item.chapters} chapter${item.chapters === 1 ? '' : 's'}` : ' '}
                            </span>
                          </span>
                        </span>
                      </Link>
                      {p && (
                        <div className="mt-auto p-3 pt-2.5">
                          <div className="mb-2 h-1.5 overflow-hidden rounded-full" style={{ background: 'color-mix(in srgb, var(--primaryColour) 15%, transparent)' }}
                            role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={`${item.title} reading progress`}>
                            <div className="h-full rounded-full" style={{ width: `${Math.max(pct, 4)}%`, minWidth: '0.75rem', background: 'linear-gradient(90deg, #fbbf24, var(--accent-strong))', transition: 'width 700ms var(--ease-out)' }} />
                          </div>
                          <Link to={`/read/${item.mangafile}/${p.chapter + 1}/${p.page + 1}`} className="btn btn-accent w-full">
                            Continue ch. {p.chapter + 1}
                          </Link>
                        </div>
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
