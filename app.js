// ============================================================================
//  App_v9 - приложение F1B: выбор устройства + карта пульта.
//  Два режима: НАСТОЯЩИЙ (Bluetooth к платам, GPS телефона - см. live.js)
//  и ДЕМО (придуманный полёт, как в App_v1).
// ============================================================================
'use strict';
// Сборка программы. Если страница (index.html) другой сборки - телефон взял старую
// страницу из памяти: очищаю память и загружаю заново (один раз за минуту).
const BUILD = 26;
(function buildCheck() {
  const m = document.querySelector('meta[name="f1b-build"]');
  if (m && m.content === String(BUILD)) return;
  const k = 'f1b.reset', t = +(sessionStorage.getItem(k) || 0);
  if (Date.now() - t < 60000) return;
  sessionStorage.setItem(k, Date.now());
  // убрать старый service worker и старую память приложения, потом загрузить страницу заново
  const go = () => location.replace(location.pathname + '?r=' + Date.now());
  const p = [];
  if (navigator.serviceWorker) p.push(navigator.serviceWorker.getRegistrations().then((rs) => Promise.all(rs.map((r) => r.unregister()))));
  if (window.caches) p.push(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('f1b-app')).map((k) => caches.delete(k)))));
  Promise.all(p).then(go, go);
  throw new Error('старая страница из памяти - перезагружаю');
})();
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];

// ---------------------------- значки (SVG) ----------------------------------
const I = {
  back: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>',
  go: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg>',
  bt: '<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 7l10 10-5 5V2l5 5L7 17"/></svg>',
  timer: '<svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="13.5" r="7.5"/><path d="M12 13.5V9.5M10 2.5h4M18.5 6.5l1.5-1.5"/></svg>',
  pult: '<svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="7" width="12" height="15" rx="3"/><path d="M9 7V2.5"/><rect x="8.5" y="10" width="7" height="5" rx="1"/><path d="M9.5 18.5h.01M14.5 18.5h.01"/></svg>',
  layers: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l9 5-9 5-9-5 9-5z"/><path d="M3 13l9 5 9-5"/></svg>',
  down: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg>',
  me: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/></svg>',
  fit: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>',
  plane: '<svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor"><rect x="11.2" y="2" width="1.6" height="20" rx=".8"/><rect x="1.5" y="8" width="21" height="2.6" rx="1.3"/><rect x="7.5" y="18.5" width="9" height="2" rx="1"/></svg>',
  play: '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M7 4.5v15l12-7.5z"/></svg>',
  pause: '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>',
  refresh: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 11a8 8 0 1 0-2.3 5.7M20 5v6h-6"/></svg>',
  wifiOff: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M3 3l18 18M8.5 16.5a5 5 0 0 1 7 0M5 13a10 10 0 0 1 5-2.7M19 13a10 10 0 0 0-2.4-1.7M2 9a15 15 0 0 1 4.5-2.8M22 9a15 15 0 0 0-10-3.9"/><circle cx="12" cy="20" r=".8" fill="currentColor"/></svg>',
  prog: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/></svg>',
  servo: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 17a8 8 0 0 1 16 0"/><path d="M12 17l4-6"/><circle cx="12" cy="17" r="1.5" fill="currentColor"/></svg>',
  chart: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 20h18M5 16l4-7 4 3 6-8"/></svg>',
};
// Вид модели сверху (нос вверх): длинное крыло, фюзеляж, стабилизатор
const PLANE_SVG = `<svg viewBox="0 0 52 52">
  <g stroke="#0A0D12" stroke-width="1.6" stroke-linejoin="round" fill="#FFC928">
    <path d="M24.6 4 Q26 1.8 27.4 4 L27.6 44 L24.4 44 Z"/>
    <path d="M2.5 17.2 L49.5 17.2 Q50.6 17.2 50.4 18.4 L50.2 20 L1.8 20 L1.6 18.4 Q1.4 17.2 2.5 17.2 Z"/>
    <path d="M16.5 41.2 L35.5 41.2 L35.5 44.2 L16.5 44.2 Z"/>
  </g></svg>`;

