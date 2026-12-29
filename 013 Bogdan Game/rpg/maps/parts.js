/* ===================== «РОЛЕВАЯ»: ЧАСТИ КАРТЫ (ПРЕФАБЫ) ===================== */
// Каждая часть — готовый лоскут карты (рельеф, объекты, спавны). Арсенал вырос до 35 частей:
// старт/дороги/лес, низины и ручей, деревни (мирная, сожжённая, захваченная), хозяйство (поля, сад, хутор),
// лагеря врагов и нежити, кладбище/склеп/руины/башня, каменоломня/круг камней/болото, горный проход,
// ворота и двор замка, арены всех боссов.
// Уровень собирается из частей (rpg/maps/level2.js), в редакторе любую часть можно поставить штампом.
// Символы рельефа: g трава · G тёмный дёрн · d тропа · c брусчатка · s камень · w вода · a песок · . пустота
function PWallLine(list, k, x0, y0, x1, y1, h) {
  const lv = PBuildH(h);
  const add = function (x, y) { list.push({ k: k, x: x, y: y, h: lv }); };
  if (x0 === x1) { for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++) add(x0, y); }
  else { for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) add(x, y0); }
}

// ---- ПРАВИЛО СТРОЙКИ (см. RPG_WALL_MIN / RPG_BUILD_MIN / RPG_BUILD_MIN_W в core.js):
// стены не ниже 2 ростов героя (уровень ×3 = 144 px), здание не меньше 7x5 тайлов (ширина 7, глубина 5) ----
function PBuildH(h) { return clamp(Math.max(h | 0 || RPG_WALL_MIN, RPG_WALL_MIN), 1, 5); }
function PBuildSize(a, b, lim) { return Math.max(b, a + (lim || RPG_BUILD_MIN) - 1); }

// ---- Помощники для частей-зданий (стены с дверями/окнами, крыша, домик) ----
// ДВУСКАТНАЯ КРЫША над прямоугольником ЗДАНИЯ (x0..x1, y0..y1 — вместе со стенами, свес над ними):
// конёк-гребень идёт по всей длине крыши (ряд по центру), скаты спускаются в обе стороны от конька
// (mapRoofSlope/mapRoofPeak), торцы крыши — фронтоны. Плиты кладутся и на клетки стен (слот 'r' не стирает стены).
function PRoofInside(o, x0, y0, x1, y1, h, roof, peak) {
  const pk = peak || (roof === 'roof' ? 'roofPeak' : roof + 'Peak');
  h = PBuildH(h);
  x1 = Math.max(x1, x0 + RPG_BUILD_MIN_W - 1); y1 = PBuildSize(y0, y1, RPG_BUILD_MIN);   // стены могли расшириться до минимума
  const two = (y1 - y0) >= 1, midY = y0 + ((y1 - y0) >> 1);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    o.push({ k: (two && y === midY) ? pk : roof, x: x, y: y, h: h });
  }
}
// Периметр стен: d/w — списки клеток «x,y» для дверных проёмов и окон
function PWallsRect(o, x0, y0, x1, y1, h, d, w) {
  h = PBuildH(h);
  x1 = Math.max(x1, x0 + RPG_BUILD_MIN_W - 1); y1 = PBuildSize(y0, y1, RPG_BUILD_MIN);   // ширина ≥7, глубина ≥5
  const D = {}, Wn = {};
  (d || []).forEach(function (p) { D[p] = 1; });
  (w || []).forEach(function (p) { Wn[p] = 1; });
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    if (!(x === x0 || x === x1 || y === y0 || y === y1)) continue;
    const key = x + ',' + y;
    const ob = { k: D[key] ? 'door' : (Wn[key] ? 'wallWindow' : 'wall'), x: x, y: y };
    if (h && h !== 1) ob.h = h;
    o.push(ob);
  }
}
// Здание целиком: стены по периметру + крыша на той же высоте
function PBuild(o, x0, y0, x1, y1, h, roof, peak, d, w) {
  PWallsRect(o, x0, y0, x1, y1, h, d, w);
  PRoofInside(o, x0, y0, x1, y1, h, roof, peak);
}
// ПРИСТРОЙКА (сени / сарай / кладовая) вплотную к дому — дом становится Г-образным (неровности):
// wing: { side: 'E'|'W'|'S'|'N', w, d } — с какой стороны, ширина и глубина пристройки (не меньше 2x2).
// Стены и крыша на той же высоте, что у дома; в общей стене — проём (дверь), чтобы зайти из дома.
function PAnnex(o, x0, y0, x1, y1, h, roof, pk, wing) {
  const side = wing.side || 'E';
  const ww = Math.max(2, wing.w | 0 || 3), wd = Math.max(2, wing.d | 0 || 3);
  h = PBuildH(h);
  const pk2 = pk || (roof === 'roof' ? 'roofPeak' : roof + 'Peak');
  let ax0, ay0, ax1, ay1;
  if (side === 'E') { ax0 = x1 + 1; ax1 = ax0 + ww - 1; ay0 = y0; ay1 = ay0 + wd - 1; }
  else if (side === 'W') { ax1 = x0 - 1; ax0 = ax1 - ww + 1; ay0 = y0; ay1 = ay0 + wd - 1; }
  else if (side === 'S') { ay0 = y1 + 1; ay1 = ay0 + wd - 1; ax0 = x0; ax1 = ax0 + ww - 1; }
  else { ay1 = y0 - 1; ay0 = ay1 - wd + 1; ax0 = x0; ax1 = ax0 + ww - 1; }
  for (let y = ay0; y <= ay1; y++) for (let x = ax0; x <= ax1; x++) {     // стены пристройки (кроме общей стены дома)
    if (!(x === ax0 || x === ax1 || y === ay0 || y === ay1)) continue;
    const shared = (side === 'E' && x === ax0) || (side === 'W' && x === ax1) || (side === 'S' && y === ay0) || (side === 'N' && y === ay1);
    if (!shared) o.push({ k: 'wall', x: x, y: y, h: h });
  }
  const openAt = function (x, y) {                                        // проём в общей стене дома
    let has = false;
    for (let i = o.length - 1; i >= 0; i--) {
      const q = o[i];
      if (Math.round(q.x) !== x || Math.round(q.y) !== y) continue;
      if (q.k === 'door') { has = true; continue; }
      if (q.k === 'wall' || q.k === 'wallWindow' || q.k === 'wallWindowLit' || q.k === 'wallTall') o.splice(i, 1);
    }
    if (!has) o.push({ k: 'door', x: x, y: y, h: h });
  };
  let ix0, ix1, iy0, iy1;
  if (side === 'E') { openAt(x1, Math.round((ay0 + ay1) / 2)); ix0 = ax0; ix1 = ax1 - 1; iy0 = ay0 + 1; iy1 = ay1 - 1; }
  else if (side === 'W') { openAt(x0, Math.round((ay0 + ay1) / 2)); ix0 = ax0 + 1; ix1 = ax1; iy0 = ay0 + 1; iy1 = ay1 - 1; }
  else if (side === 'S') { openAt(Math.round((ax0 + ax1) / 2), y1); ix0 = ax0 + 1; ix1 = ax1 - 1; iy0 = ay0; iy1 = ay1 - 1; }
  else { openAt(Math.round((ax0 + ax1) / 2), y0); ix0 = ax0 + 1; ix1 = ax1 - 1; iy0 = ay0 + 1; iy1 = ay1; }
  if (ix1 < ix0 || iy1 < iy0) return;
  // крыша пристройки — по всему её прямоугольнику (свес над стенами), конёк — по центру, если рядов больше двух
  const two = (ay1 - ay0) >= 2, midY = ay0 + ((ay1 - ay0) >> 1);
  for (let y = ay0; y <= ay1; y++) for (let x = ax0; x <= ax1; x++) {
    o.push({ k: (two && y === midY) ? pk2 : roof, x: x, y: y, h: h });
  }
}
// Домик w×d: стены на высоте h (не ниже ×3), дверь 2 тайла в ближней стене, окна, крыша + мебель и картины внутри
// opt.wing — пристройка сбоку (сени/сарай): дом получается прямоугольным/Г-образным, не «коробкой»
function PCottage(o, x0, y0, w, d, h, roof, peak, opt) {
  opt = opt || {};
  w = Math.max(w | 0, RPG_BUILD_MIN_W); d = Math.max(d | 0, RPG_BUILD_MIN);   // правило: не меньше 7x5 тайлов
  h = PBuildH(h);
  const pk = peak || (roof === 'roof' ? 'roofPeak' : roof + 'Peak');
  const x1 = x0 + w - 1, y1 = y0 + d - 1;
  const doorX = x0 + Math.floor((w - 2) / 2);
  const doors = [doorX + ',' + y1, (doorX + 1) + ',' + y1];
  const wins = [];
  for (let x = x0 + 2; x <= x1 - 2; x += 3) wins.push(x + ',' + y0);
  for (let y = y0 + 2; y <= y1 - 2; y += 3) { wins.push(x0 + ',' + y); wins.push(x1 + ',' + y); }
  PBuild(o, x0, y0, x1, y1, h, roof, pk, doors, wins);
  const ix0 = x0 + 1, iy0 = y0 + 1, ix1 = x1 - 1, iy1 = y1 - 1;
  if (ix1 - ix0 < 2 || iy1 - iy0 < 1) return;                 // слишком тесно — только стены и крыша
  const put = function (k, x, y, ex) {
    const ob = { k: k, x: x, y: y };
    if (ex) for (const q in ex) ob[q] = ex[q];
    o.push(ob);
  };
  put('carpet', Math.round((ix0 + ix1) / 2), Math.round((iy0 + iy1) / 2));
  if (opt.beds !== false) { put('bed', ix0, iy0); if (ix1 - ix0 >= 3) put('bed', ix0 + 1, iy0); }
  put('table', ix1, iy0);
  if (iy1 - iy0 >= 1 && !opt.chest) put('chair', ix1, iy0 + 1);
  if (ix1 - ix0 >= 3) put('decorPicture', ix0 + 2, y0, { f: 1 });   // картина на задней стене (лицом в комнату)
  if (opt.shelf) put('decorWeapons', x0, Math.round((iy0 + iy1) / 2));
  if (opt.chest) put('chest', ix1, iy1);
  if (opt.pic) put(opt.pic, x0, Math.round((iy0 + iy1) / 2));
  if (opt.wing) PAnnex(o, x0, y0, x1, y1, h, roof, pk, opt.wing);   // пристройка сбоку (дом — Г-образный)
}

