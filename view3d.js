// ============================================================================
//  view3d.js - 3D-полёт (three.js r128). Один движок для двух мест:
//    - пульт: живой полёт на карте (V3);
//    - таймер -> Полёты: разбор записанного полёта.
//  Земля - спутниковый снимок поля (те же плитки, что на карте, из памяти
//  работают без интернета). Трек - трубка по фазам: набор жёлтый, полёт
//  зелёный, DT красный; "шторка" до земли показывает высоту.
//  Сцена: x - на восток, z - на юг (север = -z), y - вверх, метры.
// ============================================================================
'use strict';
// App_v23: three.js r128 лежит в самом приложении (папка lib) - 3D открывается без интернета
let threeLoading = null;
function loadThree() {
  if (window.THREE && THREE.OrbitControls) return Promise.resolve();
  if (threeLoading) return threeLoading;
  const add = (src) => new Promise((ok, err) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = err; document.head.appendChild(s); });
  const ex = (f) => add('lib/' + f);
  threeLoading = add('lib/three.min.js')
    .then(() => ex('OrbitControls.js'))
    // App_v21: тонкие линии постоянной толщины на экране; не загрузились - будет обычная линия
    .then(() => ex('LineSegmentsGeometry.js').then(() => ex('LineGeometry.js')).then(() => ex('LineMaterial.js'))
      .then(() => ex('LineSegments2.js')).then(() => ex('Line2.js')).catch(() => {}));
  return threeLoading;
}

