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
const PROG_DEF = { name: 'F1B-1', steps: STEP_DEF.map(([t, u, on]) => ({ t, u, on: !!on })), prep: 44, ready: 14, sound: true, rb: false, blinker: false, code: '0000' };
const clone = (o) => JSON.parse(JSON.stringify(o));
const load = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch (e) { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { toast('Память телефона заполнена'); } };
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
function backToTimer() { show('scr-timer'); $('#tSub').textContent = `на земле · DT ${fmtT(INTIMER.steps[LAST].t, true)}`; }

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
function spark(cv, F) {
  const r = cv.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
  cv.width = r.width * dpr; cv.height = r.height * dpr;
  const g = cv.getContext('2d'); g.scale(dpr, dpr);
  const P = F.pts, T = P[P.length - 1].t, A = Math.max(...P.map((p) => p.alt)) || 1;
  const cols = { climb: '#FFC928', glide: '#34D399', dt: '#F87171', landed: '#F87171', ground: '#4a5568' };
  g.lineWidth = 2; g.lineJoin = 'round';
  for (let j = 1; j < P.length; j++) {
    g.strokeStyle = cols[P[j].phase] || '#34D399';
    g.beginPath(); g.moveTo(P[j - 1].t / T * r.width, r.height - 2 - P[j - 1].alt / A * (r.height - 4)); g.lineTo(P[j].t / T * r.width, r.height - 2 - P[j].alt / A * (r.height - 4)); g.stroke();
  }
}
function fmtDate(iso) {
  const d = new Date(iso), M = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
  return `${d.getDate()} ${M[d.getMonth()]} · ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
function allFlights() { return realTimer() ? FL : [...FL, ...DEMO_FL]; }   // демо-полёты - только в демо
function renderFlights() {
  const L = allFlights();
  if (!L.length) { $('#fList').innerHTML = '<div class="empty">Полётов пока нет</div>'; return; }
  $('#fList').innerHTML = L.map((f, k) => {
    const F = getFlight(f), st = stats(F);
    const [dv, du] = st.drift != null ? fmtDist(st.drift) : ['—', ''];
    return `<button class="fl" data-k="${k}">
      <div class="fl-h">№ ${F.no} ${F.isNew ? '<span class="new">НОВЫЙ</span>' : ''}${F.file ? '<span class="new" style="background:var(--info)">ФАЙЛ</span>' : ''} <small>${fmtDate(F.date)}</small></div>
      <div class="fl-big num">${fmtTime(st.dur)}<small>в воздухе</small></div>
      <div class="fl-m"><span>макс <b>${Math.round(st.top.alt)} м</b></span><span>DT <b>${F.dtT != null ? fmtTime(F.dtT) : '—'}</b></span><span>снос <b>${dv} ${du}</b></span></div>
      <canvas></canvas></button>`;
  }).join('');
  $$('#fList .fl').forEach((b) => {
    spark(b.querySelector('canvas'), getFlight(L[+b.dataset.k]));
    b.addEventListener('click', () => openFlight(getFlight(L[+b.dataset.k])));
  });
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
  const F = finishFlight(pts, no, `${tid || 'таймер'} №${no}`);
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
const DL = { busy: false, list: [] };
const realTimer = () => typeof MODE !== 'undefined' && MODE === 'real';
async function dlCard() {
  if (!realTimer() || DL.busy) return;
  const l = LIVE.L.timer, have = new Set(FL.filter((f) => f.src === 'timer' && f.tid === l.short).map((f) => f.no));
  if (l.state !== 'on') { $('#fDlT').textContent = 'Таймер не подключён'; $('#fDlS').textContent = 'Подключи таймер, чтобы скачать полёты'; $('#fDl').disabled = true; $('#fDl').textContent = 'Скачать'; return; }
  try {
    const { r } = await l.send('flist');
    if (/^flist no/.test(r)) { $('#fDlT').textContent = 'Таймер в полёте'; $('#fDlS').textContent = 'Скачать можно после посадки'; $('#fDl').disabled = true; return; }
    DL.list = r.replace(/^flist\s*/, '').split(',').filter(Boolean).map((x) => { const [n, b] = x.split(':').map(Number); return { n, b }; }).filter((x) => !have.has(x.n));
    const kb = Math.max(1, Math.round(DL.list.reduce((a, x) => a + x.b, 0) / 1024));
    $('#fDlT').textContent = DL.list.length ? `Новых полётов в таймере: ${DL.list.length}` : 'Все полёты скачаны';
    $('#fDlS').textContent = DL.list.length ? `${kb} КБ, записи 10 раз в секунду` : 'Новых записей в таймере нет';
    $('#fDl').disabled = !DL.list.length; $('#fDl').textContent = 'Скачать';
  } catch (e) { $('#fDlT').textContent = 'Нет ответа от таймера'; $('#fDlS').textContent = e.message; $('#fDl').disabled = false; $('#fDl').textContent = 'Ещё раз'; }
}
async function dlRun() {
  const l = LIVE.L.timer;
  if (DL.busy) return;
  if (!DL.list.length) { await dlCard(); if (!DL.list.length) return; }
  DL.busy = true; $('#fDl').disabled = true; $('#fProg').classList.add('show');
  const total = DL.list.reduce((a, x) => a + x.b, 0); let done = 0, last = null;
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
        $('#fBar').style.width = (done / total * 100).toFixed(1) + '%';
        $('#fDlS').textContent = `Полёт №${x.n}: ${Math.round(done / 1024)} из ${Math.round(total / 1024)} КБ`;
      }
      const F = parseBin(buf.buffer, x.n, l.short);
      if (F) { FL = [F, ...FL.filter((f) => !(f.src === 'timer' && f.tid === F.tid && f.no === F.no))]; last = F; }
    }
    try { save('f1b.flights', FL); } catch (e) { toast('Память телефона заполнена — удали старые полёты'); }
    toast(last ? 'Полёты скачаны' : 'Записи пустые');
  } catch (e) { toast('Скачивание прервалось: ' + e.message); }
  DL.busy = false; $('#fProg').classList.remove('show'); $('#fBar').style.width = '0';
  renderFlights(); dlCard();
}

// ---- разбор полёта
const FD = { F: null, t: 0, play: false, speed: 5, i: 0 };
let F3 = null;
const f3opts = {
  cover: '#fHud',                                                // плашка полного экрана - точку не прятать под ней
  el: $('#f3d'), msg: $('#f3dMsg'), labels: $('#f3dLabels'),
  pts: () => FD.F.pts, cur: () => ({ i: FD.i, s: FD.F.pts[FD.i] }), me: null, dtT: null,
  viewBtns: $$('#f3dTools [data-v]'), followBtn: $('#f3dFollow'),
};
function idxAt(t) {
  const P = FD.F.pts; let a = 0, b = P.length - 1;
  while (a < b) { const m = (a + b + 1) >> 1; if (P[m].t <= t) a = m; else b = m - 1; }
  return a;
}
const CH = [
  { k: 'alt', t: 'Высота', u: 'м', c: '#FFC928', f: (p) => p.alt, f2: (p) => p.gpsAlt, l2: 'жёлтая — барометр, пунктир — GPS', d: 0 },
  { k: 'vs', t: 'Вертикальная скорость', u: 'м/с', c: '#34D399', f: (p) => p.vs, zero: true, d: 1 },
  { k: 'spd', t: 'Скорость', u: 'км/ч', c: '#60A5FA', f: (p) => p.spd * 3.6, d: 0 },
  { k: 'temp', t: 'Температура', u: '°C', c: '#FB923C', f: (p) => p.temp, d: 1 },
  { k: 'pos', t: 'Серво: положение', u: '', c: '#F2F4F7', f: (p) => p.pos, step: true, d: 0 },
  { k: 'roll', t: 'Крен и тангаж', u: '°', c: '#A78BFA', f: (p) => p.roll, f2: (p) => p.pitch, l2: 'фиолетовая — крен, синяя — тангаж', zero: true, d: 0 },
  { k: 'bat', t: 'Батарея', u: 'В', c: '#34D399', f: (p) => p.bat, d: 2 },
];
function drawChart(ch) {
  const cv = ch.cv, r = cv.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
  if (!r.width) return;
  if (cv.width !== Math.round(r.width * dpr)) { cv.width = r.width * dpr; cv.height = r.height * dpr; }
  const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, r.width, r.height);
  const P = FD.F.pts, T0 = P[0].t, T1 = P[P.length - 1].t;
  const W = r.width, H = r.height, L = 30, B = 16, top = 6;
  const X = (t) => L + (t - T0) / (T1 - T0) * (W - L - 4);
  // фазы - фоном
  const bg = { climb: 'rgba(255,201,40,.07)', glide: 'rgba(52,211,153,.05)', dt: 'rgba(248,113,113,.08)', landed: 'rgba(96,165,250,.05)' };
  let s0 = 0;
  for (let j = 1; j <= P.length; j++) if (j === P.length || P[j].phase !== P[s0].phase) { g.fillStyle = bg[P[s0].phase] || 'transparent'; g.fillRect(X(P[s0].t), top, X(P[j - 1].t) - X(P[s0].t), H - B - top); s0 = j; }
  const vals = P.map(ch.def.f).concat(ch.def.f2 ? P.map(ch.def.f2) : []).filter((v) => v !== undefined && isFinite(v));
  let lo = Math.min(...vals), hi = Math.max(...vals);
  if (ch.def.zero) { lo = Math.min(lo, 0); hi = Math.max(hi, 0); }
  if (hi - lo < 1e-6) { hi += 1; lo -= 1; }
  const pad = (hi - lo) * 0.08; lo -= pad; hi += pad;
  const Y = (v) => top + (hi - v) / (hi - lo) * (H - B - top);
  g.font = '600 10px Barlow, Bahnschrift, sans-serif'; g.fillStyle = '#8C97A6'; g.strokeStyle = 'rgba(255,255,255,.06)'; g.lineWidth = 1;
  for (let k = 0; k <= 2; k++) {
    const v = lo + pad + (hi - lo - 2 * pad) * k / 2, y = Y(v);
    g.beginPath(); g.moveTo(L, y); g.lineTo(W - 4, y); g.stroke();
    g.textAlign = 'right'; g.fillText((+v.toFixed(Math.max(ch.def.d, Math.abs(hi - lo) < 5 ? 1 : 0)) || 0).toString().replace('.', ',').replace('-', '−'), L - 4, y + 3);
  }
  if (ch.def.zero) { g.strokeStyle = 'rgba(255,255,255,.22)'; g.beginPath(); g.moveTo(L, Y(0)); g.lineTo(W - 4, Y(0)); g.stroke(); }
  g.textAlign = 'center';
  const tStep = [5, 10, 15, 30, 60, 120].find((d) => (T1 - T0) / d <= 5) || 300;      // 3-5 подписей времени
  for (let t = Math.ceil(T0 / tStep) * tStep; t <= T1; t += tStep) g.fillText(fmtTime(t), X(t), H - 3);
  if (FD.F.dtT != null) { g.strokeStyle = 'rgba(248,113,113,.7)'; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(X(FD.F.dtT), top); g.lineTo(X(FD.F.dtT), H - B); g.stroke(); g.setLineDash([]); }
  const line = (f, col, w, dash) => {
    g.strokeStyle = col; g.lineWidth = w; g.setLineDash(dash || []); g.beginPath();
    let pen = false, py = 0;
    P.forEach((p) => { const v = f(p); if (v === undefined || !isFinite(v)) { pen = false; return; } const x = X(p.t), y = Y(v);
      if (!pen) { g.moveTo(x, y); pen = true; } else if (ch.def.step) { g.lineTo(x, py); g.lineTo(x, y); } else g.lineTo(x, y); py = y; });
    g.stroke(); g.setLineDash([]);
  };
  if (ch.def.f2) line(ch.def.f2, ch.def.k === 'alt' ? 'rgba(242,244,247,.55)' : '#60A5FA', 1.3, ch.def.k === 'alt' ? [4, 3] : null);
  line(ch.def.f, ch.def.c, 2);
  // курсор
  const p = P[FD.i], x = X(p.t);
  g.strokeStyle = '#F2F4F7'; g.lineWidth = 1; g.beginPath(); g.moveTo(x, top); g.lineTo(x, H - B); g.stroke();
  const v = ch.def.f(p);
  if (v !== undefined && isFinite(v)) { g.fillStyle = ch.def.c; g.beginPath(); g.arc(x, Y(v), 4, 0, 7); g.fill(); }
  ch.val.textContent = v === undefined || !isFinite(v) ? '—' : (ch.def.step ? Math.round(v) : (+v.toFixed(ch.def.d) || 0).toFixed(ch.def.d).replace('.', ',').replace('-', '−')) + (ch.def.u ? ' ' + ch.def.u : '');
}
function buildCharts() {
  const F = FD.F;
  $('#fCharts').innerHTML = '';
  FD.charts = [];
  for (const def of CH) {
    const has = F.pts.some((p) => { const v = def.f(p); return v !== undefined && isFinite(v); });
    const box = document.createElement('div'); box.className = 'chart';
    box.innerHTML = `<div class="chart-h"><b>${def.t}${def.f2 ? `<small>${def.l2}</small>` : ''}</b><span class="num"></span></div>` +
      (has ? '<canvas></canvas>' : `<div class="li-s" style="padding:6px 4px 10px">Нет в этой записи${def.k === 'temp' ? ' — температуру добавим в запись таймера (Timer_v9)' : ''}</div>`);
    $('#fCharts').appendChild(box);
    if (!has) continue;
    const ch = { def, cv: box.querySelector('canvas'), val: box.querySelector('.chart-h span') };
    FD.charts.push(ch);
    const scrub = (e) => {
      const r = ch.cv.getBoundingClientRect(), P = F.pts;
      const t = P[0].t + Math.max(0, Math.min(1, (e.clientX - r.left - 30) / (r.width - 34))) * (P[P.length - 1].t - P[0].t);
      setFT(t); setFPlay(false);
    };
    ch.cv.addEventListener('pointerdown', (e) => { scrub(e); ch.cv.setPointerCapture(e.pointerId); });
    ch.cv.addEventListener('pointermove', (e) => { if (e.buttons) scrub(e); });
  }
}
function renderNow() {
  const p = FD.F.pts[FD.i];
  const item = (l, v, u, c) => `<div class="m"><div class="m-l">${l}</div><div class="m-v num" ${c ? `style="color:${c}"` : ''}>${v}<small>${u}</small></div></div>`;
  const ph = { climb: 'Набор', glide: 'Полёт', dt: 'DT', landed: 'Села', ground: 'Земля' }[p.phase];
  $('#fNow').innerHTML = item('Фаза', ph, '', { climb: 'var(--acc)', glide: 'var(--ok)', dt: 'var(--bad)' }[p.phase])
    + item('Высота', Math.round(p.alt) || 0, 'м') + item('Верт.', comma(p.vs || 0), 'м/с', p.vs > 0.2 ? 'var(--ok)' : p.vs < -1.5 ? 'var(--bad)' : '')
    + item('Скорость', comma((p.spd || 0) * 3.6, 0), 'км/ч') + (p.temp !== undefined ? item('Темп.', comma(p.temp), '°C') : '')
    + item('Серво', p.pos ?? '—', 'пол.') + item('Крен', Math.round(p.roll || 0), '°');
}
function setFT(t) {
  const P = FD.F.pts;
  FD.t = Math.max(P[0].t, Math.min(P[P.length - 1].t, t));
  FD.i = idxAt(FD.t);
  $('#fpRange').value = FD.t;
  $('#fpTime').textContent = fmtTime(FD.t);
  FD.charts.forEach(drawChart);
  renderNow();
  if (F3 && F3.on) F3.update();
  fHudFill();
}
function fHudFill() {
  if (!$('#f3d').classList.contains('full')) return;
  $('#fhTime').textContent = $('#fpTime').textContent;
  $('#fhTitle').textContent = $('#fdTitle').textContent;
  $('#fhPlay').innerHTML = FD.play ? I.pause : I.play;
  $('#fhGrid').innerHTML = [...$$('#fNow .m')].map((m) => `<div class="hud-i"><small>${m.querySelector('.m-l').textContent}</small><b class="num" style="${m.querySelector('.m-v').getAttribute('style') || ''}">${m.querySelector('.m-v').innerHTML}</b></div>`).join('');
}
function setFPlay(on) { FD.play = on; $('#fpPlay').innerHTML = on ? I.pause : I.play; if ($('#fhPlay')) $('#fhPlay').innerHTML = on ? I.pause : I.play; }
function renderSum() {
  const st = stats(FD.F);
  const m = (l, v, u, s) => `<div class="m"><div class="m-l">${l}</div><div class="m-v num">${v}<small>${u || ''}</small></div>${s ? `<div class="m-s">${s}</div>` : ''}</div>`;
  const [dv, du] = st.drift != null ? fmtDist(st.drift) : ['—', ''];
  $('#fSum').innerHTML =
    m('Время полёта', fmtTime(st.dur), '', FD.F.dtT != null ? 'DT в ' + fmtTime(FD.F.dtT) : '')
    + m('Макс. высота', Math.round(st.top.alt), 'м', 'на ' + fmtTime(st.top.t))
    + m('Высота на DT', st.dtAlt != null ? Math.round(st.dtAlt) : '—', 'м')
    + m('Снос', dv, du, st.drDir != null ? `на ${dirName(st.drDir)} ${Math.round(st.drDir)}°` : 'нет GPS')
    + m('Снижение', comma(st.sink, 2), 'м/с', 'в среднем в планировании')
    + m('Лучший подъём', comma(st.lift, 1), 'м/с', st.lift > 0.1 ? 'был термик' : 'термика не было')
    + m('Макс. скорость', comma(st.maxSpd * 3.6, 0), 'км/ч')
    + (st.t0 !== undefined ? m('Температура', comma(st.t0), '°C', `наверху ${comma(st.tMin)} °C`) : m('Температура', '—', '', 'нет в записи'))
    + (st.bat0 !== undefined ? m('Батарея', comma(st.bat0, 2), 'В', `после ${comma(st.bat1, 2)} В`) : '')
    + (st.sats !== undefined ? m('GPS', st.sats, 'спутн.') : '');
}
async function openFlight(F) {
  FD.F = F;
  $('#fdTitle').textContent = 'Полёт № ' + F.no;
  $('#fdDate').textContent = (F.file ? F.file + ' · ' : '') + fmtDate(F.date);
  $('#fpRange').min = F.pts[0].t; $('#fpRange').max = F.pts[F.pts.length - 1].t;
  $('#fNotes').value = load('f1b.note.' + F.no, '');
  show('scr-flight');
  $('#scr-flight').scrollTop = 0;
  buildCharts(); renderSum();
  setFT(F.pts[0].t); setFPlay(false);
  f3opts.dtT = F.dtT;
  if (!F3) { F3 = make3D(f3opts); F3.on = true; await F3.init(); } else { F3.on = true; F3.resize(); F3.load(); }
  setFT(F.dtT != null ? Math.min(F.dtT + 5, F.pts[F.pts.length - 1].t) : F.pts[F.pts.length - 1].t);   // сразу видно весь полёт
}
let fLast = performance.now();
(function flightLoop(now) {
  requestAnimationFrame(flightLoop);
  const dt = Math.min(0.1, (now - fLast) / 1000); fLast = now;
  if (!FD.play || !$('#scr-flight').classList.contains('active')) return;
  const P = FD.F.pts;
  if (FD.t >= P[P.length - 1].t) { setFPlay(false); return; }
  setFT(FD.t + dt * FD.speed);
})(performance.now());

// ============================================================================
//  ПРИВЯЗКА КНОПОК
// ============================================================================
const I_SOUND = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z"/><path d="M15.5 9.5a4 4 0 0 1 0 5M18 7a8 8 0 0 1 0 10"/></svg>';
(function timerBind() {
  const items = [
    { ico: I.prog, t: 'Программа', s: 'Время команд и DT', go: 'scr-prog' },
    { ico: I.servo, t: 'Серво вживую', s: 'Команды 1–6 и DT — в градусах', go: 'scr-servo' },
    { ico: I_SOUND, t: 'Звук и блинкер', s: 'Писк и мигание, код Radio DT', go: 'scr-signals' },
    { ico: I.chart, t: 'Полёты', s: 'Записи, 3D, высота, скорость, температура', go: 'scr-flights' },
    { ico: I.me, t: 'Компас таймера', s: 'Калибровка и сверка с телефоном', go: 'cal' },
  ];
  $('#tMenu').innerHTML = items.map((x) => `<button class="card mi" data-go="${x.go}"><span class="dev-ico">${x.ico}</span><span><div class="mi-t">${x.t}</div><div class="mi-s">${x.s}</div></span><span style="margin-left:auto;color:var(--muted)">${I.go}</span></button>`).join('');
  $$('#tMenu .mi').forEach((b) => b.addEventListener('click', () => {
    if (b.dataset.go === 'cal') { LIVE.calOpen('timer'); return; }
    const nd = { 'scr-prog': 'prog', 'scr-servo': 'servo', 'scr-signals': 'signals' }[b.dataset.go];
    if (nd) { ND[nd].open(); return; }                     // новый дизайн - screens.js
    show(b.dataset.go);
    if (b.dataset.go === 'scr-flights') { renderFlights(); dlCard(); }
  }));
  $$('.back-t').forEach((b) => { b.innerHTML = I.back; b.addEventListener('click', backToTimer); });
  $('#fdBack').innerHTML = I.back;
  $('#f3dFull').innerHTML = I_FULL; $('#fHudX').innerHTML = I_SMALL;
  $('#f3dFull').addEventListener('click', () => { if (!F3) return; setFull($('#f3d'), !$('#f3d').classList.contains('full'), F3); fHudFill(); });
  $('#fHudX').addEventListener('click', () => F3 && setFull($('#f3d'), false, F3));
  $('#fhPlay').addEventListener('click', () => $('#fpPlay').click());
  $('#fdBack').addEventListener('click', () => { if ($('#f3d').classList.contains('full') && F3) setFull($('#f3d'), false, F3); setFPlay(false); if (F3) F3.on = false; show('scr-flights'); renderFlights(); });
  // полёты
  $('#fDl').addEventListener('click', () => {
    if (realTimer()) { dlRun(); return; }                            // настоящий таймер - по Bluetooth
    if ($('#fDl').disabled) return;
    $('#fDl').disabled = true; $('#fProg').classList.add('show');
    let k = 0; const tm = setInterval(() => {
      k += 4; $('#fBar').style.width = k + '%'; $('#fDlS').textContent = `Скачиваю… ${Math.round(k * 0.96)} КБ`;
      if (k >= 100) { clearInterval(tm); $('#fDlT').textContent = 'Все полёты скачаны'; $('#fDlS').textContent = 'Новых записей в таймере нет'; $('#fDl').textContent = 'Готово'; DEMO_FL[0].isNew = false; renderFlights(); toast('Полёт № 14 скачан'); }
    }, 60);
  });
  $('#fFile').addEventListener('change', async (e) => {
    const f = e.target.files[0]; if (!f) return;
    const F = parseCsv(await f.text(), f.name);
    e.target.value = '';
    if (!F) { toast('Не понял файл'); return; }
    FL = [F, ...FL.filter((x) => x.file !== F.file)]; save('f1b.flights', FL); renderFlights(); openFlight(F);
  });
  $('#fpPlay').addEventListener('click', () => { const P = FD.F.pts; if (FD.t >= P[P.length - 1].t) setFT(P[0].t); setFPlay(!FD.play); });
  $('#fpRange').addEventListener('input', (e) => { setFT(+e.target.value); setFPlay(false); });
  $$('#fpSpeed button').forEach((b) => b.addEventListener('click', () => { FD.speed = +b.dataset.s; $$('#fpSpeed button').forEach((x) => x.classList.toggle('on', x === b)); }));
  $$('#f3dTools [data-v]').forEach((b) => b.addEventListener('click', () => F3 && F3.view(b.dataset.v)));
  $('#f3dFollow').addEventListener('click', () => F3 && F3.follow());
  $('#fNotes').addEventListener('input', (e) => save('f1b.note.' + FD.F.no, e.target.value));
  $('#fdCsv').addEventListener('click', () => {
    const P = FD.F.pts, H = 't_s;lat;lon;baro_alt_m;gps_alt_m;vs_ms;speed_ms;heading_deg;pitch_deg;roll_deg;temp_c;pos;phase';
    const rows = P.map((p) => [p.t, p.lat, p.lon, p.alt, p.gpsAlt, p.vs, p.spd, p.hdg, p.pitch, p.roll, p.temp, p.pos, p.phase].map((v) => (typeof v === 'number' ? +v.toFixed(6) : v ?? '')).join(';'));
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([H + '\n' + rows.join('\n')], { type: 'text/csv' }));
    a.download = `flight_${String(FD.F.no).padStart(4, '0')}.csv`; a.click();
  });
  window.addEventListener('resize', () => { if (FD.F && $('#scr-flight').classList.contains('active')) { FD.charts.forEach(drawChart); F3 && F3.resize(); } });
  renderSync();
})();