// ===================== ДЕРЕВНИ: МИНИМУМ 5 ДОМОВ, ОБЫЧНО 7–9 =====================
// Раскладка по сетке ячеек 14x9 (изба 7x5…8x6 + сени 3x3 = до 11x6), МЕЖДУ ДОМАМИ МИНИМУМ 2 ТАЙЛА
// (по X и по Y) — улицы-тропы идут по промежуткам, один слот — площадь (костёр/кузница в мирной,
// алтарь и некромант в захваченной, пепелище в сожжённой).
// opt: { houses (5..9), base: 'g'|'G', road: 'd'|'c', burned, taken, dead, seed }
function PBurnedHouse(o, x0, y0, seed) {
  const h = RPG_WALL_MIN;
  for (let y = y0; y <= y0 + 4; y++) for (let x = x0; x <= x0 + 6; x++) {
    if (!(x === x0 || x === x0 + 6 || y === y0 || y === y0 + 4)) continue;
    const n = rpgHash(x, y, seed + 3);
    if (y === y0 + 4 && (x === x0 + 2 || x === x0 + 3)) continue;     // выгоревший дверной проём
    if (n < 0.3) continue;                                            // рухнувшая часть стены
    o.push({ k: n > 0.55 ? 'wallBurnt' : 'wallRuin', x: x, y: y, h: n > 0.55 ? h : 1 });
  }
  o.push({ k: 'leaves', x: x0 + 2, y: y0 + 2 }, { k: 'mud', x: x0 + 4, y: y0 + 3 });
  o.push({ k: 'twigs', x: x0 + 3, y: y0 + 1 }, { k: 'pebble', x: x0 + 1, y: y0 + 3 });
}
function PVillageBuild(opt) {
  opt = opt || {};
  const houses = clamp(opt.houses == null ? 8 : opt.houses | 0, 5, 9);
  const colsN = houses > 8 ? 4 : 3, rowsN = 3, cellW = 14, cellH = 9;
  const W = colsN * cellW + 2, H = rowsN * cellH + 2;
  const base = opt.base || 'g', road = opt.road || 'd', seed = opt.seed || 1;
  const rows = [];
  for (let y = 0; y < H; y++) {
    let s = '';
    for (let x = 0; x < W; x++) {
      const laneY = y > 0 && y < H - 1 && (y % cellH) === cellH - 1;   // улицы между рядами домов
      const laneX = x > 0 && x < W - 1 && (x % cellW) === cellW - 1;   // переулки между домами
      s += (laneY || laneX) ? road : base;
    }
    rows.push(s);
  }
  const o = [], sp = [];
  const plaza = [Math.floor(colsN / 2), 1];                           // слот-площадь в середине
  const slots = [];
  for (let r = 0; r < rowsN; r++) for (let c = 0; c < colsN; c++) {
    if (c === plaza[0] && r === plaza[1]) continue;
    slots.push([c, r]);
  }
  slots.sort(function (a, b) { return rpgHash(a[0], a[1], seed + 5) - rpgHash(b[0], b[1], seed + 5); });
  const used = slots.slice(0, Math.min(houses, slots.length));
  used.sort(function (a, b) { return (a[1] - b[1]) || (a[0] - b[0]); });
  for (let i = 0; i < used.length; i++) {
    const x0 = 1 + used[i][0] * cellW, y0 = 1 + used[i][1] * cellH;
    const hs = rpgHash(used[i][0], used[i][1], seed + 17);
    if (opt.burned) PBurnedHouse(o, x0, y0, seed + i * 7 + 1);
    else {
      PCottage(o, x0, y0, hs > 0.82 ? 8 : 7, hs > 0.82 ? 6 : 5, RPG_WALL_MIN, 'roofStraw', 'roofStrawPeak',
        { wing: hs > 0.42 ? { side: 'E', w: 3, d: 3 } : null, chest: hs > 0.74 && !opt.dead, shelf: hs > 0.58 });
    }
    if (opt.dead) {                                                   // 1–2 тела у каждого дома + павшая живность
      o.push({ k: 'peasantDead', x: x0 + 2, y: y0 + (hs > 0.82 ? 7 : 6) });
      o.push({ k: hs > 0.5 ? 'peasantDeadB' : 'peasantDead', x: x0 + 5 + Math.round(hs * 2), y: y0 + 6 });
      if (hs > 0.6) o.push({ k: 'chickenDead', x: x0 + 1, y: y0 + 5 });
      if (hs > 0.78) o.push({ k: 'pigDead', x: x0 + 6, y: y0 + 5 });
    }
  }
  const px0 = 2 + plaza[0] * cellW, py0 = 1 + plaza[1] * cellH;       // площадь (по центру широкой ячейки)
  if (opt.burned) {
    o.push({ k: 'campfire', x: px0 + 5, y: py0 + 4 }, { k: 'deadtree', x: px0 + 2, y: py0 + 2 });
    o.push({ k: 'deadtree', x: px0 + 8, y: py0 + 5 }, { k: 'wallRuin', x: px0 + 4, y: py0 + 2 });
    o.push({ k: 'wallRuin', x: px0 + 5, y: py0 + 2 }, { k: 'barrel', x: px0 + 7, y: py0 + 3 });
    o.push({ k: 'pot', x: px0 + 3, y: py0 + 5 }, { k: 'peasantDead', x: px0 + 6, y: py0 + 5 });
    sp.push({ t: 'skeleton', x: px0 + 4, y: py0 + 4, n: 2 }, { t: 'ghoul', x: px0 + 7, y: py0 + 6, n: 2 });
    sp.push({ t: 'zombie', x: px0 + 2, y: py0 + 5, n: 2 }, { t: 'cultist', x: px0 + 8, y: py0 + 2, n: 1 });
  } else if (opt.taken) {
    o.push({ k: 'campfire', x: px0 + 5, y: py0 + 4 }, { k: 'pillar', x: px0 + 4, y: py0 + 3 });
    o.push({ k: 'pillar', x: px0 + 6, y: py0 + 3 }, { k: 'peasantDead', x: px0 + 3, y: py0 + 5 });
    o.push({ k: 'peasantDeadB', x: px0 + 6, y: py0 + 5 }, { k: 'pigDead', x: px0 + 8, y: py0 + 2 });
    o.push({ k: 'chickenDead', x: px0 + 1, y: py0 + 2 }, { k: 'chickenDead', x: px0 + 9, y: py0 + 5 });
    sp.push({ t: 'necromancer', x: px0 + 5, y: py0 + 3, n: 1 }, { t: 'zombie', x: px0 + 3, y: py0 + 5, n: 2 });
    sp.push({ t: 'skeleton', x: px0 + 7, y: py0 + 5, n: 2 }, { t: 'ghoul', x: px0 + 2, y: py0 + 3, n: 2 });
    sp.push({ t: 'skelArcher', x: px0 + 8, y: py0 + 4, n: 1 }, { t: 'bat', x: px0 + 1, y: py0 + 5, n: 2 });
    sp.push({ t: 'cultist', x: px0 + 6, y: py0 + 1, n: 1 });
  } else {
    o.push({ k: 'campfire', x: px0 + 5, y: py0 + 4 }, { k: 'forge', x: px0 + 2, y: py0 + 3 });
    o.push({ k: 'barrel', x: px0 + 1, y: py0 + 4 }, { k: 'barrel', x: px0 + 8, y: py0 + 3 });
    o.push({ k: 'pot', x: px0 + 6, y: py0 + 5 }, { k: 'chest', x: px0 + 9, y: py0 + 6 });
    for (let x = px0 + 4; x <= px0 + 8; x++) o.push({ k: 'fence', x: x, y: py0 + 1 });   // загон с живностью
    o.push({ k: 'fence', x: px0 + 4, y: py0 + 2 }, { k: 'fence', x: px0 + 4, y: py0 + 3 });
    o.push({ k: 'fence', x: px0 + 8, y: py0 + 2 }, { k: 'fence', x: px0 + 8, y: py0 + 3 });
    o.push({ k: 'pig', x: px0 + 6, y: py0 + 2 }, { k: 'chicken', x: px0 + 5, y: py0 + 2 });
    o.push({ k: 'chicken', x: px0 + 7, y: py0 + 2 }, { k: 'bush', x: px0 + 1, y: py0 + 6 });
    sp.push({ t: 'bat', x: px0 + 3, y: py0 + 4, n: 2 }, { t: 'zombie', x: px0 + 7, y: py0 + 6, n: 1 });
  }
  // деревья и придорожная трава по краям (не мешают проходу)
  o.push({ k: opt.burned ? 'deadtree' : 'tree', x: 0, y: 0 });
  o.push({ k: opt.burned ? 'deadtree' : 'pine', x: W - 1, y: 0 });
  o.push({ k: opt.burned ? 'deadtree' : 'tree', x: 0, y: H - 1 });
  o.push({ k: opt.burned ? 'deadtree' : 'pine', x: W - 1, y: H - 1 });
  o.push({ k: 'bush', x: 2, y: H - 1 }, { k: opt.burned ? 'grassDry' : 'flower', x: 5, y: H - 1 });
  o.push({ k: opt.burned ? 'bushDry' : 'clover', x: 9, y: H - 1 }, { k: opt.burned ? 'mud' : 'grassTall', x: 12, y: H - 1 });
  return { w: W, h: H, rows: rows, objects: o, spawns: sp };
}

RPGPart('camp', {
  name: 'ЛАГЕРЬ', w: 12, h: 10,
  rows: [
    'gggggggggggg',
    'gggggggggggg',
    'gggccccccggg',
    'ggccccccccgg',
    'ggcccggcccgg',
    'ggcccggcccgg',
    'ggccccccccgg',
    'gggccccccggg',
    'gggggggggggg',
    'gggggggggggg'
  ],
  objects: (function () {
    const o = [];
    PCottage(o, 0, 0, 7, 5, RPG_WALL_MIN, 'roofStraw', 'roofStrawPeak',
      { shelf: true, wing: { side: 'E', w: 3, d: 3 } });                  // изба 7x5 + сени (стены ×3, вход 2 тайла)
    o.push({ k: 'campfire', x: 8, y: 6 }, { k: 'forge', x: 10, y: 4 });
    o.push({ k: 'barrel', x: 7, y: 5 }, { k: 'barrel', x: 10, y: 7 });
    o.push({ k: 'pot', x: 3, y: 6 }, { k: 'pot', x: 9, y: 8 });
    o.push({ k: 'chest', x: 11, y: 9 });
    o.push({ k: 'tree', x: 0, y: 8 }, { k: 'tree', x: 11, y: 1 }, { k: 'pine', x: 0, y: 6 });
    // проходимая природа: трава, цветы, галька, кусты
    o.push({ k: 'bush', x: 8, y: 9 }, { k: 'bushBerry', x: 1, y: 9 }, { k: 'grass', x: 7, y: 8 }, { k: 'flower', x: 2, y: 7 });
    o.push({ k: 'pebble', x: 5, y: 7 }, { k: 'grassTall', x: 11, y: 5 }, { k: 'flowerB', x: 9, y: 5 }, { k: 'clover', x: 4, y: 8 });
    return o;
  })(),
  spawns: [],
  start: { x: 6, y: 8 }
});

