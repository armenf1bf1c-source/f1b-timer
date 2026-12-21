// ============================================================================
//  timer.js - раздел "Таймер": Программа, Серво вживую, Полёты.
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
const NS = 7, LAST = NS - 1, PREP = 7, READY = 8, UMAX = 180;
const STEP_DEF = [[20, 44, 1], [450, 74, 1], [3400, 104, 1], [3500, 134, 1], [3600, 140, 0], [3700, 150, 0], [18100, 164, 1]];   // Simplicity x2 = градусы
const PROG_DEF = { name: 'F1B-1', steps: STEP_DEF.map(([t, u, on]) => ({ t, u, on: !!on })), prep: 44, ready: 14, sound: true, rb: false, blinker: false, code: '0000' };
const clone = (o) => JSON.parse(JSON.stringify(o));
const load = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch (e) { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { toast('Память телефона заполнена'); } };
let PROG = load('f1b.prog3', clone(PROG_DEF));          // что на экране
PROG.steps[0].on = true;                                // v17: команда 1 (винт) всегда включена
let INTIMER = load('f1b.intimer3', clone(PROG_DEF));    // что сейчас в таймере (демо)
const ST = () => PROG.steps;
const stepName = (i) => (i === PREP ? 'Подготовка' : i === READY ? 'Готов' : i === LAST ? 'DT' : 'Команда ' + (i + 1));
const canOff = (i) => i > 0 && i < LAST;                // команды 2..6 можно выключить; 1 (винт) и DT - нет
// положение серво шага: 0..6 - команды, 7 - подготовка, 8 - готов
const uOf = (i) => (i === PREP ? PROG.prep : i === READY ? PROG.ready : ST()[i].u);
const onOf = (i) => (i >= PREP ? true : ST()[i].on);
// границы положения команды i: больше предыдущей включённой, меньше следующей
function uBounds(i) {
  if (i >= PREP) return [1, UMAX, -1, -1];
  const S = ST(); let lo = i < LAST ? 1 : 1, hi = UMAX, p = -1, n = -1;
  for (let k = i - 1; k >= 0; k--) if (S[k].on) { lo = S[k].u + 1; p = k; break; }
  for (let k = i + 1; k <= LAST; k++) if (S[k].on) { hi = S[k].u - 1; n = k; break; }
  return [lo, hi, p, n];
}
// значок винта (две лопасти)
const PROP = (s = 22) => `<svg viewBox="-12 -12 24 24" width="${s}" height="${s}"><g fill="currentColor" transform="rotate(-30)"><path d="M2 -2.8 C6 -6.2 11.4 -5.4 11.8 -1.8 C12 0.8 7.5 2.6 2 2.6 Z"/><path d="M-2 2.8 C-6 6.2 -11.4 5.4 -11.8 1.8 C-12 -0.8 -7.5 -2.6 -2 -2.6 Z"/></g><circle r="3.4" fill="currentColor"/><circle r="1.3" fill="#181D26"/></svg>`;
const badge = (i, cls = '') => `<span class="badge ${i === LAST ? 'dt' : i >= PREP ? 'gnd' : ST()[i].on ? 'acc' : 'mute'} ${cls}">${i === LAST ? 'DT' : i + 1}</span>`;

// время: сотые секунды -> текст
function fmtT(cs, dt) {
  const s = cs / 100;
  if (dt || s >= 60) return Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
  if (s < 10) return s.toFixed(2).replace('.', ',');
  return s.toFixed(1).replace('.', ',');
}
const unitT = (cs, dt) => (dt || cs >= 6000 ? 'мин' : 'с');
const fmtU = (u) => Math.round(u) + '°';
// сравниваю только то, что хранит таймер: шаги, звук, Ringing-Blinking, блинкер
const noName = (p) => JSON.stringify({ steps: p.steps.map((s) => (s.on ? s : { t: s.t, u: 0, on: false })), prep: p.prep, ready: p.ready, sound: !!p.sound, rb: !!p.rb, blinker: !!p.blinker });
const dirty = () => noName(PROG) !== noName(INTIMER);
function persist() { save('f1b.prog3', PROG); renderSync(); }

// ---------------------------- проверка программы -----------------------------
// Включённые шаги должны идти по времени и раньше DT; положения - по возрастанию.
function progIssues() {
  const res = {}, S = ST();
  let prev = -1, prevI = -1, pu = -1, puI = -1;
  for (let i = 0; i <= LAST; i++) {
    if (!S[i].on) continue;
    if (i < LAST && S[i].t <= prev) res[i] = `раньше, чем «${stepName(prevI)}» — поправь время`;
    else if (i < LAST && S[i].t >= S[LAST].t) res[i] = 'позже DT — не сработает';
    else if (S[i].u <= pu) res[i] = `положение ${fmtU(S[i].u)} — должно быть больше, чем у «${stepName(puI)}» (${fmtU(pu)})`;
    if (i < LAST) { prev = S[i].t; prevI = i; }
    pu = S[i].u; puI = i;
  }
  return res;
}
// соседние включённые шаги (по номеру) - для проверки и автоматического времени
function neighbours(i) {
  const S = ST();
  let p = -1, n = LAST;
  for (let k = i - 1; k >= 0; k--) if (S[k].on) { p = k; break; }
  for (let k = i + 1; k < LAST; k++) if (S[k].on) { n = k; break; }
  return [p, n];
}
// включить/выключить промежуточный шаг; при включении время ставлю между соседями, если оно не подходит
function toggleStep(i, quiet) {
  if (!canOff(i)) return;
  const s = ST()[i];
  s.on = !s.on;
  if (s.on) {
    const [p, n] = neighbours(i), tp = p < 0 ? 0 : ST()[p].t, tn = ST()[n].t, q = tn - tp > 1000 ? 100 : 10;
    if (s.t <= tp || s.t >= tn) s.t = Math.round((tp + tn) / 2 / q) * q;
    const [lo, hi] = uBounds(i);                             // положение - между соседями
    if (s.u < lo || s.u > hi) s.u = Math.round((lo + Math.max(lo, hi)) / 2);
  }
  persist();
  if (!quiet) toast(`${stepName(i)} ${s.on ? 'включена' : 'выключена'}`);
}

