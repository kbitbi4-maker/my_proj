/* МОДЕЛЬ ОБЪЕКТА: «СТЕНА» — высокая каменная стена (1x1 тайл, непроходимо).
   Стена — изометрический блок-куб на весь ромб тайла: соседние блоки стыкуются грань-в-грань
   в любую сторону (по X и по Y, углы/Т-образные/крестовые — без щелей).
   Арт строится процедурно (rpgWallArt): верхняя грань-ромб + две передние грани с кладкой.
   Варианты (плющ, трещины, мох, бойница, факел, стык-пилон, низкая, руины) — в prop_wall_variants.js.
   wall:true — считается стеной (авто-стык углов), tall:true — прозрачнеет у героя (см. render.js). */
const WALL_PAL = {
  D: '#23262d', S: '#5c6272', L: '#7c8394', M: '#454b58', N: '#333843',
  T: '#697080', t: '#575d6c', K: '#8f96a6',
  G: '#2f6a33', g: '#21482a', m: '#3c5a36', C: '#171a20', W: '#0c0e13',
  Y: '#ffdd66', F: '#ff9a2e', R: '#e0562a', B: '#2a2622',
  Z: '#4a6f8a', z: '#2c4456', H: '#ffdc8a', O: '#7a4a24', o: '#4a2c14'
};
function wallPip(poly, x, y) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
    if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) inside = !inside;
  }
  return inside;
}
function wallStamp(rows, x0, y0, pat) {
  for (let i = 0; i < pat.length; i++) {
    const y = y0 + i;
    if (y < 0 || y >= rows.length) continue;
    for (let j = 0; j < pat[i].length; j++) {
      const ch = pat[i][j];
      const x = x0 + j;
      if (ch !== ' ' && x >= 0 && x < rows[y].length) rows[y][x] = ch;
    }
  }
}