RPGPart('road', {
  name: 'ЛЕСНАЯ ТРОПА', w: 12, h: 10,
  rows: [
    'gggggggggggg',
    'gddggggggggg',
    'ggddgggggggg',
    'gggddwwwwggg',
    'ggggddwwwggg',
    'gggggddwwggg',
    'ggggggddgggg',
    'gggggggddggg',
    'ggggggggddgg',
    'gggggggggggg'
  ],
  objects: [
    { k: 'tree', x: 1, y: 0 }, { k: 'pine', x: 10, y: 0 }, { k: 'tree', x: 10, y: 8 },
    { k: 'bush', x: 0, y: 4 }, { k: 'rock', x: 9, y: 5 }, { k: 'tree', x: 6, y: 0 },
    { k: 'bush', x: 3, y: 8 }, { k: 'rock', x: 0, y: 9 }, { k: 'pot', x: 11, y: 3 },
    { k: 'grass', x: 2, y: 3 }, { k: 'flower', x: 8, y: 7 }, { k: 'pebble', x: 7, y: 8 },
    { k: 'grassTall', x: 0, y: 2 }, { k: 'bushTall', x: 11, y: 5 }, { k: 'puddle', x: 8, y: 3 },
    { k: 'clover', x: 5, y: 9 }, { k: 'mud', x: 5, y: 7 }, { k: 'flowerB', x: 2, y: 6 }
  ],
  spawns: [
    { t: 'imp', x: 4, y: 2, n: 2 }, { t: 'bat', x: 8, y: 6, n: 3 },
    { t: 'zombie', x: 6, y: 8, n: 2 }, { t: 'ghoul', x: 9, y: 2, n: 2 }
  ]
});

RPGPart('forest', {
  name: 'ЧАЩОБА', w: 12, h: 10,
  rows: [
    'gggggggggggg',
    'ggdggggggggg',
    'gggdgggggggg',
    'ggggdggggggg',
    'gggggdgggggg',
    'ggggggdggggg',
    'gggggggdgggg',
    'ggggggggdggg',
    'gggggggggdgg',
    'gggggggggggg'
  ],
  objects: [
    { k: 'tree', x: 1, y: 3 }, { k: 'pine', x: 5, y: 1 }, { k: 'tree', x: 9, y: 3 },
    { k: 'pine', x: 10, y: 5 }, { k: 'tree', x: 8, y: 7 }, { k: 'pine', x: 4, y: 8 },
    { k: 'bush', x: 3, y: 6 }, { k: 'bush', x: 7, y: 4 }, { k: 'bushTall', x: 1, y: 7 },
    { k: 'rock', x: 10, y: 8 }, { k: 'chest', x: 11, y: 0 }, { k: 'pot', x: 0, y: 2 },
    { k: 'fern', x: 4, y: 4 }, { k: 'fern', x: 9, y: 6 }, { k: 'grass', x: 2, y: 1 },
    { k: 'grassTall', x: 11, y: 3 }, { k: 'mushroom', x: 6, y: 6 }, { k: 'leaves', x: 3, y: 3 },
    { k: 'leaves', x: 8, y: 4 }, { k: 'pebble', x: 5, y: 5 }, { k: 'moss', x: 6, y: 0 },
    { k: 'twigs', x: 1, y: 9 }, { k: 'flowerB', x: 5, y: 7 }
  ],
  spawns: [
    { t: 'spider', x: 6, y: 5, n: 2 }, { t: 'bat', x: 4, y: 2, n: 2 },
    { t: 'imp', x: 8, y: 3, n: 3 }, { t: 'zombie', x: 2, y: 8, n: 2 }
  ]
});

RPGPart('glade', {
  name: 'СВЕТЛАЯ ПОЛЯНА', w: 12, h: 10,
  rows: [
    'gggggggggggg',
    'ggggdggggggg',
    'gggddggggggg',
    'ggddgggggggg',
    'ggddgggGGggg',
    'gggddggGGggg',
    'ggggddgggggg',
    'gggggddggggg',
    'ggggggddgggg',
    'gggggggggggg'
  ],
  objects: [
    { k: 'tree', x: 0, y: 1 }, { k: 'tree', x: 11, y: 2 }, { k: 'pine', x: 8, y: 0 },
    { k: 'bush', x: 6, y: 2 }, { k: 'bush', x: 2, y: 6 }, { k: 'pot', x: 9, y: 8 },
    { k: 'chest', x: 10, y: 1 }, { k: 'rock', x: 1, y: 9 },
    { k: 'flower', x: 4, y: 3 }, { k: 'flower', x: 7, y: 5 }, { k: 'flowerB', x: 3, y: 5 },
    { k: 'grass', x: 8, y: 3 }, { k: 'grassTall', x: 1, y: 4 }, { k: 'pebble', x: 6, y: 7 },
    { k: 'puddle', x: 9, y: 5 }, { k: 'clover', x: 5, y: 8 }, { k: 'mud', x: 10, y: 6 }
  ],
  spawns: [
    { t: 'imp', x: 3, y: 2, n: 2 }, { t: 'bat', x: 8, y: 6, n: 2 },
    { t: 'zombie', x: 5, y: 8, n: 2 }
  ]
});

RPGPart('creek', {
  name: 'РУЧЕЙ С МОСТИКОМ', w: 12, h: 10,
  rows: [
    'gggggggggggg',
    'ggggawwagggg',
    'ggggawwagggg',
    'ggggawwagggg',
    'ggggaccagggg',
    'ggggaccagggg',
    'ggggawwagggg',
    'ggggawwagggg',
    'ggggawwagggg',
    'gggggggggggg'
  ],
  objects: [
    { k: 'tree', x: 1, y: 0 }, { k: 'pine', x: 10, y: 0 }, { k: 'bush', x: 2, y: 5 },
    { k: 'bush', x: 9, y: 4 }, { k: 'rock', x: 10, y: 8 }, { k: 'pot', x: 1, y: 8 },
    { k: 'chest', x: 10, y: 1 },
    { k: 'grass', x: 3, y: 2 }, { k: 'grassTall', x: 7, y: 7 }, { k: 'puddle', x: 6, y: 6 },
    { k: 'pebble', x: 5, y: 2 }, { k: 'flower', x: 2, y: 3 }, { k: 'reed', x: 6, y: 4 },
    { k: 'reed', x: 7, y: 5 }, { k: 'clover', x: 3, y: 7 }
  ],
  spawns: [
    { t: 'imp', x: 2, y: 7, n: 2 }, { t: 'bat', x: 9, y: 2, n: 2 },
    { t: 'spider', x: 8, y: 6, n: 2 }, { t: 'zombie', x: 1, y: 3, n: 2 }
  ]
});

// --- ЛАГЕРЬ ВРАГОВ №1 (частокол, костёр, припасы) ---
RPGPart('campOut', {
  name: 'ЛАГЕРЬ РАЗБОЙНИКОВ', w: 12, h: 10,
  rows: [
    'gggggggggggg',
    'gggggggggggg',
    'ggddddddddgg',
    'ggddddddddgg',
    'ggddddddddgg',
    'ggddddddddgg',
    'ggddddddddgg',
    'ggddddddddgg',
    'gggggggggggg',
    'gggggggggggg'
  ],
  objects: (function () {
    const o = [];
    // частокол с воротами в северной стене (проём x=5,6) и боковыми лазами
    for (let x = 2; x <= 9; x++) if (x !== 5 && x !== 6) o.push({ k: 'wallLow', x: x, y: 2 });
    o.push({ k: 'wallLow', x: 2, y: 3 }, { k: 'wallLow', x: 2, y: 4 }, { k: 'wallLow', x: 2, y: 6 });
    o.push({ k: 'wallLow', x: 9, y: 3 }, { k: 'wallLow', x: 9, y: 4 }, { k: 'wallLow', x: 9, y: 6 });
    // центр лагеря: костёр, вокруг — припасы; сундук у места главаря, рядом трофей-тело и пугало-сторож
    o.push({ k: 'campfire', x: 5, y: 5 }, { k: 'barrel', x: 4, y: 6 }, { k: 'barrel', x: 6, y: 6 });
    o.push({ k: 'pot', x: 5, y: 7 }, { k: 'pot', x: 3, y: 5 }, { k: 'chest', x: 7, y: 3 });
    o.push({ k: 'peasantDead', x: 8, y: 7 }, { k: 'scarecrow', x: 1, y: 4 });
    o.push({ k: 'tree', x: 1, y: 1 }, { k: 'tree', x: 10, y: 8 }, { k: 'bush', x: 1, y: 6 }, { k: 'bush', x: 10, y: 2 });
    return o;
  })(),
  spawns: [
    { t: 'imp', x: 4, y: 3, n: 2 }, { t: 'imp', x: 7, y: 4, n: 2 }, { t: 'ghoul', x: 5, y: 5, n: 1 },
    { t: 'zombie', x: 8, y: 5, n: 2 }, { t: 'bat', x: 2, y: 7, n: 2 }, { t: 'spider', x: 9, y: 1, n: 1 }
  ]
});

// --- ДЕРЕВНЯ (7–9 изб с пристройками и соломенными крышами, улицы, площадь с кузницей и загоном) ---
RPGPart('village', (function () {
  const v = PVillageBuild({ houses: 8, base: 'g', road: 'c', seed: 5 });
  return { name: 'ДЕРЕВНЯ', w: v.w, h: v.h, rows: v.rows, objects: v.objects, spawns: v.spawns };
})());

// --- СОЖЖЁННАЯ ДЕРЕВНЯ (6–7 обгоревших изб, пепелище, тела крестьян и скота, нежить) ---
RPGPart('burnedVillage', (function () {
  const v = PVillageBuild({ houses: 7, base: 'G', road: 'd', burned: true, dead: true, seed: 13 });
  return { name: 'СОЖЖЁННАЯ ДЕРЕВНЯ', w: v.w, h: v.h, rows: v.rows, objects: v.objects, spawns: v.spawns };
})());

// --- БОЛОТО (топь, мёртвые деревья, пауки) ---
RPGPart('swamp', {
  name: 'ГНИЛОЕ БОЛОТО', w: 12, h: 10,
  rows: [
    'GGGGGGGGGGGG',
    'GGGGGGGGGGGG',
    'GGGaawwGGGGG',
    'GGGaawwGGGGG',
    'GGGGawwGGGGG',
    'GGGGawwGGGGG',
    'GGGGGGawwGGG',
    'GGGGGGawwGGG',
    'GGGGGGGGGGGG',
    'GGGGGGGGGGGG'
  ],
  objects: [
    { k: 'deadtree', x: 1, y: 2 }, { k: 'deadtree', x: 10, y: 4 }, { k: 'deadtree', x: 4, y: 8 },
    { k: 'deadtree', x: 9, y: 2 }, { k: 'bush', x: 2, y: 6 }, { k: 'bush', x: 8, y: 9 },
    { k: 'bush', x: 3, y: 1 }, { k: 'pot', x: 7, y: 8 }, { k: 'pot', x: 2, y: 9 },
    { k: 'chest', x: 11, y: 6 }
  ],
  spawns: [
    { t: 'spider', x: 2, y: 5, n: 3 }, { t: 'ghoul', x: 3, y: 7, n: 2 },
    { t: 'bat', x: 4, y: 1, n: 2 }, { t: 'cultist', x: 10, y: 8, n: 1 },
    { t: 'necromancer', x: 7, y: 3, n: 1 }
  ]
});

