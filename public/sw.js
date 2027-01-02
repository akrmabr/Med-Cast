const CACHE = 'medcast-shell-v0149';
// Google Fonts live in their own cache so that app updates do not download them again.
const FONTS = 'medcast-fonts-v1';
const FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];
const ROOT = new URL('./', self.registration.scope);
const APP_SHELL = new URL('./index.html', ROOT).href;
const CORE = [
  './manifest.webmanifest',
  './medcast-icon-192.png',
  './medcast-icon-512.png',
  './medcast-icon.svg',
  './mictest.html'
].map(path => new URL(path, ROOT).href);

const matches = (text, pattern, base) =>
  [...text.matchAll(pattern)].map(found => new URL(found[1], base).href);

async function keepFont(cache, url) {
  const cached = await cache.match(url, { ignoreVary: true });
  if (cached) return cached.clone();
  const response = await fetch(url);
  if (response.ok) await cache.put(url, response.clone());
  return response;
}

// Stores everything the studio needs to open with no internet: the page,
// its built scripts and styles, and the fonts those styles point to.
async function precache() {
  const cache = await caches.open(CACHE);
  const page = await fetch(APP_SHELL, { cache: 'reload' });
  if (!page.ok) throw new Error('app page unavailable');
  const html = await page.clone().text();
  const assets = matches(html, /(?:src|href)="([^"]*assets\/[^"]+)"/g, APP_SHELL);
  await cache.addAll([...CORE, ...assets]);

  const imports = [];
  for (const url of assets.filter(asset => asset.endsWith('.css'))) {
    const css = await (await cache.match(url, { ignoreVary: true })).text();
    const urls = matches(css, /url\(\s*['"]?((?!data:)[^'")\s]+)['"]?\s*\)/g, url);
    await cache.addAll(urls.filter(item => new URL(item).origin === self.location.origin));
    imports.push(...matches(css, /["'(](https:\/\/fonts\.googleapis\.com\/[^"')]+)/g, url));
  }

  // The page goes in last, so a stored page always has its files.
  await cache.put(APP_SHELL, page.clone());
  await cache.put(ROOT.href, page);

  // Online fonts are a bonus: a failure here must not block the install.
  const fonts = await caches.open(FONTS);
  await Promise.allSettled(imports.map(async url => {
    const css = await (await keepFont(fonts, url)).text();
    const files = matches(css, /url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\)/g, url);
    await Promise.allSettled(files.map(file => keepFont(fonts, file)));
  }));
}

self.addEventListener('install', event => {
  event.waitUntil(precache().then(() => self.skipWaiting()));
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

// The newest page when the network answers; the stored one when it does not
// answer, or is still silent after a few seconds.
async function openPage(event) {
  const cached = await caches.match(APP_SHELL, { ignoreVary: true });
  const network = fetch(event.request).then(async response => {
    if (response.ok) {
      const cache = await caches.open(CACHE);
      await cache.put(APP_SHELL, response.clone());
    }
    return response;
  });
  if (!cached) return network;
  event.waitUntil(network.catch(() => undefined));
  const slow = new Promise(resolve => setTimeout(() => resolve(cached.clone()), 4000));
  return Promise.race([
    network.then(response => (response.ok ? response : cached.clone())).catch(() => cached.clone()),
    slow
  ]);
}

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (FONT_HOSTS.includes(url.hostname)) {
    event.respondWith(caches.open(FONTS).then(cache => keepFont(cache, request.url)));
    return;
  }
  if (url.origin !== self.location.origin) return;

  // Only the studio page itself is treated as the app; other pages load as they are.
  if (request.mode === 'navigate' && (url.pathname === ROOT.pathname || url.pathname === new URL(APP_SHELL).pathname)) {
    event.respondWith(openPage(event));
    return;
  }

  // Hashed build assets are safe to serve cache-first.
  event.respondWith(
    caches.match(request, { ignoreVary: true }).then(cached => cached || fetch(request).then(response => {
      if (response.ok && ['script', 'style', 'font', 'image'].includes(request.destination)) {
        const copy = response.clone();
        void caches.open(CACHE).then(cache => cache.put(request, copy));
      }
      return response;
    }))
  );
});
