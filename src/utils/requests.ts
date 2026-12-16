import { Chapter, Page, Metadata } from 'types/reader.types';
import { API_URL, PLACEHOLDER_IMG } from 'config';

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}
const MANGAFILE_RE = /^[a-z0-9][a-z0-9_-]*$/i;
export function isValidMangafile(name: string | undefined): name is string {
  return !!name && MANGAFILE_RE.test(name) && name !== 'static';
}
function timeoutSignal(ms: number): AbortSignal {
  if (typeof AbortSignal.timeout === 'function') return AbortSignal.timeout(ms);
  const ctrl = new AbortController();
  setTimeout(() => ctrl.abort(), ms);
  return ctrl.signal;
}
async function fetchJsonRaw(url: string): Promise<unknown> {
  // no-cache: revalidate so returning browsers don't keep stale .metadata/listings
  const res = await fetch(url, { signal: timeoutSignal(15000), cache: 'no-cache', headers: { Accept: 'application/json' } });
  if (!res.ok) throw new HttpError(res.status, `Request failed (${res.status}) for ${url}`);
  return res.json();
}
/* Promise cache (5 min TTL): dedupes concurrent + repeat metadata/chapter/
 * page-list fetches across Home/Manga/Reader. Caller aborts reject only
 * that caller's view; the shared request continues for other callers.
 * Validation runs INSIDE the cached promise: a malformed payload rejects
 * and is evicted, never cached for the TTL. */
const CACHE_TTL = 5 * 60 * 1000;
const cache = new Map<string, { promise: Promise<unknown>; expires: number }>();
export function clearRequestCache(): void { cache.clear(); }
async function fetchJson<T>(url: string, validate: (data: unknown) => T, signal?: AbortSignal): Promise<T> {
  let entry = cache.get(url);
  if (!entry || entry.expires <= Date.now()) {
    const promise = fetchJsonRaw(url).then(validate);
    entry = { promise, expires: Date.now() + CACHE_TTL };
    cache.set(url, entry);
    promise.catch(() => { if (cache.get(url) === entry) cache.delete(url); });
  }
  const promise = entry.promise as Promise<T>;
  if (!signal) return promise;
  if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
  return Promise.race([
    promise,
    new Promise<never>((_, reject) => signal.addEventListener('abort',
      () => reject(new DOMException('Aborted', 'AbortError')), { once: true })),
  ]);
}
interface AutoindexEntry { name: string; type: string }
function entries(data: unknown): AutoindexEntry[] {
  if (!Array.isArray(data)) throw new Error('Unexpected response shape from files host');
  // Strict: every entry must be well-formed, else the payload is malformed
  // (and, via fetchJson validation, never cached).
  for (const e of data) {
    if (!e || typeof e !== 'object' ||
        typeof (e as AutoindexEntry).name !== 'string' || !(e as AutoindexEntry).name ||
        typeof (e as AutoindexEntry).type !== 'string' || !(e as AutoindexEntry).type) {
      throw new Error('Malformed listing entry from files host');
    }
  }
  return data as AutoindexEntry[];
}
export const naturalCompare = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
export function chapterLabel(name: string, index: number): string {
  const m = name.match(/(\d+(?:\.\d+)?)\s*$/);
  return m ? String(Number(m[1])) : String(index + 1);
}
const seg = encodeURIComponent;
export async function getTitleNames(signal?: AbortSignal): Promise<string[]> {
  const data = await fetchJson(`${API_URL}/`, entries, signal);
  return data.filter((e) => e.type === 'directory' && isValidMangafile(e.name))
    .map((e) => e.name).sort(naturalCompare);
}
export async function getMetadata(mangafile: string, signal?: AbortSignal): Promise<Metadata> {
  if (!isValidMangafile(mangafile)) throw new HttpError(404, 'Unknown title');
  return fetchJson(`${API_URL}/${seg(mangafile)}/.metadata`, (data) => {
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Malformed metadata');
    const m = data as Record<string, unknown>;
    // Known fields, when present, must be strings (original: boolean) —
    // anything else is a malformed payload, not a placeholder title.
    for (const k of ['title', 'group', 'author', 'description', 'cover_image', 'url', 'type']) {
      if (m[k] !== undefined && m[k] !== null && typeof m[k] !== 'string') {
        throw new Error(`Malformed metadata field: ${k}`);
      }
    }
    if (m.original !== undefined && m.original !== null && typeof m.original !== 'boolean') {
      throw new Error('Malformed metadata field: original');
    }
    const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined);
    return {
      title: str(m.title) || mangafile,
      group: str(m.group), author: str(m.author), description: str(m.description),
      cover_image: safeCoverUrl(str(m.cover_image)),
      url: str(m.url), type: (str(m.type) || 'manga').toLowerCase(),
      original: typeof m.original === 'boolean' ? m.original : undefined,
    };
  }, signal);
}
/** Only same-files-host covers are trusted; anything else falls back to placeholder. */
export function safeCoverUrl(url: string | undefined): string {
  if (!url) return PLACEHOLDER_IMG;
  try {
    const u = new URL(url, API_URL);
    if (u.origin === new URL(API_URL).origin && u.protocol === 'https:') return u.href;
  } catch { /* fall through */ }
  return PLACEHOLDER_IMG;
}
export async function getChapters(mangafile: string, signal?: AbortSignal): Promise<Chapter[]> {
  if (!isValidMangafile(mangafile)) throw new HttpError(404, 'Unknown title');
  const data = await fetchJson(`${API_URL}/${seg(mangafile)}/jpg`, entries, signal);
  return data.filter((e) => e.type === 'directory')
    .map((e) => e.name).sort(naturalCompare)
    .map((name, i) => ({ name, label: chapterLabel(name, i) }));
}
const IMAGE_RE = /\.(jpe?g|png|webp|gif|avif)$/i;
export async function getPages(mangafile: string, chapter: string, signal?: AbortSignal): Promise<Page[]> {
  if (!isValidMangafile(mangafile)) throw new HttpError(404, 'Unknown title');
  const data = await fetchJson(`${API_URL}/${seg(mangafile)}/jpg/${seg(chapter)}`, entries, signal);
  return data.filter((e) => e.type === 'file' && IMAGE_RE.test(e.name))
    .map((e) => e.name).sort(naturalCompare).map((name) => ({ name }));
}
export function pageImageUrl(mangafile: string, chapter: string, page: string): string {
  return `${API_URL}/${seg(mangafile)}/jpg/${seg(chapter)}/${seg(page)}`;
}
