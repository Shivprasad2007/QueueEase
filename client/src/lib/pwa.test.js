import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const here = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.resolve(here, '../../public');
const clientDir = path.resolve(here, '../..');

function readPublic(filename) {
  return fs.readFileSync(path.join(publicDir, filename), 'utf8');
}

function pngSize(filePath) {
  const buffer = fs.readFileSync(filePath);
  const signature = buffer.subarray(0, 8).toString('hex');
  expect(signature).toBe('89504e470d0a1a0a');
  return {
    width: buffer.readUInt32BE(16),
    height: buffer.readUInt32BE(20),
    bytes: buffer.length,
  };
}

function parseManifest() {
  return JSON.parse(readPublic('manifest.webmanifest'));
}

function loadServiceWorker() {
  const source = readPublic('sw.js');
  const listeners = {};
  const cacheStore = new Map();
  const fetchCalls = [];

  const caches = {
    async open(name) {
      if (!cacheStore.has(name)) cacheStore.set(name, new Map());
      const store = cacheStore.get(name);
      return {
        async match(request) {
          const url = typeof request === 'string' ? request : request.url;
          return store.get(url);
        },
        async put(request, response) {
          const url = typeof request === 'string' ? request : request.url;
          store.set(url, response);
        },
        async addAll(urls) {
          for (const url of urls) store.set(url, { ok: true, type: 'basic', url });
        },
      };
    },
    async keys() {
      return [...cacheStore.keys()];
    },
    async delete(name) {
      return cacheStore.delete(name);
    },
  };

  async function fetchMock(request) {
    fetchCalls.push(request.url);
    const contentType = /\.json(\?|$)/.test(request.url)
      ? 'application/json'
      : /\.m?js(\?|$)/.test(request.url)
        ? 'text/javascript'
        : 'text/html';
    return {
      ok: true,
      type: 'basic',
      url: request.url,
      headers: {
        get(name) {
          if (name.toLowerCase() === 'content-type') return contentType;
          return null;
        },
      },
      clone() {
        return this;
      },
    };
  }

  const self = {
    location: { origin: 'https://queueease.test' },
    addEventListener(type, handler) {
      listeners[type] = handler;
    },
    skipWaiting: async () => {},
    clients: { claim: async () => {} },
  };

  const context = vm.createContext({
    self,
    caches,
    fetch: fetchMock,
    URL,
    Promise,
  });
  vm.runInContext(source, context, { filename: 'public/sw.js' });

  return { listeners, cacheStore, fetchCalls };
}

function requestLike(url, overrides = {}) {
  const headers = new Map();
  const request = {
    url,
    method: 'GET',
    mode: 'cors',
    credentials: 'same-origin',
    headers: {
      has(name) {
        return headers.has(name.toLowerCase());
      },
    },
    ...overrides,
  };
  if (overrides.headers) request.headers = overrides.headers;
  return request;
}

function dispatchFetch(listeners, request) {
  let responded = null;
  const event = {
    request,
    respondWith(promise) {
      responded = promise;
    },
  };
  listeners.fetch(event);
  return responded;
}

describe('PWA manifest, icons and production-only registration', () => {
  it('declares installable icons with dimensions matching the real PNG files', () => {
    const manifest = parseManifest();
    expect(manifest.name).toMatch(/QueueEase/);
    expect(manifest.short_name).toBe('QueueEase');
    expect(manifest.start_url).toBe('/');
    expect(manifest.display).toBe('standalone');
    expect(manifest.theme_color).toBeTruthy();

    const expected = [
      ['/icons/icon-192.png', 192],
      ['/icons/icon-512.png', 512],
      ['/icons/icon-maskable-512.png', 512],
    ];
    for (const [src, size] of expected) {
      const entry = manifest.icons.find((icon) => icon.src === src);
      expect(entry, `${src} should be listed in the manifest`).toBeTruthy();
      expect(entry.sizes).toBe(`${size}x${size}`);
      const actual = pngSize(path.join(publicDir, src.replace(/^\//, '')));
      expect(actual).toMatchObject({ width: size, height: size });
    }

    const maskable = manifest.icons.find((icon) => icon.purpose === 'maskable');
    expect(maskable).toBeTruthy();
    expect(pngSize(path.join(publicDir, 'icons/apple-touch-icon.png'))).toMatchObject({
      width: 180,
      height: 180,
    });
  });

  it('links the manifest and icons from index.html', () => {
    const html = fs.readFileSync(path.join(clientDir, 'index.html'), 'utf8');
    expect(html).toContain('rel="manifest" href="/manifest.webmanifest"');
    expect(html).toContain('rel="apple-touch-icon" href="/icons/apple-touch-icon.png"');
    expect(html).toContain('name="theme-color"');
  });

  it('registers the service worker only in production builds', () => {
    const main = fs.readFileSync(path.join(clientDir, 'src/main.jsx'), 'utf8');
    expect(main).toMatch(/import\.meta\.env\.PROD/);
    expect(main).toContain("navigator.serviceWorker.register('/sw.js')");
  });
});

describe('service worker caching policy', () => {
  it('bypasses API, socket, non-GET, cross-origin and authenticated requests', () => {
    const { listeners } = loadServiceWorker();
    const cases = [
      requestLike('https://queueease.test/api/customer/tokens'),
      requestLike('https://queueease.test/api/admin/analytics'),
      requestLike('https://queueease.test/socket.io/?EIO=4&transport=polling'),
      requestLike('https://queueease.test/icons/icon-192.png', { method: 'POST' }),
      requestLike('https://cdn.example.com/assets/app.js'),
      requestLike('https://queueease.test/assets/app.js', {
        headers: { has: (name) => name.toLowerCase() === 'authorization' },
      }),
      requestLike('https://queueease.test/private.json', { credentials: 'include' }),
    ];
    for (const request of cases) {
      expect(dispatchFetch(listeners, request), request.url).toBeNull();
    }
  });

  it('caches only safe public static assets', async () => {
    const { listeners, cacheStore, fetchCalls } = loadServiceWorker();
    const request = requestLike('https://queueease.test/assets/index-abc123.js');
    const promise = dispatchFetch(listeners, request);
    expect(promise).toBeTruthy();
    const response = await promise;
    expect(response.ok).toBe(true);
    expect(fetchCalls).toContain(request.url);

    const cache = cacheStore.get('queueease-static-v1');
    expect(cache.has(request.url)).toBe(true);

    // A second request is served from the cache without another network call.
    const before = fetchCalls.length;
    await dispatchFetch(listeners, request);
    expect(fetchCalls.length).toBe(before);
  });

  it('uses network-first navigation and never caches JSON responses', async () => {
    const { listeners, cacheStore, fetchCalls } = loadServiceWorker();
    const navigation = requestLike('https://queueease.test/app/customer/history', {
      mode: 'navigate',
      credentials: 'include',
    });
    const response = await dispatchFetch(listeners, navigation);
    expect(response.ok).toBe(true);
    expect(fetchCalls).toContain(navigation.url);

    const cache = cacheStore.get('queueease-static-v1');
    expect(cache.has('/')).toBe(true);
    expect(cache.has(navigation.url)).toBe(false);

    const jsonListeners = loadServiceWorker();
    // Even under /assets/, a JSON content-type is never stored.
    const jsonRequest = requestLike('https://queueease.test/assets/data.json');
    const jsonResponse = await dispatchFetch(jsonListeners.listeners, jsonRequest);
    expect(jsonResponse).toBeTruthy();
    const jsonCache = jsonListeners.cacheStore.get('queueease-static-v1');
    expect(jsonCache?.has(jsonRequest.url) ?? false).toBe(false);
  });
});
