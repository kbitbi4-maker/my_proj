/* МОДЕЛИ ОБЪЕКТОВ: ПРОХОДИМАЯ ПРИРОДА — трава разных цветов и размеров, цветы, клевер, папоротник,
   кусты (в половину роста героя), галька, проходимые лужи, грязь, листья, валежник, грибы, колосья.
   Все — block: 0 (сквозь них ходят), shot: true (снаряды не задерживают). Плоские (лужи/грязь/мох/
   листья/валежник) лежат слоем 1 (под героями) ромбом ровно в тайл (scale 2, 32x16 арт = 64x32 px).
   Прочие — scale 4 (4 px на символ, как у героев): куст 9–12 строк = 36–48 px (полроста героя 72 px).
   Варианты отрисовки — auto-список: у каждого типа 2–5 моделей (разные сиды, размеры, оттенки, цвета лепестков);
   выбор варианта — по месту (propModelId → хэш тайла), поэтому «копипасты» на карте нет. */
const NAT_PAL = {
  D: '#1a3a20', G: '#27582b', M: '#347436', L: '#4a9a44', K: '#6cc05a',       // зелень
  J: '#7a7a2c', j: '#a89a34', y: '#d8c45a',                                    // сухая трава/колосья
  R: '#d8483a', r: '#ff6a54', B: '#5a9ae0', b: '#9ad0ff', W: '#f2f0e0',       // цветы
  P: '#b85ad0', V: '#e8a0f0', Y: '#ffd24a', O: '#b8862a',                      // жёлтый/фиолет/золото
  T: '#6a4f33', t: '#8a6a44', C: '#3a2a1c',                                    // дерево, ветки
  S: '#6a6f78', s: '#8a9098', d: '#3a3e46', e: '#262b33',                      // камень
  U: '#23465e', u: '#2f6080', w: '#5c9cc4',                                    // вода
  N: '#4a3a28', n: '#5c4630', m: '#3a2e20'                                     // грязь
};
// ---- Пучок травы: n травинок разной высоты с наклоном (rpgTuftArt) ----
function rpgTuftArt(opt) {
  opt = opt || {};
  const W = opt.w || 9, H = opt.h || 6, seed = opt.seed || 1, n = opt.n || 5, rows = [];
  const low = opt.low || ['D', 'G', 'M'], top = opt.tip || ['L', 'K'];
  const blades = [];
  for (let i = 0; i < n; i++) {
    const x = 1 + Math.floor(rpgHash(i, 11, seed) * (W - 2));
    const h = Math.max(2, H - Math.floor(rpgHash(i, 17, seed) * (H * (opt.minH == null ? 0.45 : opt.minH))));
    blades.push({ x: x, h: h, lean: rpgHash(i, 23, seed) > 0.6 ? 1 : (rpgHash(i, 29, seed) > 0.65 ? -1 : 0), t: rpgHash(i, 31, seed) });
  }
  for (let y = 0; y < H; y++) {
    const row = [];
    for (let x = 0; x < W; x++) {
      let ch = '.';
      for (let i = 0; i < blades.length; i++) {
        const b = blades[i], k = H - 1 - y;
        if (k > b.h) continue;
        const bx = b.x + (k >= b.h - 1 ? b.lean : 0);
        if (x === bx) {
          if (k >= b.h - 1) ch = top[Math.floor(b.t * top.length) % top.length];
          else if (ch === '.' || b.t > 0.5) ch = k <= 1 ? low[0] : (b.t > 0.55 ? low[2] : low[1]);
        }
      }
      row.push(ch);
    }
    rows.push(row.join(''));
  }
  return rows;
}
// ---- Куст/крона: несколько шапок листвы, свет сверху-слева, тень снизу (rpgBushArt) ----
function rpgBushArt(opt) {
  opt = opt || {};
  const W = opt.w || 13, H = opt.h || 9, seed = opt.seed || 1, rows = [];
  const n = opt.n || 4, blobs = [[W / 2, H * 0.52, W * 0.32]];
  for (let i = 0; i < n; i++) {
    const a = Math.PI * (0.12 + (i / Math.max(1, n - 1)) * 1.76);
    const d = W * 0.27;
    blobs.push([W / 2 + Math.cos(a) * d * 1.15, H * 0.58 - Math.sin(a) * d * (0.55 + rpgHash(i, 3, seed) * 0.25),
      W * (0.19 + rpgHash(i, 5, seed) * 0.1)]);
  }
  const inLeaf = function (x, y) {
    for (let i = 0; i < blobs.length; i++) {
      const b = blobs[i], dx = x - b[0], dy = y - b[1];
      if (dx * dx + dy * dy <= b[2] * b[2]) return true;
    }
    return false;
  };
  const DRY = { K: 'y', L: 'j', M: 'J', G: 'J', D: 'N' };
  for (let y = 0; y < H; y++) {
    const row = [];
    for (let x = 0; x < W; x++) {
      let ch = '.';
      const px = x + 0.5, py = y + 0.5;
      if (inLeaf(px, py)) {
        const h = rpgHash(x, y, seed + 7);
        const light = (1 - px / W) * 0.55 + (1 - py / H) * 0.55;       // свет сверху-слева
        if (opt.berry && h > 0.9) ch = h > 0.95 ? 'R' : 'r';
        else if (light > 0.86) ch = h > 0.5 ? 'K' : 'L';
        else if (light > 0.62) ch = h > 0.45 ? 'L' : 'M';
        else if (light > 0.38) ch = h > 0.5 ? 'M' : 'G';
        else ch = h > 0.5 ? 'G' : 'D';
        if (!inLeaf(px, py + 1) || (!inLeaf(px - 1, py) && !inLeaf(px + 1, py))) ch = opt.dry ? 'N' : 'D';
        if (opt.dry && DRY[ch]) ch = DRY[ch];
      } else if (opt.trunk && Math.abs(px - W / 2) <= 0.55 && py > H - 3.2) ch = opt.dry ? 'C' : 'T';
      row.push(ch);
    }
    rows.push(row.join(''));
  }
  if (opt.dry) {                                                     // сухие прутья-ветки
    for (let y = Math.floor(H * 0.4); y < H - 2; y++) {
      const x = Math.round(W / 2 + (y % 2 ? 1 : -1) * (H - y) * 0.35);
      if (x >= 0 && x < W) rows[y] = rows[y].slice(0, x) + 'C' + rows[y].slice(x + 1);
    }
  }
  return rows;
}
// ---- Цветок: стебель с листом и головка из лепестков (rpgFlowerArt) ----
function rpgFlowerArt(opt) {
  opt = opt || {};
  const W = 7, H = opt.h || 8, petal = opt.petal || 'R', dark = opt.dark || 'r', core = opt.core || 'Y', rows = [];
  const hx = 3.6, hy = 2.4;
  for (let y = 0; y < H; y++) {
    const row = [];
    for (let x = 0; x < W; x++) {
      const dx = x + 0.5 - hx, dy = y + 0.5 - hy, d = Math.hypot(dx, dy);
      let ch = '.';
      if (d < 0.85) ch = core;
      else if (d < 2.25) ch = (dx + dy < 0) ? petal : dark;
      else if (x === 3 && y > 3) ch = y >= H - 1 ? 'D' : 'G';
      else if (y === H - 3 && (x === 2 || x === 4)) ch = 'M';
      row.push(ch);
    }
    rows.push(row.join(''));
  }
  return rows;
}
// ---- Полянка цветов: 2–3 цветка разного цвета и высоты в одном спрайте (rpgFlowerPatchArt) ----
function rpgFlowerPatchArt(seed, petals) {
  const W = 13, H = 8, rows = [], fl = [];
  for (let i = 0; i < petals.length; i++) {
    fl.push({ x: 1 + i * 4 + Math.floor(rpgHash(i, 3, seed) * 2), h: 5 + Math.floor(rpgHash(i, 5, seed) * 3),
      petal: petals[i], dark: petals[i] === 'Y' ? 'O' : (petals[i] === 'W' ? 's' : petals[i]),
      core: petals[i] === 'B' ? 'W' : 'Y', seed: seed + i * 7 });
  }
  for (let y = 0; y < H; y++) {
    const row = [];
    for (let x = 0; x < W; x++) {
      let ch = '.';
      for (let i = 0; i < fl.length; i++) {
        const f = fl[i], sx = x - f.x, top = H - f.h;
        if (sx === 0 && y >= top + 2 && y < H) ch = y >= H - 1 ? 'D' : 'G';
        else if (sx === -1 && y === H - 2 && i % 2 === 0) ch = 'M';
        const d = Math.hypot(x + 0.5 - (f.x + 0.5), y + 0.5 - (top + 1.5));
        if (d < 0.8) ch = f.core;
        else if (d < 1.9) ch = (x + y) % 2 ? f.petal : f.dark;
      }
      row.push(ch);
    }
    rows.push(row.join(''));
  }
  return rows;
}
// ---- Галька/камни: n округлых камешков с бликом сверху-слева (rpgPebbleArt) ----
function rpgPebbleArt(opt) {
  opt = opt || {};
  const W = opt.w || 10, H = opt.h || 5, seed = opt.seed || 1, rows = [], n = opt.n || 4, st = [];
  for (let i = 0; i < n; i++) {
    st.push([1.2 + rpgHash(i, 3, seed) * (W - 2.4), H - 1 - rpgHash(i, 5, seed) * (H - 1.6),
      1 + rpgHash(i, 7, seed) * (opt.big ? 2.4 : 1.1), 0.7 + rpgHash(i, 11, seed) * (opt.big ? 1.5 : 0.8)]);
  }
  for (let y = 0; y < H; y++) {
    const row = [];
    for (let x = 0; x < W; x++) {
      let ch = '.';
      for (let i = 0; i < st.length; i++) {
        const s = st[i], dx = (x + 0.5 - s[0]) / s[2], dy = (y + 0.5 - s[1]) / s[3], d = dx * dx + dy * dy;
        if (d <= 1) ch = (dx + dy < -0.35) ? 's' : (d > 0.72 || dy > 0.25 ? 'd' : 'S');
      }
      row.push(ch);
    }
    rows.push(row.join(''));
  }
  return rows;
}
// ---- Плоское пятно в тайл (лужа / грязь / мох): 32x16 арт = ромб тайла при scale 2 (rpgFlatPatchArt) ----
function rpgFlatPatchArt(opt) {
  opt = opt || {};
  const seed = opt.seed || 1, rows = [];
  for (let y = 0; y < 16; y++) {
    const row = [];
    for (let x = 0; x < 32; x++) {
      const dt = Math.abs(x + 0.5 - 16) / 16 + Math.abs(y + 0.5 - 8) / 8;
      const n = rpgHash(x, y, seed) - 0.5, tone = rpgHash(Math.floor(x / 4), Math.floor(y / 2), seed + 5);
      let ch = '.';
      if (dt + n * 0.22 <= (opt.lim == null ? 0.8 : opt.lim)) {
        if (opt.kind === 'puddle') {
          ch = n > 0.34 ? 'w' : (tone > 0.55 ? 'u' : 'U');
          if (dt > 0.62) ch = n > 0.2 ? 'U' : 'N';                     // мокрый берег
          if (dt > 0.74) ch = 'N';
        } else if (opt.kind === 'mud') {
          ch = n > 0.36 ? 'n' : (tone > 0.55 ? 'N' : 'm');
          if (dt > 0.66) ch = 'm';
          if (n > 0.45) ch = 'C';                                      // тёмные комья
        } else {
          ch = n > 0.25 ? 'M' : (tone > 0.5 ? 'G' : 'D');
          if (n > 0.55) ch = 'L';
        }
      }
      row.push(ch);
    }
    rows.push(row.join(''));
  }
  return rows;
}
// ---- Россыпь в тайл (опавшие листья / валежник): редкие пятна по ромбу (rpgScatterArt) ----
function rpgScatterArt(opt) {
  opt = opt || {};
  const seed = opt.seed || 1, chars = opt.chars || ['T', 't', 'C'], rows = [];
  for (let y = 0; y < 16; y++) {
    const row = [];
    for (let x = 0; x < 32; x++) {
      const dt = Math.abs(x + 0.5 - 16) / 16 + Math.abs(y + 0.5 - 8) / 8;
      const h = rpgHash(x, y, seed);
      let ch = '.';
      if (dt < 0.88 && h > (opt.thresh == null ? 0.86 : opt.thresh)) ch = chars[Math.floor(rpgHash(x, y, seed + 7) * chars.length) % chars.length];
      if (opt.twigs) {                                                 // веточки-линии поперёк тайла
        const l = Math.floor(y / 3);
        if (Math.abs((x + l * 7) % 11 - 2) < 0.7 && dt < 0.8 && rpgHash(l, seed, 3) > 0.35) ch = h > 0.5 ? 'T' : 'C';
      }
      row.push(ch);
    }
    rows.push(row.join(''));
  }
  return rows;
}
// ---- Описание объекта + модель (общий помощник для природы) ----
function natDef(id, name, models, opts) {
  const def = { name: name, model: models[0], block: 0, shot: true, anim: 'idle', fps: 1 };
  if (models.length > 1) def.auto = models;
  if (opts) for (const k in opts) def[k] = opts[k];
  RPGProp(id, def);
}
function natModel(id, name, rowsData, flat) {
  RPGModel(id, { name: name, kind: 'prop', scale: flat ? 2 : 4, pal: NAT_PAL, frames: { idle: [rowsData] } });
}
const NAT_FLAT = { layer: 1, oy: 16 };