// ---------------------------- синхронизация с таймером (демо) ----------------
function syncHtml() {
  const d = dirty(), bad = Object.keys(progIssues()).length;
  return `<div class="st"><span class="dot ${d ? '' : 'ok'}" style="${d ? 'background:var(--warn)' : ''}"></span>
      <span>${d ? 'Изменено — ещё не в таймере' : 'Совпадает с таймером'}<small>${bad ? 'есть ошибки в программе' : 'модель ' + PROG.name}</small></span></div>
    <button class="chipbtn" data-act="read">Прочитать</button>
    <button class="chipbtn ${d ? 'acc' : ''}" data-act="send">Отправить</button>`;
}
function renderSync() {
  for (const id of ['#pSync', '#sSync']) $(id).innerHTML = syncHtml();
  $('#pModel').innerHTML = `${PROG.name} <span style="opacity:.6">▾</span>`;
}
async function syncAct(act, el) {
  if (act === 'send' && !sure('send', 'Отправить программу в таймер', el)) return;
  if (typeof MODE !== 'undefined' && MODE === 'real') {        // настоящий таймер по Bluetooth (Timer_v10)
    const l = LIVE.L.timer;
    if (l.state !== 'on') { toast('Сначала подключи таймер'); return; }
    if (act === 'send' && Object.keys(progIssues()).length) { toast('Сначала поправь ошибки в программе'); return; }
    try {
      if (act === 'read') {
        const p = await LIVE.progRead();
        PROG = { ...PROG, ...p }; persist(); renderProg(); renderServo();
        toast('Программа прочитана из таймера ✓');
      } else {
        toast('Отправляю в таймер…');
        const { r } = await l.send('pset ' + LIVE.progText(PROG));
        if (r === 'pset ok') { INTIMER = clone(PROG); save('f1b.intimer3', INTIMER); renderSync(); toast('В таймере ✓ — таймер пискнул'); }
        else toast(r.startsWith('pset no') ? 'Таймер не принял: ' + r.replace(/^pset no:?\s*/, '') : 'Таймер ответил: ' + r);
      }
    } catch (e) { toast((act === 'read' ? 'Не прочитал: ' : 'Не отправил: ') + e.message); }
    return;
  }
  if (act === 'read') {
    PROG = { ...clone(INTIMER), name: PROG.name }; persist(); renderProg(); renderServo();
    toast('Программа прочитана из таймера');
  } else if (act === 'send') {
    if (Object.keys(progIssues()).length) { toast('Сначала поправь ошибки в программе'); return; }
    toast('Отправляю в таймер…');
    setTimeout(() => { INTIMER = clone(PROG); save('f1b.intimer3', INTIMER); renderSync(); toast('В таймере ✓ — таймер пискнул'); }, 900);
  }
}

