/* МОДЕЛЬ ОБЪЕКТА: «ДУБ» — большое лиственное дерево (непроходимо).
   Рисуется процедурно (rpgTreeArt): ствол с корнями и крона из «шапок» листвы с бликами сверху-слева
   и тенью снизу-справа. Арт 48x66 при scale 4 = 192x264 px в мире (≈3.7 роста героя и 1.8 роста босса).
   Варианты (auto) выбираются по месту — десяток деревьев на карте выглядит по-разному, но плотно. */
const TREE_PAL = {
  D: '#122e18', G: '#1c4522', S: '#27582b', M: '#2f6a33', L: '#3d8340', K: '#5aa04e',
  T: '#5a3f28', B: '#755634', C: '#3a2919', R: '#2e2114'
};
function rpgTreeArt(opt) {
  opt = opt || {};
  const seed = opt.seed || 1, W = 48, H = 66, cx = 24, rows = [];
  // крона: центральная шапка + дуга шапок сверху + две боковые понизу
  const blobs = [[cx, 27, 16 + rpgHash(seed, 1, 11) * 3]];
  for (let i = 0; i < 5; i++) {
    const a = Math.PI * (1.05 + i * 0.225);                 // верхняя дуга (слева → вверх → справа)
    const r = 10 + rpgHash(i, seed, 3) * 4;
    const d = 14 + rpgHash(i, seed, 4) * 5;
    blobs.push([cx + Math.cos(a) * d, 27 + Math.sin(a) * d * 0.85, r]);
  }
  blobs.push([cx - 13 - rpgHash(seed, 5, 2) * 3, 33, 10]);
  blobs.push([cx + 13 + rpgHash(seed, 6, 2) * 3, 32, 10]);
  const blobAt = function (x, y) {
    for (let i = blobs.length - 1; i >= 0; i--) {
      const b = blobs[i], dx = x - b[0], dy = y - b[1];
      if (dx * dx + dy * dy <= b[2] * b[2]) return b;
    }
    return null;
  };
  const trunkTop = 26;
  for (let y = 0; y < H; y++) {
    const row = [];
    for (let x = 0; x < W; x++) {
      const px = x + 0.5, py = y + 0.5;
      let ch = '.';
      if (y >= trunkTop) {                                    // ствол с корнями
        const t = (y - trunkTop) / (H - 1 - trunkTop);
        const half = 3 + t * 2.4 + (t > 0.86 ? (t - 0.86) * 18 : 0);
        const dx = px - cx;
        if (Math.abs(dx) <= half) {
          const h = rpgHash(x, y >> 1, seed + 7);
          ch = dx < -half * 0.3 ? (h > 0.5 ? 'B' : 'T') : (dx > half * 0.3 ? (h > 0.5 ? 'R' : 'C') : (h > 0.6 ? 'T' : 'C'));
        }
      }
      const b = blobAt(px, py);
      if (b) {                                                // листва: свет сверху-слева, тень снизу-справа
        const nx = (px - b[0]) / b[2], ny = (py - b[1]) / b[2];
        const h = rpgHash(x, y, seed + 3);
        const sh = -nx * 0.42 - ny * 0.8;
        if (sh > 0.34) ch = h > 0.55 ? 'L' : 'M';
        else if (sh > -0.28) ch = h > 0.7 ? 'L' : (h > 0.38 ? 'M' : 'S');
        else ch = h > 0.5 ? 'G' : 'S';
        if (h > 0.94) ch = 'K';
        if (!blobAt(px - 1, py) || !blobAt(px + 1, py) || !blobAt(px, py - 1) || !blobAt(px, py + 1)) ch = 'D';
      }
      row.push(ch);
    }
    rows.push(row.join(''));
  }
  return rows;
}
RPGProp('tree', { name: 'ДУБ', model: 'tree', block: { w: 0.7, h: 0.7 }, tall: true, anim: 'idle', fps: 1,
  auto: ['tree', 'treeB', 'treeC'] });
function treeDef(id, name, seed) {
  RPGModel(id, { name: name, kind: 'prop', scale: 4, pal: TREE_PAL, frames: { idle: [rpgTreeArt({ seed: seed })] } });
}
treeDef('tree',  'ДУБ', 1);
treeDef('treeB', 'ДУБ', 2);
treeDef('treeC', 'ДУБ', 3);
