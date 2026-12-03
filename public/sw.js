'use strict';
const CACHE_NAME = 'iet-one-shell-v5';
const isLocalhost = Boolean(
  self.location.hostname === 'localhost' ||
  self.location.hostname === '127.0.0.1' ||
  self.location.hostname.endsWith('.localhost')
);

const SHELL_ASSETS = [
  '/', '/index.html', '/app.js', '/routes.js', '/icons.js', '/styles.css', '/manifest.json',
  '/admin-portal-ui.js', '/principal-portal-ui.js', '/hod-portal-ui.js',
  '/faculty-portal-ui.js', '/student-portal-ui.js',
  '/logo.png', '/icons/iet-one-180.png', '/icons/iet-one-192.png', '/icons/iet-one-512.png'
];

self.addEventListener('install', event => {
  if (isLocalhost) {
    self.skipWaiting();
    return;
  }
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(SHELL_ASSETS)).catch(err => {
      console.warn('SW cache pre-fill warning:', err);
    })
  );
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys => Promise.all(
      keys.filter(key => key !== CACHE_NAME || isLocalhost).map(key => caches.delete(key))
    )).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // STRICT RULE 1: Never intercept or cache on localhost (pure native network)
  if (isLocalhost) return;

  // STRICT RULE 2: Never cache or intercept /api/* requests in Service Worker
  if (url.pathname.startsWith('/api/')) return;

  // Network-First strategy for HTML, JS, CSS, and Shell Assets:
  // Fresh content from network whenever online, instant fallback to cache when offline
  event.respondWith(
    fetch(request)
      .then(networkResponse => {
        if (networkResponse && networkResponse.status === 200) {
          const responseToCache = networkResponse.clone();
          caches.open(CACHE_NAME).then(cache => {
            cache.put(request, responseToCache);
          });
        }
        return networkResponse;
      })
      .catch(async () => {
        const cachedResponse = await caches.match(request);
        if (cachedResponse) return cachedResponse;
        if (request.mode === 'navigate') {
          return caches.match('/index.html');
        }
        return new Response('Network offline and asset not in cache', {
          status: 503,
          statusText: 'Service Unavailable',
          headers: { 'Content-Type': 'text/plain' }
        });
      })
  );
});