// ============================================================================
//  ПРОГРАММА
// ============================================================================
function renderTimeline() {
  const S = ST(), x0 = 14, x1 = 326, DT = S[LAST].t;
  const X = (cs) => x0 + (x1 - x0) * Math.sqrt(Math.min(cs, DT) / DT);     // начало растянуто
  let g = `<line x1="${x0}" y1="46" x2="${x1}" y2="46" stroke="#343D4C" stroke-width="4" stroke-linecap="round"/>`;
  g += `<line x1="${x0}" y1="46" x2="${x1}" y2="46" stroke="#34D399" stroke-width="4" stroke-linecap="round" opacity=".35"/>`;
  for (const [cs, l] of [[100, '1 с'], [1000, '10 с'], [6000, '1:00'], [12000, '2:00']]) {
    if (cs >= DT) continue;
    g += `<line x1="${X(cs)}" y1="52" x2="${X(cs)}" y2="57" stroke="#4a5568" stroke-width="1.5"/><text x="${X(cs)}" y="70" fill="#8C97A6" font-size="10" text-anchor="middle">${l}</text>`;
  }
  const iss = progIssues();
  let lastX = -99, lift = 0;
  for (let i = 0; i < LAST; i++) {
    if (!S[i].on) continue;                                           // выключенные на шкале не рисую
    const x = X(S[i].t);
    lift = x - lastX < 16 ? (lift ? 0 : 1) : 0; lastX = x;              // близкие метки - через одну выше
    const y = lift ? 13 : 31, c = iss[i] ? '#FB923C' : '#FFC928';
    g += `<line x1="${x}" y1="${y + 7}" x2="${x}" y2="46" stroke="${c}" stroke-width="1.5"/><circle cx="${x}" cy="${y}" r="8" fill="${c}"/>`;
    g += `<text x="${x}" y="${y + 3.6}" fill="#1A1400" font-size="10.5" font-weight="700" text-anchor="middle">${i + 1}</text>`;
  }
  g += `<circle cx="${x1}" cy="46" r="9" fill="#F87171"/><text x="${x1}" y="49.5" fill="#2a0606" font-size="9" font-weight="700" text-anchor="middle">DT</text>`;
  g += `<text x="${x1}" y="88" fill="#F87171" font-size="11" font-weight="700" text-anchor="end">${fmtT(DT, true)}</text>`;
  g += `<text x="${x0}" y="88" fill="#8C97A6" font-size="11" font-weight="600">старт</text>`;
  $('#pTl').innerHTML = g;
}
function stepSub(i, iss) {
  const s = ST()[i];
  if (iss[i]) return `<div class="li-s bad">${iss[i]}</div>`;
  return `<div class="li-s">${s.on ? 'серво → ' + fmtU(s.u) + (i === 0 ? ' · винт' : '') : 'выключена'}</div>`;
}
function renderProg() {
  const iss = progIssues(), S = ST();
  $('#pList').innerHTML = S.map((s, i) => `<div class="li ${s.on ? '' : 'off'}" data-n="${i}">${badge(i)}
      <span class="li-m"><div class="li-t">${i === LAST ? 'DT — время полёта' : stepName(i)}</div>${stepSub(i, iss)}</span>
      <span class="li-v num" ${i === LAST ? 'style="color:var(--bad)"' : ''}>${fmtT(s.t, i === LAST)}<small>${unitT(s.t, i === LAST)}</small></span>
      ${canOff(i) ? `<span class="sw ${s.on ? 'on' : ''}" data-sw="${i}"></span>` : '<span class="sw-ph"></span>'}</div>`).join('');
  $$('#pList .li').forEach((b) => b.addEventListener('click', (e) => {
    if (b.dataset.info) return;
    const n = +b.dataset.n;
    if (e.target.closest('[data-sw]')) { toggleStep(n); renderProg(); } else editTime(n);
  }));

  const sets = [['sound', 'Звук', 'писк при взводе и старте'], ['rb', 'Ringing-Blinking', 'после полёта пищит и мигает — легче найти'], ['blinker', 'Блинкер', 'вспышки светодиода в полёте']];
  $('#pSet').innerHTML = sets.map(([k, t, s]) => `<button class="li" data-k="${k}"><span class="li-m"><div class="li-t">${t}</div><div class="li-s">${s}</div></span><span class="sw ${PROG[k] ? 'on' : ''}"></span></button>`).join('')
    + `<button class="li" data-k="code"><span class="li-m"><div class="li-t">Код Radio DT</div><div class="li-s">пульт и таймер должны иметь один код</div></span><span class="li-v num">${PROG.code}</span></button>`;
  $$('#pSet .li').forEach((b) => b.addEventListener('click', () => {
    const k = b.dataset.k;
    if (k === 'code') { const v = prompt('Код Radio DT (4 цифры)', PROG.code); if (v && /^\d{4}$/.test(v)) PROG.code = v; else if (v) toast('Нужно 4 цифры'); }
    else PROG[k] = !PROG[k];
    persist(); renderProg();
  }));
  renderTimeline();
  renderSync();
}

// ---- окно правки времени
let teN = 0;
function parseT(str) {                                      // "34", "0,2", "3:01" -> сотые
  str = String(str).trim().replace(',', '.');
  let s;
  if (str.includes(':')) { const [m, ss] = str.split(':'); s = (+m) * 60 + (+ss || 0); } else s = +str;
  return isFinite(s) ? Math.round(s * 100) : NaN;
}
function teShow(cs) {
  const dt = teN === LAST;
  $('#teIn').value = dt || cs >= 6000 ? fmtT(cs, true) : fmtT(cs);
  $('#teUnit').textContent = unitT(cs, dt);
  const steps = dt ? [[-1000, '−10 с'], [-100, '−1 с'], [100, '+1 с'], [1000, '+10 с']]
    : cs < 1000 ? [[-10, '−0,1'], [-1, '−0,01'], [1, '+0,01'], [10, '+0,1']] : [[-100, '−1 с'], [-10, '−0,1'], [10, '+0,1'], [100, '+1 с']];
  $('#teSteps').innerHTML = steps.map(([d, l]) => `<button data-d="${d}">${l}</button>`).join('');
  $$('#teSteps button').forEach((b) => b.addEventListener('click', () => { const v = parseT($('#teIn').value); teShow(Math.max(0, Math.min(359900, (isNaN(v) ? cs : v) + +b.dataset.d))); }));
  teCheck();
}
function teCheck() {
  const v = parseT($('#teIn').value), S = ST();
  let w = '';
  if (isNaN(v)) w = 'Не понял число. Пример: 4,5 или 3:01';
  else if (teN < LAST) {
    const [p, n] = neighbours(teN);
    if (p >= 0 && v <= S[p].t) w = `Должно быть позже, чем «${stepName(p)}» (${fmtT(S[p].t)})`;
    else if (n < LAST && v >= S[n].t) w = `Должно быть раньше, чем «${stepName(n)}» (${fmtT(S[n].t)})`;
    else if (v >= S[LAST].t) w = 'Должно быть раньше DT';
  } else if (v < 1000) w = 'DT меньше 10 с — проверь';
  $('#teWarn').textContent = w;
}
function editTime(n) {
  teN = n;
  $('#teTitle').textContent = n === LAST ? 'Время DT' : stepName(n);
  $('#teSub').textContent = n === LAST ? 'Через сколько после старта сработает DT. Можно писать 3:01.' : `Через сколько секунд после старта серво встанет в положение «${stepName(n)}».`;
  teShow(ST()[n].t);
  $('#tEdit').classList.add('show');
  setTimeout(() => $('#teIn').select(), 50);
}