// ---------------------------- география -------------------------------------
const D2R = Math.PI / 180;
function moveM(p, north, east) { return [p[0] + north / 111320, p[1] + east / (111320 * Math.cos(p[0] * D2R))]; }
function distM(a, b) {
  const dLa = (b[0] - a[0]) * D2R, dLo = (b[1] - a[1]) * D2R;
  const s = Math.sin(dLa / 2) ** 2 + Math.cos(a[0] * D2R) * Math.cos(b[0] * D2R) * Math.sin(dLo / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(s));
}
function bearing(a, b) {
  const y = Math.sin((b[1] - a[1]) * D2R) * Math.cos(b[0] * D2R);
  const x = Math.cos(a[0] * D2R) * Math.sin(b[0] * D2R) - Math.sin(a[0] * D2R) * Math.cos(b[0] * D2R) * Math.cos((b[1] - a[1]) * D2R);
  return (Math.atan2(y, x) / D2R + 360) % 360;
}
const DIRS = ['С', 'СВ', 'В', 'ЮВ', 'Ю', 'ЮЗ', 'З', 'СЗ'];
const dirName = (b) => DIRS[Math.round(b / 45) % 8];
const fmtTime = (s) => { s = Math.max(0, Math.floor(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const fmtDist = (m) => (m < 1000 ? [String(Math.round(m)), 'м'] : [(m / 1000).toFixed(m < 10000 ? 2 : 1).replace('.', ','), 'км']);
const plural = (n, a, b, c) => { const m = n % 100, k = n % 10; return m > 10 && m < 20 ? c : k === 1 ? a : k > 1 && k < 5 ? b : c; };
const comma = (v, d = 1) => v.toFixed(d).replace('.', ',').replace('-', '−');

// ---------------------------- демо-полёт ------------------------------------
// Поле для примера (не твоё место). Ветер дует на СВ 1.8 м/с.
const FIELD = [35.5862, -119.7605];
const DT_AT = 181;          // DT в 3:01, как в программе таймера
// Демо-полёт. o: ветер (куда, м/с), сила термика, время DT, начальный курс, температура у земли.
// Точки раз в 0.5 с - как пакеты LoRa; в записи таймера будет 10 раз в секунду.
function makeFlight(o = {}) {
  const P = { field: FIELD, wTo: 55, wS: 1.8, therm: 0.95, dt: DT_AT, h0: 210, top: 96, t0: 18.5, ...o };
  const pts = [];
  const dt = 0.5, wTo = P.wTo * D2R, wS = P.wS;
  let x = 0, y = 0, alt = 0, h = P.h0 * D2R, land = null, roll = 0;
  // положения серво по программе таймера: 9 готов -> 1 (0.2 с) -> 2 (4.5 с) -> 3 (34 с) -> 4 (35 с) -> 7 DT
  const posAt = (t) => (t >= P.dt ? 7 : t >= 35 ? 4 : t >= 34 ? 3 : t >= 4.5 ? 2 : t >= 0.2 ? 1 : 9);
  for (let t = 0; t <= 600; t += dt) {
    let v, om, vs, phase, pitch;
    if (t < 38)         { phase = 'climb'; v = 9; om = 0.55; const a = P.top * (1 - Math.exp(-(t + dt) / 9)); vs = (a - alt) / dt; alt = a; pitch = 25 + 30 * Math.exp(-t / 8); }
    else if (t < P.dt)  { phase = 'glide'; v = 5; om = 0.165; vs = -0.45 + ((t > 70 && t < 140) ? P.therm * Math.sin(Math.PI * (t - 70) / 70) : 0); alt += vs * dt; pitch = -3 + 1.2 * Math.sin(t / 4); }
    else                { phase = 'dt'; v = 1.2; om = 0.05; vs = -Math.min(3.2, 0.45 + (t - P.dt) * 1.6); alt += vs * dt; pitch = -50; }
    if (alt <= 0 && t > 10) { alt = 0; land = t; }
    h += om * dt;
    roll += ((phase === 'dt' ? 5 : om * v * 3.2) - roll) * 0.3;                     // крен в вираже
    const gx = v * Math.sin(h) + wS * Math.sin(wTo), gy = v * Math.cos(h) + wS * Math.cos(wTo);
    x += gx * dt; y += gy * dt;
    const p = moveM(P.field, y, x);
    const noise = Math.sin(t * 1.7) * 0.6 + Math.sin(t * 0.37) * 0.9;
    pts.push({
      t, lat: p[0], lon: p[1], alt, gpsAlt: alt + 3.5 * Math.sin(t / 21) + noise * 2, /* GPS по высоте гуляет сильнее */ vs: land ? 0 : vs, spd: Math.hypot(gx, gy),
      hdg: ((h / D2R) % 360 + 360) % 360, pitch: land ? 0 : pitch, roll: land ? 0 : roll,
      temp: P.t0 - alt * 0.0065 + (t > 70 && t < 140 && alt > 40 ? 0.35 : 0) + Math.sin(t / 9) * 0.05,
      pos: posAt(t), sats: 9 + Math.round(Math.sin(t / 30)), bat: 4.08 - t * 0.00012,
      phase: land ? 'landed' : phase,
    });
    if (land) break;
  }
  return { pts, land, dtT: P.dt };
}
const FLIGHT = makeFlight();
const ME0 = moveM(FIELD, -22, -14);      // телефон стоит у старта

// ---------------------------- состояние -------------------------------------
const S = {
  sim: -6, play: true, speed: 5,
  me: ME0.slice(), meHdg: 35, walk: [],
  follow: true, layer: localStorage.getItem('f1b.layer') || 'sat',
  lastIdx: -1,
};
const PHASE = {
  ground: { t: 'На земле', c: 'var(--muted)', st: 'Таймер готов' },
  climb:  { t: 'Набор',    c: 'var(--acc)',   st: 'Набор высоты' },
  glide:  { t: 'Полёт',    c: 'var(--ok)',    st: 'Планирование' },
  dt:     { t: 'DT',       c: 'var(--bad)',   st: 'DT · спуск' },
  landed: { t: 'Села',     c: 'var(--info)',  st: 'Модель села' },
};

// ---------------------------- экраны ----------------------------------------
function show(id) { $$('.screen').forEach((s) => s.classList.toggle('active', s.id === id)); }
// ============================================================================
//  v16: ЭКРАН «ИДТИ К МОДЕЛИ». NAV {d, b, near} заполняют render() (демо и живой).
//  Стрелка = направление на модель минус куда смотрит телефон (компас телефона).
//  Без компаса - стрелка от севера (буква С сверху) и подсказка «иди на ЮВ».
// ============================================================================
let NAV = { d: null, b: null, near: false };
const GUIDE = {
  on: false, buzzed: false,
  open() {
    if (window.GEO && MODE === 'real') GEO.compass(true);   // нажатие - можно спросить разрешение
    this.on = true; this.buzzed = false; $('#guide').classList.add('show'); this.tick();
  },
  close() { this.on = false; $('#guide').classList.remove('show'); },
  hdg() { return MODE === 'real' ? (window.GEO ? GEO.heading() : null) : S.meHdg; },
  tick() {
    if (!this.on) return;
    requestAnimationFrame(() => this.tick());
    const { d, b, near } = NAV, h = this.hdg();
    const [dv, du] = d != null ? fmtDist(d) : ['—', ''];
    $('#gDist').textContent = dv; $('#gDistU').textContent = du;
    $('#gDist').style.color = near ? 'var(--ok)' : '';
    $('#gCmp').style.display = MODE === 'real' && h == null ? '' : 'none';
    if (b == null) {
      $('#gArrow').style.opacity = .2; $('#gSay').textContent = $('#distS').textContent || 'Жду место модели и телефона';
      $('#gSub').textContent = ''; return;
    }
    $('#gArrow').style.opacity = 1;
    $('#gSub').textContent = `модель на ${dirName(b)} · ${Math.round(b)}°`;
    if (h == null) {                                       // компаса нет - всё от севера
      $('#gRose').style.transform = 'rotate(0deg)'; $('#gArrow').style.transform = `rotate(${b}deg)`;
      $('#gSay').textContent = near ? 'Модель рядом — смотри вокруг' : `Иди на ${dirName(b)}`;
      $('#gHint').textContent = 'Компас телефона выключен: стрелка показывает от севера (С сверху).';
      return;
    }
    const rel = ((b - h) % 360 + 540) % 360 - 180;          // -180..180: + направо, - налево
    $('#gRose').style.transform = `rotate(${-h}deg)`; $('#gArrow').style.transform = `rotate(${rel}deg)`;
    const a = Math.abs(Math.round(rel));
    $('#gSay').textContent = near ? 'Модель рядом — смотри вокруг'
      : a <= 15 ? 'Иди прямо ↑' : a >= 150 ? 'Развернись назад' : rel > 0 ? `Поверни направо на ${a}°` : `Поверни налево на ${a}°`;
    $('#gSay').style.color = near ? 'var(--ok)' : a <= 15 ? 'var(--acc)' : '';
    $('#gHint').textContent = 'Держи телефон ровно, экраном вверх, верхом вперёд. Иди туда, куда показывает стрелка.';
    if (near && !this.buzzed && navigator.vibrate) { navigator.vibrate([200, 100, 200]); this.buzzed = true; }
  },
};

// опасное действие - только вторым нажатием в течение 3 с (DESIGN.md).
// el - нажатая кнопка: после первого нажатия она сама красная «Точно? Ещё раз» (тост легко не заметить).
const SURE = { k: null, t: 0, el: null, txt: '', tm: 0 };
function sureReset() {
  if (SURE.el) { SURE.el.textContent = SURE.txt; SURE.el.classList.remove('sure'); }
  clearTimeout(SURE.tm); SURE.k = null; SURE.el = null;
}
function sure(key, what, el) {
  if (SURE.k === key && Date.now() - SURE.t < 3000) { sureReset(); return true; }
  sureReset();
  SURE.k = key; SURE.t = Date.now();
  if (el && el.childElementCount === 0) {
    SURE.el = el; SURE.txt = el.textContent; el.textContent = 'Точно?'; el.classList.add('sure');
    SURE.tm = setTimeout(sureReset, 3000);
  } else toast(what + ' — ещё раз, чтобы подтвердить');
  return false;
}
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  t.classList.toggle('up', !!(window.ND && ND.any()));       // новые экраны: внизу главная кнопка, не закрывать её
  clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('show'), 3000);
}

// ============================================================================
//  1. ВЫБОР УСТРОЙСТВА
// ============================================================================
const DEVS = {
  timer: { title: 'Таймер', name: 'F1B-Timer-1B10', ico: I.timer, rssi: -52, bat: 84, state: 'Выключен · на земле', extra: 'DT 3:01', at: 900 },
  pult:  { title: 'Пульт',  name: 'F1B-Pult-FD54',  ico: I.pult,  rssi: -44, bat: 100, state: 'Таймер на связи', extra: 'LoRa\u00a0−34\u00a0дБм', at: 1500 },
};
const lvl = (r) => (r > -55 ? 4 : r > -67 ? 3 : r > -80 ? 2 : 1);
function devCard(kind, found) {
  const d = DEVS[kind], el = $(kind === 'timer' ? '#devTimer' : '#devPult');
  el.className = 'dev ' + (found ? 'found appear' : 'missing');
  el.innerHTML = `
    <div class="dev-ico">${d.ico}</div>
    <div class="dev-mid">
      <div class="dev-t">${d.title}</div>
      <div class="dev-n mono">${d.name}</div>
      <div class="dev-s">${found
        ? `<span class="i"><span class="bars l${lvl(d.rssi)}"><i></i><i></i><i></i><i></i></span>${d.rssi} дБм</span>
           <span class="i"><span class="batt"><i style="width:${d.bat}%"></i></span>${d.bat}%</span>
           <span class="i" style="color:var(--text)">${d.state}</span>`
        : (S.scanning ? 'ищу…' : 'не найден')}</div>
    </div>
    <div class="dev-go">${I.go}</div>`;
}
function scan() {
  if (MODE === 'real') { LIVE.cards(); return; }
  S.scanning = true;
  $('#radar').classList.add('scan');
  $('#scanLabel').textContent = 'Ищу устройства…';
  devCard('timer', false); devCard('pult', false);
  let n = 0;
  for (const k of ['timer', 'pult']) {
    setTimeout(() => {
      n++; devCard(k, true);
      $('#scanLabel').innerHTML = `Найдено: <b>${n}</b>`;
    }, DEVS[k].at);
  }
  setTimeout(() => { S.scanning = false; $('#radar').classList.remove('scan'); }, 4200);
}
function connect(kind) {
  if (MODE === 'real') { LIVE.pickCard(kind); return; }
  const d = DEVS[kind];
  if ($('#dev' + (kind === 'timer' ? 'Timer' : 'Pult')).classList.contains('missing')) { toast(d.title + ' не найден'); return; }
  $('#connIco').innerHTML = d.ico;
  $('#connT').textContent = 'Подключаюсь к ' + d.title.toLowerCase() + 'у…';
  $('#connS').textContent = d.name;
  $('#connecting').classList.add('show');
  setTimeout(() => {
    $('#connecting').classList.remove('show');
    if (kind === 'pult') openPHub(); else show('scr-timer');
  }, 950);
}

// ============================================================================
//  2. ПУЛЬТ: КАРТА
// ============================================================================
const TILES = {
  sat:  { url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', sub: '',
          attr: 'Снимки © Esri, Maxar, Earthstar', maxNative: 18 },
  dark: { url: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}', sub: '',
          attr: '© Esri, HERE, Garmin, OpenStreetMap', maxNative: 16 },
};
let map, layerObj, mk = {}, tracks = {}, line, lineLbl;

