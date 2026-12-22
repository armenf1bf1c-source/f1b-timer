// ============================================================================
//  screens.js - экраны НОВОГО ДИЗАЙНА (Claude Design, 23.12.2026): Программа (время), Серво (углы),
//  Звук и блинкер, окно «Настройки» (язык, день/ночь, Bluetooth). App_v26.
//  Каждый экран живёт в своём <section> в shadow DOM: стили screens.css и старый app.css не смешиваются.
//  Время и углы - ВСЕГДА разные экраны, серво не рисуем (Армен).
//  Правила дизайна: docs/DESIGN.md, раздел 11. Исходник: Taimer_Claude_Design/2_ГОТОВО.
// ============================================================================
(function () {
'use strict';

/* ---------- 1. Тексты: русский и английский ---------- */
const TX = {
  ru: { dot: ',', s: 'с', min: 'мин', cmd: 'Команда', gen: (n) => 'команды ' + n, less: (v) => 'Меньше ' + v + ' нельзя', more: (v) => 'Больше ' + v + ' нельзя', at: (n, v) => n + ' стоит на ' + v, noRoom: 'Нет места между соседними командами', moved: (n, v) => n + ' сдвинута на ' + v,
    connecting: 'Подключаюсь…', connect: 'Подключить', notConn: 'Таймер не подключён', fix: (n) => 'Исправить ' + n.replace('Команда', 'команду'), hasErr: 'В программе ошибка', errA: 'Ошибка в углах', errT: 'Ошибка во времени', relink: 'Связь потеряна', sure: 'Точно отправить?', sending: 'Отправляю…', sent: 'Отправлено', again: 'Отправить ещё раз', refused: 'Таймер не принял: он не на земле', send: 'Отправить в таймер', changed: 'Изменено, ещё не в таймере', same: 'Совпадает с таймером',
    on: 'Включена', off: 'Выключена', offS: 'выкл', follows: 'Серво повторяет угол', playing: 'Идёт показ', playingNo: 'Показ, серво стоит', air: 'Не на земле: заблокировано', armed: 'Таймер взведён: заблокировано', busy: 'Таймер настраивают кнопками', linking: 'Связываюсь с серво…', srvNo: 'Таймер не пускает серво', lost: 'Нет связи: серво стоит', skipped: 'В полёте эта команда пропускается', demoS: 'Демо: серво не двигается', liveOff: '«Вживую» выключено', undo: 'Вернуть', stop: 'Стоп', play: 'Проиграть программу', playS: 'Проиграть',
    range: (a, b) => 'Можно ' + a + ' – ' + b, only: (v) => 'Можно ' + v, skippedP: 'Выключена, в полёте пропускается', before: (n) => 'Раньше ' + n, q: 'Точно?', del: 'Удалить', sound: 'Звук', soundT: 'писк при взводе и старте', rb: 'после полёта пищит и мигает', blink: 'Блинкер', blinkT: 'вспышки светодиода в полёте', end: 'конец полёта', turn: (on, n) => (on ? 'Выключить ' : 'Включить ') + n.replace('Команда', 'команду'), by: (v) => 'по ' + v + ' с',
    servo: 'Серво', prog: 'Программа', live: 'Вживую', demo: 'демо', back: 'Назад', set: 'Настройки', lang: 'Язык', look: 'Вид', auto: 'Как в iPhone', day: 'День', night: 'Ночь', now: (d) => 'сейчас ' + (d ? 'день' : 'ночь'), timer: 'Таймер', pult: 'Пульт', app: 'Приложение', ver: (n) => 'версия ' + n, linkOn: 'подключён', linkOff: 'не подключён', linkWait: 'подключаюсь', linkLost: 'связь потеряна', noId: 'номер не добавлен', signals: 'Звук и блинкер', read: 'Прочитать из таймера', readBad: 'Не прочитал: ', code: 'Код Radio DT', codeT: 'только в телефоне, в таймер не передаётся', close: 'Закрыть', models: 'Модели', noModels: 'Пока нет сохранённых моделей', open: 'Открыть', name: 'Имя этой программы', save: 'Сохранить', lessA: 'Меньше', moreA: 'Больше' },
  en: { dot: '.', s: 's', min: 'min', cmd: 'Command', gen: (n) => 'command ' + n, less: (v) => 'Can’t go below ' + v, more: (v) => 'Can’t go above ' + v, at: (n, v) => n + ' is at ' + v, noRoom: 'No room between the neighbours', moved: (n, v) => n + ' moved to ' + v,
    connecting: 'Connecting…', connect: 'Connect', notConn: 'Timer not connected', fix: (n) => 'Fix ' + n.replace('Command', 'command'), hasErr: 'The program has an error', errA: 'Error in the angles', errT: 'Error in the times', relink: 'Link lost', sure: 'Send it?', sending: 'Sending…', sent: 'Sent', again: 'Send again', refused: 'Timer refused: not on the ground', send: 'Send to timer', changed: 'Changed, not in the timer yet', same: 'Matches the timer',
    on: 'On', off: 'Off', offS: 'off', follows: 'Servo follows the angle', playing: 'Playing', playingNo: 'Playing, servo is still', air: 'Not on the ground: locked', armed: 'Timer is armed: locked', busy: 'Timer is being set by buttons', linking: 'Contacting the servo…', srvNo: 'Timer does not allow the servo', lost: 'No link: servo is still', skipped: 'This command is skipped in flight', demoS: 'Demo: servo does not move', liveOff: 'Live is off', undo: 'Undo to', stop: 'Stop', play: 'Play program', playS: 'Play',
    range: (a, b) => 'Range ' + a + ' – ' + b, only: (v) => 'Only ' + v, skippedP: 'Off, skipped in flight', before: (n) => 'Before ' + n, q: 'Sure?', del: 'Delete', sound: 'Sound', soundT: 'beeps when armed and at launch', rb: 'beeps and flashes after landing', blink: 'Blinker', blinkT: 'LED flashes in flight', end: 'end of flight', turn: (on, n) => (on ? 'Turn off ' : 'Turn on ') + n.replace('Command', 'command'), by: (v) => 'by ' + v + ' s',
    servo: 'Servo', prog: 'Program', live: 'Live', demo: 'demo', back: 'Back', set: 'Settings', lang: 'Language', look: 'Appearance', auto: 'Like iPhone', day: 'Day', night: 'Night', now: (d) => 'now ' + (d ? 'day' : 'night'), timer: 'Timer', pult: 'Remote', app: 'App', ver: (n) => 'version ' + n, linkOn: 'connected', linkOff: 'not connected', linkWait: 'connecting', linkLost: 'link lost', noId: 'no number added', signals: 'Sound and blinker', read: 'Read from timer', readBad: 'Could not read: ', code: 'Radio DT code', codeT: 'kept in the phone, not sent to the timer', close: 'Close', models: 'Models', noModels: 'No saved models yet', open: 'Open', name: 'Name of this program', save: 'Save', lessA: 'Less', moreA: 'More' }
};

/* ---------- 2. Язык и вид: запоминаются в телефоне ---------- */
const mem = {
  get(k, d) { try { return localStorage.getItem(k) || d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* память закрыта: работаем без неё */ } }
};
const pick1 = (v, list) => list.includes(v) ? v : list[0];
const PREF = { lang: pick1(mem.get('f1b.lang'), ['ru', 'en']), look: pick1(mem.get('f1b.look'), ['auto', 'day', 'night']) };
let L = TX[PREF.lang];
const mqDark = matchMedia('(prefers-color-scheme: dark)');       // режим iPhone
const lookNow = () => PREF.look !== 'auto' ? PREF.look : (mqDark.matches ? 'night' : 'day');
const OLD_BAR = '#0A0D12';                                        // цвет полосы сверху у старых экранов
function barColor(c) { const m = document.querySelector('meta[name="theme-color"]'); if (m && m.content !== c) m.content = c; }

/* ---------- 3. Значки: один набор ---------- */
const ICON = {
  back: 'M15 5l-7 7 7 7', down: 'M7 10l5 5 5-5', minus: 'M5 12h14', plus: 'M5 12h14M12 5v14', lr: 'M8.5 7l-5 5 5 5M15.5 7l5 5-5 5',
  undo: 'M9 6L4 11l5 5M4.5 11H15a5 5 0 0 1 0 10h-3', play: 'M8 5l11 7-11 7z', stop: 'M6 6h12v12H6z', read: 'M12 4v15M5.5 12.5L12 19l6.5-6.5',
  check: 'M4 12.5l5.2 5.2L20 7', up: 'M12 20V5M5.5 11.5L12 5l6.5 6.5', warn: 'M12 3.5L22 20.5H2zM12 10v4.5M12 17.4v.1',
  plug: 'M4 4l16 16M7 12a5 5 0 0 0 7 4.6M17 12a5 5 0 0 0-5-5', wait: 'M12 4a8 8 0 1 1-8 8', ask: 'M9 8.5a3 3 0 1 1 4.4 2.7c-1 .5-1.4 1.1-1.4 2.3M12 18.6v.4',
  set: 'M4 7h7.5M16.5 7H20M4 17h3.5M12.5 17H20M11.5 7a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0M7.5 17a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0'
};
function setIcon(svg, name) { if (svg.dataset.ic !== name || !svg.firstChild) { svg.dataset.ic = name; svg.innerHTML = '<path d="' + ICON[name] + '"/>'; } }
function text(el, t) { if (el.textContent !== t) el.textContent = t; }

/* ---------- 4. Правила программы ----------
   cmds[0..6]: команды 1..6 и DT. a: угол, градусы. t: время от старта, СОТЫЕ секунды. on: включена.
   k: что меняем, 'a' (экран «Серво») или 't' (экран «Программа»). */
const DT = 6;
const canOff = (i) => i > 0 && i < DT;                            // команда 1 и DT включены всегда
const name = (i) => i === DT ? 'DT' : L.cmd + ' ' + (i + 1);
const stepT = (i) => i === DT ? 100 : i < 2 ? 1 : 10;             // шаг времени: 1 с, 0,01 с, 0,1 с
const absT = (i) => i === DT ? [500, 59900] : i < 2 ? [i ? 1 : 0, 999] : [10, 9990];
const unitT = (i) => i === DT ? L.min : L.s;
const fmtT = (i, v) => i === DT
  ? Math.floor(v / 6000) + ':' + String(Math.floor(v % 6000 / 100)).padStart(2, '0')
  : (v / 100).toFixed(i < 2 ? 2 : 1).replace('.', L.dot);
const absOf = (k, i) => k === 'a' ? [1, 180] : absT(i);           // те же пределы, что в таймере (lgTimeMax, lgProgBad)
const full = (k, i, v) => k === 'a' ? v + '°' : fmtT(i, v) + ' ' + unitT(i);

// Что можно поставить, словами: промежуток, одно число или «нет места» (в старой программе порядок мог быть нарушен)
const rangeText = (b, k, i) => b.lo > b.hi ? L.noRoom : b.lo === b.hi ? L.only(full(k, i, b.lo)) : L.range(k === 'a' ? b.lo + '°' : fmtT(i, b.lo), full(k, i, b.hi));

// Границы: больше предыдущей ВКЛЮЧЁННОЙ и меньше следующей включённой. lw/hw: почему дальше нельзя.
function bounds(c, i, k) {
  const st = k === 'a' ? 1 : stepT(i), ab = absOf(k, i);
  let lo = ab[0], hi = ab[1], p = i - 1, n = i + 1, pi = -1, ni = -1;
  let lw = L.less(full(k, i, lo)), hw = L.more(full(k, i, hi));
  while (p >= 0 && !c[p].on) p--;
  while (n <= DT && !c[n].on) n++;
  if (p >= 0) { const v = Math.floor(c[p][k] / st) * st + st; if (v >= lo) { lo = v; pi = p; lw = L.at(name(p), full(k, p, c[p][k])); } }
  if (n <= DT) { const v = Math.ceil(c[n][k] / st) * st - st; if (v <= hi) { hi = v; ni = n; hw = L.at(name(n), full(k, n, c[n][k])); } }
  return { lo, hi, lw, hw, p: pi, n: ni };
}

/* ---------- 5. СВЯЗЬ С ТАЙМЕРОМ ----------
   Программа: PROG (на экране), INTIMER (в таймере) - timer.js. Bluetooth: LIVE - live.js. */
// причины приходят по-русски (live.js, прошивка): частые переводим, остальные - как есть
const WHY_EN = { 'нет ответа': 'no reply', 'не подключён': 'not connected', 'связь закрыта': 'link closed' };
const why = (t) => (PREF.lang === 'en' && WHY_EN[t]) || t;
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
const real = () => window.MODE === 'real';
const tmr = () => window.LIVE.L.timer;
const link = {
  // 'ok' | 'off' не подключён | 'wait' подключаюсь | 'air' полёт | 'armed' взведён | 'busy' правят кнопками.
  // Серво и программу таймер принимает только в «Выключен», «Готов», «Села» (btSrvAllowed в bt.hpp).
  // Берём из свежих данных таймера, а не из прошлого отказа: экран сам оживает (F18).
  conn() {
    if (!real()) return 'ok';
    const l = tmr();
    if (l.state === 'off') return 'off';
    if (l.state !== 'on') return 'wait';
    return { 2: 'busy', 3: 'armed', 4: 'air', 5: 'air' }[(l.data || {}).st] || 'ok';
  },
  async connect() { await window.LIVE.pickCard('timer', false, true); return tmr().state === 'on'; },
  async send() {
    const P = clone(PROG);
    if (!real()) { await pause(900); INTIMER = P; save('f1b.intimer3', INTIMER); return { ok: true }; }
    try {
      const { r } = await tmr().send('pset ' + window.LIVE.progText(P));
      if (r === 'pset ok') { INTIMER = P; save('f1b.intimer3', INTIMER); return { ok: true }; }
      const why = r.replace(/^pset no:?\s*/, '');
      return { ok: false, why: /не на земле/.test(why) ? '' : why };
    } catch (e) { return { ok: false, why: e.message }; }
  },
  async read() {                                                  // положения 8 и 9 (prep, ready) переходят как есть
    return real() ? clone({ ...PROG, ...await window.LIVE.progRead() }) : { ...clone(INTIMER), name: PROG.name };
  }
};
// строка в «Настройках»: [номер и прошивка, состояние, класс]
function devInfo(k) {
  if (!real()) return ['', L.demo, ''];
  const l = window.LIVE.L[k], j = l.data || {}, on = l.state === 'on';
  const sub = [l.short || L.noId, on ? j.fw : ''].filter(Boolean).join(', ');
  if (on) return [sub, L.linkOn + (j.bat != null ? ', ' + j.bat + ' %' : ''), 'is-on'];
  return [sub, l.state === 'lost' ? L.linkLost : l.state === 'connecting' ? L.linkWait : L.linkOff, l.state === 'lost' ? 'is-lost' : ''];
}

/* ---------- 5а. Разметка: общие части всех экранов ---------- */
const svg = (n, s, w) => '<svg class="ic" data-ic="' + n + '" width="' + s + '" height="' + s + '" viewBox="0 0 24 24" stroke-width="' + w + '" aria-hidden="true"></svg>';
const head = (t, mid) => '<header class="head"><button type="button" class="icon-btn back" data-ta="back">' + svg('back', 26, 1.5) + '</button>'
  + '<div><h1 data-t="' + t + '"></h1><span class="demo" data-t="demo" hidden></span></div><span class="grow"></span>' + mid
  + '<button type="button" class="icon-btn end" id="openSet" data-ta="set">' + svg('set', 26, 1.5) + '</button></header>';
const SEND = '<button type="button" class="send"><span class="bar" aria-hidden="true"></span>' + svg('check', 22, 1.75) + '<span class="txt" aria-live="polite"><b></b><small></small></span></button>';
const SETTINGS = '<div class="sheet-bg" id="set" hidden><section class="sheet" role="dialog" aria-modal="true"><h2 data-t="set"></h2>'
  + '<div class="lab"><span data-t="lang"></span></div><div class="opts"><button type="button" data-lang="ru">Русский</button><button type="button" data-lang="en">English</button></div>'
  + '<div class="lab"><span data-t="look"></span><span id="lookNow" aria-live="polite"></span></div><div class="opts"><button type="button" data-look="auto" data-t="auto"></button><button type="button" data-look="day" data-t="day"></button><button type="button" data-look="night" data-t="night"></button></div>'
  + '<h2 class="part">Bluetooth</h2>'
  + ['timer', 'pult'].map((k) => '<div class="line" data-dev="' + k + '"><span class="txt"><span data-t="' + k + '"></span><small></small></span><span class="st"></span></div>').join('')
  + '<div class="line"><span class="txt"><span data-t="app"></span></span><span class="st" id="appVer"></span></div>'
  + '<button type="button" class="btn plain" data-close data-t="close"></button></section></div>';

const PROG_MID = '<button type="button" class="model-btn" id="openModels"><span></span><svg class="ic" data-ic="down" width="20" height="20" viewBox="0 0 24 24" stroke-width="1.5" aria-hidden="true"></svg></button>';
const PROG_BODY = '<div class="rows" id="rows"></div><div class="note" id="note"><span aria-live="polite"></span><button type="button" id="undo" data-ta="undo"><svg class="ic" data-ic="undo" width="20" height="20" viewBox="0 0 24 24" stroke-width="1.6" aria-hidden="true"></svg><span></span></button></div><div class="lanes" id="lanes"><div class="lane" id="lane1"><button type="button" data-ta="lessA"><svg class="ic" data-ic="minus" width="28" height="28" viewBox="0 0 24 24" stroke-width="1.5" aria-hidden="true"></svg></button><div class="lane-pad"><i aria-hidden="true"></i><span></span></div><button type="button" data-ta="moreA"><svg class="ic" data-ic="plus" width="28" height="28" viewBox="0 0 24 24" stroke-width="1.5" aria-hidden="true"></svg></button></div><div class="lane fine" id="lane2"><button type="button" data-ta="lessA"><svg class="ic" data-ic="minus" width="28" height="28" viewBox="0 0 24 24" stroke-width="1.5" aria-hidden="true"></svg></button><div class="lane-pad"><i aria-hidden="true"></i><span></span></div><button type="button" data-ta="moreA"><svg class="ic" data-ic="plus" width="28" height="28" viewBox="0 0 24 24" stroke-width="1.5" aria-hidden="true"></svg></button></div></div>';
const MODELS = '<div class="sheet-bg" id="models" hidden><section class="sheet" role="dialog" aria-modal="true"><h2 data-t="models"></h2><p id="noModels" data-t="noModels"></p><div id="modelList"></div><label class="lab" for="mname" data-t="name"></label><div class="name-row"><input class="field" id="mname" type="text" maxlength="8" autocomplete="off"><button type="button" class="btn main" id="saveModel" data-t="save"></button></div><button type="button" class="btn" id="read"><svg class="ic" data-ic="read" width="22" height="22" viewBox="0 0 24 24" stroke-width="1.6" aria-hidden="true"></svg><span data-t="read"></span></button><p id="readWhy" hidden></p><button type="button" class="btn plain" data-close data-t="close"></button></section></div>';
const SERVO_MID = '<button type="button" class="sw-btn" id="live" role="switch"><span class="word" data-t="live"></span><span class="sw"></span></button>';
const SERVO_BODY = '<nav class="tiles" id="tiles"></nav><section class="angle"><div class="angle-head"><h2 id="cmdName"></h2><button type="button" class="sw-btn" id="cmdOn" role="switch"><span class="word"></span><span class="sw"></span></button></div><div class="angle-body"><div class="angle-num" id="num"></div><div class="angle-note" id="note" aria-live="polite"><svg class="ic" data-ic="check" width="18" height="18" viewBox="0 0 24 24" stroke-width="1.75" aria-hidden="true"></svg><span></span></div></div></section><div class="lever" id="lever"><div class="lever-row"><button type="button" id="less" data-ta="lessA"><svg class="ic" data-ic="minus" width="30" height="30" viewBox="0 0 24 24" stroke-width="1.5" aria-hidden="true"></svg></button><i></i><button type="button" id="more" data-ta="moreA"><svg class="ic" data-ic="plus" width="30" height="30" viewBox="0 0 24 24" stroke-width="1.5" aria-hidden="true"></svg></button></div><span class="lever-pull" id="pull" aria-hidden="true"></span><div class="lever-knob" id="knob" aria-hidden="true"><svg class="ic" data-ic="lr" width="30" height="30" viewBox="0 0 24 24" stroke-width="1.5" aria-hidden="true"></svg></div></div><div class="under"><button type="button" id="undo"><svg class="ic" data-ic="undo" width="20" height="20" viewBox="0 0 24 24" stroke-width="1.6" aria-hidden="true"></svg><span></span></button><button type="button" class="play" id="play"><svg class="ic" data-ic="play" width="20" height="20" viewBox="0 0 24 24" stroke-width="1.4" aria-hidden="true"></svg><span></span></button></div>';

const LOCK = { air: 1, armed: 1, busy: 1 };                       // таймер не даёт двигать серво
/* ---------- 6. Общая основа экранов «Программа» и «Серво» ---------- */
class Core {
  constructor(id, key, cls, html) {
    this.k = key; this.job = 0; this.host = document.getElementById(id);
    const sh = this.host.attachShadow({ mode: 'open' });
    sh.innerHTML = '<link rel="stylesheet" href="screens.css?v=' + BUILD + '"><main class="phone ' + cls + '">' + html + SETTINGS + '</main>';
    this.root = sh.querySelector('.phone');
    this.s = { cmds: [], set: {}, sel: 0, base: null, sent: null, send: 'idle', why: '', live: true, conn: 'ok', demo: false,
      note: '', hit: -1, play: null, lev: 0, sheet: '', models: [], sure: '', readWhy: '' };
    const $ = (q) => this.root.querySelector(q);
    this.$ = $;
    this.root.querySelectorAll('svg[data-ic]').forEach((e) => setIcon(e, e.dataset.ic));
    $('.send').onclick = () => this.press();
    $('.back').onclick = () => backToTimer();
    $('#openSet').onclick = () => this.up({ sheet: 'set' });
    this.root.querySelectorAll('[data-close]').forEach((b) => { b.onclick = () => this.up({ sheet: '', sure: '', readWhy: '' }); });
    this.root.querySelectorAll('[data-lang]').forEach((b) => { b.onclick = () => { PREF.lang = b.dataset.lang; mem.set('f1b.lang', PREF.lang); L = TX[PREF.lang]; this.up({ note: '', hit: -1 }); }; });
    this.root.querySelectorAll('[data-look]').forEach((b) => { b.onclick = () => { PREF.look = b.dataset.look; mem.set('f1b.look', PREF.look); this.up({}); }; });
    mqDark.addEventListener('change', () => { if (this.isOpen()) this.up({}); });         // iPhone сменил день на ночь: меняемся сразу
    new ResizeObserver(() => { if (this.fit()) this.up({}); }).observe(this.root);
  }
  // размеры экрана; false: экран закрыт или ничего не изменилось
  fit() {
    const w = this.root.clientWidth, h = this.root.clientHeight; if (!w || !this.s.base) return false;
    const d = this.root.dataset, a = h > 800 ? 'tall' : 'norm', b = w < 390 ? 'narrow' : 'norm', key = w + 'x' + h;
    if (this.size === key) return false;
    this.size = key; d.h = a; d.w = b; return true;
  }
  isOpen() { return this.host.classList.contains('active'); }
  // программа с экрана таймера.js -> сюда и обратно
  load() {
    const s = this.s;
    s.cmds = PROG.steps.map((c) => ({ a: c.u, t: c.t, on: !!c.on })); s.cmds[0].on = s.cmds[DT].on = true;
    s.set = { sound: !!PROG.sound, rb: !!PROG.rb, blink: !!PROG.blinker, code: String(PROG.code || '0000') };
    // выключенная команда со временем вне пределов (старая программа): таймер не принял бы всю программу
    let fix = false; s.cmds.forEach((c, i) => { const t = Math.min(absT(i)[1], c.t); if (!c.on && t !== c.t) { c.t = t; fix = true; } });
    if (fix) this.store();
    s.base = { ...s.cmds[s.sel] };
  }
  store() {                                                        // prep и ready (старые 8 и 9) не трогаем
    const s = this.s; this.rev = (this.rev || 0) + 1;               // номер правки: чтение из таймера не затирает правку, сделанную во время чтения
    s.cmds.forEach((c, i) => Object.assign(PROG.steps[i], { u: c.a, t: c.t, on: c.on }));
    PROG.sound = s.set.sound; PROG.rb = s.set.rb; PROG.blinker = s.set.blink; PROG.code = s.set.code;
    save('f1b.prog3', PROG);
  }
  open(sel) {
    const s = this.s; if (sel != null) s.sel = sel;
    Object.assign(s, { send: 'idle', why: '', note: '', hit: -1, play: null, lev: 0, sheet: '', sure: '', readWhy: '' });
    this.load(); show(this.host.id); this.was = true; this.size = ''; this.fit(); this.sync(true);
  }
  leave() {
    ++this.job; this.stopAll(); Object.assign(this.s, { play: null, lev: 0, send: 'idle', sheet: '' });
    if (this.quiet) { this.quiet = false; this.s.live = true; }
    if (!ND.any()) barColor(OLD_BAR);
  }
  // связь и программа таймера могли измениться сами: проверяем 3 раза в секунду
  sync(force) {
    const s = this.s, conn = link.conn(), demo = !real(), I = INTIMER;
    s.sent = { cmds: I.steps.map((c) => ({ a: c.u, t: c.t, on: !!c.on })), set: { sound: !!I.sound, rb: !!I.rb, blink: !!I.blinker } };
    const v = real() ? window.LIVE.srv : {}, key = JSON.stringify([conn, demo, s.sent, v.on, v.no, devInfo('timer'), devInfo('pult')]);
    if (!force && key === this.key) return;
    this.key = key;
    if (s.play && conn !== 'ok') { cancelAnimationFrame(this.praf); s.play = null; }
    if (this.drag && this.k === 'a' && s.conn !== conn && LOCK[conn]) this.release(false);
    this.up({ conn, demo });
  }
  up(p) { Object.assign(this.s, p); this.common(); this.render(); }
  // Сравниваем то, что хранит таймер: у выключенной команды угол не важен, код Radio DT в таймер не передаётся
  progKey(q) { return JSON.stringify([q.cmds.map((c) => c.on ? [c.a, c.t] : [0, c.t]), !!q.set.sound, !!q.set.rb, !!q.set.blink]); }
  snap() { return this.progKey(this.s); }
  sentKey() { return this.progKey(this.s.sent); }
  edit(i, patch) { this.s.cmds = this.s.cmds.map((c, j) => j === i ? { ...c, ...patch } : c); this.store(); }
  touched() { if (this.s.send !== 'sending' && this.s.send !== 'conn') { clearTimeout(this.tm); this.s.send = 'idle'; } }
  locked() { return this.k === 'a' && !!LOCK[this.s.conn]; }      // не на земле: серво заблокировано

  pick(i) { const s = this.s; if (s.play || i === s.sel) return; this.up({ sel: i, base: { ...s.cmds[i] }, note: '', hit: -1 }); }

  // Сдвинуть число на d. На границе останавливается и пишет причину. false: упёрлись
  nudge(d) {
    const s = this.s, i = s.sel, c = s.cmds[i], k = this.k;
    if (!c.on || s.play || this.locked()) return false;
    const b = bounds(s.cmds, i, k), was = c[k];
    if (b.lo > b.hi) { this.up({ note: L.noRoom, hit: -1 }); return false; }   // сначала подвинуть соседнюю команду
    const st = k === 'a' ? 1 : stepT(i);
    let v = Math.round((was + d) / st) * st, note = '', hit = -1;   // число из старой программы встаёт на свой шаг
    if (v > b.hi) { v = Math.max(b.hi, b.lo); note = b.hw; hit = b.n; } else if (v < b.lo) { v = b.lo; note = b.lw; hit = b.p; }
    if (v !== was) { this.edit(i, { [k]: v }); this.touched(); }
    this.up({ note, hit });
    return !note;
  }
  // Включить или выключить команду 2..6. При включении угол и время встают между соседями
  toggle(i) {
    const s = this.s, c = s.cmds[i];
    if (!canOff(i) || s.play || this.locked()) return;
    const p = {}; let note = '';
    if (!c.on) for (const k of ['a', 't']) {
      const b = bounds(s.cmds, i, k);
      if (b.lo > b.hi) { this.up({ note: L.noRoom, hit: -1 }); return; }
      const v = Math.min(b.hi, Math.max(b.lo, c[k]));
      if (v !== c[k]) { p[k] = v; note = L.moved(name(i), full(k, i, v)); }
    }
    this.touched(); this.edit(i, { on: !c.on, ...p });
    if (!c.on && i === s.sel) s.base = { ...s.cmds[i] };
    this.up({ note, hit: -1 });
  }
  undo() {
    const s = this.s, k = this.k; if (s.play || this.locked()) return;
    const b = bounds(s.cmds, s.sel, k); this.edit(s.sel, { [k]: Math.min(b.hi, Math.max(b.lo, s.base[k])) });
    this.touched(); this.up({ note: '', hit: -1 });
  }
  // Первая команда, которая стоит не по порядку (бывает в старой программе). -1: ошибок нет
  bad(k = this.k) {
    const c = this.s.cmds; let last = -1; if (k === 's') return -1;
    for (let i = 0; i <= DT; i++) { if (!c[i].on) continue; const ab = absOf(k, i); if (c[i][k] < ab[0] || c[i][k] > ab[1] || (last >= 0 && c[i][k] <= c[last][k])) return i; last = i; }
    return -1;
  }
  badOther() { for (const k of ['a', 't']) if (k !== this.k) { const i = this.bad(k); if (i >= 0) return [i, k]; } return null; }   // ошибка на соседнем экране

  async press() {
    const s = this.s; if (s.play || s.send === 'sending' || s.send === 'conn') return;
    clearTimeout(this.tm);
    if (s.conn === 'wait') return;                                 // переподключается сам
    if (s.conn === 'off') { const job = ++this.job; this.up({ send: 'conn' }); const ok = await link.connect(); if (job === this.job) this.up({ send: 'idle', conn: ok ? link.conn() : 'off' }); return; }
    const bad = this.bad();
    if (bad >= 0) { this.up({ sel: bad, base: { ...s.cmds[bad] } }); return; }
    const oth = this.badOther();
    if (oth) {                                                     // «Вживую» выключаем: человек был на экране времени и движения серво не ждёт
      const x = ND[oth[1] === 'a' ? 'servo' : 'prog']; if (x === ND.servo && x.s.live) { x.s.live = false; x.quiet = true; }
      x.open(oth[0]); return;
    }
    if (this.snap() === this.sentKey() && s.send !== 'no') return;
    if (s.send !== 'sure') { this.up({ send: 'sure' }); this.bar(1, 0, 3000); this.tm = setTimeout(() => this.up({ send: 'idle' }), 3000); return; }
    const job = ++this.job;
    this.up({ send: 'sending' }); this.bar(0, 1, 1100);
    const r = await link.send();                                   // решает таймер: сам отказывает, если не на земле
    if (job !== this.job) return;
    if (!r.ok) { this.up({ send: 'no', why: r.why || '' }); return; }
    this.sync(true); this.up({ send: 'sent' });
    this.tm = setTimeout(() => this.up({ send: 'idle' }), 2200);
  }
  async read() {
    const s = this.s; if (s.send === 'sending' || s.send === 'conn') return;
    const job = ++this.job, rev = this.rev; this.up({ readWhy: '' });
    let p; try { p = await link.read(); } catch (e) { if (job === this.job) this.up({ readWhy: L.readBad + why(e.message) }); return; }
    if (job !== this.job || rev !== this.rev) return;              // ушли с экрана или уже правят: оставляем то, что на экране
    PROG = p; clearTimeout(this.tm); this.load(); this.store(); this.sync(true);
    this.up({ sheet: '', send: 'idle', note: '', hit: -1 });
  }
  bar(from, to, ms) {                                              // полоска на кнопке: осталось времени / ход отправки
    const b = this.$('.send .bar'); b.style.transition = 'none'; b.style.transform = 'scaleX(' + from + ')'; b.getBoundingClientRect();
    if (ms) { b.style.transition = 'transform ' + ms + 'ms linear'; b.style.transform = 'scaleX(' + to + ')'; }
  }
  sendView() {                                                     // [вид, слово, вторая строка, значок]
    const s = this.s, bad = this.bad();
    if (s.send === 'conn') return ['conn', L.connecting, '', 'wait'];
    if (s.conn === 'wait') return ['conn', L.connecting, L.relink, 'wait'];
    if (s.conn === 'off') return ['off', L.connect, L.notConn, 'plug'];
    if (bad >= 0) return ['bad', L.fix(name(bad)), L.hasErr, 'warn'];
    const oth = this.badOther(); if (oth) return ['bad', L.fix(name(oth[0])), oth[1] === 'a' ? L.errA : L.errT, 'warn'];
    if (s.send === 'sure') return ['sure', L.sure, '', 'ask'];
    if (s.send === 'sending') return ['sending', L.sending, '', 'wait'];
    if (s.send === 'no') return ['no', L.again, why(s.why) || L.refused, 'warn'];
    if (this.snap() !== this.sentKey()) return ['changed', L.send, L.changed, 'up'];
    return s.send === 'sent' ? ['sent', L.sent, '', 'check'] : ['same', L.same, '', 'check'];
  }
  common() {
    const s = this.s, $ = this.$, look = lookNow();
    this.root.dataset.look = look; this.root.lang = PREF.lang; if (this.isOpen()) barColor(look === 'day' ? '#FFFFFF' : '#0E0E0D');
    this.root.querySelectorAll('[data-t]').forEach((e) => text(e, L[e.dataset.t]));
    this.root.querySelectorAll('[data-ta]').forEach((e) => e.setAttribute('aria-label', L[e.dataset.ta]));
    $('.demo').hidden = !s.demo;
    const v = this.sendView(), b = $('.send');
    b.className = 'send is-' + v[0]; text(b.querySelector('b'), v[1]); text(b.querySelector('small'), v[2]); b.querySelector('small').hidden = !v[2]; setIcon(b.querySelector('svg'), v[3]);
    if (v[0] !== 'sure' && v[0] !== 'sending') this.bar(0);
    this.root.querySelectorAll('.sheet-bg').forEach((e) => { e.hidden = e.id !== s.sheet; });
    this.root.querySelectorAll('[data-lang]').forEach((e) => e.setAttribute('aria-pressed', e.dataset.lang === PREF.lang));
    this.root.querySelectorAll('[data-look]').forEach((e) => e.setAttribute('aria-pressed', e.dataset.look === PREF.look));
    text($('#lookNow'), PREF.look === 'auto' ? L.now(lookNow() === 'day') : '');
    if (s.sheet === 'set') {
      this.root.querySelectorAll('[data-dev]').forEach((e) => { const d = devInfo(e.dataset.dev); text(e.querySelector('small'), d[0]); text(e.lastChild, d[1]); e.lastChild.className = 'st ' + d[2]; });
      text($('#appVer'), L.ver(BUILD));
    }
  }
  // Кнопка «−» или «+»: касание = один шаг, держать = бежит, и всё быстрее
  holdBtn(btn, d) {
    const stop = () => { clearTimeout(this.ht); clearInterval(this.hi); };
    let down = false, ran = false;
    btn.onpointerdown = (e) => { if (e.button) return; e.preventDefault(); try { btn.setPointerCapture(e.pointerId); } catch (x) { /* нет захвата */ } down = true; ran = false; let n = 0; stop();
      this.ht = setTimeout(() => { ran = true; this.hi = setInterval(() => { n++; this.nudge(d() * (n > 45 ? 5 : n > 18 ? 2 : 1)); }, 55); }, 320); };
    btn.onpointerup = (e) => { if (!down) return; down = false; stop(); const r = btn.getBoundingClientRect(), m = 12;
      if (!ran && e.clientX > r.left - m && e.clientX < r.right + m && e.clientY > r.top - m && e.clientY < r.bottom + m) this.nudge(d()); };
    btn.onpointercancel = () => { down = false; stop(); };
    btn.onclick = (e) => { if (e.detail === 0) this.nudge(d()); };  // клавиатура и VoiceOver
  }
  stopAll() { this.job++; clearTimeout(this.tm); clearTimeout(this.ht); clearInterval(this.hi); cancelAnimationFrame(this.raf); cancelAnimationFrame(this.praf); this.drag = null; }
}

/* ПРОГРАММА: время. Две дорожки: ведёшь пальцем вбок, число меняется. Верхняя грубо, нижняя точно. */
class Program extends Core {
  constructor() {
    super('scr-prog', 't', 'is-prog', head('prog', PROG_MID) + PROG_BODY + SEND + MODELS);
    const $ = this.$;
    this.rows = [0, 1, 2, 3, 4, 5, 6].map((i) => {
      const r = document.createElement('div'); r.className = 'row';
      r.innerHTML = '<button type="button" class="row-main"><span><span class="name"></span><small class="sub"></small></span><span><span class="val"></span><small class="unit"></small></span></button>'
        + (canOff(i) ? '<button type="button" class="row-sw" role="switch"><span class="sw"></span></button>' : '<span class="row-sw"></span>');
      r.firstChild.onclick = () => this.pick(i); if (canOff(i)) r.lastChild.onclick = () => this.toggle(i);
      $('#rows').append(r); return r;
    });
    this.lane($('#lane1'), 0); this.lane($('#lane2'), 1);
    $('#undo').onclick = () => this.undo();
    $('#read').onclick = () => this.read();
    $('#openModels').onclick = () => { $('#mname').value = PROG.name || ''; this.up({ sheet: 'models' }); };
    $('#mname').oninput = () => this.up({});
    $('#saveModel').onclick = () => { const n = $('#mname').value.trim().slice(0, 8); if (!n) return;
      PROG.name = n; this.store(); const M = load('f1b.models3', {}); M[n] = clone(PROG); save('f1b.models3', M); $('#mname').blur(); this.up({ sure: '' }); };
  }
  steps() { const i = this.s.sel; return i === DT ? [1000, 100] : i < 2 ? [10, 1] : [100, 10]; }   // шаг дорожек: 10 с и 1 с; 0,1 и 0,01; 1 и 0,1
  lane(el, j) {
    const pad = el.children[1], tick = pad.firstChild; let d = null, pos = 0;
    this.holdBtn(el.children[0], () => -this.steps()[j]); this.holdBtn(el.children[2], () => this.steps()[j]);
    pad.onpointerdown = (e) => { if (e.button) return; try { pad.setPointerCapture(e.pointerId); } catch (x) { /* нет захвата */ } d = { x0: e.clientX, x: e.clientX, t: e.timeStamp, on: false, acc: 0 }; };
    pad.onpointermove = (e) => {
      if (!d) return;
      if (!d.on) { if (Math.abs(e.clientX - d.x0) > 6) { d.on = true; d.x = e.clientX; d.t = e.timeStamp; } return; }   // первые 6 px не считаем
      const dx = e.clientX - d.x, sp = Math.abs(dx) / Math.max(1, e.timeStamp - d.t); d.x = e.clientX; d.t = e.timeStamp;
      pos += dx; tick.style.backgroundPosition = pos + 'px 50%';
      // медленно: шаг каждые 14 px; быстро (от 0,7 px/мс): шаг каждые 2,8 px
      d.acc += dx * (1 / 14 + (1 / 2.8 - 1 / 14) * Math.min(1, Math.max(0, sp - 0.1) / 0.6));
      const w = Math.trunc(d.acc); if (w) { d.acc -= w; this.nudge(w * this.steps()[j]); }
    };
    pad.onpointerup = pad.onpointercancel = () => { d = null; };
  }
  /* ---- строка под командами: [текст, предупреждение?] ---- */
  noteView() {
    const s = this.s, i = s.sel, b = bounds(s.cmds, i, 't'), range = rangeText(b, 't', i);
    if (!s.cmds[i].on) return [L.skippedP, false];
    if (s.note) return [s.note, true];
    if (b.lo > b.hi) return [range, true];
    if (this.bad() === i && s.cmds[i].t < b.lo && b.p >= 0) { let p = i - 1; while (p > 0 && !s.cmds[p].on) p--; return [L.before(L.gen(p + 1)) + '. ' + range, true]; }
    if (this.bad() === i) return [range, true];
    return [range, false];
  }
  render() {
    const s = this.s, $ = this.$, bad = this.bad(), c = s.cmds[s.sel];
    this.rows.forEach((r, j) => {
      const q = s.cmds[j], a = j === s.sel, m = r.firstChild, warn = q.on && (j === s.hit || j === bad);
      r.className = 'row' + (j === DT ? ' is-dt' : '') + (q.on ? '' : ' is-off') + (warn ? ' is-hit' : '') + (a ? ' is-sel' : '') + (j !== DT && fmtT(j, q.t).length > 4 ? ' is-long' : '');
      m.setAttribute('aria-pressed', a);
      text(m.querySelector('.name'), name(j)); text(m.querySelector('.sub'), j === DT ? L.end : ''); text(m.querySelector('.val'), fmtT(j, q.t)); text(m.querySelector('.unit'), unitT(j));
      if (canOff(j)) { r.lastChild.setAttribute('aria-checked', q.on); r.lastChild.setAttribute('aria-label', L.turn(q.on, name(j))); }
    });
    const n = this.noteView(), ne = $('#note'); ne.classList.toggle('is-warn', n[1]); text(ne.firstChild, n[0]);
    const u = $('#undo'); u.hidden = !(c.on && c.t !== s.base.t); text(u.lastChild, fmtT(s.sel, s.base.t));
    $('#lanes').classList.toggle('is-dead', !c.on);
    this.steps().forEach((st, j) => text($('#lane' + (j + 1)).children[1].lastChild, L.by(s.sel === DT ? st / 100 : String(st / 100).replace('.', L.dot))));
    text($('#openModels').firstChild, PROG.name || 'F1B');
    if (s.sheet === 'models') this.renderModels();
  }
  renderModels() {
    const s = this.s, $ = this.$, box = $('#modelList'), M = load('f1b.models3', {});
    s.models = Object.keys(M).map((n) => ({ n, p: M[n] })); $('#noModels').hidden = !!s.models.length;
    $('#saveModel').disabled = !$('#mname').value.trim(); $('#read').disabled = s.conn === 'off' || s.conn === 'wait';
    $('#readWhy').hidden = !s.readWhy; text($('#readWhy'), s.readWhy);
    const key = JSON.stringify([s.models.map((m) => m.n), s.sure, PREF.lang]); if (box.dataset.key === key) return;   // не трогать кнопки без нужды
    box.dataset.key = key; box.replaceChildren();
    s.models.forEach((m) => {
      const r = document.createElement('div'); r.className = 'model'; r.innerHTML = '<span></span><button type="button" class="del"></button><button type="button"></button>';
      const [n, del, open] = r.children; n.textContent = m.n; del.textContent = s.sure === m.n ? L.q : L.del; open.textContent = L.open;
      del.onclick = () => { clearTimeout(this.dt); if (s.sure === m.n) { delete M[m.n]; save('f1b.models3', M); this.up({ sure: '' }); return; }
        this.up({ sure: m.n }); this.dt = setTimeout(() => this.up({ sure: '' }), 3000); };      // второе нажатие за 3 секунды удаляет
      open.onclick = () => { PROG = { ...clone(PROG), ...clone(m.p), name: m.n }; this.load(); this.store(); this.touched(); this.up({ sheet: '', note: '', hit: -1, sure: '' }); };
      box.append(r);
    });
  }
}

/* СЕРВО: углы. Рычаг: тянешь ручку вбок, угол бежит; чем дальше, тем быстрее. Отпустил: стоп. */
class Servo extends Core {
  constructor() {
    super('scr-servo', 'a', 'is-servo', head('servo', SERVO_MID) + SERVO_BODY + SEND);
    const $ = this.$, me = this;
    this.tiles = [0, 1, 2, 3, 4, 5, 6].map((i) => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'tile'; b.innerHTML = '<small></small><span></span>'; b.onclick = () => me.pick(i);
      $('#tiles').append(b); return b;
    });
    $('#live').onclick = () => { this.quiet = false; this.up({ live: !this.s.live }); };   // выбрал сам - так и остаётся
    $('#cmdOn').onclick = () => this.toggle(this.s.sel);
    $('#undo').onclick = () => this.undo();
    $('#play').onclick = () => this.play();
    $('#less').onclick = (e) => { if (e.detail === 0) this.nudge(-1); };   // клавиатура и VoiceOver; палец ловит сам рычаг
    $('#more').onclick = (e) => { if (e.detail === 0) this.nudge(1); };
    const lv = $('#lever');
    lv.onpointerdown = (e) => this.down(e); lv.onpointermove = (e) => this.move(e);
    lv.onpointerup = (e) => this.release(true); lv.onpointercancel = (e) => this.release(false);
    addEventListener('pagehide', () => { if (window.LIVE) window.LIVE.servoEnd(); });
  }
  /* ---- рычаг ---- */
  dead() { const s = this.s; return !s.cmds[s.sel].on || !!s.play || this.locked(); }
  down(e) {
    if (e.button || this.dead()) return;
    const el = e.currentTarget, q = el.getBoundingClientRect(), p = (e.clientX - q.left) / q.width, side = p < 0.32 ? -1 : p > 0.68 ? 1 : 0;
    try { el.setPointerCapture(e.pointerId); } catch (x) { /* нет захвата */ }
    this.drag = { x: e.clientX, r: this.reach(), on: false, side, held: false }; let n = 0;
    clearTimeout(this.ht); clearInterval(this.hi);
    if (side) this.ht = setTimeout(() => { if (this.drag) this.drag.held = true; this.hi = setInterval(() => { n++; this.nudge(side * (n > 45 ? 4 : n > 16 ? 2 : 1)); }, 50); }, 320);
  }
  reach() { return (this.root.clientWidth - 212) / 2; }           // насколько ручка ходит вбок, px
  move(e) {
    const d = this.drag; if (!d) return; const dx = e.clientX - d.x;
    if (!d.on && Math.abs(dx) > 8) {                               // первые 8 px не считаем: это дрожь пальца
      d.on = true; clearTimeout(this.ht); clearInterval(this.hi); this.acc = 0; this.last = performance.now();
      this.nudge(Math.sign(dx)); this.raf = requestAnimationFrame((t) => this.run(t));
    }
    if (d.on) this.up({ lev: Math.max(-1, Math.min(1, dx / d.r)) });
  }
  run(t) {                                                         // скорость: от 2,5 до 77,5 градуса в секунду
    if (!this.drag || !this.drag.on) return;
    const dt = Math.min(60, Math.max(0, t - this.last)) / 1000, x = this.s.lev, m = Math.max(0, Math.abs(x) - 0.1) / 0.9; this.last = t;
    this.acc += Math.sign(x) * (m ? 2.5 + 75 * Math.pow(m, 2.1) : 0) * dt;
    const w = Math.trunc(this.acc); if (w) { this.acc -= w; this.nudge(w); }
    this.raf = requestAnimationFrame((q) => this.run(q));
  }
  release(ok) {
    const d = this.drag; if (!d) return; this.drag = null;
    cancelAnimationFrame(this.raf); clearTimeout(this.ht); clearInterval(this.hi);
    if (!d.on && ok && !d.held && d.side) this.nudge(d.side);       // просто касание слева или справа: ровно 1°
    this.up({ lev: 0 });
  }
  /* ---- проиграть программу: все включённые команды за 9 секунд ---- */
  play() {
    const s = this.s; if (s.play) { cancelAnimationFrame(this.praf); this.up({ play: null }); return; }
    if (s.conn !== 'ok') return;
    this.touched();
    const on = s.cmds.map((c, i) => i).filter((i) => s.cmds[i].on), seg = 9000 / on.length, t0 = performance.now();
    const tick = (t) => {
      const e = Math.max(0, t - t0), k = Math.floor(e / seg); if (k >= on.length) { this.up({ play: null }); return; }
      const from = k ? s.cmds[on[k - 1]].a : 0, to = s.cmds[on[k]].a, f = Math.min(1, (e - k * seg) / (seg * 0.45));
      this.up({ play: { i: on[k], a: Math.round(from + (to - from) * f) } }); this.praf = requestAnimationFrame(tick);
    };
    this.up({ play: { i: on[0], a: 0 }, note: '', hit: -1 }); this.praf = requestAnimationFrame(tick);
  }
  /* ---- что написано под углом: [текст, цвет значка, значок, цвет текста] ---- */
  noteView(off) {
    const s = this.s;
    if (s.note) return [s.note, 'warn', 'warn', 'warn'];
    if (s.play) return [s.live ? L.playing : L.playingNo, 'text', 'play'];
    if (LOCK[s.conn]) return [L[s.conn], 'warn', 'warn', 'warn'];
    if (s.conn === 'off' || s.conn === 'wait') return [L.lost, 'red', 'plug', 'red'];
    if (off) return [L.skipped, 'muted', 'minus'];
    if (this.bad() === s.sel) { const b = bounds(s.cmds, s.sel, 'a'); return [rangeText(b, 'a', s.sel), 'warn', 'warn', 'warn']; }   // угол из старой программы
    if (s.demo) return [L.demoS, 'text', 'minus'];
    if (!s.live) return [L.liveOff, 'muted', 'minus'];
    if (!window.LIVE.srv.on) return window.LIVE.srv.no ? [L.srvNo, 'warn', 'warn', 'warn'] : [L.linking, 'muted', 'wait'];   // «повторяет» - только когда таймер подтвердил
    return [L.follows, 'green', 'check'];
  }
  render() {
    const s = this.s, $ = this.$, pl = s.play, i = pl ? pl.i : s.sel, c = s.cmds[i], a = pl ? pl.a : c.a, off = !c.on, lock = this.locked(), ok = s.conn === 'ok';
    const bad = this.bad();
    this.tiles.forEach((b, j) => {
      const q = s.cmds[j];
      b.className = 'tile' + (j === DT ? ' is-dt' : '') + (q.on ? '' : ' is-off') + (j === s.hit || j === bad ? ' is-hit' : '');
      b.setAttribute('aria-pressed', j === i); text(b.firstChild, j === DT ? 'DT' : String(j + 1)); text(b.lastChild, q.on ? q.a + '°' : L.offS);
    });
    text($('#cmdName'), name(i)); $('#cmdName').style.color = i === DT ? 'var(--red)' : '';
    $('#live').setAttribute('aria-checked', s.live); $('#live').classList.toggle('no-link', !ok);
    const t = $('#cmdOn'); t.hidden = !canOff(i) || !!pl; t.setAttribute('aria-checked', c.on); text(t.firstChild, c.on ? L.on : L.off);
    text($('#num'), String(a)); $('#num').style.color = 'var(--' + (off ? 'dead' : s.note || (!pl && i === bad) ? 'warn' : i === DT ? 'red' : 'text') + ')';
    const n = this.noteView(off), ne = $('#note'); ne.style.color = 'var(--' + n[1] + ')'; setIcon(ne.firstChild, n[2]); text(ne.lastChild, n[0]); ne.lastChild.style.color = 'var(--' + (n[3] || 'muted') + ')';
    const x = s.lev * this.reach(), k = $('#knob');
    $('#lever').classList.toggle('is-dead', this.dead()); k.style.transition = s.lev ? 'none' : ''; k.style.transform = 'translateX(' + x + 'px)';
    $('#pull').style.left = 'calc(50% + ' + Math.min(0, x) + 'px)'; $('#pull').style.width = Math.abs(x) + 'px';
    const cs = s.cmds[s.sel], ch = cs.a !== s.base.a, u = $('#undo'); u.disabled = !ch || !!pl || lock; text(u.lastChild, ch ? L.undo + ' ' + s.base.a + '°' : L.undo.replace(' to', ''));
    const p = $('#play'); p.disabled = !ok; p.classList.toggle('is-on', !!pl); setIcon(p.firstChild, pl ? 'stop' : 'play'); text(p.lastChild, pl ? L.stop : this.root.dataset.w === 'narrow' ? L.playS : L.play);
  }
  // Настоящее серво: «Вживую» включено, связь есть, не демо. Зовётся в КАЖДОМ кадре: таймеру нужно
  // слышать телефон хотя бы раз в 4 с, иначе он вернёт серво (LIVE.servoTo сам шлёт не чаще нужного).
  drive() {
    const s = this.s;
    if (s.live && s.conn === 'ok' && !s.demo) window.LIVE.servoTo(s.play ? s.play.a : s.cmds[s.sel].a); else window.LIVE.servoEnd();
  }
}

/* ЗВУК И БЛИНКЕР: то, что было внизу «Программы». Хранится в таймере вместе с программой. */
class Signals extends Core {
  constructor() {
    const row = (k, t, sub) => '<button type="button" class="line" role="switch" data-set="' + k + '"><span class="txt"><span' + (t ? ' data-t="' + t + '"></span>' : '>Ringing-Blinking</span>') + '<small data-t="' + sub + '"></small></span><span class="sw"></span></button>';
    super('scr-signals', 's', 'is-signals', head('signals', '') + '<div class="signals">' + row('sound', 'sound', 'soundT') + row('rb', '', 'rb') + row('blink', 'blink', 'blinkT')
      + '<div class="line"><label class="txt" for="code"><span data-t="code"></span><small data-t="codeT"></small></label><input class="field code" id="code" type="text" inputmode="numeric" autocomplete="off"></div></div>' + SEND);
    const $ = this.$;
    this.root.querySelectorAll('[data-set]').forEach((b) => { b.onclick = () => this.setTo({ [b.dataset.set]: !this.s.set[b.dataset.set] }); });
    $('#code').oninput = (e) => { const v = e.target.value.replace(/\D/g, '').slice(0, 4); e.target.value = v; if (v.length === 4) this.setTo({ code: v }); };
    $('#code').onblur = () => this.up({});
  }
  setTo(p) { this.s.set = { ...this.s.set, ...p }; this.store(); this.touched(); this.up({}); }
  render() {
    const s = this.s, c = this.$('#code');
    this.root.querySelectorAll('[data-set]').forEach((b) => b.setAttribute('aria-checked', s.set[b.dataset.set]));
    if (this.root.getRootNode().activeElement !== c && c.value !== s.set.code) c.value = s.set.code;
  }
}

/* ---------- 7. Запуск ---------- */
const ND = { prog: new Program(), servo: new Servo(), signals: new Signals() };
ND.any = () => [ND.prog, ND.servo, ND.signals].some((x) => x.isOpen());
ND.sync = () => { for (const x of [ND.prog, ND.servo, ND.signals]) if (x.isOpen()) x.sync(); };
window.ND = ND;
if (document.fonts) document.fonts.load('300 16px "Science Gothic"', 'Аа0').catch(() => {});   // чтобы первый показ не мигал
let syncAt = 0;
(function frame(now) {
  requestAnimationFrame(frame);
  if (!window.LIVE) return;
  for (const x of [ND.prog, ND.servo, ND.signals]) if (x.was && !x.isOpen()) { x.was = false; x.leave(); }
  if (now - syncAt > 300) { syncAt = now; ND.sync(); }
  if (ND.servo.isOpen()) ND.servo.drive(); else window.LIVE.servoEnd();
})(0);
})();
