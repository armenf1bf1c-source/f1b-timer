// ============================================================================
//  intro3d.js - «Термик»: модель F1B набирает высоту (жёлтая линия) и кружит в термике (зелёная).
//  Заставка и экран «Подключаюсь». Без библиотек, canvas 2D, цвета - из screens.css (день и ночь).
//  thermal(canvas) -> stop()
// ============================================================================
(function () {
'use strict';
function thermal(cv) {
  const x = cv.getContext('2d'), t0 = performance.now(), TURN = Math.PI * 2;
  let stopped = false;
  (function frame(now) {
    if (stopped) return;
    requestAnimationFrame(frame);
    const w = cv.clientWidth, h = cv.clientHeight, k = Math.min(3, window.devicePixelRatio || 1);
    if (!w || !h) return;
    if (cv.width !== Math.round(w * k) || cv.height !== Math.round(h * k)) { cv.width = Math.round(w * k); cv.height = Math.round(h * k); }
    x.setTransform(k, 0, 0, k, 0, 0); x.clearRect(0, 0, w, h);
    const css = getComputedStyle(cv), C = (n) => css.getPropertyValue(n).trim();
    const P = (a) => { const u = a / TURN, r = 58 + u * 9; return [w / 2 + r * Math.cos(a) * 1.25 + u * 5 - 12, h * 0.56 - u * 52 + r * Math.sin(a) * 0.34]; };
    x.lineWidth = 1; x.strokeStyle = C('--line');
    for (let i = 1; i < 4; i++) { x.beginPath(); x.ellipse(w / 2, h * 0.58, i * 52, i * 15, 0, 0, TURN); x.stroke(); }
    const A = (((now - t0) / 1000 * 5) % (TURN * 4.4)) + 0.6;            // где сейчас модель на спирали
    const climb = C('--climb'), green = C('--green');
    x.lineWidth = 2; x.lineCap = 'round';
    for (let a = 0; a < A; a += 0.06) {
      const p = P(a), q = P(Math.min(A, a + 0.06));
      x.strokeStyle = a < 4.4 ? climb : green; x.globalAlpha = 0.25 + 0.75 * (a / A);
      x.beginPath(); x.moveTo(p[0], p[1]); x.lineTo(q[0], q[1]); x.stroke();
    }
    x.globalAlpha = 1;
    const p = P(A), q = P(A + 0.05), d = Math.atan2(q[1] - p[1], q[0] - p[0]);
    x.save(); x.translate(p[0], p[1]); x.transform(1, 0, 0, 0.62, 0, 0); x.rotate(d + Math.PI / 2);
    x.strokeStyle = C('--text'); x.fillStyle = C('--acc'); x.lineWidth = 1.4;
    x.beginPath(); x.moveTo(0, -15); x.lineTo(0, 24); x.stroke();
    x.beginPath(); x.moveTo(-46, -1); x.lineTo(-28, -5); x.lineTo(28, -5); x.lineTo(46, -1); x.lineTo(46, 3); x.lineTo(-46, 3); x.closePath(); x.fill();
    x.fillRect(-11, 19, 22, 4); x.restore();
  })(performance.now());
  return () => { stopped = true; };
}
window.thermal = thermal;

// заставка при открытии: до 2,9 с, нажатие пропускает
const sp = document.getElementById('splash'), stop = thermal(document.getElementById('splashCv'));
const hide = () => { if (sp.classList.contains('gone')) return; sp.classList.add('gone'); setTimeout(() => { stop(); sp.remove(); }, 450); };
setTimeout(hide, 2900); sp.addEventListener('click', hide);

// тот же термик, пока идёт подключение
const ov = document.getElementById('connecting'); let stopC = null;
new MutationObserver(() => {
  if (!ov.hidden && !stopC) stopC = thermal(document.getElementById('connCv'));
  if (ov.hidden && stopC) { stopC(); stopC = null; }
}).observe(ov, { attributes: true, attributeFilter: ['hidden'] });
})();
