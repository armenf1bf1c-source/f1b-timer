// ============================================================================
//  intro3d.js - заставка и экран «Подключаюсь»: живая модель F1B летит по своей схеме (App_v32).
//  Набор одной длинной спиралью, винт крутится; выход на прямую, лопасти складываются; потом очень большие круги.
//  Сама сцена - F1B3D.stage, режим fly. Нет WebGL - остаётся картинка модели.
// ============================================================================
(function () {
'use strict';
const st = F1B3D.stage, sp = document.getElementById('splash'), box = document.getElementById('splashCv'), t0 = performance.now(); let tm = 0;
const hide = () => { if (sp.classList.contains('gone')) return; clearTimeout(tm); sp.classList.add('gone'); setTimeout(() => { st.hide(box); sp.remove(); }, 450); };
const left = (ms) => { clearTimeout(tm); tm = setTimeout(hide, Math.max(300, ms)); };
left(2600);                                            // 3D не загрузилось - не держим
st.show(box, 'timer', 'fly', { speed: 1.75, first() { left(Math.min(3700, 5000 - (performance.now() - t0))); } });
sp.addEventListener('click', hide);

// тот же полёт, пока идёт подключение: по кругу
const ov = document.getElementById('connecting'), cv = document.getElementById('connCv'); let on = false;
new MutationObserver(() => {
  if (on === !ov.hidden) return; on = !ov.hidden;
  if (on) st.show(cv, 'timer', 'fly', { speed: 1.25, loop: true }); else st.hide(cv);
}).observe(ov, { attributes: true, attributeFilter: ['hidden'] });
})();
