// Service worker (App_v4): приложение и карта работают без интернета.
//  - плитки карты: сначала из памяти, иначе из сети (и сохраняю);
//  - файлы приложения: сначала из сети, без сети - из памяти.
// ВАЖНО для iPhone: запрос страницы (navigate) нельзя передавать в fetch() с настройками -
// Safari/Bluefy на этом падали, и показывалась старая страница из памяти. Поэтому
// здесь запросы делаются заново по адресу (строкой).
const BUILD = 12;
const TILE_CACHE = 'f1b-tiles-v1', APP_CACHE = 'f1b-app-b' + BUILD;
const TILE_HOSTS = ['server.arcgisonline.com'];

self.addEventListener('install', () => { self.skipWaiting(); });
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    // старые копии приложения - удалить (карты оставить)
    for (const k of await caches.keys()) if (k !== TILE_CACHE && k !== APP_CACHE) await caches.delete(k);
    await self.clients.claim();
    // открытые страницы - перезагрузить уже с новыми файлами
    for (const c of await self.clients.matchAll({ type: 'window' })) { try { c.navigate(c.url); } catch (x) { /* пусто */ } }
  })());
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const u = new URL(e.request.url);
  if (TILE_HOSTS.some((h) => u.hostname.endsWith(h))) {
    e.respondWith(caches.open(TILE_CACHE).then(async (c) => {
      const hit = await c.match(u.href);
      if (hit) return hit;
      const r = await fetch(e.request);
      if (r.ok || r.type === 'opaque') c.put(u.href, r.clone());
      return r;
    }));
    return;
  }
  if (u.origin !== self.location.origin) return;           // шрифты, Leaflet, three.js - как обычно
  // свои файлы: новый запрос по адресу, мимо кэша браузера
  const key = u.origin + u.pathname;                        // без ?v=... - одна копия на файл
  e.respondWith(fetch(u.href, { cache: 'no-store', credentials: 'same-origin' }).then((r) => {
    if (r.ok) { const cl = r.clone(); caches.open(APP_CACHE).then((c) => c.put(key, cl)); }
    return r;
  }).catch(async () => (await caches.open(APP_CACHE)).match(key) || Response.error()));
});
