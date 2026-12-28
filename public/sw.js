const CACHE = 'medcast-shell-v0120';
const ROOT = new URL('./', self.registration.scope);
const CORE = [new URL('./', ROOT).href, new URL('./index.html', ROOT).href, new URL('./manifest.webmanifest', ROOT).href, new URL('./medcast-icon-192.png', ROOT).href, new URL('./medcast-icon-512.png', ROOT).href, new URL('./medcast-icon.svg', ROOT).href];
self.addEventListener('install', event => { event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(CORE)).then(() => self.skipWaiting())); });
self.addEventListener('activate', event => { event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('medcast-shell-') && key !== CACHE).map(key => caches.delete(key)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(caches.match(request).then(cached => cached || fetch(request).then(response => {
    if (response.ok && (request.destination === 'script' || request.destination === 'style' || request.destination === 'font' || request.mode === 'navigate')) {
      const copy = response.clone(); void caches.open(CACHE).then(cache => cache.put(request, copy));
    }
    return response;
  }).catch(() => caches.match(new URL('./index.html', self.registration.scope).href))));
});
