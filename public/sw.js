'use strict';
const CACHE_NAME = 'iet-one-shell-v2';
const SHELL_ASSETS = [
  '/', '/index.html', '/app.js', '/routes.js', '/styles.css', '/manifest.json',
  '/logo.png', '/icons/iet-one-180.png', '/icons/iet-one-192.png', '/icons/iet-one-512.png'
];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(SHELL_ASSETS)));
  self.skipWaiting();
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('iet-one-shell-') && key !== CACHE_NAME).map(key => caches.delete(key)))));
  self.clients.claim();
});
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  const url = new URL(request.url);
  if (url.pathname.startsWith('/api/')) return;
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(() => caches.match('/index.html')));
    return;
  }
  if (!SHELL_ASSETS.includes(url.pathname)) return;
  event.respondWith(caches.match(request).then(async cached => {
    try {
      const response = await fetch(request);
      if (response.ok) caches.open(CACHE_NAME).then(cache => cache.put(request, response.clone()));
      return response;
    } catch {
      return cached || Response.error();
    }
  }));
});
