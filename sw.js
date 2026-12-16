// Service worker: приложение и карта работают без интернета.
//  - плитки карты: сначала из памяти, иначе из сети (и сохраняю);
//  - файлы приложения: сначала из сети (чтобы видеть правки), без сети - из памяти.
const TILE_CACHE = 'f1b-tiles-v1', APP_CACHE = 'f1b-app-v2';
const TILE_HOSTS = ['server.arcgisonline.com'];
self.addEventListener('install', (e) => { self.skipWaiting(); });
self.addEventListener('activate', (e) => { e.waitUntil(self.clients.claim()); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (TILE_HOSTS.some((h) => u.hostname.endsWith(h))) {
    e.respondWith(caches.open(TILE_CACHE).then(async (c) => {
      const hit = await c.match(e.request.url);
      if (hit) return hit;
      const r = await fetch(e.request);
      if (r.ok || r.type === 'opaque') c.put(e.request.url, r.clone());
      return r;
    }));
    return;
  }
  // no-cache: всегда спросить сервер, не изменился ли файл (иначе iPhone держит старое до 10 мин)
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then((r) => {
    if (r.ok) { const cl = r.clone(); caches.open(APP_CACHE).then((c) => c.put(e.request, cl)); }
    return r;
  }).catch(() => caches.match(e.request)));
});
