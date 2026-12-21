// Service worker (App_v4): приложение и карта работают без интернета.
//  - плитки карты: сначала из памяти, иначе из сети (и сохраняю);
//  - файлы приложения: сначала из сети, без сети - из памяти.
// ВАЖНО для iPhone: запрос страницы (navigate) нельзя передавать в fetch() с настройками -
// Safari/Bluefy на этом падали, и показывалась старая страница из памяти. Поэтому
// здесь запросы делаются заново по адресу (строкой).
const BUILD = 23;
const TILE_CACHE = 'f1b-tiles-v1', APP_CACHE = 'f1b-app-b' + BUILD;
const TILE_HOSTS = ['server.arcgisonline.com'];

// Всё приложение - сразу в память телефона при первом открытии (App_v23): потом без интернета
// открываются и карта, и 3D. Не скачался хоть один файл - старая версия остаётся рабочей.
const FILES = [
  './', 'index.html', 'app.css', 'app.js', 'view3d.js',
  'timer.js', 'live.js', 'intro3d.js', 'manifest.webmanifest', 'icon.svg',
  'lib/leaflet.js', 'lib/leaflet.css', 'lib/fonts.css', 'lib/three.min.js', 'lib/OrbitControls.js',
  'lib/LineSegmentsGeometry.js', 'lib/LineGeometry.js', 'lib/LineMaterial.js', 'lib/LineSegments2.js', 'lib/Line2.js',
  'lib/fonts/Barlow-400.woff2', 'lib/fonts/Barlow-500.woff2', 'lib/fonts/Barlow-600.woff2', 'lib/fonts/Barlow-700.woff2', 'lib/fonts/BarlowSemiCondensed-500.woff2',
  'lib/fonts/BarlowSemiCondensed-600.woff2', 'lib/fonts/BarlowSemiCondensed-700.woff2',
];
self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(APP_CACHE);
    await Promise.all(FILES.map(async (f) => {
      const u = new URL(f, self.registration.scope).href;
      const r = await fetch(u, { cache: 'no-store', credentials: 'same-origin' });
      if (!r.ok) throw new Error(f + ': ' + r.status);
      await c.put(u, r);
    }));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    // старые копии приложения - удалить (карты оставить)
    let old = false;
    for (const k of await caches.keys()) if (k !== TILE_CACHE && k !== APP_CACHE) { old = true; await caches.delete(k); }
    await self.clients.claim();
    // открытые страницы - перезагрузить уже с новыми файлами (первое открытие - не нужно, файлы и так новые)
    if (!old) return;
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
  if (u.origin !== self.location.origin) return;           // чужие адреса - как обычно
  // свои файлы: новый запрос по адресу, мимо кэша браузера
  const key = u.origin + u.pathname;                        // без ?v=... - одна копия на файл
  e.respondWith(fetch(u.href, { cache: 'no-store', credentials: 'same-origin' }).then((r) => {
    if (r.ok) { const cl = r.clone(); caches.open(APP_CACHE).then((c) => c.put(key, cl)); }
    return r;
  }).catch(async () => (await caches.open(APP_CACHE)).match(key) || Response.error()));
});
