/* Carrot service worker: minimal + deploy-safe.
 * - Navigations: network-first (new deploys/index.html always win, so
 *   hashed-chunk references never go stale); cache is offline fallback.
 * - Hashed /assets/: cache-first (immutable by name).
 * - Images (covers/pages): cache-first runtime cache, capped.
 * - API JSON (files host listings/metadata): network only. */
const VERSION = 'carrot-v1';
const SHELL = `${VERSION}-shell`;
const RUNTIME = `${VERSION}-runtime`;
const IMAGES = `${VERSION}-images`;
const IMAGE_CAP = 200;
const PRECACHE = ['/', '/index.html', '/manifest.json', '/placeholder.svg', '/logo192.png', '/logo512.png', '/favicon.ico'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

async function trim(cacheName, cap) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - cap; i += 1) await cache.delete(keys[i]);
}

self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);

  if (request.mode === 'navigate') {
    e.respondWith(
      fetch(request)
        .then((res) => {
          const copy = res.clone();
          caches.open(SHELL).then((c) => c.put('/index.html', copy));
          return res;
        })
        .catch(async () => (await caches.match(request)) || (await caches.match('/index.html'))),
    );
    return;
  }
  if (url.origin === self.location.origin && url.pathname.startsWith('/assets/')) {
    e.respondWith(
      caches.match(request).then((hit) => hit || fetch(request).then((res) => {
        const copy = res.clone();
        caches.open(RUNTIME).then((c) => c.put(request, copy));
        return res;
      })),
    );
    return;
  }
  if (request.destination === 'image' || /\.(jpe?g|png|webp|gif|avif|svg)$/i.test(url.pathname)) {
    e.respondWith(
      caches.match(request).then((hit) => hit || fetch(request).then((res) => {
        if (res.ok || res.type === 'opaque') {
          const copy = res.clone();
          caches.open(IMAGES).then(async (c) => { await c.put(request, copy); await trim(IMAGES, IMAGE_CAP); });
        }
        return res;
      })),
    );
  }
  // Everything else (API JSON etc.): network, untouched.
});