// --- ЛАГЕРЬ НЕЖИТИ (кладбище-стоянка, надгробия, костёр) ---
RPGPart('campUndead', {
  name: 'ЛАГЕРЬ НЕЖИТИ', w: 12, h: 10,
  rows: [
    'GGGGGGGGGGGG',
    'GGGGGGGGGGGG',
    'GGddddddddGG',
    'GGddddddddGG',
    'GGddddddddGG',
    'GGddddddddGG',
    'GGddddddddGG',
    'GGddddddddGG',
    'GGGGGGGGGGGG',
    'GGGGGGGGGGGG'
  ],
  objects: (function () {
    const o = [];
    // два ряда надгробий по сторонам от алтаря некроманта (костёр-жертвенник и обелиски)
    const graves = [[4, 3], [5, 3], [6, 3], [7, 3], [4, 6], [5, 6], [7, 6], [8, 6]];
    graves.forEach(function (p) { o.push({ k: 'grave', x: p[0], y: p[1] }); });
    o.push({ k: 'campfire', x: 6, y: 5 }, { k: 'pillar', x: 3, y: 2 }, { k: 'pillar', x: 8, y: 2 });
    o.push({ k: 'pot', x: 3, y: 5 }, { k: 'pot', x: 8, y: 5 });
    o.push({ k: 'deadtree', x: 1, y: 2 }, { k: 'deadtree', x: 10, y: 7 }, { k: 'deadtree', x: 1, y: 8 });
    o.push({ k: 'peasantDead', x: 9, y: 3 }, { k: 'chest', x: 9, y: 8 });
    o.push({ k: 'grave', x: 10, y: 4 }, { k: 'leaves', x: 5, y: 5 }, { k: 'moss', x: 7, y: 4 });
    return o;
  })(),
  spawns: [
    { t: 'necromancer', x: 6, y: 4, n: 1 }, { t: 'skeleton', x: 5, y: 5, n: 2 },
    { t: 'skelArcher', x: 9, y: 2, n: 2 }, { t: 'ghoul', x: 2, y: 4, n: 2 },
    { t: 'cultist', x: 10, y: 6, n: 1 }, { t: 'zombie', x: 6, y: 8, n: 2 }
  ]
});

// --- КАМЕНОЛОМНЯ (валуны, колонны, огр) ---
RPGPart('quarry', {
  name: 'КАМЕНОЛОМНЯ', w: 12, h: 10,
  rows: [
    'ssssssssssss',
    'ssssssssssss',
    'ssddssssddss',
    'ssddssssddss',
    'ssssssssssss',
    'ssssssssssss',
    'ssddssssddss',
    'ssddssssddss',
    'ssssssssssss',
    'ssssssssssss'
  ],
  objects: [
    { k: 'rock', x: 2, y: 2 }, { k: 'rock', x: 9, y: 2 }, { k: 'rock', x: 2, y: 7 }, { k: 'rock', x: 9, y: 7 },
    { k: 'rock', x: 5, y: 4 }, { k: 'pillar', x: 4, y: 3 }, { k: 'pillar', x: 7, y: 6 },
    { k: 'barrel', x: 6, y: 3 }, { k: 'barrel', x: 6, y: 7 }, { k: 'pot', x: 1, y: 4 },
    { k: 'pot', x: 10, y: 8 }, { k: 'chest', x: 10, y: 5 }
  ],
  spawns: [
    { t: 'ogre', x: 6, y: 5, n: 1 }, { t: 'imp', x: 3, y: 3, n: 2 },
    { t: 'bat', x: 8, y: 8, n: 2 }, { t: 'skeleton', x: 2, y: 6, n: 2 }, { t: 'spider', x: 9, y: 1, n: 1 }
  ]
});

// --- ДВОР СТОРОЖЕВОЙ БАШНИ (стены с проёмом, колонны) ---
RPGPart('towerYard', {
  name: 'ДВОР СТОРОЖЕВОЙ БАШНИ', w: 12, h: 10,
  rows: [
    'ssssssssssss',
    'ssssssssssss',
    'ssssssssssss',
    'ssssssssssss',
    'ssssssssssss',
    'ssssssssssss',
    'ssssssssssss',
    'ssssssssssss',
    'ssssssssssss',
    'ssssssssssss'
  ],
  objects: (function () {
    const o = [];
    const H = RPG_WALL_MIN;                    // стены двора ×3 (144 px = 2 роста героя), вход 2 тайла
    PWallLine(o, 'wall', 3, 2, 8, 2, H);      // северная стена башни
    PWallLine(o, 'wall', 3, 3, 3, 6, H);      // западная
    PWallLine(o, 'wall', 8, 3, 8, 6, H);      // восточная
    o.push({ k: 'wall', x: 3, y: 7, h: H }, { k: 'wall', x: 4, y: 7, h: H }, { k: 'wall', x: 7, y: 7, h: H }, { k: 'wall', x: 8, y: 7, h: H });
    o.push({ k: 'pillar', x: 4, y: 4 }, { k: 'pillar', x: 7, y: 4 });
    o.push({ k: 'pot', x: 4, y: 5 }, { k: 'pot', x: 7, y: 5 }, { k: 'chest', x: 5, y: 4 });
    o.push({ k: 'barrel', x: 4, y: 6 }, { k: 'barrel', x: 7, y: 6 });
    o.push({ k: 'rock', x: 0, y: 8 }, { k: 'pillar', x: 10, y: 3 }, { k: 'deadtree', x: 10, y: 8 });
    return o;
  })(),
  spawns: [
    { t: 'skeleton', x: 5, y: 3, n: 2 }, { t: 'skelArcher', x: 9, y: 1, n: 2 },
    { t: 'imp', x: 2, y: 8, n: 2 }, { t: 'bat', x: 9, y: 5, n: 2 }
  ]
});

RPGPart('graveyard', {
  name: 'СТАРОЕ КЛАДБИЩЕ', w: 12, h: 10,
  rows: [
    'GGGGGGdGGGGG',
    'GGGGGGdGGGGG',
    'GGGGGGdGGGGG',
    'dddddddGGGGG',
    'GGGGGGGGGGGG',
    'GGGGGGGGGGGG',
    'GGGGGGGGGGGG',
    'GGGGGGGGGGGG',
    'GGGGGGGGGGGG',
    'GGGGGGGGGGGG'
  ],
  objects: [
    { k: 'grave', x: 2, y: 1 }, { k: 'grave', x: 4, y: 1 }, { k: 'grave', x: 8, y: 1 }, { k: 'grave', x: 10, y: 1 },
    { k: 'grave', x: 2, y: 3 }, { k: 'grave', x: 4, y: 3 }, { k: 'grave', x: 8, y: 3 }, { k: 'grave', x: 10, y: 3 },
    { k: 'grave', x: 2, y: 7 }, { k: 'grave', x: 4, y: 7 }, { k: 'grave', x: 8, y: 7 }, { k: 'grave', x: 10, y: 7 },
    { k: 'grave', x: 3, y: 5 }, { k: 'grave', x: 9, y: 5 },
    { k: 'deadtree', x: 0, y: 6 }, { k: 'deadtree', x: 11, y: 5 }, { k: 'deadtree', x: 6, y: 9 },
    { k: 'pillar', x: 0, y: 9 }, { k: 'pillar', x: 11, y: 9 }, { k: 'pot', x: 6, y: 4 },
    { k: 'chest', x: 11, y: 8 }
  ],
  spawns: [
    { t: 'skeleton', x: 3, y: 2, n: 3 }, { t: 'skeleton', x: 9, y: 2, n: 2 },
    { t: 'ghoul', x: 5, y: 6, n: 2 }, { t: 'skelArcher', x: 9, y: 7, n: 2 },
    { t: 'cultist', x: 3, y: 8, n: 2 }, { t: 'zombie', x: 7, y: 9, n: 2 },
    { t: 'necromancer', x: 6, y: 5, n: 1 }
  ]
});

RPGPart('ruins', {
  name: 'РУИНЫ КРЕПОСТИ', w: 12, h: 10,
  rows: [
    'ssssssssssss',
    'ssssssssssss',
    'ssGGssssGGss',
    'ssGGssssGGss',
    'ssssssssssss',
    'ssssssssssss',
    'ssssssssssss',
    'ssssGGssssss',
    'ssssGGssssss',
    'ssssssssssss'
  ],
  objects: [
    { k: 'pillar', x: 1, y: 2 }, { k: 'pillar', x: 10, y: 2 },
    { k: 'pillar', x: 1, y: 8 }, { k: 'pillar', x: 10, y: 8 },
    { k: 'wall', x: 4, y: 4 }, { k: 'wall', x: 5, y: 4 },
    { k: 'wall', x: 7, y: 4 }, { k: 'wall', x: 8, y: 4 },
    { k: 'wallRuin', x: 2, y: 6 }, { k: 'wallRuin', x: 9, y: 6 },
    { k: 'pot', x: 3, y: 7 }, { k: 'pot', x: 8, y: 7 },
    { k: 'chest', x: 11, y: 2 }, { k: 'rock', x: 0, y: 5 }
  ],
  spawns: [
    { t: 'imp', x: 3, y: 3, n: 2 }, { t: 'spider', x: 8, y: 3, n: 2 },
    { t: 'demon', x: 6, y: 6, n: 2 }, { t: 'ogre', x: 9, y: 9, n: 1 },
    { t: 'bat', x: 4, y: 7, n: 2 }, { t: 'cultist', x: 2, y: 1, n: 1 }
  ]
});

RPGPart('stoneCircle', {
  name: 'КРУГ КАМНЕЙ', w: 12, h: 10,
  rows: [
    'gggggggggggg',
    'gggggggggggg',
    'gggggggggggg',
    'gggggggggggg',
    'gggggggggggg',
    'gggggggggggg',
    'gggggggggggg',
    'gggggggggggg',
    'gggggggggggg',
    'gggggggggggg'
  ],
  objects: [
    { k: 'pillar', x: 4, y: 2 }, { k: 'pillar', x: 7, y: 2 },
    { k: 'pillar', x: 3, y: 4 }, { k: 'pillar', x: 8, y: 4 },
    { k: 'pillar', x: 4, y: 7 }, { k: 'pillar', x: 7, y: 7 },
    { k: 'rock', x: 5, y: 1 }, { k: 'rock', x: 6, y: 1 }, { k: 'rock', x: 2, y: 6 }, { k: 'rock', x: 9, y: 6 },
    { k: 'campfire', x: 5, y: 4 }, { k: 'pot', x: 6, y: 5 }, { k: 'pot', x: 5, y: 6 },
    { k: 'chest', x: 10, y: 8 }
  ],
  spawns: [
    { t: 'cultist', x: 5, y: 3, n: 2 }, { t: 'demon', x: 6, y: 6, n: 1 },
    { t: 'skeleton', x: 2, y: 2, n: 2 }, { t: 'skelArcher', x: 9, y: 7, n: 1 },
    { t: 'ghoul', x: 1, y: 7, n: 2 }
  ]
});