// ---- ТРАВА: 4 варианта (низкая/средняя/высокая, разные оттенки) ----
natModel('natGrassA', 'ТРАВА', rpgTuftArt({ w: 7, h: 5, seed: 1, n: 4 }));
natModel('natGrassB', 'ТРАВА', rpgTuftArt({ w: 9, h: 6, seed: 2, n: 6 }));
natModel('natGrassC', 'ТРАВА', rpgTuftArt({ w: 8, h: 7, seed: 3, n: 5, tip: ['K', 'L', 'M'] }));
natModel('natGrassD', 'ТРАВА', rpgTuftArt({ w: 10, h: 4, seed: 4, n: 7, low: ['G', 'M', 'L'], tip: ['L', 'K'] }));
natDef('grass', 'ТРАВА', ['natGrassA', 'natGrassB', 'natGrassC', 'natGrassD']);
// ---- ВЫСОКАЯ ТРАВА (по колено герою) ----
natModel('natGrassTallA', 'ВЫСОКАЯ ТРАВА', rpgTuftArt({ w: 9, h: 10, seed: 11, n: 6, minH: 0.25 }));
natModel('natGrassTallB', 'ВЫСОКАЯ ТРАВА', rpgTuftArt({ w: 11, h: 12, seed: 12, n: 7, minH: 0.25 }));
natModel('natGrassTallC', 'ВЫСОКАЯ ТРАВА', rpgTuftArt({ w: 8, h: 11, seed: 13, n: 5, minH: 0.2, tip: ['y', 'K'] }));
natDef('grassTall', 'ВЫСОКАЯ ТРАВА', ['natGrassTallA', 'natGrassTallB', 'natGrassTallC']);
// ---- СУХАЯ ТРАВА (осенняя, желтоватая) ----
natModel('natGrassDryA', 'СУХАЯ ТРАВА', rpgTuftArt({ w: 9, h: 7, seed: 21, n: 6, low: ['J', 'j', 'J'], tip: ['y', 'j'] }));
natModel('natGrassDryB', 'СУХАЯ ТРАВА', rpgTuftArt({ w: 8, h: 9, seed: 22, n: 5, low: ['J', 'j', 'N'], tip: ['y', 'y'] }));
natModel('natGrassDryC', 'СУХАЯ ТРАВА', rpgTuftArt({ w: 10, h: 5, seed: 23, n: 7, low: ['N', 'J', 'j'], tip: ['j', 'y'] }));
natDef('grassDry', 'СУХАЯ ТРАВА', ['natGrassDryA', 'natGrassDryB', 'natGrassDryC']);
// ---- КЛЕВЕР ----
natModel('natCloverA', 'КЛЕВЕР', rpgTuftArt({ w: 7, h: 3, seed: 31, n: 6, low: ['G', 'M', 'G'], tip: ['L', 'K'] }));
natModel('natCloverB', 'КЛЕВЕР', rpgTuftArt({ w: 9, h: 4, seed: 32, n: 8, low: ['M', 'L', 'G'], tip: ['K', 'L'] }));
natDef('clover', 'КЛЕВЕР', ['natCloverA', 'natCloverB']);
// ---- ПАПОРОТНИК ----
natModel('natFernA', 'ПАПОРОТНИК', rpgBushArt({ w: 13, h: 7, seed: 41, n: 5 }));
natModel('natFernB', 'ПАПОРОТНИК', rpgBushArt({ w: 11, h: 8, seed: 42, n: 4 }));
natDef('fern', 'ПАПОРОТНИК', ['natFernA', 'natFernB']);
// ---- МОХ (плоский, слой 1) ----
natModel('natMossA', 'МОХ', rpgFlatPatchArt({ kind: 'moss', seed: 51 }), true);
natModel('natMossB', 'МОХ', rpgFlatPatchArt({ kind: 'moss', seed: 52, lim: 0.68 }), true);
natDef('moss', 'МОХ', ['natMossA', 'natMossB'], NAT_FLAT);
// ---- ЦВЕТЫ: 5 окрасок ----
natModel('natFlowerR', 'ЦВЕТЫ (КРАСНЫЕ)', rpgFlowerArt({ petal: 'R', dark: 'r', core: 'Y' }));
natModel('natFlowerB', 'ЦВЕТЫ (СИНИЕ)', rpgFlowerArt({ petal: 'B', dark: 'b', core: 'W' }));
natModel('natFlowerY', 'ЦВЕТЫ (ЖЁЛТЫЕ)', rpgFlowerArt({ petal: 'Y', dark: 'O', core: 'W' }));
natModel('natFlowerW', 'ЦВЕТЫ (БЕЛЫЕ)', rpgFlowerArt({ petal: 'W', dark: 's', core: 'Y' }));
natModel('natFlowerP', 'ЦВЕТЫ (ЛИЛОВЫЕ)', rpgFlowerArt({ petal: 'P', dark: 'V', core: 'Y' }));
natDef('flower', 'ЦВЕТЫ', ['natFlowerR', 'natFlowerB', 'natFlowerY', 'natFlowerW', 'natFlowerP']);
// ---- ЛУГОВЫЕ ЦВЕТЫ (полянка из 2–3 цветков) ----
natModel('natFlowerPatchA', 'ЛУГОВЫЕ ЦВЕТЫ', rpgFlowerPatchArt(71, ['R', 'Y', 'W']));
natModel('natFlowerPatchB', 'ЛУГОВЫЕ ЦВЕТЫ', rpgFlowerPatchArt(72, ['B', 'P', 'Y']));
natModel('natFlowerPatchC', 'ЛУГОВЫЕ ЦВЕТЫ', rpgFlowerPatchArt(73, ['W', 'R', 'V']));
natDef('flowerB', 'ЛУГОВЫЕ ЦВЕТЫ', ['natFlowerPatchA', 'natFlowerPatchB', 'natFlowerPatchC']);
// ---- КУСТ (в половину роста героя: 36–40 px) и варианты ----
natModel('natBushA', 'КУСТ', rpgBushArt({ w: 13, h: 9, seed: 81, n: 4, trunk: true }));
natModel('natBushB', 'КУСТ', rpgBushArt({ w: 11, h: 8, seed: 82, n: 3 }));
natModel('natBushC', 'КУСТ', rpgBushArt({ w: 15, h: 9, seed: 83, n: 5, trunk: true }));
natDef('bush', 'КУСТ', ['natBushA', 'natBushB', 'natBushC']);
natModel('natBushTallA', 'ВЫСОКИЙ КУСТ', rpgBushArt({ w: 13, h: 11, seed: 91, n: 5, trunk: true }));
natModel('natBushTallB', 'ВЫСОКИЙ КУСТ', rpgBushArt({ w: 15, h: 12, seed: 92, n: 6, trunk: true }));
natModel('natBushTallC', 'ВЫСОКИЙ КУСТ', rpgBushArt({ w: 12, h: 10, seed: 93, n: 4, trunk: true }));
natDef('bushTall', 'ВЫСОКИЙ КУСТ', ['natBushTallA', 'natBushTallB', 'natBushTallC']);
natModel('natBushBerryA', 'КУСТ С ЯГОДАМИ', rpgBushArt({ w: 13, h: 9, seed: 101, n: 4, berry: true, trunk: true }));
natModel('natBushBerryB', 'КУСТ С ЯГОДАМИ', rpgBushArt({ w: 12, h: 10, seed: 102, n: 5, berry: true }));
natDef('bushBerry', 'КУСТ С ЯГОДАМИ', ['natBushBerryA', 'natBushBerryB']);
natModel('natBushDryA', 'СУХОЙ КУСТ', rpgBushArt({ w: 12, h: 9, seed: 111, n: 4, dry: true }));
natModel('natBushDryB', 'СУХОЙ КУСТ', rpgBushArt({ w: 10, h: 8, seed: 112, n: 3, dry: true }));
natDef('bushDry', 'СУХОЙ КУСТ', ['natBushDryA', 'natBushDryB']);
// ---- ГАЛЬКА (4 варианта) и КАМНИ ----
natModel('natPebbleA', 'ГАЛЬКА', rpgPebbleArt({ w: 9, h: 4, seed: 121, n: 4 }));
natModel('natPebbleB', 'ГАЛЬКА', rpgPebbleArt({ w: 11, h: 4, seed: 122, n: 5 }));
natModel('natPebbleC', 'ГАЛЬКА', rpgPebbleArt({ w: 8, h: 5, seed: 123, n: 3 }));
natModel('natPebbleD', 'ГАЛЬКА', rpgPebbleArt({ w: 12, h: 3, seed: 124, n: 6 }));
natDef('pebble', 'ГАЛЬКА', ['natPebbleA', 'natPebbleB', 'natPebbleC', 'natPebbleD']);
natModel('natPebbleBigA', 'КАМНИ', rpgPebbleArt({ w: 13, h: 7, seed: 131, n: 3, big: true }));
natModel('natPebbleBigB', 'КАМНИ', rpgPebbleArt({ w: 12, h: 6, seed: 132, n: 2, big: true }));
natDef('pebbleBig', 'КАМНИ', ['natPebbleBigA', 'natPebbleBigB']);
// ---- ПРОХОДИМАЯ ЛУЖА / ГРЯЗЬ / ЛИСТЬЯ / ВАЛЕЖНИК (плоские, слой 1) ----
natModel('natPuddleA', 'ЛУЖА', rpgFlatPatchArt({ kind: 'puddle', seed: 141 }), true);
natModel('natPuddleB', 'ЛУЖА', rpgFlatPatchArt({ kind: 'puddle', seed: 142, lim: 0.66 }), true);
natModel('natPuddleC', 'ЛУЖА', rpgFlatPatchArt({ kind: 'puddle', seed: 143, lim: 0.9 }), true);
natDef('puddle', 'ЛУЖА', ['natPuddleA', 'natPuddleB', 'natPuddleC'], NAT_FLAT);
natModel('natMudA', 'ГРЯЗЬ', rpgFlatPatchArt({ kind: 'mud', seed: 151 }), true);
natModel('natMudB', 'ГРЯЗЬ', rpgFlatPatchArt({ kind: 'mud', seed: 152, lim: 0.66 }), true);
natModel('natMudC', 'ГРЯЗЬ', rpgFlatPatchArt({ kind: 'mud', seed: 153, lim: 0.92 }), true);
natDef('mud', 'ГРЯЗЬ', ['natMudA', 'natMudB', 'natMudC'], NAT_FLAT);
natModel('natLeavesA', 'ОПАВШИЕ ЛИСТЬЯ', rpgScatterArt({ seed: 161, chars: ['T', 't', 'R', 'y', 'O'], thresh: 0.84 }), true);
natModel('natLeavesB', 'ОПАВШИЕ ЛИСТЬЯ', rpgScatterArt({ seed: 162, chars: ['T', 'O', 'J', 'R'], thresh: 0.88 }), true);
natDef('leaves', 'ЛИСТЬЯ', ['natLeavesA', 'natLeavesB'], NAT_FLAT);
natModel('natTwigsA', 'ВАЛЕЖНИК', rpgScatterArt({ seed: 171, chars: ['T', 'C'], thresh: 0.93, twigs: true }), true);
natModel('natTwigsB', 'ВАЛЕЖНИК', rpgScatterArt({ seed: 172, chars: ['T', 'C', 'J'], thresh: 0.95, twigs: true }), true);
natDef('twigs', 'ВАЛЕЖНИК', ['natTwigsA', 'natTwigsB'], NAT_FLAT);
// ---- ГРИБЫ (шляпка с бликом, ножка, малый гриб; второй вариант — зеркальный) ----
function rpgMushroomArt(seed) {
  const rows = [
    '...DDD....',
    '..DRRRD...',
    '.DRrRRRD..',
    '.DDDDDDD..',
    '..DWWWD.D.',
    '..DWWWDDRD',
    '.G.DWD.DD.'
  ];
  return seed % 2 ? rows.map(function (r) { return r.split('').reverse().join(''); }) : rows;
}
natModel('natMushroomA', 'ГРИБЫ', rpgMushroomArt(1));
natModel('natMushroomB', 'ГРИБЫ', rpgMushroomArt(2));
natDef('mushroom', 'ГРИБЫ', ['natMushroomA', 'natMushroomB']);
// ---- КОЛОСЬЯ (поле пшеницы) ----
natModel('natWheatA', 'КОЛОСЬЯ', rpgTuftArt({ w: 10, h: 10, seed: 181, n: 7, low: ['J', 'j', 'O'], tip: ['y', 'y', 'Y'] }));
natModel('natWheatB', 'КОЛОСЬЯ', rpgTuftArt({ w: 12, h: 11, seed: 182, n: 8, low: ['O', 'j', 'J'], tip: ['Y', 'y'] }));
natDef('wheat', 'КОЛОСЬЯ', ['natWheatA', 'natWheatB']);
// ---- СТОГ СЕНА (непроходим, но невысокий — снаряды летят поверх: shot: true) ----
const HAY_PAL = { O: '#b8862a', y: '#e0c060', j: '#a88a30', T: '#6a4f33', D: '#4a3418' };
function hayDef(id, name, model, flip) {
  let rows = [
    '.....OOOO.....',
    '...OyyyyyyO...',
    '..OyyjjjyyyO..',
    '.OyyjjyyjjyyO.',
    '.OjjyyjjyyjjO.',
    'OjjjyyjjyyjjjO',
    'OjjjjjjjjjjjjO',
    'OTTTTTTTTTTTTO',
    'OjjjjjjjjjjjjO',
    '.OjjjjjjjjjjO.',
    '..OOOOOOOOOO..'
  ];
  if (flip) rows = rows.map(function (r) { return r.split('').reverse().join(''); });
  RPGModel(model, { name: name, kind: 'prop', scale: 4, pal: HAY_PAL, frames: { idle: [rows] } });
}
hayDef('haystack', 'СТОГ СЕНА', 'haystack', false);
hayDef('haystackB', 'СТОГ СЕНА', 'haystackB', true);
RPGProp('haystack', { name: 'СТОГ СЕНА', model: 'haystack', block: { w: 0.9, h: 0.7 }, shot: true, anim: 'idle', fps: 1,
  auto: ['haystack', 'haystackB'] });