function makeLayer(k) {
  const t = TILES[k];
  return L.tileLayer(t.url, { subdomains: t.sub || 'abc', maxNativeZoom: t.maxNative, maxZoom: 20, attribution: t.attr, crossOrigin: 'anonymous', keepBuffer: 4 });
}
function setLayer(k) {
  S.layer = k; localStorage.setItem('f1b.layer', k);
  if (layerObj) map.removeLayer(layerObj);
  layerObj = makeLayer(k).addTo(map);
  $$('.lay').forEach((b) => b.classList.toggle('on', b.dataset.layer === k));
}
function divIcon(html, cls, size) { return L.divIcon({ html, className: cls || '', iconSize: size || null }); }

function initMap() {
  map = L.map('map', { zoomControl: false, attributionControl: true, zoomSnap: 0.25, inertia: true }).setView(FIELD, 16.25);
  map.attributionControl.setPrefix(false);
  setLayer(S.layer);
  const cols = { climb: '#FFC928', glide: '#34D399', dt: '#F87171' };
  // сначала тёмные тени (под линией), потом цветные линии трека
  for (const k in cols) tracks[k] = { halo: L.polyline([], { color: '#0A0D12', weight: 7, opacity: .5, lineCap: 'round', lineJoin: 'round' }).addTo(map) };
  for (const k in cols) tracks[k].line = L.polyline([], { color: cols[k], weight: 3.5, lineCap: 'round', lineJoin: 'round' }).addTo(map);
  tracks.walk = { line: L.polyline([], { color: '#60A5FA', weight: 3, dashArray: '2 7', lineCap: 'round' }).addTo(map) };

  line = L.polyline([], { color: '#F2F4F7', weight: 2, dashArray: '6 8', opacity: .85 }).addTo(map);
  lineLbl = L.marker(FIELD, { icon: divIcon('<div class="mk-label num">—</div>', '', [0, 0]), interactive: false }).addTo(map);
  mk.start = L.marker(FIELD, { icon: divIcon('<div class="mk-pin"><div class="pin s"><b>СТАРТ</b><i></i></div></div>', '', [0, 0]), interactive: false }).addTo(map);
  mk.dt = L.marker(FIELD, { icon: divIcon('<div class="mk-pin"><div class="pin dt"><b>DT</b><i></i></div></div>', '', [0, 0]), interactive: false });
  mk.me = L.marker(S.me || FIELD, { icon: divIcon('<div class="mk-me"><div class="mk-cone"></div><div class="mk-dot"></div></div>', '', [80, 80]), interactive: false, zIndexOffset: 500 }).addTo(map);
  mk.model = L.marker(FIELD, { icon: divIcon('<div class="mk-wrap"><div class="mk-landed"></div><div class="mk-plane">' + PLANE_SVG + '</div></div>', '', [52, 52]), zIndexOffset: 1000 }).addTo(map);
  mk.model.on('click', () => { $('#sheet').classList.add('open'); sheetSize(); });
  mk.pult = L.marker(FIELD, { icon: divIcon('<div class="mk-pult">' + I.pult + '</div>', '', [40, 40]), interactive: false, zIndexOffset: 800 });

  map.on('dragstart', () => setFollow(false));
}
function setFollow(on) { S.follow = on; $('#btnModel').classList.toggle('on', on); }

