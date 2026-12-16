// Regenerate public/sitemap.xml from the files host.
// Usage: npm run sitemap   (commit the result; builds don't need network)
import { writeFile } from 'node:fs/promises';
import { fetchTitlesDetailed, SITE, esc } from './seo-data.mjs';

const { titles, listedSlugs, complete } = await fetchTitlesDetailed();
if (!titles.length) { console.error('No titles fetched; sitemap left unchanged.'); process.exit(1); }
// A transient .metadata failure skips that title in `titles`; writing
// the sitemap from the subset would silently drop a live title.
if (!complete) {
  console.error(`Partial fetch (${titles.length}/${listedSlugs.length} titles); sitemap left unchanged.`);
  process.exit(1);
}
const today = new Date().toISOString().slice(0, 10);
const urls = [
  `  <url><loc>${SITE}/</loc><lastmod>${today}</lastmod><changefreq>weekly</changefreq><priority>1.0</priority></url>`,
  ...titles.map((t) =>
    `  <url><loc>${SITE}/manga/${esc(t.slug)}/</loc><lastmod>${t.lastmod}</lastmod><changefreq>weekly</changefreq><priority>0.8</priority></url>`),
];
const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`;
await writeFile(new URL('../public/sitemap.xml', import.meta.url), xml);
console.log(`sitemap.xml: ${urls.length} URLs (${titles.length} titles)`);
