/* ============================ ОБЩИЙ UI ============================ */
// canvas/ctx страницы (их задаёт init каждого режима), пиксельный текст и полоса прогресса.

let canvas = null, ctx = null;
// Текст в пиксельном стиле (с тенью)
function text(str, x, y, size, color, align, shadow) {
  ctx.font = 'bold ' + size + 'px "Lucida Console", "Courier New", monospace';
  ctx.textAlign = align || 'left';
  ctx.textBaseline = 'top';
  const off = Math.max(2, Math.round(size / 7));
  if (shadow !== false) {
    ctx.fillStyle = '#08101a';
    ctx.fillText(str, x + off, y + off);
  }
  ctx.fillStyle = color || '#ffffff';
  ctx.fillText(str, x, y);
}

function wrapText(str, cx, y, maxW, lh, size, color) {
  ctx.font = 'bold ' + size + 'px "Lucida Console", "Courier New", monospace';
  const words = str.split(' ');
  let line = '';
  const lines = [];
  for (let i = 0; i < words.length; i++) {
    const test = line ? line + ' ' + words[i] : words[i];
    if (ctx.measureText(test).width > maxW && line) { lines.push(line); line = words[i]; }
    else line = test;
  }
  if (line) lines.push(line);
  for (let i = 0; i < lines.length; i++) text(lines[i], cx, y + i * lh, size, color, 'center', false);
}
function drawBar(x, y, w, h, ratio, color) {
  ratio = clamp(ratio, 0, 1);
  ctx.fillStyle = '#08101a';
  ctx.fillRect(x - 4, y - 4, w + 8, h + 8);
  ctx.fillStyle = '#22303f';
  ctx.fillRect(x, y, w, h);
  const seg = 4, n = Math.floor(w / seg), on = Math.round(n * ratio);
  ctx.fillStyle = color;
  for (let i = 0; i < on; i++) ctx.fillRect(x + i * seg, y + 1, seg - 1, h - 2);
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.fillRect(x, y, w, 1);
}
