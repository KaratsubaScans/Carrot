import { defineConfig } from 'vite';
import { readFileSync, writeFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const __dirname = path.dirname(fileURLToPath(import.meta.url));

function listFiles(dir: string, base = dir): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    return statSync(full).isDirectory() ? listFiles(full, base) : [path.relative(base, full)];
  }).sort();
}

export default defineConfig({
  plugins: [react(), {
    // Stamp a content-derived version + the entry JS/CSS list into
    // dist/sw.js (public/sw.js is the template). Content-derived: an
    // unchanged rebuild produces a byte-identical SW (no spurious
    // update/purge cycle), and any real change rotates the shell cache.
    name: 'stamp-sw-version',
    closeBundle() {
      const dist = path.resolve(__dirname, 'dist');
      const sw = path.join(dist, 'sw.js');
      if (!existsSync(sw)) return;
      const indexHtml = existsSync(path.join(dist, 'index.html'))
        ? readFileSync(path.join(dist, 'index.html'), 'utf8') : '';
      // Entry assets referenced by index.html (script/link tags).
      const entryAssets = [...new Set(
        [...indexHtml.matchAll(/(?:src|href)="(\/assets\/[^"]+\.(?:js|css))"/g)].map((m) => m[1]),
      )].sort();
      // Every other hashed asset (lazy route chunks + their CSS):
      // precached best-effort so core routes work offline.
      const lazyAssets = listFiles(path.join(dist, 'assets'))
        .map((rel) => `/assets/${rel.split(path.sep).join('/')}`)
        .filter((u) => !entryAssets.includes(u))
        .sort();
      const hash = createHash('sha256');
      hash.update(indexHtml);
      for (const rel of listFiles(dist)) {
        if (rel === 'sw.js') continue;
        hash.update(rel);
        hash.update(readFileSync(path.join(dist, rel)));
      }
      const version = hash.digest('hex').slice(0, 16);
      writeFileSync(sw, readFileSync(sw, 'utf8')
        .split('__BUILD_VERSION__').join(version)
        .split('__PRECACHE_ASSETS__').join(JSON.stringify(entryAssets))
        .split('__LAZY_ASSETS__').join(JSON.stringify(lazyAssets)));
    },
  }],
  resolve: { alias: {
    components: path.resolve(__dirname, 'src/components'),
    pages: path.resolve(__dirname, 'src/pages'),
    hooks: path.resolve(__dirname, 'src/hooks'),
    types: path.resolve(__dirname, 'src/types'),
    utils: path.resolve(__dirname, 'src/utils'),
    assets: path.resolve(__dirname, 'src/assets'),
    config: path.resolve(__dirname, 'src/config.ts'),
  }},
  build: { sourcemap: false, outDir: 'dist' },
  server: { host: '127.0.0.1', port: 3000 },
});
