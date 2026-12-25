'use strict';
// ============================================================================
//  nav.js - НАЗАД СВАЙПОМ, как в iPhone (App_v31): ведёшь пальцем вправо - экран едет за пальцем,
//  под ним виден прошлый. Отпустил дальше трети экрана (или быстро) - назад, иначе вернулся.
//  Сам переход делает кнопка «Назад» этого экрана: вся её логика остаётся одна.
//  Где пальцем двигают что-то другое (рычаг, дорожки, график, ползунок) свайпа нет;
//  на карте, в 3D и на модели в меню - от левого края (полоска .edge).
// ============================================================================
(function () {
const PREV = {
  'scr-timer': () => 'scr-pick', 'scr-phub': () => 'scr-pick', 'scr-prog': () => 'scr-timer', 'scr-servo': () => 'scr-timer', 'scr-signals': () => 'scr-timer', 'scr-flights': () => 'scr-timer',
  'scr-cal': () => (LIVE.calK === 'timer' ? 'scr-timer' : 'scr-phub'), 'scr-dir': () => 'scr-flights', 'scr-flight': () => (dirOpen && dirBy(dirOpen) ? 'scr-dir' : 'scr-flights'), 'scr-pult': () => 'scr-phub',
};
const BACK = { 'scr-timer': '#tBack', 'scr-phub': '#phBack', 'scr-flights': '#scr-flights .back-t', 'scr-cal': '#cBack', 'scr-dir': '#dBack', 'scr-flight': '#fdBack', 'scr-pult': '#pBack' };
const NO = 'input,textarea,select,.lever,.lane,.kinds,.ck,#chCv,#map,#view3d,.f3d,.hero';
const back = (id) => { SW.quiet = true; try { if (id === 'guide') $('#gX').click(); else if (BACK[id]) $(BACK[id]).click(); else backToTimer(); } finally { SW.quiet = false; } };
let g = null, seen = null;
// элемент под пальцем могут перерисовать, тогда до document касание не дойдёт: слушаем и его самого
const ears = (t, on) => { const f = on ? 'addEventListener' : 'removeEventListener'; t[f]('touchmove', move, { passive: false }); t[f]('touchend', end); t[f]('touchcancel', off); };
const drop = () => { if (g) ears(g.t, false); g = null; };
const win = (el) => document.querySelector('#over > .sheet-bg:not([hidden])') || !$('#connecting').hidden || el.shadowRoot && el.shadowRoot.querySelector('.sheet-bg:not([hidden])');   // открыто окно - свайпа нет
const clean = () => { if (!g) return; const { el, un } = g; drop(); el.style.transform = el.style.transition = ''; el.classList.remove('drag'); if (un) { un.style.transform = un.style.transition = ''; un.classList.remove('under'); } };
function start(e) {
  if (g && g.end) return; if (g) clean();
  if (e.touches.length !== 1) return;
  const P = e.composedPath().filter((n) => n.nodeType === 1), el = P.find((n) => n.id === 'guide' || n.classList.contains('screen'));
  if (!el || (el.id !== 'guide' && (!PREV[el.id] || !el.classList.contains('active') || !$('#guide').hidden))) return;
  if (win(el) || SEL.on && /^scr-(flights|dir)$/.test(el.id) || el.querySelector('.full') || P.some((n) => n.classList.contains('full'))) return;
  if (!P.some((n) => n.classList.contains('edge')) && P.slice(0, P.indexOf(el)).some((n) => n.matches(NO))) return;
  const t = e.touches[0]; g = { el, x: t.clientX, y: t.clientY, dx: 0, on: false, un: null, w: el.clientWidth, lx: t.clientX, lt: e.timeStamp, v: 0, t: P[0] }; ears(g.t, true);
}
function move(e) {
  if (e === seen) return; seen = e; if (!g || g.end) return;
  if (e.touches.length !== 1) { settle(false); return; }
  const t = e.touches[0], dx = t.clientX - g.x, dy = t.clientY - g.y;
  if (!g.on) {
    if (Math.abs(dy) > 10 && Math.abs(dy) > dx * 0.8 || dx < -10 || !e.cancelable || win(g.el)) { drop(); return; }   // это прокрутка списка
    if (dx < 10) return;
    g.on = true; g.x += 10; g.el.classList.add('drag');
    if (g.el.id !== 'guide') { const id = PREV[g.el.id](); if (id === 'scr-timer') LIVE.renderTimer(); else if (id === 'scr-pick') LIVE.cards(); else if (id === 'scr-phub') LIVE.renderPHub(); g.un = $('#' + id); g.un.classList.add('under'); F1B3D.stage.wake(); }
  }
  e.preventDefault();
  const dt = e.timeStamp - g.lt; if (dt > 0) { g.v = 0.6 * g.v + 0.4 * (t.clientX - g.lx) / dt; g.lx = t.clientX; g.lt = e.timeStamp; }
  g.dx = Math.max(0, t.clientX - g.x); put();
}
function put() { g.el.style.transform = `translateX(${g.dx}px)`; if (g.un) g.un.style.transform = `translateX(${(g.dx / g.w - 1) * 28}%)`; }
function settle(go) {
  if (!g) return; if (!g.on) { drop(); return; }
  const q = g; q.end = true; const ms = matchMedia('(prefers-reduced-motion:reduce)').matches ? 0 : 200;
  [q.el, q.un].forEach((n) => { if (n) n.style.transition = `transform ${ms}ms ease-out`; }); q.dx = go ? q.w : 0; put();
  setTimeout(() => { const id = q.el.id; if (go) back(id); clean(); }, ms + 20);
}
document.addEventListener('touchstart', start, { passive: true });
document.addEventListener('touchmove', move, { passive: false });
function end() { if (g && !g.end) settle(g.on && (g.dx > g.w * 0.35 || g.v > 0.45 && g.dx > 24)); }
function off() { if (g && !g.end) settle(false); }
document.addEventListener('touchend', end); document.addEventListener('touchcancel', off);
$$('.hero').forEach((n) => { const e = document.createElement('i'); e.className = 'edge'; n.append(e); });   // модель крутят пальцем, а от левого края - назад
$$('.edge').forEach((n) => n.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false }));   // у края свой жест «назад» есть и у Safari
})();