// --- ФОРПОСТ ВРАГА (стены с воротами, припасы, сильный гарнизон) ---
RPGPart('outpost', {
  name: 'ФОРПОСТ ВРАГА', w: 12, h: 10,
  rows: [
    'ssssssssssss',
    'ssssssssssss',
    'ssssssssssss',
    'ssssssssssss',
    'ssssssssssss',
    'ssssssssssss',
    'ssssssssssss',
    'ssssssssssss',
    'ssssssssssss',
    'ssssssssssss'
  ],
  objects: (function () {
    const o = [];
    const H = RPG_WALL_MIN;
    PWallLine(o, 'wall', 3, 2, 4, 2, H);
    o.push({ k: 'wallTorch', x: 5, y: 2, h: H }, { k: 'wallTorch', x: 6, y: 2, h: H });
    PWallLine(o, 'wall', 7, 2, 8, 2, H);
    PWallLine(o, 'wall', 3, 3, 3, 3, H);
    PWallLine(o, 'wall', 3, 6, 3, 7, H);         // западная стена с воротами (проём rows 4-5 — 2 тайла)
    PWallLine(o, 'wall', 8, 3, 8, 7, H);
    o.push({ k: 'campfire', x: 5, y: 4 }, { k: 'barrel', x: 4, y: 6 }, { k: 'barrel', x: 7, y: 6 });
    o.push({ k: 'pot', x: 5, y: 3 }, { k: 'pot', x: 6, y: 3 }, { k: 'pillar', x: 4, y: 7 }, { k: 'pillar', x: 7, y: 7 });
    o.push({ k: 'chest', x: 10, y: 4 }, { k: 'wallLow', x: 6, y: 8 }, { k: 'wallLow', x: 7, y: 8 });
    return o;
  })(),
  spawns: [
    { t: 'demon', x: 5, y: 5, n: 2 }, { t: 'ogre', x: 6, y: 4, n: 1 },
    { t: 'cultist', x: 9, y: 2, n: 2 }, { t: 'skeleton', x: 1, y: 4, n: 2 },
    { t: 'skelArcher', x: 10, y: 7, n: 2 }, { t: 'ghoul', x: 5, y: 8, n: 2 }
  ]
});

// --- ЛАГЕРЬ ДЕМОНОВ (два костра, обелиски, элита) ---
RPGPart('campDemon', {
  name: 'ЛАГЕРЬ ДЕМОНОВ', w: 12, h: 10,
  rows: [
    'GGGGGGGGGGGG',
    'GGGGGGGGGGGG',
    'GGddddddddGG',
    'GGddddddddGG',
    'GGddddddddGG',
    'GGddddddddGG',
    'GGddddddddGG',
    'GGddddddddGG',
    'GGGGGGGGGGGG',
    'GGGGGGGGGGGG'
  ],
  objects: [
    { k: 'campfire', x: 4, y: 4 }, { k: 'campfire', x: 7, y: 5 },
    { k: 'pillar', x: 2, y: 2 }, { k: 'pillar', x: 9, y: 2 }, { k: 'pillar', x: 2, y: 8 }, { k: 'pillar', x: 9, y: 8 },
    { k: 'barrel', x: 3, y: 6 }, { k: 'barrel', x: 8, y: 3 }, { k: 'barrel', x: 8, y: 6 },
    { k: 'pot', x: 4, y: 7 }, { k: 'pot', x: 7, y: 2 },
    { k: 'peasantDead', x: 5, y: 6 }, { k: 'peasantDead', x: 6, y: 3 },
    { k: 'wallLow', x: 5, y: 2 }, { k: 'wallLow', x: 6, y: 2 },
    { k: 'chest', x: 10, y: 9 }
  ],
  spawns: [
    { t: 'demon', x: 5, y: 4, n: 3 }, { t: 'imp', x: 3, y: 3, n: 3 },
    { t: 'cultist', x: 8, y: 7, n: 2 }, { t: 'ogre', x: 7, y: 8, n: 1 }, { t: 'bat', x: 1, y: 6, n: 2 }
  ]
});

// --- ГОРНЫЙ ПРОХОД (стены-коридор, лучники на подходе) ---
RPGPart('pass', {
  name: 'ГОРНЫЙ ПРОХОД', w: 12, h: 10,
  rows: [
    'ssssssssssss',
    'ssssssssssss',
    'ssssssssssss',
    'ssssssssssss',
    'ssssssssssss',
    'ssssssssssss',
    'ssssssssssss',
    'ssssssssssss',
    'ssssssssssss',
    'ssssssssssss'
  ],
  objects: (function () {
    const o = [];
    PWallLine(o, 'wall', 3, 1, 3, 8, RPG_WALL_MIN);   // западная стена прохода (×3 = 144 px)
    PWallLine(o, 'wall', 8, 1, 8, 8, RPG_WALL_MIN);   // восточная стена прохода
    o.push({ k: 'wallLow', x: 5, y: 3 }, { k: 'wallLow', x: 6, y: 6 });
    o.push({ k: 'pillar', x: 4, y: 6 }, { k: 'pillar', x: 7, y: 3 });
    o.push({ k: 'pot', x: 4, y: 3 }, { k: 'pot', x: 7, y: 6 });
    o.push({ k: 'barrel', x: 5, y: 5 }, { k: 'chest', x: 4, y: 8 });
    return o;
  })(),
  spawns: [
    { t: 'skelArcher', x: 6, y: 7, n: 2 }, { t: 'cultist', x: 5, y: 2, n: 2 },
    { t: 'demon', x: 6, y: 4, n: 2 }, { t: 'ogre', x: 5, y: 7, n: 1 }, { t: 'bat', x: 7, y: 1, n: 2 }
  ]
});

// --- ВОРОТА ЗАМКА (стена с воротами и башнями-факелами, стража) ---
RPGPart('castleGate', {
  name: 'ВОРОТА ЗАМКА', w: 12, h: 10,
  rows: [
    'ssssssssssss',
    'ssssssssssss',
    'ssssssssssss',
    'ssssssssssss',
    'ssssssssssss',
    'ssssssssssss',
    'ssssssssssss',
    'ssssssssssss',
    'ssssssssssss',
    'ssssssssssss'
  ],
  objects: (function () {
    const o = [];
    const H = 3;                                 // ворота замка — стены ×3 (132 px)
    PWallLine(o, 'wall', 1, 2, 3, 2, H);
    o.push({ k: 'wallTorch', x: 4, y: 2, h: H });      // факелы у ворот
    o.push({ k: 'wallTorch', x: 7, y: 2, h: H });
    PWallLine(o, 'wall', 8, 2, 10, 2, H);
    PWallLine(o, 'wall', 1, 3, 1, 8, H);         // боковые стены двора
    PWallLine(o, 'wall', 10, 3, 10, 8, H);
    o.push({ k: 'pillar', x: 3, y: 5 }, { k: 'pillar', x: 8, y: 5 });
    o.push({ k: 'pot', x: 4, y: 7 }, { k: 'pot', x: 7, y: 7 });
    o.push({ k: 'barrel', x: 3, y: 7 }, { k: 'barrel', x: 8, y: 7 });
    o.push({ k: 'chest', x: 6, y: 7 }, { k: 'wallLow', x: 4, y: 4 }, { k: 'wallLow', x: 7, y: 4 });
    return o;
  })(),
  spawns: [
    { t: 'skeleton', x: 5, y: 5, n: 3 }, { t: 'skelArcher', x: 8, y: 4, n: 2 },
    { t: 'cultist', x: 3, y: 4, n: 2 }, { t: 'demon', x: 6, y: 8, n: 1 }, { t: 'ogre', x: 5, y: 3, n: 1 }
  ]
});

// --- ТРОННЫЙ ЗАЛ БЕЗУМНОГО КОРОЛЯ (арена босса): стены ×4 (176 px), каменная крыша на той же высоте,
//     ворота 2 тайла с просветом 152 px — босс (144 px) проходит и вписывается в зал с запасом ---
RPGPart('castle', {
  name: 'ТРОННЫЙ ЗАЛ БЕЗУМНОГО КОРОЛЯ', w: 14, h: 12,
  rows: [
    'ssssssssssssss',
    'ssssssssssssss',
    'ssccccccccccss',
    'ssccccccccccss',
    'ssccccccccccss',
    'ssccccccccccss',
    'ssccccccccccss',
    'ssccccccccccss',
    'ssccccccccccss',
    'ssccccccccccss',
    'ssssssssssssss',
    'ssssssssssssss'
  ],
  objects: (function () {
    const o = [];
    const H = 4;
    PBuild(o, 1, 1, 12, 10, H, 'roofStone', 'roofStonePeak',
      ['6,10', '7,10'],                                                  // ворота 2 тайла
      ['3,10', '10,10', '4,1', '7,1', '9,1', '1,3', '1,6', '1,8', '12,3', '12,6', '12,8']);
    o.push({ k: 'colTall', x: 4, y: 3, h: H }, { k: 'colTall', x: 9, y: 3, h: H });
    o.push({ k: 'colTall', x: 4, y: 8, h: H }, { k: 'colTall', x: 9, y: 8, h: H });
    for (let y = 3; y <= 8; y++) { o.push({ k: 'carpetB', x: 6, y: y }, { k: 'carpetB', x: 7, y: y }); }
    o.push({ k: 'decorTrophy', x: 3, y: 1, f: 1 }, { k: 'decorArmor', x: 6, y: 1, f: 1 });
    o.push({ k: 'decorWeapons', x: 8, y: 1, f: 1 }, { k: 'decorPicture', x: 10, y: 1, f: 1 });
    o.push({ k: 'decorWindow', x: 1, y: 4 }, { k: 'decorWindow', x: 1, y: 7 });   // витражи на левой стене (SE-грань)
    o.push({ k: 'barrel', x: 2, y: 2 }, { k: 'barrel', x: 11, y: 2 }, { k: 'pot', x: 2, y: 9 }, { k: 'pot', x: 11, y: 9 });
    o.push({ k: 'chest', x: 2, y: 5 });
    return o;
  })(),
  spawns: [
    { t: 'skeleton', x: 4, y: 9, n: 2 }, { t: 'ogre', x: 5, y: 3, n: 1 },
    { t: 'cultist', x: 3, y: 4, n: 1 }, { t: 'skelArcher', x: 10, y: 4, n: 1 }
  ],
  boss: { t: 'madKing', x: 7, y: 5 }
});

