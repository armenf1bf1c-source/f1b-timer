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
const dirShortR = (h) => ['С', 'СВ', 'В', 'ЮВ', 'Ю', 'ЮЗ', 'З', 'СЗ'][Math.round(((h % 360) + 360) % 360 / 45) % 8];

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
const KIND = { timer: { t: 'Таймер', pre: 'F1B-Timer', ico: I.timer }, pult: { t: 'Пульт', pre: 'F1B-Pult', ico: I.pult } };

// ============================================================================
//  СВЯЗЬ С ОДНОЙ ПЛАТОЙ
// ============================================================================
class Link {
  constructor(kind) {
    this.kind = kind; this.dev = null; this.state = 'off'; this.data = null; this.rx = 0; this.n = 0;
    this.q = Promise.resolve(); this.want = false; this.wait = null; this.hooked = false;
    this.lastName = localStorage.getItem('f1b.name.' + kind) || '';
  }
  get name() { const id = (this.state !== 'off' && this.idNow) || IDS.sel(this.kind); return id ? '№ ' + id : (this.dev && this.dev.name) || 'номер не добавлен'; }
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
  async open() {
    this.set('connecting');
    const srv = await this.dev.gatt.connect();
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
    if (this.state !== 'connecting') throw new Error(LIVE.err || 'связь закрыта');   // пока ждали пароль, плату закрыли (не тот номер)
    this.set('on');
    this.readStat();
  }
  // Пароль платы = её номер (Timer_v36 / Pult_v25): без него плата не слушает команды.
  // Номер берётся из «Мои номера». После каждого подключения - заново.
  async auth() {
    let id = this.expect || this.idNow;
    if (!id) {                                       // открыли через «Показать все платы»: чей это номер
      try { id = JSON.parse(dec.decode(await this.cStat.readValue())).id || ''; } catch (e) { id = ''; }
      if (id && !IDS.list(this.kind).includes(id)) { this.close(); throw new Error('Добавь номер этой платы в «Мои номера»'); }
    }
    if (!id) return;                                 // номер в плату ещё не записан - пароля нет
    const r = await new Promise((res, rej) => {
      const to = setTimeout(() => { this.onAuth = null; res('auth ?'); }, 1500);   // старая прошивка пароля не знает
      this.onAuth = (x) => { clearTimeout(to); this.onAuth = null; res(x); };
      this.op(() => this.cCmd.writeValue(enc.encode('auth ' + id))).catch((e) => { clearTimeout(to); this.onAuth = null; rej(e); });
    });
    if (r.startsWith('auth no')) { this.close(); throw new Error('Не тот номер: плата не ' + id); }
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
      this.close(); LIVE.err = `Не тот номер: это ${j.id}, а нужна ${want}`; toast('Не тот номер: ' + j.id);
      if (!$('#scr-pick').classList.contains('active')) $('#' + (this.kind === 'pult' ? 'phBack' : 'tBack')).click();   // назад к выбору
      LIVE.cards();
      return;
    }
    if (this.state !== 'on') return;                         // до пароля данные не берём: программа и пары спрашиваются по первым данным
    if (j.id && ID_RE.test(j.id) && !IDS.list(this.kind).includes(j.id)) { IDS.add(j.id); LIVE.idsRender(); }   // запомнить номер
    if (j.id) { this.idNow = j.id; if (KNOWN[j.id] !== this.dev) knownRemember(this.dev, j.id); }   // в следующий раз - без списка
    this.data = j; this.rx = Date.now(); this.n++; LIVE.onData(this.kind, j);
  }
  op(f) { const p = this.q.then(f, f); this.q = p.catch(() => {}); return p; }   // по одной операции за раз
  // команда -> ответ (ping -> pong). Возвращает {r, ms}
  send(cmd) {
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
      try { await this.open(); toast(KIND[this.kind].t + ': связь восстановлена'); }
      catch (e) { if (!this.want) return; this.set('lost'); this.retry(); }   // закрыли сами (не тот номер) - не повторять
    }, 2000);
  }
  close() {
    this.want = false; clearTimeout(this.rt); this.set('off');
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
// ---- ЗНАКОМЫЕ ПЛАТЫ: после первого подключения телефон соединяется сам, без списка.
//      KNOWN[номер] = устройство; связь "устройство телефона -> номер" хранится в телефоне.
const KNOWN = {};
function knownRemember(dev, id) {
  if (!dev || !id) return;
  KNOWN[id] = dev;
  if (dev.id) localStorage.setItem('f1b.devid.' + dev.id, id);
}
function knownLoad() {                       // устройства, которые этот сайт уже видел (если браузер умеет)
  if (MOCK || !hasBt() || !navigator.bluetooth.getDevices) return;
  navigator.bluetooth.getDevices().then((list) => {
    for (const d of list) { const id = localStorage.getItem('f1b.devid.' + d.id); if (id && !KNOWN[id]) KNOWN[id] = d; }
  }).catch(() => {});
}
function btRequest(kind, all) {
  const id = kind && !all ? IDS.sel(kind) : '';
  if (MOCK) return Promise.resolve(mockDevice(kind || 'pult', id));
  if (id && KNOWN[id]) return Promise.resolve(KNOWN[id]);   // знакомая плата - сразу соединяться, без списка
  // по номеру - в списке телефона только моя плата. Номер плата передаёт как код сервиса
  // (iPhone запоминает старое имя платы, по имени F1B-0T000 не находил); имя - запасной путь.
  // запасной путь - только платы F1B (не все устройства вокруг)
  const opt = all ? { filters: [{ services: [F1B_UUID.svc] }, { namePrefix: 'F1B-' }], optionalServices: [F1B_UUID.svc] }
    : { filters: [{ services: [idUuid(id)] }, { name: 'F1B-' + id }], optionalServices: [F1B_UUID.svc, idUuid(id)] };
  return navigator.bluetooth.requestDevice(opt);
}
// таймер это или пульт: по имени, а если имени нет - спросить у самой платы (поле dev в STATUS)
async function btKind(dev, wanted) {
  const n = dev.name || '';
  if (n.startsWith('F1B-Timer') || /^F1B-\dT\d{3}$/.test(n)) return 'timer';
  if (n.startsWith('F1B-Pult') || /^F1B-\dP\d{3}$/.test(n)) return 'pult';
  const srv = await dev.gatt.connect();
  let svc;
  try { svc = await srv.getPrimaryService(F1B_UUID.svc); } catch (e) { try { dev.gatt.disconnect(); } catch (x) { /* пусто */ } throw new Error('это не таймер и не пульт F1B'); }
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
    if (!navigator.geolocation) { this.err = 'нет GPS в браузере'; return; }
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
        if (r !== 'granted') { if (!quiet) toast('Компас не разрешён'); return; }
      }
      const h = (e) => {
        if (e.webkitCompassHeading != null) this.hdg = e.webkitCompassHeading;
        else if (e.absolute && e.alpha != null) this.hdg = (360 - e.alpha) % 360;
      };
      window.addEventListener('deviceorientationabsolute', h, true);
      window.addEventListener('deviceorientation', h, true);
      this.cOn = true; if (!quiet) toast('Компас включён');
    } catch (e) { if (!quiet) toast('Компас недоступен'); }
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

  // ---------------- экран выбора
  cards() {
    $('#radar').classList.toggle('scan', !Object.values(this.L).some((l) => l.state === 'on'));
    const on = Object.values(this.L).filter((l) => l.state === 'on').length;
    $('#scanLabel').innerHTML = !hasBt() ? '<b style="color:var(--warn)">Этот браузер не умеет Bluetooth</b>'
      : on ? `Подключено: <b>${on}</b>` : '';
    $('#pickHint').innerHTML = !hasBt() ? 'На iPhone открой эту страницу в браузере <b>Bluefy</b>.<br>Пока можно посмотреть демо-режим.'
      : '';
    $('#rescan').style.display = 'none';
    for (const k of ['timer', 'pult']) this.card(k);
    this.idsRender();
    this.pairRender();
    this.diag();
  },
  // ---- мои номера (в телефоне)
  idsRender() {
    const ch = [...IDS.list('timer'), ...IDS.list('pult')].map((id) => {
      const k = IDS.kind(id), sel = IDS.sel(k) === id;
      return `<span class="id-chip ${sel ? 'sel' : ''}" data-id="${id}">${k === 'timer' ? 'Т' : 'П'} ${id}<button class="x" data-del="${id}" aria-label="Убрать ${id}">✕</button></span>`;
    }).join('');
    const t = ch || '<span class="id-empty">Номеров пока нет.</span>';
    if ($('#idChips').innerHTML !== t) $('#idChips').innerHTML = t;
  },
  idAdd() {
    const id = idNorm($('#idIn').value);
    if (!ID_RE.test(id)) { toast('Номер вида 0T000 (таймер) или 0P000 (пульт)'); return; }
    IDS.add(id); $('#idIn').value = ''; this.cards(); toast(`Добавлен ${IDS.kind(id) === 'timer' ? 'таймер' : 'пульт'} ${id}`);
  },
  // ---- пары: какие таймеры у пульта и какие пульты у таймера (хранится в самих платах)
  pairs: { timer: null, pult: null },
  pairParse(k, r) {
    if (!r.startsWith('pair ')) { if (r.startsWith('pair no')) toast(r.replace(/^pair no:?\s*/, '')); return; }
    const [a, u] = r.slice(5).split(';');
    this.pairs[k] = { list: a && a !== '-' ? a.split(',') : [], use: u && u !== '-' ? u : '' };
    this.pairRender();
  },
  async pairCmd(k, c) {
    try { const { r } = await this.L[k].send(c); if (r.startsWith('pair no')) toast(r.replace(/^pair no:?\s*/, '')); else this.pairParse(k, r); }
    catch (e) { toast('Не получилось: ' + e.message); }
  },
  pairRender() {
    const box = $('#pairBox'), parts = [];
    for (const k of ['pult', 'timer']) {
      const l = this.L[k], p = this.pairs[k];
      if (l.state !== 'on' || !p) continue;
      const other = k === 'pult' ? 'timer' : 'pult', me = l.idNow || '?';
      const chips = p.list.map((id) => `<span class="id-chip ${k === 'pult' && p.use === id ? 'sel' : ''}" ${k === 'pult' ? `data-use="${id}"` : ''}>${id}<button class="x" data-pdel="${k}:${id}" aria-label="Убрать ${id}">✕</button></span>`).join('');
      const adds = IDS.list(other).filter((id) => !p.list.includes(id)).map((id) => `<button class="id-chip add" data-padd="${k}:${id}">+ ${id}</button>`).join('');
      parts.push(`<div class="pair-t">${k === 'pult' ? `Пульт <b>${me}</b> — его таймеры` : `Таймер <b>${me}</b> — его пульты`}${k === 'pult' && p.list.length > 1 ? ' (жёлтый — на экране пульта и для DT; нажми, чтобы выбрать)' : ''}:</div>
        <div class="id-chips">${chips || `<span class="id-empty">пусто — ${k === 'pult' ? 'пульт принимает все таймеры' : 'таймер слушает все пульты'}</span>`}${adds}</div>`);
    }
    const lt = this.L.timer, lp = this.L.pult;
    if (lt.state === 'on' && lp.state === 'on' && lt.idNow && lp.idNow && this.pairs.pult && this.pairs.timer
      && !(this.pairs.pult.list.includes(lt.idNow) && this.pairs.timer.list.includes(lp.idNow)))
      parts.unshift(`<button class="chipbtn acc" id="pairBoth" style="align-self:flex-start">Связать ${lp.idNow} и ${lt.idNow}</button>`);
    const t = parts.length ? '<div class="id-h">Связь пульта и таймеров <small>чужие пакеты не принимаются, DT — только своему таймеру</small></div>' + parts.join('') : '';
    box.hidden = !t;
    if (box.innerHTML !== t) box.innerHTML = t;
  },
  // строка проверки Bluetooth внизу экрана выбора
  diag() {
    const ua = navigator.userAgent, br = /Bluefy/i.test(ua) ? 'Bluefy' : /CriOS/.test(ua) ? 'Chrome iPhone' : /iPhone|iPad/.test(ua) ? 'Safari' : 'браузер';
    let t = `Bluetooth в странице: <b>${hasBt() ? 'есть' : 'нет'}</b> · ${br}`;
    if (this.avail === false) t += ' · <b style="color:var(--warn)">Bluetooth выключен или Bluefy не разрешён</b> (Настройки iPhone → Bluefy → Bluetooth)';
    if (this.err) t += `<br><span style="color:var(--warn)">${this.err}</span>`;
    $('#btDiag').innerHTML = t;
    $('#btAll').style.display = hasBt() && this.showAll ? '' : 'none';   // только если плата по номеру не нашлась
    if (hasBt() && navigator.bluetooth.getAvailability && !this.availAsked) {
      this.availAsked = true;
      navigator.bluetooth.getAvailability().then((a) => { this.avail = a; this.diag(); }).catch(() => {});
    }
  },
  card(k) {
    const l = this.L[k], el = $(k === 'timer' ? '#devTimer' : '#devPult'), j = l.data || {};
    const cls = { off: '', connecting: 'wait', on: 'found', lost: 'lost' }[l.state];
    el.className = 'dev ' + cls;
    let s;
    if (l.state === 'on') {
      const bat = j.bat != null ? `<span class="i"><span class="batt"><i style="width:${j.bat}%"></i></span>${j.bat}%</span>` : '';
      const lora = `<span class="i"><span class="bars l${j.lora ? lvl(j.rssi) : 0}"><i></i><i></i><i></i><i></i></span>${j.lora ? 'LoRa ' + j.rssi + ' дБм' : 'LoRa нет'}</span>`;
      const st = k === 'timer' ? (ST_NAME[j.st] || '—') : (j.st != null && j.lora ? 'Таймер: ' + (ST_NAME[j.st] || '—') : 'Таймер не слышно');
      s = `${bat}${lora}<span class="i" style="color:var(--text)">${st}</span>`;
    } else if (l.state === 'connecting') s = 'подключаюсь…';
    else if (l.state === 'lost') s = '<span class="warn-t">связь потеряна — переподключаю…</span>';
    else s = 'не подключён';
    el.innerHTML = `<div class="dev-ico">${KIND[k].ico}</div>
      <div class="dev-mid"><div class="dev-t">${KIND[k].t}</div><div class="dev-n mono">${l.name}</div><div class="dev-s">${s}</div></div>
      <div class="dev-go">${I.go}</div>`;
  },
  async pickCard(k, all) {
    const l = k && this.L[k];
    if (l && (l.state === 'on' || l.state === 'lost')) { this.openKind(k); return; }
    if (l && l.state === 'connecting') return;
    if (!hasBt()) { toast('Bluetooth в странице нет — открой в Bluefy'); this.diag(); return; }
    let kind = k;
    if (k && !all && !IDS.sel(k)) {                          // номера ещё нет - сначала добавить
      toast(`Сначала добавь номер ${k === 'timer' ? 'таймера (0T…)' : 'пульта (0P…)'}`);
      $('#idIn').value = k === 'timer' ? '0T' : '0P'; $('#idIn').focus();
      return;
    }
    const usedKnown = !!(k && !all && KNOWN[IDS.sel(k)]);
    try {
      const dev = await btRequest(k, all);                // сразу из нажатия - иначе iPhone не покажет список
      this.err = '';
      kind = await btKind(dev, k);
      if (k && kind !== k) toast(`Это ${KIND[kind].t.toLowerCase()} — подключаю как ${KIND[kind].t.toLowerCase()}`);
      this.L[kind].expect = all ? '' : IDS.sel(kind);
      await this.L[kind].attach(dev);
      this.openKind(kind);
    } catch (e) {
      if (kind && this.L[kind].state === 'connecting') { this.L[kind].state = 'off'; }
      if (e && e.name === 'NotFoundError') { this.err = `Список закрыт без выбора. Если платы ${k ? IDS.sel(k) : ''} в списке не было — включи её кнопкой WAKE и проверь номер.`; this.showAll = true; }
      else if (usedKnown) {                                 // знакомая плата не ответила - в следующий раз через список
        delete KNOWN[IDS.sel(k)];
        this.err = `Плата ${IDS.sel(k)} не ответила. Она включена?`; toast('Плата не ответила');
      } else { this.err = 'Ошибка: ' + ((e && (e.name && e.name !== 'Error' ? e.name + ' — ' : '') + (e.message || e)) || '?'); toast(e && e.name === 'Error' && /номер/.test(e.message) ? e.message : 'Не подключилось'); }
      if ($('#scr-pick').classList.contains('active')) this.cards();
    } finally { $('#connecting').classList.remove('show'); }
  },
  openKind(k) { if (k === 'pult') { openPHub(); } else this.openTimer(); },
  // ---- главная пульта (App_v14)
  renderPHub() {
    const l = this.L.pult, j = l.data || {};
    $('#phTag').style.display = 'none';
    $('#phChipN').textContent = l.short || '—';
    $('#phDot').className = 'dot ' + (l.fresh ? 'ok' : '');
    $('#phDot').style.background = l.fresh ? '' : 'var(--warn)';
    if (l.state === 'off') {
      $('#phState').textContent = 'Не подключён'; $('#phSub').textContent = 'нет связи с пультом'; $('#phGps').textContent = '';
      $('#phPct').textContent = '—'; $('#phRing').setAttribute('stroke-dasharray', '0 252'); return;
    }
    if (l.state === 'lost') { $('#phState').textContent = 'Нет связи'; $('#phSub').textContent = 'переподключаю…'; }
    if (j.bat != null) {
      $('#phPct').textContent = j.bat + '%';
      $('#phRing').setAttribute('stroke-dasharray', `${(j.bat / 100 * 251.3).toFixed(1)} 252`);
      $('#phRing').setAttribute('stroke', j.bat > 40 ? '#34D399' : j.bat > 20 ? '#FB923C' : '#F87171');
    }
    if (l.state !== 'on' || !l.data) return;
    $('#phState').textContent = 'Подключён';
    $('#phSub').textContent = j.lora ? `таймер ${j.tid || ''} · LoRa\u00a0${j.rssi}\u00a0дБм` : 'таймер не слышно по радио';
    $('#phSub').classList.toggle('is-bad', !j.lora);
    const h = j.myhdg;
    // у пульта свой GPS: psat - сколько спутников он видит
    const gps = j.pfx ? `GPS пульта: место есть${j.psat ? ' · ' + j.psat + ' спутн.' : ''}`
      : `<span class="c-warn">GPS пульта ищет: ${j.psat || 0}\u00a0спутн.</span>`;
    $('#phGps').innerHTML = (h != null && h >= 0 ? `компас ${Math.round(h)}°\u00a0${dirShortR(h)} · ` : '') + gps;
  },

  // ---------------- события связи
  onState(k) {
    const l = this.L[k];
    if (l.state === 'connecting') {
      $('#connIco').innerHTML = KIND[k].ico;
      $('#connT').textContent = 'Подключаюсь к ' + KIND[k].t.toLowerCase() + 'у…';
      $('#connS').textContent = l.name;
      if ($('#scr-pick').classList.contains('active')) $('#connecting').classList.add('show');
    } else $('#connecting').classList.remove('show');
    if (l.state === 'lost') toast(KIND[k].t + ': связь потеряна');
    if ($('#scr-pick').classList.contains('active')) this.cards();
    if ($('#scr-timer').classList.contains('active')) this.renderTimer();
    if ($('#scr-phub').classList.contains('active')) this.renderPHub();
  },
  onData(k, j) {
    if (!this.L[k].pairAsked && j.id !== undefined) { this.L[k].pairAsked = true; setTimeout(() => this.pairCmd(k, 'pair'), 700); }
    if (k === 'timer' && !this.L.timer.progAsked) { this.L.timer.progAsked = true; setTimeout(() => this.progRead().catch(() => {}), 300); }
    if ($('#scr-pick').classList.contains('active')) this.card(k);
    if (k === 'timer' && $('#scr-timer').classList.contains('active')) this.renderTimer();
    if (k === 'pult' && $('#scr-phub').classList.contains('active')) this.renderPHub();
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
    $('#demoBar').style.display = 'none';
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
  // Плашка на карте: почему не видно модель или меня (простыми словами)
  gpsWhy(lk, j, pj, timerHeard, me, m) {
    const L = [];
    const sat = j.sat || 0, fixNow = j.lat && j.lon && j.fix >= 2;
    if (lk.fresh && lk.kind === 'pult' && !pj.lora) L.push(['bad', 'Пульт не слышит таймер по радио.']);
    else if (lk.fresh && timerHeard && !fixNow) {
      const ago = m && this.modelAt ? Math.round((Date.now() - this.modelAt) / 1000) : null;
      L.push(['warn', `<b>Модель:</b> GPS ищет: ${sat} спутн., места ещё нет.` + (ago != null ? ` Последнее место — ${fmtAgo(ago)} назад.` : '')]);
    }
    if (!me) {
      if (GEO.err === 'denied') L.push(['bad', '<b>Телефон:</b> Bluefy не разрешено место. Настройки iPhone → Конфиденциальность → Службы геолокации → Bluefy → «При использовании», и точное место — вкл. Потом обнови страницу.']);
      else L.push(['warn', '<b>Телефон:</b> жду GPS телефона… ' + (GEO.err && GEO.err !== 'wait' ? GEO.err : 'Если долго — проверь, что Bluefy разрешено место.')]);
    }
    const t = L.map(([c, x]) => `<div class="gw-${c}">${x}</div>`).join('');
    const el = $('#gpsWhy');
    if (el.innerHTML !== t) el.innerHTML = t;
    el.classList.toggle('show', !!t);
  },
  firstFix() {                                              // первая точка GPS телефона - показать себя
    if (this.mapReady && !this.model) map.setView(GEO.pos, 17);
  },
  render() {
    const lk = this.src(), j = lk.data || {}, me = GEO.pos, m = this.model;
    const has = (x, on) => { if (on && !map.hasLayer(x)) x.addTo(map); if (!on && map.hasLayer(x)) map.removeLayer(x); };
    // верх: кто подключён
    $('#pChipT').textContent = KIND[lk.kind].t; $('#pChipN').textContent = lk.short;
    $('#linkDot').className = 'dot ' + (lk.fresh ? 'ok' : '');
    $('#linkDot').style.background = lk.fresh ? '' : 'var(--warn)';
    const chip = $('#linkChip');
    const msg = lk.state === 'off' ? 'Не подключено'
      : lk.state === 'lost' ? 'Связь потеряна — переподключаю…' : !lk.fresh ? 'Жду данные…' : '';
    chip.textContent = msg; chip.classList.toggle('show', !!msg);
    const pj = this.L.pult.data || {}, tj = this.L.timer.data || {};
    const bp = this.L.pult.state !== 'off' ? pj.bat : null;
    const bt = this.L.timer.state !== 'off' && tj.bat != null ? tj.bat : (pj.tbat != null && pj.tbat >= 0 && pj.lora ? pj.tbat : null);
    $('#bP').style.width = (bp ?? 0) + '%'; $('#bPt').textContent = bp != null ? bp + '%' : '—';
    $('#bT').style.width = (bt ?? 0) + '%'; $('#bTt').textContent = bt != null ? bt + '%' : '—';

    // я
    has(mk.me, !!me);
    if (me) {
      mk.me.setLatLng(me);
      const el = mk.me.getElement(), h = GEO.heading();
      if (el) { const c = el.querySelector('.mk-cone'); c.classList.toggle('none', h == null); if (h != null) c.style.transform = `rotate(${h}deg)`; }
    }
    // модель
    const timerHeard = lk.kind === 'timer' || pj.lora;
    has(mk.model, !!m && VIS.model);
    // пульт: по своему GPS (пока у GPS пульта нет места - не рисую)
    const pp = this.L.pult.state !== 'off' && pj.pfx && pj.pla ? [pj.pla, pj.plo] : null;
    has(mk.pult, !!pp && VIS.pult); if (pp) mk.pult.setLatLng(pp);
    $('#visSubP').textContent = pp ? 'по GPS пульта' : this.L.pult.state === 'off' ? 'пульт не подключён' : `GPS пульта ищет спутники${pj.psat ? ' (' + pj.psat + ')' : ''}`;
    $('#visSubM').textContent = m ? 'самолёт по GPS таймера' : 'у модели ещё нет места';
    if (m) {
      mk.model.setLatLng(m);
      const el = mk.model.getElement();
      if (el) { el.querySelector('.mk-plane').style.transform = `rotate(${j.hdg || 0}deg)`; el.querySelector('.mk-wrap').classList.toggle('landed', j.st === 6); }
    }
    has(mk.start, !!this.start); if (this.start) mk.start.setLatLng(this.start);
    has(mk.dt, !!this.dtLL); if (this.dtLL) mk.dt.setLatLng(this.dtLL);
    // линия я -> модель
    let d = null, b = null;
    if (me && m) {
      d = distM(me, m); b = bearing(me, m);
      line.setLatLngs([me, m]); has(lineLbl, d >= 25);
      lineLbl.setLatLng([(me[0] + m[0]) / 2, (me[1] + m[1]) / 2]);
      const lb = lineLbl.getElement(); if (lb) lb.firstChild.textContent = fmtDist(d).join(' ');
    } else { line.setLatLngs([]); has(lineLbl, false); }

    // плашка полёта
    const st = timerHeard ? (j.st ?? -1) : -1, ph = PHASE[this.phaseOf(j)] || PHASE.ground;
    const fly = j.fly || 0, dt = j.dt || 0;
    $('#flDot').style.background = st < 0 ? 'var(--muted)' : ph.c;
    $('#flState').textContent = st >= 0 ? ST_NAME[st] || '—' : lk.kind === 'pult' && lk.fresh ? 'Таймер не слышно' : 'Нет данных';
    $('#flTime').textContent = fmtTime(fly);
    $('#flDt').textContent = st === 4 && dt ? 'до DT ' + fmtTime(dt - fly) : st === 5 ? 'DT сработал' : st === 6 ? 'модель села' : dt ? 'DT ' + fmtTime(dt) : '';
    $('#flBar').style.width = (dt ? Math.min(100, fly / dt * 100) : 0) + '%';
    $('#flBar').style.background = st >= 5 ? 'var(--bad)' : 'var(--acc)';

    // нижняя панель
    $('#stDot').style.background = $('#flDot').style.background;
    $('#stText').textContent = st >= 0 ? (st === 4 ? ph.st : ST_NAME[st]) : 'Жду таймер';
    const [dv, du] = d != null ? fmtDist(d) : ['—', ''];
    $('#dist').textContent = dv; $('#distU').textContent = du;
    $('#btnGo').classList.toggle('go', d != null);              // нет места модели - кнопка не главная
    const h = GEO.heading(), near = d != null && d < 15;
    $('#distS').innerHTML = !m ? 'у модели ещё нет места по GPS' : !me ? (GEO.err === 'denied' ? 'телефону не разрешён GPS' : 'жду GPS телефона…')
      : near ? '<b style="color:var(--ok)">Модель рядом — смотри вокруг</b>'
      : `до модели · <b>${dirName(b)} ${Math.round(b)}°</b>` + (h == null ? ' · компас телефона выключен' : '');
    $('.dial-cap').textContent = h == null ? 'компас выкл.' : 'куда идти';
    $('#dist').style.color = near ? 'var(--ok)' : '';
    $('#dialArrow').style.transform = `rotate(${b == null ? 0 : b - (h || 0)}deg)`;
    NAV = { d, b, near };
    $('#dialArrow').style.opacity = b == null ? 0.25 : 1;
    $('#mAlt').innerHTML = j.balt != null && timerHeard ? `${Math.round(j.balt)}<small>м</small>` : '—';
    $('#mVs').innerHTML = timerHeard && j.balt != null ? `${comma(this.vs)}<small>м/с</small>` : '—';
    $('#mVs').style.color = this.vs > 0.2 ? 'var(--ok)' : this.vs < -1.5 ? 'var(--bad)' : '';
    $('#mStart').innerHTML = this.start && m ? fmtDist(distM(this.start, m)).join('<small>') + '</small>' : '—';
    const age = lk.kind === 'pult' ? j.age : (Date.now() - lk.rx) / 1000;
    $('#mAge').innerHTML = age != null && lk.rx ? `${comma(age)}<small>с</small>` : '—';
    $('#rCoord').textContent = m ? `${m[0].toFixed(6)}, ${m[1].toFixed(6)}` : '—';
    $('#rGps').textContent = j.fix != null ? `${j.fix >= 3 ? '3D' : j.fix === 2 ? '2D' : 'нет'} · ${j.sat || 0} ${plural(j.sat || 0, 'спутник', 'спутника', 'спутников')}` : '—';
    $('#rHdg').textContent = j.hdg != null ? `${Math.round(j.hdg)}°` : '—';
    $('#rLora').textContent = j.lora ? `${j.rssi} дБм` : lk.kind === 'timer' ? 'пульт не слышно' : 'нет связи';

    this.gpsWhy(lk, j, pj, timerHeard, me, m);
    if (V3.on) V3.update();

    // следить: модель в середине (если её нет - я)
    const tgt = m || me;
    if (S.follow && tgt) {
      const size = map.getSize(), pt = map.latLngToContainerPoint(tgt);
      const top = 170, bot = size.y - $('#sheet').offsetHeight - 30;
      if (pt.x < 50 || pt.x > size.x - 80 || pt.y < top || pt.y > bot) {
        const target = map.containerPointToLatLng([size.x / 2, (top + bot) / 2]), c = map.getCenter();
        map.panTo([c.lat + tgt[0] - target.lat, c.lng + tgt[1] - target.lng], { animate: true, duration: 0.6 });
      }
    }
  },

  // ---------------- экран таймера
  openTimer() {
    show('scr-timer');
    this.renderTimer();
  },
  renderTimer() {
    const l = this.L.timer, j = l.data || {};
    $('#tTag').style.display = 'none';
    $('#tActs').hidden = false;
    $('#tChipN').textContent = l.short || '—';
    $('#tDot').className = 'dot ' + (l.fresh ? 'ok' : '');
    $('#tDot').style.background = l.fresh ? '' : 'var(--warn)';
    if (l.state === 'off') {
      $('#tState').textContent = 'Не подключён';
      $('#tSub').textContent = 'нет связи с таймером';
      $('#tGps').textContent = this.L.pult.data && this.L.pult.data.lora ? 'пульт слышит таймер по LoRa' : '';
      $('#tPct').textContent = '—'; $('#tRing').setAttribute('stroke-dasharray', '0 252');
      return;
    }
    if (l.state === 'lost') { $('#tState').textContent = 'Нет связи'; $('#tSub').textContent = 'переподключаю…'; }
    const bat = j.bat;
    if (bat != null) {
      $('#tPct').textContent = bat + '%';
      $('#tRing').setAttribute('stroke-dasharray', `${(bat / 100 * 251.3).toFixed(1)} 252`);
      $('#tRing').setAttribute('stroke', bat > 40 ? '#34D399' : bat > 20 ? '#FB923C' : '#F87171');
    }
    if (l.state !== 'on' || !l.data) return;
    $('#tState').textContent = ST_NAME[j.st] || '—';
    $('#tSub').textContent = j.st === 4 ? `в полёте ${fmtTime(j.fly)} · до DT ${fmtTime(j.dt - j.fly)}`
      : `${j.st >= 5 ? 'полёт ' + fmtTime(j.fly) + ' · ' : ''}DT ${fmtTime(j.dt || 0)} · положение ${j.pos === 0 ? 'закрыт' : j.pos ?? '—'}`;
    $('#tGps').innerHTML = (j.fix >= 2 ? `GPS ${j.fix >= 3 ? '3D' : '2D'} · ${j.sat || 0}\u00a0спутн.` : `<span class="c-warn">GPS ищет: ${j.sat || 0}\u00a0спутн.</span>`) + ' · '
      + (j.lora ? `пульт\u00a0${j.rssi}\u00a0дБм` : '<span class="c-bad">пульт не слышно</span>');
  },
  // ---- КАЛИБРОВКА КОМПАСА (App_v13): экран scr-cal, для таймера и для пульта
  //   1) "cal" - плата сама считает калибровку, пока её крутят (cal = %, cmsg - итог);
  //   2) "north N" - телефон над платой (над моделью) - плата подгоняет свой север.
  calK: 'timer', calWas: -1,
  calOpen(k) {
    this.calK = k; this.calWas = -1;
    const t = k === 'timer';
    $('#cTitle').textContent = t ? 'Компас таймера' : 'Компас пульта';
    $('#cSpinT').style.display = t ? '' : 'none'; $('#cSpinP').style.display = t ? 'none' : '';
    $('#cAlignT').style.display = t ? '' : 'none'; $('#cAlignP').style.display = t ? 'none' : '';
    $('#cBdN').textContent = t ? 'Таймер' : 'Пульт';
    $('#cTxt1').innerHTML = t
      ? 'Таймер стоит в модели. Возьми модель в руки и <b>медленно поворачивай во все стороны</b>: нос вверх и вниз, крылом вниз, на спину — пока полоска не заполнится (20–60 с). Подальше от машины и железа. Делается <b>один раз</b>, дальше компас сам уточняется.'
      : '<b>Медленно поворачивай пульт во все стороны</b>, как телефон «восьмёркой»: экраном вверх и вниз, на бок — пока полоска не заполнится (20–60 с). Подальше от машины и железа. Делается <b>один раз</b>.';
    $('#cTxt2').innerHTML = t
      ? 'Поставь модель <b>носом вперёд</b>, ровно. Встань <b>сзади, у стабилизатора</b>. Держи телефон <b>над моделью</b> ровно, <b>верх телефона — к носу</b>, вдоль фюзеляжа.'
      : 'Держи пульт ровно, экраном вверх. Телефон держи <b>рядом или над пультом</b>, <b>верх телефона — туда же, куда верх пульта</b>.';
    $('#cMsg1').textContent = ''; $('#cMsg2').textContent = '';
    this.calBack = document.querySelector('.screen.active').id;
    show('scr-cal'); this.calShow();
  },
  calClose() { show(this.calBack && this.calBack !== 'scr-cal' ? this.calBack : 'scr-pick'); if (this.calBack === 'scr-pult') map.invalidateSize(); },
  calShow() {
    const l = this.L[this.calK], j = (l.state === 'on' && l.data) || null;
    const f = (h) => (h != null ? `${Math.round(h)}° ${dirShortR(h)}` : '—');
    $('#cPh').textContent = GEO.hdg != null ? f(GEO.hdg) : '—';
    if (!j) { $('#cBd').textContent = 'не подключён'; $('#cGo').disabled = true; $('#cSync').disabled = true; return; }
    $('#cGo').disabled = false; $('#cSync').disabled = false;
    $('#cBd').textContent = f(j.myhdg ?? j.hdg);
    if (j.cal == null) { $('#cMsg1').textContent = 'нужна прошивка Timer_v16 / Pult_v9'; return; }
    const run = j.cal >= 0;
    $('#cBar').style.width = (run ? j.cal : this.calWas >= 0 || j.cok ? 100 : 0) + '%';
    $('#cPct').textContent = run ? j.cal + '%' : j.cok ? '✓' : '';
    $('#cGo').textContent = run ? 'Остановить' : 'Начать калибровку';
    if (run) { $('#cMsg1').textContent = 'Крути медленно во все стороны… ' + (j.cmsg || ''); this.calWas = j.cal; }
    else if (this.calWas >= 0) {                              // только что закончилась
      this.calWas = -1;
      const good = j.cq >= 1.5;
      $('#cMsg1').textContent = (good ? '✓ ' : '') + (j.cmsg || 'готово') + (good ? ' — теперь шаг 2' : '');
      toast(good ? 'Калибровка готова ✓' : 'Калибровка: ' + (j.cmsg || 'готово'));
    } else if (!$('#cMsg1').textContent) $('#cMsg1').textContent = j.cok ? 'Калибровка уже есть. Повтори, если компас врёт по-разному в разные стороны.' : 'Компас ещё не калиброван.';
    if (j.cn) $('#cMsg2').textContent = 'Плата чувствует железо рядом — отойди от машины, компьютера, металла.';
    this.hzShow(j);
  },
  // ---- ГОРИЗОНТ МОДЕЛИ (Timer_v32): "level 1" - модель ровно, "level 2" - нос поднят, "level 0" - сброс
  hzShow(j) {
    const t = this.calK === 'timer';
    $('#hCard').style.display = t ? '' : 'none';
    if (!t) return;
    const on = !!(j && j.pi != null);
    $('#hzP').textContent = on ? `${j.pi > 0 ? '+' : ''}${Math.round(j.pi)}°` : '—';
    $('#hzR').textContent = on ? `${j.ro > 0 ? '+' : ''}${Math.round(j.ro)}°` : '—';
    if (on) $('#hzRot').setAttribute('transform', `rotate(${(-j.ro).toFixed(1)}) translate(0 ${(Math.max(-40, Math.min(40, j.pi)) * 46 / 40).toFixed(1)})`);
    $('#hzGo').disabled = !on; $('#hzReset').disabled = !on;
    if (!j) { $('#hzTxt').textContent = 'Таймер не подключён.'; return; }
    if (!on) { $('#hzTxt').textContent = 'Нужна прошивка Timer_v32.'; return; }
    const s1 = !!j.hs1;
    $('#hzGo').textContent = s1 ? 'Нос поднят — запомнить' : 'Модель стоит ровно';
    $('#hzTxt').innerHTML = s1
      ? 'Подними <b>нос модели</b> на 20–40° и держи неподвижно.'
      : (j.hok ? 'Если модель стоит ровно, а здесь не ноль, — настрой заново.' : 'Поставь модель <b>ровно</b>, как в горизонтальном полёте, таймер в модели.');
  },
  async hzGo(step) {
    const l = this.L.timer;
    if (l.state !== 'on') { toast('Сначала подключи таймер'); return; }
    const want = step ?? (l.data && l.data.hs1 ? 2 : 1);
    try {
      const { r } = await l.send('level ' + want);
      if (/^level ok/.test(r)) $('#hzMsg').textContent = want === 1 ? 'Запомнил «ровно». Теперь подними нос.' : want === 2 ? 'Горизонт настроен.' : 'Горизонт сброшен.';
      else $('#hzMsg').textContent = r.replace(/^level no:?\s*/, '');
    } catch (e) { $('#hzMsg').textContent = 'Не получилось: ' + e.message; }
  },
  async calGo() {
    const l = this.L[this.calK];
    if (l.state !== 'on') { toast('Сначала подключи ' + (this.calK === 'timer' ? 'таймер' : 'пульт')); return; }
    const run = l.data && l.data.cal >= 0;
    try {
      const { r } = await l.send(run ? 'cal stop' : 'cal');
      if (/^cal no/.test(r)) toast(r.replace(/^cal no:?\s*/, ''));
      else if (!run) { this.calWas = 0; $('#cMsg1').textContent = 'Плата пискнула — крути медленно во все стороны…'; }
    } catch (e) { toast('Не получилось: ' + e.message); }
  },
  async calSync() {
    const k = this.calK, name = k === 'timer' ? 'Таймер' : 'Пульт';
    if (this.L[k].state !== 'on') { toast('Сначала подключи ' + name.toLowerCase()); return; }
    if (!GEO.cOn) { await GEO.compass(); await new Promise((r) => setTimeout(r, 900)); }
    if (GEO.hdg == null) { toast('Компас телефона не отвечает'); return; }
    const want = Math.round(GEO.hdg);
    try {
      const { r } = await this.L[k].send('north ' + want);
      $('#cMsg2').textContent = /^north ok/.test(r) ? `✓ ${name} сверен с телефоном: ${want}°` : `${name}: ${r.replace(/^north no:?\s*/, '')}`;
    } catch (e) { $('#cMsg2').textContent = name + ': ' + e.message; }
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
    if (typeof servoWarn === 'function') servoWarn();
  },
  // ---- ПРОГРАММА: текст для таймера и обратно (формат - progToText в Timer_v16/timer.ino)
  //   "t1..t7;u1..u9;sound,rb,blinker" - 7 команд (7 = DT); u8, u9 - старые, таймер их не использует (Timer_v19);
  //   положения в градусах 0..180, 0 = команда выключена.
  progText(P) {
    const S = P.steps;
    return S.map((s) => Math.round(s.t)).join(',') + ';' + S.map((s, i) => (s.on || i === LAST ? Math.round(s.u) : 0)).concat([P.prep, P.ready]).join(',') + ';' + [P.sound, P.rb, P.blinker].map((x) => (x ? 1 : 0)).join(',');
  },
  progParse(r) {
    if (!r.startsWith('p ')) throw new Error('ответ «' + r + '» — нужна прошивка Timer_v16');
    const g = r.slice(2).split(';'), t = g[0].split(',').map(Number), u = g[1].split(',').map(Number), f = (g[2] || '1,0,0').split(',').map(Number);
    if (t.length !== 7 || u.length !== 9) throw new Error('в таймере старая прошивка — нужна Timer_v16 (градусы, 7 команд + 8, 9)');
    const old = typeof PROG !== 'undefined' ? PROG.steps : [];
    return {
      steps: t.map((x, i) => ({ t: x, u: u[i] || (old[i] ? old[i].u : 90), on: i === LAST || u[i] > 0 })),
      prep: u[7], ready: u[8], sound: !!f[0], rb: !!f[1], blinker: !!f[2],
    };
  },
  async progRead() {                                         // прочитать из таймера; INTIMER - что в таймере
    const { r } = await this.L.timer.send('pget');
    const p = this.progParse(r);
    INTIMER = { ...clone(PROG), ...p }; save('f1b.intimer3', INTIMER);
    renderSync();
    return p;
  },
  async cmd(c, ok) {
    const l = this.L.timer;
    if (l.state !== 'on') { toast('Таймер не подключён'); return; }
    $('#tReply').textContent = c + ' …';
    try { const { r, ms } = await l.send(c); $('#tReply').textContent = ok(r, ms); }
    catch (e) { $('#tReply').textContent = c + ': ' + e.message; }
  },
};

