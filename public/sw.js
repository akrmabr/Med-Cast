const CACHE = 'medcast-shell-v0137';
const ROOT = new URL('./', self.registration.scope);
const APP_SHELL = new URL('./index.html', ROOT).href;
const CORE = [
  ROOT.href,
  APP_SHELL,
  new URL('./manifest.webmanifest', ROOT).href,
  new URL('./medcast-icon-192.png', ROOT).href,
  new URL('./medcast-icon-512.png', ROOT).href,
  new URL('./medcast-icon.svg', ROOT).href
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(cache => cache.addAll(CORE))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys.filter(key => key.startsWith('medcast-shell-') && key !== CACHE)
          .map(key => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Always check the network for navigations so an installed PWA receives
  // the latest release instead of being pinned to a cached index.html.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then(response => {
          if (response.ok) {
            const copy = response.clone();
            void caches.open(CACHE).then(cache => cache.put(APP_SHELL, copy));
          }
          return response;
        })
        .catch(async () => (await caches.match(APP_SHELL)) || Response.error())
    );
    return;
  }

  // Hashed build assets are safe to serve cache-first.
  event.respondWith(
    caches.match(request).then(cached => cached || fetch(request).then(response => {
      if (response.ok && ['script', 'style', 'font', 'image'].includes(request.destination)) {
        const copy = response.clone();
        void caches.open(CACHE).then(cache => cache.put(request, copy));
      }
      return response;
    }))
  );
});
