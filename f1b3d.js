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
    foldTo(u) { bl.forEach((b) => { b.rotation.x = (6 + 78 * u) * D; }); },   // 0 - раскрыт, 1 - сложен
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
  if (renderer) mirror(T, scene, renderer);
}
// отражения на металле и карбоне: рисуются видеокартой один раз, после потери WebGL - заново
function mirror(T, scene, renderer) {
  const room = new T.Scene(); room.background = new T.Color(0x55575a);
  const pan = (x, y, z, w, h, c) => { const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: c, side: T.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); room.add(m); };
  pan(0, 10, 0, 14, 9, 0xffffff); pan(-10, 4, 2, 6, 8, 0xe8f0ff); pan(10, 3, -3, 4, 8, 0xfff2dc); pan(0, -10, 0, 20, 20, 0x3c3a34);
  const pm = new T.PMREMGenerator(renderer); scene.environment = pm.fromScene(room, 0.03).texture; pm.dispose();
}
// three.js - только ядро, для модели хватает; остальное догружает view3d.js
let three = null;
const load3 = () => (window.THREE ? Promise.resolve() : three || (three = new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'lib/three.min.js'; s.onload = ok; s.onerror = no; document.head.append(s); }).catch((e) => { three = null; throw e; })));

// телефон: рамка, стекло во всю ширину, на экране компас
function phone(T) {
  const G = new T.Group(), frame = mat(T, { color: 0x9a968e, roughness: 0.3, metalness: 0.75 }), glass = mat(T, { color: 0x0b0b0c, roughness: 0.18, metalness: 0.1 });
  G.add(rbox(T, 146, 306, 9, 27, frame)); const gl = rbox(T, 141, 301, 2, 25, glass); gl.position.z = 6; G.add(gl);
  const c = document.createElement('canvas'), W = 280, H = 600; c.width = W; c.height = H; const g = c.getContext('2d');
  g.beginPath(); const r = 46; g.moveTo(r, 0); g.arcTo(W, 0, W, H, r); g.arcTo(W, H, 0, H, r); g.arcTo(0, H, 0, 0, r); g.arcTo(0, 0, W, 0, r); g.closePath(); g.fillStyle = '#17171A'; g.fill();
  g.fillStyle = '#000'; g.beginPath(); g.arc(112, 32, 12, 0, 7); g.arc(168, 32, 12, 0, 7); g.fill(); g.fillRect(112, 20, 56, 24);
  g.translate(W / 2, H / 2); g.scale(1.08, 1.08); g.lineCap = 'round';      // без числа: настоящий курс написан ниже
  for (let k = 0; k < 60; k++) { const b = k % 5 === 0; g.strokeStyle = b ? '#F4F2EC' : '#7D7A72'; g.lineWidth = b ? 5 : 2.5; g.beginPath(); g.moveTo(0, -112); g.lineTo(0, b ? -92 : -100); g.stroke(); g.rotate(Math.PI / 30); }
  g.fillStyle = '#FFC928'; g.beginPath(); g.moveTo(0, -80); g.lineTo(46, 58); g.lineTo(0, 30); g.lineTo(-46, 58); g.closePath(); g.fill();
  const t = new T.CanvasTexture(c); t.encoding = T.sRGBEncoding; t.anisotropy = 8;
  const sc = new T.Mesh(new T.PlaneGeometry(133, 292), new T.MeshBasicMaterial({ map: t, transparent: true })); sc.position.z = 9.4; G.add(sc);
  return G;
}

// ---- схема полёта F1B для заставки: крутой набор одной длинной спиралью вправо, выход на прямую, потом очень большие круги.
// Точки через 1/90 с: место, куда летит, крен, фаза
const sm = (t, a, b) => { const u = Math.max(0, Math.min(1, (t - a) / (b - a))); return u * u * (3 - 2 * u); };
const CLIMB = 2.1, LEVEL = 2.9, FLY = 11.5;
function flightPath(T) {
  const L = [], dt = 1 / 90, p = new T.Vector3(); let h = -0.5;
  for (let t = 0; t <= FLY; t += dt) {
    const k = sm(t, CLIMB - 0.35, LEVEL - 0.1), g = ((72 - 26 * Math.min(1, t / CLIMB)) * (1 - k) - 4 * k) * D, v = 86 * (1 - k) + 50 * k;
    const w = 3.35 * (1 - sm(t, CLIMB - 0.45, CLIMB + 0.1)) + 0.72 * sm(t, LEVEL + 0.35, LEVEL + 1.1);
    const f = new T.Vector3(Math.sin(h) * Math.cos(g), Math.sin(g), -Math.cos(h) * Math.cos(g));
    L.push({ p: p.clone(), f, bank: w * v * 0.0021, climb: t < LEVEL - 0.35 });
    p.addScaledVector(f, v * dt); h += w * dt;
  }
  return L;
}