function sheetSize() {
  $('#scr-pult').classList.toggle('sheet-open', $('#sheet').classList.contains('open'));
  requestAnimationFrame(() => document.documentElement.style.setProperty('--sheet-h', $('#sheet').offsetHeight + 'px'));
}
function fitAll() {
  const pts = [S.me, modelPos()].filter(Boolean);
  if (MODE === 'real') LIVE.pts.forEach((p) => pts.push([p.lat, p.lon]));
  if (!pts.length) return;
  for (const k of ['climb', 'glide', 'dt']) tracks[k].line.getLatLngs().forEach((p) => pts.push([p.lat, p.lng]));
  map.fitBounds(L.latLngBounds(pts), { paddingTopLeft: [40, 150], paddingBottomRight: [96, $('#sheet').offsetHeight + 80], maxZoom: 18 });   // справа - кнопки
}

// ---- текущая точка полёта
function sampleAt(t) {
  if (t < 0) return { t, lat: FIELD[0], lon: FIELD[1], alt: 0, vs: 0, spd: 0, hdg: 210, phase: 'ground' };
  const i = Math.min(FLIGHT.pts.length - 1, Math.floor(t / 0.5));
  return { ...FLIGHT.pts[i], i };
}
const modelPos = () => { if (MODE === 'real') return LIVE.model || S.me; const s = sampleAt(S.sim); return [s.lat, s.lon]; };

// ---- телефон: стоит у старта, после посадки идёт к модели
function stepMe(dtSim) {
  const s = sampleAt(S.sim);
  if (s.phase === 'landed' && S.sim > FLIGHT.land + 3) {
    const m = [s.lat, s.lon], d = distM(S.me, m);
    if (d > 6) {
      const b = bearing(S.me, m), step = Math.min(d - 6, 1.5 * dtSim);
      S.me = moveM(S.me, Math.cos(b * D2R) * step, Math.sin(b * D2R) * step);
      S.meHdg = b + 8 * Math.sin(S.sim / 3);
      if (!S.walk.length || distM(S.walk[S.walk.length - 1], S.me) > 3) { S.walk.push(S.me.slice()); tracks.walk.line.addLatLng(S.me); }
    }
  } else S.meHdg = 35 + 25 * Math.sin(S.sim / 9);
}