// ===================== НОВЫЕ ЧАСТИ (граница карты, леса и вода, здания с интерьером) =====================
// --- ГУСТАЯ ЧАЩОБА: большие дубы и ели (3–4 роста героя), тропа наискось, пауки и мыши ---
RPGPart('forestDeep', {
  name: 'ГУСТАЯ ЧАЩОБА', w: 12, h: 10,
  rows: [
    'gggggggdgggg',
    'ggggggdggggg',
    'gggggdgggggg',
    'ggggdggggggg',
    'gggdgggggggg',
    'ggdggggggggg',
    'gggdgggggggg',
    'ggggdggggggg',
    'gggggdgggggg',
    'ggggggdggggg'
  ],
  objects: [
    // чаща НЕ сплошная: 8 больших деревьев по краям, середина — поляны с травой, кустами и валежником
    { k: 'pine', x: 1, y: 0 }, { k: 'tree', x: 5, y: 0 }, { k: 'pine', x: 9, y: 1 },
    { k: 'tree', x: 10, y: 3 }, { k: 'tree', x: 0, y: 3 }, { k: 'pine', x: 3, y: 6 },
    { k: 'tree', x: 9, y: 7 }, { k: 'pine', x: 10, y: 8 },
    { k: 'bush', x: 6, y: 2 }, { k: 'bush', x: 0, y: 5 }, { k: 'bushTall', x: 7, y: 6 }, { k: 'bushBerry', x: 11, y: 4 },
    { k: 'rock', x: 11, y: 2 }, { k: 'rock', x: 0, y: 9 }, { k: 'deadtree', x: 3, y: 9 },
    { k: 'chest', x: 11, y: 9 },
    { k: 'fern', x: 2, y: 2 }, { k: 'fern', x: 8, y: 4 }, { k: 'fern', x: 5, y: 8 },
    { k: 'grass', x: 4, y: 2 }, { k: 'grassTall', x: 6, y: 5 }, { k: 'grassTall', x: 1, y: 7 },
    { k: 'leaves', x: 2, y: 4 }, { k: 'leaves', x: 7, y: 3 }, { k: 'twigs', x: 4, y: 6 },
    { k: 'mushroom', x: 8, y: 2 }, { k: 'mushroom', x: 1, y: 8 }, { k: 'moss', x: 3, y: 3 },
    { k: 'pebble', x: 5, y: 3 }, { k: 'pebbleBig', x: 8, y: 6 }, { k: 'puddle', x: 4, y: 4 },
    { k: 'mud', x: 6, y: 7 }, { k: 'flowerB', x: 2, y: 5 }
  ],
  spawns: [
    { t: 'spider', x: 6, y: 4, n: 2 }, { t: 'bat', x: 9, y: 2, n: 2 },
    { t: 'imp', x: 5, y: 6, n: 2 }, { t: 'zombie', x: 2, y: 9, n: 2 }
  ]
});

// --- ОЗЕРО: вода с песчаными берегами, кувшинки, камыш; берег проходим, вода — нет ---
RPGPart('lake', {
  name: 'ЛЕСНОЕ ОЗЕРО', w: 12, h: 10,
  rows: [
    'gggggggggggg',
    'gggaawwaaagg',
    'ggaawwwwaagg',
    'gaawwwwwwaag',
    'gaawwwwwwaag',
    'ggaawwwwaagg',
    'gggaawwaaagg',
    'gggggggggggg',
    'gggggggggggg',
    'gggggggggggg'
  ],
  objects: [
    { k: 'lily', x: 4, y: 2 }, { k: 'lily', x: 6, y: 3 }, { k: 'lily', x: 7, y: 4 }, { k: 'lily', x: 5, y: 5 },
    { k: 'lily', x: 3, y: 4 },
    { k: 'reed', x: 4, y: 1 }, { k: 'reed', x: 8, y: 1 }, { k: 'reed', x: 2, y: 3 },
    { k: 'reed', x: 9, y: 3 }, { k: 'reed', x: 4, y: 6 }, { k: 'reed', x: 8, y: 6 },
    { k: 'rock', x: 0, y: 1 }, { k: 'rock', x: 11, y: 2 }, { k: 'rock', x: 1, y: 8 }, { k: 'rock', x: 10, y: 7 },
    { k: 'tree', x: 0, y: 4 }, { k: 'pine', x: 11, y: 5 }, { k: 'tree', x: 2, y: 8 },
    { k: 'bush', x: 7, y: 8 }, { k: 'bush', x: 0, y: 0 }, { k: 'deadtree', x: 10, y: 9 },
    { k: 'chest', x: 10, y: 8 }
  ],
  spawns: [
    { t: 'spider', x: 2, y: 4, n: 2 }, { t: 'bat', x: 6, y: 8, n: 2 },
    { t: 'ghoul', x: 9, y: 6, n: 2 }
  ]
});

// --- СКАЛИСТЫЙ КРАЙ: скалы вместо чёрной пустоты, проход по каменной тропе ---
RPGPart('cliffs', {
  name: 'СКАЛИСТЫЙ КРАЙ', w: 12, h: 10,
  rows: [
    'ssssssssssss',
    'ssssssssssss',
    'ssssssssssss',
    'ssssssssssss',
    'ssssssssssss',
    'sssdddddddss',
    'ssssssssssss',
    'ssssssssssss',
    'ssssssssssss',
    'ssssssssssss'
  ],
  objects: (function () {
    const o = [];
    for (let x = 0; x <= 11; x++) o.push({ k: 'cliff', x: x, y: 0 });          // скальная гряда по верху
    for (let y = 1; y <= 9; y += 2) {                                          // боковые скалы (через тайл)
      if (y !== 5) { o.push({ k: 'cliff', x: 0, y: y }); o.push({ k: 'cliff', x: 11, y: y }); }
    }
    o.push({ k: 'cliff', x: 4, y: 3 }, { k: 'cliff', x: 7, y: 7 });
    o.push({ k: 'rock', x: 5, y: 3 }, { k: 'rock', x: 6, y: 7 }, { k: 'deadtree', x: 2, y: 7 }, { k: 'deadtree', x: 9, y: 4 });
    o.push({ k: 'chest', x: 9, y: 7 });
    return o;
  })(),
  spawns: [
    { t: 'ogre', x: 6, y: 7, n: 1 }, { t: 'skeleton', x: 4, y: 4, n: 2 }, { t: 'bat', x: 6, y: 2, n: 2 }
  ]
});

// --- ХУТОР: изба 7x5 с пристройкой-сараем, загон с живностью, костёр, припасы ---
RPGPart('homestead', {
  name: 'ЛЕСНОЙ ХУТОР', w: 14, h: 12,
  rows: [
    'gggggggggggggg',
    'gggggggggggggg',
    'ggddddddddddgg',
    'ggddddddddddgg',
    'ggddddddddddgg',
    'ggddddddddddgg',
    'ggddddddddddgg',
    'ggddddddddddgg',
    'ggddddddddddgg',
    'ggddddddddddgg',
    'gggggggggggggg',
    'gggggggggggggg'
  ],
  objects: (function () {
    const o = [];
    PCottage(o, 1, 1, 7, 5, RPG_WALL_MIN, 'roofStraw', 'roofStrawPeak', { wing: { side: 'S', w: 4, d: 3 } });
    // загон справа: частокол с воротами, свиньи и куры
    o.push({ k: 'fence', x: 10, y: 1 }, { k: 'fence', x: 11, y: 1 }, { k: 'fence', x: 12, y: 1 }, { k: 'fence', x: 13, y: 1 });
    o.push({ k: 'fence', x: 10, y: 2 }, { k: 'fence', x: 10, y: 3 }, { k: 'fence', x: 10, y: 4 });
    o.push({ k: 'fence', x: 11, y: 4 }, { k: 'fence', x: 12, y: 4 });
    o.push({ k: 'fence', x: 13, y: 2 }, { k: 'fence', x: 13, y: 3 });
    o.push({ k: 'pig', x: 11, y: 2 }, { k: 'chicken', x: 12, y: 2 }, { k: 'chicken', x: 11, y: 3 });
    o.push({ k: 'campfire', x: 9, y: 6 }, { k: 'barrel', x: 8, y: 4 }, { k: 'barrel', x: 8, y: 7 });
    o.push({ k: 'pot', x: 6, y: 9 }, { k: 'pot', x: 9, y: 9 });
    o.push({ k: 'tree', x: 0, y: 0 }, { k: 'pine', x: 13, y: 0 }, { k: 'tree', x: 0, y: 11 }, { k: 'pine', x: 13, y: 11 });
    o.push({ k: 'bush', x: 2, y: 10 }, { k: 'bush', x: 9, y: 10 }, { k: 'rock', x: 5, y: 10 });
    o.push({ k: 'grass', x: 4, y: 9 }, { k: 'flower', x: 7, y: 10 }, { k: 'clover', x: 11, y: 10 });
    return o;
  })(),
  spawns: [
    { t: 'imp', x: 6, y: 7, n: 2 }, { t: 'zombie', x: 2, y: 9, n: 2 }, { t: 'bat', x: 9, y: 5, n: 2 }
  ]
});

// --- КАЗАРМА: длинный дом (стены ×2, соломенная крыша), коридор, койки, столы; враги внутри ---
RPGPart('barracks', {
  name: 'КАЗАРМА', w: 12, h: 10,
  rows: [
    'GGGGGGGGGGGG',
    'GGGGGGGGGGGG',
    'GGGGGGGGGGGG',
    'GGccccccccGG',
    'GGccccccccGG',
    'GGccccccccGG',
    'GGccccccccGG',
    'GGccccccccGG',
    'GGGGGGGGGGGG',
    'GGGGGGGGGGGG'
  ],
  objects: (function () {
    const o = [];
    const H = RPG_WALL_MIN;
    PBuild(o, 1, 2, 10, 8, H, 'roofStraw', 'roofStrawPeak',
      ['5,8', '6,8'],                                                    // дверь 2 тайла
      ['3,8', '8,8', '3,2', '6,2', '8,2', '1,4', '1,6', '10,4', '10,6']);
    PWallLine(o, 'wall', 2, 6, 4, 6, H);                                 // перегородка: коридор (y=7) + общая комната
    PWallLine(o, 'door', 5, 6, 6, 6, H);                                 // проход в комнату 2 тайла
    PWallLine(o, 'wall', 7, 6, 9, 6, H);
    o.push({ k: 'bed', x: 2, y: 3 }, { k: 'bed', x: 3, y: 3 }, { k: 'bed', x: 5, y: 3 }, { k: 'bed', x: 6, y: 3 },
      { k: 'bed', x: 8, y: 3 }, { k: 'bed', x: 9, y: 3 });               // койки вдоль задней стены
    o.push({ k: 'carpet', x: 4, y: 4 }, { k: 'carpet', x: 5, y: 4 });
    o.push({ k: 'table', x: 8, y: 4 }, { k: 'chair', x: 7, y: 4 }, { k: 'chair', x: 9, y: 4 });
    o.push({ k: 'barrel', x: 2, y: 4 }, { k: 'pot', x: 2, y: 5 });
    o.push({ k: 'chest', x: 9, y: 7 });
    o.push({ k: 'decorWeapons', x: 4, y: 2, f: 1 }, { k: 'decorTrophy', x: 7, y: 2, f: 1 });
    o.push({ k: 'decorArmor', x: 1, y: 5 }, { k: 'decorPicture', x: 3, y: 6, f: 1 });
    return o;
  })(),
  spawns: [
    { t: 'skeleton', x: 3, y: 4, n: 2 }, { t: 'ghoul', x: 8, y: 5, n: 2 },
    { t: 'skelArcher', x: 4, y: 7, n: 1 }, { t: 'zombie', x: 0, y: 9, n: 2 }
  ]
});

