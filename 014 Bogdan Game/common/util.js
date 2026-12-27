/* ============================ ОБЩИЕ УТИЛИТЫ ============================ */
// Математика/случайность/буфер обмена — используется и «ДИНО», и «РОЛЕВОЙ».

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const rnd = (a, b) => a + Math.random() * (b - a);
const rndInt = (a, b) => Math.floor(a + Math.random() * (b - a + 1));
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const wrap = (v, p) => ((v % p) + p) % p;

function aabb(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}
function copyText(str) {
  const fb = function () {                    // фолбэк для file:// и старых браузеров
    try {
      const ta = document.createElement('textarea');
      ta.value = str; ta.style.position = 'fixed'; ta.style.left = '-2000px';
      document.body.appendChild(ta); ta.select();
      if (document.execCommand) document.execCommand('copy');
      document.body.removeChild(ta);
    } catch (e) { /* не критично */ }
  };
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      const pr = navigator.clipboard.writeText(str);
      if (pr && pr.catch) pr.catch(fb);
      return true;
    }
  } catch (e) { /* не критично */ }
  fb();
  return true;
}
