// Shared title fetching for sitemap + prerender. Network-optional:
// callers degrade gracefully when the files host is unreachable.
export const SITE = 'https://karatsubascans.com';
export const FILES = process.env.VITE_API_URL?.replace(/\/$/, '') || 'https://files.karatsubascans.com';

async function getJson(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error(`${url} -> ${res.status}`);
  return res.json();
}

export async function fetchTitles() {
  const listing = await getJson(`${FILES}/`);
  const slugs = listing
    .filter((e) => e.type === 'directory' && e.name !== 'static')
    .map((e) => e.name)
    .sort();
  const titles = [];
  for (const slug of slugs) {
    try {
      const [meta, chapters] = await Promise.all([
        getJson(`${FILES}/${slug}/.metadata`),
        getJson(`${FILES}/${slug}/jpg`).catch(() => []),
      ]);
      const chapterLabels = (Array.isArray(chapters) ? chapters : [])
        .filter((c) => c.type === 'directory')
        .map((c) => String(c.name).replace(/^chapter/i, ''));
      titles.push({
        slug,
        title: meta.title || slug,
        description: meta.description || '',
        cover: meta.cover_image || `${SITE}/og.jpg`,
        author: meta.author || '',
        group: meta.group || '',
        chapters: chapterLabels,
        lastmod: chapters?.length
          ? new Date(Math.max(...chapters.map((c) => Date.parse(c.mtime) || 0))).toISOString().slice(0, 10)
          : new Date().toISOString().slice(0, 10),
      });
    } catch { /* skip title that fails to load */ }
  }
  return titles;
}

export const esc = (s) => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

export const truncate = (s, n = 155) => {
  const clean = String(s ?? '').replace(/\s+/g, ' ').trim();
  return clean.length <= n ? clean : clean.slice(0, n - 1).trimEnd() + '…';
};
