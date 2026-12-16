/* Carrot service worker: minimal + deploy-safe.
 * - VERSION is content-derived and stamped into dist/sw.js by the vite
 *   plugin in vite.config.ts (this file is the template), along with the
 *   entry JS/CSS asset list. Identical builds => identical SW.
 * - Shell/runtime caches are versioned and purged on activate. Image and
 *   API caches have persistent unversioned names: a deploy must not throw
 *   away every cached cover/page/listing.
 * - Install precaches the shell (index + entry assets) all-or-nothing: if
 *   that fails the install fails, the old SW stays in control, and nothing
 *   is purged. Non-critical statics are best-effort.
 * - Navigations: network-first (new deploys always win). Only a successful
 *   HTML response for / or /index.html may become the cached shell — a
 *   prerendered /manga/<slug>/ page or an error page must never overwrite
 *   it. Offline navigations fall back to the shell.
 * - Precached statics + hashed /assets/: cache-first (immutable by name).
 * - Images: stale-while-revalidate, capped by count and approximate bytes.
 *   <img> loads are no-cors, so cross-origin responses arrive opaque and
 *   can never be cached; files-host images are therefore re-issued by the
 *   SW as CORS requests (the files host sends ACAO for our origin) and
 *   only ok, non-opaque responses are cached. No force-revalidation: the
 *   HTTP cache (7d + SWR on the files host) is allowed to do its job.
 * - API JSON (files-host listings/.metadata): network-first with a short
 *   timeout when a cached copy exists, so new chapters are visible
 *   immediately online and the library still renders offline.
 * - Cache writes/trims never sit on the response path and never reject
 *   it: puts happen in waitUntil, trims are probabilistic, incremental
 *   and serialized per cache, and every write is guarded. */
const VERSION = 'carrot-__BUILD_VERSION__';
const SHELL = `${VERSION}-shell`;
const RUNTIME = `${VERSION}-runtime`;
const IMAGES = 'carrot-images-v1';
const API = 'carrot-api-v1';
const KEEP = new Set([SHELL, RUNTIME, IMAGES, API]);
const IMAGE_CAP = 120;
const IMAGE_BYTE_CAP = 80 * 1024 * 1024;
const RUNTIME_CAP = 60;
const API_CAP = 300;
const API_ORIGIN = 'https://files.karatsubascans.com';
const API_TIMEOUT_MS = 2500;
// Entry JS/CSS injected at build time by vite.config.ts.
const ENTRY_ASSETS = __PRECACHE_ASSETS__;
// Lazy route chunks (Reader/Manga/etc.), injected at build time:
// precached best-effort so core routes work offline on first visit.
const LAZY_ASSETS = __LAZY_ASSETS__;
// Critical: the app cannot boot offline without these.
const SHELL_PRECACHE = ['/index.html', ...ENTRY_ASSETS];
// Best-effort statics, served from the shell cache when present.
const STATIC_PRECACHE = ['/manifest.json', '/theme-init.js', '/placeholder.svg', '/logo192.png', '/logo512.png', '/favicon.ico'];
const STATIC_PATHS = new Set(STATIC_PRECACHE);

const isHtml = (res) => (res.headers.get('content-type') || '').includes('text/html');
/* Cacheable = ok + non-opaque. By default text/html is rejected: an SPA
 * fallback / error page must never poison a JS/CSS/image/API cache
 * entry. Only the shell document itself may be HTML (allowHtml). */
const cacheable = (res, allowHtml = false) =>
  !!res && res.ok && res.type !== 'opaque' && (allowHtml || !isHtml(res));
/* Shell sanity: the cached index must be our app shell (root mount
 * point), not a captive-portal / error / prerender page. Consumes the
 * passed clone. */
async function isShellDocument(res) {
  if (!cacheable(res, true) || !isHtml(res)) return false;
  try {
    // Bounded read: a body that stalls after headers must not hang
    // the caller (install precache is also abort-covered; navigation
    // shell refresh is not).
    const text = await Promise.race([
      res.text(),
      new Promise((_, reject) => { setTimeout(() => reject(new Error('shell read timeout')), 4000); }),
    ]);
    return text.includes('id="root"') && text.includes('/assets/');
  } catch { return false; }
}
const BEST_EFFORT_TIMEOUT_MS = 4000;
/* Timeout covers headers AND body: `consume(res)` runs while the
 * abort timer is still armed, so a response whose body stalls
 * mid-cache.put / mid-text() is aborted instead of hanging install
 * (clearing the timer when fetch() resolves only bounded headers). */
