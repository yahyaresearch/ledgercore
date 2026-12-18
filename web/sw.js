const CACHE_NAME = 'ledgercore-shell-v1';
const STATIC_ASSETS = ['/', '/index.html', '/favicon.svg', '/styles/tokens.css', '/styles/base.css', '/styles/components.css', '/styles/layout.css'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((c) => c.addAll(STATIC_ASSETS)));
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (url.pathname.startsWith('/api/')) return;
  event.respondWith(caches.match(event.request).then((cached) => cached || fetch(event.request)));
});

