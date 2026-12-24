// ============================================================================
//  f1b3d.js - 3D-модели: самолёт F1B и пульт. Одни и те же везде: калибровка, полёт в 3D,
//  а картинки для меню, карты и заставки (папка img) сняты с них же - tools/app_model_v1.py.
//  Форма - по фотографиям настоящих F1B: размах 1740 мм, хвостовая балка 740 мм, площадь 19 дм2.
//  Размеры в мм. Нос смотрит в -Z, верх +Y, правое крыло +X.
//  F1B3D.plane(T) -> Group: userData.prop('fly'|'fold'), .dt(true) - стабилизатор поднят, .blades - крутить
//  F1B3D.pult(T)  -> Group
//  F1B3D.light(T, scene, renderer) - свет и отражения
// ============================================================================
(function () {
'use strict';
const D = Math.PI / 180;
// цвета пишем как на экране, а three.js r128 считает в линейных
const mat = (T, o) => { const m = new T.MeshStandardMaterial(o); m.color.convertSRGBToLinear(); m.emissive.convertSRGBToLinear(); return m; };
// профиль крыла: тонкий, выгнутый. t - доля хорды, верх и низ в долях хорды
const up = (t) => 0.105 * Math.sqrt(t) * (1 - t) * 1.45 + 0.058 * 4 * t * (1 - t) * 0.72;
const lo = (t) => -0.022 * Math.sqrt(t) * (1 - t) * 3 + 0.036 * 4 * t * (1 - t);

// сгладить: соседние грани делят вершины. rows - ряды точек [[x,y,z],...]
function skin(T, rows, mt) {
  const p = [], ix = [], n = rows[0].length;
  rows.forEach((r) => r.forEach((v) => p.push(...v)));
  for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < n - 1; j++) { const a = i * n + j, b = a + n; ix.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setIndex(ix); g.computeVertexNormals();
  return new T.Mesh(g, mt);
}
const range = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n);

// слить детали одного цвета в одну сетку: иначе на телефоне сотня отдельных рисований
function merge(T, grp) {
  const by = new Map(); grp.updateMatrixWorld(true); const inv = grp.matrixWorld.clone().invert();
  grp.traverse((o) => { if (o.isMesh) { if (!by.has(o.material)) by.set(o.material, []); by.get(o.material).push(o); } });
  const out = [];
  by.forEach((list, mt) => {
    const p = [], n = [], ix = [];
    list.forEach((o) => {
      const g = o.geometry; if (!g.attributes.normal) g.computeVertexNormals();
      g.applyMatrix4(inv.clone().multiply(o.matrixWorld)); const b = p.length / 3, a = g.attributes.position.array, c = g.attributes.normal.array;
      for (let i = 0; i < a.length; i++) { p.push(a[i]); n.push(c[i]); }
      if (g.index) for (const i of g.index.array) ix.push(i + b); else for (let i = 0; i < a.length / 3; i++) ix.push(i + b);
      g.dispose();
    });
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(n, 3)); g.setIndex(ix);
    out.push(new T.Mesh(g, mt));
  });
  while (grp.children.length) grp.remove(grp.children[0]);
  out.forEach((m) => grp.add(m)); return grp;
}