async function fetchWithTimeout(url, ms, consume) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(url, { cache: 'no-cache', signal: ctrl.signal });
    return await consume(res);
  } finally {
    clearTimeout(t);
  }
}

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(SHELL);
    // All-or-nothing shell precache: any failure rejects the install, so
    // the previous SW (and its caches) stay untouched — no purge of a
    // working shell for a broken deploy.
    await Promise.all(SHELL_PRECACHE.map((url) => fetchWithTimeout(url, 10000, async (res) => {
      const isIndex = url === '/index.html';
      if (isIndex ? !(await isShellDocument(res.clone())) : !cacheable(res)) {
        throw new Error(`shell precache failed: ${url} (${res && res.status})`);
      }
      await putWithQuotaRecovery(cache, url, res);
    })));
    // Shell is in: activate promptly. Best-effort precache (lazy chunks
    // + statics) runs under a hard deadline with per-fetch timeouts so
    // a hung connection can never block skipWaiting/activation.
    await self.skipWaiting();
    const bestEffort = Promise.all([...LAZY_ASSETS, ...STATIC_PRECACHE].map(async (url) => {
      try {
        await fetchWithTimeout(url, BEST_EFFORT_TIMEOUT_MS, async (res) => {
          if (cacheable(res)) await cache.put(url, res);
        });
      } catch { /* best-effort: timeout/quota/network all fine */ }
    }));
    await Promise.race([
      bestEffort,
      new Promise((resolve) => { setTimeout(resolve, BEST_EFFORT_TIMEOUT_MS + 1000); }),
    ]);
  })());
});
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      // Purge old versioned shell/runtime (and legacy versioned
      // image/API) caches; persistent image/API caches survive deploys.
      .then((keys) => Promise.all(keys
        .filter((k) => k.startsWith('carrot-') && !KEEP.has(k))
        .map((k) => caches.delete(k).catch(() => false))))
      .then(() => self.clients.claim()),
  );
});

/* --- Off-response-path cache maintenance ------------------------------- */
// Serialized per cache so concurrent trims can't interleave deletes.
const trimChains = new Map();
function scheduleTrim(cacheName, cap, byteCap = 0) {
  // Probabilistic: most writes skip trimming entirely; the cap is a soft
  // bound, checked often enough across many writes. cap 0 = uncapped.
  if (!cap || Math.random() > 0.1) return Promise.resolve();
  const prev = trimChains.get(cacheName) || Promise.resolve();
  const next = prev.then(() => trim(cacheName, cap, byteCap)).catch(() => { /* guarded */ });
  trimChains.set(cacheName, next);
  return next;
}

async function trim(cacheName, cap, byteCap = 0, maxEvict = 20) {
  const cache = await caches.open(cacheName);
  let keys = await cache.keys();
  // Incremental: evict at most maxEvict oldest entries per trim run
  // (quota recovery passes a much larger budget).
  let budget = maxEvict;
  for (let i = 0; budget > 0 && i < keys.length - cap; i += 1, budget -= 1) {
    await cache.delete(keys[i]).catch(() => false);
  }
  if (!byteCap || budget <= 0) return;
  // Byte-aware-ish: sum content-length (absent => rough 256 KiB guess)
  // and evict oldest until under the cap (still within the budget).
  keys = await cache.keys();
  const sizes = [];
  let total = 0;
  for (const key of keys) {
    const res = await cache.match(key).catch(() => null);
    const len = res ? Number(res.headers.get('content-length')) : 0;
    const size = len > 0 ? len : 256 * 1024;
    sizes.push(size); total += size;
  }
  for (let i = 0; budget > 0 && total > byteCap && i < keys.length; i += 1, budget -= 1) {
    await cache.delete(keys[i]).catch(() => false);
    total -= sizes[i];
  }
}

