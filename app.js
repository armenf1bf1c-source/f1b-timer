// ============================================================================
//  app.js - карта пульта, «Идти к модели», карта без интернета, общие мелочи.
//  Два режима: НАСТОЯЩИЙ (Bluetooth к платам, GPS телефона - live.js) и ДЕМО (придуманный полёт).
//  Разметка экранов - index.html, язык, вид и окна - ui.js, стили - screens.css и app.css.
// ============================================================================
'use strict';
// Сборка программы. Если страница (index.html) другой сборки - телефон взял старую
// страницу из памяти: очищаю память и загружаю заново (один раз за минуту).
const BUILD = 32;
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

// Модель сверху (нос вверх) для карты: жёлтая с тёмной обводкой, видно на любом снимке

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
const dirName = (b) => tr('С СВ В ЮВ Ю ЮЗ З СЗ').split(' ')[Math.round(b / 45) % 8];
const fmtTime = (s) => { s = Math.max(0, Math.floor(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const comma = (v, d = 1) => (+v.toFixed(d) || 0).toFixed(d).replace('.', UI.dot()).replace('-', '−');   // без «−0»
const fmtDist = (m) => (m < 1000 ? [String(Math.round(m)), tr('м')] : [comma(m / 1000, m < 10000 ? 2 : 1), tr('км')]);
const signed = (v) => (v > 0.05 ? '+' : '') + comma(v);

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
    // как летает F1B: набор одной длинной спиралью, потом прямо, потом очень большие круги
    if (t < 38)         { phase = 'climb'; v = 8 + 3 * Math.exp(-t / 4); om = 0.2 * Math.min(1, Math.max(0, (37 - t) / 7)); const a = P.top * (1 - Math.exp(-(t + dt) / 9)); vs = (a - alt) / dt; alt = a; pitch = 25 + 30 * Math.exp(-t / 8); }
    else if (t < P.dt)  { phase = 'glide'; v = 5; om = 0.1 * Math.min(1, Math.max(0, (t - 46) / 9)); vs = -0.45 + ((t > 70 && t < 140) ? P.therm * Math.sin(Math.PI * (t - 70) / 70) : 0); alt += vs * dt; pitch = -3 + 1.2 * Math.sin(t / 4); }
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
// фаза полёта: слово и цвет подписи (c-climb, c-glide, c-dt - app.css)
const PHASE = {
  ground: { t: 'На земле', c: '' },
  climb:  { t: 'Набор',    c: 'c-climb' },
  glide:  { t: 'Полёт',    c: 'c-glide' },
  dt:     { t: 'DT',       c: 'c-dt' },
  landed: { t: 'Села',     c: '' },
};
const TRACK = { climb: '#FFC928', glide: '#7CE0B0', dt: '#FF7A66' };   // линия полёта поверх снимка (карта и 3D)

// ---------------------------- экраны ----------------------------------------
// переход: вглубь экран въезжает справа, назад - слева. SW.quiet - назад свайпом, экран уже на месте
const SW = { quiet: false, deep: { 'scr-pick': 0, 'scr-timer': 1, 'scr-phub': 1, 'scr-dir': 3, 'scr-flight': 4 } };
function show(id) {
  const was = $('.screen.active'), D = (k) => SW.deep[k] ?? 2, el = $('#' + id);
  $$('.screen').forEach((s) => { s.classList.toggle('active', s.id === id); s.classList.remove('go-in', 'go-out'); });
  if (was && was !== el && !SW.quiet) { el.classList.add(D(id) >= D(was.id) ? 'go-in' : 'go-out'); el.addEventListener('animationend', (e) => { if (e.target === el) el.classList.remove('go-in', 'go-out'); }, { once: true }); }
}
const isOn = (id) => $('#' + id).classList.contains('active');

// ============================================================================
//  ИДТИ К МОДЕЛИ. NAV {d, b, near, why} заполняет mapView() (демо и живой).
//  Стрелка = направление на модель минус куда смотрит телефон (компас телефона).
//  Без компаса - стрелка от севера (буква С сверху) и слова «Иди на ЮВ».
// ============================================================================
let NAV = { d: null, b: null, near: false, why: '' };
const GUIDE = {
  on: false, buzzed: false,
  open() {
    if (MODE === 'real') GEO.compass(true);                    // нажатие - можно спросить разрешение
    this.on = true; this.buzzed = false; $('#guide').hidden = false; this.rose(); this.tick();
  },
  close() { this.on = false; $('#guide').hidden = true; },
  hdg() { return MODE === 'real' ? GEO.heading() : S.meHdg; },
  rose() {                                                     // шкала и стороны света
    $('#gRose').innerHTML = Array.from({ length: 72 }, (_, i) => `<path d="M0-150V${i % 18 === 0 ? -128 : i % 6 === 0 ? -136 : -142}" transform="rotate(${i * 5})"${i % 18 === 0 ? ' class="big"' : ''}/>`).join('')
      + [0, 1, 2, 3].map((i) => `<g transform="rotate(${i * 90}) translate(0 -106)"><text data-a="${i * 90}"${i ? '' : ' class="n"'}>${dirName(i * 90)}</text></g>`).join('');
  },
  turn(rose, arrow) {
    $('#gRose').setAttribute('transform', `rotate(${rose.toFixed(1)})`);
    $$('#gRose text').forEach((t) => t.setAttribute('transform', `rotate(${(-rose - t.dataset.a).toFixed(1)})`));   // буквы стоят прямо
    if (arrow != null) $('#gArrow').setAttribute('transform', `rotate(${arrow.toFixed(1)})`);
  },
  tick() {
    if (!this.on) return;
    requestAnimationFrame(() => this.tick());
    const { d, b, near } = NAV, h = this.hdg(), g = $('#guide');
    const [dv, du] = d != null ? fmtDist(d) : ['—', ''];
    UI.text($('#gDist'), dv); UI.text($('#gDistU'), du);
    $('#gCmp').hidden = !(MODE === 'real' && h == null);
    g.classList.toggle('is-none', b == null);
    if (b == null) { g.classList.remove('ok'); this.turn(-(h || 0), 0); UI.text($('#gSay'), NAV.why || tr('Жду место модели и телефона')); UI.text($('#gHint'), ''); return; }
    if (h == null) {                                           // компаса нет - всё от севера
      this.turn(0, b); g.classList.toggle('ok', near);
      UI.text($('#gSay'), near ? tr('Модель рядом, смотри вокруг') : tr('Иди на {d}', { d: dirName(b) }));
      UI.text($('#gHint'), tr('Компас телефона выключен. Стрелка показывает от севера, север сверху'));
      return;
    }
    const rel = ((b - h) % 360 + 540) % 360 - 180, a = Math.abs(Math.round(rel));   // -180..180: + направо, - налево
    this.turn(-h, rel); g.classList.toggle('ok', near || a <= 15);
    UI.text($('#gSay'), near ? tr('Модель рядом, смотри вокруг') : a <= 15 ? tr('Иди прямо') : a >= 150 ? tr('Развернись назад')
      : tr(rel > 0 ? 'Поверни направо на {a}°' : 'Поверни налево на {a}°', { a }));
    UI.text($('#gHint'), tr('Модель на {d}, {b}°. Держи телефон ровно, экраном вверх', { d: dirName(b), b: Math.round(b) }));
    if (near && !this.buzzed && navigator.vibrate) { navigator.vibrate([200, 100, 200]); this.buzzed = true; }
  },
};

// опасное действие - только вторым нажатием в течение 3 с. el - нажатая кнопка: после первого нажатия
// на ней «Точно?» (сообщение внизу легко не заметить).
const SURE = { k: null, t: 0, el: null, txt: '', tm: 0 };
function sureReset() {
  if (SURE.el) { SURE.el.textContent = SURE.txt; SURE.el.classList.remove('sure'); }
  clearTimeout(SURE.tm); SURE.k = null; SURE.el = null;
}
function sure(key, el) {
  if (SURE.k === key && Date.now() - SURE.t < 3000) { sureReset(); return true; }
  sureReset();
  SURE.k = key; SURE.t = Date.now(); SURE.el = el; SURE.txt = el.textContent;
  el.textContent = tr('Точно?'); el.classList.add('sure'); SURE.tm = setTimeout(sureReset, 3000);
  return false;
}
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  t.style.setProperty('--toast-b', (isOn('scr-pult') && $('#guide').hidden ? $('#sheet').offsetHeight + ($('.mshow').offsetHeight ? 80 : 12) : isOn('scr-flights') && !$('#scr-flights').classList.contains('sel') ? 154 : 92) + 'px');   // не закрывать главную кнопку и кнопки карты
  clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('show'), 3000);
}

// ============================================================================
//  КАРТА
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
  return L.tileLayer(t.url, { subdomains: t.sub || 'abc', maxNativeZoom: t.maxNative, maxZoom: 20, attribution: tr(t.attr), crossOrigin: 'anonymous', keepBuffer: 4 });
}
function setLayer(k) {
  S.layer = k; localStorage.setItem('f1b.layer', k);
  if (layerObj) map.removeLayer(layerObj);
  layerObj = makeLayer(k).addTo(map);
  $$('.lay').forEach((b) => b.setAttribute('aria-pressed', b.dataset.layer === k));
}
function divIcon(html, cls, size) { return L.divIcon({ html, className: cls || '', iconSize: size || null }); }

