'use strict';
// ============================================================================
//  flights.js - ПОЛЁТЫ (App_v31): список, папки, выбор нескольких, удаление.
//  Хранятся в IndexedDB (большая память телефона): в localStorage влезало около десяти полётов.
//  Полёт: { id, no, date, pts, src: 'timer'|undefined, tid, file, dir - номер папки }.
//  Папки: localStorage 'f1b.dirs' = [{ id, name, date: 'ГГГГ-ММ-ДД', place }].
// ============================================================================
const FS = {
  db: null, ready: null, done: false, bad: false,      // done - полёты прочитаны; bad - память не ответила, полёты в ней целы
  id: (f) => (f.src === 'timer' ? `t-${f.tid}-${f.no}-${f.date}` : `f-${f.file || f.no}`),
  open() {
    return new Promise((ok, no) => {
      const r = indexedDB.open('f1b', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('flights', { keyPath: 'id' });
      r.onsuccess = () => { const d = r.result; d.onclose = () => { if (this.db === d) this.db = null; }; ok(d); };
      r.onerror = () => no(r.error); r.onblocked = () => no(new Error('занята'));
    });
  },
  wait: (p, ms) => Promise.race([p, new Promise((ok, no) => setTimeout(() => no(new Error('не отвечает')), ms))]),
  async use(fn) {                                     // iPhone закрывает память, когда приложение долго свёрнуто: открыть снова и повторить один раз
    for (let k = 0; ; k++) {
      try { if (!this.db) this.db = await this.wait(this.open(), 5000); return await this.wait(fn(this.db), 10000); }
      catch (e) { try { if (this.db) this.db.close(); } catch (x) { /* уже закрыта */ } this.db = null; if (k) throw e; }
    }
  },
  all() { return this.use((d) => new Promise((ok, no) => { const r = d.transaction('flights').objectStore('flights').getAll(); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); })); },
  write(list, out) {                                  // готово только когда записано на самом деле (oncomplete)
    return this.use((d) => new Promise((ok, no) => {
      const t = d.transaction('flights', 'readwrite'), s = t.objectStore('flights'); out.forEach((k) => s.delete(k)); list.forEach((f) => s.put(f));
      t.oncomplete = () => ok(); t.onerror = t.onabort = () => no(t.error || new Error('запись'));
    }));
  },
  // Записать полёты и стереть номера out. Память не ответила - изменения ждут в localStorage ('f1b.flights', 'f1b.fldel')
  // и уйдут в неё со следующей записью или при запуске. Так же переезжают и полёты из версий до App_v31.
  q: Promise.resolve(),
  change(list, out) { const p = this.q.then(() => this.step(list, out)); this.q = p.catch(() => {}); return p; },   // строго по очереди
  async step(list, out) {
    const old = load('f1b.flights', []); [...list, ...old].forEach((f) => { if (!f.id) f.id = this.id(f); });
    const ids = new Set([...list.map((f) => f.id), ...out]), L = [...list, ...old.filter((f) => !ids.has(f.id))], O = [...out, ...load('f1b.fldel', []).filter((k) => !ids.has(k))];
    try { await this.write(L, O); localStorage.removeItem('f1b.flights'); localStorage.removeItem('f1b.fldel'); }
    catch (e) {
      try { localStorage.setItem('f1b.flights', JSON.stringify(L)); localStorage.setItem('f1b.fldel', JSON.stringify(O)); }
      catch (x) { throw new Error(e && e.name === 'QuotaExceededError' ? 'Память телефона заполнена' : 'Память телефона не отвечает'); }
    }
  },
  async init() {
    try {
      if (localStorage.getItem('f1b.flights') || localStorage.getItem('f1b.fldel')) await this.change([], []);
      const L = await this.all(), wait = load('f1b.flights', []), ids = new Set([...wait.map((f) => f.id), ...load('f1b.fldel', [])]);
      FL = [...wait, ...L.filter((f) => !ids.has(f.id))]; this.bad = false; save('f1b.db', 1);
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    } catch (e) { FL = load('f1b.flights', []); FL.forEach((f) => { if (!f.id) f.id = this.id(f); }); this.bad = !!load('f1b.db', 0); }   // большой памяти в телефоне нет совсем - по-старому, в localStorage
    this.sort(); this.done = true;
  },
  again() { if (!this.done) return this.ready; this.done = false; FL = []; this.ready = this.init().then(() => { renderFlights(); dlCard(); }); renderFlights(); dlCard(); return this.ready; },
  sort() { FL.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.no - a.no)); },
  put(list, gone) {                                   // записать полёты и убрать заменённые
    list.forEach((f) => { if (!f.id) f.id = this.id(f); });
    const ids = new Set(list.map((f) => f.id)); return this.change(list, (gone || []).map((f) => f.id).filter((k) => !ids.has(k)));
  },
  del(list) { return this.change([], list.map((f) => f.id)); },
};
const fsFail = (e) => toast(UI.why(e.message));

