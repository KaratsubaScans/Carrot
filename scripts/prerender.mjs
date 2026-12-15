// Prerender per-title landing HTML into dist/manga/<slug>/index.html so
// crawlers and link unfurlers see real title/description/OG/JSON-LD plus a
// <noscript> synopsis + chapter links, instead of the empty SPA shell.
// nginx try_files $uri $uri/ /index.html serves these for /manga/<slug>.
// MUST NOT fail the build: any network/IO problem logs and exits 0.
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { fetchTitles, SITE, esc, truncate } from './seo-data.mjs';

try {
  const shell = await readFile(new URL('../dist/index.html', import.meta.url), 'utf8');
  const titles = await fetchTitles();
  if (!titles.length) { console.warn('prerender: no titles fetched, skipping'); process.exit(0); }
  for (const t of titles) {
    const url = `${SITE}/manga/${t.slug}`;
    const title = `Read ${t.title} online | KaratsubaScans`;
    const desc = truncate(t.description) ||
      `Read ${t.title} manga chapters online free at KaratsubaScans (${t.chapters.length} chapters).`;
    const ld = {
      '@context': 'https://schema.org', '@type': 'ComicSeries',
      name: t.title, description: desc, image: t.cover, url,
      ...(t.author ? { author: { '@type': 'Person', name: t.author } } : {}),
      numberOfEpisodes: t.chapters.length,
      publisher: { '@type': 'Organization', name: 'KaratsubaScans', url: SITE },
    };
    let html = shell
      .replace(/<title>.*?<\/title>/, `<title>${esc(title)}</title>`)
      .replace(/(<meta name="description" content=")[^"]*(")/, `$1${esc(desc)}$2`)
      .replace(/(<link rel="canonical" href=")[^"]*(")/, `$1${url}$2`)
      .replace(/(<meta property="og:title" content=")[^"]*(")/, `$1${esc(title)}$2`)
      .replace(/(<meta property="og:type" content=")[^"]*(")/, '$1book$2')
      .replace(/(<meta property="og:url" content=")[^"]*(")/, `$1${url}$2`)
      .replace(/(<meta property="og:description" content=")[^"]*(")/, `$1${esc(desc)}$2`)
      .replace(/(<meta property="og:image" content=")[^"]*(")/, `$1${esc(t.cover)}$2`)
      .replace(/(<meta property="og:image:alt" content=")[^"]*(")/, `$1${esc(t.title)} cover$2`)
      .replace(/(<meta name="twitter:title" content=")[^"]*(")/, `$1${esc(title)}$2`)
      .replace(/(<meta name="twitter:description" content=")[^"]*(")/, `$1${esc(desc)}$2`)
      .replace(/(<meta name="twitter:image" content=")[^"]*(")/, `$1${esc(t.cover)}$2`)
      .replace(/(<meta name="twitter:image:alt" content=")[^"]*(")/, `$1${esc(t.title)} cover$2`);
    const chapterLinks = t.chapters
      .map((label, i) => `<li><a href="/read/${t.slug}/${i + 1}/1">${esc(t.title)} chapter ${esc(label)}</a></li>`)
      .join('');
    const noscript = `<noscript><h1>${esc(t.title)}</h1><p>${esc(t.description || desc)}</p>` +
      `<p>${t.chapters.length} chapters available to read online at KaratsubaScans.</p><ul>${chapterLinks}</ul></noscript>` +
      `<script type="application/ld+json">${JSON.stringify(ld)}</script>`;
    html = html.replace('</body>', `${noscript}</body>`);
    const dir = new URL(`../dist/manga/${t.slug}/`, import.meta.url);
    await mkdir(dir, { recursive: true });
    await writeFile(new URL('index.html', dir), html);
  }
  console.log(`prerender: ${titles.length} manga landing pages`);
} catch (err) {
  console.warn(`prerender skipped (${err.message})`);
}
