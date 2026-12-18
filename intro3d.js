// ============================================================================
//  intro3d.js - заставка «Термик 3D» (App_v12). Без библиотек, canvas 2D:
//  модель F1B набирает высоту (жёлтый трек) и кружит в термике (зелёный),
//  «шторка» до земли показывает высоту - как в нашем 3D-полёте. Камера
//  медленно облетает. Длится ~2.4 с; в режиме loop модель кружит дальше,
//  пока идёт подключение.
//  thermal3d(canvas, { loop, onDone }) -> stop()
// ============================================================================
'use strict';
function thermal3d(cv, opt = {}) {
  const ctx = cv.getContext('2d');
  const DUR = 2400;                                   // мс до полной картины
  const R = 26, TURNS = 2.2, H = 64, CLIMB = 0.22;    // радиус термика, витков, высота (м), доля набора
  const C = { climb: [255, 201, 40], glide: [52, 211, 153], grid: 'rgba(255,255,255,.07)', ring: 'rgba(255,255,255,.12)' };
  let raf = 0, t0 = performance.now(), stopped = false;

  // точка пути по доле s (0..1): старт в стороне, крутой набор, потом спираль вверх
  function P(s) {
    const a0 = -2.2;
    if (s < CLIMB) {                                  // набор: почти вертикально, лёгкий поворот
      const k = s / CLIMB, e = 1 - (1 - k) * (1 - k);
      const a = a0 + 0.9 * k;
      return [Math.cos(a) * R * (1.25 - 0.25 * k), H * 0.62 * e, Math.sin(a) * R * (1.25 - 0.25 * k)];
    }
    const k = (s - CLIMB) / (1 - CLIMB);
    const a = a0 + 0.9 + k * TURNS * Math.PI * 2;
    return [Math.cos(a) * R, H * (0.62 + 0.38 * k), Math.sin(a) * R];
  }
  // камера: облёт по кругу, взгляд сверху-сбоку
  function proj(p, az, W, Hc) {
    const ca = Math.cos(az), sa = Math.sin(az);
    let x = p[0] * ca - p[2] * sa, z = p[0] * sa + p[2] * ca, y = p[1] - H * 0.45;
    const el = 0.42, ce = Math.cos(el), se = Math.sin(el);   // наклон камеры
    const y2 = y * ce - z * se, z2 = y * se + z * ce;
    const d = 150, f = Math.min(W, Hc) * 1.25;
    const k = f / (d + z2);
    return [W / 2 + x * k, Hc * 0.5 - y2 * k, k, d + z2];
  }
  function frame(now) {
    if (stopped) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = cv.clientWidth, Hc = cv.clientHeight;
    if (cv.width !== Math.round(W * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(Hc * dpr); }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, Hc);
    const el = now - t0;
    let s = Math.min(1, el / DUR);
    s = 1 - Math.pow(1 - s, 2.2);                     // плавно замедляется к концу
    const az = 0.5 + el / 4200;                       // облёт камеры
    // земля: кольца и сетка
    ctx.lineWidth = 1;
    for (let r = 15; r <= 60; r += 15) {
      ctx.beginPath();
      for (let i = 0; i <= 48; i++) { const a = i / 48 * Math.PI * 2, q = proj([Math.cos(a) * r, 0, Math.sin(a) * r], az, W, Hc); i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]); }
      ctx.strokeStyle = r === 30 ? C.ring : C.grid; ctx.stroke();
    }
    for (let g = -60; g <= 60; g += 20) {
      for (const [a, b] of [[[g, 0, -60], [g, 0, 60]], [[-60, 0, g], [60, 0, g]]]) {
        const p = proj(a, az, W, Hc), q = proj(b, az, W, Hc);
        ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); ctx.strokeStyle = 'rgba(255,255,255,.035)'; ctx.stroke();
      }
    }
    // точка старта
    const st = proj(P(0), az, W, Hc);
    ctx.fillStyle = 'rgba(255,201,40,.8)'; ctx.beginPath(); ctx.arc(st[0], st[1], 2.5, 0, 7); ctx.fill();
    // трек + шторка
    const N = 160, n = Math.max(2, Math.round(N * s));
    const pts = []; for (let i = 0; i <= n; i++) pts.push(P(i / N));
    for (let i = 1; i < pts.length; i += 3) {         // шторка до земли
      const a = proj(pts[i], az, W, Hc), g = proj([pts[i][0], 0, pts[i][2]], az, W, Hc);
      const c = i / N < CLIMB ? C.climb : C.glide;
      ctx.strokeStyle = `rgba(${c},.10)`; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(g[0], g[1]); ctx.stroke();
    }
    ctx.lineCap = 'round';
    for (let i = 1; i < pts.length; i++) {
      const a = proj(pts[i - 1], az, W, Hc), b = proj(pts[i], az, W, Hc);
      const c = i / N < CLIMB ? C.climb : C.glide, fade = 0.35 + 0.65 * (i / pts.length);
      ctx.strokeStyle = `rgba(${c},${fade.toFixed(2)})`; ctx.lineWidth = Math.max(1.2, b[2] * 1.6);
      ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
    }
    // модель в голове трека (в loop - продолжает кружить наверху)
    let hs = n / N, head;
    if (opt.loop && s >= 1) { const k = ((el - DUR) / 5200) % 1, a = -2.2 + 0.9 + TURNS * Math.PI * 2 + k * Math.PI * 2; head = [Math.cos(a) * R, H, Math.sin(a) * R]; }
    else head = P(hs);
    const ahead = opt.loop && s >= 1 ? (() => { const k = ((el - DUR) / 5200) % 1 + 0.01, a = -2.2 + 0.9 + TURNS * Math.PI * 2 + k * Math.PI * 2; return [Math.cos(a) * R, H, Math.sin(a) * R]; })() : P(Math.min(1, hs + 0.01));
    drawPlane(head, ahead, az, W, Hc);
    if (el >= DUR && !opt.loop) { if (opt.onDone) opt.onDone(); return; }
    raf = requestAnimationFrame(frame);
  }
  // модель: фюзеляж по направлению полёта, длинное крыло поперёк, стабилизатор
  function drawPlane(p, q, az, W, Hc) {
    let fx = q[0] - p[0], fz = q[2] - p[2], fy = q[1] - p[1];
    const L = Math.hypot(fx, fy, fz) || 1; fx /= L; fy /= L; fz /= L;
    const sx = -fz, sz = fx;                          // вбок (крыло), горизонтально
    const at = (k, w, up = 0) => proj([p[0] + fx * k + sx * w, p[1] + fy * k + up, p[2] + fz * k + sz * w], az, W, Hc);
    const line = (a, b, c, w) => { ctx.strokeStyle = c; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); };
    line(at(3.2, 0), at(-5.5, 0), '#F2F4F7', 2.2);              // фюзеляж
    line(at(0.6, -7.5, 0.6), at(0.6, 7.5, 0.6), '#FFC928', 2.6); // крыло (жёлтое, как в знаке)
    line(at(-5.2, -2.4), at(-5.2, 2.4), '#F2F4F7', 1.6);         // стабилизатор
    line(at(-5.4, 0), at(-5.4, 0, 1.8), '#F2F4F7', 1.4);         // киль
  }
  raf = requestAnimationFrame(frame);
  return () => { stopped = true; cancelAnimationFrame(raf); };
}
window.thermal3d = thermal3d;