function initMap() {
  map = L.map('map', { zoomControl: false, attributionControl: true, zoomSnap: 0.25, inertia: true }).setView(FIELD, 16.25);
  map.attributionControl.setPrefix(false);
  setLayer(S.layer);
  // сначала тёмные тени (под линией), потом цветные линии трека
  for (const k in TRACK) tracks[k] = { halo: L.polyline([], { color: '#0E0E0D', weight: 6.5, opacity: .45, lineCap: 'round', lineJoin: 'round' }).addTo(map) };
  for (const k in TRACK) tracks[k].line = L.polyline([], { color: TRACK[k], weight: 3.5, lineCap: 'round', lineJoin: 'round' }).addTo(map);
  tracks.walk = { line: L.polyline([], { color: '#69A9FF', weight: 3, dashArray: '2 7', lineCap: 'round' }).addTo(map) };

  line = L.polyline([], { color: '#FFFFFF', weight: 2, dashArray: '2 8', lineCap: 'round' }).addTo(map);
  const pin = (t, c) => divIcon(`<div class="mk-pin"><div class="pin ${c}"><b data-i="${t}">${tr(t)}</b><i></i></div></div>`, '', [0, 0]);
  lineLbl = L.marker(FIELD, { icon: divIcon('<div class="mk-label">—</div>', '', [0, 0]), interactive: false, zIndexOffset: 400 }).addTo(map);
  mk.start = L.marker(FIELD, { icon: pin('Старт', ''), interactive: false }).addTo(map);
  mk.dt = L.marker(FIELD, { icon: pin('DT', 'dt'), interactive: false });
  mk.me = L.marker(S.me || FIELD, { icon: divIcon('<div class="mk-me"><div class="mk-cone"></div><div class="mk-dot"></div></div>', '', [80, 80]), interactive: false, zIndexOffset: 500 }).addTo(map);
  mk.model = L.marker(FIELD, { icon: divIcon('<div class="mk-wrap"><div class="mk-landed"></div><div class="mk-plane">' + '<img src="img/f1b_top.webp" alt="" draggable="false">' + '</div></div>', '', [60, 60]), zIndexOffset: 1000 }).addTo(map);
  mk.model.on('click', () => panelOpen(true));
  mk.pult = L.marker(FIELD, { icon: divIcon(`<div class="mk-pult"><svg viewBox="-60 -76 120 152">${UI.PULT}</svg></div>`, '', [40, 40]), interactive: false, zIndexOffset: 800 });
  map.on('dragstart', () => setFollow(false));
}
function setFollow(on) { S.follow = on; $('#btnModel').hidden = on; }   // пока карта сама идёт за моделью, кнопка не нужна

