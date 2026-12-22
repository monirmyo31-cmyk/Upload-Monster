// Offline support: the app shell is cached so it opens on the lot with weak signal.
const CACHE = 'um-v8';
const FILES = ['./', './index.html', './styles.css', './manifest.webmanifest', './js/specs.js', './js/cl-areas.js', './js/core.js', './js/photo-reader.mjs', './js/vendor/anthropic-sdk.mjs', './js/store.js', './js/app.js', './icons/icon.svg', './icons/icon-192.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (u.origin !== location.origin || u.pathname.includes('/api/')) return; // VIN lookups and photo reading always go to the network
  e.respondWith(fetch(e.request).then(r => { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); return r; }).catch(() => caches.match(e.request)));
});