// ---- какие полёты и папки видны
const isDemoF = (f) => DEMO_FL.includes(f);
function allFlights() { return realTimer() ? FL : [...FL, ...DEMO_FL]; }   // демо-полёты - только в демо
let DIRS = load('f1b.dirs', []), dirOpen = null;      // dirOpen - номер открытой папки
const saveDirs = () => save('f1b.dirs', DIRS.filter((d) => !d.demo));      // папка с одними демо-полётами живёт до закрытия приложения
const dirs = () => DIRS.filter((d) => !d.demo || !realTimer()).sort((a, b) => ((a.date || '') < (b.date || '') ? 1 : -1));
const dirBy = (id) => DIRS.find((d) => d.id === id);
const inDir = (id) => allFlights().filter((f) => (f.dir && dirBy(f.dir) ? f.dir : null) === id);
const fmtDay = (s) => { const [y, m, d] = String(s).split('-').map(Number); return y ? `${d} ${tr('янв фев мар апр мая июн июл авг сен окт ноя дек').split(' ')[m - 1]} ${y}` : ''; };
const isoDay = (s) => { const d = new Date(s); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const foldName = (d) => d.name || d.place || fmtDay(d.date);
const foldSub = (d) => [d.name || d.place ? fmtDay(d.date) : '', d.name ? d.place : ''].filter(Boolean).join(', ');
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// ---- выбор, как в «Фото» на iPhone
const SEL = { on: false, set: new Set() };
const curFlights = () => inDir(isOn('scr-dir') ? dirOpen : null);
const curList = () => (isOn('scr-dir') ? $('#dList') : $('#fList'));
function selMode(on, first) { SEL.on = on; SEL.set = new Set(first ? [first] : []); $$('#scr-flights,#scr-dir').forEach((s) => s.classList.toggle('sel', on)); selShow(); }
function selShow() {
  const L = curFlights(), n = SEL.set.size;
  curList().querySelectorAll('.fl').forEach((b) => { const v = SEL.on && SEL.set.has(L[+b.dataset.k]); UI.icon(b.querySelector('.ck svg'), v ? 'on' : 'off'); b.classList.toggle('picked', v); if (SEL.on) b.setAttribute('aria-pressed', v); else b.removeAttribute('aria-pressed'); });
  $$('.sel-n').forEach((e) => UI.text(e, n ? tr('Выбрано: {n}', { n }) : tr('Выбери полёты')));
  $$('.sel-all').forEach((e) => UI.text(e, n && n === L.length ? tr('Снять') : tr('Все')));
  $$('.acts button').forEach((b) => { b.disabled = !n; });
}

// ---- список
const flStats = new WeakMap();
const statOf = (F) => { if (!flStats.has(F)) flStats.set(F, stats(F)); return flStats.get(F); };
function drawList(box, L, head) {

  box.innerHTML = (head || '') + L.map((f, k) => {
    const F = getFlight(f), st = statOf(F), mark = F.isNew ? tr('новый') : F.file && F.src !== 'timer' ? tr('файл') : '';
    return `<button type="button" class="fl" data-k="${k}"><span class="ck">${UI.ic('off', 28)}</span><span><b>${tr('№')} ${F.no}${mark ? ` <small class="new">${mark}</small>` : ''}</b><small>${fmtDate(F.date)}</small></span><canvas></canvas><span><b class="t thin">${fmtTime(st.dur)}</b><small>${Math.round(st.top.alt)} <i>${tr('м')}</i></small></span></button>`;
  }).join('');
  box.querySelectorAll('.fl').forEach((b) => spark(b.querySelector('canvas'), getFlight(L[+b.dataset.k])));
}
function renderFlights() {
  const L = inDir(null), D = dirs(), sure0 = FS.done && !FS.bad, note = tr(FS.done ? 'Полёты сейчас не читаются, но они целы' : 'Читаю полёты');
  $$('.f-wait').forEach((e) => { e.hidden = sure0; UI.text(e, note); });
  $('#fEmpty').hidden = !!(L.length || D.length) || !FS.done || FS.bad; $('#fList').hidden = !(L.length || D.length);
  drawList($('#fList'), L, D.map((d) => `<button type="button" class="dir" data-dir="${esc(d.id)}">${UI.ic('dir', 30)}<span class="n"><b>${esc(foldName(d))}</b><small>${esc(foldSub(d))}</small></span><span class="c">${sure0 ? inDir(d.id).length : ''}</span>${UI.ic('fwd', 20)}</button>`).join(''));
  $$('#scr-flights .do-sel').forEach((b) => { b.hidden = !L.length; });
  const d = dirBy(dirOpen);
  if (d) {
    const M = inDir(d.id); UI.text($('#dTitle'), foldName(d)); UI.text($('#dSub'), foldSub(d)); $('#dEmpty').hidden = !!M.length || !sure0; $('#dList').hidden = !M.length; drawList($('#dList'), M);
    $$('#scr-dir .do-sel').forEach((b) => { b.hidden = !M.length; });
  }
  selShow();
}
function openFlights() { dirOpen = null; show('scr-flights'); selMode(false); renderFlights(); dlCard(); }
function openDir(id) { dirOpen = id; show('scr-dir'); selMode(false); renderFlights(); }
function flightsBack() { if (dirOpen && dirBy(dirOpen)) openDir(dirOpen); else openFlights(); }   // из разбора полёта - туда, откуда открыли

// ---- удалить: из памяти таймера полёт не стирается, поэтому номера удалённых помним (GONE), иначе он снова придёт как новый
const GONE = load('f1b.gone', {});                    // {номер таймера: [номера полётов]}
const demoNew = () => DEMO_FL.some((f) => f.isNew);
let target = [];                                      // полёты, с которыми сейчас работает окно
function delText(L) {
  const F = L.length === 1 && getFlight(L[0]), st = F && statOf(F);
  UI.text($('#delT'), F ? tr('Полёт № {n}', { n: F.no }) : tr('Удалить полётов: {n}', { n: L.length }));
  UI.text($('#delS'), F ? tr('{d}. Полёт {t}, {a} м', { d: fmtDate(F.date), t: fmtTime(st.dur), a: Math.round(st.top.alt) }) : '');
  UI.text($('#delW'), tr(F ? 'Полёт удалится из телефона, вернуть его нельзя' : 'Они удалятся из телефона, вернуть их нельзя'));
}
function delAsk(L, menu) { target = L; delText(L); $('#delS').hidden = L.length !== 1; $('#delMore').hidden = !menu; UI.sheet('del'); }
function delFlights(L) {
  const S = new Set(L), mine = L.filter((f) => !isDemoF(f));
  for (let k = DEMO_FL.length - 1; k >= 0; k--) if (S.has(DEMO_FL[k])) DEMO_FL.splice(k, 1);   // демо-полёт вернётся, когда приложение откроют снова
  mine.forEach((f) => { if (f.src === 'timer') GONE[f.tid] = [...new Set([...(GONE[f.tid] || []), f.no])]; });
  if (mine.length) {
    save('f1b.gone', GONE); FL = FL.filter((f) => !S.has(f)); FS.del(mine).catch(fsFail);
    mine.forEach((f) => { if (!FL.some((x) => x.no === f.no)) localStorage.removeItem('f1b.note.' + f.no); });
  }
  selMode(false); renderFlights(); if (!DL.busy && !realTimer()) dlCard();
}

// ---- папки
function dirAsk(L) {
  target = L; const here = isOn('scr-dir') ? dirOpen : null;
  $('#toList').innerHTML = dirs().filter((d) => d.id !== here).map((d) => `<button type="button" class="dir" data-to="${esc(d.id)}">${UI.ic('dir', 26)}<span class="n"><b>${esc(foldName(d))}</b><small>${esc(foldSub(d))}</small></span><span class="c">${inDir(d.id).length}</span></button>`).join('');
  $('#toOut').hidden = !here; UI.text($('#toT'), tr('В папку, полётов: {n}', { n: L.length })); UI.sheet('to');
}
function moveTo(id) {
  target.forEach((f) => { if (id) f.dir = id; else delete f.dir; });
  const mine = target.filter((f) => !isDemoF(f)), d = dirBy(id);
  if (d && mine.length && d.demo) { delete d.demo; saveDirs(); }
  if (mine.length) FS.put(mine).catch(fsFail);
  const n = target.length; target = []; selMode(false); renderFlights();
  if (n) toast(d ? tr('Папка «{d}», добавлено: {n}', { d: foldName(d), n }) : tr('Убрано из папки: {n}', { n }));
}
let dirEd = null;                                     // какую папку правим (null - новая)
function dirEdit(d) {
  dirEd = d || null; const first = target.map((f) => f.date).sort()[0];
  UI.text($('#deT'), tr(d ? 'Папка' : 'Новая папка')); UI.text($('#deGo'), tr(d ? 'Сохранить' : 'Создать'));
  $('#deName').value = d ? d.name || '' : ''; $('#dePlace').value = d ? d.place || '' : ''; $('#deDate').value = d ? d.date || '' : isoDay(first || Date.now());
  $('#deDel').hidden = !d; $('#deNote').hidden = !d; UI.sheet('dired');
}
function dirSave() {
  const v = { name: $('#deName').value.trim(), date: $('#deDate').value, place: $('#dePlace').value.trim() };
  if (!v.name && !v.place && !v.date) { toast(tr('Напиши название папки')); return; }
  $$('#sh-dired input').forEach((e) => e.blur()); UI.sheet('');
  if (dirEd) { Object.assign(dirEd, v); saveDirs(); renderFlights(); return; }
  const d = { id: 'd' + Date.now().toString(36), ...v }; if (!realTimer() && target.every(isDemoF) && target.length) d.demo = true;
  DIRS.push(d); saveDirs(); if (target.length) moveTo(d.id); else renderFlights();
}
function dirRemove() {                                // папку убрать, полёты остаются в общем списке
  const id = dirEd.id, L = allFlights().filter((f) => f.dir === id), mine = L.filter((f) => !isDemoF(f)); L.forEach((f) => { delete f.dir; });
  DIRS = DIRS.filter((d) => d.id !== id); saveDirs(); if (mine.length) FS.put(mine).catch(fsFail); UI.sheet(''); openFlights();
}

(function flightsBind() {
  const on = (id, f, ev = 'click') => $(id).addEventListener(ev, f);
  FS.ready = FS.init().then(() => { if (isOn('scr-flights') || isOn('scr-dir')) renderFlights(); if (!isOn('scr-pick')) dlCard(); });
  // держать палец 0,5 с на полёте или папке - окно. Список поехал или палец сдвинулся - не считаем.
  const hold = { t: 0, x: 0, y: 0, down: false, done: false, eat: 0 }, stop = () => clearTimeout(hold.t);
  const at = (e) => { const b = e.target.closest('.fl'); return b && curFlights()[+b.dataset.k]; };   // полёт под пальцем - сразу при касании: список может обновиться
  const ask = (f, d) => { if (SEL.on || !(f || d)) return; hold.done = hold.down; target = []; if (f) delAsk([f], true); else dirEdit(d); };
  const pick = (e) => [at(e), dirBy((e.target.closest('.dir') || { dataset: {} }).dataset.dir)];
  // выбор пальцем: провёл по кружкам - выбрал подряд
  const paint = { on: false, v: true, eat: 0, tm: 0, y: 0, x: 0 };
  const paintAt = () => { const el = document.elementFromPoint(paint.x, paint.y), b = el && el.closest('.fl'); if (!b) return; const f = curFlights()[+b.dataset.k]; if (f && SEL.set.has(f) !== paint.v) { if (paint.v) SEL.set.add(f); else SEL.set.delete(f); selShow(); } };
  const paintEnd = () => { if (paint.on) { paint.on = false; clearInterval(paint.tm); paint.eat = Date.now() + 350; } };
  for (const id of ['#fList', '#dList']) {
    on(id, (e) => {
      stop(); hold.done = false; if (e.button || !e.isPrimary) return;
      if (SEL.on) {
        const f = e.target.closest('.ck') && at(e); if (!f) return;
        Object.assign(paint, { on: true, v: !SEL.set.has(f), x: e.clientX, y: e.clientY }); paintAt();
        try { $(id).setPointerCapture(e.pointerId); } catch (x) { /* нет захвата */ }
        paint.tm = setInterval(() => { const r = $(id).getBoundingClientRect(), d = paint.y < r.top + 36 ? -9 : paint.y > r.bottom - 36 ? 9 : 0; if (d) { $(id).scrollTop += d; paintAt(); } }, 30);   // у края список едет сам
        return;
      }
      const [f, d] = pick(e); Object.assign(hold, { x: e.clientX, y: e.clientY, down: true, t: setTimeout(() => ask(f, d), 500) });
    }, 'pointerdown');
    on(id, (e) => { if (paint.on) { paint.x = e.clientX; paint.y = e.clientY; paintAt(); } else if (Math.hypot(e.clientX - hold.x, e.clientY - hold.y) > 10) stop(); }, 'pointermove');
    on(id, (e) => { e.preventDefault(); stop(); if (!hold.done) ask(...pick(e)); }, 'contextmenu');
    on(id, (e) => {
      const d = e.target.closest('.dir'), f = at(e);
      if (d) { if (!SEL.on) openDir(d.dataset.dir); return; }
      if (!f) return;
      if (!SEL.on) { openFlight(getFlight(f)); return; }
      if (Date.now() < paint.eat) return;                          // кружок уже переключён касанием
      if (SEL.set.has(f)) SEL.set.delete(f); else SEL.set.add(f); selShow();
    });
  }
  ['pointerup', 'pointercancel'].forEach((n) => document.addEventListener(n, () => { paintEnd(); stop(); hold.down = false; if (hold.done) { hold.done = false; hold.eat = Date.now() + 350; } }));
  document.addEventListener('click', (e) => { if (Date.now() < hold.eat) { hold.eat = 0; e.stopPropagation(); e.preventDefault(); } }, true);   // отпустил палец - это не нажатие
  $$('.do-sel').forEach((b) => b.addEventListener('click', () => selMode(true)));
  $$('.sel-x').forEach((b) => b.addEventListener('click', () => selMode(false)));
  $$('.sel-all').forEach((b) => b.addEventListener('click', () => { const L = curFlights(); SEL.set = new Set(SEL.set.size === L.length ? [] : L); selShow(); }));
  const chosen = () => curFlights().filter((f) => SEL.set.has(f));
  $$('.act-del').forEach((b) => b.addEventListener('click', () => delAsk(chosen())));
  $$('.act-dir').forEach((b) => b.addEventListener('click', () => dirAsk(chosen())));
  on('#delGo', () => { const L = target; target = []; UI.sheet(''); if (L.length) delFlights(L); });
  on('#delSel', () => { const f = target[0]; UI.sheet(''); selMode(true, f); });
  on('#delDir', () => dirAsk(target));
  on('#toList', (e) => { const b = e.target.closest('[data-to]'); if (b) { UI.sheet(''); moveTo(b.dataset.to); } });
  on('#toNew', () => dirEdit(null)); on('#toOut', () => { UI.sheet(''); moveTo(null); });
  on('#deGo', dirSave); on('#deDel', (e) => { if (sure('dirdel', e.currentTarget)) dirRemove(); });
  on('#fNew', () => { target = []; dirEdit(null); }); on('#dEdit', () => { target = []; dirEdit(dirBy(dirOpen)); });
  on('#dBack', openFlights);
})();
