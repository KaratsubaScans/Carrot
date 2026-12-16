// Shared title fetching for sitemap + prerender. Network-optional:
// callers degrade gracefully when the files host is unreachable.
export const SITE = 'https://karatsubascans.com';
export const FILES = process.env.VITE_API_URL?.replace(/\/$/, '') || 'https://files.karatsubascans.com';

async function getJson(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error(`${url} -> ${res.status}`);
  return res.json();
}

const SLUG_RE = /^[a-z0-9][a-z0-9_-]*$/i;
export const isValidSlug = (s) => typeof s === 'string' && SLUG_RE.test(s) && s !== 'static';
const str = (v) => (typeof v === 'string' && v.trim() ? v : '');
function safeCover(url) {
  try {
    const u = new URL(url);
    if (u.protocol === 'https:' && (u.origin === new URL(FILES).origin || u.origin === SITE)) return u.href;
  } catch { /* fall through */ }
  return `${SITE}/og.jpg`;
}

export async function fetchTitles() {
  return (await fetchTitlesDetailed()).titles;
}

/** Like fetchTitles, but also reports every slug in the directory
 *  listing and whether all of them loaded. The listing is a single
 *  request (all-or-nothing), so listedSlugs is authoritative for which
 *  titles exist even when an individual .metadata fetch fails and that
 *  title is skipped from `titles` — callers that rewrite allowlists
 *  must use listedSlugs, never the fetched subset, or a transient
 *  metadata failure would 404 a live title. */
export async function fetchTitlesDetailed() {
  const listing = await getJson(`${FILES}/`);
  if (!Array.isArray(listing)) throw new Error('Unexpected listing shape');
  const slugs = listing
    .filter((e) => e && e.type === 'directory' && isValidSlug(e.name))
    .map((e) => e.name)
    .sort();
  const titles = [];
  for (const slug of slugs) {
    try {
      const [meta, chapters] = await Promise.all([
        getJson(`${FILES}/${slug}/.metadata`),
        getJson(`${FILES}/${slug}/jpg`).catch(() => []),
      ]);
      if (!meta || typeof meta !== 'object' || Array.isArray(meta)) continue;
      const chapterLabels = (Array.isArray(chapters) ? chapters : [])
        .filter((c) => c && c.type === 'directory' && typeof c.name === 'string')
        .map((c) => c.name.replace(/^chapter/i, ''));
      titles.push({
        slug,
        title: str(meta.title) || slug,
        description: str(meta.description),
        cover: safeCover(str(meta.cover_image)),
        author: str(meta.author),
        group: str(meta.group),
        chapters: chapterLabels,
        lastmod: Array.isArray(chapters) && chapters.length
          ? new Date(Math.max(...chapters.map((c) => Date.parse(c?.mtime) || 0)) || Date.now()).toISOString().slice(0, 10)
          : new Date().toISOString().slice(0, 10),
      });
    } catch { /* skip title that fails to load */ }
  }
  return { titles, listedSlugs: slugs, complete: titles.length === slugs.length };
}

export const esc = (s) => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

export const truncate = (s, n = 155) => {
  const clean = String(s ?? '').replace(/\s+/g, ' ').trim();
  return clean.length <= n ? clean : clean.slice(0, n - 1).trimEnd() + '…';
};
