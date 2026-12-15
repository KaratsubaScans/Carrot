# 🥕 Carrot - KaratsubaScans Manga Reader

React webapp that reads manga from a files host serving autoindex JSON
directory listings plus a `.metadata` JSON file per title.

## Development

Node 22 (see `.nvmrc`):

```
npm ci
cp .env.example .env   # set VITE_API_URL if not using production files host
npm run dev            # http://127.0.0.1:3000
```

Or Docker: `docker compose up` (dev server on 127.0.0.1:3000).

## Checks

```
npm run typecheck
npm test
npm run build          # outputs dist/
```

## Production

`nginx.conf` in this repo is the production host config (frontend +
files host behind Cloudflare Tunnel). Deploys are static: build `dist/`
elsewhere, copy it to the server as a new release directory, point the
`current` symlink at it, reload nginx, and verify `/healthz`, `/`, a
title page, and a chapter page before considering it live. Keep the
previous release directory for rollback.

## SEO / discoverability

- `public/sitemap.xml` is committed (home + every `/manga/<slug>`).
  Regenerate after adding/removing titles: `npm run sitemap`, then commit.
  `public/robots.txt` references it and disallows `/read/`.
- `npm run build` also runs `scripts/prerender.mjs`, which writes
  `dist/manga/<slug>/index.html` landing pages (per-title meta/OG/JSON-LD +
  `<noscript>` synopsis and chapter links) fetched from the files host.
  It degrades gracefully: if the files host is unreachable the build still
  succeeds without prerendered pages. nginx `try_files $uri $uri/ /index.html`
  serves them; chapter pages are `noindex` via Helmet.