// ---- перерисовать трек до индекса i
function drawTrack(i) {
  if (i < S.lastIdx) {                         // перемотка назад - заново
    for (const k of ['climb', 'glide', 'dt']) { tracks[k].line.setLatLngs([]); tracks[k].halo.setLatLngs([]); }
    S.lastIdx = -1;
    if (map.hasLayer(mk.dt)) map.removeLayer(mk.dt);
  }
  for (let j = S.lastIdx + 1; j <= i; j++) {
    const p = FLIGHT.pts[j];
    const k = p.phase === 'landed' ? 'dt' : p.phase;
    const ll = [p.lat, p.lon];
    // стык фаз: новая линия начинается с последней точки прошлой
    if (j > 0 && FLIGHT.pts[j - 1].phase !== p.phase && tracks[k].line.getLatLngs().length === 0) {
      const q = FLIGHT.pts[j - 1]; tracks[k].line.addLatLng([q.lat, q.lon]); tracks[k].halo.addLatLng([q.lat, q.lon]);
    }
    tracks[k].line.addLatLng(ll); tracks[k].halo.addLatLng(ll);
    if (p.phase === 'dt' && !map.hasLayer(mk.dt)) mk.dt.setLatLng(ll).addTo(map);
  }
  S.lastIdx = i;
}

// ---- обновить экран
function render() {
  const s = sampleAt(S.sim);
  const m = [s.lat, s.lon];
  const ph = PHASE[s.phase];
  if (s.i !== undefined) drawTrack(s.i); else drawTrack(-1);

  // модель (можно спрятать: слои -> что видно)
  const hasD = (x, on) => { if (on && !map.hasLayer(x)) x.addTo(map); if (!on && map.hasLayer(x)) map.removeLayer(x); };
  hasD(mk.model, VIS.model);
  // пульт: в демо он в руке, в паре метров от меня
  hasD(mk.pult, VIS.pult); mk.pult.setLatLng([S.me[0] + 0.00002, S.me[1] + 0.00003]);
  mk.model.setLatLng(m);
  const el = mk.model.getElement();
  if (el) {
    el.querySelector('.mk-plane').style.transform = `rotate(${s.hdg}deg)`;
    el.querySelector('.mk-wrap').classList.toggle('landed', s.phase === 'landed');
  }
  // я
  mk.me.setLatLng(S.me);
  const me = mk.me.getElement();
  if (me) me.querySelector('.mk-cone').style.transform = `rotate(${S.meHdg}deg)`;

  // линия я -> модель
  const d = distM(S.me, m), b = bearing(S.me, m);
  line.setLatLngs([S.me, m]);
  lineLbl.setLatLng([(S.me[0] + m[0]) / 2, (S.me[1] + m[1]) / 2]);
  const [dv, du] = fmtDist(d);
  const lb = lineLbl.getElement(); if (lb) { lb.firstChild.textContent = dv + ' ' + du; lb.style.display = d < 25 ? 'none' : ''; }

  // верхняя плашка полёта
  $('#flDot').style.background = ph.c;
  $('#flState').textContent = ph.t;
  const fly = Math.max(0, Math.min(S.sim, FLIGHT.land));
  $('#flTime').textContent = fmtTime(fly);
  if (s.phase === 'landed') $('#flDt').textContent = 'села ' + fmtTime(S.sim - FLIGHT.land) + ' назад';
  else if (s.phase === 'dt') $('#flDt').textContent = 'DT был в 3:01';
  else $('#flDt').textContent = 'до DT ' + fmtTime(DT_AT - Math.max(0, S.sim));
  $('#flBar').style.width = Math.min(100, Math.max(0, S.sim) / DT_AT * 100) + '%';
  $('#flBar').style.background = s.phase === 'dt' || s.phase === 'landed' ? 'var(--bad)' : 'var(--acc)';

  // нижняя панель
  $('#stDot').style.background = ph.c;
  $('#stText').textContent = ph.st;
  $('#dist').textContent = dv; $('#distU').textContent = du;
  const near = d < 15 && s.phase === 'landed';             // дошли - модель рядом
  $('#distS').innerHTML = near ? '<b style="color:var(--ok)">Модель рядом — смотри вокруг</b>' : `до модели · <b>${dirName(b)} ${Math.round(b)}°</b>`;
  $('#dist').style.color = near ? 'var(--ok)' : '';
  $('#dialArrow').style.transform = `rotate(${b - S.meHdg}deg)`;
  NAV = { d, b, near };
  $('#mAlt').innerHTML = `${Math.round(s.alt)}<small>м</small>`;
  $('#mVs').innerHTML = s.phase === 'ground' || s.phase === 'landed' ? '0<small>м/с</small>' : `${comma(s.vs)}<small>м/с</small>`;
  $('#mVs').style.color = s.vs > 0.2 ? 'var(--ok)' : s.vs < -1.5 ? 'var(--bad)' : '';
  const [sv, su] = fmtDist(distM(FIELD, m));
  $('#mStart').innerHTML = `${sv}<small>${su}</small>`;
  const age = 0.2 + ((S.sim * 7.3) % 1) * 0.5;
  $('#mAge').innerHTML = `${comma(age)}<small>с</small>`;
  $('#rCoord').textContent = `${s.lat.toFixed(6)}, ${s.lon.toFixed(6)}`;
  $('#rGps').textContent = '3D · 9 спутников';
  $('#rHdg').textContent = `${Math.round(s.hdg)}° · ${comma(s.spd * 3.6, 0)} км/ч`;
  $('#rLora').textContent = `${Math.round(-34 - d / 25)} дБм · 2 пакета/с`;

  if (typeof V3 !== 'undefined' && V3.on) V3.update();

  // демо-полоса
  $('#dTime').textContent = (S.sim < 0 ? '−' : '') + fmtTime(Math.abs(S.sim));
  if (document.activeElement !== $('#dRange')) $('#dRange').value = S.sim;

  // следить за моделью: держать её в середине карты
  if (S.follow) {
    const size = map.getSize(), pt = map.latLngToContainerPoint(m);
    const top = 170, bot = size.y - $('#sheet').offsetHeight - 30;
    if (pt.x < 50 || pt.x > size.x - 80 || pt.y < top || pt.y > bot) {   // справа - кнопки
      const target = map.containerPointToLatLng([size.x / 2, (top + bot) / 2]);
      const c = map.getCenter();
      map.panTo([c.lat + m[0] - target.lat, c.lng + m[1] - target.lng], { animate: true, duration: 0.6 });
    }
  }
}