// ============================================================================
//  ПРИДУМАННЫЕ ПЛАТЫ ДЛЯ ПРОВЕРКИ НА КОМПЬЮТЕРЕ (?mock=1)
//  Строки JSON как у настоящих плат; уведомление режется до 182 байт, как на iPhone.
// ============================================================================
window.LIVE = LIVE; window.GEO = GEO;                                    // наружу - для app.js и view3d.js

function fmtAgo(s) { return s < 60 ? s + ' с' : s < 3600 ? Math.round(s / 60) + ' мин' : Math.round(s / 3600) + ' ч'; }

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
  knownLoad();
  if (MODE !== 'real') { $('#btAll').style.display = 'none'; $('#btDiag').style.display = 'none'; $('#idBox').style.display = 'none'; }
  $('#modeTag').style.display = MODE === 'demo' ? '' : 'none';
  $('#modeBtn').textContent = MODE === 'demo' ? 'Перейти в настоящий режим' : 'Демо-режим (придуманный полёт)';
  $('#modeBtn').addEventListener('click', () => { localStorage.setItem('f1b.mode', MODE === 'demo' ? 'real' : 'demo'); location.reload(); });
  if (MODE === 'real') {
    // таймер: карты НЕТ (карта - только у пульта, App_v13); пометка "демо" у разделов, которых ещё нет в прошивке
    $$('#tMenu .mi').forEach((b) => { if (b.dataset.go === 'scr-flights') b.querySelector('.mi-s').innerHTML += ' · <span class="demo-tag">ДЕМО</span>'; });
    $('#tBeep').addEventListener('click', () => LIVE.cmd('beep', (r) => (r === 'beep ok' ? 'Таймер пискнул ✓' : 'Ответ: ' + r)));
    // (App_v14: калибровка пульта - в меню пульта)
    $('#cBack').innerHTML = I.back;
    $('#cBack').addEventListener('click', () => LIVE.calClose());
    $('#cGo').addEventListener('click', () => LIVE.calGo());
    $('#cSync').addEventListener('click', () => LIVE.calSync());
    $('#hzGo').addEventListener('click', () => LIVE.hzGo());
    $('#hzReset').addEventListener('click', (e) => { if (sure('hzreset', 'Сбросить горизонт', e.currentTarget)) LIVE.hzGo(0); });
    setInterval(() => { if ($('#scr-cal').classList.contains('active')) LIVE.calShow(); }, 300);
    setInterval(() => LIVE.sendMe(), 3000);
    $('#tPing').addEventListener('click', () => LIVE.cmd('ping', (r, ms) => (r === 'pong' ? `Связь есть ✓ ответ за ${ms} мс` : 'Ответ: ' + r)));
    $('#dialArrow').parentElement.addEventListener('click', () => GEO.compass());
    $('#distS').addEventListener('click', () => GEO.compass());
    setInterval(() => { if (MODE === 'real' && $('#scr-pick').classList.contains('active')) LIVE.cards(); }, 1000);
    $('#btAll').addEventListener('click', () => LIVE.pickCard(null, true));
    $('#idAdd').addEventListener('click', () => LIVE.idAdd());
    $('#idIn').addEventListener('keydown', (e) => { if (e.key === 'Enter') LIVE.idAdd(); });
    $('#idChips').addEventListener('click', (e) => {
      const d = e.target.closest('[data-del]'), c = e.target.closest('[data-id]');
      if (d) { if (sure('iddel' + d.dataset.del, 'Убрать номер ' + d.dataset.del)) { IDS.del(d.dataset.del); LIVE.cards(); } return; }
      if (c) { IDS.select(c.dataset.id); LIVE.cards(); toast('Выбран ' + c.dataset.id); }
    });
    $('#pairBox').addEventListener('click', (e) => {
      const a = e.target.closest('[data-padd]'), d = e.target.closest('[data-pdel]'), u = e.target.closest('[data-use]'), b = e.target.closest('#pairBoth');
      if (a) { const [k, id] = a.dataset.padd.split(':'); LIVE.pairCmd(k, 'pair add ' + id); }
      else if (d) { const [k, id] = d.dataset.pdel.split(':'); if (sure('pdel' + d.dataset.pdel, 'Отвязать ' + id)) LIVE.pairCmd(k, 'pair del ' + id); }
      else if (u) LIVE.pairCmd('pult', 'pair use ' + u.dataset.use);
      else if (b) (async () => { await LIVE.pairCmd('pult', 'pair add ' + LIVE.L.timer.idNow); await LIVE.pairCmd('timer', 'pair add ' + LIVE.L.pult.idNow); toast('Связаны ✓'); })();
    });
  }
  scan();
})();
})();
