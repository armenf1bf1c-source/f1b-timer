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
let threeLoading = null;
function loadThree() {
  if (window.THREE && THREE.OrbitControls) return Promise.resolve();
  if (threeLoading) return threeLoading;
  const add = (src) => new Promise((ok, err) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = err; document.head.appendChild(s); });
  threeLoading = add('https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js')
    .then(() => add('https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/controls/OrbitControls.js'));
  return threeLoading;
}

// o: { el, msg, labels, pts(), cur() -> {i, s}, me() -> [lat,lon]|null, dtT, viewBtns, followBtn }
function make3D(o) {
  const V = { on: false, ready: false };
  const COLS = { climb: 0xFFC928, glide: 0x34D399, dt: 0xF87171 };
  let renderer, scene, camera, controls, model, trk, dtMark, phone, modelLine, modelRing, ground = [];
  let builtIdx = -2, lastBuild = 0, follow = false, prevModel = null, center = null, span = 400, origin = null;
  const lbl = {};
  const toV = (lat, lon, y = 0) => new THREE.Vector3((lon - origin[1]) * 111320 * Math.cos(origin[0] * D2R), y, -(lat - origin[0]) * 111320);
  const phaseKey = (p) => (p.phase === 'landed' || p.phase === 'ground' ? 'dt' : p.phase);

  V.init = async function () {
    o.msg.textContent = 'Загружаю 3D…';
    try { await loadThree(); } catch (e) { o.msg.textContent = '3D не загрузился — нужен интернет один раз'; return; }
    o.msg.textContent = '';
    renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.outputEncoding = THREE.sRGBEncoding;
    o.el.insertBefore(renderer.domElement, o.el.firstChild);
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0A0D12);
    scene.fog = new THREE.Fog(0x0A0D12, 1400, 3200);
    camera = new THREE.PerspectiveCamera(42, 1, 1, 6000);
    controls = new THREE.OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true; controls.dampingFactor = 0.08;
    controls.maxPolarAngle = Math.PI * 0.49; controls.minDistance = 25; controls.maxDistance = 3000;
    controls.addEventListener('start', () => setFollow(false));
    scene.add(new THREE.HemisphereLight(0xe6eeff, 0x2a3326, 0.95));
    const sun = new THREE.DirectionalLight(0xffffff, 0.7); sun.position.set(-300, 600, 250); scene.add(sun);
    const base = new THREE.Mesh(new THREE.PlaneGeometry(8000, 8000), new THREE.MeshBasicMaterial({ color: 0x10151c }));
    base.rotation.x = -Math.PI / 2; base.position.y = -0.6; scene.add(base);
    const grid = new THREE.GridHelper(4000, 80, 0x1d2430, 0x1d2430); grid.position.y = -0.5; scene.add(grid);
    buildStatic();
    buildModel();
    trk = new THREE.Group(); scene.add(trk);
    V.ready = true;
    V.resize();
    V.load();
    loop();
  };

  // Новый полёт (или первый запуск): земля, центр, камера
  V.load = function () {
    if (!V.ready) return;
    const pts = o.pts().filter((p) => p.lat && p.lon);
    const cv = renderer.domElement;
    if (!pts.length) { o.msg.textContent = 'В записи нет GPS-позиции — 3D не построить'; origin = null; trk.visible = model.visible = false; cv.style.visibility = 'hidden'; o.labels.innerHTML = ''; return; }
    o.msg.textContent = ''; trk.visible = model.visible = true; cv.style.visibility = '';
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
    const g = cv.getContext('2d'); g.fillStyle = '#1a2029'; g.fillRect(0, 0, cv.width, cv.height);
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
  function buildStatic() {
    const pin = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 14, 8), new THREE.MeshLambertMaterial({ color: 0xFFC928 }));
    pole.position.y = 7; pin.add(pole);
    const head = new THREE.Mesh(new THREE.SphereGeometry(2.4, 16, 12), new THREE.MeshLambertMaterial({ color: 0xFFC928 }));
    head.position.y = 15; pin.add(head); scene.add(pin);
    lbl.start = mkLabel('СТАРТ', 'v3-s'); lbl.start.pos = new THREE.Vector3(0, 19, 0);
    lbl.north = mkLabel('С', 'v3-n');
    phone = new THREE.Mesh(new THREE.SphereGeometry(3, 18, 14), new THREE.MeshLambertMaterial({ color: 0x60A5FA, emissive: 0x1d3f74 }));
    scene.add(phone);
    lbl.me = mkLabel('Я', 'v3-me');
    dtMark = new THREE.Mesh(new THREE.SphereGeometry(2.6, 16, 12), new THREE.MeshLambertMaterial({ color: 0xF87171, emissive: 0x5a1010 }));
    dtMark.visible = false; scene.add(dtMark);
    lbl.dt = mkLabel('DT', 'v3-dt');
  }

  // ---------------------------- модель F1B (размах ×4 - иначе не видно) ----
  function buildModel() {
    model = new THREE.Group();
    const y = new THREE.MeshLambertMaterial({ color: 0xFFC928, emissive: 0x3a2c00 });
    const d = new THREE.MeshLambertMaterial({ color: 0xF2F4F7 });
    const fus = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.35, 5.2), d); fus.position.z = 0.6; model.add(fus);
    const wing = new THREE.Mesh(new THREE.BoxGeometry(8, 0.14, 0.9), y); wing.position.set(0, 0.2, -0.6); model.add(wing);
    const stab = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.1, 0.55), y); stab.position.set(0, 0.25, 3.0); model.add(stab);
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.9, 0.5), y); fin.position.set(0, 0.6, 3.0); model.add(fin);
    model.rotation.order = 'YXZ';
    scene.add(model);
    modelLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 1, 0)]),
      new THREE.LineDashedMaterial({ color: 0xF2F4F7, dashSize: 3, gapSize: 3, transparent: true, opacity: 0.7 }));
    scene.add(modelLine);
    modelRing = new THREE.Mesh(new THREE.RingGeometry(3.2, 4.4, 32), new THREE.MeshBasicMaterial({ color: 0xFFC928, transparent: true, opacity: 0.8, side: THREE.DoubleSide }));
    modelRing.rotation.x = -Math.PI / 2; scene.add(modelRing);
    lbl.alt = mkLabel('', 'v3-alt');
  }

  // ---------------------------- трек ---------------------------------------
  function disposeGroup(g) { while (g.children.length) { const c = g.children.pop(); c.geometry && c.geometry.dispose(); c.material && c.material.dispose(); } }
  function buildTrack(i) {
    disposeGroup(trk);
    if (i < 1) return;
    const pts = o.pts().slice(0, i + 1).filter((p) => p.lat && p.lon && p.phase !== 'ground');
    if (pts.length < 2) return;
    const segs = [];
    let cur = null;
    pts.forEach((p) => {
      const ph = phaseKey(p);
      if (!cur || cur.ph !== ph) { cur = { ph, v: cur ? [cur.v[cur.v.length - 1]] : [] }; segs.push(cur); }
      cur.v.push(toV(p.lat, p.lon, Math.max(0.8, p.alt)));
    });
    for (const sg of segs) {
      if (sg.v.length < 2) continue;
      const curve = new THREE.CatmullRomCurve3(sg.v, false, 'centripetal');
      trk.add(new THREE.Mesh(new THREE.TubeGeometry(curve, Math.min(1500, sg.v.length * 3), 0.75, 6, false),
        new THREE.MeshLambertMaterial({ color: COLS[sg.ph], emissive: COLS[sg.ph], emissiveIntensity: 0.25 })));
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
    trk.add(new THREE.Mesh(cg, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false })));
    trk.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts.map((p) => toV(p.lat, p.lon, 0.4))),
      new THREE.LineBasicMaterial({ color: 0x05070a, transparent: true, opacity: 0.75 })));
    const dl = [];
    let next = 10;
    pts.forEach((p) => { if (p.t >= next) { next += 10; if (p.alt > 1) { const v = toV(p.lat, p.lon, p.alt); dl.push(v.x, 0.4, v.z, v.x, v.y, v.z); } } });
    const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.Float32BufferAttribute(dl, 3));
    trk.add(new THREE.LineSegments(dg, new THREE.LineBasicMaterial({ color: 0xF2F4F7, transparent: true, opacity: 0.35 })));
  }

  // ---------------------------- подписи (HTML поверх 3D) -------------------
  function mkLabel(text, cls) {
    const d = document.createElement('div'); d.className = 'v3-lbl ' + (cls || ''); d.textContent = text;
    o.labels.appendChild(d); return { el: d, pos: new THREE.Vector3() };
  }
  let tmp = null;
  function placeLabels() {
    if (!tmp) tmp = new THREE.Vector3();
    const w = o.el.clientWidth, h = o.el.clientHeight;
    for (const k in lbl) {
      const L = lbl[k];
      if (L.hide || !origin) { L.el.style.display = 'none'; continue; }
      tmp.copy(L.pos).project(camera);
      const vis = tmp.z < 1 && Math.abs(tmp.x) < 1.1 && Math.abs(tmp.y) < 1.1;
      L.el.style.display = vis ? '' : 'none';
      if (vis) L.el.style.transform = `translate(${(tmp.x + 1) / 2 * w}px, ${(1 - tmp.y) / 2 * h}px)`;
    }
  }

  // ---------------------------- обновление по данным ----------------------
  V.update = function (force) {
    if (!V.ready || !origin) return;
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
    lbl.alt.pos.set(m.x, m.y + 7, m.z);
    lbl.alt.el.textContent = Math.round(s.alt) + ' м';

    const dtP = o.dtT != null ? o.pts().find((p) => p.t >= o.dtT) : null;
    dtMark.visible = !!dtP && s.t >= o.dtT && !!dtP.lat;
    lbl.dt.hide = !dtMark.visible;
    if (dtMark.visible) { dtMark.position.copy(toV(dtP.lat, dtP.lon, dtP.alt)); lbl.dt.pos.copy(dtMark.position).y += 6; }

    const me = o.me && o.me();
    phone.visible = !!me; lbl.me.hide = !me;
    if (me) { phone.position.copy(toV(me[0], me[1], 3)); lbl.me.pos.copy(phone.position).y -= 2; }

    if (follow && prevModel) { const d = m.clone().sub(prevModel); camera.position.add(d); controls.target.add(d); }
    prevModel = m.clone();
  };

  // ---------------------------- виды камеры -------------------------------
  V.view = function (kind) {
    if (!V.ready || !center) return;
    const tgt = center.clone(); tgt.y = 30;
    const hf = 2 * Math.atan(Math.tan(camera.fov * D2R / 2) * Math.min(1, camera.aspect));
    const dist = span / (2 * Math.tan(hf / 2)) * 1.08;            // весь полёт влезает по ширине
    if (kind === 'top') { tgt.y = 0; camera.position.set(tgt.x, dist, tgt.z + 1); }
    else { camera.position.copy(tgt).add(new THREE.Vector3(-0.45, 0.5, 0.75).normalize().multiplyScalar(dist)); }
    controls.target.copy(tgt); controls.update();
    setFollow(false);
    o.viewBtns.forEach((b) => b.classList.toggle('on', b.dataset.v === kind));
    V.curView = kind;                                             // помню вид - чтобы перестроить при смене размера
  };
  function setFollow(on) {
    follow = on;
    if (on) V.curView = null;
    o.followBtn.classList.toggle('on', on);
    if (on) o.viewBtns.forEach((b) => b.classList.remove('on'));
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
  };
  function loop() {
    requestAnimationFrame(loop);
    if (!V.on) return;
    controls.update();
    const k = Math.min(7, Math.max(1, camera.position.distanceTo(model.position) / 110));   // модель видно издалека
    model.scale.setScalar(k); modelRing.scale.setScalar(k);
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
  viewBtns: $$('#v3tools [data-v]'), followBtn: $('#v3follow'),
});