// несущая поверхность из сечений st: [{x, y, z - передняя кромка, c - хорда, k - выпуклость}]
function surface(T, grp, st, M, ribStep, box) {
  const at = (s, t, f, d) => [s.x, s.y + f(t) * s.c * s.k + (d || 0), s.z + t * s.c];
  for (let i = 0; i < st.length - 1; i++) {
    const A = st[i], B = st[i + 1], m = B.m || M.cover, N = 10;
    const S = range(0, 1, 6).map((u) => { const o = {}; for (const q of ['x', 'y', 'z', 'c', 'k']) o[q] = A[q] + (B[q] - A[q]) * u; return o; });
    grp.add(skin(T, S.map((s) => range(0, 1, N).map((v) => at(s, v * v * box, up))), M.carbon));         // лонжеронный носок: карбон
    grp.add(skin(T, S.map((s) => range(0, 1, 4).map((v) => at(s, v * box, lo))), M.carbon));
    grp.add(skin(T, S.map((s) => range(box, 0.965, N).map((t) => at(s, t, up))), m));                    // обшивка
    grp.add(skin(T, S.map((s) => range(box, 0.965, N).map((t) => at(s, t, lo))), m));
    grp.add(skin(T, S.map((s) => [0.955, 1].map((t) => at(s, t, up, 0.5))), M.carbon));                  // задняя кромка
    if (!ribStep) continue;
    // нервюры - тонкие полоски под обшивкой
    const len = Math.hypot(B.x - A.x, B.y - A.y), n = Math.max(1, Math.round(len / ribStep));
    for (let r = 0; r <= n; r++) {
      const u = r / n, w = (r === 0 || r === n ? 2.4 : 1.1) / len, two = [Math.max(0, u - w), Math.min(1, u + w)].map((q) => { const o = {}; for (const z of ['x', 'y', 'z', 'c', 'k']) o[z] = A[z] + (B[z] - A[z]) * q; return o; });
      grp.add(skin(T, two.map((s) => range(box, 0.96, 8).map((t) => at(s, t, up, 0.45))), M.rib));
      grp.add(skin(T, two.map((s) => range(box, 0.96, 8).map((t) => at(s, t, lo, -0.45))), M.rib));
    }
  }
  const E = st[st.length - 1];                                                                            // законцовка
  grp.add(skin(T, [range(0, 1, 12).map((t) => at(E, t, up)), range(0, 1, 12).map((t) => at(E, t, lo))], M.carbon));
}
// труба вдоль Z: list - [z, радиус]
function tube(T, list, mt, seg) {
  const n = seg || 28, rows = list.map(([z, r]) => range(0, 360, n).map((a) => [Math.cos(a * D) * r, Math.sin(a * D) * r, z]));
  return skin(T, rows, mt);
}
// лопасть: L - длина, наклон сечений от корня к концу уменьшается
function blade(T, mt) {
  const L = 292, w = (u) => u < 0.12 ? 7 + u * 90 : 6 + 41 * Math.pow(Math.sin(Math.PI * Math.pow((u - 0.02) / 1.0, 0.78)), 0.8);
  return skin(T, range(0, 1, 26).map((u) => {
    const r = 14 + u * L, c = Math.max(1.5, w(u)), an = (62 - 44 * Math.pow(u, 0.6)) * D, th = 5 * (1 - u * 0.75);
    const loop = [[-0.5, 0], [-0.3, 0.8], [0, 1], [0.3, 0.7], [0.5, 0], [0.2, 0.15], [-0.2, 0.2], [-0.5, 0]];
    return loop.map(([a, b]) => { const p = a * c, q = b * th + 0.05 * c * (1 - 4 * a * a); return [p * Math.cos(an) - q * Math.sin(an), r, p * Math.sin(an) + q * Math.cos(an)]; });
  }), mt);
}