// o: { el, msg, labels, pts(), cur() -> {i, s}, me() -> [lat,lon]|null, dtT, viewBtns, followBtns }
function make3D(o) {
  const V = { on: false, ready: false };
  const COLS = Object.fromEntries(Object.entries(TRACK).map(([k, c]) => [k, parseInt(c.slice(1), 16)]));
  let renderer, scene, camera, controls, model, trk, dtMark, phone, pin, selMark, modelLine, modelRing, ground = [];
  let pickPts = [], sel = null, card = null, lineMats = [];
  let builtIdx = -2, lastBuild = 0, follow = false, prevModel = null, center = null, span = 400, origin = null;
  const lbl = {};
  const toV = (lat, lon, y = 0) => new THREE.Vector3((lon - origin[1]) * 111320 * Math.cos(origin[0] * D2R), y, -(lat - origin[0]) * 111320);
  const phaseKey = (p) => (p.phase === 'landed' || p.phase === 'ground' ? 'dt' : p.phase);

  const msg = (t) => { V.msg = t; o.msg.textContent = t && tr(t); };
  V.init = async function () {
    msg('Загружаю 3D');
    try { await loadThree(); } catch (e) { threeLoading = null; msg('3D не загрузился. Закрой экран и открой ещё раз'); return; }
    msg('');
    renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.outputEncoding = THREE.sRGBEncoding;
    o.el.insertBefore(renderer.domElement, o.el.firstChild);
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0E0E0D);
    scene.fog = new THREE.Fog(0x0E0E0D, 1400, 3200);
    camera = new THREE.PerspectiveCamera(42, 1, 1, 6000);
    controls = new THREE.OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true; controls.dampingFactor = 0.08;
    controls.maxPolarAngle = Math.PI * 0.49; controls.minDistance = 25; controls.maxDistance = 3000;
    controls.addEventListener('start', () => setFollow(false));
    scene.add(new THREE.HemisphereLight(0xe6eeff, 0x2a3326, 0.95));
    const sun = new THREE.DirectionalLight(0xffffff, 0.7); sun.position.set(-300, 600, 250); scene.add(sun);
    const base = new THREE.Mesh(new THREE.PlaneGeometry(8000, 8000), new THREE.MeshBasicMaterial({ color: 0x141413 }));
    base.rotation.x = -Math.PI / 2; base.position.y = -0.6; scene.add(base);
    const grid = new THREE.GridHelper(4000, 80, 0x26251F, 0x26251F); grid.position.y = -0.5; scene.add(grid);
    buildStatic();
    buildModel();
    trk = new THREE.Group(); scene.add(trk);
    bindPick();
    V.ready = true;
    V.resize();
    V.load();
    loop();
  };

  // Новый полёт (или первый запуск): земля, центр, камера
  V.load = function () {
    if (!V.ready) return;
    hidePick();                                                    // карточка прошлого полёта не остаётся
    const pts = o.pts().filter((p) => p.lat && p.lon);
    const cv = renderer.domElement;
    if (!pts.length) { msg(o.live ? 'Модель ещё не взлетела: линия появится в полёте' : 'В записи нет места по GPS, 3D не построить'); origin = null; trk.visible = model.visible = false; cv.style.visibility = 'hidden'; for (const k in lbl) lbl[k].el.style.display = 'none'; return; }   // подписи прячу, не удаляю
    msg(''); trk.visible = model.visible = true; cv.style.visibility = '';
    origin = [pts[0].lat, pts[0].lon];
    buildGround(pts);
    builtIdx = -2; prevModel = null;
    V.update(true);
    V.view('tilt');
  };

  // ---------------------------- земля: спутниковый снимок ------------------
  function buildGround(pts) {
    ground.forEach((m) => { scene.remove(m); m.geometry.dispose(); m.material.map && m.material.map.dispose(); m.material.dispose(); });
    ground = [];
    let n = -90, s = 90, e = -180, w = 180;
    const add = (la, lo) => { n = Math.max(n, la); s = Math.min(s, la); e = Math.max(e, lo); w = Math.min(w, lo); };
    pts.forEach((p) => add(p.lat, p.lon));
    const me = o.me && o.me(); if (me) add(me[0], me[1]);
    const fa = toV(n, e), fb = toV(s, w);
    center = new THREE.Vector3((fa.x + fb.x) / 2, 0, (fa.z + fb.z) / 2);
    span = Math.max(150, fa.x - fb.x, fb.z - fa.z);
    const ne = moveM([n, e], 300, 300), sw = moveM([s, w], -300, -300);
    const tx = (lon, z) => Math.floor((lon + 180) / 360 * 2 ** z);
    const ty = (lat, z) => Math.floor((1 - Math.log(Math.tan(lat * D2R) + 1 / Math.cos(lat * D2R)) / Math.PI) / 2 * 2 ** z);
    let z = 18;
    while (z > 12 && ((tx(ne[1], z) - tx(sw[1], z) + 1) > 12 || (ty(sw[0], z) - ty(ne[0], z) + 1) > 12)) z--;
    const x0 = tx(sw[1], z), x1 = tx(ne[1], z), y0 = ty(ne[0], z), y1 = ty(sw[0], z);
    const lonOf = (x) => x / 2 ** z * 360 - 180;
    const latOf = (y) => Math.atan(Math.sinh(Math.PI * (1 - 2 * y / 2 ** z))) / D2R;
    const tl = toV(latOf(y0), lonOf(x0)), br = toV(latOf(y1 + 1), lonOf(x1 + 1));
    const cv = document.createElement('canvas'); cv.width = (x1 - x0 + 1) * 256; cv.height = (y1 - y0 + 1) * 256;
    const g = cv.getContext('2d'); g.fillStyle = '#1C1C1A'; g.fillRect(0, 0, cv.width, cv.height);
    const tex = new THREE.CanvasTexture(cv); tex.encoding = THREE.sRGBEncoding; tex.anisotropy = 8;
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(br.x - tl.x, br.z - tl.z), new THREE.MeshBasicMaterial({ map: tex, color: 0xc4c4c4 }));
    plane.rotation.x = -Math.PI / 2; plane.position.set((tl.x + br.x) / 2, 0, (tl.z + br.z) / 2);
    scene.add(plane); ground.push(plane);
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
      const img = new Image(); img.crossOrigin = 'anonymous';
      img.onload = () => { g.drawImage(img, (x - x0) * 256, (y - y0) * 256); tex.needsUpdate = true; };
      img.src = TILES.sat.url.replace('{z}', z).replace('{x}', x).replace('{y}', y);
    }
    lbl.north.pos.set(center.x, 0, tl.z + 20);
  }

  // ---------------------------- старт, телефон, DT ------------------------
  // App_v21: все метки - постоянного размера на экране (в точках), не раздуваются на маленьком полёте.
  // Размеры геометрии - 1 точка экрана; масштаб ставится каждый кадр (scaleMarks).
  function buildStatic() {
    pin = new THREE.Group();                                       // старт: тонкая палочка 30 точек + головка 4 точки
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 30, 8), new THREE.MeshBasicMaterial({ color: 0xFFC928 }));
    pole.position.y = 15; pin.add(pole);
    const head = new THREE.Mesh(new THREE.SphereGeometry(4, 16, 12), new THREE.MeshBasicMaterial({ color: 0xFFC928 }));
    head.position.y = 30; pin.add(head); scene.add(pin);
    lbl.start = mkLabel('Старт', 'v3-s'); lbl.start.pos = new THREE.Vector3();
    lbl.north = mkLabel('С', 'v3-n');
    phone = new THREE.Mesh(new THREE.SphereGeometry(5, 18, 14), new THREE.MeshBasicMaterial({ color: 0x69A9FF }));
    scene.add(phone);
    lbl.me = mkLabel('Я', 'v3-me');
    dtMark = new THREE.Mesh(new THREE.SphereGeometry(4, 16, 12), new THREE.MeshBasicMaterial({ color: 0xFF7A66 }));
    dtMark.visible = false; scene.add(dtMark);
    lbl.dt = mkLabel('DT', 'v3-dt');
    selMark = new THREE.Group();                                   // выбранная точка: белая точка в тёмном кольце
    selMark.add(new THREE.Mesh(new THREE.SphereGeometry(4.5, 16, 12), new THREE.MeshBasicMaterial({ color: 0x0E0E0D, depthTest: false })));
    selMark.add(new THREE.Mesh(new THREE.SphereGeometry(3, 16, 12), new THREE.MeshBasicMaterial({ color: 0xF4F2EC, depthTest: false })));
    selMark.renderOrder = 10; selMark.children.forEach((c) => { c.renderOrder = 10; });
    selMark.visible = false; scene.add(selMark);
  }
  // сколько метров в одной точке экрана на расстоянии d от камеры
  const mPerPx = (d) => 2 * d * Math.tan(camera.fov * D2R / 2) / Math.max(1, o.el.clientHeight);
  function scaleMarks() {
    const s = (obj) => obj.scale.setScalar(mPerPx(camera.position.distanceTo(obj.position)));
    s(pin); s(phone); s(dtMark); s(selMark);
    lbl.start.pos.set(pin.position.x, pin.scale.y * 40, pin.position.z);
    if (phone.visible) lbl.me.pos.copy(phone.position).y -= phone.scale.y * 4;
    if (dtMark.visible) lbl.dt.pos.copy(dtMark.position).y += dtMark.scale.y * 8;
    const mk = mPerPx(camera.position.distanceTo(model.position)) * 44 / 8;   // размах модели - 44 точки
    model.scale.setScalar(mk); modelRing.scale.setScalar(mk);
    lbl.alt.pos.copy(model.position).y += mk * 2;
  }

  // ---------------------------- модель F1B (размах ×4 - иначе не видно) ----
  function buildModel() {
    model = new THREE.Group();
    const y = new THREE.MeshLambertMaterial({ color: 0xFFC928, emissive: 0x3a2c00 });
    const d = new THREE.MeshLambertMaterial({ color: 0xF4F2EC });
    const fus = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.35, 5.2), d); fus.position.z = 0.6; model.add(fus);
    const wing = new THREE.Mesh(new THREE.BoxGeometry(8, 0.14, 0.9), y); wing.position.set(0, 0.2, -0.6); model.add(wing);
    const stab = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.1, 0.55), y); stab.position.set(0, 0.25, 3.0); model.add(stab);
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.9, 0.5), y); fin.position.set(0, 0.6, 3.0); model.add(fin);
    model.rotation.order = 'YXZ';
    scene.add(model);
    modelLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 1, 0)]),
      new THREE.LineDashedMaterial({ color: 0xF4F2EC, dashSize: 3, gapSize: 3, transparent: true, opacity: 0.7 }));
    scene.add(modelLine);
    modelRing = new THREE.Mesh(new THREE.RingGeometry(1.7, 2.0, 32), new THREE.MeshBasicMaterial({ color: 0xFFC928, transparent: true, opacity: 0.7, side: THREE.DoubleSide }));
    modelRing.rotation.x = -Math.PI / 2; scene.add(modelRing);
    lbl.alt = mkLabel('', 'v3-alt');
  }

  // ---------------------------- трек ---------------------------------------
  function disposeGroup(g) { while (g.children.length) { const c = g.children.pop(); c.geometry && c.geometry.dispose(); c.material && c.material.dispose(); } }
  function thinLine(v, color, px, opacity) {                      // линия толщиной px точек экрана
    if (THREE.Line2 && THREE.LineGeometry && THREE.LineMaterial) {
      const g = new THREE.LineGeometry(); g.setPositions(v.flatMap((p) => [p.x, p.y, p.z]));
      const m = new THREE.LineMaterial({ color, linewidth: px, transparent: opacity < 1, opacity, depthWrite: opacity >= 1 });
      m.resolution.set(Math.max(1, o.el.clientWidth), Math.max(1, o.el.clientHeight)); lineMats.push(m);
      const L = new THREE.Line2(g, m); L.computeLineDistances(); return L;
    }
    return new THREE.Line(new THREE.BufferGeometry().setFromPoints(v), new THREE.LineBasicMaterial({ color, transparent: opacity < 1, opacity }));
  }
  function buildTrack(i) {
    disposeGroup(trk); lineMats = [];
    pickPts = [];
    if (i < 1) return;
    const pts = o.pts().slice(0, i + 1).filter((p) => p.lat && p.lon && p.phase !== 'ground');
    pickPts = pts.map((p) => ({ p, v: toV(p.lat, p.lon, Math.max(0.3, p.alt)) }));   // для нажатия на линию
    if (pts.length < 2) return;
    const segs = [];
    let cur = null;
    pts.forEach((p) => {
      const ph = phaseKey(p);
      if (!cur || cur.ph !== ph) { cur = { ph, v: cur ? [cur.v[cur.v.length - 1]] : [] }; segs.push(cur); }
      cur.v.push(toV(p.lat, p.lon, Math.max(0.3, p.alt)));
    });
    for (const sg of segs) {                                       // плавно: кривая через точки, 2,5 точки экрана
      if (sg.v.length < 2) continue;
      const curve = new THREE.CatmullRomCurve3(sg.v, false, 'centripetal');
      trk.add(thinLine(curve.getPoints(Math.min(3000, sg.v.length * 6)), COLS[sg.ph], 2.5, 1));
    }
    const pos = [], col = [], c = new THREE.Color();
    for (let j = 1; j < pts.length; j++) {
      const A = toV(pts[j - 1].lat, pts[j - 1].lon, pts[j - 1].alt), B = toV(pts[j].lat, pts[j].lon, pts[j].alt);
      c.setHex(COLS[phaseKey(pts[j])]);
      pos.push(A.x, A.y, A.z, A.x, 0.3, A.z, B.x, B.y, B.z, B.x, B.y, B.z, A.x, 0.3, A.z, B.x, 0.3, B.z);
      for (let k = 0; k < 6; k++) col.push(c.r, c.g, c.b);
    }
    const cg = new THREE.BufferGeometry();
    cg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    cg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    trk.add(new THREE.Mesh(cg, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.10, side: THREE.DoubleSide, depthWrite: false })));
    trk.add(thinLine(pts.map((p) => toV(p.lat, p.lon, 0.2)), 0x05070a, 1.5, 0.5));   // тень на земле
    const dl = [];
    let next = 10;
    pts.forEach((p) => { if (p.t >= next) { next += 10; if (p.alt > 1) { const v = toV(p.lat, p.lon, p.alt); dl.push(v.x, 0.4, v.z, v.x, v.y, v.z); } } });
    const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.Float32BufferAttribute(dl, 3));
    trk.add(new THREE.LineSegments(dg, new THREE.LineBasicMaterial({ color: 0xF4F2EC, transparent: true, opacity: 0.22 })));
  }

  // ---------------------------- нажатие на линию: данные точки ------------
  const f1 = (x, d = 0) => (x == null || !isFinite(x) ? null : comma(x, d));
  function pickAt(x, y) {                                        // ближайший отрезок линии на экране -> ближняя его точка
    const w = o.el.clientWidth, h = o.el.clientHeight, v = new THREE.Vector3();
    const S = pickPts.map((q) => { v.copy(q.v).project(camera); return v.z > 1 ? null : [(v.x + 1) / 2 * w, (1 - v.y) / 2 * h]; });
    let best = null, bd = 24 * 24;                                 // ближе 24 точек экрана
    const near = (k, d) => { if (d < bd) { bd = d; best = pickPts[k]; } };
    for (let k = 0; k < S.length; k++) {
      const A = S[k]; if (!A) continue;
      near(k, (A[0] - x) ** 2 + (A[1] - y) ** 2);
      const B = S[k + 1]; if (!B) continue;
      const dx = B[0] - A[0], dy = B[1] - A[1], L = dx * dx + dy * dy;
      if (!L) continue;
      const u = Math.max(0, Math.min(1, ((x - A[0]) * dx + (y - A[1]) * dy) / L));
      near(u < 0.5 ? k : k + 1, (A[0] + u * dx - x) ** 2 + (A[1] + u * dy - y) ** 2);
    }
    return best;
  }
  function showPick(q) {
    sel = q; selMark.visible = true; selMark.position.copy(q.v);
    if (!card) {
      card = document.createElement('div'); card.className = 'v3-pick';
      card.addEventListener('click', (e) => { if (e.target.closest('.v3-pick-x')) hidePick(); });
      o.el.appendChild(card);
    }
    const p = q.p, cells = [
      ['высота', f1(p.alt), 'м'], ['над морем', f1(p.gpsAlt), 'м'], ['подъём', f1(p.vs, 1), 'м/с'],
      ['скорость', p.spd != null ? f1(p.spd * 3.6) : null, 'км/ч'], ['курс', f1(p.hdg), '°'], ['воздух', f1(p.temp, 1), '°C'],
      ['тангаж', f1(p.pitch), '°'], ['крен', f1(p.roll), '°'], ['серво', p.pos != null ? String(p.pos) : null, ''],
      ['спутники', p.sats != null ? String(p.sats) : null, ''], ['батарея', p.bat != null ? f1(p.bat, 2) : p.batPct != null ? String(p.batPct) : null, p.bat != null ? 'В' : '%'],
    ].filter((c) => c[1] != null);
    // места мало (маленькое 3D) - одна строка: время, высота, подъём, скорость. Все числа - на весь экран
    const small = o.el.clientHeight - coverTop(o.cover) < 420; card.style.display = small ? 'flex' : 'block'; card.classList.toggle('one', small);
    const cell = (c) => `<div><span>${tr(c[0])}</span><b>${c[2] === '°' ? c[1] + '°' : UI.unit(c[1], c[2] && tr(c[2]))}</b></div>`;
    card.innerHTML = small ? `<div><span>${PHASE[p.phase] ? tr(PHASE[p.phase].t) : ''}</span><b>${fmtTime(Math.max(0, p.t || 0))}</b></div>${cells.filter((c) => ['высота', 'подъём', 'скорость'].includes(c[0])).map(cell).join('')}<button type="button" class="v3-pick-x" aria-label="${tr('Закрыть')}">${UI.ic('close')}</button>`
      : `<div class="v3-pick-h"><b>${fmtTime(Math.max(0, p.t || 0))}</b><span>${PHASE[p.phase] ? tr(PHASE[p.phase].t) : ''}</span>`
      + `<button type="button" class="v3-pick-x" aria-label="${tr('Закрыть')}">${UI.ic('close')}</button></div>`
      + `<div class="v3-pick-g">${cells.map(cell).join('')}</div>`;
    o.el.classList.add('picking');
    if (small && card.scrollWidth > card.clientWidth) card.children[3].style.display = 'none';   // узкий экран: без скорости, крестик всегда внутри   // кнопки вида прячутся под карточкой
    // карточка внизу; точка под ней или под верхней плашкой - сдвигаю камеру, чтобы точка была между ними
    const h = o.el.clientHeight, cardTop = card.offsetTop, v = q.v.clone().project(camera), y = (1 - v.y) / 2 * h;
    const top = coverTop(o.cover);                                 // занято сверху: плашки поверх 3D
    if (y > cardTop - 24 || y < top + 16) {
      const want = (top + cardTop) / 2, up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
      const sh = up.multiplyScalar(-(y - want) * mPerPx(camera.position.distanceTo(q.v)));
      camera.position.add(sh); controls.target.add(sh); controls.update(); setFollow(false);
    }
  }
  function hidePick() { sel = null; selMark.visible = false; if (card) card.style.display = 'none'; o.el.classList.remove('picking'); }
  V.hidePick = hidePick;
  V.lang = () => { for (const k in lbl) if (lbl[k].t) lbl[k].el.textContent = tr(lbl[k].t); if (V.msg) msg(V.msg); if (sel) showPick(sel); V.update(true); };   // сменили язык
  V.pickInfo = (x, y) => ({ n: pickPts.length, hit: !!pickAt(x, y) });   // для проверки (tools, браузер)
  function bindPick() {                                           // нажатие = один палец, коротко, без сдвига
    const cv = renderer.domElement; let d0 = null, down = 0;
    cv.addEventListener('pointerdown', (e) => { if (e.isPrimary) down = 0; down++; d0 = down === 1 ? { x: e.clientX, y: e.clientY, t: performance.now() } : null; });   // два пальца - это щипок
    const up = () => { down = Math.max(0, down - 1); };
    cv.addEventListener('pointercancel', () => { up(); d0 = null; });
    cv.addEventListener('pointerup', (e) => {
      up();
      if (!d0 || Math.hypot(e.clientX - d0.x, e.clientY - d0.y) > 6 || performance.now() - d0.t > 400) { d0 = null; return; }   // это поворот камеры
      d0 = null;
      const r = cv.getBoundingClientRect(), q = pickAt(e.clientX - r.left, e.clientY - r.top);
      if (q) showPick(q); else hidePick();
    });
  }

  // ---------------------------- подписи (HTML поверх 3D) -------------------
  function mkLabel(text, cls) {
    const d = document.createElement('div'); d.className = 'v3-lbl ' + (cls || ''); d.textContent = text && tr(text);
    o.labels.appendChild(d); return { t: text, el: d, pos: new THREE.Vector3() };
  }
  let tmp = null;
  function placeLabels() {
    if (!tmp) tmp = new THREE.Vector3();
    const w = o.el.clientWidth, h = o.el.clientHeight;
    const low = h - barH() - 12, now = performance.now();          // ниже - кнопки вида
    if (!(now - V.covAt < 500)) { V.covAt = now; V.cov = coverTop(o.cover); }   // плашки сверху - не каждый кадр
    for (const k in lbl) {
      const L = lbl[k];
      if (L.hide || !origin) { L.el.style.display = 'none'; continue; }
      tmp.copy(L.pos).project(camera);
      const vis = tmp.z < 1 && Math.abs(tmp.x) < 1.1 && Math.abs(tmp.y) < 1.1 && (1 - tmp.y) / 2 * h < low && (1 - tmp.y) / 2 * h > V.cov + (k === 'alt' ? 0 : 8);
      L.el.style.display = vis ? '' : 'none';
      const ly = k === 'alt' ? Math.max(V.cov + 46, (1 - tmp.y) / 2 * h) : (1 - tmp.y) / 2 * h;   // подпись высоты не режется сверху
      const x = (tmp.x + 1) / 2 * w, mx = k === 'alt' && vis ? w - 20 - L.el.offsetWidth - (o.side ? o.side() : 0) : 1e9;   // высота не уходит за край: сдвигаю влево и выше, чтобы не закрыть «DT»
      if (vis) L.el.style.transform = `translate(${Math.min(mx, x)}px, ${x > mx ? Math.max(V.cov + 34, ly - 26) : ly}px)`;
    }
  }

  // ---------------------------- обновление по данным ----------------------
  V.update = function (force) {
    if (!V.ready) return;
    if (!origin) { if (o.pts().some((p) => p.lat && p.lon)) V.load(); return; }   // 3D открыли до взлёта - пришла первая точка
    const { i, s } = o.cur();
    const now = performance.now();
    if (force || i < builtIdx || (i !== builtIdx && now - lastBuild > 180)) { buildTrack(i); builtIdx = i; lastBuild = now; }
    else if (i !== builtIdx && !V.pend) { V.pend = setTimeout(() => { V.pend = null; V.update(); }, 200); }   // догнать позже
    if (!s || !s.lat) return;
    const m = toV(s.lat, s.lon, Math.max(0.6, s.alt) + 0.4);
    model.position.copy(m);
    model.rotation.y = -s.hdg * D2R;
    if (s.roll !== undefined) { model.rotation.z = -s.roll * D2R; model.rotation.x = s.pitch * D2R; }   // из записи датчика
    else {
      model.rotation.z = (s.phase === 'climb' || s.phase === 'glide') ? -0.3 : 0;      // крен в правом вираже
      model.rotation.x = s.phase === 'climb' ? 0.45 : s.phase === 'dt' ? -0.6 : 0;
    }
    modelLine.geometry.setFromPoints([new THREE.Vector3(m.x, 0.4, m.z), m]); modelLine.computeLineDistances();
    modelLine.visible = s.alt > 2;
    modelRing.position.set(m.x, 0.5, m.z);
    lbl.alt.el.textContent = Math.round(s.alt) + ' ' + tr('м');

    const dtP = o.dtT != null ? o.pts().find((p) => p.t >= o.dtT) : null;
    dtMark.visible = !!dtP && s.t >= o.dtT && !!dtP.lat;
    lbl.dt.hide = !dtMark.visible;
    if (dtMark.visible) dtMark.position.copy(toV(dtP.lat, dtP.lon, dtP.alt));

    const me = o.me && o.me();
    phone.visible = !!me; lbl.me.hide = !me;
    if (me) phone.position.copy(toV(me[0], me[1], 0.5));

    if (follow && prevModel) { const d = m.clone().sub(prevModel); camera.position.add(d); controls.target.add(d); }
    prevModel = m.clone();
  };

  // ---------------------------- виды камеры -------------------------------
  V.view = function (kind) {
    if (!V.ready || !center || !origin) return;
    const tgt = center.clone(); tgt.y = 30;
    const hf = 2 * Math.atan(Math.tan(camera.fov * D2R / 2) * Math.min(1, camera.aspect));
    const dist = span / (2 * Math.tan(hf / 2)) * 1.08;            // весь полёт влезает по ширине
    if (kind === 'top') { tgt.y = 0; camera.position.set(tgt.x, dist, tgt.z + 1); }
    else { camera.position.copy(tgt).add(new THREE.Vector3(-0.45, 0.5, 0.75).normalize().multiplyScalar(dist)); }
    controls.target.copy(tgt); controls.update();
    fitFree(kind === 'top');
    setFollow(false);
    o.viewBtns.forEach((b) => b.setAttribute('aria-pressed', b.dataset.v === kind));
    V.curView = kind;                                             // помню вид - чтобы перестроить при смене размера
  };
  // сколько точек экрана сверху занято плашками поверх 3D (o.cover)
  function coverTop(sel) {
    const er = o.el.getBoundingClientRect(); let top = 0;
    if (sel) document.querySelectorAll(sel).forEach((e) => { if (e.offsetParent) top = Math.max(top, e.getBoundingClientRect().bottom - er.top + 8); });
    return top;
  }
  // весь полёт, старт и телефон - в свободной части экрана: ниже плашек, выше кнопок вида
  function fitFree(fromTop) {
    const w = o.el.clientWidth, h = o.el.clientHeight;
    if (!w || !h) return;
    const P = o.pts().filter((p) => p.lat && p.lon).map((p) => toV(p.lat, p.lon, Math.max(0, p.alt || 0)));
    const me = o.me && o.me(); if (me) P.push(toV(me[0], me[1], 0));
    P.push(new THREE.Vector3(0, 0, 0));
    const last = o.pts()[o.pts().length - 1];
    if (o.live && !(last && last.phase === 'landed')) {               // полёт идёт - запас места: 150 м вокруг и 120 м вверх
      [[75, 0, 0], [-75, 0, 0], [0, 0, 75], [0, 0, -75], [0, 120, 0]].forEach((q) => P.push(new THREE.Vector3(center.x + q[0], q[1], center.z + q[2])));
    }
    const side = o.side ? o.side() : 0, wf = w - side;                // справа - столбик кнопок
    const T = coverTop(o.cover) + 36, B = h - 12 - barH(), v = new THREE.Vector3();   // 36 - подпись высоты над моделью
    if (B - T < 60) return;                                        // места нет - вид как есть
    const minD = Math.max(controls.minDistance * 2, fromTop ? 2.2 * P.reduce((a, p) => Math.max(a, p.y), 0) : 0);   // сверху камера всегда заметно выше полёта
    for (let k = 0; k < 12; k++) {
      camera.updateMatrixWorld();
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      for (const p of P) {
        v.copy(p).project(camera);
        const x = (v.x + 1) / 2 * w, y = (1 - v.y) / 2 * h;
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      }
      const d = camera.position.distanceTo(controls.target), q = Math.max((x1 - x0) / (wf - 56), (y1 - y0) / (B - T));
      const nd = Math.min(controls.maxDistance, Math.max(minD, d * Math.min(3, Math.max(0.6, q))));
      const m = mPerPx(d), R = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0), U = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
      const sh = R.multiplyScalar(((x0 + x1) / 2 - wf / 2) * m).add(U.multiplyScalar(((T + B) / 2 - (y0 + y1) / 2) * m));
      const off = camera.position.clone().sub(controls.target).setLength(nd);
      controls.target.add(sh); camera.position.copy(controls.target).add(off); controls.update();
    }
  }
  const barH = () => { const t = o.el.querySelector('.tools'); return t && t.offsetHeight ? o.el.clientHeight - t.offsetTop : 28; };   // занято снизу: кнопки вида или край панели
  function setFollow(on) {
    follow = on;
    if (on) V.curView = null;
    o.followBtns.forEach((b) => b.setAttribute('aria-pressed', on));
    if (on) o.viewBtns.forEach((b) => b.setAttribute('aria-pressed', false));
  }
  V.follow = function () {
    if (!V.ready) return;
    const m = model.position.clone();
    const off = camera.position.clone().sub(controls.target).setLength(150);
    controls.target.copy(m); camera.position.copy(m).add(off); controls.update();
    prevModel = m; setFollow(true);
  };
  V.resize = function () {
    if (!V.ready) return;
    const w = o.el.clientWidth, h = o.el.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix();
    lineMats.forEach((m) => m.resolution.set(w, h));
  };
  if (window.ResizeObserver) new ResizeObserver(() => V.resize()).observe(o.el);   // окно 3D поменяло размер (полный экран, панель) - холст за ним
  function loop() {
    requestAnimationFrame(loop);
    if (!V.on) return;
    controls.update();
    scaleMarks();                                                  // метки и модель - постоянного размера на экране
    renderer.render(scene, camera);
    placeLabels();
  }
  return V;
}

// ---------------------------- 3D на карте пульта ----------------------------
const V3 = make3D({
  el: $('#view3d'), msg: $('#v3msg'), labels: $('#v3labels'),
  pts: () => (MODE === 'real' ? LIVE.pts : FLIGHT.pts),
  cur: () => { if (MODE === 'real') { const n = LIVE.pts.length - 1; return { i: n, s: LIVE.pts[n] }; } const s = sampleAt(S.sim); return { i: s.i === undefined ? -1 : s.i, s }; },
  me: () => S.me,
  get dtT() { return MODE === 'real' ? LIVE.dtT : DT_AT; },   // момент DT: в живом режиме - когда таймер сказал DT
  viewBtns: $$('#v3tools [data-v], #v3full [data-v]'), followBtns: $$('#v3tools [data-follow], #v3full [data-follow]'),
  live: true,
  cover: '#scr-pult .mtop, #hud', side: () => ($('#view3d').classList.contains('full') ? 0 : 62),                       // плашки поверх 3D - точку не прятать под ними
});
