import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import Loader from 'components/Loader';
import ErrorState from 'components/ErrorState';
import { Title } from 'types/home.types';
import { getTitleNames, getMetadata } from 'utils/requests';
import { PLACEHOLDER_IMG } from 'config';
import { loadProgress } from 'utils/storage';

type State = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; groups: [string, Title[]][] };
export default function Home() {
  const [state, setState] = useState<State>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const progress = loadProgress();
  const load = useCallback(async (signal: AbortSignal) => {
    setState({ status: 'loading' });
    try {
      const names = await getTitleNames(signal);
      const results = await Promise.allSettled(names.map(async (name) => {
        const m = await getMetadata(name, signal);
        return { title: m.title, image: m.cover_image || PLACEHOLDER_IMG, group: m.group || 'Other', mangafile: name } as Title;
      }));
      const byGroup = new Map<string, Title[]>();
      for (const r of results) {
        if (r.status !== 'fulfilled') continue;
        const arr = byGroup.get(r.value.group) || [];
        arr.push(r.value); byGroup.set(r.value.group, arr);
      }
      const groups = [...byGroup.entries()]
        .map(([g, ts]) => [g, ts.sort((a, b) => a.title.localeCompare(b.title))] as [string, Title[]])
        .sort((a, b) => (a[0] === 'Other' ? 1 : b[0] === 'Other' ? -1 : a[0].localeCompare(b[0])));
      if (!signal.aborted) setState({ status: 'ready', groups });
    } catch (err) {
      if (!signal.aborted) setState({ status: 'error', message: 'Could not load the title list. The files server may be unreachable.' });
    }
  }, []);
  useEffect(() => {
    const ctrl = new AbortController();
    void load(ctrl.signal);
    return () => ctrl.abort();
  }, [load, attempt]);

  if (state.status === 'error') return <ErrorState message={state.message} onRetry={() => setAttempt((a) => a + 1)} />;
  return (
    <div className="p-6 bg-backgroundColour text-secondaryColour">
      <Helmet><title>Home | Carrot Reader</title></Helmet>
      <div className="h-20" />
      <h1 className="heading">Home</h1>
      {state.status === 'loading' ? (
        <div className="flex flex-wrap" aria-busy="true">{Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="w-52 h-64 m-2"><Loader /></div>))}</div>
      ) : state.groups.length === 0 ? (
        <p className="regular pt-4">No titles found.</p>
      ) : (
        <div className="flex flex-col">
          {state.groups.map(([group, titles]) => (
            <section key={group}>
              <h2 className="title">{group}</h2>
              <div className="flex flex-wrap pb-4 pt-2">
                {titles.map((item) => {
                  const p = progress[item.mangafile];
                  return (
                    <div key={item.mangafile} className="w-52 m-2">
                      <Link to={`/manga/${item.mangafile}`} className="block bg-panelBackgroundColour rounded-md">
                        <img src={item.image} alt={`${item.title} cover`} loading="lazy" decoding="async" referrerPolicy="no-referrer"
                          width={208} height={208} className="w-full h-52 object-cover rounded-md"
                          onError={(e) => { if (e.currentTarget.src !== window.location.origin + PLACEHOLDER_IMG) e.currentTarget.src = PLACEHOLDER_IMG; }} />
                        <div className="regular font-bold pt-2 px-2 truncate">{item.title}</div>
                      </Link>
                      {p && <Link className="subtitle underline px-2 inline-flex min-h-11 items-center"
                        to={`/read/${item.mangafile}/${p.chapter + 1}/${p.page + 1}`}>Continue chapter {p.chapter + 1}</Link>}
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