// lite - без нервюр: когда модель на экране маленькая, их всё равно не видно
function plane(T, lite) {
  const two = T.DoubleSide, G = new T.Group(), body = new T.Group(), M = {
    carbon: mat(T, { color: 0x23262b, roughness: 0.38, metalness: 0.35, side: two }),
    cover: mat(T, { color: 0xe6e3da, roughness: 0.5, metalness: 0, side: two, envMapIntensity: 0.5 }),
    tip: mat(T, { color: 0xf5b300, roughness: 0.5, metalness: 0, side: two, envMapIntensity: 0.4 }),
    rib: mat(T, { color: 0x8d8878, roughness: 0.8, side: two }),
    kev: mat(T, { color: 0x7a4524, roughness: 0.3, metalness: 0.25, side: two }),
    alu: mat(T, { color: 0xd4d7db, roughness: 0.25, metalness: 0.9, side: two }),
    wood: mat(T, { color: 0xdcb578, roughness: 0.45, side: two }),
  };
  G.add(body);
  const add = (o) => (body.add(o), o);
  // крыло: центроплан почти плоский, концы подняты, как на фото
  const y0 = 41, z0 = -82;
  for (const q of [1, -1]) {
    const half = new T.Group(); body.add(half);
    surface(T, half, [
      { x: 0, y: y0, z: z0, c: 104, k: 1 },
      { x: q * 535, y: y0 + 26, z: z0 + 1, c: 100, k: 1 },
      { x: q * 860, y: y0 + 142, z: z0 + 15, c: 74, k: 0.95, m: M.tip },
    ], M, lite ? 0 : 36, 0.27);
  }
  // фюзеляж: моторная труба (внутри резина), переходник, хвостовая балка
  add(tube(T, [[-262, 13], [-256, 16], [226, 16], [232, 14]], M.kev));
  add(tube(T, [[-268, 0], [-268, 16.4], [-250, 16.8], [-250, 15]], M.alu));
  add(tube(T, [[222, 16.6], [238, 16.6], [262, 8.2], [262, 6]], M.alu));
  add(tube(T, [[250, 7.2], [980, 3.4], [980, 0]], M.carbon, 18));
  // пилон под крылом и таймер на нём
  const sh = new T.Shape(); sh.moveTo(-132, 12); sh.quadraticCurveTo(-100, 40, -78, 44); sh.lineTo(16, 42); sh.quadraticCurveTo(40, 30, 62, 12); sh.closePath();
  const py = new T.Mesh(new T.ExtrudeGeometry(sh, { depth: 13, bevelEnabled: true, bevelSize: 2, bevelThickness: 2, bevelSegments: 3, curveSegments: 10 }), M.kev);
  py.rotation.y = -Math.PI / 2; py.position.x = 6.5; add(py);
  const pl = new T.Mesh(new T.BoxGeometry(2, 17, 46), M.alu); pl.position.set(9.6, 26, -48); add(pl);
  // винт: лопасти раскрыты в моторном полёте и сложены вдоль трубы в планировании
  const hub = new T.Group(); hub.position.z = -278; G.add(hub);
  hub.add(tube(T, [[10, 15], [0, 15.5], [-10, 13.5], [-20, 8], [-25, 0]], M.alu));
  const bl = [0, 180].map((a) => { const h = new T.Group(), b = blade(T, M.wood), arm = new T.Mesh(new T.CylinderGeometry(3.4, 3.4, 26, 10), M.alu); h.rotation.z = a * D; arm.position.y = 16; b.position.y = 12; const f = new T.Group(); f.add(arm, b); h.add(f); hub.add(h); return f; });
  // киль перед стабилизатором
  const F = [[0, 806, 72], [96, 834, 50]], fin = new T.Group(); body.add(fin);
  const fr = ([y, z, c], x) => range(0, 1, 8).map((t) => [x * Math.sin(Math.PI * Math.sqrt(t)) * 2.6, y + 3, z + t * c]);
  for (const x of [1, -1]) { fin.add(skin(T, F.map((f) => fr(f, x)), M.cover)); fin.add(skin(T, F.map((f) => range(0, 0.24, 3).map((t) => [x * (Math.sin(Math.PI * Math.sqrt(t)) * 2.6 + 0.4), f[0] + 3, f[1] + t * f[2]])), M.carbon)); }
  for (const u of [0.02, 0.33, 0.66, 0.98]) for (const x of [1, -1]) {
    const at = (v) => { const f = [0, 1, 2].map((i) => F[0][i] + (F[1][i] - F[0][i]) * v); return range(0.2, 1, 6).map((t) => [x * (Math.sin(Math.PI * Math.sqrt(t)) * 2.6 + 0.5), f[0] + 3, f[1] + t * f[2]]); };
    fin.add(skin(T, [at(Math.max(0, u - 0.012)), at(Math.min(1, u + 0.012))], M.rib));
  }
  // стабилизатор: в DT задняя кромка поднимается
  const st = new T.Group(); st.position.set(0, 9, 896); G.add(st);
  for (const q of [1, -1]) surface(T, st, [{ x: 0, y: 0, z: 0, c: 84, k: 0.62 }, { x: q * 150, y: 0, z: 1, c: 82, k: 0.62 }, { x: q * 222, y: 0, z: 9, c: 66, k: 0.6, m: M.tip }], M, lite ? 0 : 34, 0.22);
  const mt = new T.Mesh(new T.BoxGeometry(12, 7, 40), M.carbon); mt.position.set(0, 5, 916); add(mt);
  merge(T, body); merge(T, st); bl.forEach((f) => merge(T, f));
  G.userData = {
    blades: hub,
    prop(k) { const f = k === 'fold'; hub.rotation.z = f ? Math.PI / 2 : 0.5; bl.forEach((b) => { b.rotation.x = f ? 84 * D : 6 * D; }); },
    dt(v) { st.rotation.x = v ? -42 * D : 0; },
  };
  G.userData.prop('fly');
  return G;
}

