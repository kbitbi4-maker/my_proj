/* МОДЕЛИ ОБЪЕКТОВ: ЭЛЕМЕНТЫ ЗДАНИЙ (высокие стены, окна, двери, арки, крыши, колонны).
   Стены рисует rpgWallArt (prop_wall.js) с опциями win/door/hole; крыши и колонны — процедурно здесь.
   Проходимые входы (door, arch) — block: 0 (сквозь них ходят), wall: true (стыкуются с кладками).
   КРЫША — тонкая плита-навес (топ-грань + свес), ставится НА ВЕРХ стен: высота = уровень объекта o.h
   (1..4 → те же 44/88/132/176 px, что у стен, см. propGeom в render.js), поэтому крыша не заменяет
   стену и ложится ровно по её верху. Материалы: дерево (черепица), солома, камень (сланец). */
const ROOF_PAL = {
  D: '#2a1a16', S: '#7a3a2a', L: '#9a4a34', M: '#5e2c20', N: '#3a2018',
  T: '#8a4432', t: '#6a3324', K: '#b85a3c', C: '#1a1210', W: '#0c0e13',
  Y: '#ffdd66', F: '#ff9a2e', R: '#4a2a1c', B: '#4a2a1c'
};
const ROOF_STRAW_PAL = {
  D: '#3a2c12', S: '#b8912e', L: '#d8b04a', M: '#8f6f22', N: '#6b521a',
  T: '#c9a23c', t: '#a5822a', K: '#f0d072', C: '#241a0c', W: '#0c0e13',
  Y: '#ffdd66', F: '#ff9a2e', R: '#6a4420', B: '#4a3418'
};
const ROOF_STONE_PAL = {
  D: '#242a31', S: '#5a6270', L: '#7c8694', M: '#4a5260', N: '#343b45',
  T: '#66707e', t: '#525a68', K: '#9aa6b6', C: '#161a1f', W: '#0c0e13',
  Y: '#ffdd66', F: '#ff9a2e', R: '#3a424c', B: '#2a3038'
};
// Текстура ската: ряды идут ВДОЛЬ КОНЬКА (ty — вниз по скату, tx — вдоль конька), поэтому соседние
// плиты складываются в единую плоскость крыши (рисунок повторяется по tx/ty внутри тайла).
function rpgRoofTex(mat, tx, ty, far, seed) {
  if (mat === 'straw') {
    const RN = 5, CN = 4;                                      // ряды снопов и пучки соломы
    const r = ty * RN, ri = Math.floor(r), fy = r - ri;
    const c = tx * CN, cf = Math.floor(c), ci = cf % CN, fx = c - cf;
    const h1 = rpgHash(ci, 0, seed + 1), h2 = rpgHash(ci, ri, seed + 7);
    let ch = far ? (h1 > 0.62 ? 'S' : (h1 > 0.3 ? 'M' : 'N'))
                 : (h1 > 0.64 ? 'L' : (h1 > 0.32 ? 'S' : 'M'));   // пучок соломы (цвет по столбцу)
    if (fy > 0.8) ch = far ? 'N' : 'M';                        // ступенька между рядами снопов
    else if (h2 > 0.74 && fx > 0.3 && fx < 0.62 && fy > 0.08 && fy < 0.72) ch = far ? 'D' : 'N';   // соломинка
    else if (!far && h2 < 0.12 && fy < 0.3) ch = 'K';          // блик
    return ch;
  }
  if (mat === 'stone') {
    const RN = 4, CN = 2;                                      // плиты сланца вразбежку
    const r = ty * RN, ri = Math.floor(r), fy = r - ri;
    const stag = (ri % 2) ? 0.5 : 0;
    const c = tx * CN + stag, cf = Math.floor(c), ci = cf % CN, fx = c - cf;
    const h1 = rpgHash(ci, ri, seed + 2);
    let ch = far ? 'M' : 'S';
    if (h1 > 0.78) ch = far ? 'S' : 'L';
    else if (h1 < 0.24) ch = far ? 'N' : 'M';
    if (fy > 0.88 || fx < 0.06) ch = 'N';                      // швы плит
    else if (!far && h1 > 0.86 && fy < 0.2) ch = 'K';          // блик
    return ch;
  }
  const RN = 4, CN = 4;                                        // черепица (дерево): ряды «языков»
  const r = ty * RN, ri = Math.floor(r), fy = r - ri;
  const stag = (ri % 2) ? 0.5 : 0;
  const c = tx * CN + stag, cf = Math.floor(c), ci = cf % CN, fx = c - cf;
  const h1 = rpgHash(ci, ri, seed + 2);
  let ch = far ? (h1 > 0.55 ? 'S' : 'M') : (h1 > 0.62 ? 'K' : (h1 > 0.3 ? 'L' : 'S'));
  if (fy > 0.84) ch = far ? 'N' : 'M';                         // тень под кромкой черепицы
  else if (fx < 0.1) ch = far ? 'N' : 't';                     // стык дранок
  else if (!far && fy < 0.22 && h1 > 0.42) ch = 'K';           // блик
  return ch;
}
// Процедурный арт ската крыши в ПСЕВДО-3D изометрии: плита-ромб 32×H, верхняя грань — плоскость ската,
// нижние грани — торцы (толщина) с тенью. side:'far' — дальний скат (в тени), ridge — конёк-гребень
// вдоль оси X (по центру плиты; половина выше конька — в тени), eave — свисающий фартук по нижней кромке
// (крайний ряд ската). Скаты-плиты соседствуют грань-в-грань и опускаются от конька (mapRoofSlope).
function rpgRoofArt(opt) {
  opt = opt || {};
  const mat = opt.mat || 'wood';
  const thk = opt.thk || (mat === 'straw' ? 7 : (mat === 'stone' ? 9 : 8));
  const H = 23 + thk + (opt.eave ? 7 : 0), W = 32, seed = opt.seed || 1, AY = 15, rows = [];
  const farSide = opt.side === 'far' && !opt.ridge;
  const polySW = [[0, AY], [16, AY + 8], [16, AY + 8 + thk], [0, AY + thk]];
  const polySE = [[16, AY + 8], [32, AY], [32, AY + thk], [16, AY + 8 + thk]];
  for (let y = 0; y < H; y++) {
    const row = [];
    for (let x = 0; x < W; x++) {
      const px = x + 0.5, py = y + 0.5;
      const dt = Math.abs(px - 16) / 16 + Math.abs(py - AY) / 8;   // <= 1 — верхняя грань (плоскость ската)
      const inTop = dt <= 1.0;
      const inSW = wallPip(polySW, px, py), inSE = wallPip(polySE, px, py);
      let ch = '.';
      if (inTop) {
        const tx = 0.5 + (((px - 16) / 16) + ((py - AY) / 8)) / 2; // вдоль конька
        const ty = 0.5 + (((py - AY) / 8) - ((px - 16) / 16)) / 2; // вниз по скату (0 — конёк, 1 — свес)
        const rid = 16 * ty - 8;                                   // -8..8: 0 — линия конька
        const far = opt.ridge ? ty < 0.5 : farSide;                // у коньковой плиты дальняя половина в тени
        ch = rpgRoofTex(mat, tx, ty, far, seed);
        if (opt.ridge && Math.abs(rid) < 1.7) {                    // конёк-гребень: связка снопа / гребень черепицы
          const seg = Math.floor(tx * 8) % 8, hs = rpgHash(seg, 2, seed + 5);
          if (rid < -0.5) ch = mat === 'straw' ? 'R' : (mat === 'stone' ? 'N' : 'D');
          else if (mat === 'straw') ch = hs > 0.5 ? 'L' : 'S';
          else if (mat === 'stone') ch = hs > 0.45 ? 'K' : 'L';
          else ch = hs > 0.45 ? 'K' : 'L';
        }
      } else if (inSW || inSE) {
        const isSW = inSW;
        const topY = isSW ? AY + px / 2 : AY + 8 - (px - 16) / 2;
        let v = py - topY; if (v < 0) v = 0;
        const hv = rpgHash(x, 1, seed + (isSW ? 1 : 2));
        if (mat === 'straw') {
          const col = Math.floor(x / 2);
          const len = thk - (rpgHash(col, 0, seed + 4) > 0.5 ? 2 : 0) - (rpgHash(col, 2, seed + 6) > 0.76 ? 1 : 0);
          if (v > len) ch = '.';
          else if (v < 1.0) ch = isSW ? 'M' : 'N';
          else if (v < 2.0) ch = 'R';                            // обвязка снопа
          else ch = (col % 2) ? (hv > 0.5 ? 'L' : 'S') : (hv > 0.4 ? 'S' : 'M');
          if (ch !== '.' && v > len - 1.3) ch = 'N';
        } else if (mat === 'stone') {
          const course = Math.floor(v / 3), u = x + (course % 2 ? 4 : 0);
          if (v > thk - 1.0) ch = 'D';
          else if (Math.floor(v) % 3 === 0) ch = 'N';
          else if (u % 8 === 0) ch = 'N';
          else ch = isSW ? (hv > 0.6 ? 'L' : (hv > 0.25 ? 'S' : 'M')) : (hv > 0.55 ? 't' : (hv > 0.2 ? 'M' : 'S'));
        } else {
          // свес черепицы: два ряда торцов дранки с закруглённым низом и тенью под ним
          const course = Math.floor(v / (thk / 2)), cw = 3, off = (course % 2) ? 1 : 0;
          const col = Math.floor((x + off) / cw), lx = (x + off) % cw;
          const bot = (course + 1) * (thk / 2) - 1 - (lx === 1 ? 0.9 : 0);
          const hh = rpgHash(col, course + (isSW ? 1 : 2), seed + 9);
          if (v > bot) ch = 'N';
          else if (v > bot - 0.95) ch = isSW ? 'K' : 'M';
          else if (lx === 0) ch = 't';
          else ch = isSW ? (hh > 0.5 ? 'L' : 'S') : (hh > 0.5 ? 'L' : 'M');
          if (v > thk - 1.0) ch = 'C';
        }
      } else if (opt.eave) {
        // СВЕС (трапециевидная кромка как у хижины): свисающий фартук с торцами соломы/дранки вдоль нижних рёбер
        const edgeY = (x < 16 ? AY + x / 2 : AY + 8 - (x - 16) / 2) + thk + 1;
        const v = py - edgeY;
        if (v >= 0) {
          if (mat === 'straw') {
            const col = Math.floor(x / 2);
            const len = 3 + (rpgHash(col, 3, seed + 11) > 0.45 ? 2 : 0) + (rpgHash(col, 5, seed + 13) > 0.78 ? 1 : 0);
            if (v <= len) ch = v < 0.7 ? 'C' : (v > len - 1.1 ? (col % 2 ? 'L' : 'S') : (col % 2 ? 'S' : 'M'));
          } else if (mat === 'stone') {
            const col = Math.floor(x / 4);
            const len = 2 + (col % 2);
            if (v <= len) ch = v < 0.7 ? 'D' : (v > len - 0.9 ? 'M' : 'S');
          } else {
            const course = Math.floor(v / 2), col = Math.floor((x + (course % 2 ? 2 : 0)) / 4), lx = (x + (course % 2 ? 2 : 0)) % 4;
            const len = 3 + (rpgHash(col, 7, seed + 17) > 0.5 ? 2 : 0);
            if (v <= len) ch = lx === 0 ? 'C' : (v > len - 0.9 ? 'K' : (lx === 3 ? 't' : (v < 1.2 ? 'M' : 'S')));
            else if (v <= len + 1 && rpgHash(col, 9, seed + 19) > 0.6) ch = 'C';
          }
        }
      }
      row.push(ch);
    }
    rows.push(row);
  }
  return rows.map(function (r) { return r.join(''); });
}
// Процедурный арт колонны: высота как у высокой стены/крыши (hgt 22), broken — сломанная (рваный верх).
function rpgColArt(opt) {
  opt = opt || {};
  const hgt = opt.hgt || 22, W = 12, H = 18 + hgt, seed = opt.seed || 1, rows = [];
  const cut = opt.broken ? Math.round(H * 0.42) : 0;
  for (let y = 0; y < H; y++) {
    const row = [];
    for (let x = 0; x < W; x++) {
      let ch = '.';
      const jag = cut ? cut + Math.round(rpgHash(x, 1, seed + 5) * 5) : 0;
      if (y < jag) { row.push('.'); continue; }
      if (y === jag && cut) { row.push(x > 1 && x < 10 ? (x % 2 ? 'C' : 'D') : '.'); continue; }
      if (!cut) {                                        // капитель (верх)
        if (y === 0) ch = x >= 2 && x <= 9 ? 'D' : '.';
        else if (y === 1) ch = x >= 1 && x <= 10 ? (x === 1 || x === 10 ? 'D' : 'L') : '.';
        else if (y === 2) ch = x >= 1 && x <= 10 ? (x === 1 || x === 10 ? 'D' : 'S') : '.';
        else if (y === 3) ch = x >= 2 && x <= 9 ? (x === 2 || x === 9 ? 'D' : 'K') : '.';
        else if (y === 4) ch = x >= 2 && x <= 9 ? (x === 2 || x === 9 ? 'D' : 'S') : '.';
      }
      if (ch === '.') {                                  // база (низ) и ствол
        if (y >= H - 4) {
          const k = y - (H - 4);
          if (k === 0) ch = x >= 2 && x <= 9 ? (x === 2 || x === 9 ? 'D' : 'K') : '.';
          else if (k === 1) ch = x >= 1 && x <= 10 ? (x === 1 || x === 10 ? 'D' : 'L') : '.';
          else if (k === 2) ch = x >= 1 && x <= 10 ? (x === 1 || x === 10 ? 'D' : 'S') : '.';
          else ch = x >= 1 && x <= 10 ? 'D' : '.';
        } else if (y > 4 && x >= 2 && x <= 9) {
          if (x === 2 || x === 9) ch = 'D';
          else if (x === 3) ch = 'K';
          else if (x === 8) ch = 'M';
          else ch = ((y + (x > 5 ? 1 : 0)) % 2) ? 'L' : 'S';
        } else if (y === 4 && cut) {
          ch = x >= 2 && x <= 9 ? (x === 2 || x === 9 ? 'D' : 'K') : '.';
        }
      }
      row.push(ch);
    }
    rows.push(row);
  }
  return rows.map(function (r) { return r.join(''); });
}