/* Quota recovery for shell writes: the shell must land even when the
 * persistent image/API caches have filled the origin quota. On put
 * failure, aggressively trim images + API (half caps, forced — not the
 * probabilistic scheduleTrim) and retry the put exactly once. */
async function putWithQuotaRecovery(cache, request, res) {
  const retry = res.clone();
  try {
    await cache.put(request, res);
  } catch (err) {
    // Only quota exhaustion earns the aggressive trim: a hung-network
    // abort (fetchWithTimeout) or any other put failure would evict
    // half the image/API caches and then fail the retry anyway.
    const isQuota = err && (err.name === 'QuotaExceededError' ||
      err.name === 'NS_ERROR_DOM_QUOTA_REACHED' || err.code === 22 || err.code === 1014);
    if (!isQuota) throw err;
    await Promise.all([
      trim(IMAGES, Math.floor(IMAGE_CAP / 2), Math.floor(IMAGE_BYTE_CAP / 2), 500).catch(() => {}),
      trim(API, Math.floor(API_CAP / 2), 0, 500).catch(() => {}),
    ]);
    await cache.put(request, retry); // throws to caller if still full
  }
}

/* Guarded cache write in waitUntil: a quota/put failure can never reject
 * or delay the response being served. `res` must be a clone the caller
 * does not need. */
function cachePut(e, cacheName, request, res, cap, byteCap = 0, allowHtml = false) {
  if (!cacheable(res, allowHtml)) return;
  e.waitUntil((async () => {
    try {
      const cache = await caches.open(cacheName);
      if (cacheName === SHELL) await putWithQuotaRecovery(cache, request, res);
      else await cache.put(request, res);
    } catch { /* quota etc.: caching is optional (shell already retried) */ }
    await scheduleTrim(cacheName, cap, byteCap);
  })());
}

/* Fetch a files-host image as CORS so the response is cacheable (the
 * page's own <img> request is no-cors => opaque). Default HTTP-cache
 * behaviour: no force-revalidation. If CORS somehow fails, fall back to
 * the original request so the image still displays (uncached). */
async function fetchImage(request, url) {
  if (url.origin === API_ORIGIN) {
    try {
      return await fetch(url.href, { mode: 'cors', credentials: 'omit' });
    } catch {
      return fetch(request);
    }
  }
  return fetch(request);
}

/* Skip the cache rewrite when the refresh is demonstrably the same
 * image: matching etag/last-modified (and content-length when both
 * send it), or — with no validators — same length and a cached copy
 * under a day old. Rewriting every viewed page/cover churns storage
 * and quota for zero benefit. */
function imageUnchanged(hit, res) {
  if (!hit) return false;
  const h = (r, n) => r.headers.get(n);
  const etag = h(hit, 'etag') && h(res, 'etag');
  const modified = h(hit, 'last-modified') && h(res, 'last-modified');
  const length = h(hit, 'content-length') && h(res, 'content-length');
  if (length && h(hit, 'content-length') !== h(res, 'content-length')) return false;
  if (etag || modified) {
    return (!etag || h(hit, 'etag') === h(res, 'etag')) &&
      (!modified || h(hit, 'last-modified') === h(res, 'last-modified'));
  }
  if (!length) return false;
  const date = Date.parse(h(hit, 'date') || '');
  return Number.isFinite(date) && Date.now() - date < 24 * 60 * 60 * 1000;
}

/* Stale-while-revalidate for images: serve cache instantly, refresh in
 * background (default cache mode, so fresh HTTP-cache entries cost no
 * network). Only ok/non-opaque refreshes replace the cached copy, and
 * unchanged refreshes (imageUnchanged) skip the rewrite entirely. */
function imageSWR(e, url) {
  const { request } = e;
  e.respondWith((async () => {
    const cache = await caches.open(IMAGES);
    const hit = await cache.match(request).catch(() => null);
    const refresh = fetchImage(request, url)
      .then((res) => {
        if (res.status === 404 || res.status === 410) {
          // Deleted upstream: evict so the stale copy is not served
          // forever by SWR.
          e.waitUntil(cache.delete(request).catch(() => false));
        } else if (cacheable(res) && !imageUnchanged(hit, res)) {
          cachePut(e, IMAGES, request, res.clone(), IMAGE_CAP, IMAGE_BYTE_CAP);
        }
        return res;
      })
      .catch(() => null);
    if (hit) { e.waitUntil(refresh); return hit; }
    const res = await refresh;
    if (res) return res;
    return new Response('Offline', { status: 504, statusText: 'Offline' });
  })());
}