// ---- модели (программы в телефоне)
function renderModels() {
  const M = load('f1b.models3', {});
  const names = Object.keys(M);
  $('#mList').innerHTML = names.length ? names.map((n) => `<div class="li"><span class="badge acc" style="font-size:15px">${n.slice(0, 2)}</span>
      <span class="li-m"><div class="li-t">${n}</div><div class="li-s">DT ${fmtT(M[n].steps[LAST].t, true)} · ${M[n].steps.filter((s) => s.on).length} шагов</div></span>
      <button class="chipbtn" data-open="${n}">Открыть</button><button class="chipbtn" data-del="${n}" style="color:var(--bad)">✕</button></div>`).join('')
    : '<div class="li"><span class="li-s">Пока нет сохранённых моделей</span></div>';
  $$('#mList [data-open]').forEach((b) => b.addEventListener('click', () => { PROG = clone(M[b.dataset.open]); persist(); renderProg(); renderServo(); $('#mWin').classList.remove('show'); toast('Открыта ' + PROG.name); }));
  $$('#mList [data-del]').forEach((b) => b.addEventListener('click', () => { if (!sure('mdel' + b.dataset.del, 'Удалить модель ' + b.dataset.del, b)) return; delete M[b.dataset.del]; save('f1b.models3', M); renderModels(); }));
  $('#mName').value = PROG.name;
}

// ============================================================================
//  СЕРВО ВЖИВУЮ
//  Большая шкала с качалкой серво. Тянешь пальцем по шкале, ползунком
//  или кнопками - положение шага меняется сразу, серво едет за ним.
// ============================================================================
const SV = { sel: 0, cur: ST()[0].u, live: true, undo: ST()[0].u, play: null, drag: false, key: '' };
const SALL = [0, 1, 2, 3, 4, 5, 6];                     // все положения на экране серво (v17: без 8 и 9)
const G = { cx: 160, cy: 170, R: 110 };
const gTh = (u) => (200 - u / UMAX * 220) * Math.PI / 180;              // 0..180 гр -> дуга 220°
const gP = (u, r) => [G.cx + r * Math.cos(gTh(u)), G.cy - r * Math.sin(gTh(u))];
const f1 = (v) => v.toFixed(1);
function arcD(u1, u2, r) {
  const [x1, y1] = gP(u1, r), [x2, y2] = gP(u2, r);
  return `M${f1(x1)} ${f1(y1)} A${r} ${r} 0 ${(u2 - u1) / UMAX * 220 > 180 ? 1 : 0} 1 ${f1(x2)} ${f1(y2)}`;
}
// куда сейчас должно смотреть серво
function svTarget() { return SV.play ? SV.play.u : uOf(SV.sel); }

