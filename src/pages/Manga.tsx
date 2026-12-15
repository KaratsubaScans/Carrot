import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { Metadata, Chapter } from 'types/reader.types';
import { getMetadata, getChapters, HttpError, isValidMangafile } from 'utils/requests';
import { PLACEHOLDER_IMG } from 'config';
import Loader from 'components/Loader';
import ErrorState from 'components/ErrorState';
import NotFound from './NotFound';
import { loadProgress } from 'utils/storage';

type State = { status: 'loading' } | { status: 'notfound' } | { status: 'error' }
  | { status: 'ready'; metadata: Metadata; chapters: Chapter[] };
export default function Manga() {
  const { mangafile = '' } = useParams();
  const [state, setState] = useState<State>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [desc, setDesc] = useState(false);
  const [jump, setJump] = useState('');
  useEffect(() => {
    if (!isValidMangafile(mangafile)) { setState({ status: 'notfound' }); return; }
    const ctrl = new AbortController();
    setState({ status: 'loading' });
    (async () => {
      try {
        const [metadata, chapters] = await Promise.all([getMetadata(mangafile, ctrl.signal), getChapters(mangafile, ctrl.signal)]);
        if (!ctrl.signal.aborted) setState({ status: 'ready', metadata, chapters });
      } catch (err) {
        if (ctrl.signal.aborted) return;
        setState(err instanceof HttpError && err.status === 404 ? { status: 'notfound' } : { status: 'error' });
      }
    })();
    return () => ctrl.abort();
  }, [mangafile, attempt]);
  const chapters = useMemo(() => state.status === 'ready'
    ? state.chapters.map((c, i) => ({ ...c, index: i })).sort((a, b) => desc ? b.index - a.index : a.index - b.index)
    : [], [state, desc]);
  if (state.status === 'notfound') return <NotFound />;
  if (state.status === 'error') return <ErrorState message="Could not load this title. The files server may be unreachable." onRetry={() => setAttempt((a) => a + 1)} />;
  const progress = loadProgress()[mangafile];
  return (
    <div className="p-6 bg-backgroundColour text-secondaryColour">
      <Helmet><title>{state.status === 'ready' ? state.metadata.title : 'Manga'} | Carrot Reader</title></Helmet>
      <div className="h-20" />
      {state.status === 'loading' ? (
        <div aria-busy="true"><div className="w-72 h-20"><Loader /></div><div className="w-72 h-96"><Loader /></div></div>
      ) : (
        <>
          <h1 className="heading">{state.metadata.title}</h1>
          {state.metadata.author && <p className="subtitle">{state.metadata.author}</p>}
          <div className="flex flex-wrap bg-panelBackgroundColour rounded-md max-w-full">
            <img src={state.metadata.cover_image || PLACEHOLDER_IMG} alt={`${state.metadata.title} cover`}
              loading="lazy" decoding="async" referrerPolicy="no-referrer" width={288} height={432}
              className="rounded-md w-72 max-w-full h-auto object-cover"
              onError={(e) => { if (e.currentTarget.src !== window.location.origin + PLACEHOLDER_IMG) e.currentTarget.src = PLACEHOLDER_IMG; }} />
            <p className="regular w-96 max-w-full p-4">{state.metadata.description || 'No description available.'}</p>
          </div>
          {progress && <p className="pt-4"><Link className="underline min-h-11 inline-flex items-center"
            to={`/read/${mangafile}/${progress.chapter + 1}/${progress.page + 1}`}>
            Continue chapter {state.chapters[progress.chapter]?.label ?? progress.chapter + 1}, page {progress.page + 1}</Link></p>}
          <div className="flex flex-wrap items-center gap-3 pt-5">
            <h2 className="title">Chapters ({state.chapters.length})</h2>
            <button type="button" className="min-h-11 px-3 rounded bg-panelBackgroundColour" onClick={() => setDesc((d) => !d)}>
              {desc ? 'Newest first' : 'Oldest first'}
            </button>
            <label className="subtitle" htmlFor="jump">Jump to chapter</label>
            <input id="jump" inputMode="numeric" className="w-24 min-h-11 p-2 rounded border border-primaryColour bg-backgroundColour"
              value={jump} onChange={(e) => setJump(e.currentTarget.value)} />
            {(() => { const n = Number(jump); const idx = state.chapters.findIndex((c) => Number(c.label) === n);
              return idx >= 0 ? <Link className="underline min-h-11 inline-flex items-center" to={`/read/${mangafile}/${idx + 1}/1`}>Go</Link> : null; })()}
          </div>
          <div className="flex flex-wrap pt-2">
            {chapters.map((c) => (
              <Link key={c.name} className="bg-panelBackgroundColour rounded-lg mr-2 mt-2 p-2 w-32 min-h-11 inline-flex items-center"
                to={`/read/${mangafile}/${c.index + 1}/1`}>Chapter {c.label}</Link>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
