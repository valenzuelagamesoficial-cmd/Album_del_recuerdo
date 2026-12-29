// Permite abrir el álbum sin internet. Primero intenta la red; si no hay, usa la copia guardada.
const CACHE = 'album-v1';
const FILES = ['./', 'index.html', 'css/styles.css', 'favicon.svg', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png',
  ...['main', 'core', 'local', 'zip', 'effects', 'player', 'gallery', 'timeline', 'upload', 'messages', 'pdf', 'admin'].map((n) => `js/${n}.js`)];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin || request.url.endsWith('regalo.album')) return;
  event.respondWith(fetch(request).then((response) => {
    if (response.ok) {
      const copy = response.clone();
      caches.open(CACHE).then((cache) => cache.put(request, copy));
    }
    return response;
  }).catch(() => caches.match(request, { ignoreSearch: true })));
});
