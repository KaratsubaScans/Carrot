// Prerender per-title landing HTML into dist/manga/<slug>/index.html so
// crawlers and link unfurlers see real title/description/OG/JSON-LD plus a
// real synopsis element, instead of the empty SPA shell. The synopsis sits
// inside #root; React replaces it on mount. No /read/ chapter links (those
// are noindex). nginx try_files $uri $uri/ /index.html serves these for
// /manga/<slug>/. MUST NOT fail the build: network/IO problems exit 0.
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { fetchTitles, SITE, esc, truncate, isValidSlug } from './seo-data.mjs';

// Replacement functions everywhere: metadata containing $&, $1 etc. must
// never be interpreted as replacement patterns.
const setAttr = (html, re, value) => html.replace(re, (_m, pre, post) => `${pre}${esc(value)}${post}`);

try {
  const shell = await readFile(new URL('../dist/index.html', import.meta.url), 'utf8');
  const titles = await fetchTitles();
  if (!titles.length) { console.warn('prerender: no titles fetched, skipping'); process.exit(0); }
  for (const t of titles) {
    if (!isValidSlug(t.slug)) continue;
    const url = `${SITE}/manga/${t.slug}/`;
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
    // Escape < so metadata can't break out of the JSON-LD script element.
    const ldJson = JSON.stringify(ld).replace(/</g, '\\u003c');
    let html = shell.replace(/<title>.*?<\/title>/, () => `<title>${esc(title)}</title>`);
    html = setAttr(html, /(<meta name="description" content=")[^"]*(")/, desc);
    html = setAttr(html, /(<link rel="canonical" href=")[^"]*(")/, url);
    html = setAttr(html, /(<meta property="og:title" content=")[^"]*(")/, title);
    html = setAttr(html, /(<meta property="og:type" content=")[^"]*(")/, 'book');
    html = setAttr(html, /(<meta property="og:url" content=")[^"]*(")/, url);
    html = setAttr(html, /(<meta property="og:description" content=")[^"]*(")/, desc);
    html = setAttr(html, /(<meta property="og:image" content=")[^"]*(")/, t.cover);
    html = setAttr(html, /(<meta property="og:image:alt" content=")[^"]*(")/, `${t.title} cover`);
    html = setAttr(html, /(<meta name="twitter:title" content=")[^"]*(")/, title);
    html = setAttr(html, /(<meta name="twitter:description" content=")[^"]*(")/, desc);
    html = setAttr(html, /(<meta name="twitter:image" content=")[^"]*(")/, t.cover);
    html = setAttr(html, /(<meta name="twitter:image:alt" content=")[^"]*(")/, `${t.title} cover`);
    const landing =
      `<main><h1>${esc(t.title)}</h1>` +
      (t.author ? `<p>by ${esc(t.author)}</p>` : '') +
      `<p>${esc(t.description || desc)}</p>` +
      `<p>${t.chapters.length} chapters available to read online at KaratsubaScans.</p>` +
      `<p><a href="/manga/${esc(t.slug)}/">Read ${esc(t.title)}</a> · <a href="/">KaratsubaScans library</a></p></main>`;
    html = html.replace('<div id="root"></div>', () => `<div id="root">${landing}</div>`);
    html = html.replace('</body>', () => `<script type="application/ld+json" id="ld-comicseries">${ldJson}</script></body>`);
    const dir = new URL(`../dist/manga/${t.slug}/`, import.meta.url);
    await mkdir(dir, { recursive: true });
    await writeFile(new URL('index.html', dir), html);
  }
  console.log(`prerender: ${titles.length} manga landing pages`);
  // Refresh the nginx known-slug allowlist (soft-404 guard) in both
  // confs between the generated-slugs markers. Best-effort like the
  // rest of prerender: a failure leaves the last known list in place
  // and never fails the build. Deploy still copies nginx.conf by hand,
  // so a changed list only takes effect on the next config deploy.
  try {
    const slugs = titles.map((t) => t.slug).filter(isValidSlug).sort();
    if (slugs.length) {
      const alt = slugs.map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
      const block =
        '        # BEGIN generated-slugs — known-title allowlist, rewritten by\n' +
        '        # scripts/prerender.mjs at build time; do not edit by hand.\n' +
        '        # Unknown slugs fall through to a real 404 (no soft-404 shell).\n' +
        `        if ($uri ~ "^/(manga/(${alt})/?|read/(${alt})/[0-9]+/[0-9]+/?)$") {\n` +
        '            rewrite ^ /index.html last;\n' +
        '        }\n' +
        '        # END generated-slugs';
      for (const conf of ['../nginx.conf', '../nginx.docker.conf']) {
        const path = new URL(conf, import.meta.url);
        const text = await readFile(path, 'utf8');
        const next = text.replace(
          /[ \t]*# BEGIN generated-slugs[\s\S]*?# END generated-slugs/,
          () => block,
        );
        if (next === text && !text.includes(alt)) {
          console.warn(`prerender: generated-slugs markers not found in ${conf}, skipped`);
        } else if (next !== text) {
          await writeFile(path, next);
          console.log(`prerender: updated slug allowlist in ${conf} (${slugs.length} titles)`);
        }
      }
    }
  } catch (err) {
    console.warn(`prerender: slug allowlist update skipped (${err.message})`);
  }
} catch (err) {
  console.warn(`prerender skipped (${err.message})`);
}
