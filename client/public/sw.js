/*
 * QueueEase service worker — conservative PWA shell caching.
 *
 * Security rule: this worker NEVER caches API responses, Socket.IO traffic,
 * authenticated requests, or any response that is not a public static asset
 * from this origin. Only the public app shell, manifest, icons and hashed
 * build assets under /assets/ are eligible for the cache.
 */

const STATIC_CACHE = 'queueease-static-v1';
const PRECACHE_URLS = [
  '/',
  '/manifest.webmanifest',
  '/favicon.svg',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-512.png',
  '/icons/apple-touch-icon.png',
];
const PRECACHE_PATHS = new Set(PRECACHE_URLS);

function isBypassed(request, url) {
  if (request.method !== 'GET') return true;
  if (url.origin !== self.location.origin) return true;
  if (url.pathname.startsWith('/api') || url.pathname.startsWith('/socket.io')) return true;
  // Never store or serve authenticated requests from the cache.
  if (request.headers.has('authorization')) return true;
  // Navigations are handled as network-first with the public app shell as an
  // offline fallback; their responses are never cached keyed by route or auth.
  if (request.mode === 'navigate') return false;
  if (request.credentials === 'include' && !PRECACHE_PATHS.has(url.pathname)) {
    return true;
  }
  return false;
}

function isCacheablePublicAsset(url) {
  if (PRECACHE_PATHS.has(url.pathname)) return true;
  if (url.pathname.startsWith('/assets/')) return true;
  return false;
}

function isSafeResponse(response) {
  if (!response) return false;
  if (!response.ok || response.type !== 'basic') return false;
  const cacheControl = response.headers.get('cache-control') || '';
  if (/no-store|private/i.test(cacheControl)) return false;
  const contentType = response.headers.get('content-type') || '';
  if (/application\/json/i.test(contentType)) return false;
  return true;
}

async function cacheFirstStatic(request) {
  const cache = await caches.open(STATIC_CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (isSafeResponse(response)) {
    cache.put(request, response.clone()).catch(() => {});
  }
  return response;
}

async function networkFirstNavigation(request) {
  try {
    const response = await fetch(request);
    // A network navigation is always preferred. The SPA shell is cached
    // separately as a public static file; API content is never inlined here.
    if (isSafeResponse(response) && response.headers.get('content-type')?.includes('text/html')) {
      const cache = await caches.open(STATIC_CACHE);
      cache.put('/', response.clone()).catch(() => {});
    }
    return response;
  } catch {
    const cache = await caches.open(STATIC_CACHE);
    const fallback = await cache.match('/');
    if (fallback) return fallback;
    throw new Error('Offline and no cached app shell is available.');
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('queueease-') && key !== STATIC_CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);

  if (isBypassed(request, url)) return;

  if (request.mode === 'navigate') {
    event.respondWith(networkFirstNavigation(request));
    return;
  }

  if (isCacheablePublicAsset(url)) {
    event.respondWith(cacheFirstStatic(request));
  }
});