// ---- App_v14: что видно на карте (модель, пульт; я - всегда)
const VIS = (() => { try { return Object.assign({ model: true, pult: true }, JSON.parse(localStorage.getItem('f1b.vis') || '{}')); } catch (e) { return { model: true, pult: true }; } })();

// ---- App_v14: главная пульта - карта и калибровка компаса
function openPHub() {
  show('scr-phub');
  if (MODE === 'real') LIVE.renderPHub(); else {
    $('#phTag').style.display = ''; $('#phChipN').textContent = DEVS.pult.name.slice(-4);
    $('#phState').textContent = 'Подключён'; $('#phSub').textContent = 'таймер на связи · ' + DEVS.pult.extra; $('#phGps').textContent = 'компас 35° СВ';
  }
}
function phubBind() {
  const items = [
    { ico: I.plane, t: 'Карта — найти модель', s: 'Модель, пульт и я на карте, расстояние и направление', go: 'map' },
    { ico: I.me, t: 'Компас пульта', s: 'Калибровка и сверка с телефоном', go: 'cal' },
  ];
  $('#phMenu').innerHTML = items.map((x) => `<button class="card mi" data-go="${x.go}"><span class="dev-ico">${x.ico}</span><span><div class="mi-t">${x.t}</div><div class="mi-s">${x.s}</div></span><span style="margin-left:auto;color:var(--muted)">${I.go}</span></button>`).join('');
  $$('#phMenu .mi').forEach((b) => b.addEventListener('click', () => {
    if (b.dataset.go === 'cal') { if (MODE === 'real') LIVE.calOpen('pult'); else toast('Калибровка — только с настоящим пультом'); return; }
    if (MODE === 'real') LIVE.openMap(); else openPult();
  }));
}

function openPult() {
  show('scr-pult');
  if (!map) {
    initMap();
    const lp = FLIGHT.pts[FLIGHT.pts.length - 1];       // хватит времени дойти до модели пешком
    $('#dRange').max = Math.ceil(FLIGHT.land + distM(ME0, [lp.lat, lp.lon]) / 1.5 + 25);
    // цветная полоска под ползунком: ожидание, набор, полёт, DT, поиск
    const T0 = -6, T1 = +$('#dRange').max, seg = [[T0, 0, '#343D4C'], [0, 38, '#FFC928'], [38, DT_AT, '#34D399'], [DT_AT, FLIGHT.land, '#F87171'], [FLIGHT.land, T1, '#60A5FA']];
    $('#dPhases').innerHTML = seg.map(([a, b, c]) => `<i style="flex:${b - a};background:${c}"></i>`).join('');
    setInterval(tick, 100);
  }
  setTimeout(() => { map.invalidateSize(); sheetSize(); if (MODE === 'real') LIVE.render(); else render(); }, 50);
}
let lastTick = performance.now();
function tick() {
  const now = performance.now(), dtR = Math.min(0.3, (now - lastTick) / 1000); lastTick = now;
  if (!$('#scr-pult').classList.contains('active')) return;
  if (MODE === 'real') { LIVE.render(); hudFill(); return; }
  if (S.play) {
    const dts = dtR * S.speed;
    S.sim = Math.min(S.sim + dts, +$('#dRange').max);
    stepMe(dts);
    if (S.sim >= +$('#dRange').max) setPlay(false);
  }
  render();
  hudFill();
}
// ---- полный экран 3D: всё важное мелким шрифтом поверх 3D
const I_FULL = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>';
const I_SMALL = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/></svg>';
function setFull(el, on, v) {
  el.classList.toggle('full', on);
  document.body.classList.toggle('full3d', on);
  try {                                             // настоящий полный экран, где браузер умеет (на iPhone - нет)
    if (on && document.documentElement.requestFullscreen && !document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {});
    if (!on && document.fullscreenElement) document.exitFullscreen().catch(() => {});
  } catch (e) { /* пусто */ }
  requestAnimationFrame(() => { v.resize(); v.update(true); if (v.curView) v.view(v.curView); });   // вид заново под новый размер
}
function hudFill() {
  if (!$('#view3d').classList.contains('full')) return;
  const tx = (id) => $(id).textContent, hx = (id) => $(id).innerHTML;
  $('#hDot').style.background = $('#flDot').style.background;
  $('#hState').textContent = tx('#flState'); $('#hTime').textContent = tx('#flTime'); $('#hDt').textContent = tx('#flDt');
  const dir = (tx('#distS').match(/([СЮВЗ]{1,2} \d+°)/) || ['', ''])[1];
  const it = (l, v, c) => `<div class="hud-i"><small>${l}</small><b class="num" ${c ? `style="color:${c}"` : ''}>${v}</b></div>`;
  $('#hGrid').innerHTML = it('Высота', hx('#mAlt')) + it('Верт.', hx('#mVs'), $('#mVs').style.color) + it('До модели', tx('#dist') + '<small>' + tx('#distU') + '</small>') + it('Куда', dir || '—')
    + it('От старта', hx('#mStart')) + it('Данные', hx('#mAge')) + it('LoRa', tx('#rLora').replace(' дБм', '<small>дБм</small>')) + it('Батареи', 'П ' + tx('#bPt') + ' · Т ' + tx('#bTt'));
}

function setPlay(on) { S.play = on; $('#dPlay').innerHTML = on ? I.pause : I.play; }
function restartDemo() {
  S.sim = -6; S.me = ME0.slice(); S.walk = []; tracks.walk.line.setLatLngs([]);
  setFollow(true); map.setView(FIELD, 16.25);
}