// нижняя панель: закрыта - главное, открыта - ещё координаты, GPS, курс, радио, маршрут
function panelOpen(on) { $('#sheet').classList.toggle('open', on); $('#handle').setAttribute('aria-expanded', on); $$('.mside,.mshow,.mmsg').forEach((e) => e.classList.toggle('behind', on)); sheetSize(); }   // раскрытая панель - вместо кнопок карты
function sheetSize() { document.documentElement.style.setProperty('--sheet-h', $('#sheet').offsetHeight + 'px'); }
function fitAll() {
  const pts = [S.me, modelPos()].filter(Boolean);
  if (MODE === 'real') LIVE.pts.forEach((p) => pts.push([p.lat, p.lon]));
  if (!pts.length) { toast(tr('Показывать пока нечего: жду GPS')); return; }
  for (const k in TRACK) tracks[k].line.getLatLngs().forEach((p) => pts.push([p.lat, p.lng]));
  const z = mapFree(40);   // на низком экране место для модели остаётся
  map.fitBounds(L.latLngBounds(pts), { paddingTopLeft: [z.l, z.top], paddingBottomRight: [90, map.getSize().y - z.bot], maxZoom: 18 });   // справа - кнопки
}

// ---- текущая точка полёта
function sampleAt(t) {
  if (t < 0) return { t, lat: FIELD[0], lon: FIELD[1], alt: 0, vs: 0, spd: 0, hdg: 210, phase: 'ground' };
  const i = Math.min(FLIGHT.pts.length - 1, Math.floor(t / 0.5));
  return { ...FLIGHT.pts[i], i };
}
const modelPos = () => { if (MODE === 'real') return LIVE.model; const s = sampleAt(S.sim); return [s.lat, s.lon]; };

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