// --- КРЕПОСТЬ-ЗАЛ: каменные стены ×3 (132 px) и каменная крыша, коридор, две комнаты, мебель, картины ---
RPGPart('keep', {
  name: 'КАМЕННАЯ КРЕПОСТЬ', w: 12, h: 10,
  rows: [
    'ssssssssssss',
    'ssssssssssss',
    'ssccccccccss',
    'ssccccccccss',
    'ssccccccccss',
    'ssccccccccss',
    'ssccccccccss',
    'ssccccccccss',
    'ssssssssssss',
    'ssssssssssss'
  ],
  objects: (function () {
    const o = [];
    const H = 3;                                 // стены ×3 = 144 px (2 роста героя)
    PBuild(o, 1, 1, 10, 8, H, 'roofStone', 'roofStonePeak',
      ['5,8', '6,8'],                                                    // ворота 2 тайла
      ['3,8', '8,8', '3,1', '5,1', '8,1', '1,3', '1,6', '10,3', '10,6']);
    PWallLine(o, 'wall', 2, 5, 4, 5, H);                                 // стена коридора (y=6..7)
    PWallLine(o, 'door', 5, 5, 6, 5, H);                                 // проход в комнаты 2 тайла
    PWallLine(o, 'wall', 7, 5, 9, 5, H);
    PWallLine(o, 'door', 5, 2, 5, 3, H);                                 // дверь между комнатами (2 тайла по Y)
    o.push({ k: 'wall', x: 5, y: 4, h: H });
    // левая комната (x 2..4, y 2..4) и правая (x 6..9, y 2..4)
    o.push({ k: 'bed', x: 2, y: 2 }, { k: 'bed', x: 3, y: 2 }, { k: 'chest', x: 4, y: 4 });
    o.push({ k: 'table', x: 8, y: 3 }, { k: 'chair', x: 7, y: 3 }, { k: 'chair', x: 8, y: 4 });
    o.push({ k: 'bed', x: 9, y: 2 }, { k: 'carpet', x: 7, y: 2 }, { k: 'barrel', x: 2, y: 3 }, { k: 'pot', x: 3, y: 4 });
    // коридор: ковры, стол, бочки; вход (5,7)/(6,7) свободен
    o.push({ k: 'carpet', x: 4, y: 7 }, { k: 'carpet', x: 7, y: 7 });
    o.push({ k: 'table', x: 3, y: 7 }, { k: 'chair', x: 2, y: 7 }, { k: 'barrel', x: 2, y: 6 }, { k: 'pot', x: 9, y: 7 });
    // декор: задняя стена (SW-грань — лицом в комнаты), левая стена (SE-грань), перегородка (в коридор)
    o.push({ k: 'decorTrophy', x: 4, y: 1, f: 1 }, { k: 'decorPicture', x: 7, y: 1, f: 1 }, { k: 'decorArmor', x: 9, y: 1, f: 1 });
    o.push({ k: 'decorWeapons', x: 1, y: 4 }, { k: 'decorPicture', x: 3, y: 5, f: 1 }, { k: 'decorWeapons', x: 8, y: 5, f: 1 });
    return o;
  })(),
  spawns: [
    { t: 'skeleton', x: 3, y: 6, n: 2 }, { t: 'ghoul', x: 8, y: 6, n: 2 },
    { t: 'skeleton', x: 3, y: 3, n: 2 }, { t: 'cultist', x: 7, y: 3, n: 1 },
    { t: 'imp', x: 10, y: 9, n: 2 }, { t: 'bat', x: 0, y: 9, n: 2 }
  ]
});

// ===================== НОВЫЕ ЧАСТИ (свободные пространства и арены боссов) =====================
// --- ЛУГ: открытая поляна с тропкой — куртины цветов, кусты по краям, галька, лужи ---
RPGPart('meadow', {
  name: 'ЛУГ', w: 12, h: 10,
  rows: [
    'gggggggggggg',
    'ggggggdggggg',
    'gggGGgdggggg',
    'gggGGgdggggg',
    'ggggggggGGGg',
    'ggggggggGGGg',
    'gggGGgdggggg',
    'gggGGgdggggg',
    'ggggggdggggg',
    'gggggggggggg'
  ],
  objects: (function () {
    const o = [];
    // три куртины цветов (полянки), по краям — кусты и деревья, тропка с лужей и галькой
    o.push({ k: 'flowerB', x: 2, y: 2 }, { k: 'flower', x: 1, y: 3 }, { k: 'flower', x: 4, y: 1 }, { k: 'clover', x: 3, y: 4 });
    o.push({ k: 'flowerB', x: 9, y: 6 }, { k: 'flower', x: 10, y: 7 }, { k: 'flower', x: 8, y: 8 }, { k: 'grassTall', x: 10, y: 5 });
    o.push({ k: 'flowerB', x: 4, y: 8 }, { k: 'flower', x: 5, y: 7 }, { k: 'grass', x: 1, y: 8 }, { k: 'grass', x: 6, y: 2 });
    o.push({ k: 'tree', x: 0, y: 0 }, { k: 'pine', x: 11, y: 0 }, { k: 'tree', x: 11, y: 9 }, { k: 'bush', x: 7, y: 4 }, { k: 'bushTall', x: 0, y: 6 });
    o.push({ k: 'puddle', x: 8, y: 2 }, { k: 'pebble', x: 5, y: 5 }, { k: 'pebbleBig', x: 1, y: 7 }, { k: 'mud', x: 7, y: 3 });
    return o;
  })(),
  spawns: [
    { t: 'bat', x: 3, y: 4, n: 2 }, { t: 'zombie', x: 8, y: 5, n: 2 }, { t: 'ghoul', x: 5, y: 9, n: 1 }
  ]
});

// --- ПОЛЕ: пашня полосами, колосья рядками, пугало, стога сена (невысокие — простреливаются), лужа ---
RPGPart('field', {
  name: 'ПШЕНИЧНОЕ ПОЛЕ', w: 12, h: 10,
  rows: [
    'gdgdgdgdgdgd',
    'dgdgdgdgdgdg',
    'gdgdgdgdgdgd',
    'dgdgdgdgdgdg',
    'gdgdgdgdgdgd',
    'dgdgdgdgdgdg',
    'gdgdgdgdgdgd',
    'dgdgdgdgdgdg',
    'gdgdgdgdgdgd',
    'dgdgdgdgdgdg'
  ],
  objects: (function () {
    const o = [];
    for (let i = 0; i < 20; i++) o.push({ k: 'wheat', x: 1 + (i % 5) * 2, y: 1 + Math.floor(i / 5) * 2 });
    o.push({ k: 'scarecrow', x: 6, y: 5 });
    o.push({ k: 'haystack', x: 9, y: 2 }, { k: 'haystack', x: 2, y: 7 }, { k: 'haystack', x: 10, y: 8 });
    o.push({ k: 'puddle', x: 7, y: 6 }, { k: 'mud', x: 4, y: 4 }, { k: 'grass', x: 0, y: 0 }, { k: 'flowerB', x: 11, y: 4 },
      { k: 'pebble', x: 6, y: 9 }, { k: 'tree', x: 11, y: 9 });
    return o;
  })(),
  spawns: [
    { t: 'ghoul', x: 4, y: 4, n: 2 }, { t: 'bat', x: 8, y: 2, n: 2 }, { t: 'imp', x: 7, y: 8, n: 2 }
  ]
});

// --- РОЩА: редкие деревья, много травы/кустов/грибов (свободный проход) ---
RPGPart('grove', {
  name: 'СВЕТЛАЯ РОЩА', w: 12, h: 10,
  rows: [
    'gggggggggggg',
    'ggggggdggggg',
    'ggggggdggggg',
    'ggggggdggggg',
    'gggggddggggg',
    'ggggggdggggg',
    'ggggggdggggg',
    'ggggggdggggg',
    'ggggggdggggg',
    'gggggggggggg'
  ],
  objects: [
    { k: 'tree', x: 2, y: 1 }, { k: 'tree', x: 9, y: 2 }, { k: 'pine', x: 3, y: 8 }, { k: 'tree', x: 10, y: 7 },
    { k: 'bush', x: 4, y: 4 }, { k: 'bushBerry', x: 7, y: 5 }, { k: 'bushTall', x: 1, y: 5 },
    { k: 'grass', x: 5, y: 2 }, { k: 'grassTall', x: 8, y: 4 }, { k: 'fern', x: 2, y: 4 }, { k: 'fern', x: 9, y: 5 },
    { k: 'mushroom', x: 3, y: 3 }, { k: 'mushroom', x: 8, y: 8 }, { k: 'leaves', x: 6, y: 3 },
    { k: 'twigs', x: 4, y: 7 }, { k: 'pebble', x: 7, y: 7 }, { k: 'clover', x: 5, y: 6 },
    { k: 'flowerB', x: 10, y: 4 }, { k: 'chest', x: 11, y: 0 }
  ],
  spawns: [
    { t: 'spider', x: 5, y: 5, n: 2 }, { t: 'bat', x: 8, y: 6, n: 2 }, { t: 'imp', x: 3, y: 6, n: 2 }
  ]
});

// --- СКЛЕП ВЛАДЫКИ МОГИЛ (арена «Дуги могил»): стены ×4 (176 px), ворота 2 тайла (босс 144 px проходит) ---
RPGPart('crypt', {
  name: 'СКЛЕП ВЛАДЫКИ МОГИЛ', w: 14, h: 12,
  rows: [
    'ssssssssssssss',
    'ssssssssssssss',
    'ssccccccccccss',
    'ssccccccccccss',
    'ssccccccccccss',
    'ssccccccccccss',
    'ssccccccccccss',
    'ssccccccccccss',
    'ssccccccccccss',
    'ssccccccccccss',
    'ssssssssssssss',
    'ssssssssssssss'
  ],
  objects: (function () {
    const o = [];
    const H = 4;
    PBuild(o, 1, 1, 12, 10, H, 'roofStone', 'roofStonePeak',
      ['6,10', '7,10'],
      ['3,10', '10,10', '4,1', '9,1', '1,4', '1,7', '12,4', '12,7']);
    o.push({ k: 'colBroken', x: 4, y: 3, h: H }, { k: 'colTall', x: 9, y: 3, h: H });
    o.push({ k: 'colBroken', x: 4, y: 8, h: H }, { k: 'colBroken', x: 9, y: 8, h: H });
    o.push({ k: 'carpetB', x: 6, y: 8 }, { k: 'carpetB', x: 7, y: 8 }, { k: 'carpetB', x: 6, y: 7 }, { k: 'carpetB', x: 7, y: 7 });
    o.push({ k: 'decorTrophy', x: 3, y: 1, f: 1 }, { k: 'decorArmor', x: 7, y: 1, f: 1 }, { k: 'decorWeapons', x: 10, y: 1, f: 1 });
    o.push({ k: 'grave', x: 2, y: 3 }, { k: 'grave', x: 11, y: 3 }, { k: 'grave', x: 2, y: 9 }, { k: 'grave', x: 11, y: 9 });
    o.push({ k: 'pot', x: 3, y: 2 }, { k: 'pot', x: 10, y: 2 }, { k: 'barrel', x: 3, y: 9 }, { k: 'barrel', x: 10, y: 9 });
    o.push({ k: 'chest', x: 2, y: 6 }, { k: 'leaves', x: 5, y: 5 }, { k: 'leaves', x: 8, y: 6 }, { k: 'moss', x: 6, y: 3 });
    return o;
  })(),
  spawns: [
    { t: 'skeleton', x: 4, y: 9, n: 2 }, { t: 'skelArcher', x: 10, y: 5, n: 1 }, { t: 'ghoul', x: 3, y: 5, n: 1 },
    { t: 'necromancer', x: 8, y: 8, n: 1 }
  ],
  boss: { t: 'graveLord', x: 6, y: 5 }
});