// ---- карта без интернета: сохранить плитки района
const TILE_CACHE = 'f1b-tiles-v1';
function tileList(center, radiusKm, zMax, layers) {
  const urls = [];
  const n0 = moveM(center, radiusKm * 1000, 0)[0], s0 = moveM(center, -radiusKm * 1000, 0)[0];
  const e0 = moveM(center, 0, radiusKm * 1000)[1], w0 = moveM(center, 0, -radiusKm * 1000)[1];
  const tx = (lon, z) => Math.floor((lon + 180) / 360 * 2 ** z);
  const ty = (lat, z) => Math.floor((1 - Math.log(Math.tan(lat * D2R) + 1 / Math.cos(lat * D2R)) / Math.PI) / 2 * 2 ** z);
  const r = L.Browser.retina ? '@2x' : '';
  for (const k of layers) {
    const t = TILES[k];
    for (let z = 11; z <= Math.min(zMax, t.maxNative); z++) {
      for (let x = tx(w0, z); x <= tx(e0, z); x++) for (let y = ty(n0, z); y <= ty(s0, z); y++) {
        const sub = t.sub ? t.sub[Math.abs(x + y) % t.sub.length] : '';
        urls.push(t.url.replace('{s}', sub).replace('{z}', z).replace('{x}', x).replace('{y}', y).replace('{r}', r));
      }
    }
  }
  return urls;
}
const off = { rad: 2, z: 17, lay: 'cur', busy: false, stop: false };
function offLayers() { return off.lay === 'all' ? ['sat', 'dark'] : [S.layer]; }
function offEstimate() {
  const n = tileList([map.getCenter().lat, map.getCenter().lng], off.rad, off.z, offLayers()).length;
  $('#oCount').textContent = n;
  $('#oSize').innerHTML = `${comma(n * 0.012, 1)}<small>МБ</small>`;   // спутник ~12 КБ на плитку
}
async function offStore() {
  let txt = 'В памяти: —';
  try {
    const c = await caches.open(TILE_CACHE); const keys = await c.keys();
    const est = navigator.storage && navigator.storage.estimate ? await navigator.storage.estimate() : null;
    txt = `В памяти: ${keys.length} ${plural(keys.length, 'плитка', 'плитки', 'плиток')}` + (est ? ` · ${comma(est.usage / 1048576, 1)} МБ` : '');
  } catch (e) { txt = 'Память недоступна в этом браузере'; }
  $('#oStore').textContent = txt;
}
async function offDownload() {
  if (off.busy) { off.stop = true; return; }
  const urls = tileList([map.getCenter().lat, map.getCenter().lng], off.rad, off.z, offLayers());
  off.busy = true; off.stop = false;
  $('#oGo').textContent = 'Стоп'; $('#oProg').classList.add('show');
  const cache = await caches.open(TILE_CACHE);
  let done = 0, bytes = 0, fail = 0, i = 0;
  const upd = () => {
    $('#oBar').style.width = (done / urls.length * 100) + '%';
    $('#oText').textContent = `${done} из ${urls.length} · ${comma(bytes / 1048576, 1)} МБ` + (fail ? ` · ошибок ${fail}` : '');
  };
  async function worker() {
    while (i < urls.length && !off.stop) {
      const u = urls[i++];
      try {
        const hit = await cache.match(u);
        if (!hit) {
          const r = await fetch(u, { mode: 'cors' });
          if (r.ok) { bytes += (await r.clone().blob()).size; await cache.put(u, r); } else fail++;
        }
      } catch (e) { fail++; }
      done++; if (done % 4 === 0) upd();
    }
  }
  await Promise.all(Array.from({ length: 6 }, worker));
  upd();
  $('#oText').textContent += off.stop ? ' · остановлено' : ' · готово ✓';
  off.busy = false; $('#oGo').textContent = 'Сохранить';
  offStore();
}

function netState() {
  const on = navigator.onLine;
  const c = $('#netChip');
  c.innerHTML = I.wifiOff + ' Нет интернета — карта из памяти';
  c.classList.toggle('show', !on);
}

