// Přehledný IS service worker: offline app shell + push notifications. Never touches /api.
// VERSION and ASSETS are filled in at build time (see vite.config.ts).
const VERSION = '__VERSION__';
const ASSETS = ['__ASSETS__'];
const CACHE_NAME = `prehledny-is-${VERSION}`;
const SHELL_URLS = ['/', '/manifest.webmanifest', '/icon.svg', '/apple-touch-icon.png', '/icon-192.png', '/favicon.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll([...SHELL_URLS, ...ASSETS].map((u) => new Request(u, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

async function fromCache(request) {
  const cache = await caches.open(CACHE_NAME);
  // Every page is the same shell, so it opens instantly even while the server is waking up
  const isPage = request.mode === 'navigate' && !/\.\w+$/.test(new URL(request.url).pathname);
  const hit = await cache.match(isPage ? '/' : request);
  if (hit) return hit;
  const res = await fetch(request);
  if (!isPage && res.ok && !(res.headers.get('content-type') || '').includes('text/html')) {
    cache.put(request, res.clone()).catch(() => {});
  }
  return res;
}

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) {
    return;
  }
  event.respondWith(fromCache(event.request));
});

self.addEventListener('push', (event) => {
  let msg = {};
  try {
    msg = event.data.json();
  } catch {
    // Still show something: iOS revokes the subscription after silent pushes
  }
  event.waitUntil(
    self.registration.showNotification(msg.title || 'Přehledný IS', {
      body: msg.body || 'Něco se změnilo v ISu.',
      tag: msg.tag,
      icon: '/icon-192.png',
      data: { url: msg.url || '/' },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || '/', self.location.origin).href;
  event.waitUntil(
    (async () => {
      const [open] = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      if (!open) return self.clients.openWindow(url);
      await open.focus();
      return open.navigate(url).catch(() => self.clients.openWindow(url));
    })()
  );
});