function renderGauge() {
  const { cx, cy, R } = G, S = ST();
  let g = `<defs>
    <linearGradient id="gArc" gradientUnits="userSpaceOnUse" x1="40" y1="0" x2="280" y2="0"><stop offset="0" stop-color="#FFC928" stop-opacity=".45"/><stop offset="1" stop-color="#FFC928"/></linearGradient>
    <radialGradient id="gBg" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#FFC928" stop-opacity=".13"/><stop offset=".7" stop-color="#FFC928" stop-opacity=".03"/><stop offset="1" stop-color="#FFC928" stop-opacity="0"/></radialGradient>
    <linearGradient id="gHornF" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FBFCFE"/><stop offset="1" stop-color="#AEB7C4"/></linearGradient>
    <linearGradient id="gBody" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2C3542"/><stop offset="1" stop-color="#141920"/></linearGradient>
    <filter id="gGlow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="5"/></filter>
  </defs>`;
  g += `<circle cx="${cx}" cy="${cy}" r="${R + 40}" fill="url(#gBg)"/>`;
  g += `<path d="${arcD(0, UMAX, R)}" fill="none" stroke="#1A2029" stroke-width="20" stroke-linecap="round"/>`;
  g += `<path d="${arcD(0, UMAX, R + 13)}" fill="none" stroke="#262D39" stroke-width="1"/>`;
  for (let u = 0; u <= UMAX; u += 5) {
    const big = u % 30 === 0, [a, b] = [gP(u, R - 15), gP(u, R - (big ? 27 : 20))];
    g += `<line x1="${f1(a[0])}" y1="${f1(a[1])}" x2="${f1(b[0])}" y2="${f1(b[1])}" stroke="${big ? '#5A6475' : '#343D4C'}" stroke-width="${big ? 2 : 1.2}" stroke-linecap="round"/>`;
    if (big) { const t = gP(u, R - 39); g += `<text x="${f1(t[0])}" y="${f1(t[1] + 4)}" fill="#8C97A6" font-size="11" font-weight="600" text-anchor="middle">${u}°</text>`; }
  }
  g += `<path id="gAct2" fill="none" stroke="url(#gArc)" stroke-width="20" stroke-linecap="round" filter="url(#gGlow)" opacity=".6"/>`;
  g += `<path id="gAct" fill="none" stroke="url(#gArc)" stroke-width="20" stroke-linecap="round"/>`;
  // метки шагов снаружи шкалы (одинаковые углы - дальше от шкалы)
  const placed = [];
  SALL.forEach((i) => {
    const s = { u: uOf(i), on: onOf(i) };
    if (!s.on && i !== SV.sel) return;
    if (i >= PREP && i !== SV.sel) return;          // подготовка и готов - только когда их выбрали
    const same = placed.filter((v) => Math.abs(v - s.u) < 8).length;
    placed.push(s.u);
    const r = R + 25 + same * 24, [x, y] = gP(s.u, r), sel = i === SV.sel;
    const fill = sel ? '#FFC928' : i === LAST ? '#F87171' : i >= PREP ? '#1E3A5F' : '#262D39', ink = sel || i === LAST ? '#1A1400' : '#F2F4F7';
    const [ta, tb] = [gP(s.u, R + 11), gP(s.u, r - 11)];
    g += `<g data-i="${i}" style="cursor:pointer" opacity="${s.on ? 1 : 0.55}">`;
    if (r - 11 > R + 12) g += `<line x1="${f1(ta[0])}" y1="${f1(ta[1])}" x2="${f1(tb[0])}" y2="${f1(tb[1])}" stroke="${fill}" stroke-width="1.5"/>`;
    if (sel) g += `<circle cx="${f1(x)}" cy="${f1(y)}" r="14" fill="#FFC928" opacity=".45" filter="url(#gGlow)"/>`;
    g += `<circle cx="${f1(x)}" cy="${f1(y)}" r="${sel ? 12 : 11}" fill="${fill}" stroke="${sel ? '#FFE58A' : i === LAST ? '#F87171' : '#3E4858'}" stroke-width="1.2"/>`;
    g += `<text x="${f1(x)}" y="${f1(y + (i === LAST ? 3.3 : 4))}" fill="${ink}" font-size="${i === LAST ? 9 : 11.5}" font-weight="700" text-anchor="middle">${i === LAST ? 'DT' : i + 1}</text>`;
    g += '</g>';
  });
  g += `<circle id="gTgt" r="12" fill="none" stroke="#FFE58A" stroke-width="2" stroke-dasharray="3 3" opacity="0"/>`;
  // корпус серво: ушки, корпус, винты, выход вала
  g += `<rect x="${cx - 38}" y="${cy - 12}" width="100" height="24" rx="4" fill="#11151B" stroke="#2A313C"/>`;
  g += `<circle cx="${cx - 31}" cy="${cy}" r="2.6" fill="#05070A"/><circle cx="${cx + 55}" cy="${cy}" r="2.6" fill="#05070A"/>`;
  g += `<rect x="${cx - 26}" y="${cy - 23}" width="76" height="46" rx="8" fill="url(#gBody)" stroke="#3A4352"/>`;
  g += `<text x="${cx + 30}" y="${cy + 15}" fill="#4A5568" font-size="7.5" font-weight="700" letter-spacing="1.4" text-anchor="middle">SERVO</text>`;
  g += `<circle cx="${cx}" cy="${cy}" r="16" fill="#1E252F" stroke="#3A4352"/>`;
  // качалка (поворачивается)
  const L = R - 12;
  g += `<g id="gHorn"><path d="M0 -10 L${L - 5} -5.5 A5.5 5.5 0 0 1 ${L - 5} 5.5 L0 10 A10 10 0 0 1 0 -10 Z" fill="url(#gHornF)" stroke="#7D8796" stroke-width=".8"/>`
    + [34, 48, 62, 76].map((x) => `<circle cx="${x}" r="1.9" fill="#4A5463"/>`).join('')
    + `<circle cx="${L - 5}" r="10" fill="#FFC928" opacity=".5" filter="url(#gGlow)"/><circle cx="${L - 5}" r="3.8" fill="#FFC928" stroke="#FFF3C4" stroke-width="1"/>`
    + `<circle r="9.5" fill="#E6EAF0" stroke="#7D8796"/><circle r="3.6" fill="#59616E"/><path d="M-2 0 H2 M0 -2 V2" stroke="#E6EAF0" stroke-width="1"/></g>`;
  g += `<text id="gVal" x="${cx}" y="${cy + 84}" text-anchor="middle" fill="#F2F4F7" font-family="Barlow Semi Condensed, Bahnschrift, sans-serif" font-weight="700" font-size="50"></text>`;
  g += `<text id="gLbl" x="${cx}" y="${cy + 106}" text-anchor="middle" fill="#8C97A6" font-size="13.5" font-weight="600"></text>`;
  $('#sGauge').innerHTML = g;
  SV.key = '';
  gaugeFrame();
}
// каждый кадр: качалка, светящаяся дуга, цифры
function gaugeFrame() {
  const tg = svTarget(), s = { u: uOf(SV.sel), on: onOf(SV.sel) };
  const lbl = SV.play ? `▶ ${fmtTime(SV.play.t / 100)} · ${SV.play.k < 0 ? 'до старта' : stepName(SV.play.k)}`
    : `${stepName(SV.sel)}${s.on ? '' : ' · выключена'}${s.u !== SV.undo ? ' · было ' + fmtU(SV.undo) : ''}`;
  const key = `${SV.cur.toFixed(1)}|${tg}|${lbl}`;
  if (key === SV.key) return;
  SV.key = key;
  const deg = (200 - SV.cur / UMAX * 220);
  $('#gHorn').setAttribute('transform', `translate(${G.cx} ${G.cy}) rotate(${(-deg).toFixed(2)})`);
  const d = SV.cur > 2 ? arcD(0, SV.cur, G.R) : '';
  $('#gAct').setAttribute('d', d); $('#gAct2').setAttribute('d', d);
  const far = Math.abs(tg - SV.cur) > 2, [tx, ty] = gP(tg, G.R);
  const T = $('#gTgt'); T.setAttribute('cx', tx); T.setAttribute('cy', ty); T.setAttribute('opacity', far ? 1 : 0);
  $('#gVal').textContent = fmtU(tg);
  $('#gLbl').textContent = lbl;
}

