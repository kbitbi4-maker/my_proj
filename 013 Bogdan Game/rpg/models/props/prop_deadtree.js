/* МОДЕЛЬ ОБЪЕКТА: «МЁРТВОЕ ДЕРЕВО» — сухое дерево кладбища и болот (непроходимо).
   Процедурно (rpgDeadTreeArt): изогнутый ствол и ветви-развилки (рекурсия до 3 уровней).
   Арт 40x58 при scale 4 = 160x232 px в мире (≈3.2 роста героя). */
const DEADTREE_PAL = { T: '#4a3d33', C: '#3a2e26', D: '#2a221c', B: '#5e4f42' };
function rpgDeadTreeArt(opt) {
  opt = opt || {};
  const seed = opt.seed || 1, W = 40, H = 58, cx = 20;
  const g = [];
  for (let y = 0; y < H; y++) g.push(new Array(W).fill('.'));
  const put = function (x, y, c) {
    x = Math.round(x); y = Math.round(y);
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    g[y][x] = c;
  };
  const branch = function (x, y, ang, len, w, depth) {
    let px = x, py = y;
    for (let i = 0; i < len; i++) {
      px += Math.cos(ang); py += Math.sin(ang);
      ang += (rpgHash(Math.round(px), Math.round(py), seed + depth) - 0.5) * 0.18;
      const c = (i < len * 0.4 && depth < 2) ? 'T' : 'D';
      put(px, py, c);
      if (w > 1.4) put(px + 0.7, py, c);
      if (w > 2.4) put(px - 0.7, py, 'D');
    }
    if (depth <= 0 || len < 4) return;
    const n = 2 + (rpgHash(x, y, seed + 5) > 0.6 ? 1 : 0);
    for (let k = 0; k < n; k++) {
      const a2 = ang + (k - (n - 1) / 2) * (0.55 + rpgHash(x + k, y, seed + 7) * 0.35);
      branch(px, py, a2, len * (0.62 + rpgHash(x, y + k, seed + 9) * 0.15), Math.max(1, w * 0.68), depth - 1);
    }
  };
  // ствол: снизу вверх с лёгким изгибом
  let sx = cx, sy = H - 1, ang = -Math.PI / 2 + (rpgHash(seed, 2, 3) - 0.5) * 0.12;
  const trunkLen = 26;
  for (let i = 0; i < trunkLen; i++) {
    sx += Math.cos(ang); sy += Math.sin(ang);
    ang += (rpgHash(i, seed, 4) - 0.5) * 0.05;
    const w = 3.2 - i * 0.06 + (i > trunkLen - 6 ? 1.6 : 0);
    for (let k = -w; k <= w; k += 0.6) put(sx + k, sy, k < -w * 0.4 ? 'T' : (k > w * 0.4 ? 'D' : 'C'));
  }
  for (let k = -4; k <= 4; k++) { put(cx + k, H - 1, 'D'); if (Math.abs(k) > 1) put(cx + k, H - 2, 'D'); }   // корни
  branch(sx, sy, ang - 0.55, 12, 2.6, 3);
  branch(sx, sy, ang + 0.5, 13, 2.8, 3);
  branch(sx, sy, ang - 0.05, 14, 3, 3);
  return g.map(function (r) { return r.join(''); });
}
RPGProp('deadtree', { name: 'МЁРТВОЕ ДЕРЕВО', model: 'deadtree', block: { w: 0.65, h: 0.65 }, tall: true, anim: 'idle', fps: 1,
  auto: ['deadtree', 'deadtreeB'] });
function deadTreeDef(id, name, seed) {
  RPGModel(id, { name: name, kind: 'prop', scale: 4, pal: DEADTREE_PAL, frames: { idle: [rpgDeadTreeArt({ seed: seed })] } });
}
deadTreeDef('deadtree',  'МЁРТВОЕ ДЕРЕВО', 1);
deadTreeDef('deadtreeB', 'МЁРТВОЕ ДЕРЕВО', 5);