// Процедурный арт стены: hgt — высота стенки в пикселях-строках (16 = высокая, 8 = низкий парапет,
// 22 = «высокая стена»/крыша/колонна), opt: seed, ivy (плющ), crumble (осыпавшийся верх), moss (мох),
// dark (тёмный камень + бойница), torch (факел на кронштейне), post (стык-пилон), rubble (щебень у основания),
// win (окно: true — стекло, 'lit' — тёплый свет), door (закрытая дверь), hole ({hw, top, arch, door}) — сквозной проём.
// Кладка БЕСШОВНАЯ: у блока нет рамки по краям тайла (соседние стены сливаются в одну, без «квадратиков»).
function rpgWallArt(opt) {
  opt = opt || {};
  const hgt = opt.hgt || 22, H = 23 + hgt, W = 32, seed = opt.seed || 1, rows = [];
  const polySW = [[0, 15], [16, 23], [16, 23 + hgt], [0, 15 + hgt]];
  const polySE = [[16, 23], [32, 15], [32, 15 + hgt], [16, 23 + hgt]];
  // грань в точке экрана арта: сторона, высота v от кромки, dx до середины грани
  const faceAt = function (px, py) {
    const inSW = wallPip(polySW, px, py), inSE = wallPip(polySE, px, py);
    if (!inSW && !inSE) return null;
    const topY = inSW ? 15 + px / 2 : 23 - (px - 16) / 2;
    return { sw: inSW, v: Math.max(0, py - topY), dx: Math.abs(px - (inSW ? 8 : 24)) };
  };
  for (let y = 0; y < H; y++) {
    const row = [];
    for (let x = 0; x < W; x++) {
      const px = x + 0.5, py = y + 0.5;
      const dt = Math.abs(px - 16) / 16 + Math.abs(py - 15) / 8;
      const inTop = dt <= 1.0;
      const inSW = wallPip(polySW, px, py);
      const inSE = wallPip(polySE, px, py);
      let ch = '.';
      if (inTop) {
        const joint = ((x + y * 2) % 8 === 0) || ((x - y * 2 + 128) % 8 === 0);
        ch = joint || rpgHash(x, y, seed) > 0.82 ? 't' : 'T';
        if (opt.burnt && rpgHash(x, y, seed + 4) > 0.3) ch = 'B';       // обгоревшая вершина
        if (opt.moss && rpgHash(x, y, seed + 9) > 0.72) ch = 'm';
        if (dt > 0.9 && py > 15.3) ch = opt.post ? 'K' : 'L';          // светлая кромка по переднему ребру
        if (opt.post && (x <= 2 || x >= 29 || Math.abs(x - 15.5) <= 1.6)) ch = 'L';
      } else if (inSW || inSE) {
        const isSW = inSW;
        const topY = isSW ? 15 + px / 2 : 23 - (px - 16) / 2;
        let v = py - topY; if (v < 0) v = 0;
        const course = Math.floor(v / 4);
        const u = x + (course % 2 ? 4 : 0);
        const hv = rpgHash(x, course, seed + (isSW ? 1 : 2));
        if (v > hgt - 1.0) ch = 'D';                                   // подошва (тень у земли)
        else if (v < 0.9) ch = isSW ? 'K' : 'L';                       // кромка под верхней гранью
        else if (Math.floor(v) % 4 === 0 || u % 8 === 0) ch = 'D';     // швы кладки
        else if (Math.abs(px - 16) < 1.2) ch = 'N';                    // переднее ребро блока
        else {
          if (opt.burnt) ch = isSW ? (hv > 0.55 ? 'B' : 'C') : (hv > 0.5 ? 'C' : 'B');
          else if (opt.dark) ch = isSW ? (hv > 0.55 ? 'S' : 'N') : (hv > 0.5 ? 'N' : 'M');
          else ch = isSW ? (hv > 0.62 ? 'L' : 'S') : (hv > 0.55 ? 'M' : 'S');
          if (opt.moss && rpgHash(x, y, seed + 5) > 0.63 + v * 0.008) ch = 'm';
          if (opt.ivy) {                                               // плющ: пряди снизу вверх
            const col = Math.floor(x / 3), hc = rpgHash(col, 0, seed + 7);
            if (hc > 0.46) {
              const bot = hgt - (hc - 0.46) * 2.1 * Math.max(3, hgt - 4);
              if (v > bot && rpgHash(x, Math.floor(y / 2), seed + 8) > 0.22) {
                ch = rpgHash(x, y, seed + 13) > 0.5 ? 'G' : 'g';
              }
            }
          }
          if (opt.crumble && rpgHash(x, course, seed + 17) > 0.8 && v > 2 && v < hgt - 3) ch = 'C';
        }
        if (opt.post && ch !== 'D' && ch !== '.' && (x <= 2 || x >= 29 || Math.abs(x - 15.5) <= 1.6)) {
          ch = (course % 2) ? 'L' : 'K';                               // угловые камни-пилоны на стыке
        }
      }
      row.push(ch);
    }
    rows.push(row);
  }
  // окно / дверь на обеих видимых гранях (привязаны к полу — у высоких стен окно не уезжает наверх)
  if (opt.win || opt.door) {
    const wBot = hgt - 9.6, wTop = wBot - 7.2, wMid = (wTop + wBot) / 2;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const fa = faceAt(x + 0.5, y + 0.5);
      if (!fa) continue;
      const v = fa.v, dx = fa.dx;
      if (opt.win) {
        if (v >= wTop && v <= wBot && dx <= 4.6) {
          if (v < wTop + 0.8 || v > wBot - 0.8 || dx > 3.5) rows[y][x] = 'D';  // рама
          else if (dx < 0.9 || Math.abs(v - wMid) < 0.8) rows[y][x] = 'D';     // переплёт
          else if (opt.win === 'lit') rows[y][x] = rpgHash(x, y, seed + 23) > 0.35 ? 'H' : 'Y';
          else rows[y][x] = rpgHash(x, y, seed + 23) > 0.3 ? 'Z' : 'z';
        } else if (v > wBot && v <= wBot + 0.8 && dx <= 5.6) rows[y][x] = 'K'; // подоконник
      }
      if (opt.door) {
        const top = Math.max(3.4, hgt - 17.6), bot = hgt - 1.0;
        if (v >= top && v <= bot && dx <= 4.6) {
          if (dx > 3.6 || v <= top + 0.9 || v >= bot - 1.0) rows[y][x] = 'D';
          else if (dx < 1.0 && v > (top + bot) / 2 - 0.7 && v < (top + bot) / 2 + 0.7) rows[y][x] = 'Y';
          else rows[y][x] = (x % 2) ? 'O' : 'o';                            // доски
        }
      }
    }
  }
  // сквозной проём (проходимые дверь/арка): створ в гранях, рама и перекладина-архитрав.
  // hole.open — АБСОЛЮТНАЯ высота проёма в строках арта (дверь под босса: 76 строк = 152 px),
  // hole.top — просвет под верхом стены (если open не задан). hole.hw = 8 — во всю грань тайла
  // (две такие двери рядом дают проход шириной 2 тайла).
  if (opt.hole) {
    const hw = opt.hole.hw == null ? 4 : opt.hole.hw, arch = !!opt.hole.arch, wood = !!opt.hole.door;
    const open = opt.hole.open ? Math.min(opt.hole.open, hgt - 2.6) : (hgt - (opt.hole.top == null ? 2.6 : opt.hole.top));
    const top = hgt - open;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const fa = faceAt(x + 0.5, y + 0.5);
      if (!fa) continue;
      const v = fa.v, dx = fa.dx;
      if (v < top || v > hgt) continue;
      if (v < top + 2.4 && dx <= hw + 1.6) {                       // архитрав над проёмом
        rows[y][x] = (x % 2) ? 'K' : 'L';
        continue;
      }
      let lim = hw;
      if (arch) { const k = Math.min(1, (v - top) / 2.4); if (k < 1) lim = hw * k; }
      if (dx <= lim) rows[y][x] = '.';
      else if (dx <= lim + 1.4) rows[y][x] = wood ? ((x % 2) ? 'O' : 'o') : 'D';
    }
    if (opt.hole.bars) {                                           // поднятая решётка в верхней части проёма
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const fa = faceAt(x + 0.5, y + 0.5);
        if (!fa) continue;
        const v = fa.v;
        if (v <= top + 2.4 || v > top + 30 || fa.dx > hw) continue;
        if (Math.round(x) % 3 === 0 || Math.abs(v - (top + 15)) < 1.2) rows[y][x] = 'D';
      }
    }
  }
  if (opt.crumble) {                                                   // осыпавшийся верх (рваная кромка)
    for (let x = 0; x < W; x++) {
      const n = rpgHash(Math.floor(x / 2), 3, seed + 21);
      const cut = n > 0.5 ? Math.round((n - 0.5) * 16) : 0;
      if (!cut) continue;
      for (let y = 0; y < 7 + cut && y < H; y++) rows[y][x] = '.';
      for (let y = 7; y < H; y++) {
        const px = x + 0.5, py = y + 0.5;
        const inSW = wallPip(polySW, px, py), inSE = wallPip(polySE, px, py);
        if (inSW || inSE) {
          const topY = inSW ? 15 + px / 2 : 23 - (px - 16) / 2;
          if (py - topY < cut * 0.5) rows[y][x] = '.';
        }
      }
    }
  }
  if (opt.dark) {                                                      // бойница на правой грани (ниже верха)
    const ly = H - 30;
    for (let y = ly; y <= ly + 8; y++) for (let x = 24; x <= 26; x++) {
      if (rows[y] && rows[y][x] !== '.') rows[y][x] = (x === 24 || y === ly || y === ly + 8 || x === 26) ? 'D' : 'W';
    }
  }
  if (opt.torch) wallStamp(rows, 20, H - 27, ['  F  ', ' FYF ', ' FRF ', ' RFYF', '  B  ', '  BB ', '  B  ']);
  if (opt.rubble) {                                                    // щебень у подошвы
    for (let x = 5; x < 27; x++) {
      const n = rpgHash(x, 1, seed + 31);
      if (n > 0.45) for (let k = 0; k < 1 + (n > 0.72 ? 1 : 0); k++) {
        const y = H - 1 - k;
        if (rows[y] && rows[y][x] !== '.') rows[y][x] = k ? 'D' : 'C';
      }
    }
  }
  return rows.map(function (r) { return r.join(''); });
}

// Элемент стены/здания: описание объекта + модель (процедурный арт) + запись в RPG_ART,
// чтобы по уровню высоты (o.h = 1..4) строился вариант той же стены нужной высоты (rpgArtModel в world.js).
// hgtLvl: false — высота не масштабируется (низкие парапеты, руины, скалы).
function wallDef(id, name, model, opts) {
  const def = { name: name, model: model, block: { w: 1, h: 1 }, anim: 'idle', fps: 1, wall: true, tall: true, hgtLvl: true };
  if (opts) for (const k in opts) if (k !== '_art' && k !== '_pal') def[k] = opts[k];
  RPGProp(id, def);
  const pal = (opts && opts._pal) || WALL_PAL;
  const art = (opts && opts._art) || {};
  RPGModel(model, { name: name, kind: 'prop', scale: 2, pal: pal, frames: { idle: [rpgWallArt(art)] } });
  RPG_ART[model] = { paint: rpgWallArt, art: art, pal: pal, name: name };
}
wallDef('wall', 'СТЕНА', 'wall', {
  autoCorner: 'wallPost', auto: ['wall', 'wallIvy', 'wallCracked', 'wallMoss', 'wallDark', 'wallTorch'],
  _art: { seed: 1 }
});