// ---- ЧИСЛА НА КАРТЕ: одно место для настоящего полёта (LIVE.render) и демо (render).
//  v: phase, state, fly, dt ('до DT 1:49'), pct (полоса, %), red, d (м), b (°), near, h (куда смотрит телефон), why,
//     alt, vs, start (м), age (с), old, coord, gps, hdg, lora, bp, bt (батареи, %)
let MV = {};
const setA = (el, a) => { a = String(a); if (el.getAttribute('transform') !== a) el.setAttribute('transform', a); };
const U = (v, u) => (v == null ? ['—', ''] : [v, tr(u)]);
function age(s) { return s == null ? ['—', ''] : s < 10 ? [comma(s), tr('с')] : s < 60 ? [Math.round(s), tr('с')] : s < 3600 ? [Math.round(s / 60), tr('мин')] : [Math.round(s / 3600), tr('ч')]; }
function mapView(v) {
  MV = v;
  const T = UI.text, pct = (x) => (x == null ? '—' : x + ' %');
  T($('#flTime'), fmtTime(v.fly)); T($('#flState'), v.state); T($('#flDt'), v.dt);
  $('#flBar').style.width = Math.max(0, Math.min(100, v.pct)) + '%'; $('#flBar').className = v.red ? 'red' : '';
  for (const [id, name, x] of [['#bPt', 'пульт', v.bp], ['#bTt', 'таймер', v.bt]]) { T($(id), tr(name) + ' ' + pct(x)); $(id).className = x != null && x < 20 ? 'rd' : ''; }
  const [dv, du] = v.d != null ? fmtDist(v.d) : ['—', ''];
  T($('#dist'), dv); T($('#distU'), du);
  const sheet = $('#sheet'); sheet.classList.toggle('near', !!v.near); sheet.classList.toggle('is-none', v.b == null);
  T($('#distS'), v.why || (v.near ? tr('Модель рядом, смотри вокруг') : tr('до модели, {d} {b}°', { d: dirName(v.b), b: Math.round(v.b) }) + (v.h == null ? '. ' + tr('Компас телефона выключен') : '')));
  setA($('#dialArrow'), `rotate(${v.b == null ? 0 : (v.b - (v.h || 0)).toFixed(0)})`);
  NAV = { d: v.d, b: v.b, near: v.near, why: v.why };
  $('#btnGo').classList.toggle('main', v.d != null);             // нет места модели - кнопка не главная
  const alt = [...U(v.alt != null ? Math.round(v.alt) : null, 'м'), tr('высота'), 'ye'];
  const vs = [...U(v.vs != null ? signed(v.vs) : null, 'м/с'), tr('подъём'), v.vs > 0.2 ? 'gr' : v.vs < -1.5 ? 'rd' : ''];
  const data = [...age(v.age), tr('данные'), v.old ? 'wn' : ''], st = v.start != null ? fmtDist(v.start) : ['—', ''];
  const landed = v.phase === 'landed' || v.phase === 'dt';
  const f3 = $('#scr-pult').classList.contains('mode3d'), box = $('#mFacts');
  box.classList.toggle('f4', f3);
  UI.facts(box, f3 ? [alt, vs, [dv, du, tr('до модели'), 'ye'], data] : [alt, landed && v.phase === 'landed' ? [...st, tr('от старта'), 'ye'] : vs, data]);
  T($('#rCoord'), v.coord || '—'); UI.html($('#mStart'), UI.unit(...st)); $('#mStart').className = st[0] === '—' ? '' : 'ye'; T($('#rGps'), v.gps); T($('#rHdg'), v.hdg); T($('#rLora'), v.lora);
  $('#rGps').className = /^[23]D/.test(v.gps) ? 'bl' : ''; $('#rHdg').className = /^\d/.test(v.hdg) ? 'bl' : ''; $('#rLora').className = v.rssi != null ? 'vi' : '';
  if ($('#view3d').classList.contains('full')) {                 // полный экран 3D: всё важное поверх полёта
    T($('#hTime'), fmtTime(v.fly)); T($('#hState'), v.state); T($('#hDt'), v.dt);
    const dir = v.b != null ? [Math.round(v.b) + '°', dirName(v.b)] : ['—', ''];
    UI.html($('#hGrid'), hudCells([alt, vs, [dv, du, tr('до модели'), 'ye'], [...dir, tr('куда'), 'bl'], [...st, tr('от старта'), 'ye'], data, [v.rssi != null ? comma(v.rssi, 0) : '—', v.rssi != null ? tr('дБм') : '', tr('радио'), v.rssi != null ? 'vi' : ''], [`${v.bp ?? '—'} / ${v.bt ?? '—'}`, '%', tr('батареи')]]));
  }
}
const hudCells = (a) => a.map(([v, u, l, c]) => `<div><b class="${v === '—' ? '' : c || ''}">${UI.unit(v, u)}</b><span>${l}</span></div>`).join('');

