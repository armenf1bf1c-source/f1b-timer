// Service worker: приложение и карта работают без интернета.
//  - плитки карты: сначала из памяти, иначе из сети (и сохраняю);
//  - файлы приложения и страница: из памяти телефона (App_v24, F29). Новую версию телефон замечает
//    сам: сайт отдал другой sw.js -> качаю все файлы -> проверяю каждый по отпечатку -> включаю сразу
//    всю версию целиком. Хоть один файл не тот или не скачался - остаётся прежняя версия.
// ОТПЕЧАТКИ пишет tools/app_hash_v1.py - запускать после любой правки приложения.
// ВАЖНО для iPhone: в fetch() нельзя передавать сам запрос страницы с настройками - только адрес строкой.
const BUILD = 26;
const TILE_CACHE = 'f1b-tiles-v1', APP_CACHE = 'f1b-app-b' + BUILD;
const TILE_HOSTS = ['server.arcgisonline.com'];
/*FILES*/
const FILES = {
  'app.css': '2d467332feb08d83',
  'app.js': 'b85b08bdb6a74300',
  'icon.svg': '09655604ed70d8b0',
  'index.html': 'd737ef00c63d1a99',
  'intro3d.js': '2855202245cc3ade',
  'lib/fonts/Barlow-400.woff2': '7beb8b39d803c4d2',
  'lib/fonts/Barlow-500.woff2': '13840c3c5c72ec8c',
  'lib/fonts/Barlow-600.woff2': '0b5cdc80de5e6a9d',
  'lib/fonts/Barlow-700.woff2': '32cde4d5dfd83dee',
  'lib/fonts/BarlowSemiCondensed-500.woff2': 'fb237ab6fd516ec1',
  'lib/fonts/BarlowSemiCondensed-600.woff2': '36a907aea36e86d4',
  'lib/fonts/BarlowSemiCondensed-700.woff2': '2372fe3202781a4c',
  'lib/fonts/ScienceGothic-cyrillic.woff2': '24dae38611f5e368',
  'lib/fonts/ScienceGothic-latin.woff2': '390c055a4a350be4',
  'lib/fonts/ScienceGothic-OFL.txt': '458d52d8460dc5cb',
  'lib/fonts.css': '122fe0f17962ac70',
  'lib/images/layers-2x.png': 'c8f093e357984b75',
  'lib/images/layers.png': '17b7a9568cb08e00',
  'lib/images/marker-icon-2x.png': '9955d09eaef81ccc',
  'lib/images/marker-icon.png': 'a40bb32a277183e9',
  'lib/images/marker-shadow.png': 'c4281427bdbc7b2a',
  'lib/leaflet.css': '337bfca5cabd03b3',
  'lib/leaflet.js': 'db49d009c841f5ca',
  'lib/Line2.js': '6ce8a6f58130b55e',
  'lib/LineGeometry.js': '0358dc50bdcb3e33',
  'lib/LineMaterial.js': '35756381d94f709f',
  'lib/LineSegments2.js': 'c8696c809befa521',
  'lib/LineSegmentsGeometry.js': '03f1c34a034a815c',
  'lib/OrbitControls.js': '02bb4ade710f3e60',
  'lib/three.min.js': '9274bbcec8d96168',
  'live.js': 'baa17cae06472fec',
  'manifest.webmanifest': '28ba5fed5d003b6e',
  'screens.css': 'a5d92f46c9a5d193',
  'screens.js': 'fb185484d05dee4d',
  'timer.js': '754b7e8fcc289827',
  'view3d.js': 'd03b5e877693c5d8',
};
/*END*/
const urlOf = (f) => new URL(f, self.registration.scope).href;
// отпечаток: SHA-256 без знаков \r (Windows и сайт хранят концы строк по-разному)
async function hashOf(buf) {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(buf).filter((x) => x !== 13)));
  return [...h.slice(0, 8)].map((x) => x.toString(16).padStart(2, '0')).join('');
}
async function getFile(f, names) {
  const u = urlOf(f);
  for (const n of names) {                                  // такой же файл уже есть в памяти - не качать
    const r = await (await caches.open(n)).match(u);
    if (r) { const b = await r.arrayBuffer(); if (await hashOf(b) === FILES[f]) return [b, r.headers.get('content-type')]; }
  }
  const r = await fetch(u, { cache: 'no-store', credentials: 'same-origin' });
  if (!r.ok) throw new Error(f + ': ' + r.status);
  const b = await r.arrayBuffer();
  if (await hashOf(b) !== FILES[f]) throw new Error(f + ': на сайте ещё другая версия файла');
  return [b, r.headers.get('content-type')];
}
self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const names = (await caches.keys()).filter((k) => k.startsWith('f1b-app'));
    const got = await Promise.all(Object.keys(FILES).map(async (f) => [f, ...await getFile(f, names)]));
    const c = await caches.open(APP_CACHE);
    for (const [f, b, t] of got) await c.put(urlOf(f), new Response(b, { headers: { 'content-type': t || 'application/octet-stream' } }));
    await self.skipWaiting();
  })());
});
// страница с App_v24 отвечает сама и решает, когда перезагрузиться (не во время Bluetooth); старая молчит
function tell(client) {
  return new Promise((ok) => {
    const ch = new MessageChannel(); ch.port1.onmessage = () => ok(true); setTimeout(() => ok(false), 1500);
    client.postMessage({ f1bBuild: BUILD }, [ch.port2]);
  });
}
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    let old = false;
    for (const k of await caches.keys()) if (k !== TILE_CACHE && k !== APP_CACHE) { old = true; await caches.delete(k); }
    await self.clients.claim();
    if (!old) return;                                       // первое открытие - файлы и так новые
    for (const c of await self.clients.matchAll({ type: 'window' })) { try { if (!await tell(c)) c.navigate(c.url); } catch (x) { /* пусто */ } }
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
  const page = u.pathname === new URL(self.registration.scope).pathname;
  const v = page ? null : u.searchParams.get('v');          // другой номер ?v= - страница не этой версии: только с сайта
  e.respondWith((async () => {
    const hit = v && v !== String(BUILD) ? null : await (await caches.open(APP_CACHE)).match(page ? urlOf('index.html') : u.origin + u.pathname);
    return hit || fetch(u.href, { cache: 'no-store', credentials: 'same-origin' });
  })());
});