// ============================================================================
//  ЗАПУСК
// ============================================================================
function bind() {
  $('#radarIco').innerHTML = I.bt;
  $('#rescan').innerHTML = I.refresh + ' Искать снова';
  $('#pBack').innerHTML = I.back; $('#tBack').innerHTML = I.back;
  $('#btnLayers').innerHTML = I.layers; $('#btnOffline').innerHTML = I.down;
  $('#btnMe').innerHTML = I.me; $('#btnFit').innerHTML = I.fit; $('#btnModel').innerHTML = I.plane;
  setPlay(true);

  $('#devTimer').addEventListener('click', () => connect('timer'));
  $('#devPult').addEventListener('click', () => connect('pult'));
  $('#rescan').addEventListener('click', scan);
  $('#pBack').addEventListener('click', () => openPHub());
  $('#phBack').innerHTML = I.back;
  $('#phBack').addEventListener('click', () => { show('scr-pick'); scan(); });
  phubBind();
  // что видно на карте
  $('#visIcoM').innerHTML = I.plane; $('#visIcoP').innerHTML = I.pult;
  $('#vfM').innerHTML = I.plane; $('#vfP').innerHTML = I.pult;
  const visSync = () => $$('[data-vis]').forEach((x) => { x.classList.toggle('on', x.classList.contains('vis') && VIS[x.dataset.vis]); x.classList.toggle('off', !VIS[x.dataset.vis]); });
  visSync();
  $$('[data-vis]').forEach((b) => {
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      const k = b.dataset.vis;
      VIS[k] = !VIS[k]; visSync();
      toast((k === 'model' ? 'Модель' : 'Пульт') + (VIS[k] ? ' — видно на карте' : ' — спрятан с карты'));
      try { localStorage.setItem('f1b.vis', JSON.stringify(VIS)); } catch (er) { /* пусто */ }
      if (MODE === 'real') LIVE.render(); else render();
    });
  });
  $('#tBack').addEventListener('click', () => { show('scr-pick'); scan(); });

  $('#v3full').innerHTML = I_FULL; $('#hudX').innerHTML = I_SMALL;
  $('#v3full').addEventListener('click', () => { setFull($('#view3d'), !$('#view3d').classList.contains('full'), V3); hudFill(); });
  $('#hudX').addEventListener('click', () => setFull($('#view3d'), false, V3));
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) for (const [el, v] of [[$('#view3d'), V3], [$('#f3d'), typeof F3 !== 'undefined' && F3]]) if (el.classList.contains('full') && v) setFull(el, false, v); });
  $('#btn3d').addEventListener('click', async () => {
    const on = !$('#scr-pult').classList.contains('mode3d');
    if (!on && $('#view3d').classList.contains('full')) setFull($('#view3d'), false, V3);
    $('#scr-pult').classList.toggle('mode3d', on);
    $('#btn3d').classList.toggle('on', on);
    $('#btn3d').textContent = on ? '2D' : '3D';
    V3.on = on;
    if (on && !V3.ready) await V3.init(); else if (on) { V3.resize(); if (MODE === 'real') V3.load(); else V3.update(true); }
  });
  $$('#v3tools [data-v]').forEach((b) => b.addEventListener('click', () => V3.view(b.dataset.v)));
  $('#v3follow').addEventListener('click', () => V3.follow());
  $('#btnLayers').addEventListener('click', (e) => { e.stopPropagation(); $('#popLayers').classList.toggle('show'); });
  $$('.lay').forEach((b) => b.addEventListener('click', () => { setLayer(b.dataset.layer); $('#popLayers').classList.remove('show'); }));
  document.addEventListener('click', (e) => { if (!e.target.closest('#popLayers')) $('#popLayers').classList.remove('show'); });
  $('#btnModel').addEventListener('click', () => { const p = modelPos(); if (!p) { toast('Модель ещё без GPS'); return; } setFollow(true); map.setView(p, Math.max(map.getZoom(), 16.5)); });
  $('#btnMe').addEventListener('click', () => { if (!S.me) { toast('Жду GPS телефона'); return; } setFollow(false); map.setView(S.me, Math.max(map.getZoom(), 17)); });
  $('#btnFit').addEventListener('click', () => { setFollow(false); fitAll(); });
  $('#btnGo').addEventListener('click', () => GUIDE.open());
  $('.dial').addEventListener('click', () => GUIDE.open());
  $('#gX').innerHTML = I.back; $('#gX').addEventListener('click', () => GUIDE.close());
  $('#gCmp').addEventListener('click', () => { if (window.GEO) GEO.compass(); });

  $('#handle').addEventListener('click', () => { $('#sheet').classList.toggle('open'); sheetSize(); });
  let y0 = null;
  $('#sheet').addEventListener('touchstart', (e) => { y0 = e.touches[0].clientY; }, { passive: true });
  $('#sheet').addEventListener('touchend', (e) => {
    if (y0 === null) return; const dy = e.changedTouches[0].clientY - y0; y0 = null;
    if (dy < -30) $('#sheet').classList.add('open'); else if (dy > 30) $('#sheet').classList.remove('open'); sheetSize();
  });
  $('#btnCopy').addEventListener('click', () => { navigator.clipboard?.writeText($('#rCoord').textContent); toast('Координаты скопированы'); });
  $('#btnNav').addEventListener('click', () => { const p = modelPos(); if (!p) { toast('Модель ещё без GPS'); return; } window.open(`https://www.google.com/maps/dir/?api=1&destination=${p[0].toFixed(6)},${p[1].toFixed(6)}&travelmode=walking`, '_blank'); });

  $('#dPlay').addEventListener('click', () => { if (S.sim >= +$('#dRange').max) restartDemo(); setPlay(!S.play); });
  $$('#dSpeed button').forEach((b) => b.addEventListener('click', () => {
    S.speed = +b.dataset.s; $$('#dSpeed button').forEach((x) => x.classList.toggle('on', x === b));
  }));
  $('#dRange').addEventListener('input', (e) => {
    const t = +e.target.value;
    if (t < S.sim) { S.me = ME0.slice(); S.walk = []; tracks.walk.line.setLatLngs([]); }
    S.sim = t; render();
  });

  $('#btnOffline').addEventListener('click', () => { $('#offModal').classList.add('show'); offEstimate(); offStore(); });
  $('#oClose').addEventListener('click', () => $('#offModal').classList.remove('show'));
  $('#offModal').addEventListener('click', (e) => { if (e.target.id === 'offModal') $('#offModal').classList.remove('show'); });
  for (const [id, key] of [['#oRad', 'rad'], ['#oZoom', 'z'], ['#oLay', 'lay']]) {
    $$(id + ' button').forEach((b) => b.addEventListener('click', () => {
      off[key] = isNaN(+b.dataset.v) ? b.dataset.v : +b.dataset.v;
      $$(id + ' button').forEach((x) => x.classList.toggle('on', x === b)); offEstimate();
    }));
  }
  $('#oGo').addEventListener('click', offDownload);
  $('#oClear').addEventListener('click', async (e) => { if (!sure('oclear', 'Удалить карты из памяти', e.currentTarget)) return; await caches.delete(TILE_CACHE); offStore(); toast('Карты удалены из памяти'); });

  window.addEventListener('online', netState); window.addEventListener('offline', netState); netState();
  window.addEventListener('resize', () => { if (map) { map.invalidateSize(); sheetSize(); } if (typeof V3 !== 'undefined' && V3.ready) V3.resize(); });
}

bind();
// запуск - в конце live.js (там выбирается режим)
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  // новая версия скачана: перезагрузиться, только если на экране ещё ничего не нажимали и нет связи
  // с платой (иначе новая версия откроется в следующий раз)
  let touched = false;
  window.addEventListener('pointerdown', () => { touched = true; }, { capture: true, once: true });
  navigator.serviceWorker.addEventListener('message', (e) => {
    if (!e.data || !e.data.f1bBuild) return;
    if (e.ports[0]) e.ports[0].postMessage('ok');
    const busy = touched || typeof LIVE !== 'undefined' && (LIVE.L.timer.state !== 'off' || LIVE.L.pult.state !== 'off');
    if (e.data.f1bBuild !== BUILD && !busy) location.reload();
  });
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
