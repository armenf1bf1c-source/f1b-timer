// ============================================================================
//  timer.js - раздел "Таймер": данные программы и Полёты. Экраны Программа, Серво, Звук и блинкер - screens.js (App_v26).
//  Серво: в настоящем режиме двигает серво таймера по Bluetooth (Timer_v9, только на земле).
//  Пока ДЕМО: "таймер" живёт в памяти телефона. Когда подключим Bluetooth,
//  чтение/отправка и движение серво пойдут в настоящий таймер.
//  Программа КАК В SIMPLICITY (App_v13, Timer_v16):
//    команды 1..6 - время и положение серво, можно выключить (положение 0 в таймере),
//    команда 7    - DT (всегда последняя),
//    App_v17/18 (Армен): положений 8 и 9 НЕТ. SET - 0°, ещё SET - команда 1 (винт),
//    держать SET - DT и спать; на DT держать SET - снова 0° (Timer_v21). Команду 1 выключить нельзя.
//  t - время от старта (сотые секунды), u - положение серво в ГРАДУСАХ 0..180.
//  Каждое следующее включённое положение 1..7 БОЛЬШЕ предыдущего (просьба Армена).
// ============================================================================
'use strict';
const LAST = 6;                                         // команда 7 = DT
const STEP_DEF = [[20, 44, 1], [450, 74, 1], [3400, 104, 1], [3500, 134, 1], [3600, 140, 0], [3700, 150, 0], [18100, 164, 1]];   // Simplicity x2 = градусы
const PROG_DEF = { name: 'F1B-1', steps: STEP_DEF.map(([t, u, on]) => ({ t, u, on: !!on })), prep: 44, ready: 14, sound: true, rb: false, blinker: false };
const clone = (o) => JSON.parse(JSON.stringify(o));
const load = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch (e) { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { toast(tr('Память телефона заполнена')); } };
let PROG = load('f1b.prog3', clone(PROG_DEF));          // что на экране
PROG.steps[0].on = true;                                // v17: команда 1 (винт) всегда включена
let INTIMER = load('f1b.intimer3', clone(PROG_DEF));    // что сейчас в таймере (демо)
// время: сотые секунды -> текст
function fmtT(cs, dt) {
  const s = cs / 100;
  if (dt || s >= 60) return Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
  if (s < 10) return s.toFixed(2).replace('.', ',');
  return s.toFixed(1).replace('.', ',');
}
// что в таймере, могло измениться (LIVE.progRead) - обновить открытый экран
function renderSync() { if (window.ND) ND.sync(); }
// назад с экранов программы и серво в меню таймера
function backToTimer() { LIVE.openTimer(); }