// ---- сообщения на карте: [[значок, цвет, заголовок, пояснение], ...] (не больше двух сразу)
function mapMsgs(list, last) {                              // last - самое неважное, после «Нет интернета»
  if (!navigator.onLine) list.push(['net', 'wn', tr('Нет интернета'), tr('Карта из памяти телефона')]);
  if (last) list.push(last);
  const box = $('#mmsg'), l = list.slice(0, 2);
  UI.html(box, l.map(([i, c, t, s]) => `<div><span class="${c}">${UI.ic(i, 22)}</span><span>${t}${s ? `<small>${s}</small>` : ''}</span></div>`).join(''));
  box.hidden = !l.length;
  // низкий экран: второе сообщение прячу, если из-за него не видно карту
  if (l.length > 1) { const x = box.lastElementChild; x.style.display = ''; if ($('#map').clientHeight - $('#sheet').offsetHeight - box.offsetTop - box.offsetHeight < 110) x.style.display = 'none'; }
}

// ---- держать модель (или меня) в свободной части карты
// занято сверху: шапка и сообщения
function mapTop() { const m = $('#mmsg'); return Math.max(110, m.hidden ? 0 : m.offsetTop + m.offsetHeight + 34); }
// свободная часть карты: над кнопками «самолёт» и «пульт», а если по высоте не хватает - правее них
function mapFree(gap) {
  const h = map.getSize().y - $('#sheet').offsetHeight, top = mapTop(), btn = $('.mshow').offsetHeight;   // панель раскрыта - кнопок нет
  if (btn && h - 98 - top >= 40) return { l: 45, top, bot: h - 98 };
  return { l: btn ? 165 : 45, top: Math.min(top, h - gap - 40), bot: h - gap };
}
function followTo(p) {
  const size = map.getSize(), pt = map.latLngToContainerPoint(p), { l, top, bot } = mapFree(30);
  if (pt.x < l || pt.x > size.x - 90 || pt.y < top || pt.y > bot) {   // справа - кнопки
    const target = map.containerPointToLatLng([l > 45 ? (l + size.x - 90) / 2 : size.x / 2, (top + bot) / 2]), c = map.getCenter();
    map.panTo([c.lat + p[0] - target.lat, c.lng + p[1] - target.lng], { animate: true, duration: 0.6 });
  }
}
const layerOn = (x, on) => { if (on && !map.hasLayer(x)) x.addTo(map); if (!on && map.hasLayer(x)) map.removeLayer(x); };
function lineTo(me, m, d) {                                        // линия я -> модель с расстоянием
  if (d == null) { line.setLatLngs([]); layerOn(lineLbl, false); return; }
  line.setLatLngs([me, m]); layerOn(lineLbl, d >= 25);
  lineLbl.setLatLng([(me[0] + m[0]) / 2, (me[1] + m[1]) / 2]);
  const lb = lineLbl.getElement(); if (lb) UI.text(lb.firstChild, fmtDist(d).join(' '));
}
function modelMark(p, hdg, landed) {
  mk.model.setLatLng(p); const el = mk.model.getElement(); if (!el) return;
  el.querySelector('.mk-plane').style.transform = `rotate(${hdg}deg)`; el.querySelector('.mk-wrap').classList.toggle('landed', landed);
}

