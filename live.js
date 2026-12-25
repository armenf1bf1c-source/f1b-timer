// ============================================================================
//  live.js - НАСТОЯЩИЙ режим приложения.
//  * Bluetooth к таймеру и пульту (Web Bluetooth; на iPhone - браузер Bluefy).
//    Сервис F1B из bt.ino (Timer_v8 / Pult_v2):
//      STATUS - JSON 2 раза в секунду, CMD - команда (ping, beep, info), REPLY - ответ.
//    Можно подключить оба устройства сразу.
//  * GPS и компас телефона: где я, расстояние и стрелка до модели.
//  * Карта: модель по данным пульта (LoRa), а если подключён только таймер -
//    по данным самого таймера.
//  FAI: телефон серво НЕ двигает и в полёт ничего не шлёт - только читает.
//  Для проверки на компьютере без Bluetooth: адрес с ?mock=1 (придуманные платы).
//  ВАЖНО: весь файл внутри (function(){ ... })() - его имена не видны снаружи.
//  Bluefy сам кладёт в страницу переменную UUID; моя const UUID с тем же именем
//  ломала на iPhone весь файл ("Can't create duplicate variable: 'UUID'").
//  Наружу отдаю только LIVE и MODE (их читают app.js и view3d.js).
// ============================================================================
(function () {
'use strict';
const F1B_UUID = {
  svc: 'f1b10000-7a6d-4f1b-9e3a-2c5d8e1f0a01',
  stat: 'f1b10001-7a6d-4f1b-9e3a-2c5d8e1f0a01',
  cmd: 'f1b10002-7a6d-4f1b-9e3a-2c5d8e1f0a01',
  reply: 'f1b10003-7a6d-4f1b-9e3a-2c5d8e1f0a01',
};
const MOCK = /[?&]mock=(1|nogps)/.test(location.search);
// Bluefy может подключить Bluetooth к странице чуть позже загрузки - поэтому проверяю каждый раз, а не один раз
const hasBt = () => MOCK || !!(navigator.bluetooth && navigator.bluetooth.requestDevice);
let MODE = localStorage.getItem('f1b.mode') || 'real';
Object.defineProperty(window, 'MODE', { get: () => MODE, configurable: true });   // читать снаружи
const ARMENIA = [40.2, 44.85];                          // пока нет GPS телефона - вся Армения
const ST_NAME = ['Выключен', 'Готов', 'Программа', 'Взведён', 'Полёт', 'DT', 'Села'];   // TState в Timer_v8
const enc = new TextEncoder(), dec = new TextDecoder();
const KIND = { timer: { t: 'Таймер', id: '0T000' }, pult: { t: 'Пульт', id: '0P000' } };
const say = (m) => Object.assign(new Error(m), { show: true });   // ошибка, текст которой можно показать как есть

// ============================================================================
//  СВЯЗЬ С ОДНОЙ ПЛАТОЙ
// ============================================================================
class Link {
  constructor(kind) {
    this.kind = kind; this.dev = null; this.state = 'off'; this.data = null; this.rx = 0; this.n = 0;
    this.q = Promise.resolve(); this.sq = Promise.resolve(); this.job = 0; this.want = false; this.wait = null; this.hooked = false;
    this.lastName = localStorage.getItem('f1b.name.' + kind) || '';
  }
  get short() { return this.idNow || IDS.sel(this.kind) || ''; }
  get fresh() { return this.state === 'on' && Date.now() - this.rx < 3000; }

  // взять выбранную в списке плату и подключиться
  async attach(dev) {
    this.progAsked = false; this.pairAsked = false; this.idNow = '';   // новое подключение - снова спросить программу и пары
    if (this.dev !== dev) { this.dev = dev; dev.addEventListener('gattserverdisconnected', () => { if (this.dev === dev) this.lost(); }); }
    this.lastName = dev.name || this.lastName; localStorage.setItem('f1b.name.' + this.kind, this.lastName);
    this.want = true;
    await this.open();
  }
  // «Отмена» или новая попытка: старая, чем бы ни кончилась, ничего на экране не меняет (cancel)
  open() {
    const job = ++this.job;
    return this.openJob(job).catch((e) => {
      if (job !== this.job) throw Object.assign(new Error('отмена'), { cancel: true });
      if (e.show) this.close();                      // не тот номер: плату отпускаю, причину показываю
      throw e;
    });
  }
  async openJob(job) {
    this.q = Promise.resolve(); this.reading = false; if (this.kind === 'timer') LIVE.srv.busy = false;   // зависшее при обрыве не держит новое подключение
    this.set('connecting');
    const srv = await this.dev.gatt.connect();
    if (job !== this.job) { if (!this.want) this.close(); throw Object.assign(new Error('отмена'), { cancel: true }); }
    const svc = await srv.getPrimaryService(F1B_UUID.svc);
    this.cStat = await svc.getCharacteristic(F1B_UUID.stat);
    this.cCmd = await svc.getCharacteristic(F1B_UUID.cmd);
    this.cRep = await svc.getCharacteristic(F1B_UUID.reply);
    this.cStat.addEventListener('characteristicvaluechanged', (e) => this.onStat(e.target.value));
    this.cRep.addEventListener('characteristicvaluechanged', (e) => {
      const r = dec.decode(e.target.value);
      if (r.startsWith('auth ')) { if (this.onAuth) this.onAuth(r); return; }   // пароль
      if (r.startsWith('srv ')) LIVE.onSrv(this.kind, r);           // серво - свои ответы
      else if (this.wait) this.wait(r);
    });
    await this.cStat.startNotifications();
    await this.cRep.startNotifications();
    await this.auth();
    if (job !== this.job || this.state !== 'connecting') {        // пока ждали пароль, плату закрыли: «Отмена» или не тот номер
      if (!this.want) this.close();
      throw Object.assign(new Error('связь закрыта'), { cancel: true });
    }
    this.set('on');
    this.readStat();
  }
  // Пароль платы = её номер (Timer_v36 / Pult_v25): без него плата не слушает команды.
  // Номер берётся из «Мои номера». После каждого подключения - заново.
  async auth() {
    let id = this.expect || this.idNow;
    if (!id) {                                       // открыли через «Показать все платы»: чей это номер
      try { id = JSON.parse(dec.decode(await this.cStat.readValue())).id || ''; } catch (e) { id = ''; }
      if (id && !IDS.list(this.kind).includes(id)) throw say(tr('Добавь номер {id} в «Мои номера»', { id }));
    }
    if (!id) return;                                 // номер в плату ещё не записан - пароля нет
    const r = await new Promise((res, rej) => {
      const to = setTimeout(() => { this.onAuth = null; res('auth ?'); }, 1500);   // старая прошивка пароля не знает
      this.onAuth = (x) => { clearTimeout(to); this.onAuth = null; res(x); };
      this.op(() => this.cCmd.writeValue(enc.encode('auth ' + id))).catch((e) => { clearTimeout(to); this.onAuth = null; rej(e); });
    });
    if (r.startsWith('auth no')) throw say(tr('Не тот номер: плата не {id}', { id }));
  }
  onStat(v) {
    try { this.take(JSON.parse(dec.decode(v))); }
    catch (e) { this.readStat(); }                    // iPhone мог обрезать длинную строку - дочитать целиком
  }
  readStat() {
    if (this.reading || !this.cStat) return;
    this.reading = true;
    this.op(() => this.cStat.readValue())
      .then((v) => { try { this.take(JSON.parse(dec.decode(v))); } catch (e) { /* пусто */ } })
      .catch(() => {}).finally(() => { this.reading = false; });
  }
  take(j) {
    if (j.id && this.expect && j.id !== this.expect) {       // подключилась не та плата - отключаюсь
      const want = this.expect; this.expect = '';
      this.close(); LIVE.err = ['Не тот номер: это {a}', 'Нужна плата {b}. Номер выбирается в «Мои номера»', { a: j.id, b: want }]; toast(tr('Не тот номер: это {a}', { a: j.id }));
      if (!isOn('scr-pick')) $('#' + (this.kind === 'pult' ? 'phBack' : 'tBack')).click();   // назад к выбору
      LIVE.cards();
      return;
    }
    if (this.state !== 'on') return;                         // до пароля данные не берём: программа и пары спрашиваются по первым данным
    if (j.id && ID_RE.test(j.id) && !IDS.list(this.kind).includes(j.id)) { IDS.add(j.id); LIVE.idsRender(); }   // запомнить номер
    if (j.id) this.idNow = j.id;
    this.data = j; this.rx = Date.now(); this.n++; LIVE.onData(this.kind, j);
  }
  op(f) { const p = this.q.then(f, f); this.q = p.catch(() => {}); return p; }   // по одной операции за раз
  // команда -> ответ (ping -> pong). Возвращает {r, ms}. Команды идут по очереди: ответ у платы один на всех,
  // две команды сразу забирали ответы друг у друга («нет ответа» сразу после подключения)
  send(cmd) {
    const p = this.sq.then(() => this.ask(cmd)); this.sq = p.catch(() => {}); return p;
  }
  ask(cmd) {
    if (this.state !== 'on') return Promise.reject(new Error('не подключён'));
    return new Promise((res, rej) => {
      const t0 = performance.now();
      const to = setTimeout(() => { this.wait = null; rej(new Error('нет ответа')); }, 4000);
      this.wait = (r) => { clearTimeout(to); this.wait = null; res({ r, ms: Math.round(performance.now() - t0) }); };
      this.op(() => this.cCmd.writeValue(enc.encode(cmd))).catch((e) => { clearTimeout(to); this.wait = null; rej(e); });
    });
  }
  // быстрая команда без ответа (серво вживую). Если браузер не умеет - обычная запись.
  fast(cmd) {
    if (this.state !== 'on' || !this.cCmd) return Promise.reject(new Error('не подключён'));
    const b = enc.encode(cmd), c = this.cCmd;
    return this.op(() => (c.writeValueWithoutResponse ? c.writeValueWithoutResponse(b).catch(() => c.writeValue(b)) : c.writeValue(b)));
  }
  lost() {
    this.progAsked = false; this.pairAsked = false;
    if (this.state === 'off') return;
    this.set('lost');
    if (this.want) this.retry();
  }
  retry() {                                          // переподключение без списка - каждые 2 с
    clearTimeout(this.rt);
    this.rt = setTimeout(async () => {
      if (!this.want || this.state === 'on') return;
      try { await this.open(); if (!(this.kind === 'timer' && window.ND && ND.any())) toast(tr(this.kind === 'timer' ? 'Таймер: связь восстановлена' : 'Пульт: связь восстановлена')); }
      catch (e) { if (!this.want) return; this.set('lost'); this.retry(); }   // закрыли сами (не тот номер) - не повторять
    }, 2000);
  }
  close() {
    this.want = false; ++this.job; clearTimeout(this.rt); this.set('off');
    try { if (this.dev && this.dev.gatt.connected) this.dev.gatt.disconnect(); } catch (e) { /* пусто */ }
  }
  set(s) { this.state = s; LIVE.onState(this.kind); }
}

// ---- НОМЕРА МОИХ УСТРОЙСТВ (App_v9). Номер "0T000" / "0P000" пришит в плате (ident.ino),
//      Bluetooth-имя платы - F1B-<номер>. Телефон ищет только платы с моими номерами.
const ID_RE = /^\d[TP]\d{3}$/;
// номер -> код сервиса платы: f1b1d000-7a6d-4f1b-9e3a-<буквы номера в hex>00 (как в bt.ino)
function idUuid(id) { return 'f1b1d000-7a6d-4f1b-9e3a-' + [...id].map((c) => c.charCodeAt(0).toString(16).padStart(2, '0')).join('') + '00'; }
function idNorm(x) {                                         // русские Т/Р -> латинские, большие буквы
  return String(x || '').trim().toUpperCase().replace(/Т/g, 'T').replace(/Р/g, 'P').replace(/О/g, '0');
}
const IDS = {
  d: (() => { try { return JSON.parse(localStorage.getItem('f1b.ids')) || null; } catch (e) { return null; } })() || { timer: [], pult: [], sel: {} },
  save() { localStorage.setItem('f1b.ids', JSON.stringify(this.d)); },
  kind: (id) => (id[1] === 'T' ? 'timer' : 'pult'),
  list(k) { return this.d[k]; },
  sel(k) { const s = this.d.sel[k]; return this.d[k].includes(s) ? s : this.d[k][0] || ''; },
  add(id) { const k = this.kind(id); if (!this.d[k].includes(id)) this.d[k].push(id); this.d.sel[k] = id; this.save(); },
  del(id) { const k = this.kind(id); this.d[k] = this.d[k].filter((x) => x !== id); if (this.d.sel[k] === id) this.d.sel[k] = this.d[k][0] || ''; this.save(); },
  select(id) { this.d.sel[this.kind(id)] = id; this.save(); },
};

// Список телефона. В списке - платы с именем F1B-... ИЛИ с сервисом F1B.
// all = true: показать вообще все устройства вокруг (если плат в списке не видно).
// Нажатие ВСЕГДА открывает список (F30): молча соединяться с платой, запомненной раньше, нельзя -
// если она не отвечает, нажатие пропадает, а потом список без нового нажатия телефон не откроет.
function btRequest(kind, all) {
  const id = kind && !all ? IDS.sel(kind) : '';
  if (MOCK) return Promise.resolve(mockDevice(kind || 'pult', id));
  // по номеру - в списке телефона только моя плата. Номер плата передаёт как код сервиса
  // (iPhone запоминает старое имя платы, по имени F1B-0T000 не находил); имя - запасной путь.
  // запасной путь - только платы F1B (не все устройства вокруг)
  const opt = all ? { filters: [{ services: [F1B_UUID.svc] }, { namePrefix: 'F1B-' }], optionalServices: [F1B_UUID.svc] }
    : { filters: [{ services: [idUuid(id)] }, { name: 'F1B-' + id }], optionalServices: [F1B_UUID.svc, idUuid(id)] };
  // Bluetooth телефона ещё просыпается - отказ приходит сразу (человек так быстро список не закроет): повторить сам
  const t0 = performance.now(), ask = () => navigator.bluetooth.requestDevice(opt);
  return ask().catch((e) => { if (performance.now() - t0 > 400) throw e; return new Promise((r) => setTimeout(r, 300)).then(ask); });
}
// таймер это или пульт: по имени, а если имени нет - спросить у самой платы (поле dev в STATUS)
async function btKind(dev, wanted) {
  const n = dev.name || '';
  if (n.startsWith('F1B-Timer') || /^F1B-\dT\d{3}$/.test(n)) return 'timer';
  if (n.startsWith('F1B-Pult') || /^F1B-\dP\d{3}$/.test(n)) return 'pult';
  const srv = await dev.gatt.connect();
  let svc;
  try { svc = await srv.getPrimaryService(F1B_UUID.svc); } catch (e) { try { dev.gatt.disconnect(); } catch (x) { /* пусто */ } throw say(tr('Это не таймер и не пульт F1B')); }
  try {
    const j = JSON.parse(dec.decode(await (await svc.getCharacteristic(F1B_UUID.stat)).readValue()));
    return j.dev === 'T' ? 'timer' : j.dev === 'P' ? 'pult' : wanted || 'pult';
  } catch (e) { return wanted || 'pult'; }
}

// ============================================================================
//  GPS И КОМПАС ТЕЛЕФОНА
// ============================================================================
const GEO = {
  pos: null, acc: null, hdg: null, gpsHdg: null, watch: null, err: '', cOn: false,
  start() {
    if (this.watch !== null) return;
    if (MOCK) { this.watch = 1; this.pos = moveM(FIELD, -22, -14); this.acc = 4; this.hdg = 35; S.me = this.pos; return; }
    // v16: компас телефона - сразу (где можно) или по первому нажатию на экран
    if (!(typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function')) this.compass(true);
    else document.addEventListener('click', () => this.compass(true), { once: true, capture: true });
    if (!navigator.geolocation) { this.err = tr('В этом браузере нет GPS'); return; }
    this.watch = navigator.geolocation.watchPosition((p) => {
      const first = !this.pos;
      this.pos = [p.coords.latitude, p.coords.longitude]; this.acc = p.coords.accuracy; this.err = '';
      if (p.coords.heading != null && !isNaN(p.coords.heading) && p.coords.speed > 0.8) this.gpsHdg = p.coords.heading;
      S.me = this.pos;
      if (first) LIVE.firstFix();
    }, (e) => { this.err = e.code === 1 ? 'denied' : e.code === 3 ? (this.pos ? '' : 'wait') : 'GPS: ' + e.message; },
    { enableHighAccuracy: true, maximumAge: 1000, timeout: 30000 });
  },
  // компас: на iPhone нужно разрешение, и только по нажатию
  async compass(quiet) {
    if (this.cOn) return;
    // v16: без разрешения (Android) - включаем сразу; на iPhone - по первому нажатию
    const ask = typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function';
    try {
      if (ask) {
        const r = await DeviceOrientationEvent.requestPermission();
        if (r !== 'granted') { if (!quiet) toast(tr('Компас телефона не разрешён')); return; }
      }
      const h = (e) => {
        if (e.webkitCompassHeading != null) this.hdg = e.webkitCompassHeading;
        else if (e.absolute && e.alpha != null) this.hdg = (360 - e.alpha) % 360;
      };
      window.addEventListener('deviceorientationabsolute', h, true);
      window.addEventListener('deviceorientation', h, true);
      this.cOn = true; if (!quiet) toast(tr('Компас телефона включён'));
    } catch (e) { if (!quiet) toast(tr('Компас телефона недоступен')); }
  },
  heading() { return this.hdg != null ? this.hdg : this.gpsHdg; },
};

// ============================================================================
//  ЖИВЫЕ ДАННЫЕ И ЭКРАНЫ
// ============================================================================
const LIVE = {
  L: { timer: new Link('timer'), pult: new Link('pult') },
  pts: [], model: null, start: null, dtLL: null, dtT: null, lastSt: -1, vs: 0, pAlt: null, pT: 0, mapReady: false,

  // откуда брать данные модели: пульт (LoRa), иначе таймер напрямую
  src() {
    const p = this.L.pult, t = this.L.timer;
    if (p.state !== 'off') return p;
    if (t.state !== 'off') return t;
    return p;
  },

  // ---------------- данные платы для экранов: настоящие или демо (придуманные)
  demo: { on: {}, cal: null, hdg: {}, s1: 0, ok: 0 },
  view(k) {
    if (MODE === 'real') { const l = this.L[k]; return { st: l.state, j: l.data || {}, id: l.short, has: !!l.data, ago: l.rx ? (Date.now() - l.rx) / 1000 : null }; }
    const D = this.demo, c = D.cal && D.cal.k === k ? (Date.now() - D.cal.at) / 60 : 200, t = k === 'timer';
    return { st: D.on[k] || 'off', id: KIND[k].id, has: true, ago: 0, j: { st: 0, fly: 0, dt: Math.round(INTIMER.steps[LAST].t / 100), pos: 0, bat: t ? 84 : 100, lora: 1, rssi: -40, fix: 3, sat: 9, tid: '0T000', pfx: 1, psat: 7,
      myhdg: D.hdg[k] ?? (t ? 213 : 312), cal: c < 100 ? Math.round(c) : -1, cok: 1, cq: 3, cmsg: '', pi: D.s1 ? 24 : 2, ro: D.s1 ? 0 : -3, hs1: D.s1, hok: D.ok } };
  },
  // команда плате: {r, ms}; в демо отвечаю сам
  async ask(k, c) {
    if (MODE === 'real') return this.L[k].send(c);
    const D = this.demo;
    if (c === 'cal') D.cal = { k, at: Date.now() };
    if (c === 'cal stop') D.cal = null;
    if (c.startsWith('north ')) D.hdg[k] = +c.slice(6);
    if (c === 'level 1') D.s1 = 1; if (c === 'level 2') { D.s1 = 0; D.ok = 1; } if (c === 'level 0') { D.s1 = 0; D.ok = 0; }
    return { r: { ping: 'pong', beep: 'beep ok' }[c] || c.split(' ')[0] + ' ok', ms: 40 };
  },

  // ---------------- первый экран
  pickN: 0, picking: null,                                  // номер попытки подключения; плата, которую подключают нажатием
  err: null, showAll: false,                                // что не получилось: [заголовок, пояснение, числа]
  cards() {
    for (const k of ['timer', 'pult']) this.card(k);
    const e = !hasBt() && MODE === 'real' ? ['Этот браузер не умеет Bluetooth', 'Открой приложение в браузере Bluefy. Пока можно посмотреть демо-режим']
      : this.avail === false && MODE === 'real' ? ['Bluetooth выключен', 'Включи его в настройках iPhone и разреши для Bluefy'] : this.err;
    $('#pickMsg').hidden = !e;
    if (e) { UI.text($('#pickT'), tr(e[0], e[2])); UI.text($('#pickS'), e[1] ? tr(e[1], e[2]) : ''); }
    $('#btAll').hidden = !(this.showAll && hasBt() && MODE === 'real');   // только если плата по номеру не нашлась
    this.idsRender(); this.pairRender(); this.diag();
  },
  card(k) {
    let { st, j, id } = this.view(k); if (st === 'connecting' && this.picking !== k) st = 'lost';   // восстанавливает связь сама
    const el = $(k === 'timer' ? '#devTimer' : '#devPult'), q = (c) => el.querySelector(c), on = st === 'on';
    el.classList.toggle('on', on); el.classList.toggle('lost', st === 'lost');
    UI.text(q('.num'), id || tr('номер не добавлен'));
    UI.html(q('.big'), on && j.bat != null ? UI.unit(j.bat, '%') : ''); q('.big').className = 'big thin ' + (on ? batC(j.bat) : '');
    let w, r = '';
    if (on) {
      const s = j.st != null ? tr(ST_NAME[j.st] || '—') : '—';
      w = k === 'timer' ? s : j.lora ? tr('Слышит {id}', { id: j.tid || tr('таймер') }) : tr('Таймер не слышно');
      r = j.lora ? comma(j.rssi, 0) + ' ' + tr('дБм') : k === 'timer' ? tr('пульт не слышно') : '';
    } else w = st === 'connecting' ? tr('Подключаюсь') : st === 'lost' ? tr('Связь потеряна, подключаюсь') : id ? tr('Подключить') : tr('Добавить номер');
    UI.text(q('.w'), w); UI.text(q('.r'), r); q('.r').classList.toggle('vi', !!j.lora);
    const sv = q('.st>svg'); sv.style.display = on || st === 'lost' ? '' : 'none'; UI.icon(sv, on ? 'check' : 'plug');
    q('.dot').hidden = st !== 'off' || !id;
  },
  // ---- мои номера (в телефоне)
  idsRender() {
    const all = [...IDS.list('timer'), ...IDS.list('pult')];
    UI.html($('#idChips'), all.map((id) => {
      const k = IDS.kind(id), sel = IDS.sel(k) === id;
      return `<div class="model"><button type="button" class="who" data-id="${id}" aria-pressed="${sel}"><span>${tr(KIND[k].t)} ${id}</span>${IDS.list(k).length > 1 ? `<small>${sel ? tr('выбран') : tr('выбрать')}</small>` : ''}</button><button type="button" class="del" data-del="${id}">${tr('Удалить')}</button></div>`;
    }).join('') || `<p>${tr('Номеров пока нет')}</p>`);
  },
  idAdd() {
    const id = idNorm($('#idIn').value);
    if (!ID_RE.test(id)) { toast(tr('Номер такого вида: 0T000 таймер, 0P000 пульт')); return; }
    IDS.add(id); $('#idIn').value = ''; this.cards(); toast(tr(IDS.kind(id) === 'timer' ? 'Добавлен таймер {id}' : 'Добавлен пульт {id}', { id }));
  },
  // ---- пары: какие таймеры у пульта и какие пульты у таймера (хранится в самих платах)
  pairs: { timer: null, pult: null },
  pairParse(k, r) {
    if (!r.startsWith('pair ')) return;
    const [a, u] = r.slice(5).split(';');
    this.pairs[k] = { list: (a || '').split(',').filter((x) => ID_RE.test(x)), use: ID_RE.test(u || '') ? u : '' };
    this.pairRender();
  },
  async pairCmd(k, c) {
    try { const { r } = await this.L[k].send(c); if (!r.startsWith('pair no')) { this.pairParse(k, r); return true; } toast(UI.why(r.replace(/^pair no:?\s*/, ''))); }
    catch (e) { toast(tr('Не получилось: {e}', { e: UI.why(e.message) })); }
    return false;
  },
  pairRender() {
    const parts = [], lt = this.L.timer, lp = this.L.pult, two = lt.state === 'on' && lp.state === 'on' && lt.idNow && lp.idNow && this.pairs.pult && this.pairs.timer;
    if (two) {
      const ok = this.pairs.pult.list.includes(lt.idNow) && this.pairs.timer.list.includes(lp.idNow), v = { p: lp.idNow, t: lt.idNow };
      parts.push(ok ? `<div class="line"><span class="txt">${tr('{p} и {t}', v)}</span><span class="st is-on">${tr('связаны')}</span></div>` : `<button type="button" class="btn main" id="pairBoth">${tr('Связать {p} и {t}', v)}</button>`);
    }
    for (const k of ['pult', 'timer']) {
      const l = this.L[k], p = this.pairs[k], pu = k === 'pult'; if (l.state !== 'on' || !p) continue;
      parts.push(`<h2 class="part">${tr(pu ? 'Таймеры пульта {id}' : 'Пульты таймера {id}', { id: l.idNow || '' })}</h2>`);
      if (!p.list.length) parts.push(`<p>${tr(pu ? 'Список пуст: пульт слушает все таймеры' : 'Список пуст: таймер слушает все пульты')}</p>`);
      p.list.forEach((id) => parts.push(`<div class="model"><${pu ? `button type="button" class="who" data-use="${id}" aria-pressed="${p.use === id}"` : 'div class="who"'}><span>${id}</span>${pu ? `<small>${p.use === id ? tr('выбран') : tr('выбрать')}</small>` : ''}</${pu ? 'button' : 'div'}><button type="button" class="del" data-pdel="${k}:${id}">${tr('Отвязать')}</button></div>`));
      IDS.list(pu ? 'timer' : 'pult').filter((id) => !p.list.includes(id)).forEach((id) => parts.push(`<button type="button" class="btn" data-padd="${k}:${id}">${tr('Добавить {id}', { id })}</button>`));
    }
    $('#openPair').hidden = !parts.length;
    UI.html($('#pairBox'), parts.join('') || `<p>${tr('Подключи таймер и пульт')}</p>`);
  },
  // строка проверки Bluetooth в окне «Мои номера»
  diag() {
    const ua = navigator.userAgent, br = /Bluefy/i.test(ua) ? 'Bluefy' : /CriOS/.test(ua) ? 'Chrome iPhone' : /iPhone|iPad/.test(ua) ? 'Safari' : tr('другой');
    UI.text($('#btDiag'), tr(hasBt() ? 'Браузер {b}: Bluetooth есть' : 'Браузер {b}: Bluetooth нет', { b: br }));
    if (hasBt() && navigator.bluetooth && navigator.bluetooth.getAvailability && !this.availAsked) {
      this.availAsked = true;
      navigator.bluetooth.getAvailability().then((a) => { if (!MOCK) this.avail = a; this.cards(); }).catch(() => {});
      if (navigator.bluetooth.addEventListener) navigator.bluetooth.addEventListener('availabilitychanged', (e) => { if (!MOCK) this.avail = e.value; });
    }
  },
  // stay: подключиться и остаться на том же экране (кнопка «Подключить» в Программе, Серво, Компасе, Полётах)
  async pickCard(k, all, stay) {
    if (MODE !== 'real') {                                   // демо: придуманная плата
      if (this.demo.on[k] !== 'on') { this.connShow(k, KIND[k].id); await new Promise((r) => { this.demoT = setTimeout(r, 1300); }); $('#connecting').hidden = true; this.demo.on[k] = 'on'; }
      if (!stay) this.openKind(k); return;
    }
    const l = k && this.L[k];
    if (l && (l.state === 'on' || l.state === 'lost')) { if (!stay) this.openKind(k); return; }
    if (l && l.state === 'connecting') { if (this.picking !== k && !stay) this.openKind(k); return; }   // связь восстанавливается сама - меню открыть можно
    if (!hasBt()) { toast(tr('Здесь нет Bluetooth. Открой приложение в Bluefy')); return; }
    let kind = k, mine = false;
    if (k && !all && !IDS.sel(k)) {                          // номера ещё нет - сначала добавить
      UI.sheet('ids'); $('#idIn').value = k === 'timer' ? '0T' : '0P'; $('#idIn').focus();
      return;
    }
    const my = ++this.pickN;
    try {
      const dev = await btRequest(k, all);                // сразу из нажатия - иначе iPhone не покажет список
      this.err = null; this.showAll = false; UI.sheet('');
      kind = await btKind(dev, k);
      if (k && kind !== k) toast(tr(kind === 'timer' ? 'Это таймер, подключаю как таймер' : 'Это пульт, подключаю как пульт'));
      if (my !== this.pickN) return;
      this.picking = kind; this.L[kind].expect = all ? '' : IDS.sel(kind);
      mine = true; await this.L[kind].attach(dev);
      if (!stay && my === this.pickN) this.openKind(kind);     // человек уже занят другой платой - экран не переключаю
    } catch (e) {
      if (mine && !(e && e.cancel) && this.L[kind].state === 'connecting') this.L[kind].close();   // эта плата не ответила: снова «не подключён», даже если уже выбирают другую
      if (my !== this.pickN) return;                       // отменили или уже идёт другая попытка
      if (e && e.cancel) { if (isOn('scr-pick')) this.cards(); return; }   // нажали «Отмена» или уже показано «Не тот номер»
      if (e && e.name === 'NotFoundError') { this.err = k && IDS.sel(k) && !all ? ['Плата {id} не выбрана', 'Если её не было в списке, включи её кнопкой WAKE и проверь номер', { id: IDS.sel(k) }] : ['Плата не выбрана', 'Если её не было в списке, включи её кнопкой WAKE']; this.showAll = true; }
      else {
        const m = (e && (e.message || e.name)) || '?', ru = /[а-яё]/i.test(m); if (!ru) console.warn(m);   // браузер пишет по-английски и непонятно
        this.err = ru || e.show ? ['Не подключилось', '{e}', { e: UI.why(m) }] : ['Не подключилось', 'Подойди ближе, проверь, что плата включена, и нажми ещё раз'];
        toast(e && e.show ? m : tr('Не подключилось'));
      }
      if (isOn('scr-pick')) this.cards();
    } finally { if (my === this.pickN) { this.picking = null; $('#connecting').hidden = true; } }
  },
  connShow(k, id) {
    UI.text($('#connS'), id || ''); UI.text($('#connT'), tr(k === 'timer' ? 'Подключаюсь к таймеру' : 'Подключаюсь к пульту'));
    this.connK = k; $('#connecting').hidden = false;
  },
  connStop() { ++this.pickN; this.picking = null; clearTimeout(this.demoT); $('#connecting').hidden = true; if (MODE === 'real' && this.connK) this.L[this.connK].close(); this.cards(); },
  openKind(k) { if (k === 'pult') this.openPHub(); else this.openTimer(); },
  // ---- окно «Настройки»: язык, вид, Bluetooth, версия
  setRender() {
    $$('#sh-set [data-lang]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.lang === UI.pref.lang));
    $$('#sh-set [data-look]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.look === UI.pref.look));
    UI.text($('#lookNow'), UI.pref.look === 'auto' ? tr(UI.day() ? 'сейчас день' : 'сейчас ночь') : '');
    $$('#sh-set [data-dev]').forEach((e) => { const d = ND.devInfo(e.dataset.dev); UI.text(e.querySelector('small'), d[0]); UI.text(e.lastElementChild, d[1]); e.lastElementChild.className = 'st ' + d[2]; });
    UI.text($('#appVer'), tr('версия {n}', { n: BUILD }));
  },
  // ---- меню пульта
  openPHub() { show('scr-phub'); this.renderPHub(); F1B3D.stage.show($('#scr-phub .hero'), 'pult', 'hero'); },
  renderPHub() {
    const { st, j, id, has, ago } = this.view('pult'), T = UI.text, el = $('#phState'), on = st === 'on';
    T($('#phChipN'), id || tr('номер не добавлен'));
    let big, sub, c = '';
    if (st === 'off') { big = 'Не подключён'; sub = tr('Вернись назад и подключи пульт'); }
    else if (!has) { big = 'Подключаюсь'; sub = ''; }
    else if (!on) { big = 'Нет связи'; c = 'rd'; sub = tr('Последние данные {a} назад', { a: age(ago).join(' ') }); }
    else if (!j.lora) { big = 'Таймер не слышно'; c = 'wn'; sub = tr('Включи таймер или подними пульт выше'); }
    else { big = null; c = 'gr'; sub = tr('Таймер: {s}, сигнал {n} дБм', { s: tr(ST_NAME[j.st] || '—').toLowerCase(), n: comma(j.rssi, 0) }); }
    T(el, big ? tr(big) : tr('Слышит {id}', { id: j.tid || tr('таймер') })); el.className = 'state w thin ' + c; T($('#phSub'), sub);
    const h = j.myhdg, m = on ? '' : 'mut';
    UI.facts($('#phFacts'), [[j.bat ?? '—', j.bat != null ? '%' : '', tr(j.bat < 20 ? 'мало заряда' : 'батарея'), m || batC(j.bat)],
      h != null && h >= 0 ? [Math.round(h) + '°', dirName(h), tr('компас'), m || 'bl'] : ['—', '', tr('компас'), m],
      [j.psat ?? '—', j.psat != null ? tr('спутн.') : '', tr(j.pfx ? 'GPS есть' : 'GPS ищет'), m || (j.pfx ? 'bl' : 'wn')]]);
  },

  // ---------------- события связи
  onState(k) {
    const l = this.L[k];
    if (l.state === 'connecting') { if (isOn('scr-pick') && this.picking === k) this.connShow(k, l.short); } else if (this.picking === k) $('#connecting').hidden = true;
    if (l.state === 'on') l.told = false;
    if (l.state === 'lost' && !l.told && (l.told = true) && !(k === 'timer' && window.ND && ND.any())) toast(tr(k === 'timer' ? 'Таймер: связь потеряна' : 'Пульт: связь потеряна'));   // на экранах программы и серво это уже написано
    if (isOn('scr-pick')) this.cards();
    if (isOn('scr-timer')) this.renderTimer();
    if (isOn('scr-phub')) this.renderPHub();
    if (k === 'timer' && isOn('scr-flights')) dlCard();
  },
  onData(k, j) {
    if (!this.L[k].pairAsked && j.id !== undefined) { this.L[k].pairAsked = true; setTimeout(() => this.pairCmd(k, 'pair'), 700); }
    if (k === 'timer' && !this.L.timer.progAsked) { this.L.timer.progAsked = true; setTimeout(() => this.progRead().catch(() => {}).then(() => dlCard()), 300); }   // программа, потом список полётов
    if (isOn('scr-pick')) this.card(k);
    if (k === 'timer' && isOn('scr-timer')) this.renderTimer();
    if (k === 'pult' && isOn('scr-phub')) this.renderPHub();
    if (this.src().kind === k) this.trackPoint(j);
  },

  // ---------------- трек модели (копится, пока подключены)
  phaseOf(j) {
    if (j.st === 4) return j.fly < 60 && this.vs > 0.4 ? 'climb' : 'glide';
    if (j.st === 5) return 'dt';
    if (j.st === 6) return 'landed';
    return 'ground';
  },
  trackPoint(j) {
    const now = Date.now() / 1000;
    if (j.balt != null) {                                   // вертикальная скорость по барометру
      if (this.pAlt != null && now - this.pT > 0.3) { const v = (j.balt - this.pAlt) / (now - this.pT); this.vs = this.vs * 0.6 + v * 0.4; }
      if (now - this.pT > 0.3) { this.pAlt = j.balt; this.pT = now; }
    }
    const st = j.st ?? -1;
    if (st >= 0 && st <= 3 && this.lastSt >= 4) this.clearTrack();   // новый полёт - старый трек убрать
    const gps = j.lat && j.lon && j.fix >= 2;               // fix: 0 нет, 2 - 2D, 3 - 3D
    if (gps) { this.model = [j.lat, j.lon]; this.modelAt = Date.now(); }
    if (gps && st === 4 && this.lastSt !== 4 && !this.start) this.start = this.model.slice();
    if (gps && st === 5 && this.lastSt !== 5) this.dtLL = this.model.slice();
    this.lastSt = st;
    if (!gps || st < 4) return;
    const last = this.pts[this.pts.length - 1];
    if (last && distM([last.lat, last.lon], this.model) < 1 && now - last.rt < 2) return;
    // t - секунды от старта полёта (как в записи таймера), rt - время телефона
    const p = { t: last ? last.t + (now - last.rt) : (j.fly || 0), rt: now, lat: j.lat, lon: j.lon, alt: j.balt || 0, hdg: j.hdg || 0, vs: this.vs, phase: this.phaseOf(j),
      gpsAlt: j.alt, spd: j.spd, pitch: j.pi, roll: j.ro, sats: j.sat, pos: j.pos, batPct: j.tbat >= 0 ? j.tbat : undefined };   // v24: всё для карточки точки в 3D
    this.pts.push(p);
    if (st === 5 && this.dtT == null) this.dtT = p.t;
    if (this.mapReady) this.drawPoint(p, last);
  },
  clearTrack() {
    this.pts = []; this.start = null; this.dtLL = null; this.dtT = null;
    if (!this.mapReady) return;
    for (const k of ['climb', 'glide', 'dt']) { tracks[k].line.setLatLngs([]); tracks[k].halo.setLatLngs([]); }
  },
  drawPoint(p, prev) {
    const k = p.phase === 'landed' ? 'dt' : p.phase === 'ground' ? 'glide' : p.phase;
    if (prev && prev.phase !== p.phase) { tracks[k].line.addLatLng([prev.lat, prev.lon]); tracks[k].halo.addLatLng([prev.lat, prev.lon]); }
    tracks[k].line.addLatLng([p.lat, p.lon]); tracks[k].halo.addLatLng([p.lat, p.lon]);
  },

  // ---------------- карта
  openMap() {
    GEO.start();
    openPult();
    if (!this.mapReady) {
      this.mapReady = true;
      for (const m of [mk.start, mk.dt, mk.model, mk.me, mk.pult, lineLbl]) if (map.hasLayer(m)) map.removeLayer(m);
      line.setLatLngs([]);
      let prev = null; this.pts.forEach((p) => { this.drawPoint(p, prev); prev = p; });
      const c = this.model || GEO.pos;
      if (c) map.setView(c, 17); else map.setView(ARMENIA, 8);
      setFollow(true);
    }
  },
  // Сообщения на карте: почему не видно модель или меня (простыми словами)
  msgs(lk, j, pj, timerHeard, me, m) {
    const L = [], fix = j.lat && j.lon && j.fix >= 2, was = lk.rx ? age((Date.now() - lk.rx) / 1000).join(' ') : '';
    if (lk.state === 'off') L.push(['plug', 'rd', tr('Не подключено'), tr('Подключи пульт на первом экране')]);
    else if (lk.state !== 'on') L.push(['plug', 'rd', tr('Связь потеряна, подключаюсь'), was && tr('Последние данные {a} назад', { a: was })]);
    else if (!lk.fresh) L.push(['wait', 'wn', tr('Жду данные'), '']);
    else if (lk.kind === 'pult' && !pj.lora) L.push(['plug', 'wn', tr('Пульт не слышит таймер'), tr('Включи таймер или подними пульт выше')]);
    else if (timerHeard && !fix) L.push(['warn', 'wn', tr('GPS модели ищет место'), m && this.modelAt ? tr('Показано последнее место, {a} назад', { a: age((Date.now() - this.modelAt) / 1000).join(' ') }) : tr('Спутников {n}. Места модели ещё нет', { n: j.sat || 0 })]);
    if (!me) L.push(GEO.err === 'denied' ? ['warn', 'rd', tr('Телефону не разрешено место'), tr('Настройки iPhone, Конфиденциальность, Службы геолокации, Bluefy: «При использовании» и точное место. Потом обнови страницу')]
      : ['warn', 'wn', tr('Жду GPS телефона'), GEO.err && GEO.err !== 'wait' ? GEO.err : tr('Если долго, проверь, что Bluefy разрешено место')]);
    // пульт включён на карте, а его GPS ещё не нашёл место - говорю, почему пульта не видно
    const noP = VIS.pult && lk.kind === 'pult' && lk.fresh && !pj.pfx && !$('#scr-pult').classList.contains('mode3d');   // в 3D пульта нет
    mapMsgs(L, noP && ['warn', 'wn', tr('GPS пульта ищет место'), tr('Спутников {n}. Пульта на карте ещё нет', { n: pj.psat || 0 })]);
  },
  firstFix() {                                              // первая точка GPS телефона - показать себя
    if (this.mapReady && !this.model) map.setView(GEO.pos, 17);
  },
  // включили кнопкой, а показать ещё нечего - сказать почему
  visWhy(k) {
    if (k === 'model' ? this.model : map.hasLayer(mk.pult)) return;
    const pj = this.L.pult.data || {};
    toast(k === 'model' ? tr('У модели ещё нет места по GPS') : tr('У пульта ещё нет места по GPS, спутников {n}', { n: pj.psat || 0 }));
  },
  render() {
    const lk = this.src(), j = lk.data || {}, me = GEO.pos, m = this.model;
    const pj = this.L.pult.data || {}, tj = this.L.timer.data || {}, timerHeard = lk.kind === 'timer' || !!pj.lora;
    layerOn(mk.me, !!me);
    if (me) {
      mk.me.setLatLng(me);
      const el = mk.me.getElement(), h = GEO.heading();
      if (el) { const c = el.querySelector('.mk-cone'); c.classList.toggle('none', h == null); if (h != null) c.style.transform = `rotate(${h}deg)`; }
    }
    layerOn(mk.model, !!m && VIS.model); if (m) modelMark(m, j.hdg || 0, j.st === 6);
    // пульт: по своему GPS (пока у GPS пульта нет места - не рисую)
    const pp = this.L.pult.state !== 'off' && pj.pfx && pj.pla ? [pj.pla, pj.plo] : null;
    layerOn(mk.pult, !!pp && VIS.pult); if (pp) mk.pult.setLatLng(pp);
    UI.text($('#visSubP'), pp ? tr('по GPS пульта') : this.L.pult.state === 'off' ? tr('пульт не подключён') : tr('GPS пульта ищет, спутников {n}', { n: pj.psat || 0 }));
    UI.text($('#visSubM'), m ? tr('по GPS таймера') : tr('места ещё нет'));
    layerOn(mk.start, !!this.start); if (this.start) mk.start.setLatLng(this.start);
    layerOn(mk.dt, !!this.dtLL); if (this.dtLL) mk.dt.setLatLng(this.dtLL);
    const d = me && m ? distM(me, m) : null, b = d != null ? bearing(me, m) : null;
    lineTo(me, m, d);

    const st = timerHeard ? (j.st ?? -1) : -1, phase = st < 0 ? 'ground' : this.phaseOf(j), fly = j.fly || 0, dt = j.dt || 0, air = timerHeard && j.balt != null;
    const since = lk.rx ? (Date.now() - lk.rx) / 1000 : null, old = lk.kind === 'pult' ? (since == null || j.age == null ? null : j.age + (lk.fresh ? 0 : since)) : since;
    const bt = this.L.timer.state !== 'off' && tj.bat != null ? tj.bat : pj.lora && pj.tbat >= 0 ? pj.tbat : null;
    mapView({ phase, state: st >= 0 ? tr(st === 4 ? PHASE[phase].t : ST_NAME[st] || '—') : lk.kind === 'pult' && lk.fresh ? tr('Не слышно') : tr('Нет данных'), fly,
      dt: st === 4 && dt ? tr('до DT {t}', { t: fmtTime(dt - fly) }) : st === 5 ? tr('DT сработал') : dt ? 'DT ' + fmtTime(dt) : '', pct: dt ? fly / dt * 100 : 0, red: st >= 5,
      d, b, near: d != null && d < 15, h: GEO.heading(), why: !m ? tr('У модели ещё нет места по GPS') : !me ? tr(GEO.err === 'denied' ? 'Телефону не разрешено место' : 'Жду GPS телефона') : '',
      alt: air ? j.balt : null, vs: air ? this.vs : null, start: this.start && m ? distM(this.start, m) : null, age: old, old: old > 10,
      coord: m ? `${m[0].toFixed(6)}, ${m[1].toFixed(6)}` : '', gps: j.fix == null ? '—' : j.fix >= 2 ? tr(j.fix >= 3 ? '3D, {n} спутн.' : '2D, {n} спутн.', { n: j.sat || 0 }) : tr('ищет, {n} спутн.', { n: j.sat || 0 }),
      hdg: j.hdg != null ? `${Math.round(j.hdg)}°, ${dirName(j.hdg)}` : '—', rssi: j.lora ? j.rssi : null, lora: j.lora ? `${comma(j.rssi, 0)} ${tr('дБм')}` : lk.kind === 'timer' ? tr('пульт не слышно') : tr('нет связи'),
      bp: this.L.pult.state !== 'off' ? pj.bat : null, bt });
    this.msgs(lk, j, pj, timerHeard, me, m);
    if (V3.on) V3.update();
    const tgt = m || me; if (S.follow && tgt) followTo(tgt);     // следить: модель в середине (если её нет - я)
  },

  // ---------------- меню таймера
  openTimer() { show('scr-timer'); this.renderTimer(); F1B3D.stage.show($('#scr-timer .hero'), 'timer', 'hero'); },
  renderTimer() {
    const { st, j, id, has, ago } = this.view('timer'), T = UI.text, on = st === 'on', el = $('#tState'), fly = on && j.st === 4;
    T($('#tChipN'), id || tr('номер не добавлен'));
    let big, sub, c = '';
    const dt = fmtTime(j.dt || 0);
    if (st === 'off') { big = tr('Не подключён'); c = 'w'; sub = this.L.pult.data && this.L.pult.data.lora ? tr('Пульт слышит таймер по радио') : tr('Вернись назад и подключи таймер'); }
    else if (!has) { big = tr('Подключаюсь'); c = 'w'; sub = ''; }
    else if (!on) { big = tr('Нет связи'); c = 'rd'; sub = tr('Последние данные {a} назад', { a: age(ago).join(' ') }); }
    else {
      big = fly ? fmtTime(j.fly) : tr(ST_NAME[j.st] || '—'); c = (fly ? 'num ' : '') + (fly ? (this.phaseOf(j) === 'climb' ? 'ye' : 'gr') : ['', 'gr', 'gr', 'gr', '', 'rd', 'bl'][j.st] || '');
      sub = fly ? tr('В полёте, до DT осталось {t}', { t: fmtTime(j.dt - j.fly) }) : j.st === 5 ? tr('DT сработал. В воздухе {t}', { t: fmtTime(j.fly) }) : j.st === 6 ? tr('В воздухе {t}', { t: fmtTime(j.fly) })
        : tr(j.pos === 0 ? 'Серво закрыто. DT {t}' : j.pos === 7 ? 'Серво открыто. DT {t}' : 'Серво на команде {n}. DT {t}', { n: j.pos ?? '—', t: dt });
    }
    T(el, big); el.className = 'state thin ' + c; T($('#tSub'), sub);
    const m = on ? '' : 'mut';
    UI.facts($('#tFacts'), [[j.bat ?? '—', j.bat != null ? '%' : '', tr(j.bat < 20 ? 'мало заряда' : 'батарея'), m || batC(j.bat)],
      [has ? j.sat || 0 : '—', has ? tr('спутн.') : '', has ? (j.fix >= 2 ? (j.fix >= 3 ? 'GPS 3D' : 'GPS 2D') : tr('GPS ищет')) : 'GPS', m || (j.fix >= 2 ? 'bl' : 'wn')],
      [j.lora ? comma(j.rssi, 0) : '—', j.lora ? tr('дБм') : '', tr(j.lora || !has ? 'пульт' : 'нет пульта'), m || (j.lora ? 'vi' : '')]]);
    const S3 = F1B3D.stage, spin = fly && this.phaseOf(j) === 'climb'; if (S3.spin !== spin) { S3.spin = spin; S3.wake(); }   // в наборе винт в меню крутится
    T($('#tmDt'), 'DT ' + fmtTime(INTIMER.steps[LAST].t / 100));
    const n = MODE === 'real' ? DL.list.length : +demoNew(); T($('#tmFl'), n ? tr('новых: {n}', { n }) : '');
  },
  // ---- КОМПАС И ГОРИЗОНТ: экран scr-cal, для таймера и для пульта. Три шага по очереди:
  //   0 калибровка: "cal" - плата сама считает, пока её крутят (cal = %, cmsg - итог);
  //   1 сверить: "north N" - телефон над платой (над моделью) - плата подгоняет свой север;
  //   2 горизонт (только таймер): "level 1" - модель ровно, "level 2" - нос поднят, "level 0" - сброс.
  calK: 'timer', calStep: 0, calRun: false, calEnd: '', calWait: 0, sync: null, hz: '', calDo: null,
  calOpen(k) {
    Object.assign(this, { calK: k, calRun: false, calEnd: '', calWait: 0, sync: null, hz: '' });
    const t = k === 'timer';
    UI.html($('#cStage .pic'), UI.DRAW[t ? 'model' : 'pult']); $('[data-step="2"]').hidden = !t;
    show('scr-cal'); this.calGoto(0);
  },
  calClose() { sureReset(); F1B3D.stage.hide(); this.openKind(this.calK); },
  calGoto(n) {
    this.calStep = n; sureReset();
    $$('[data-step]').forEach((b) => b.setAttribute('aria-pressed', +b.dataset.step === n)); $$('[data-step-body]').forEach((b) => b.classList.toggle('on', +b.dataset.stepBody === n));
    F1B3D.stage.show($('#cStage'), this.calK, ['spin', 'align', 'hz'][n]); $('#cStage').dataset.mode = n;
    this.calShow();
  },
  calShow() {
    const k = this.calK, t = k === 'timer', { st, j, id, has } = this.view(k), on = st === 'on' && has, T = UI.text, deg = (v) => (v != null && v >= 0 ? Math.round(v) + '°' : '—');
    T($('#cTitle'), tr(t ? 'Компас таймера' : 'Компас пульта')); T($('#cSub'), id || ''); T($('#cBdN'), tr(t ? 'таймер' : 'пульт'));
    const put = (el, txt, c) => { T(el, txt); el.className = 'say ' + (c || ''); };
    const btn = (txt, main, f) => { const b = $('#cBtn'); T(b, txt); b.classList.toggle('main', main); this.calDo = f; };
    const dis = [tr(t ? 'Таймер не подключён' : 'Пульт не подключён'), 'wn'];
    $('#hzReset').hidden = !(this.calStep === 2 && on && j.hok);
    const conn = () => btn(st === 'off' ? tr('Подключить') : tr('Подключаюсь'), st === 'off', () => this.pickCard(k, false, true));
    if (this.calStep === 0) {
      const now = Date.now(), run = on && j.cal >= 0;
      if (run) { this.calRun = true; this.calWait = 0; } else if (on && this.calRun) { this.calRun = false; if (this.calEnd !== 'stop') this.calEnd = j.cq >= 1.5 ? 'ok' : 'bad'; }
      const go = run || now < this.calWait;                       // «Начать» нажато, плата ещё не ответила цифрами
      F1B3D.stage.run = go; F1B3D.stage.wake();
      const p = run ? j.cal : go ? 0 : on && (this.calEnd === 'ok' || (!this.calEnd && j.cok)) ? 100 : 0;
      T($('#cPct'), p); $('#cBar').style.width = p + '%';
      if (!on) put($('#cMsg1'), ...dis);
      else if (j.cal == null) put($('#cMsg1'), tr('Прошивка платы старая, калибровки в ней нет'), 'wn');
      else if (go) put($('#cMsg1'), tr(t ? 'Медленно крути модель во все стороны' : 'Медленно крути пульт во все стороны'));
      else if (this.calEnd === 'ok') put($('#cMsg1'), tr('Готово. Компас откалиброван'), 'gr');
      else if (this.calEnd === 'bad') put($('#cMsg1'), tr('Не получилось: {e}', { e: UI.why(j.cmsg || '') }), 'rd');
      else put($('#cMsg1'), tr(j.cok ? 'Калибровка уже есть.\nПовтори её, если компас врёт' : 'Компас ещё не откалиброван.\nОтойди от машины и железа'));
      if (!on) conn(); else if (go) btn(tr('Остановить'), false, () => this.calGo(true)); else if (this.calEnd === 'ok') btn(tr('Дальше: сверить с телефоном'), true, () => this.calGoto(1));
      else btn(tr(this.calEnd === 'bad' ? 'Начать заново' : 'Начать'), true, () => this.calGo(false));
    } else if (this.calStep === 1) {
      const ph = MODE === 'real' ? GEO.hdg : 208, bd = on ? j.myhdg ?? j.hdg : null, y = this.sync;
      T($('#cPh'), deg(ph)); T($('#cBd'), deg(bd)); $('#cBd').classList.toggle('gr', !!(y && y.ok));
      if (!on) put($('#cMsg2'), ...dis);
      else if (y) put($('#cMsg2'), y.t, y.ok ? 'gr' : 'rd');
      else if (j.cn) put($('#cMsg2'), tr('Рядом железо. Отойди от машины и металла'), 'wn');
      else put($('#cMsg2'), tr(t ? 'Встань сзади, у хвоста.\nНаправь телефон верхом к носу' : 'Держи телефон рядом с пультом,\nверхом в ту же сторону'));
      if (!on) conn(); else if (y && y.ok && t) btn(tr('Дальше: горизонт'), true, () => this.calGoto(2)); else btn(tr(y ? 'Сверить ещё раз' : 'Сверить'), !(y && y.ok), () => this.calSync());
    } else {
      const ok = on && j.pi != null, sg = (v) => (ok ? (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(Math.round(v)) + '°' : '—');
      T($('#hzP'), sg(j.pi)); T($('#hzR'), sg(j.ro));
      F1B3D.stage.pitch = ok ? j.pi : 0; F1B3D.stage.roll = ok ? j.ro : 0;
      if (!on) put($('#hzTxt'), ...dis); else if (!ok) put($('#hzTxt'), tr('Прошивка таймера старая, горизонта в ней нет'), 'wn');
      else if (this.hz && !j.hs1) put($('#hzTxt'), this.hz === 'ok' ? tr('Готово. Горизонт запомнен') : this.hz, this.hz === 'ok' ? 'gr' : 'rd');
      else put($('#hzTxt'), tr(j.hs1 ? 'Подними нос на 20–40° и держи' : 'Поставь модель ровно,\nкак в горизонтальном полёте'));
      if (!on) conn(); else btn(tr(j.hs1 ? 'Нос поднят, запомнить' : 'Стоит ровно, запомнить'), !(this.hz === 'ok' && !j.hs1), () => this.hzGo(j.hs1 ? 2 : 1));
    }
  },
  async hzGo(n) {
    try { const { r } = await this.ask('timer', 'level ' + n); this.hz = /^level ok/.test(r) ? (n === 2 ? 'ok' : '') : UI.why(r.replace(/^level no:?\s*/, '')); }
    catch (e) { this.hz = tr('Не получилось: {e}', { e: UI.why(e.message) }); }
    this.calShow();
  },
  async calGo(stop) {
    this.calEnd = stop ? 'stop' : ''; this.calWait = stop ? 0 : Date.now() + 3000; this.sync = null; this.calShow();
    try { const { r } = await this.ask(this.calK, stop ? 'cal stop' : 'cal'); if (/^cal no/.test(r)) { this.calWait = 0; toast(UI.why(r.replace(/^cal no:?\s*/, ''))); } }
    catch (e) { this.calWait = 0; toast(tr('Не получилось: {e}', { e: UI.why(e.message) })); }
  },
  async calSync() {
    if (MODE === 'real' && !GEO.cOn && !MOCK) { await GEO.compass(); await new Promise((r) => setTimeout(r, 900)); }
    const h = MODE === 'real' ? GEO.hdg : 208;
    if (h == null) { toast(tr('Компас телефона не отвечает')); return; }
    const want = Math.round(h) % 360;
    try { const { r } = await this.ask(this.calK, 'north ' + want), ok = /^north ok/.test(r); this.sync = { ok, t: ok ? tr('Готово. Сходится с телефоном') : UI.why(r.replace(/^north no:?\s*/, '')) }; }
    catch (e) { this.sync = { ok: false, t: tr('Не получилось: {e}', { e: UI.why(e.message) }) }; }
    this.calShow();
  },
  // место телефона -> пульту ("me lat,lon"): у пульта-стенда своего GPS нет,
  // а стрелка на модель нужна. Только по Bluetooth к своему пульту.
  sendMe() {
    const l = this.L.pult;
    if (MODE !== 'real' || l.state !== 'on' || !GEO.pos || l.busyMe) return;
    l.busyMe = true;
    l.send(`me ${GEO.pos[0].toFixed(6)},${GEO.pos[1].toFixed(6)}`).catch(() => {}).finally(() => { l.busyMe = false; });
  },
  // ---- СЕРВО ВЖИВУЮ: экран "Серво" -> таймер ("srv N", только на земле - решает таймер)
  srv: { want: -1, sent: -1, busy: false, at: 0, on: false, no: false },
  servoTo(u) {
    const v = this.srv, l = this.L.timer;
    if (l.state !== 'on') { v.on = false; return; }
    v.want = Math.max(0, Math.min(900, Math.round(u)));
    if (v.busy) return;
    if (v.want === v.sent && performance.now() - v.at < 1500) return;   // раз в 1.5 с - "я тут" (иначе таймер через 4 с вернёт серво)
    v.busy = true; v.sent = v.want; v.at = performance.now();
    l.fast('srv ' + v.sent).catch(() => { v.sent = -1; }).finally(() => { v.busy = false; });
  },
  servoEnd() {
    const v = this.srv;
    if (v.sent < 0) return;
    v.sent = -1; v.want = -1; v.on = false; v.no = false;
    if (this.L.timer.state === 'on') this.L.timer.fast('srv end').catch(() => {});
  },
  onSrv(kind, r) {
    const v = this.srv;
    if (r === 'srv on') { v.on = true; v.no = false; }
    else if (r === 'srv end') v.on = false;
    else if (r === 'srv no') {  v.no = true; v.on = false; }
    renderSync();
  },
  // ---- ПРОГРАММА: текст для таймера и обратно (формат - progToText в Timer_v16/timer.ino)
  //   "t1..t7;u1..u9;sound,rb,blinker" - 7 команд (7 = DT); u8, u9 - старые, таймер их не использует (Timer_v19);
  //   положения в градусах 0..180, 0 = команда выключена.
  progText(P) {
    const S = P.steps;
    return S.map((s) => Math.round(s.t)).join(',') + ';' + S.map((s, i) => (s.on || i === LAST ? Math.round(s.u) : 0)).concat([P.prep, P.ready]).join(',') + ';' + [P.sound, P.rb, P.blinker].map((x) => (x ? 1 : 0)).join(',');
  },
  progParse(r) {
    if (!r.startsWith('p ')) throw new Error(tr('таймер ответил «{r}», нужна новая прошивка', { r }));
    const g = r.slice(2).split(';'), t = g[0].split(',').map(Number), u = g[1].split(',').map(Number), f = (g[2] || '1,0,0').split(',').map(Number);
    if (t.length !== 7 || u.length !== 9) throw new Error(tr('в таймере старая прошивка, нужна новая'));
    const old = typeof PROG !== 'undefined' ? PROG.steps : [];
    return {
      steps: t.map((x, i) => ({ t: x, u: u[i] || (old[i] ? old[i].u : 90), on: i === LAST || u[i] > 0 })),
      prep: u[7], ready: u[8], sound: !!f[0], rb: !!f[1], blinker: !!f[2],
    };
  },
  async progRead() {                                         // прочитать из таймера; INTIMER - что в таймере
    const { r } = await this.L.timer.send('pget');
    const p = this.progParse(r);
    INTIMER = clone({ ...PROG, ...p }); save('f1b.intimer3', INTIMER);   // своя копия: правки на экране не должны менять «что в таймере»
    renderSync();
    return p;
  },
  async cmd(c, ok) {                                         // «Пискнуть» и «Проверить связь»: ответ - строкой над кнопками
    const el = $('#tReply'); UI.text(el, tr('Жду ответ'));
    try { const { r, ms } = await this.ask('timer', c); UI.text(el, ok(r, ms)); }
    catch (e) { UI.text(el, tr('Не получилось: {e}', { e: UI.why(e.message) })); }
    clearTimeout(this.repT); this.repT = setTimeout(() => UI.text(el, ''), 5000);
  },
};
const batC = (b) => (b < 20 ? 'rd' : b <= 40 ? 'wn' : b == null ? '' : 'gr');

// ============================================================================
//  ПРИДУМАННЫЕ ПЛАТЫ ДЛЯ ПРОВЕРКИ НА КОМПЬЮТЕРЕ (?mock=1)
//  Строки JSON как у настоящих плат; уведомление режется до 182 байт, как на iPhone.
// ============================================================================
window.LIVE = LIVE; window.GEO = GEO;                                    // наружу - для app.js и view3d.js

function mockDevice(kind, want) {
  const ev = {}, on = (n, f) => { (ev[n] = ev[n] || []).push(f); };
  const fire = (n, e) => (ev[n] || []).forEach((f) => f(e));
  const t0 = Date.now();
  const json = () => {
    const t = (Date.now() - t0) / 1000 * 5 - 15, s = sampleAt(t);
    const st = t < 0 ? 3 : s.phase === 'climb' || s.phase === 'glide' ? 4 : s.phase === 'dt' ? 5 : 6;
    const base = { id: window.mockWrongId || want || (kind === 'timer' ? '0T000' : '0P000'), dev: kind === 'timer' ? 'T' : 'P', fw: kind === 'timer' ? 'Timer_v8' : 'Pult_v2', up: Math.round((Date.now() - t0) / 1000), bat: kind === 'timer' ? 84 : 100, lora: 1, rssi: -40 };
    if (/nogps/.test(location.search)) return JSON.stringify({ ...base, st: 0, fly: 0, dt: 181, pos: 7, tbat: 84, fix: 0, sat: 3, lat: 0, lon: 0, alt: 0, balt: 0.4, hdg: 205, ...(kind === 'pult' ? { age: 0.4 } : {}) });
    const hz = kind === 'timer' ? { pi: (window.mockHz || {}).pi ?? 2, ro: (window.mockHz || {}).ro ?? -3, hok: (window.mockHz || {}).ok ? 1 : 0, hs1: (window.mockHz || {}).s1 ? 1 : 0 }
      : { spd: +(s.spd || 0).toFixed(1), pi: Math.round(s.pitch || 0), ro: Math.round(s.roll || 0) };   // пульт: модель (Pult_v24)
    return JSON.stringify({ ...base, ...hz, st, fly: Math.max(0, Math.round(Math.min(t, FLIGHT.land))), dt: 181, pos: 7, tbat: 84, fix: 3, sat: 9,
      lat: +s.lat.toFixed(6), lon: +s.lon.toFixed(6), alt: +(s.alt + 300).toFixed(1), balt: +s.alt.toFixed(1), hdg: Math.round(s.hdg), myhdg: (window.mockHdg || {})[kind] ?? (kind === 'pult' ? 312 : 267), ...((c) => (c ? (Date.now() - c.at < 6000 ? { cal: Math.round((Date.now() - c.at) / 60), cok: 1, cq: 3.1, cmsg: 'крути плату во все стороны' } : { cal: -1, cok: 1, cq: 3.1, cmsg: 'готово, сохранено' }) : { cal: -1, cok: 1, cq: 3.1, cmsg: 'компас ещё не настроен' }))(window.mockCal), ...(kind === 'pult' ? { age: 0.4, tid: '0T000', psat: window.mockPultGps ? 8 : 3, ...(window.mockPultGps ? { pfx: 1, pla: +(s.lat - 0.0006).toFixed(6), plo: +(s.lon - 0.0004).toFixed(6) } : {}) } : {}) });
  };
  const dv = (s) => new DataView(enc.encode(s).buffer);
  let binCache = null;
  const mockBin = () => {
    if (binCache) return binCache;
    const P = FLIGHT.pts.filter((p, i) => i % 2 === 0), N = P.length, b = new ArrayBuffer(32 + 52 * N), v = new DataView(b);
    'F1BLOG01'.split('').forEach((c, i) => v.setUint8(i, c.charCodeAt(0)));
    v.setUint16(8, 52, true); v.setUint16(10, 2, true);
    [11, 42, 5, 20, 12, 26].forEach((x, i) => v.setUint8(12 + i, x)); v.setUint16(18, 181, true); v.setUint32(20, 7, true);
    P.forEach((p, i) => {
      const o = 32 + 52 * i, st = p.phase === 'landed' ? 6 : p.phase === 'dt' ? 5 : 4;
      v.setUint32(o, Math.round(p.t * 1000), true); v.setInt32(o + 4, Math.round(p.lat * 1e7), true); v.setInt32(o + 8, Math.round(p.lon * 1e7), true);
      v.setInt32(o + 12, Math.round((p.alt + 300) * 100), true); v.setInt32(o + 16, Math.round(p.alt * 100), true);
      v.setUint16(o + 20, Math.round((p.spd || 0) * 100), true); v.setUint16(o + 22, Math.round(((p.hdg || 0) % 360) * 100), true); v.setUint16(o + 24, Math.round(((p.hdg || 0) % 360) * 100), true);
      v.setInt16(o + 26, Math.round((p.pitch || 0) * 100), true); v.setInt16(o + 28, Math.round((p.roll || 0) * 100), true);
      v.setUint8(o + 44, 3); v.setUint8(o + 45, 9); v.setUint8(o + 46, st); v.setUint8(o + 47, st >= 5 ? 7 : 1);
      v.setInt16(o + 48, Math.round((p.temp ?? 18) * 100), true); v.setUint16(o + 50, Math.round((p.bat ?? 3.9) * 1000), true);
    });
    return (binCache = new Uint8Array(b));
  };
  const ch = (u) => {
    const c = { addEventListener: (n, f) => on(u + n, f), startNotifications: async () => c, readValue: async () => dv(u === F1B_UUID.stat ? json() : '') };
    if (u === F1B_UUID.cmd) {
      let srvOn = false;
      const rep = (r) => setTimeout(() => fire(F1B_UUID.reply + 'characteristicvaluechanged', { target: { value: dv(r) } }), 40);
      c.writeValue = async (b) => {
        const cmd = dec.decode(b);
        if (window.mockOldFw) { dev.authed = true; if (cmd.startsWith('auth ')) return; }   // прошивка до v36 на пароль не отвечает
        if (cmd.startsWith('auth ')) {                   // как Timer_v36: пароль = номер платы
          const my = window.mockWrongId || want || (kind === 'timer' ? '0T000' : '0P000');
          dev.authed = cmd.slice(5) === my; (window.mockAuth = window.mockAuth || []).push(cmd);
          rep(dev.authed ? 'auth ok' : 'auth no: не тот номер'); return;
        }
        if (!dev.authed && !['ping', 'info', 'id'].includes(cmd)) { rep('auth no: нужен номер платы'); return; }
        if (cmd.startsWith('srv ')) {                    // как в Timer_v9: только на земле (для проверки - window.mockGround)
          window.mockSrv = cmd;
          if (cmd === 'srv end') { if (srvOn) rep('srv end'); srvOn = false; } else if (window.mockGround === false) rep('srv no'); else if (!srvOn) { srvOn = true; rep('srv on'); }
          return;
        }
        if (cmd.startsWith('pair')) {                    // как ident.ino
          const L = (window.mockPairs = window.mockPairs || { timer: [], pult: [], use: '' }), my = L[kind], a = cmd.slice(4).trim().toUpperCase();
          if (a.startsWith('ADD ')) { const id = a.slice(4); if (!my.includes(id)) my.push(id); if (kind === 'pult' && !L.use) L.use = id; }
          if (a.startsWith('DEL ')) { const id = a.slice(4); L[kind] = my.filter((x) => x !== id); if (L.use === id) L.use = L[kind][0] || ''; }
          if (a.startsWith('USE ')) L.use = a.slice(4);
          rep('pair ' + (L[kind].join(',') || '-') + (kind === 'pult' ? ';' + (L.use || '-') : ''));
          return;
        }
        if (cmd === 'pget') { rep('p ' + (window.mockProg || '20,450,3400,3500,3600,3700,18100;44,74,104,134,0,0,164,44,14;1,0,0')); return; }
        if (cmd.startsWith('pset ')) { window.mockProg = cmd.slice(5); rep(window.mockGround === false ? 'pset no: таймер не на земле' : 'pset ok'); return; }
        if (cmd === 'cal') { window.mockCal = { at: Date.now() }; rep('cal ok'); return; }
        if (cmd.startsWith('level ')) {                  // как Timer_v32
          const H = (window.mockHz = window.mockHz || {}), n = +cmd.slice(6);
          if (n === 0) { H.ok = false; H.s1 = false; rep('level ok'); }
          else if (n === 1) { H.s1 = true; rep('level ok'); }
          else if (!H.s1) rep('level no: сначала шаг 1 (модель ровно)');
          else { H.s1 = false; H.ok = true; rep('level ok'); }
          return;
        }
        if (cmd === 'flist' || cmd.startsWith('fget ')) {  // как Timer_v32: полёт в памяти таймера
          const B = mockBin();
          if (cmd === 'flist') { rep('flist 7:' + B.length); return; }
          const [, n, off] = cmd.split(' ').map(Number);
          if (n !== 7) { rep('fget no: нет полёта ' + n); return; }
          const part = B.subarray(off, off + 120);
          rep(`fget ${n} ${off} ` + btoa(String.fromCharCode(...part)));
          return;
        }
        if (cmd === 'cal stop') { window.mockCal = null; rep('cal stopped'); return; }
        if (cmd.startsWith('me ')) { rep('me ok'); return; }
        if (cmd.startsWith('north ')) { (window.mockHdg = window.mockHdg || {})[kind] = +cmd.slice(6); rep('north ok ' + cmd.slice(6)); return; }
        rep(cmd === 'ping' ? 'pong' : cmd === 'beep' ? 'beep ok' : 'unknown');
      };
      c.writeValueWithoutResponse = c.writeValue;
    }
    return c;
  };
  const dev = {
    name: 'F1B-' + (want || (kind === 'timer' ? '0T000' : '0P000')), addEventListener: on,
    gatt: {
      connected: false,
      connect: async () => {
        await new Promise((r) => setTimeout(r, 500));
        dev.gatt.connected = true;
        clearInterval(dev.tm);
        dev.tm = setInterval(() => fire(F1B_UUID.stat + 'characteristicvaluechanged', { target: { value: dv(json().slice(0, 182)) } }), 500);
        return { getPrimaryService: async () => ({ getCharacteristic: async (u) => ch(u) }) };
      },
      disconnect: () => { dev.gatt.connected = false; dev.authed = false; clearInterval(dev.tm); fire('gattserverdisconnected'); },
    },
  };
  return dev;
}

// ============================================================================
//  ЗАПУСК
// ============================================================================
(function liveStart() {
  const real = MODE === 'real', on = (id, f) => $(id).addEventListener('click', f);
  $('#modeTag').hidden = real; $('#openIds').hidden = !real; $('#demoBar').hidden = real;
  $('#modeBtn').dataset.i = real ? 'Демо-режим' : 'Выйти из демо'; UI.apply($('#modeBtn').parentElement);
  on('#modeBtn', () => { localStorage.setItem('f1b.mode', real ? 'demo' : 'real'); location.reload(); });
  on('#connX', () => LIVE.connStop());
  on('#tBeep', () => LIVE.cmd('beep', (r) => (r === 'beep ok' ? tr('Таймер пискнул') : tr('Ответ таймера: {r}', { r }))));
  on('#tPing', () => LIVE.cmd('ping', (r, ms) => (r === 'pong' ? tr('Связь есть, ответ за {ms} мс', { ms }) : tr('Ответ таймера: {r}', { r }))));
  // компас и горизонт
  on('#cBack', () => LIVE.calClose());
  $$('[data-step]').forEach((b) => b.addEventListener('click', () => LIVE.calGoto(+b.dataset.step)));
  on('#cBtn', () => LIVE.calDo && LIVE.calDo());
  on('#hzReset', (e) => { if (sure('hzreset', e.currentTarget)) LIVE.hzGo(0); });
  setInterval(() => { if (isOn('scr-cal')) LIVE.calShow(); }, 300);
  // настройки
  UI.onOpen.set = () => LIVE.setRender();
  $$('#sh-set [data-lang]').forEach((b) => b.addEventListener('click', () => UI.set('lang', b.dataset.lang)));
  $$('#sh-set [data-look]').forEach((b) => b.addEventListener('click', () => UI.set('look', b.dataset.look)));
  const all = () => { if (isOn('scr-pick')) LIVE.cards(); if (isOn('scr-timer')) LIVE.renderTimer(); if (isOn('scr-phub')) LIVE.renderPHub(); if (!$('#sh-set').hidden) LIVE.setRender(); };
  setInterval(all, 1000);
  UI.on(() => { all(); LIVE.sync = null; if (isOn('scr-cal')) LIVE.calShow(); });
  if (real) {
    setInterval(() => LIVE.sendMe(), 3000);
    on('#btAll', () => LIVE.pickCard(null, true)); on('#btAll2', () => LIVE.pickCard(null, true));
    on('#idAdd', () => LIVE.idAdd());
    $('#idIn').addEventListener('keydown', (e) => { if (e.key === 'Enter') LIVE.idAdd(); });
    on('#idChips', (e) => {
      const d = e.target.closest('[data-del]'), c = e.target.closest('[data-id]');
      if (d) { if (sure('iddel' + d.dataset.del, d)) { IDS.del(d.dataset.del); LIVE.cards(); } } else if (c) { IDS.select(c.dataset.id); LIVE.cards(); }
    });
    on('#pairBox', async (e) => {
      const a = e.target.closest('[data-padd]'), d = e.target.closest('[data-pdel]'), u = e.target.closest('[data-use]');
      if (a) { const [k, id] = a.dataset.padd.split(':'); LIVE.pairCmd(k, 'pair add ' + id); }
      else if (d) { const [k, id] = d.dataset.pdel.split(':'); if (sure('pdel' + d.dataset.pdel, d)) LIVE.pairCmd(k, 'pair del ' + id); }
      else if (u) LIVE.pairCmd('pult', 'pair use ' + u.dataset.use);
      else if (e.target.closest('#pairBoth')) { if (await LIVE.pairCmd('pult', 'pair add ' + LIVE.L.timer.idNow) && await LIVE.pairCmd('timer', 'pair add ' + LIVE.L.pult.idNow)) toast(tr('Таймер и пульт связаны')); }
    });
  }
  LIVE.cards();
})();
})();
