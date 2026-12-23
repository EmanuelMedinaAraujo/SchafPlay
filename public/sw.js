const CACHE_NAME = 'schafplay-v1';

// The deploy base ('/', or '/<repo>/' on GitHub Pages). The build
// (vite.config.ts, sw-version-injector) rewrites this to match `base`.
const BASE = '/';

// The build (vite.config.ts, sw-version-injector) replaces this list with
// the full set of hashed assets (base-prefixed) so the app works offline even
// if a file was never fetched while online.
const PRECACHE = [
  '/',
  '/index.html',
  '/icon-192.png',
  '/icon-512.png',
  '/manifest.json',
];

// The app requests public files without the `?v=` content hash the build adds
// to their precache entry; this maps each path to its exact cache key.
const PRECACHE_KEYS = new Map(PRECACHE.map((url) => [url.split('?')[0], url]));

/** Exact-key lookup for precached files. `ignoreSearch` makes Chromium scan
 * the whole cache on every request (about 10x slower), so it is only the
 * fallback, for entries cached at runtime. */
async function matchCached(request) {
  const key = PRECACHE_KEYS.get(new URL(request.url).pathname);
  const hit = key && (await caches.match(key, { cacheName: CACHE_NAME, ignoreVary: true }));
  return hit || caches.match(request, { ignoreVary: true, ignoreSearch: true });
}

// Fetch with a timeout so a navigation never hangs on a slow/unreachable
// network. A hand-rolled AbortController rather than AbortSignal.timeout(),
// which iOS < 16 lacks.
function fetchWithTimeout(request, timeoutMs) {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);
  return fetch(request, { signal: controller.signal })
    .then((response) => {
      clearTimeout(id);
      return response;
    })
    .catch((err) => {
      clearTimeout(id);
      throw err;
    });
}

// Entries whose content can never change under the same URL: Vite's
// hash-named build output, and public files the build stamps with a
// content-hash `?v=` query. Everything else (index.html, the base URL,
// manifest.json) is always refetched.
function isImmutable(url) {
  return url.startsWith(BASE + 'assets/') || url.includes('?v=');
}

/** Look up `url` (exact key, query included) in the caches of earlier versions. */
async function matchPrevious(url) {
  const keys = (await caches.keys()).filter((key) => key !== CACHE_NAME);
  for (const key of keys) {
    const hit = await (await caches.open(key)).match(url, { ignoreVary: true });
    if (hit) return hit;
  }
  return undefined;
}

self.addEventListener('install', (event) => {
  // Incremental precache: an update copies every unchanged immutable entry
  // from the previous cache and downloads only what changed, instead of
  // refetching the whole app (~1 MB+) on every deploy. Immutable entries
  // missing from the old caches go through the HTTP cache (the page has
  // usually just loaded them); mutable ones bypass it.
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      try {
        await Promise.all(
          PRECACHE.map(async (url) => {
            const immutable = isImmutable(url);
            const previous = immutable ? await matchPrevious(url) : undefined;
            if (previous) return cache.put(url, previous);
            const response = await fetch(new Request(url, { cache: immutable ? 'default' : 'reload' }));
            if (!response.ok) throw new Error(`[SW] Precache of ${url} failed: ${response.status}`);
            return cache.put(url, response);
          })
        );
      } catch (err) {
        // Like cache.addAll(): all or nothing, so a failed install never
        // leaves a half-filled cache behind for the next attempt.
        await caches.delete(CACHE_NAME);
        throw err;
      }
    })()
  );
  // #61: don't skipWaiting() here — wait for the page to post SKIP_WAITING
  // (via checkForUpdate) so updates only apply on explicit user action.
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)))
    )
  );
  self.clients.claim();
});

// Activated only when the page posts SKIP_WAITING (see checkForUpdate).
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  // Navigation: cache-first (offline-first). Falls back to network only
  // when nothing is cached yet.
  if (request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        const cached =
          (await caches.match(BASE + 'index.html', { ignoreVary: true })) ||
          (await caches.match(BASE, { ignoreVary: true })) ||
          (await caches.match(request, { ignoreVary: true }));
        if (cached) return cached;
        try {
          const networkResponse = await fetchWithTimeout(request, 3000);
          return networkResponse;
        } catch {
          return Response.error();
        }
      })()
    );
    return;
  }

  // Only cache GET requests of same origin to avoid caching external APIs/WebRTC connections.
  const isSameOrigin = request.url.startsWith(self.location.origin);
  const isGet = request.method === 'GET';

  // Anything else (cross-origin, non-GET) is left to the browser.
  if (!isSameOrigin || !isGet) return;

  // The manual's intro videos stream with Range requests; a cached full
  // response would answer those with the whole file, which iOS Safari refuses
  // to play. Leave them to the browser; offline, the player fails to load
  // and the manual drops it.
  if (new URL(request.url).pathname.startsWith(BASE + 'manual/') && request.url.endsWith('.mp4')) return;

  event.respondWith(
    matchCached(request).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((response) => {
        // If response is valid, cache it dynamically
        if (response && response.status === 200) {
          const responseToCache = response.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(request, responseToCache);
          });
        }
        return response;
      });
    })
  );
});
