const CACHE_NAME = 'krikbuzz-live-v2';
const APP_SHELL = ['/', '/index.html', '/manifest.webmanifest'];

/**
 * Caches the page plus every hashed script, stylesheet and font it references, so a fan who loaded the
 * app once can reopen it offline even if the service worker only took control after those files loaded.
 * Asset names are read from the built index.html, because Vite hashes them on every build.
 */
async function precacheShell(cache) {
  await cache.addAll(APP_SHELL);
  const html = await (await fetch('/index.html')).text();
  const assets = new Set(html.match(/\/assets\/[^"')\s]+/g) || []);
  for (const sheet of [...assets].filter((a) => a.endsWith('.css'))) {
    const css = await (await fetch(sheet)).text();
    for (const font of css.match(/\/assets\/[^"')\s]+\.woff2/g) || []) assets.add(font);
  }
  await Promise.allSettled([...assets].map((asset) => cache.add(asset)));
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(precacheShell).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Never intercept API or WebSocket requests
  if (url.pathname.startsWith('/api') || url.pathname.startsWith('/ws')) {
    return;
  }

  event.respondWith(
    fetch(request)
      .then((response) => {
        if (request.method === 'GET' && response.status === 200) {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
        }
        return response;
      })
      .catch(() => caches.match(request).then((cached) => cached || caches.match('/index.html')))
  );
});