/* Network-first API: online responses (new chapters!) win immediately;
 * with a cached copy, a short timeout falls back to it while the network
 * request continues in the background to refresh the cache. */
function apiNetworkFirst(e) {
  const { request } = e;
  e.respondWith((async () => {
    const cache = await caches.open(API);
    const hit = await cache.match(request).catch(() => null);
    const network = fetch(request, { cache: 'no-cache' })
      .then((res) => {
        if (res.status === 404 || res.status === 410) {
          // Deleted upstream: evict so a stale listing/.metadata is not
          // served from cache after the timeout race (mirrors images).
          e.waitUntil(cache.delete(request).catch(() => false));
        } else if (cacheable(res)) cachePut(e, API, request, res.clone(), API_CAP);
        return res;
      });
    if (!hit) {
      try { return await network; }
      catch { return new Response('Offline', { status: 504, statusText: 'Offline' }); }
    }
    const winner = await Promise.race([
      network.catch(() => null),
      new Promise((resolve) => { setTimeout(() => resolve(null), API_TIMEOUT_MS); }),
    ]);
    if (winner) return winner;
    e.waitUntil(network.catch(() => null)); // keep refreshing the cache
    return hit;
  })());
}

self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  const sameOrigin = url.origin === self.location.origin;

  if (request.mode === 'navigate') {
    e.respondWith((async () => {
      const isShellPath = sameOrigin && (url.pathname === '/' || url.pathname === '/index.html');
      const network = fetch(request).then(async (res) => {
        if (isShellPath && await isShellDocument(res.clone())) {
          cachePut(e, SHELL, '/index.html', res.clone(), 0, 0, true);
        }
        return res;
      });
      const shell = await caches.match('/index.html').catch(() => null);
      if (!shell) {
        try { return await network; }
        catch { return new Response('Offline', { status: 504, statusText: 'Offline' }); }
      }
      // Hung network must not blank the app: after ~3s serve the cached
      // shell while the fetch continues in waitUntil (and refreshes the
      // shell cache via cachePut above when it lands).
      const winner = await Promise.race([
        network.catch(() => null),
        new Promise((resolve) => { setTimeout(() => resolve(null), 3000); }),
      ]);
      if (winner) return winner;
      e.waitUntil(network.catch(() => null));
      return shell;
    })());
    return;
  }
  // Precached statics (theme-init, placeholder, manifest, logos):
  // shell cache first so they work offline, network fills misses.
  if (sameOrigin && STATIC_PATHS.has(url.pathname)) {
    e.respondWith((async () => {
      const cache = await caches.open(SHELL);
      const hit = await cache.match(url.pathname).catch(() => null);
      if (hit) return hit;
      const res = await fetch(request);
      if (cacheable(res)) cachePut(e, SHELL, url.pathname, res.clone(), 0);
      return res;
    })());
    return;
  }
  if (sameOrigin && url.pathname.startsWith('/assets/')) {
    e.respondWith((async () => {
      const hit = await caches.match(request).catch(() => null);
      if (hit) return hit;
      const res = await fetch(request);
      if (cacheable(res)) cachePut(e, RUNTIME, request, res.clone(), RUNTIME_CAP);
      return res;
    })());
    return;
  }
  if (request.destination === 'image' || /\.(jpe?g|png|webp|gif|avif|svg)$/i.test(url.pathname)) {
    // Only same-origin and files-host images are handled; other
    // cross-origin images pass through untouched (opaque, uncacheable).
    if (sameOrigin || url.origin === API_ORIGIN) imageSWR(e, url);
    return;
  }
  // Files-host JSON: directory listings + .metadata (never images, above).
  if (url.origin === API_ORIGIN) {
    apiNetworkFirst(e);
  }
  // Everything else: network, untouched.
});