// --- ЛОГОВО ПАУЧЬЕЙ МАТКИ (арена «Лесного кольца»): поляна в кольце скал, вход сверху и справа ---
RPGPart('lair', {
  name: 'ЛОГОВО ПАУЧЬЕЙ МАТКИ', w: 14, h: 12,
  rows: [
    'gggggggggggggg',
    'gggggggggggggg',
    'gggggggggggggg',
    'gggggggggggggg',
    'gggggggggggggg',
    'gggggggggggggg',
    'gggggggggggggg',
    'gggggggggggggg',
    'gggggggggggggg',
    'gggggggggggggg',
    'gggggggggggggg',
    'gggggggggggggg'
  ],
  objects: (function () {
    const o = [];
    for (let x = 0; x < 14; x++) {                    // скалы по низу и углам (вход сверху и справа свободен)
      o.push({ k: 'cliff', x: x, y: 11 });
      if (x < 4 || x > 9) o.push({ k: 'cliff', x: x, y: 10 });
    }
    for (let y = 0; y <= 9; y++) {
      if (y < 4 || y > 6) { o.push({ k: 'cliff', x: 0, y: y }); o.push({ k: 'cliff', x: 13, y: y }); }
    }
    for (let x = 0; x < 4; x++) o.push({ k: 'cliff', x: x, y: 0 });
    for (let x = 10; x < 14; x++) o.push({ k: 'cliff', x: x, y: 0 });
    o.push({ k: 'deadtree', x: 2, y: 3 }, { k: 'deadtree', x: 11, y: 4 }, { k: 'deadtree', x: 3, y: 8 }, { k: 'deadtree', x: 10, y: 8 });
    o.push({ k: 'pillar', x: 4, y: 2 }, { k: 'pillar', x: 9, y: 2 });
    o.push({ k: 'bushDry', x: 5, y: 8 }, { k: 'bushDry', x: 8, y: 9 }, { k: 'bushTall', x: 2, y: 6 });
    o.push({ k: 'moss', x: 6, y: 7 }, { k: 'moss', x: 7, y: 4 }, { k: 'leaves', x: 5, y: 5 }, { k: 'leaves', x: 8, y: 5 });
    o.push({ k: 'rock', x: 1, y: 5 }, { k: 'rock', x: 12, y: 3 }, { k: 'chest', x: 11, y: 2 });
    return o;
  })(),
  spawns: [
    { t: 'spider', x: 4, y: 4, n: 2 }, { t: 'bat', x: 9, y: 6, n: 2 }, { t: 'ghoul', x: 7, y: 9, n: 1 }
  ],
  boss: { t: 'spiderQueen', x: 6, y: 6 }
});

// --- ПЕПЕЛЬНАЯ АРЕНА (арена «Пепельной дуги»): выжженный камень в кольце скал, костры, обелиски ---
RPGPart('forgeArena', {
  name: 'ПЕПЕЛЬНАЯ АРЕНА', w: 14, h: 12,
  rows: [
    'ssssssssssssss',
    'ssssssssssssss',
    'ssGGGGGGGGGGss',
    'ssGGGGGGGGGGss',
    'ssGGGGGGGGGGss',
    'ssGGGGGGGGGGss',
    'ssGGGGGGGGGGss',
    'ssGGGGGGGGGGss',
    'ssGGGGGGGGGGss',
    'ssGGGGGGGGGGss',
    'ssssssssssssss',
    'ssssssssssssss'
  ],
  objects: (function () {
    const o = [];
    for (let x = 0; x < 14; x++) {
      o.push({ k: 'cliff', x: x, y: 11 });
      if (x < 4 || x > 9) o.push({ k: 'cliff', x: x, y: 10 });
    }
    for (let y = 0; y <= 9; y++) {
      if (y < 4 || y > 6) { o.push({ k: 'cliff', x: 0, y: y }); o.push({ k: 'cliff', x: 13, y: y }); }
    }
    for (let x = 0; x < 4; x++) o.push({ k: 'cliff', x: x, y: 0 });
    for (let x = 10; x < 14; x++) o.push({ k: 'cliff', x: x, y: 0 });
    o.push({ k: 'campfire', x: 2, y: 2 }, { k: 'campfire', x: 11, y: 8 }, { k: 'campfire', x: 2, y: 8 }, { k: 'campfire', x: 11, y: 2 });
    o.push({ k: 'pillar', x: 4, y: 3 }, { k: 'pillar', x: 9, y: 7 }, { k: 'colBroken', x: 4, y: 8 }, { k: 'colBroken', x: 9, y: 3 });
    o.push({ k: 'deadtree', x: 1, y: 5 }, { k: 'deadtree', x: 12, y: 5 });
    o.push({ k: 'pot', x: 5, y: 9 }, { k: 'pot', x: 8, y: 9 }, { k: 'barrel', x: 3, y: 5 }, { k: 'barrel', x: 10, y: 5 });
    o.push({ k: 'grassDry', x: 6, y: 2 }, { k: 'grassDry', x: 7, y: 9 }, { k: 'bushDry', x: 5, y: 4 }, { k: 'bushDry', x: 8, y: 4 });
    o.push({ k: 'pebble', x: 6, y: 8 }, { k: 'leaves', x: 7, y: 6 }, { k: 'chest', x: 12, y: 1 });
    return o;
  })(),
  spawns: [
    { t: 'demon', x: 4, y: 5, n: 1 }, { t: 'imp', x: 9, y: 6, n: 2 }, { t: 'cultist', x: 7, y: 2, n: 1 }
  ],
  boss: { t: 'flameDuke', x: 6, y: 6 }
});

// --- БОЛЬШОЕ ПШЕНИЧНОЕ ПОЛЕ (16x12): пашня «в ёлочку», рядки колосьев, пугало, стога, лужа ---
RPGPart('wheatField', {
  name: 'ПШЕНИЧНОЕ ПОЛЕ', w: 16, h: 12,
  rows: (function () {
    const r = [];
    for (let y = 0; y < 12; y++) {
      let s = '';
      for (let x = 0; x < 16; x++) s += (x === 0 || x === 15 || y === 0 || y === 11) ? 'g' : (((x + y) % 2 === 0) ? 'd' : 'g');
      r.push(s);
    }
    return r;
  })(),
  objects: (function () {
    const o = [];
    for (let y = 2; y <= 9; y += 2) for (let x = 2; x <= 13; x += 2) o.push({ k: 'wheat', x: x + (y % 4 === 0 ? 0 : 1), y: y });
    o.push({ k: 'scarecrow', x: 8, y: 5 });
    o.push({ k: 'haystack', x: 4, y: 3 }, { k: 'haystack', x: 12, y: 7 }, { k: 'haystack', x: 6, y: 9 });
    o.push({ k: 'puddle', x: 3, y: 8 }, { k: 'mud', x: 10, y: 4 }, { k: 'grassDry', x: 14, y: 2 }, { k: 'flowerB', x: 1, y: 10 });
    o.push({ k: 'tree', x: 0, y: 0 }, { k: 'tree', x: 15, y: 11 }, { k: 'bush', x: 15, y: 0 }, { k: 'clover', x: 1, y: 1 });
    return o;
  })(),
  spawns: [
    { t: 'ghoul', x: 4, y: 5, n: 2 }, { t: 'bat', x: 11, y: 2, n: 2 }, { t: 'imp', x: 8, y: 7, n: 2 }
  ]
});

// --- ПЛОДОВЫЙ САД (14x12): рядки яблонь по обе стороны тропы, цветы, куры под деревьями ---
RPGPart('orchard', {
  name: 'ПЛОДОВЫЙ САД', w: 14, h: 12,
  rows: (function () {
    const r = [];
    for (let y = 0; y < 12; y++) {
      let s = '';
      for (let x = 0; x < 14; x++) s += (x === 6 || x === 7) ? 'd' : 'g';
      r.push(s);
    }
    return r;
  })(),
  objects: (function () {
    const o = [];
    const cols = [2, 4, 9, 11], rws = [2, 5, 8];
    for (let j = 0; j < rws.length; j++) for (let i = 0; i < cols.length; i++) o.push({ k: 'appleTree', x: cols[i], y: rws[j] });
    o.push({ k: 'chicken', x: 3, y: 4 }, { k: 'chicken', x: 10, y: 7 });
    o.push({ k: 'bushBerry', x: 1, y: 6 }, { k: 'bush', x: 12, y: 4 }, { k: 'flowerB', x: 5, y: 3 }, { k: 'flower', x: 8, y: 6 });
    o.push({ k: 'clover', x: 3, y: 9 }, { k: 'grassTall', x: 10, y: 1 }, { k: 'pebble', x: 12, y: 9 }, { k: 'puddle', x: 1, y: 1 });
    o.push({ k: 'chest', x: 12, y: 10 }, { k: 'bushTall', x: 0, y: 10 }, { k: 'clover', x: 5, y: 10 });
    return o;
  })(),
  spawns: [
    { t: 'spider', x: 5, y: 6, n: 2 }, { t: 'bat', x: 10, y: 3, n: 2 }, { t: 'imp', x: 3, y: 9, n: 2 }
  ]
});

// --- ЗАХВАЧЕННАЯ ДЕРЕВНЯ (9 изб, разорённый загон, тела крестьян и скота у КАЖДОГО дома, НЕКРОМАНТ) ---
// 1–2 тела на дом (у дверей, на улице, в загоне), павшая живность — деревня читается мёртвой.
RPGPart('villageTaken', (function () {
  const v = PVillageBuild({ houses: 9, base: 'G', road: 'd', taken: true, dead: true, seed: 29 });
  return { name: 'ЗАХВАЧЕННАЯ ДЕРЕВНЯ', w: v.w, h: v.h, rows: v.rows, objects: v.objects, spawns: v.spawns };
})());