// ---- демо: обновить карту
function render() {
  const s = sampleAt(S.sim), m = [s.lat, s.lon];
  drawTrack(s.i !== undefined ? s.i : -1);
  layerOn(mk.model, VIS.model);
  layerOn(mk.pult, VIS.pult); mk.pult.setLatLng([S.me[0] + 0.00002, S.me[1] + 0.00003]);   // в демо пульт в руке
  modelMark(m, s.hdg, s.phase === 'landed');
  mk.me.setLatLng(S.me);
  const me = mk.me.getElement(); if (me) me.querySelector('.mk-cone').style.transform = `rotate(${S.meHdg}deg)`;
  const d = distM(S.me, m), sim = Math.max(0, S.sim), landed = s.phase === 'landed';
  lineTo(S.me, m, d);
  mapView({ phase: s.phase, state: tr(PHASE[s.phase].t), fly: Math.min(sim, FLIGHT.land), pct: sim / DT_AT * 100, red: landed || s.phase === 'dt',
    dt: landed ? tr('{t} назад', { t: fmtTime(S.sim - FLIGHT.land) }) : s.phase === 'dt' ? tr('DT был в {t}', { t: fmtTime(DT_AT) }) : tr('до DT {t}', { t: fmtTime(DT_AT - sim) }),
    d, b: bearing(S.me, m), near: d < 15 && landed, h: S.meHdg, alt: s.alt, vs: landed || s.phase === 'ground' ? 0 : s.vs, start: distM(FIELD, m), age: 0.2 + ((S.sim * 7.3) % 1 + 1) % 1 * 0.5,
    coord: `${s.lat.toFixed(6)}, ${s.lon.toFixed(6)}`, gps: tr('3D, {n} спутн.', { n: 9 }), hdg: `${Math.round(s.hdg)}°, ${comma(s.spd * 3.6, 0)} ${tr('км/ч')}`,
    rssi: Math.round(-34 - d / 25), lora: `${comma(-34 - d / 25, 0)} ${tr('дБм')}`, bp: 100, bt: 84 });
  mapMsgs([]);
  if (V3.on) V3.update();
  UI.text($('#dTime'), (S.sim < 0 ? '−' : '') + fmtTime(Math.abs(S.sim)));
  if (document.activeElement !== $('#dRange')) $('#dRange').value = S.sim;
  if (S.follow) followTo(m);
}

// ---- что видно на карте (модель, пульт; я - всегда)
const VIS = (() => { try { return Object.assign({ model: true, pult: true }, JSON.parse(localStorage.getItem('f1b.vis') || '{}')); } catch (e) { return { model: true, pult: true }; } })();
const visSync = () => $$('[data-vis]').forEach((x) => x.setAttribute('aria-checked', !!VIS[x.dataset.vis]));

function openPult() {
  show('scr-pult');
  if (!map) {
    initMap();
    const lp = FLIGHT.pts[FLIGHT.pts.length - 1];       // хватит времени дойти до модели пешком
    $('#dRange').max = Math.ceil(FLIGHT.land + distM(ME0, [lp.lat, lp.lon]) / 1.5 + 25);
    setInterval(tick, 100);
  }
  setTimeout(() => { map.invalidateSize(); if (MODE === 'real') LIVE.render(); else render(); sheetSize(); }, 50);
}
let lastTick = performance.now();
function tick() {
  const now = performance.now(), dtR = Math.min(0.3, (now - lastTick) / 1000); lastTick = now;
  if (!isOn('scr-pult')) return;
  if (MODE === 'real') { LIVE.render(); return; }
  if (S.play) {
    const dts = dtR * S.speed;
    S.sim = Math.min(S.sim + dts, +$('#dRange').max);
    stepMe(dts);
    if (S.sim >= +$('#dRange').max) setPlay(false);
  }
  render();
}
// ---- полный экран 3D
function setFull(el, on, v) {
  el.classList.toggle('full', on); UI.apply(el);
  try {                                             // настоящий полный экран, где браузер умеет (на iPhone - нет)
    if (on && document.documentElement.requestFullscreen && !document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {});
    if (!on && document.fullscreenElement) document.exitFullscreen().catch(() => {});
  } catch (e) { /* пусто */ }
  if (v === V3) { if (MODE === 'real') LIVE.render(); else render(); }   // сначала цифры наверху: от их высоты зависит место под полёт
  requestAnimationFrame(() => { v.resize(); v.update(true); if (v.curView) v.view(v.curView); });   // вид заново под новый размер
}
async function set3d(on) {                          // карта <-> 3D
  if (!on && $('#view3d').classList.contains('full')) setFull($('#view3d'), false, V3);
  $('#scr-pult').classList.toggle('mode3d', on); $('#btn3d').textContent = on ? '2D' : '3D';
  if (on) panelOpen(false);
  if (MODE === 'real') LIVE.render(); else render();
  sheetSize(); V3.on = on;
  if (on && !V3.ready) await V3.init(); else if (on) { V3.resize(); if (MODE === 'real') V3.load(); else V3.update(true); }
}