// пульт: корпус, экран, три кнопки, антенна (форма - как на прежнем рисунке)
function rbox(T, w, h, d, r, mt) {
  const s = new T.Shape(), x = w / 2, y = h / 2;
  s.moveTo(-x + r, -y); s.lineTo(x - r, -y); s.quadraticCurveTo(x, -y, x, -y + r); s.lineTo(x, y - r); s.quadraticCurveTo(x, y, x - r, y); s.lineTo(-x + r, y); s.quadraticCurveTo(-x, y, -x, y - r); s.lineTo(-x, -y + r); s.quadraticCurveTo(-x, -y, -x + r, -y);
  const g = new T.ExtrudeGeometry(s, { depth: d, bevelEnabled: true, bevelSize: 2.2, bevelThickness: 2.2, bevelSegments: 5, curveSegments: 14 }); g.translate(0, 0, -d / 2);
  return new T.Mesh(g, mt);
}
function screenTex(T) {                              // что на экране: стрелка на модель и расстояние
  const c = document.createElement('canvas'); c.width = 240; c.height = 320; const g = c.getContext('2d');
  g.fillStyle = '#0E0E0D'; g.fillRect(0, 0, 240, 320);
  g.strokeStyle = '#6E6B63'; g.lineWidth = 4; g.beginPath(); g.arc(120, 122, 84, 0, 7); g.stroke();
  g.fillStyle = '#FFC928'; g.translate(120, 122); g.rotate(0.6); g.beginPath(); g.moveTo(0, -66); g.lineTo(34, 48); g.lineTo(0, 28); g.lineTo(-34, 48); g.closePath(); g.fill(); g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = '#F4F2EC'; g.font = '300 62px "Science Gothic",Arial'; g.textAlign = 'center'; g.fillText('224', 120, 288);
  const t = new T.CanvasTexture(c); t.encoding = T.sRGBEncoding; return t;
}
function pult(T) {
  const G = new T.Group();
  const body = mat(T, { color: 0x3a3d42, roughness: 0.5, metalness: 0.15 }), dark = mat(T, { color: 0x15161a, roughness: 0.35, metalness: 0.2 }), btn = mat(T, { color: 0xd9d6cc, roughness: 0.5 }), yel = mat(T, { color: 0xffbe14, roughness: 0.45 });
  G.add(rbox(T, 72, 112, 17, 10, body));
  const fr = rbox(T, 56, 64, 1.5, 4, dark); fr.position.set(0, 16, 10.6); G.add(fr);
  const sc = new T.Mesh(new T.PlaneGeometry(46, 58), new T.MeshBasicMaterial({ map: screenTex(T) })); sc.position.set(0, 16, 13.8); G.add(sc);
  [-20, 0, 20].forEach((x, i) => { const b = new T.Mesh(new T.CylinderGeometry(7, 7.6, 6, 30), i === 1 ? yel : btn); b.rotation.x = Math.PI / 2; b.position.set(x, -37, 12); G.add(b); });
  const base = new T.Mesh(new T.CylinderGeometry(5, 5.6, 14, 20), dark); base.position.set(23, 64, 0); G.add(base);
  const an = new T.Mesh(new T.CylinderGeometry(3, 3.8, 34, 18), dark); an.position.set(23, 87, 0); G.add(an);
  return G;
}

