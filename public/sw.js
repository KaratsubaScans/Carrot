/* Carrot service worker: minimal + deploy-safe.
 * - VERSION is build-stamped into dist/sw.js by the vite plugin in
 *   vite.config.ts (this file is the template); every build therefore
 *   gets fresh caches and activate() purges the previous build's.
 * - Navigations: network-first (new deploys always win). Only a
 *   successful HTML response for / or /index.html may become the cached
 *   shell — a prerendered /manga/<slug>/ page or an error page must
 *   never overwrite it. Offline navigations fall back to the shell.
 * - Hashed /assets/: cache-first (immutable by name), capped.
 * - Images (covers/pages): stale-while-revalidate, capped by count and
 *   approximate bytes. Only res.ok, non-opaque responses are ever
 *   cached — errors and opaque responses are passed through untouched.
 * - API JSON (files-host listings/.metadata): stale-while-revalidate so
 *   the library renders offline; online it revalidates in background. */
const VERSION = 'carrot-__BUILD_VERSION__';
const SHELL = `${VERSION}-shell`;
const RUNTIME = `${VERSION}-runtime`;
const IMAGES = `${VERSION}-images`;
const API = `${VERSION}-api`;
const IMAGE_CAP = 120;
const IMAGE_BYTE_CAP = 80 * 1024 * 1024;
const RUNTIME_CAP = 60;
const API_CAP = 300;
const API_ORIGIN = 'https://files.karatsubascans.com';
// No duplicate '/' + '/index.html': one shell entry.
const PRECACHE = ['/index.html', '/manifest.json', '/theme-init.js', '/placeholder.svg', '/logo192.png', '/logo512.png', '/favicon.ico'];

const cacheable = (res) => !!res && res.ok && res.type !== 'opaque';

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(SHELL);
    // Resilient precache: one missing asset must not fail the install.
    await Promise.all(PRECACHE.map(async (url) => {
      try {
        const res = await fetch(url, { cache: 'no-cache' });
        if (cacheable(res)) await cache.put(url, res);
      } catch { /* precache is best-effort */ }
    }));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

async function trim(cacheName, cap, byteCap = 0) {
  const cache = await caches.open(cacheName);
  let keys = await cache.keys();
  for (let i = 0; i < keys.length - cap; i += 1) await cache.delete(keys[i]);
  if (!byteCap) return;
  // Byte-aware-ish: sum content-length (absent => rough 256 KiB guess)
  // and evict oldest until under the cap.
  keys = await cache.keys();
  const sizes = [];
  let total = 0;
  for (const key of keys) {
    const res = await cache.match(key);
    const len = res ? Number(res.headers.get('content-length')) : 0;
    const size = len > 0 ? len : 256 * 1024;
    sizes.push(size); total += size;
  }
  for (let i = 0; total > byteCap && i < keys.length; i += 1) {
    await cache.delete(keys[i]);
    total -= sizes[i];
  }
}

async function putAndTrim(cacheName, request, res, cap, byteCap = 0) {
  if (!cacheable(res)) return;
  const cache = await caches.open(cacheName);
  await cache.put(request, res.clone());
  await trim(cacheName, cap, byteCap);
}

/* Stale-while-revalidate: serve cache instantly, refresh in background.
 * Only ok/non-opaque refreshes replace the cached copy. */
function staleWhileRevalidate(e, cacheName, cap, byteCap = 0) {
  const { request } = e;
  e.respondWith((async () => {
    const cache = await caches.open(cacheName);
    const hit = await cache.match(request);
    const refresh = fetch(request, { cache: 'no-cache' })
      .then(async (res) => { await putAndTrim(cacheName, request, res, cap, byteCap); return res; })
      .catch(() => null);
    if (hit) { e.waitUntil(refresh); return hit; }
    const res = await refresh;
    if (res) return res;
    return new Response('Offline', { status: 504, statusText: 'Offline' });
  })());
}

self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);

  if (request.mode === 'navigate') {
    e.respondWith(
      fetch(request)
        .then(async (res) => {
          const isShellPath = url.origin === self.location.origin &&
            (url.pathname === '/' || url.pathname === '/index.html');
          const isHtml = (res.headers.get('content-type') || '').includes('text/html');
          if (isShellPath && isHtml && cacheable(res)) {
            const cache = await caches.open(SHELL);
            await cache.put('/index.html', res.clone());
          }
          return res;
        })
        .catch(async () =>
          (await caches.match('/index.html')) ||
          new Response('Offline', { status: 504, statusText: 'Offline' })),
    );
    return;
  }
  if (url.origin === self.location.origin && url.pathname.startsWith('/assets/')) {
    e.respondWith(
      caches.match(request).then((hit) => hit || fetch(request).then(async (res) => {
        await putAndTrim(RUNTIME, request, res, RUNTIME_CAP);
        return res;
      })),
    );
    return;
  }
  if (request.destination === 'image' || /\.(jpe?g|png|webp|gif|avif|svg)$/i.test(url.pathname)) {
    staleWhileRevalidate(e, IMAGES, IMAGE_CAP, IMAGE_BYTE_CAP);
    return;
  }
  // Files-host JSON: directory listings + .metadata (never images, above).
  if (url.origin === API_ORIGIN) {
    staleWhileRevalidate(e, API, API_CAP);
  }
  // Everything else: network, untouched.
});