function setPlay(on) { S.play = on; UI.icon($('#dPlay svg'), on ? 'pause' : 'play'); }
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
const offLayers = () => (off.lay === 'all' ? ['sat', 'dark'] : [S.layer]);
const mb = (n) => comma(n / 1048576, 1) + ' ' + tr('МБ');
function offGo(b, s, busy) { UI.text($('#oGo b'), b); UI.text($('#oGo small'), s); $('#oGo').classList.toggle('is-changed', !busy); $('#oGo').classList.toggle('is-sending', !!busy); }
function offEstimate() {
  for (const [id, k] of [['oRad', 'rad'], ['oZoom', 'z'], ['oLay', 'lay']]) $$('#' + id + ' button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.v === String(off[k])));
  if (off.busy || !map) return;
  const n = tileList([map.getCenter().lat, map.getCenter().lng], off.rad, off.z, offLayers()).length;
  offGo(tr('Сохранить карту'), tr('{n} кусочков, около {m} МБ', { n, m: comma(n * 0.012, 0) }));   // спутник ~12 КБ на кусочек
}
async function offStore() {
  let txt;
  try {
    const keys = await (await caches.open(TILE_CACHE)).keys();
    const est = navigator.storage && navigator.storage.estimate ? await navigator.storage.estimate() : null;
    txt = tr('В памяти кусочков: {n}', { n: keys.length }) + (est ? ', ' + mb(est.usage) : '');
    $('#oClear').hidden = !keys.length;
  } catch (e) { txt = tr('Память недоступна в этом браузере'); $('#oClear').hidden = true; }
  UI.text($('#oStore'), txt);
}
async function offDownload() {
  if (off.busy) { off.stop = true; return; }
  const urls = tileList([map.getCenter().lat, map.getCenter().lng], off.rad, off.z, offLayers());
  let cache; try { cache = await caches.open(TILE_CACHE); } catch (e) { toast(tr('Память недоступна в этом браузере')); return; }
  off.busy = true; off.stop = false;
  let done = 0, bytes = 0, fail = 0, i = 0;
  const upd = () => {
    $('#oBar').style.transform = `scaleX(${done / urls.length})`;
    offGo(tr('Остановить'), tr('{a} из {b}', { a: done, b: urls.length }) + ', ' + mb(bytes) + (fail ? ', ' + tr('ошибок {n}', { n: fail }) : ''), true);
  };
  upd();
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
  off.busy = false; $('#oBar').style.transform = '';
  offEstimate(); offStore();
  toast(off.stop ? tr('Остановлено. Сохранено {a} из {b}', { a: done - fail, b: urls.length }) : fail ? tr('Сохранено не всё, ошибок {n}. Нажми ещё раз', { n: fail }) : tr('Карта сохранена'));
}

// ============================================================================
//  КНОПКИ
// ============================================================================
function bind() {
  const on = (id, f, ev = 'click') => $(id).addEventListener(ev, f);
  on('#devTimer', () => LIVE.pickCard('timer'));
  on('#devPult', () => LIVE.pickCard('pult'));
  const toPick = () => { show('scr-pick'); LIVE.cards(); };
  on('#phBack', toPick); on('#tBack', toPick);
  on('#pBack', () => { if ($('#scr-pult').classList.contains('mode3d')) set3d(false); LIVE.openPHub(); });
  $$('#phMenu [data-go]').forEach((b) => b.addEventListener('click', () => {
    if (b.dataset.go === 'cal') LIVE.calOpen('pult'); else if (MODE === 'real') LIVE.openMap(); else openPult();
  }));
  // что видно на карте
  visSync();
  $$('[data-vis]').forEach((b) => b.addEventListener('click', () => {
    const k = b.dataset.vis; VIS[k] = !VIS[k]; visSync();
    try { localStorage.setItem('f1b.vis', JSON.stringify(VIS)); } catch (er) { /* пусто */ }
    if (MODE === 'real') { LIVE.render(); if (VIS[k] && b.closest('.mshow')) LIVE.visWhy(k); } else render();
  }));
  on('#btnFull', () => { setFull($('#view3d'), true, V3); });
  on('#hudX', () => setFull($('#view3d'), false, V3));
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) for (const [el, v] of [[$('#view3d'), V3], [$('#f3d'), F3]]) if (el.classList.contains('full') && v) setFull(el, false, v); });
  on('#btn3d', () => set3d(!$('#scr-pult').classList.contains('mode3d')));
  $$('#v3tools [data-v], #v3full [data-v]').forEach((b) => b.addEventListener('click', () => V3.view(b.dataset.v)));
  $$('#v3tools [data-follow], #v3full [data-follow]').forEach((b) => b.addEventListener('click', () => V3.follow()));
  $$('.lay').forEach((b) => b.addEventListener('click', () => { setLayer(b.dataset.layer); offEstimate(); }));
  on('#btnModel', () => { const p = modelPos(); if (!p) { toast(tr('У модели ещё нет места по GPS')); return; } setFollow(true); map.setView(p, Math.max(map.getZoom(), 16.5)); });
  on('#btnMe', () => { if (!S.me) { toast(tr('Жду GPS телефона')); return; } UI.sheet(''); setFollow(false); map.setView(S.me, Math.max(map.getZoom(), 17)); });
  on('#btnFit', () => { setFollow(false); fitAll(); });
  on('#btnGo', () => GUIDE.open()); on('#dial', () => GUIDE.open());
  on('#gX', () => GUIDE.close()); on('#gCmp', () => GEO.compass());

  on('#handle', () => panelOpen(!$('#sheet').classList.contains('open')));
  let y0 = null;
  $('#sheet').addEventListener('touchstart', (e) => { y0 = e.target.closest('.more,input') ? null : e.touches[0].clientY; }, { passive: true });   // список внутри прокручивается сам
  $('#sheet').addEventListener('touchend', (e) => { if (y0 === null) return; const dy = e.changedTouches[0].clientY - y0; y0 = null; if (Math.abs(dy) > 30 && !$('#scr-pult').classList.contains('mode3d')) panelOpen(dy < 0); });
  on('#btnCopy', async () => {
    if (!modelPos()) { toast(tr('У модели ещё нет места по GPS')); return; }
    try { await navigator.clipboard.writeText($('#rCoord').textContent); toast(tr('Координаты скопированы')); } catch (e) { toast(tr('Скопировать не получилось')); }
  });
  on('#btnNav', () => { const p = modelPos(); if (!p) { toast(tr('У модели ещё нет места по GPS')); return; } window.open(`https://www.google.com/maps/dir/?api=1&destination=${p[0].toFixed(6)},${p[1].toFixed(6)}&travelmode=walking`, '_blank'); });

  // демо-полёт
  on('#dPlay', () => { if (S.sim >= +$('#dRange').max) restartDemo(); setPlay(!S.play); });
  on('#dSpeed', () => { S.speed = nextSpeed(S.speed); $('#dSpeed').textContent = '×' + S.speed; });
  on('#dRange', (e) => {
    const t = +e.target.value;
    if (t < S.sim) { S.me = ME0.slice(); S.walk = []; tracks.walk.line.setLatLngs([]); }
    S.sim = t; render();
  }, 'input');

  // карта без интернета
  UI.onOpen.layers = () => { offEstimate(); offStore(); };
  for (const [id, key] of [['oRad', 'rad'], ['oZoom', 'z'], ['oLay', 'lay']]) $$('#' + id + ' button').forEach((b) => b.addEventListener('click', () => { off[key] = isNaN(+b.dataset.v) ? b.dataset.v : +b.dataset.v; offEstimate(); }));
  on('#oGo', offDownload);
  on('#oClear', async (e) => { if (!sure('oclear', e.currentTarget)) return; await caches.delete(TILE_CACHE); offStore(); toast(tr('Карты удалены из памяти')); });

  new ResizeObserver(() => { if ($('#sheet').offsetHeight) sheetSize(); }).observe($('#sheet'));   // панель сама стала выше или ниже - кнопки над ней идут следом
  window.addEventListener('resize', () => { if (map) { map.invalidateSize(); sheetSize(); if (V3.ready) V3.resize(); } });   // V3 - только при открытой карте: view3d.js грузится позже (F39)
  UI.on(() => { sureReset(); if (map) { UI.apply($('#map')); if (MODE === 'real') LIVE.render(); else render(); sheetSize(); if (V3.ready) V3.lang(); } if (GUIDE.on) GUIDE.rose(); offEstimate(); offStore(); });
}
const nextSpeed = (x) => (x === 1 ? 5 : x === 5 ? 20 : 1);        // скорость показа полёта: 1, 5, 20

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