// свет: небо, солнце и «комната» со светлыми панелями для отражений
function light(T, scene, renderer, k) {
  k = k || 1;
  scene.add(new T.HemisphereLight(0xf3f6ff, 0x5a574d, 0.36 * k));
  const sun = new T.DirectionalLight(0xfff4e0, 0.95 * k); sun.position.set(-700, 1400, 300); scene.add(sun);
  if (!renderer) return;
  const room = new T.Scene(); room.background = new T.Color(0x55575a);
  const pan = (x, y, z, w, h, c) => { const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: c, side: T.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); room.add(m); };
  pan(0, 10, 0, 14, 9, 0xffffff); pan(-10, 4, 2, 6, 8, 0xe8f0ff); pan(10, 3, -3, 4, 8, 0xfff2dc); pan(0, -10, 0, 20, 20, 0x3c3a34);
  const pm = new T.PMREMGenerator(renderer); scene.environment = pm.fromScene(room, 0.03).texture; pm.dispose();
}
// ---- живая сцена в калибровке. mode: spin - крутится во все стороны, align - телефон над моделью,
//      hz - модель сзади, наклон как у настоящей. Одна на приложение: телефон не любит много WebGL.
function phone(T) {
  const G = new T.Group(), dark = mat(T, { color: 0x1b1c20, roughness: 0.3, metalness: 0.3 });
  G.add(rbox(T, 150, 300, 12, 26, dark));
  const c = document.createElement('canvas'); c.width = 200; c.height = 420; const g = c.getContext('2d');
  g.fillStyle = '#0E0E0D'; g.fillRect(0, 0, 200, 420); g.fillStyle = '#FFC928'; g.beginPath(); g.moveTo(100, 90); g.lineTo(158, 262); g.lineTo(100, 224); g.lineTo(42, 262); g.closePath(); g.fill();
  const t = new T.CanvasTexture(c); t.encoding = T.sRGBEncoding;
  const sc = new T.Mesh(new T.PlaneGeometry(136, 284), new T.MeshBasicMaterial({ map: t })); sc.position.z = 8.6; G.add(sc);
  return G;
}
const stage = {
  el: null, r: null, ok: false, busy: false, bad: false, on: false, kind: 'timer', mode: 'spin', run: false, pitch: 0, roll: 0, a: 0.6, last: 0,
  async show(el, kind, mode) {
    Object.assign(this, { el, kind, mode, on: true });
    if (this.ok) { this.put(); return; }
    if (this.busy) return; this.busy = true;
    try { await loadThree(); this.make(); this.ok = true; this.put(); } catch (e) { this.bad = true; el.classList.add('flat'); }   // нет WebGL - остаётся картинка
    this.busy = false;
  },
  make() {
    const T = THREE, r = this.r = new T.WebGLRenderer({ antialias: true, alpha: true }); r.setPixelRatio(Math.min(2.5, window.devicePixelRatio || 1)); r.setClearColor(0, 0); r.outputEncoding = T.sRGBEncoding;
    r.domElement.className = 'cv3'; this.sc = new T.Scene(); this.cam = new T.PerspectiveCamera(24, 1, 10, 9000); light(T, this.sc, r);
    const hold = (m) => { const g = new T.Group(); g.rotation.order = 'YXZ'; g.add(m); this.sc.add(g); return g; };
    const pl = plane(T); pl.position.z = -160; this.plIn = pl; this.pl = hold(pl); this.pu = hold(pult(T)); this.ph = hold(phone(T));
  },
  put() { if (this.el && this.r.domElement.parentNode !== this.el) this.el.append(this.r.domElement); this.el.classList.add('live'); if (!this.raf) { this.last = performance.now(); this.raf = requestAnimationFrame((t) => this.tick(t)); } },
  hide() { this.on = false; },
  tick(t) {
    if (!this.on || !this.el.clientWidth) { this.raf = 0; return; }
    this.raf = requestAnimationFrame((q) => this.tick(q));
    const dt = Math.min(0.1, (t - this.last) / 1000); this.last = t;
    const w = this.el.clientWidth, h = this.el.clientHeight, T = this.kind === 'timer', m = this.mode, { pl, pu, ph, cam } = this;
    if (this.w !== w || this.h !== h) { this.w = w; this.h = h; this.r.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); }
    this.plIn.position.y = m === 'hz' ? -62 : 0;                      // горизонт: крыло стоит на пунктире
    pl.visible = T; pu.visible = !T; ph.visible = m === 'align';
    const look = (x, y, z, d, up) => { const k = Math.max(1, (up || 1.25) / cam.aspect), l = Math.hypot(x, y, z); cam.position.set(x / l * d * k, y / l * d * k, z / l * d * k); cam.lookAt(0, 0, 0); };
    if (m === 'spin') {
      if (this.run) this.a += dt;                                     // три оси сразу: так и надо крутить плату
      const a = this.a, o = T ? pl : pu;
      if (T) o.rotation.set(Math.sin(a * 0.9) * 0.9 * +this.run + 0.12, -a * 0.8 - 2.4, Math.sin(a * 0.6) * 0.8 * +this.run - 0.12); else o.rotation.set(Math.sin(a * 0.9) * 0.9 * +this.run, (this.run ? a * 0.8 : 0.35), Math.sin(a * 0.6) * 0.7 * +this.run);
      if (T) look(0, 900, 2600, 4600, 1); else look(0, 40, 500, 560, 0.8);
    } else if (m === 'align') {
      const f = Math.sin(t / 700) * 8;
      if (T) { pl.rotation.set(0, 0, 0); ph.position.set(0, 300 + f, 60); ph.scale.setScalar(1.05); ph.rotation.set(-Math.PI / 2, 0, 0); look(0, 2300, 2500, 4700, 1); }
      else { pu.rotation.set(-Math.PI / 2, 0, 0); pu.position.set(-62, 0, 8); ph.position.set(62, 0 + f * 0.15, 0); ph.scale.setScalar(0.5); ph.rotation.set(-Math.PI / 2, 0, 0); look(0, 420, 300, 640, 1); }
    } else {
      const k = Math.min(1, dt * 9), q = (n, v) => { this[n + 'S'] = (this[n + 'S'] || 0) + (v - (this[n + 'S'] || 0)) * k; return this[n + 'S']; };
      pl.rotation.set(q('pitch', this.pitch) * D, 0, -q('roll', this.roll) * D); look(0, 330, 3000, 4500, 1);
    }
    if (m !== 'align') pu.position.set(0, 0, 0);
    this.r.render(this.sc, cam);
  },
};
window.F1B3D = { plane, pult, light, stage };
})();