// ---- Регистрация элементов зданий ----
// Высокая стена (с ней согласованы колонны и крыши: hgt 22 — уровень 1)
wallDef('wallTall',       'ВЫСОКАЯ СТЕНА',            'wallTall',       { _art: { seed: 11, hgt: 22 } });
// Окна (стекло / тёплый свет)
wallDef('wallWindow',     'СТЕНА С ОКНОМ',            'wallWindow',     { _art: { seed: 12, win: true } });
wallDef('wallWindowLit',  'СТЕНА С ОКНОМ (СВЕТ)',     'wallWindowLit',  { _art: { seed: 13, win: 'lit' } });
wallDef('wallTallWindow', 'ВЫСОКАЯ СТЕНА С ОКНОМ',    'wallTallWindow', { _art: { seed: 14, hgt: 22, win: true } });
// Закрытая дверь (непроходимая стена с дверным полотном)
wallDef('wallDoor',       'СТЕНА С ДВЕРЬЮ',           'wallDoor',       { _art: { seed: 15, door: true } });
// Входы в здания — ПРОХОДИМЫЕ (block: 0): дверной проём во всю грань (2 таких рядом = проход 2 тайла,
// просвет 76 строк = 152 px — босс 144 px проходит) и арка
wallDef('door',           'ДВЕРНОЙ ПРОЁМ 2×',         'door',           { block: 0, _art: { seed: 16, hole: { hw: 8, open: 76, door: true } } });
wallDef('arch',           'АРКА',                     'arch',           { block: 0, _art: { seed: 17, hole: { hw: 7, open: 60, arch: true } } });
// КРЕПОСТНЫЕ ВОРОТА — проход 2 тайла под стену ×5 (5 ростов героя): просвет 150 строк = 300 px,
// в верхней части проёма — поднятая решётка (bars в rpgWallArt)
wallDef('gate',           'ВОРОТА КРЕПОСТНЫЕ',        'gate',           { block: 0, _art: { seed: 19, hole: { hw: 8, open: 150, door: true, bars: true } } });
// Крыши: плита-скат на верх стен (roof: true — свой слой отрисовки, roofThk — толщина плиты в строках,
// roofSlope — на сколько px опускается каждый ряд ската от конька). Материалы: дерево (черепица), солома,
// камень (сланец); у каждого — конёк-гребень (ridge), свес-фартук по краю (eave) и дальний скат в тени (far).
function roofDef(id, name, model, mat, ridge, seed, pal) {
  const thk = mat === 'straw' ? 7 : (mat === 'stone' ? 9 : 8);
  const art = { seed: seed, mat: mat, thk: thk, ridge: !!ridge };
  const eaveId = model + 'Eave';                      // край крыши — свисающий фартук (propModelId: ряду некуда ниже)
  const farId = ridge ? null : model + 'Far';         // дальний скат (в тени) — тот же скат, своя модель
  const prop = { name: name, model: model, tall: true, roof: true, roofThk: thk, roofSlope: thk * 2,
    ridge: !!ridge, eave: eaveId, anim: 'idle', fps: 1 };
  if (farId) prop.far = farId;
  RPGProp(id, prop);
  RPGModel(model, { name: name, kind: 'prop', scale: 2, pal: pal, frames: { idle: [rpgRoofArt(art)] } });
  RPGModel(eaveId, { name: name, kind: 'prop', scale: 2, pal: pal, frames: { idle: [rpgRoofArt({ seed: seed, mat: mat, thk: thk, ridge: !!ridge, eave: true })] } });
  if (farId) RPGModel(farId, { name: name, kind: 'prop', scale: 2, pal: pal, frames: { idle: [rpgRoofArt({ seed: seed, mat: mat, thk: thk, side: 'far' })] } });
  RPG_ART[model] = { paint: rpgRoofArt, art: art, pal: pal, name: name, roof: true };
}
roofDef('roof',        'КРЫША (ДЕРЕВО)',        'roof',        'wood',  false, 1, ROOF_PAL);
roofDef('roofPeak',    'КРЫША С КОНЬКОМ',        'roofPeak',    'wood',  true,  2, ROOF_PAL);
roofDef('roofStraw',   'СОЛОМЕННАЯ КРЫША',       'roofStraw',   'straw', false, 3, ROOF_STRAW_PAL);
roofDef('roofStrawPeak','СОЛОМЕННАЯ КРЫША (КОНЁК)','roofStrawPeak','straw', true, 4, ROOF_STRAW_PAL);
roofDef('roofStone',   'КАМЕННАЯ КРЫША',         'roofStone',   'stone', false, 5, ROOF_STONE_PAL);
roofDef('roofStonePeak','КАМЕННАЯ КРЫША (КОНЁК)', 'roofStonePeak','stone', true, 6, ROOF_STONE_PAL);
// Колонны: высокая (высота как у стен: hgt 22 × уровень) и сломанная; обе разрушаемые
RPGProp('colTall', { name: 'ВЫСОКАЯ КОЛОННА', model: 'colTall', block: { w: 0.6, h: 0.6 }, tall: true, hgtLvl: true, anim: 'idle', fps: 1,
  hp: 46, fxCol: '#b8b8c0', loot: { gold: 6, iron: 2 } });
RPGModel('colTall', { name: 'ВЫСОКАЯ КОЛОННА', kind: 'prop', scale: 2, pal: WALL_PAL,
  frames: { idle: [rpgColArt({ seed: 1 })] } });
RPG_ART['colTall'] = { paint: rpgColArt, art: { seed: 1 }, pal: WALL_PAL, name: 'ВЫСОКАЯ КОЛОННА' };
RPGProp('colBroken', { name: 'СЛОМАННАЯ КОЛОННА', model: 'colBroken', block: { w: 0.6, h: 0.6 }, tall: true, hgtLvl: true, anim: 'idle', fps: 1,
  hp: 30, fxCol: '#b8b8c0', loot: { gold: 4, iron: 1 } });
RPGModel('colBroken', { name: 'СЛОМАННАЯ КОЛОННА', kind: 'prop', scale: 2, pal: WALL_PAL,
  frames: { idle: [rpgColArt({ seed: 2, broken: true })] } });
RPG_ART['colBroken'] = { paint: rpgColArt, art: { seed: 2, broken: true }, pal: WALL_PAL, name: 'СЛОМАННАЯ КОЛОННА' };

