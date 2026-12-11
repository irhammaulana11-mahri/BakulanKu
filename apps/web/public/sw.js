// Offline fallback only. Pages and API responses are never cached: they hold personal data.
// What is kept is the "Tidak ada sinyal" page (/offline) and the stylesheet(s) it links to, so that page looks right without
// a connection. Nothing else. There is no queue of orders, stock changes or cash entries (they need a connection).
const CACHE = 'bakulanku-offline-v2';
const OFFLINE = '/offline';
const STATIC_CSS = /^\/_next\/static\/.+\.css$/;

/** The same-origin stylesheets a page links to. */
function stylesheetsOf(html) {
  const found = [];
  for (const tag of html.match(/<link\b[^>]*>/g) ?? []) {
    if (!/\brel="stylesheet"/.test(tag)) continue;
    const href = tag.match(/\bhref="([^"]+)"/)?.[1];
    if (!href) continue;
    const url = new URL(href, self.location.origin);
    if (url.origin === self.location.origin && STATIC_CSS.test(url.pathname)) found.push(url.pathname + url.search);
  }
  return found;
}

async function keepOfflinePage() {
  const cache = await caches.open(CACHE);
  const response = await fetch(OFFLINE);
  if (!response.ok) throw new Error('offline page not available');
  const sheets = stylesheetsOf(await response.clone().text());
  await cache.put(OFFLINE, response);
  await Promise.all(sheets.map((sheet) => cache.add(sheet)));
}

self.addEventListener('install', (event) => {
  event.waitUntil(keepOfflinePage());
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)))),
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(() => caches.match(OFFLINE)));
    return;
  }
  // A stylesheet is answered from the cache only when the network fails, and only if it was kept with the offline page.
  const url = new URL(request.url);
  if (url.origin === self.location.origin && STATIC_CSS.test(url.pathname)) {
    event.respondWith(fetch(request).catch(async () => (await caches.match(request)) ?? Response.error()));
  }
});
