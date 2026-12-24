// Service worker: приложение и карта работают без интернета.
//  - плитки карты: сначала из памяти, иначе из сети (и сохраняю);
//  - файлы приложения и страница: из памяти телефона (App_v24, F29). Новую версию телефон замечает
//    сам: сайт отдал другой sw.js -> качаю все файлы -> проверяю каждый по отпечатку -> включаю сразу
//    всю версию целиком. Хоть один файл не тот или не скачался - остаётся прежняя версия.
// ОТПЕЧАТКИ пишет tools/app_hash_v1.py - запускать после любой правки приложения.
// ВАЖНО для iPhone: в fetch() нельзя передавать сам запрос страницы с настройками - только адрес строкой.
const BUILD = 31;
const TILE_CACHE = 'f1b-tiles-v1', APP_CACHE = 'f1b-app-b' + BUILD;
const TILE_HOSTS = ['server.arcgisonline.com'];
/*FILES*/
const FILES = {
  'app.css': 'a7f7a2ef9d145f41',
  'app.js': '8bc30c3a73d3c65d',
  'f1b3d.js': '8b9de43bd1978935',
  'flights.js': '444c3e7893fb7333',
  'icon.svg': '09655604ed70d8b0',
  'img/f1b.webp': 'cd7ca5519ea3af27',
  'img/f1b_fly.webp': 'bc089c273a3ba817',
  'img/f1b_top.webp': '68388caec2cd839e',
  'img/pult.webp': '3973bda0aa859053',
  'index.html': '91a66eccc8d470a1',
  'intro3d.js': 'cec583b05a583cf8',
  'lib/fonts/ScienceGothic-cyrillic.woff2': '24dae38611f5e368',
  'lib/fonts/ScienceGothic-latin.woff2': '390c055a4a350be4',
  'lib/fonts/ScienceGothic-OFL.txt': '458d52d8460dc5cb',
  'lib/fonts.css': '297bdd25992f00e1',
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
  'live.js': '7749f38e0b179368',
  'manifest.webmanifest': 'dbfb2a6e0bf1d972',
  'nav.js': 'e431e4a57dc0aa89',
  'screens.css': 'ec7fe76e51183451',
  'screens.js': 'a7b427ba02a790bc',
  'timer.js': '37100c2adc309b39',
  'ui.js': 'eefc0509d1e92656',
  'view3d.js': '7f9c97f27c977a69',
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
