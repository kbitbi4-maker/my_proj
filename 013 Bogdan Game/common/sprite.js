/* ======================= ОБЩИЙ ДВИЖОК СПРАЙТОВ ======================= */
// Спрайт = массив строк (символ = пиксель, "." — прозрачный) + палитра символов.
// buildSprite собирает canvas-кадры (normal / flipped / flash) с кратным увеличением (PIX).
// hexToHsl / hslToHex / varyPal — цветовые утилиты для процедурных вариаций расцветки моделей.

// Спрайт задаётся массивом строк. Каждый символ — пиксель ('.' — прозрачный).
function buildSprite(rows, pal, scale) {
  scale = scale || PIX;
  const len = rows[0].length;
  for (let i = 0; i < rows.length; i++) {
    if (rows[i].length !== len) {
      throw new Error('Спрайт: строка ' + i + ' длиной ' + rows[i].length + ' вместо ' + len + ' :: "' + rows[i] + '"');
    }
  }
  const w = len * scale, h = rows.length * scale;
  const make = (flip, forceColor) => {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    for (let y = 0; y < rows.length; y++) {
      const row = rows[y];
      for (let x = 0; x < len; x++) {
        const ch = row[x];
        if (ch === '.' || ch === ' ') continue;
        const col = forceColor || pal[ch];
        if (!col) throw new Error('Спрайт: нет цвета для символа "' + ch + '"');
        g.fillStyle = col;
        g.fillRect((flip ? len - 1 - x : x) * scale, y * scale, scale, scale);
      }
    }
    return c;
  };
  // rows/pal/scale храним в спрайте: из них строятся варианты расцветки монстров (enemySprite)
  return { normal: make(false, null), flipped: make(true, null), flash: make(false, '#ffffff'), w: w, h: h,
    rows: rows, pal: pal, scale: scale };
}

// ---- Процедурная вариация расцветки монстров ----
// Палитра монстра сдвигается по тону (±16°), насыщенности и яркости в небольших пределах: лавовый
// остаётся оранжево-красным, болотный — зелёным; белое/чёрное/серое (зубы, глаза, клыки) не трогаем.
function hexToHsl(hex) {
  if (typeof hex !== 'string' || hex.charAt(0) !== '#') return null;
  let r, g, b;
  if (hex.length === 4) { r = parseInt(hex[1] + hex[1], 16); g = parseInt(hex[2] + hex[2], 16); b = parseInt(hex[3] + hex[3], 16); }
  else if (hex.length === 7) { r = parseInt(hex.substr(1, 2), 16); g = parseInt(hex.substr(3, 2), 16); b = parseInt(hex.substr(5, 2), 16); }
  else return null;
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn, l = (mx + mn) / 2;
  if (d < 0.0001) return [0, 0, l];
  const s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
  const h = mx === r ? ((g - b) / d + (g < b ? 6 : 0)) / 6 : mx === g ? ((b - r) / d + 2) / 6 : ((r - g) / d + 4) / 6;
  return [h, s, l];
}
function hslToHex(h, s, l) {
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
  const f = function (t) {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 0.5) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  const c2 = function (v) { const n = clamp(Math.round(v * 255), 0, 255); return (n < 16 ? '0' : '') + n.toString(16); };
  return '#' + c2(f(h + 1 / 3)) + c2(f(h)) + c2(f(h - 1 / 3));
}
function varyPal(pal) {
  const out = {};
  for (const k in pal) {
    const c = pal[k], hsl = hexToHsl(c);
    if (!hsl || hsl[1] < 0.05 || hsl[2] < 0.12 || hsl[2] > 0.88) { out[k] = c; continue; }   // белое/чёрное — как есть
    out[k] = hslToHex(wrap(hsl[0] + rnd(-12, 12) / 360, 1), clamp(hsl[1] * rnd(0.85, 1.15), 0, 0.92),
      clamp(hsl[2] * rnd(0.88, 1.12), 0.08, 0.92));
  }
  return out;
}
