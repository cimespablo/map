const CACHE = 'rodriguez-v1';  // subir el número al publicar cambios
const LEAFLET = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/';
const SHELL = ['/', '/app.js', '/app.css', '/manifest.json', '/icon-192.png', '/icon-512.png',
  LEAFLET + 'leaflet.min.css', LEAFLET + 'leaflet.min.js'];
self.addEventListener('install', e => e.waitUntil(
  caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim())));
// Responde desde caché (rápido con mala señal) y actualiza en segundo plano
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  const propio = u.origin === location.origin && !u.pathname.startsWith('/api/');
  if (e.request.method !== 'GET' || !(propio || u.href.startsWith(LEAFLET))) return;
  const red = fetch(e.request).then(async r => {
    if (r.ok) await (await caches.open(CACHE)).put(e.request, r.clone());
    return r;
  });
  e.waitUntil(red.catch(() => {}));
  e.respondWith(caches.match(e.request).then(c => c ||
    red.catch(() => e.request.mode === 'navigate' ? caches.match('/') : Response.error())));
});