// ============================================================================
//  ПОЛЁТЫ
// ============================================================================
// Демо-полёты: разные ветер, термик, DT. Записи таймера (CSV) открываются кнопкой.
const DEMO_FL = [
  { no: 14, date: '2026-12-16T11:42', o: { wTo: 55, wS: 1.8, therm: 0.95, h0: 210 }, isNew: true },
  { no: 13, date: '2026-12-16T10:15', o: { wTo: 70, wS: 2.6, therm: 0.4, h0: 120, top: 92 } },
  { no: 12, date: '2026-12-14T15:03', o: { wTo: 30, wS: 1.1, therm: 1.6, h0: 300, top: 101, t0: 21 } },
  { no: 11, date: '2026-12-14T13:47', o: { wTo: 95, wS: 3.4, therm: 0.0, h0: 40, top: 88, dt: 150, t0: 20 } },
];
let FL = load('f1b.flights', []);                     // открытые из файлов
const demoCache = {};
function getFlight(f) {
  if (f.pts) return f;
  if (!demoCache[f.no]) { const m = makeFlight({ ...f.o, field: moveM(FIELD, f.no * 7 - 90, -f.no * 5) }); demoCache[f.no] = { ...f, ...m }; }
  return demoCache[f.no];
}
function stats(F) {
  const P = F.pts.filter((p) => p.phase !== 'ground');
  const top = P.reduce((a, p) => (p.alt > a.alt ? p : a), P[0]);
  const dtP = F.dtT != null ? P.find((p) => p.t >= F.dtT) : null;
  const last = P[P.length - 1];
  const gl = P.filter((p) => p.phase === 'glide');
  const sink = gl.length ? gl.reduce((a, p) => a + p.vs, 0) / gl.length : 0;
  const lift = gl.length ? Math.max(...gl.map((p) => p.vs)) : 0;
  const drift = last.lat ? distM([P[0].lat, P[0].lon], [last.lat, last.lon]) : null;
  const drDir = last.lat ? bearing([P[0].lat, P[0].lon], [last.lat, last.lon]) : null;
  const temps = P.map((p) => p.temp).filter((v) => v !== undefined);
  return { dur: F.land ?? last.t, top, dtAlt: dtP ? dtP.alt : null, drift, drDir, maxSpd: Math.max(...P.map((p) => p.spd || 0)), sink, lift,
    t0: temps[0], tMin: temps.length ? Math.min(...temps) : null, bat0: P[0].bat, bat1: last.bat, sats: P[0].sats };
}
// цвета рисунков на canvas - из screens.css и app.css (день и ночь)
const css = (el) => { const c = getComputedStyle(el); return (n) => c.getPropertyValue('--' + n).trim(); };
const PH_COL = { climb: 'climb', glide: 'green', dt: 'red', landed: 'red', ground: 'rail' };
function canvas(cv) {                                 // подогнать под экран: [g, ширина, высота]
  const w = cv.clientWidth, h = cv.clientHeight, k = Math.min(3, window.devicePixelRatio || 1);
  if (cv.width !== Math.round(w * k) || cv.height !== Math.round(h * k)) { cv.width = Math.round(w * k); cv.height = Math.round(h * k); }
  const g = cv.getContext('2d'); g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, w, h); return [g, w, h];
}
function spark(cv, F) {
  const [g, w, h] = canvas(cv), C = css(cv), P = F.pts, T0 = P[0].t, T = P[P.length - 1].t - T0 || 1, A = Math.max(...P.map((p) => p.alt)) || 1;
  const X = (p) => (p.t - T0) / T * w, Y = (p) => h - 2 - Math.max(0, p.alt) / A * (h - 4);
  g.lineWidth = 1.8; g.lineJoin = g.lineCap = 'round';
  for (let j = 1; j < P.length; j++) { g.strokeStyle = C(PH_COL[P[j].phase]); g.beginPath(); g.moveTo(X(P[j - 1]), Y(P[j - 1])); g.lineTo(X(P[j]), Y(P[j])); g.stroke(); }
}
function fmtDate(iso) {
  const d = new Date(iso), M = tr('янв фев мар апр мая июн июл авг сен окт ноя дек').split(' ');
  return `${d.getDate()} ${M[d.getMonth()]}, ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
function allFlights() { return realTimer() ? FL : [...FL, ...DEMO_FL]; }   // демо-полёты - только в демо
function renderFlights() {
  const L = allFlights();
  $('#fEmpty').hidden = !!L.length; $('#fList').hidden = !L.length;
  $('#fList').innerHTML = L.map((f, k) => {
    const F = getFlight(f), st = stats(F), mark = F.isNew ? tr('новый') : F.file && F.src !== 'timer' ? tr('файл') : '';
    return `<button type="button" class="fl" data-k="${k}"><span><b>${tr('№')} ${F.no}${mark ? ` <small class="new">${mark}</small>` : ''}</b><small>${fmtDate(F.date)}</small></span><canvas></canvas><span><b class="t thin">${fmtTime(st.dur)}</b><small>${Math.round(st.top.alt)} ${tr('м')}</small></span></button>`;
  }).join('');
  $$('#fList .fl').forEach((b) => {
    spark(b.querySelector('canvas'), getFlight(L[+b.dataset.k]));
    b.addEventListener('click', () => openFlight(getFlight(L[+b.dataset.k])));
  });
}
function openFlights() { show('scr-flights'); renderFlights(); dlCard(); }
// ---- удалить полёт: держать на нём палец, потом «Удалить».
// Из памяти таймера полёт не стирается, поэтому номера удалённых помним (GONE) - иначе он снова придёт как новый.
const GONE = load('f1b.gone', {});                    // {номер таймера: [номера полётов]}
const demoNew = () => DEMO_FL.some((f) => f.isNew);
let delF = null;
function delAsk(f) {
  const F = getFlight(f), st = stats(F); delF = f;
  UI.text($('#delT'), tr('Полёт № {n}', { n: F.no })); UI.text($('#delS'), tr('{d}. Полёт {t}, {a} м', { d: fmtDate(F.date), t: fmtTime(st.dur), a: Math.round(st.top.alt) }));
  UI.sheet('del');
}
function delFlight(f) {
  const k = DEMO_FL.indexOf(f);
  if (k >= 0) DEMO_FL.splice(k, 1);                   // демо-полёт: вернётся, когда приложение откроют снова
  else {
    if (f.src === 'timer') { GONE[f.tid] = [...new Set([...(GONE[f.tid] || []), f.no])]; save('f1b.gone', GONE); }
    FL = FL.filter((x) => x !== f); save('f1b.flights', FL);
    if (!FL.some((x) => x.no === f.no)) localStorage.removeItem('f1b.note.' + f.no);
  }
  renderFlights(); if (!DL.busy && !realTimer()) dlCard();
}

// ---- CSV из таймера (tools/get_flight_v1.ps1) -> полёт
function parseCsv(text, name) {
  const lines = text.trim().split(/\r?\n/);
  const sep = lines[0].includes(';') ? ';' : ',';
  const H = lines[0].split(sep).map((h) => h.trim());
  const col = (row, k) => { const i = H.indexOf(k); return i < 0 ? undefined : +String(row[i]).replace(',', '.'); };
  let pts = lines.slice(1).map((l) => l.split(sep)).map((r) => ({
    t: col(r, 't_s'), lat: col(r, 'lat') || 0, lon: col(r, 'lon') || 0, alt: col(r, 'baro_alt_m') ?? 0, gpsAlt: col(r, 'gps_alt_m'),
    spd: col(r, 'speed_ms') ?? 0, hdg: col(r, 'heading_deg') ?? col(r, 'course_deg') ?? 0, pitch: col(r, 'pitch_deg') ?? 0, roll: col(r, 'roll_deg') ?? 0,
    temp: col(r, 'temp_c'), pos: col(r, 'pos'), sats: col(r, 'sats'), state: col(r, 'state'), bat: col(r, 'bat_v'),
  })).filter((p) => isFinite(p.t));
  if (!pts.length) return null;
  const iTop = pts.reduce((a, p, i) => (p.alt > pts[a].alt ? i : a), 0);
  const dtP = pts.find((p) => p.state === 5), landP = pts.find((p) => p.state === 6);
  pts.forEach((p, i) => {                            // состояние таймера -> фаза (TS_FLIGHT 4, TS_DT 5, TS_LANDED 6)
    p.phase = p.state === 6 ? 'landed' : p.state === 5 ? 'dt' : i <= iTop ? 'climb' : 'glide';
    const q = pts[Math.max(0, i - 5)];
    p.vs = i ? (p.alt - q.alt) / Math.max(0.05, p.t - q.t) : 0;
  });
  const no = +(name.match(/(\d+)/) || [0, FL.length + 100])[1];
  return { no, date: new Date().toISOString(), file: name, pts, dtT: dtP ? dtP.t : null, land: landP ? landP.t : pts[pts.length - 1].t };
}

// ---- двоичный полёт из таймера (rec.hpp: заголовок 32 байта + точки: v1 48 байт, v2 52 байта - + температура и батарея)
function parseBin(buf, no, tid) {
  const v = new DataView(buf);
  if (buf.byteLength < 32 || String.fromCharCode(...new Uint8Array(buf, 0, 8)) !== 'F1BLOG01') return null;
  const rs = v.getUint16(8, true) || 48, N = Math.floor((buf.byteLength - 32) / rs);
  const y = v.getUint8(17), date = y !== 0xFF && y ? new Date(Date.UTC(2000 + y, v.getUint8(16) - 1, v.getUint8(15), v.getUint8(12), v.getUint8(13), v.getUint8(14))).toISOString() : new Date().toISOString();
  const pts = [];
  for (let i = 0; i < N; i++) {
    const o = 32 + i * rs, fix = v.getUint8(o + 44), hd = v.getUint16(o + 24, true);
    pts.push({ t: v.getUint32(o, true) / 1000, lat: fix ? v.getInt32(o + 4, true) / 1e7 : 0, lon: fix ? v.getInt32(o + 8, true) / 1e7 : 0,
      gpsAlt: v.getInt32(o + 12, true) / 100, alt: v.getInt32(o + 16, true) / 100, spd: v.getUint16(o + 20, true) / 100,
      hdg: hd !== 0xFFFF ? hd / 100 : v.getUint16(o + 22, true) / 100, pitch: v.getInt16(o + 26, true) / 100, roll: v.getInt16(o + 28, true) / 100,
      sats: v.getUint8(o + 45), state: v.getUint8(o + 46), pos: v.getUint8(o + 47),
      temp: rs >= 52 && v.getInt16(o + 48, true) !== -32768 ? v.getInt16(o + 48, true) / 100 : undefined, bat: rs >= 52 && v.getUint16(o + 50, true) ? v.getUint16(o + 50, true) / 1000 : undefined });   // v35
  }
  if (!pts.length) return null;
  const F = finishFlight(pts, no, `${tid ? tid + ' ' : ''}№${no}`);
  F.date = date; F.src = 'timer'; F.tid = tid;
  return F;
}
function finishFlight(pts, no, name) {
  const iTop = pts.reduce((a, p, i) => (p.alt > pts[a].alt ? i : a), 0);
  const dtP = pts.find((p) => p.state === 5), landP = pts.find((p) => p.state === 6);
  pts.forEach((p, i) => {
    p.phase = p.state === 6 ? 'landed' : p.state === 5 ? 'dt' : i <= iTop ? 'climb' : 'glide';
    const q = pts[Math.max(0, i - 5)];
    p.vs = i ? (p.alt - q.alt) / Math.max(0.05, p.t - q.t) : 0;
  });
  return { no, date: new Date().toISOString(), file: name, pts, dtT: dtP ? dtP.t : null, land: landP ? landP.t : pts[pts.length - 1].t };
}
// ---- скачать полёты из таймера по Bluetooth: "flist", потом "fget N OFF" кусками по 120 байт
const DL = { busy: false, list: [], act: null };
const realTimer = () => MODE === 'real';
// кнопка внизу списка: и состояние, и действие (act - что сделать по нажатию)
function dlView(cls, icon, title, sub, act) {
  const b = $('#fDl'); b.className = 'send ' + cls; b.disabled = !act; DL.act = act || null;
  UI.icon(b.querySelector('svg'), icon); UI.text(b.querySelector('b'), title); const s = b.querySelector('small'); UI.text(s, sub || ''); s.hidden = !sub;
  if (cls !== 'is-sending') $('#fBar').style.transform = '';
}
const kb = (n) => Math.max(1, Math.round(n / 1024));
// чего ещё нет в телефоне (и что не удалили)
function dlNew(list) { const have = new Set(FL.filter((f) => f.src === 'timer' && f.tid === LIVE.L.timer.short).map((f) => f.no)); const gone = GONE[LIVE.L.timer.short] || []; return list.filter((x) => !have.has(x.n) && !gone.includes(x.n)); }
async function dlCard() {
  if (DL.busy) return;
  if (!realTimer()) {
    if (demoNew()) dlView('is-changed', 'down', tr('Скачать новых полётов: {n}', { n: 1 }), `106 ${tr('КБ')}`, dlDemo); else dlView('', 'check', tr('Всё скачано'));
    return;
  }
  const l = LIVE.L.timer;
  if (l.state === 'off') { DL.list = []; dlView('is-off', 'plug', tr('Подключить'), tr('Таймер не подключён'), () => LIVE.pickCard('timer', false, true)); return; }
  if (l.state !== 'on') { dlView('is-conn', 'wait', tr('Подключаюсь')); return; }
  dlView('is-conn', 'wait', tr('Спрашиваю таймер'));
  try {
    const { r } = await l.send('flist');
    if (/^flist no/.test(r)) { dlView('is-bad', 'wait', tr('Таймер в полёте'), tr('Скачать можно после посадки'), dlCard); return; }
    const all = r.replace(/^flist\s*/, '').split(',').filter(Boolean).map((x) => { const [n, b] = x.split(':').map(Number); return { n, b }; });
    // помним только удалённые, которые ещё лежат в таймере: остальные прийти уже не могут
    if (all.length && GONE[l.short]) { GONE[l.short] = GONE[l.short].filter((n) => all.some((x) => x.n === n)); save('f1b.gone', GONE); }
    DL.list = dlNew(all);
    if (DL.list.length) dlView('is-changed', 'down', tr('Скачать новых полётов: {n}', { n: DL.list.length }), `${kb(DL.list.reduce((a, x) => a + x.b, 0))} ${tr('КБ')}`, dlRun);
    else dlView('', 'check', all.length ? tr('Всё скачано') : tr('В таймере записей нет'));
  } catch (e) { if (l.state === 'on') dlView('is-no', 'warn', tr('Спросить ещё раз'), tr('Таймер: {e}', { e: UI.why(e.message) }), dlCard); }
  if (isOn('scr-timer')) LIVE.renderTimer();
}
function dlBar(done, total) {
  dlView('is-sending', 'down', tr('Скачиваю, {p} %', { p: Math.round(done / total * 100) }), tr('{a} из {b} КБ', { a: Math.round(done / 1024), b: kb(total) }));
  $('#fBar').style.transform = `scaleX(${done / total})`;
}
async function dlRun() {
  const l = LIVE.L.timer;
  if (DL.busy) return;
  DL.list = dlNew(DL.list); if (!DL.list.length) { dlCard(); return; }   // повтор после обрыва: только то, что не дошло
  DL.busy = true;
  const total = DL.list.reduce((a, x) => a + x.b, 0); let done = 0, last = null, bad = '', fly = false;
  dlBar(0, total);
  try {
    for (const x of [...DL.list].reverse()) {                       // новые - первыми
      const buf = new Uint8Array(x.b);
      for (let off = 0; off < x.b;) {
        const { r } = await l.send(`fget ${x.n} ${off}`);
        const m = r.match(/^fget (\d+) (\d+) ?(.*)$/);
        if (!m || +m[1] !== x.n || +m[2] !== off) throw new Error(r.replace(/^fget no:?\s*/, '') || 'плохой ответ');
        const bin = atob(m[3] || '');
        if (!bin.length) break;
        for (let i = 0; i < bin.length && off + i < x.b; i++) buf[off + i] = bin.charCodeAt(i);
        off += bin.length; done += bin.length;
        dlBar(Math.min(done, total), total);
      }
      const F = parseBin(buf.buffer, x.n, l.short);
      if (F) { FL = [F, ...FL.filter((f) => !(f.src === 'timer' && f.tid === F.tid && f.no === F.no))]; last = F; }
    }
    if (!last) bad = tr('Записи пустые');
  } catch (e) { bad = UI.why(e.message); fly = e.message === 'в полёте'; }
  if (last) save('f1b.flights', FL);
  DL.busy = false; renderFlights();
  if (bad && !fly && l.state === 'on') dlView('is-no', 'warn', tr('Скачать ещё раз'), tr('Прервалось: {e}', { e: bad }), dlRun); else dlCard();
}
function dlDemo() {                                    // демо: придуманное скачивание
  DL.busy = true; let k = 0;
  const tm = setInterval(() => {
    k += 4; dlBar(Math.min(100, k) * 1085, 108500);
    if (k >= 100) { clearInterval(tm); DL.busy = false; DEMO_FL.forEach((f) => { f.isNew = false; }); Object.values(demoCache).forEach((f) => { f.isNew = false; }); renderFlights(); dlCard(); }
  }, 60);
}

// ---- разбор полёта
const FD = { F: null, t: 0, play: false, speed: 5, i: 0, pad: 6, tab: 'sum', kind: 0 };
let F3 = null;
const f3opts = {
  cover: '#fHud',                                                // плашка полного экрана - точку не прятать под ней
  el: $('#f3d'), msg: $('#f3dMsg'), labels: $('#f3dLabels'),
  pts: () => FD.F.pts, cur: () => ({ i: FD.i, s: FD.F.pts[FD.i] }), me: null, dtT: null,
  viewBtns: $$('#f3dTools [data-v]'), followBtns: $$('#f3dTools [data-follow]'),
};
function idxAt(t) {
  const P = FD.F.pts; let a = 0, b = P.length - 1;
  while (a < b) { const m = (a + b + 1) >> 1; if (P[m].t <= t) a = m; else b = m - 1; }
  return a;
}
// графики: линия цвета фазы (набор, полёт, DT), вторая линия - пунктиром
const CH = [
  { t: 'Высота', u: 'м', f: (p) => p.alt, f2: (p, P) => (ok(p.gpsAlt) && ok(P[0].gpsAlt) ? p.gpsAlt - P[0].gpsAlt + P[0].alt : undefined), l2: 'сплошная: барометр, пунктир: GPS', d: 0 },
  { t: 'Подъём', u: 'м/с', f: (p) => p.vs, zero: true, d: 1 },
  { t: 'Скорость', u: 'км/ч', f: (p) => (p.spd == null ? undefined : p.spd * 3.6), d: 0 },
  { t: 'Температура', u: '°C', f: (p) => p.temp, d: 1 },
  { t: 'Серво', u: '', f: (p) => p.pos, step: true, d: 0, l2: 'номер команды, 7 это DT' },
  { t: 'Крен и тангаж', u: '°', f: (p) => p.roll, f2: (p) => p.pitch, l2: 'сплошная: крен, пунктир: тангаж', zero: true, d: 0 },
  { t: 'Батарея', u: 'В', f: (p) => p.bat, d: 2 },
];
const ok = (v) => v != null && isFinite(v);
function drawChart() {
  if (FD.tab !== 'ch' || !FD.F) return;
  const c = CH[FD.kind], cv = $('#chCv'), P = FD.F.pts, p = P[FD.i], v0 = c.f(p), has = P.some((q) => ok(c.f(q)));
  UI.text($('#chN'), tr('{n} на {t}', { n: tr(c.t), t: fmtTime(FD.t) }));
  UI.html($('#chV'), ok(v0) ? comma(v0, c.d) + (c.u ? (c.u === '°' ? '' : ' ') + tr(c.u) : '') : '—');
  UI.text($('#chL'), has ? (c.l2 ? tr(c.l2) : '') : tr('Этих данных в записи нет')); cv.hidden = !has;
  if (!has || !cv.clientWidth) return;
  const [g, W, H] = canvas(cv), C = css(cv), T0 = P[0].t, T1 = P[P.length - 1].t, B = 24, top = 22;
  const vals = P.map(c.f).concat(c.f2 ? P.map((q) => c.f2(q, P)) : []).filter(ok);
  let lo = Math.min(...vals), hi = Math.max(...vals);
  if (c.zero) { lo = Math.min(lo, 0); hi = Math.max(hi, 0); }
  if (hi - lo < 1e-6) { hi += 1; lo -= 1; }
  const dg = Math.max(c.d, hi - lo < 5 ? 1 : 0); g.font = `${C('w')} 15px "Science Gothic", Arial, sans-serif`;
  const R = FD.pad = Math.ceil(g.measureText(comma(lo, dg)).width) + 8;                 // слева - место под нижнее число
  const X = (t) => R + (t - T0) / (T1 - T0 || 1) * (W - R - 6), Y = (v) => top + (hi - v) / (hi - lo) * (H - B - top);
  g.lineWidth = 1; g.strokeStyle = C('line');
  for (const v of [hi, (hi + lo) / 2, lo]) { g.beginPath(); g.moveTo(v === lo ? R : 0, Y(v)); g.lineTo(W, Y(v)); g.stroke(); }
  if (c.zero && lo < 0) { g.strokeStyle = C('rail'); g.beginPath(); g.moveTo(0, Y(0)); g.lineTo(W, Y(0)); g.stroke(); }
  const pen = (f, dash) => {                                       // линия по фазам
    let q = null; g.setLineDash(dash || []);
    P.forEach((a) => {
      const v = f(a, P); if (!ok(v)) { q = null; return; } const x = X(a.t), y = Y(v);
      if (q) { g.strokeStyle = dash ? C('muted') : C(PH_COL[a.phase]); g.beginPath(); g.moveTo(q[0], q[1]); if (c.step) g.lineTo(x, q[1]); g.lineTo(x, y); g.stroke(); }
      if (!dash || !q || Math.hypot(x - q[0], y - q[1]) > 5) q = [x, y];          // пунктир - отрезками, иначе он сливается
    });
    g.setLineDash([]);
  };
  g.lineJoin = g.lineCap = 'round'; g.lineWidth = 1.5; if (c.f2) pen(c.f2, [1, 4]);
  g.lineWidth = 2; pen(c.f);
  g.strokeStyle = C('text'); g.lineWidth = 1; g.beginPath(); g.moveTo(X(p.t), top - 4); g.lineTo(X(p.t), H - B); g.stroke();
  if (ok(v0)) { g.fillStyle = C('acc'); g.strokeStyle = C('bg'); g.lineWidth = 2; g.beginPath(); g.arc(X(p.t), Y(v0), 6, 0, 7); g.fill(); g.stroke(); }
  g.fillStyle = C('muted'); g.textBaseline = 'alphabetic'; g.textAlign = 'left'; g.fillText(comma(hi, dg) + (c.u ? (c.u === '°' ? '' : ' ') + tr(c.u) : ''), 0, top - 7);
  g.fillText(comma(lo, dg), 0, H - B);
  [[T0, 'left', R], [(T0 + T1) / 2, 'center', X((T0 + T1) / 2)], [T1, 'right', W]].forEach(([t, al, x]) => { g.textAlign = al; g.fillText(fmtTime(t), x, H - 4); });
}
function flightTab(k) {
  FD.tab = k;
  $$('#fTabs button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.tab === k)); $$('[data-tab-body]').forEach((b) => { b.hidden = b.dataset.tabBody !== k; });
  $('#fBody').scrollTop = 0; drawChart();
}
function chartKind(i) { FD.kind = i; $$('#fKinds button').forEach((b, k) => b.setAttribute('aria-pressed', k === i)); drawChart(); }
function renderNow() {
  const p = FD.F.pts[FD.i], ph = PHASE[p.phase], vs = [signed(p.vs || 0), tr('м/с'), tr('подъём'), p.vs > 0.2 ? 'gr' : p.vs < -1.5 ? 'rd' : ''];
  const alt = [Math.round(p.alt) || 0, tr('м'), tr('высота')], pos = [p.pos == null ? '—' : p.pos === 7 ? 'DT' : p.pos, '', tr('серво')];
  UI.facts($('#fNow'), [[fmtTime(FD.t), '', tr(ph.t), '', ph.c], alt, vs, pos]);
  if (!$('#f3d').classList.contains('full')) return;
  UI.text($('#fhTime'), fmtTime(FD.t)); UI.text($('#fhTitle'), tr(ph.t));
  UI.html($('#fhGrid'), hudCells([alt, vs, [p.spd == null ? '—' : comma(p.spd * 3.6, 0), tr('км/ч'), tr('скорость')], pos, [comma(p.roll || 0, 0) + '°', '', tr('крен')], [comma(p.pitch || 0, 0) + '°', '', tr('тангаж')], [Math.round(p.hdg || 0) + '°', '', tr('курс')], [ok(p.temp) ? comma(p.temp) : '—', ok(p.temp) ? '°C' : '', tr('воздух')]]));
}
function setFT(t) {
  const P = FD.F.pts;
  FD.t = Math.max(P[0].t, Math.min(P[P.length - 1].t, t));
  FD.i = idxAt(FD.t);
  $('#fpRange').value = FD.t;
  drawChart(); renderNow();
  if (F3 && F3.on) F3.update();
}
function setFPlay(on) { FD.play = on; for (const q of ['#fpPlay svg', '#fhPlay svg']) UI.icon($(q), on ? 'pause' : 'play'); }
function renderSum() {
  const st = stats(FD.F), F = FD.F, sp = tr('м/с');
  const m = (l, v, u, s) => `<div><span>${tr(l)}</span><b>${v}${u ? ' ' + u : ''}</b>${s ? `<small>${s}</small>` : ''}</div>`;
  const [dv, du] = st.drift != null ? fmtDist(st.drift) : ['—', ''];
  UI.html($('#fSum'),
    m('В воздухе', fmtTime(st.dur), '', F.dtT != null ? tr('DT в {t}', { t: fmtTime(F.dtT) }) : '')
    + m('Наибольшая высота', Math.round(st.top.alt), tr('м'), tr('на {t}', { t: fmtTime(st.top.t) }))
    + m('Высота на DT', st.dtAlt != null ? Math.round(st.dtAlt) : '—', st.dtAlt != null ? tr('м') : '')
    + m('Снос', dv, du, st.drDir != null ? tr('на {d}, {b}°', { d: dirName(st.drDir), b: Math.round(st.drDir) }) : tr('нет GPS'))
    + m('Снижение', comma(st.sink, 2), sp, tr('среднее в планировании'))
    + m('Лучший подъём', comma(st.lift, 1), sp, tr(st.lift > 0.1 ? 'был термик' : 'термика не было'))
    + m('Наибольшая скорость', comma(st.maxSpd * 3.6, 0), tr('км/ч'))
    + (st.t0 !== undefined ? m('Воздух', comma(st.t0), '°C', tr('наверху {t} °C', { t: comma(st.tMin) })) : m('Воздух', '—', '', tr('нет в записи')))
    + (st.bat0 !== undefined ? m('Батарея', comma(st.bat0, 2), tr('В'), tr('после {v} В', { v: comma(st.bat1 ?? st.bat0, 2) })) : '')
    + (st.sats !== undefined ? m('GPS', st.sats, tr('спутн.')) : ''));
}
function flightTexts() {                              // всё, что зависит от языка
  const F = FD.F; UI.text($('#fdTitle'), tr('Полёт № {n}', { n: F.no })); UI.text($('#fdDate'), fmtDate(F.date) + (F.file && F.src !== 'timer' ? ', ' + F.file : ''));
  UI.html($('#fKinds'), CH.map((c, i) => `<button type="button" data-kind="${i}">${tr(c.t)}</button>`).join('')); chartKind(FD.kind);
  renderSum(); renderNow();
}
async function openFlight(F) {
  FD.F = F; FD.i = 0; FD.t = F.pts[0].t;
  $('#fpRange').min = F.pts[0].t; $('#fpRange').max = F.pts[F.pts.length - 1].t;
  $('#fNotes').value = load('f1b.note.' + F.no, '');
  show('scr-flight'); flightTab('sum'); flightTexts(); setFPlay(false);
  f3opts.dtT = F.dtT;
  setFT(F.dtT != null ? Math.min(F.dtT + 5, F.pts[F.pts.length - 1].t) : F.pts[F.pts.length - 1].t);   // сразу видно весь полёт
  if (!F3) F3 = make3D(f3opts);
  F3.on = true; if (!F3.ready) await F3.init(); else { F3.resize(); F3.load(); }
}
let fLast = performance.now();
(function flightLoop(now) {
  requestAnimationFrame(flightLoop);
  const dt = Math.min(0.1, (now - fLast) / 1000); fLast = now;
  if (!FD.play || !isOn('scr-flight')) return;
  const P = FD.F.pts;
  if (FD.t >= P[P.length - 1].t) { setFPlay(false); return; }
  setFT(FD.t + dt * FD.speed);
})(performance.now());

// ============================================================================
//  ПРИВЯЗКА КНОПОК
// ============================================================================
(function timerBind() {
  const on = (id, f, ev = 'click') => $(id).addEventListener(ev, f);
  $$('#tMenu [data-go]').forEach((b) => b.addEventListener('click', () => {
    const go = b.dataset.go, nd = { 'scr-prog': 'prog', 'scr-servo': 'servo', 'scr-signals': 'signals' }[go];
    if (go === 'cal') LIVE.calOpen('timer'); else if (nd) ND[nd].open(); else openFlights();
  }));
  $$('.back-t').forEach((b) => b.addEventListener('click', backToTimer));
  const full = (v) => { if (!F3) return; setFull($('#f3d'), v, F3); renderNow(); };
  on('#f3dFull', () => full(!$('#f3d').classList.contains('full'))); on('#fHudX', () => full(false));
  on('#fdBack', () => { if ($('#f3d').classList.contains('full')) full(false); setFPlay(false); if (F3) F3.on = false; openFlights(); });
  // полёты
  // держать палец 0,5 с на полёте - окно «Удалить». Список поехал или палец сдвинулся - не считаем.
  const hold = { t: 0, x: 0, y: 0, down: false, done: false, eat: 0 }, stop = () => clearTimeout(hold.t);
  const at = (e) => { const b = e.target.closest('.fl'); return b && allFlights()[+b.dataset.k]; };   // полёт под пальцем - сразу при касании: список может обновиться
  const ask = (f) => { if (f) { hold.done = hold.down; delAsk(f); } };
  on('#fList', (e) => { stop(); hold.done = false; if (e.button || !e.isPrimary) return; const f = at(e); Object.assign(hold, { x: e.clientX, y: e.clientY, down: true, t: setTimeout(() => ask(f), 500) }); }, 'pointerdown');
  on('#fList', (e) => { if (Math.hypot(e.clientX - hold.x, e.clientY - hold.y) > 10) stop(); }, 'pointermove');
  on('#fList', (e) => { e.preventDefault(); stop(); if (!hold.done) ask(at(e)); }, 'contextmenu');
  ['pointerup', 'pointercancel'].forEach((n) => document.addEventListener(n, () => { stop(); hold.down = false; if (hold.done) { hold.done = false; hold.eat = Date.now() + 350; } }));
  document.addEventListener('click', (e) => { if (Date.now() < hold.eat) { hold.eat = 0; e.stopPropagation(); e.preventDefault(); } }, true);   // отпустил палец - это не нажатие
  on('#delGo', () => { const f = delF; delF = null; UI.sheet(''); if (f) delFlight(f); });
  on('#fDl', () => DL.act && DL.act());
  on('#fFile', async (e) => {
    const f = e.target.files[0]; if (!f) return;
    const F = parseCsv(await f.text(), f.name);
    e.target.value = '';
    if (!F) { toast(tr('Не понял файл. Нужна запись полёта CSV')); return; }
    FL = [F, ...FL.filter((x) => x.file !== F.file)]; save('f1b.flights', FL); renderFlights(); openFlight(F);
  }, 'change');
  const play = () => { const P = FD.F.pts; if (FD.t >= P[P.length - 1].t) setFT(P[0].t); setFPlay(!FD.play); };
  on('#fpPlay', play); on('#fhPlay', play);
  on('#fpRange', (e) => { setFT(+e.target.value); setFPlay(false); }, 'input');
  on('#fpSpeed', () => { FD.speed = nextSpeed(FD.speed); $('#fpSpeed').textContent = '×' + FD.speed; });
  $$('#f3dTools [data-v]').forEach((b) => b.addEventListener('click', () => F3 && F3.view(b.dataset.v)));
  on('#f3dTools [data-follow]', () => F3 && F3.follow());
  $$('#fTabs button').forEach((b) => b.addEventListener('click', () => flightTab(b.dataset.tab)));
  on('#fKinds', (e) => { const b = e.target.closest('[data-kind]'); if (b) chartKind(+b.dataset.kind); });
  const scrub = (e) => {                                          // палец по графику - время полёта
    const r = $('#chCv').getBoundingClientRect(), P = FD.F.pts, a = P[0].t, b = P[P.length - 1].t;
    setFT(a + Math.max(0, Math.min(1, (e.clientX - r.left - FD.pad) / (r.width - FD.pad - 6))) * (b - a)); setFPlay(false);
  };
  on('#chCv', (e) => { scrub(e); $('#chCv').setPointerCapture(e.pointerId); }, 'pointerdown'); on('#chCv', (e) => { if (e.buttons) scrub(e); }, 'pointermove');
  on('#fNotes', (e) => save('f1b.note.' + FD.F.no, e.target.value), 'input');
  on('#fdCsv', () => {
    const P = FD.F.pts, H = 't_s;lat;lon;baro_alt_m;gps_alt_m;vs_ms;speed_ms;heading_deg;pitch_deg;roll_deg;temp_c;pos;phase';
    const rows = P.map((p) => [p.t, p.lat, p.lon, p.alt, p.gpsAlt, p.vs, p.spd, p.hdg, p.pitch, p.roll, p.temp, p.pos, p.phase].map((v) => (typeof v === 'number' ? +v.toFixed(6) : v ?? '')).join(';'));
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([H + '\n' + rows.join('\n')], { type: 'text/csv' }));
    a.download = `flight_${String(FD.F.no).padStart(4, '0')}.csv`; a.click();
  });
  window.addEventListener('resize', () => { if (isOn('scr-flight')) { drawChart(); if (F3) F3.resize(); } });
  UI.on(() => { if (isOn('scr-flights')) { renderFlights(); dlCard(); } if (FD.F) { flightTexts(); if (F3 && F3.ready) F3.lang(); } });
})();