// ---- ряд шагов под шкалой и панель выбранного шага
function renderChips() {
  $('#sChips').innerHTML = SALL.map((i) => `<button class="chip-st ${i === SV.sel ? 'sel' : ''} ${onOf(i) ? '' : 'off'} ${i >= PREP ? 'gnd' : ''}" data-i="${i}">${badge(i)}<span class="num">${onOf(i) ? fmtU(uOf(i)) : 'выкл'}</span></button>`).join('');
  const b = $(`#sChips [data-i="${SV.sel}"]`), c = $('#sChips');
  if (b && c.clientWidth) c.scrollTo({ left: b.offsetLeft - c.clientWidth / 2 + b.offsetWidth / 2, behavior: 'smooth' });
}
function renderPanel() {
  const i = SV.sel, iss = progIssues(), dt = i === LAST;
  if (i >= PREP) {
    $('#sStep').innerHTML = `${badge(i)}<span class="li-m"><div class="li-t">${stepName(i)}</div><div class="li-s">${i === PREP ? 'на земле: цепляем рычаги и лески' : 'на земле: перед стартом'} · 1..180°</div></span>`;
    $('#sUndo').textContent = uOf(i) !== SV.undo ? `Вернуть ${fmtU(SV.undo)}` : 'Вернуть'; $('#sUndo').disabled = uOf(i) === SV.undo;
    $('#sRange').value = uOf(i);
    return;
  }
  const s = ST()[i], [lo, hi] = uBounds(i);
  $('#sStep').innerHTML = `${badge(i)}
    <span class="li-m"><div class="li-t">${stepName(i)}</div>
      <div class="li-s ${iss[i] ? 'bad' : ''}">${iss[i] || (s.on ? (dt ? 'последний шаг' : 'в ' + fmtT(s.t) + ' ' + unitT(s.t) + ' после старта') + ` · можно ${lo}..${hi}°` : 'выключена — включи справа')}</div></span>
    <button class="tbtn num" data-act="time" ${dt ? 'style="color:var(--bad)"' : ''}>${fmtT(s.t, dt)}<small>${unitT(s.t, dt)}</small></button>
    ${canOff(i) ? `<span class="sw ${s.on ? 'on' : ''}" data-act="sw"></span>` : ''}`;
  const sv = $('#sUndo');
  sv.textContent = s.u !== SV.undo ? `Вернуть ${fmtU(SV.undo)}` : 'Вернуть';
  sv.disabled = s.u === SV.undo;
  $('#sRange').value = s.u;
}
// ---- график "серво в полёте": положение по времени (начало растянуто)
function renderProfile() {
  const S = ST(), DT = S[LAST].t, Tm = DT * 1.07;
  const X = (cs) => 30 + 302 * Math.sqrt(Math.min(cs, Tm) / Tm), Y = (u) => 12 + (UMAX - u) / UMAX * 88;
  let g = `<defs><linearGradient id="pfF" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFC928" stop-opacity=".28"/><stop offset="1" stop-color="#FFC928" stop-opacity="0"/></linearGradient></defs>`;
  for (const u of [0, 90, 180]) g += `<line x1="30" y1="${Y(u)}" x2="332" y2="${Y(u)}" stroke="rgba(255,255,255,.06)"/><text x="24" y="${Y(u) + 3.5}" fill="#8C97A6" font-size="10" text-anchor="end">${u}°</text>`;
  for (const [cs, l] of [[100, '1 с'], [1000, '10 с'], [6000, '1:00'], [12000, '2:00']]) if (cs < DT) g += `<text x="${X(cs)}" y="122" fill="#8C97A6" font-size="10" text-anchor="middle">${l}</text><line x1="${X(cs)}" y1="102" x2="${X(cs)}" y2="106" stroke="#4a5568"/>`;
  const on = S.map((s, i) => ({ ...s, i })).filter((s) => s.on).sort((a, b) => a.t - b.t);
  let d = `M30 ${Y(0)}`;                                   // до старта таймер закрыт - 0°
  on.forEach((s) => { d += ` H${f1(X(s.t))} V${f1(Y(s.u))}`; });
  d += ' H332';
  g += `<path d="${d} V100 H30 Z" fill="url(#pfF)"/>`;
  g += `<path d="${d}" fill="none" stroke="#FFC928" stroke-width="2.4" stroke-linejoin="round"/>`;
  g += `<path d="M${f1(X(DT))} ${f1(Y(S[LAST].u))} H332" stroke="#F87171" stroke-width="2.6"/>`;
  on.forEach((s) => {
    const x = X(s.t), y = Y(s.u), sel = s.i === SV.sel, c = s.i === LAST ? '#F87171' : '#FFC928';
    g += `<g data-i="${s.i}" style="cursor:pointer"><circle cx="${f1(x)}" cy="${f1(y)}" r="13" fill="transparent"/>`
      + (sel ? `<circle cx="${f1(x)}" cy="${f1(y)}" r="9" fill="none" stroke="${c}" stroke-width="2"/>` : '')
      + `<circle cx="${f1(x)}" cy="${f1(y)}" r="${sel ? 5 : 4}" fill="${sel ? c : '#0A0D12'}" stroke="${c}" stroke-width="2"/></g>`;
  });
  g += `<line id="pfHead" x1="0" y1="8" x2="0" y2="104" stroke="#F2F4F7" stroke-width="1.5" opacity="0"/>`;
  $('#sProf').innerHTML = g;
  SV.pfX = X;
}
function renderServo() {
  renderGauge(); renderChips(); renderPanel(); renderProfile(); renderSync();
}
function selectStep(i) {
  stopPlay();
  SV.sel = i; SV.undo = uOf(i);
  renderServo();
}
// новое положение выбранного шага (сразу сохраняется, серво едет следом)
function setU(v) {
  stopPlay();
  const i = SV.sel;
  v = Math.max(1, Math.min(UMAX, Math.round(v)));
  if (i >= PREP) {                                          // подготовка / готов - на земле, порядок не важен
    if (v === uOf(i)) return;
    if (i === PREP) PROG.prep = v; else PROG.ready = v;
  } else {
    const s = ST()[i];
    if (!s.on) toggleStep(i, true);
    const [lo, hi, p, n] = uBounds(i);                      // больше предыдущего, меньше следующего
    if (v < lo && p >= 0) { v = lo; svWhy(`Не меньше ${lo}° — «${stepName(p)}» стоит на ${fmtU(ST()[p].u)}`); }
    else if (v > hi && n >= 0) { v = hi; svWhy(`Не больше ${hi}° — «${stepName(n)}» стоит на ${fmtU(ST()[n].u)}`); }
    if (v === s.u) return;
    s.u = v;
  }
  persist();
  renderGauge(); renderChips(); renderPanel(); renderProfile();
}
// ---- проиграть программу: серво проходит все шаги, время ускорено
let svWhyAt = 0;
function svWhy(t) { if (performance.now() - svWhyAt > 1500) { svWhyAt = performance.now(); toast(t); } }
function startPlay() {
  SV.play = { t0: performance.now(), t: 0, k: -1, u: 0 };         // старт - с 0° (закрыт), как настоящий (F28)
  $('#sPlay').textContent = '■ Стоп';
  if (!SV.live) toast('Серво стоит — включи «Вживую», чтобы оно двигалось');
}
function stopPlay() {
  if (!SV.play) return;
  SV.play = null;
  $('#sPlay').textContent = '▶ Проиграть программу';
  const h = $('#pfHead'); if (h) h.setAttribute('opacity', 0);
}
function playStep(now) {
  const S = ST(), Tm = S[LAST].t * 1.07, p = (now - SV.play.t0) / 9000;   // весь полёт за 9 с, начало медленнее
  if (p >= 1) { stopPlay(); return; }
  const t = Tm * p * p;
  let k = -1;
  S.forEach((s, i) => { if (s.on && s.t <= t && (k < 0 || s.t >= S[k].t)) k = i; });
  Object.assign(SV.play, { t, k, u: k < 0 ? 0 : S[k].u });
  const x = SV.pfX(t), h = $('#pfHead');
  h.setAttribute('x1', x); h.setAttribute('x2', x); h.setAttribute('opacity', 1);
}
// подпись над шкалой: что сейчас с настоящим серво
const svLink = () => typeof MODE !== 'undefined' && MODE === 'real' && LIVE.L.timer.state === 'on';
function servoWarn() {
  const w = $('#sWarn');
  if (!w) return;
  let t, c = '';
  const real = typeof MODE !== 'undefined' && MODE === 'real', lock = real && svLink() && SV.live && !!LIVE.srv.no;
  if (!real) t = 'Демо: серво только на экране.';
  else if (!svLink()) { t = 'Таймер не подключён — серво только на экране.'; c = 'var(--warn)'; }
  else if (!SV.live) t = '«Вживую» выключено — серво таймера стоит.';
  else if (lock) { t = 'Таймер не на земле — серво заблокировано (FAI).'; c = 'var(--warn)'; }
  else if (LIVE.srv.on) { t = 'Серво таймера двигается вживую.'; c = 'var(--ok)'; }
  else t = 'Связываюсь с серво таймера…';
  if (w.textContent !== t) { w.textContent = t; w.style.color = c; }
  w.classList.toggle('st-ok', c === 'var(--ok)'); w.classList.toggle('st-plain', !c);
  $('#sLive').classList.toggle('lock', lock);
  $('#sPlay').classList.toggle('acc', !lock);
  $('#scr-servo').classList.toggle('sv-lock', lock);
}
// серво на экране едет к цели со своей скоростью; настоящее серво таймера - команда "srv N" по Bluetooth
let svLast = performance.now(), svWarnAt = 0;
(function servoLoop(now) {
  requestAnimationFrame(servoLoop);
  const dt = Math.min(0.05, (now - svLast) / 1000); svLast = now;
  if (!$('#scr-servo').classList.contains('active')) { if (typeof LIVE !== 'undefined') LIVE.servoEnd(); return; }
  if (SV.play) playStep(now);
  if (svLink()) { if (SV.live) LIVE.servoTo(svTarget()); else LIVE.servoEnd(); }
  if (now - svWarnAt > 300) { svWarnAt = now; servoWarn(); }
  if (SV.live) {
    const d = svTarget() - SV.cur;
    SV.cur = Math.abs(d) < 1 ? svTarget() : SV.cur + Math.sign(d) * Math.min(Math.abs(d), 1600 * dt);
  }
  gaugeFrame();
})(performance.now());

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
(function timerBind() {
  const items = [
    { ico: I.prog, t: 'Программа', s: 'Времена команд и DT, звук, код', go: 'scr-prog' },
    { ico: I.servo, t: 'Серво вживую', s: 'Команды 1–6 и DT — в градусах', go: 'scr-servo' },
    { ico: I.chart, t: 'Полёты', s: 'Записи, 3D, высота, скорость, температура', go: 'scr-flights' },
    { ico: I.me, t: 'Компас таймера', s: 'Калибровка и сверка с телефоном', go: 'cal' },
  ];
  $('#tMenu').innerHTML = items.map((x) => `<button class="card mi" data-go="${x.go}"><span class="dev-ico">${x.ico}</span><span><div class="mi-t">${x.t}</div><div class="mi-s">${x.s}</div></span><span style="margin-left:auto;color:var(--muted)">${I.go}</span></button>`).join('');
  $$('#tMenu .mi').forEach((b) => b.addEventListener('click', () => {
    if (b.dataset.go === 'cal') { LIVE.calOpen('timer'); return; }
    show(b.dataset.go);
    if (b.dataset.go === 'scr-prog') renderProg();
    if (b.dataset.go === 'scr-servo') { SV.undo = uOf(SV.sel); SV.cur = uOf(SV.sel); renderServo(); }
    if (b.dataset.go === 'scr-flights') { renderFlights(); dlCard(); }
  }));
  $$('.back-t').forEach((b) => { b.innerHTML = I.back; b.addEventListener('click', () => { show('scr-timer'); $('#tSub').textContent = `на земле · DT ${fmtT(INTIMER.steps[LAST].t, true)}`; }); });
  $('#fdBack').innerHTML = I.back;
  $('#f3dFull').innerHTML = I_FULL; $('#fHudX').innerHTML = I_SMALL;
  $('#f3dFull').addEventListener('click', () => { if (!F3) return; setFull($('#f3d'), !$('#f3d').classList.contains('full'), F3); fHudFill(); });
  $('#fHudX').addEventListener('click', () => F3 && setFull($('#f3d'), false, F3));
  $('#fhPlay').addEventListener('click', () => $('#fpPlay').click());
  $('#fdBack').addEventListener('click', () => { if ($('#f3d').classList.contains('full') && F3) setFull($('#f3d'), false, F3); setFPlay(false); if (F3) F3.on = false; show('scr-flights'); renderFlights(); });
  for (const id of ['#pSync', '#sSync']) $(id).addEventListener('click', (e) => { const b = e.target.closest('[data-act]'); if (b) syncAct(b.dataset.act, b); });

  // правка времени
  $('#teIn').addEventListener('input', teCheck);
  $('#teNo').addEventListener('click', () => $('#tEdit').classList.remove('show'));
  $('#tEdit').addEventListener('click', (e) => { if (e.target.id === 'tEdit') $('#tEdit').classList.remove('show'); });
  $('#teOk').addEventListener('click', () => {
    const v = parseT($('#teIn').value);
    if (isNaN(v)) return;
    ST()[teN].t = Math.max(0, Math.min(359900, v)); persist(); renderProg(); if ($('#scr-servo').classList.contains('active')) renderServo();
    $('#tEdit').classList.remove('show');
  });
  $('#teIn').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('#teOk').click(); });
  // модели
  $('#pModel').addEventListener('click', () => { renderModels(); $('#mWin').classList.add('show'); });
  $('#mClose').addEventListener('click', () => $('#mWin').classList.remove('show'));
  $('#mWin').addEventListener('click', (e) => { if (e.target.id === 'mWin') $('#mWin').classList.remove('show'); });
  $('#mSave').addEventListener('click', () => {
    const n = $('#mName').value.trim().slice(0, 8); if (!n) { toast('Напиши имя модели'); return; }
    PROG.name = n; persist();
    const M = load('f1b.models3', {}); M[n] = clone(PROG); save('f1b.models3', M); renderModels(); toast('Модель ' + n + ' сохранена');
  });

  // серво
  $('#sLive').classList.toggle('on', SV.live);
  $('#sLive').addEventListener('click', () => {
    SV.live = !SV.live; $('#sLive').classList.toggle('on', SV.live);
    toast(SV.live ? 'Вживую: серво двигается сразу' : 'Серво стоит — меняем только цифры');
  });
  $('#sRange').addEventListener('input', (e) => setU(+e.target.value));
  $$('#scr-servo .steps button').forEach((b) => b.addEventListener('click', () => setU(uOf(SV.sel) + +b.dataset.d)));
  $('#sUndo').addEventListener('click', () => setU(SV.undo));
  $('#sPlay').addEventListener('click', () => (SV.play ? stopPlay() : startPlay()));
  $('#sChips').addEventListener('click', (e) => { const b = e.target.closest('[data-i]'); if (b) selectStep(+b.dataset.i); });
  $('#sProf').addEventListener('click', (e) => { const b = e.target.closest('[data-i]'); if (b) selectStep(+b.dataset.i); });
  $('#sStep').addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    if (b.dataset.act === 'time') editTime(SV.sel);
    else { toggleStep(SV.sel); renderServo(); }
  });
  // тянуть пальцем по шкале
  const svg = $('#sGauge');
  const uFrom = (e) => {
    const pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
    const p = pt.matrixTransform(svg.getScreenCTM().inverse());
    let a = Math.atan2(G.cy - p.y, p.x - G.cx) * 180 / Math.PI;
    if (a < -90) a += 360;
    return Math.round((200 - a) / 220 * UMAX);                    // шаг 1 гр
  };
  // Значок шага: просто нажал - выбрать этот шаг; повёл палец - двигать ВЫБРАННЫЙ шаг.
  // (раньше касание значка соседнего шага перехватывало палец, и угол меньше/рядом
  //  с соседним шагом поставить было нельзя)
  let tap = null;                                   // { i, x, y } - нажали на значок, ещё не двигали
  svg.addEventListener('pointerdown', (e) => {
    const m = e.target.closest('[data-i]');
    try { svg.setPointerCapture(e.pointerId); } catch (x) { /* пусто */ }
    if (m) { tap = { i: +m.dataset.i, x: e.clientX, y: e.clientY, t: performance.now() }; return; }
    tap = null; SV.drag = true; setU(uFrom(e));
  });
  svg.addEventListener('pointermove', (e) => {
    // повёл палец (больше 3 точек) или держит дольше 0,25 с - это не выбор, а движение
    if (tap && (Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > 3 || performance.now() - tap.t > 250)) { tap = null; SV.drag = true; }
    if (SV.drag) setU(uFrom(e));
  });
  svg.addEventListener('pointerup', () => { if (tap) selectStep(tap.i); tap = null; SV.drag = false; });
  svg.addEventListener('pointercancel', () => { tap = null; SV.drag = false; });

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