// ---- живая сцена, одна на приложение: телефон не любит много WebGL. mode:
//   fly   - заставка и «Подключаюсь»: полёт по схеме, винт крутится в наборе и складывается в планировании
//   hero  - меню таймера и пульта: крутить пальцем
//   spin  - калибровка: крутится во все стороны;  align - сверка с телефоном;  hz - модель сзади, наклон как у настоящей
const HERO = { timer: [2.5, 0.4], pult: [0.42, 0.12] };   // поворот и наклон, с которых показываем
const stage = {
  el: null, r: null, ok: false, busy: false, on: false, kind: 'timer', mode: 'spin', run: false, spin: false, pitch: 0, roll: 0, a: 0.6, last: 0, t0: 0, rx: 0, ry: 0, vx: 0, vy: 0, pv: 0,
  async show(el, kind, mode, o) {
    const same = this.on && this.el === el && this.kind === kind && this.mode === mode;
    if (this.el !== el) { if (this.el) this.el.classList.remove('live'); if (this.ro) { this.ro.disconnect(); this.ro.observe(el); } }
    Object.assign(this, { el, kind, mode, on: true, o: o || {} });
    if (!same) { this.t0 = 0; if (mode === 'hero') this.hands(el); }
    if (this.ok) { this.put(); return; }
    if (this.busy) return; this.busy = true;
    try { await Promise.all([load3(), Promise.race([document.fonts ? document.fonts.load('300 62px "Science Gothic"', '224').catch(() => {}) : 0, new Promise((r) => setTimeout(r, 1000))])]); this.make(); this.ok = true; if (this.on) this.put(); } catch (e) { console.warn('3D', e); }   // нет WebGL - остаётся картинка
    this.busy = false;
  },
  make() {
    const T = THREE, r = this.r = new T.WebGLRenderer({ antialias: true, alpha: true }), cv = r.domElement; r.setPixelRatio(Math.min(2.5, window.devicePixelRatio || 1)); r.setClearColor(0, 0); r.outputEncoding = T.sRGBEncoding;
    cv.className = 'cv3'; this.sc = new T.Scene(); this.cam = new T.PerspectiveCamera(24, 1, 10, 14000); light(T, this.sc, r);
    // iPhone может отобрать WebGL у свёрнутого приложения: пока его нет - картинка
    cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; this.el.classList.remove('live'); });
    cv.addEventListener('webglcontextrestored', () => { this.lost = false; mirror(T, this.sc, r); if (this.on) this.put(); });
    const hold = (m) => { const g = new T.Group(); g.add(m); this.sc.add(g); return g; };
    const pl = plane(T), hub = pl.userData.blades; pl.position.z = -160; this.plIn = pl; this.pl = hold(pl); this.puIn = pult(T); this.pu = hold(this.puIn); this.ph = hold(phone(T));
    // след от винта на оборотах
    this.disc = new T.Mesh(new T.CircleGeometry(300, 48), new T.MeshBasicMaterial({ color: 0xdcb578, transparent: true, opacity: 0, side: T.DoubleSide, depthWrite: false })); hub.add(this.disc);
    // сверка: линия от телефона через модель вперёд, за нос
    const ax = this.ax = new T.Group(), ym = new T.MeshBasicMaterial({ color: new T.Color(0xffc928).convertSRGBToLinear(), side: T.DoubleSide }), tri = new T.Shape(); tri.moveTo(0, 120); tri.lineTo(70, -40); tri.lineTo(0, -8); tri.lineTo(-70, -40); tri.closePath();
    const head = new T.Mesh(new T.ShapeGeometry(tri), ym); head.rotation.x = -Math.PI / 2; head.position.z = -820; ax.add(head);
    this.dash = Array.from({ length: 9 }, () => { const m = new T.Mesh(new T.PlaneGeometry(13, 60), ym); m.rotation.x = -Math.PI / 2; ax.add(m); return m; }); this.sc.add(ax);
    if (window.ResizeObserver) { this.ro = new ResizeObserver(() => this.wake()); this.ro.observe(this.el); }   // место под модель стало другим - нарисовать заново
    this.fl = new T.Group(); this.sc.add(this.fl); this.P = flightPath(T); this.trail(T);
  },
  // линия полёта: трубка, растёт за моделью; под ней тень на земле и круги у места старта
  trail(T) {
    const P = this.P, n = 7, R = 0.62, pos = [], ix = [], up = new T.Vector3(0, 1, 0), a = new T.Vector3(), b = new T.Vector3();
    P.forEach((q, i) => { a.crossVectors(q.f, up).normalize(); b.crossVectors(a, q.f); for (let k = 0; k < n; k++) { const c = Math.cos(k / n * 6.2832) * R, s = Math.sin(k / n * 6.2832) * R; pos.push(q.p.x + a.x * c + b.x * s, q.p.y + a.y * c + b.y * s, q.p.z + a.z * c + b.z * s); }
      if (i) for (let k = 0; k < n; k++) { const u = (i - 1) * n + k, v = (i - 1) * n + (k + 1) % n; ix.push(u, u + n, v, v, u + n, v + n); } });
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new T.Float32BufferAttribute(new Float32Array(pos.length), 3)); g.setIndex(ix);
    this.tr = new T.Mesh(g, new T.MeshBasicMaterial({ vertexColors: true, transparent: true })); this.tr.frustumCulled = false; this.fl.add(this.tr);
    const ln = (pts) => new T.Line(new T.BufferGeometry().setFromPoints(pts), new T.LineBasicMaterial({ transparent: true }));
    this.sh = ln(P.map((q) => new T.Vector3(q.p.x, 0, q.p.z))); this.sh.frustumCulled = false; this.fl.add(this.sh);
    this.rings = [9, 18, 27].map((r) => { const l = ln(Array.from({ length: 65 }, (_, i) => new T.Vector3(Math.cos(i / 64 * 6.2832) * r, 0, Math.sin(i / 64 * 6.2832) * r))); this.fl.add(l); return l; });
    this.tn = n;
  },
  look() { const p = this.el.closest('.phone'); this.isDay = !!p && p.dataset.look === 'day'; if (this.mode === 'fly') this.paint(); },   // днём след винта не рисуем: на белом он серое пятно
  paint() {                                           // цвета линии - из темы, день или ночь
    const css = getComputedStyle(this.el), C = (n) => new THREE.Color(css.getPropertyValue(n).trim() || '#888').convertSRGBToLinear(), a = C('--climb'), b = C('--green'), l = C('--rail'), k = this.tr.geometry.attributes.color;
    this.P.forEach((q, i) => { const c = q.climb ? a : b; for (let j = 0; j < this.tn; j++) k.setXYZ(i * this.tn + j, c.r, c.g, c.b); }); k.needsUpdate = true;
    this.sh.material.color = l; this.rings.forEach((r) => { r.material.color = l; });
  },
  put() {
    if (this.lost) return;
    if (this.r.domElement.parentNode !== this.el) this.el.append(this.r.domElement);
    this.el.classList.add('live'); this.look(); this.wake();
  },
  wake() { if (this.on && this.ok && !this.lost && !this.raf) { this.last = performance.now(); this.raf = requestAnimationFrame((t) => this.tick(t)); } },
  hide(el) { if (el && el !== this.el) return; this.on = false; },          // экран уже показывает сцену в другом месте - не трогаем
  hands(el) {                                         // крутить пальцем
    if (el.dataset.hands) return; el.dataset.hands = 1; let p = null;
    el.addEventListener('pointerdown', (e) => { if (!e.isPrimary || !this.ok || !this.t0 || e.target.classList.contains('edge')) return; p = [e.clientX, e.clientY, e.timeStamp]; this.vx = this.vy = 0; this.t0 = -9; this.held = true; try { el.setPointerCapture(e.pointerId); } catch (x) { /* нет захвата */ } this.wake(); });
    el.addEventListener('pointermove', (e) => { if (!p || !e.isPrimary) return; const dt = Math.max(0.004, (e.timeStamp - p[2]) / 1000), dx = (e.clientX - p[0]) * 0.011, dy = (e.clientY - p[1]) * 0.011; this.ry += dx; this.rx = Math.max(-1.45, Math.min(1.45, this.rx + dy)); this.vx = this.vx * 0.5 + dx / dt * 0.5; this.vy = this.vy * 0.5 + dy / dt * 0.5; p = [e.clientX, e.clientY, e.timeStamp]; this.mv = e.timeStamp; this.wake(); });
    ['pointerup', 'pointercancel'].forEach((n) => el.addEventListener(n, (e) => { if (!p || !e.isPrimary) return; if (e.timeStamp - (this.mv || 0) > 80) this.vx = this.vy = 0; p = null; this.held = false; this.wake(); }));
  },
  // поставить камеру так, чтобы точки влезли в окно. dir - откуда смотрим; near - запас вокруг точек
  fit(pts, m, slow) {
    const T = THREE, tn = Math.tan(this.cam.fov / 2 * D), as = this.cam.aspect, v = this.v3 || (this.v3 = new T.Vector3()), q = pts.map(([x, y, z]) => { v.set(x, y, z).applyMatrix4(m); return [v.x, v.y, v.z]; });
    const mid = (i) => (Math.max(...q.map((a) => a[i])) + Math.min(...q.map((a) => a[i]))) / 2, cx = mid(0), cy = mid(1), d = Math.max(...q.map(([x, y, z]) => z + Math.max(Math.abs(y - cy) / tn, Math.abs(x - cx) / (tn * as)) * 1.05));
    const c = this.c; if (!c) this.c = [cx, cy, d]; else { c[0] += (cx - c[0]) * slow; c[1] += (cy - c[1]) * slow; c[2] = d > c[2] ? d : c[2] + (d - c[2]) * slow; }
    this.cam.up.set(0, 1, 0); this.cam.position.set(this.c[0], this.c[1], this.c[2]); this.cam.lookAt(this.c[0], this.c[1], 0);
  },
  tick(t) {
    if (!this.on || !this.el.clientWidth || document.hidden) { this.raf = 0; return; }
    this.raf = requestAnimationFrame((q) => this.tick(q));
    const dt = Math.min(0.1, (t - this.last) / 1000); this.last = t;
    const w = this.el.clientWidth, h = this.el.clientHeight, T = this.kind === 'timer', m = this.mode, { pl, pu, ph, cam } = this; let still = false;
    if (this.w !== w || this.h !== h) { this.w = w; this.h = h; this.r.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); this.c = null; }
    if (this.was !== m + this.kind) { this.was = m + this.kind; this.c = null; const o = m === 'hero' ? 'XYZ' : 'YXZ'; [pl, pu].forEach((g) => { g.rotation.order = o; g.position.set(0, 0, 0); g.scale.setScalar(1); }); this.plIn.userData.prop('fly'); this.fold = 0; cam.up.set(0, 1, 0); }
    if (!this.t0) { this.t0 = t; [this.ry, this.rx] = HERO[this.kind]; if (T && w / h > 3.6) this.rx = 0.22; this.vx = this.vy = 0; this.pv = m === 'hero' ? 26 : 0; }
    this.plIn.position.y = m === 'hz' ? -62 : 0;                      // горизонт: крыло стоит на пунктире
    this.puIn.position.y = m === 'hero' ? -24 : 0;
    pl.visible = T || m === 'fly'; pu.visible = !T && m !== 'fly'; ph.visible = m === 'align'; this.ax.visible = m === 'align' && T; this.fl.visible = m === 'fly';
    const look = (x, y, z, d, up, tz) => { const k = Math.max(1, (up || 1.25) / cam.aspect), l = Math.hypot(x, y, z); cam.position.set(x / l * d * k, y / l * d * k, z / l * d * k + (tz || 0)); cam.lookAt(0, 0, tz || 0); };
    const s = (t - this.t0) / 1000;
    if (m === 'fly') this.flyTick(s, dt, cam);
    else if (m === 'hero') {
      const o = T ? pl : pu, a = Math.exp(-dt * 3.2), e = Math.max(0, 1 - s / 1.5), intro = e * e * e * 1.5;   // в начале модель сама доворачивается
      if (!this.held) { this.ry += this.vx * dt; this.rx = Math.max(-1.45, Math.min(1.45, this.rx + this.vy * dt)); this.vx *= a; this.vy *= a; }
      o.rotation.set(this.rx, this.ry + intro, 0); o.updateMatrix();
      this.fit(T ? BOX.timer : BOX.pult, o.matrix, Math.min(1, dt * 7));
      const want = T && this.spin || this.held || s < 1.2 ? 26 : 0; this.pv += (want - this.pv) * Math.min(1, dt * 1.8); if (!want && this.pv < 0.3) this.pv = 0;
      still = !this.held && !this.pv && e === 0 && Math.abs(this.vx) + Math.abs(this.vy) < 0.004;   // ничего не движется - не рисуем, бережём батарею
    } else if (m === 'spin') {
      if (this.run) this.a += dt;                                     // три оси сразу: так и надо крутить плату
      const a = this.a, o = T ? pl : pu;
      if (T) o.rotation.set(Math.sin(a * 0.9) * 0.9 * +this.run + 0.12, -a * 0.8 - 2.4, Math.sin(a * 0.6) * 0.8 * +this.run - 0.12); else o.rotation.set(Math.sin(a * 0.9) * 0.9 * +this.run, (this.run ? a * 0.8 : 0.35), Math.sin(a * 0.6) * 0.7 * +this.run);
      if (T) look(0, 900, 2600, 4600, 1); else look(0, 40, 500, 560, 0.8);
      still = !this.run && s > 0.1;
    } else if (m === 'align') {
      // телефон подъезжает сзади к хвосту, потом модель и телефон вместе поворачиваются: смотрят в одну сторону
      const k = 1 - Math.pow(1 - Math.min(1, s / 1.1), 3), y = Math.sin(Math.max(0, s - 1.1) * 0.9) * 0.34;
      if (T) {
        const c = Math.cos(y), n = Math.sin(y), z = 1040 + (1 - k) * 700; pl.rotation.set(0, y, 0); pl.position.set(-190 * n, 0, -190 * c);
        ph.scale.setScalar(1.75); ph.rotation.set(-Math.PI / 2, 0, y); ph.position.set(z * n, 0, z * c);
        this.ax.rotation.y = y; this.ax.scale.setScalar(1); const q = (s * 0.55) % 1; this.dash.forEach((d, i) => { const u = (i + q) / 9; d.position.z = 700 - u * 1430; d.position.y = -40; d.visible = s > 1.1; d.scale.y = Math.min(1, Math.min(u, 1 - u) * 9); });
        look(0, 2500, 2300, 5800, 1.1, 260);
      } else { pu.rotation.set(-Math.PI / 2, 0, y); pu.position.set(-62, 0, 8); ph.position.set(62 + (1 - k) * 120, 0, 0); ph.scale.setScalar(0.5); ph.rotation.set(-Math.PI / 2, 0, y); look(0, 420, 300, 640, 1); }
    } else {
      const k = Math.min(1, dt * 9), q = (n, v) => { this[n + 'S'] = (this[n + 'S'] || 0) + (v - (this[n + 'S'] || 0)) * k; return this[n + 'S']; };
      pl.rotation.set(q('pitch', this.pitch) * D, 0, -q('roll', this.roll) * D); look(0, 330, 3000, 4500, 1);
    }
    if (T || m === 'fly') { this.plIn.userData.blades.rotation.z += this.pv * dt; this.disc.material.opacity = this.isDay ? 0 : Math.min(0.09, this.pv * 0.003); this.disc.visible = this.pv > 1; }
    this.r.render(this.sc, cam); if (this.o.first) { const f = this.o.first; this.o.first = null; f(); }
    if (still) { cancelAnimationFrame(this.raf); this.raf = 0; }
  },
  flyTick(s, dt, cam) {
    const T = THREE, P = this.P, u = s * (this.o.speed || 1), N = P.length, end = N / 90 - 0.02, t = this.o.loop ? u % (end + 0.9) : Math.min(u, end), i = Math.min(N - 1, Math.floor(t * 90)), q = P[i], pl = this.pl;
    const r = new T.Vector3().crossVectors(q.f, new T.Vector3(0, 1, 0)).normalize(), up = new T.Vector3().crossVectors(r, q.f), c = Math.cos(q.bank), n = Math.sin(q.bank);
    const X = r.clone().multiplyScalar(c).addScaledVector(up, -n), Y = up.clone().multiplyScalar(c).addScaledVector(r, n), fade = this.o.loop ? 1 - sm(t, end, end + 0.8) : 1;
    pl.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(X, Y, q.f.clone().negate())); pl.position.copy(q.p); pl.scale.setScalar(SPAN / 1740 * Math.max(0.001, fade));
    // винт: в наборе на оборотах, после выхода на прямую лопасти складываются назад
    const g = sm(t, CLIMB + 0.1, LEVEL + 0.2); this.pv = 38 * (1 - g); if (g > 0 && g < 1 || this.fold !== g) { this.fold = g; this.plIn.userData.foldTo(g); }
    this.tr.geometry.setDrawRange(0, Math.max(0, i - 6) * this.tn * 6); this.sh.geometry.setDrawRange(0, i); this.tr.material.opacity = fade; this.sh.material.opacity = 0.75 * fade; this.rings.forEach((l, k) => { l.material.opacity = 0.8 - k * 0.2; });
    // камера: сначала близко к модели, потом отъезжает и показывает всю схему
    if (!this.c) { const m = new T.Matrix4().makeRotationX(0.42).multiply(new T.Matrix4().makeRotationY(-0.35)), pts = P.filter((_, k) => k % 12 === 0).map((a) => a.p.toArray()); const L = pts.concat(pts.map(([x, y, z]) => [x, y + 9, z]), pts.map(([x, y, z]) => [x - 24, y, z]), pts.map(([x, y, z]) => [x + 24, y, z]), [[-29, 0, 0], [29, 0, 0], [0, 0, 29]]); this.fit(L, m, 1); let a = -30, b = 30; const mid = P.map((q) => { const x = q.p.clone().applyMatrix4(m).x; a = Math.min(a, x - 24); b = Math.max(b, x + 24); return (a + b) / 2; }); this.view = { m, inv: m.clone().invert(), c: this.c.slice(), mid }; }
    const V = this.view, k = 0.38 + 0.62 * sm(t, 0.1, 3.1), a = q.p.clone().applyMatrix4(V.m), z = 1 - sm(t, 0.1, 3.1), cx = (V.mid[i] + (V.c[0] - V.mid[N - 1]) * t / end) * (1 - z) + a.x * z, cy = V.c[1] * (1 - z) + a.y * z;
    cam.up.set(0, 1, 0).transformDirection(V.inv); cam.position.set(cx, cy, V.c[2] * k).applyMatrix4(V.inv); cam.lookAt(new T.Vector3(cx, cy, 0).applyMatrix4(V.inv));
  },
};
const SPAN = 46;
// крайние точки, чтобы модель в меню всегда влезала целиком, как ни поверни
const BOX = {
  timer: [[0, 0, -305], [0, 0, 985], [0, 102, 850], [860, 190, -40], [-860, 190, -40], [222, 14, 930], [-222, 14, 930], [215, 215, -278], [-215, 215, -278], [215, -215, -278], [-215, -215, -278]].map(([x, y, z]) => [x, y, z - 160]),
  pult: [[-37, -57, 9], [37, -57, 9], [-37, 57, 9], [37, 57, 9], [-37, -57, -9], [37, -57, -9], [-37, 57, -9], [37, 57, -9], [23, 105, 3], [23, 105, -3]].map(([x, y, z]) => [x, y - 24, z]),
};
if (window.UI) UI.on(() => { if (stage.on && stage.ok) { stage.look(); stage.wake(); } });   // сменился день или ночь
['visibilitychange', 'resize'].forEach((n) => (n === 'resize' ? window : document).addEventListener(n, () => stage.wake()));
window.F1B3D = { plane, pult, light, stage, load: load3 };
})();
