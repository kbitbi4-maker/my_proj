/* ===================== «РОЛЕВАЯ»: КАРТА ВОЙНЫ ДВУХ КОРОЛЕВСТВ ===================== */
// Квадрат 512x512 тайлов: в него вписан эталон «Карта.jpeg» (регион, обведённый на «Карта — копия.jpeg»):
//   КОРОЛЕВСТВО МОРВАТ (наши — восток, охотничьи угодья: замок-столица и две деревни);
//   ЖЕЛЕЗНЫЙ ПРЕДЕЛ ТОРГАРДА (враг — горы и рудники: два города в стенах, деревни, гарнизон у ферм).
// Форма границ, леса, скалы, вода и пашня — из WAR_DATA (war_data.js, снято с эталона);
// дороги, города, деревни, поля, сады, загоны и гарнизоны расставлены по эталону (px эталона → тайлы).
// Наши защитники — красные (герои), вражеские — синие (blueSword / blueArcher, models/hero_enemy.js).
const WAR_N = 512;                                     // сторона карты в тайлах
// Граница королевств (px эталона): запад/юг линии — Торгард (враг), восток — Морват (наши)
const WAR_DIV = [[848,270],[843,300],[836,335],[830,370],[828,405],[832,440],[838,468],
                 [852,480],[870,487],[895,493],[915,497],[930,502]];
// Города, замок и деревни (px эталона)
const WAR_SITES = [
  { k: 'castle',  x: 853, y: 326 },                                             // наш замок (старт)
  { k: 'village', x: 878, y: 360, houses: 8, seed: 11, fields: 2, farm: true },
  { k: 'village', x: 852, y: 412, houses: 7, seed: 17, fields: 1, farm: true },
  { k: 'town',    x: 790, y: 300, w: 26, h: 22 },                               // город Торгарда (север)
  { k: 'town',    x: 837, y: 478, w: 26, h: 22 },                               // город Торгарда (юг)
  { k: 'village', x: 796, y: 538, houses: 9, seed: 23, fields: 3, farm: true, garrison: true },
  { k: 'village', x: 868, y: 520, houses: 8, seed: 29, fields: 2, farm: true },
  { k: 'village', x: 770, y: 606, houses: 7, seed: 31, fields: 1 },
  { k: 'village', x: 811, y: 356, houses: 6, seed: 37, fields: 0 },
  { k: 'village', x: 700, y: 545, houses: 6, seed: 41, fields: 1 }
];
// Дороги (px эталона): связки городов, деревень и перевалов через границу
const WAR_ROADS = [
  [[852,334],[856,344],[872,360],[880,382],[872,402],[860,414]],              // ворота замка → наши деревни
  [[852,334],[874,340],[896,344],[906,368],[900,396],[886,420],[872,436]],    // восточная дорога охотугодий
  [[860,414],[850,436],[842,458],[836,478],[838,498],[846,512]],              // к перевалу на юг (граница)
  [[846,512],[838,524],[820,532],[802,538]],                                  // перевал → вражеская деревня
  [[838,524],[858,522],[868,520]],                                            // → деревня в долине
  [[868,520],[888,528],[906,522],[918,514]],
  [[802,538],[796,560],[810,580],[792,596],[776,604]],                        // юг: к деревне у Bleak Crags
  [[802,538],[812,514],[822,498],[832,490],[836,487]],                        // деревня → ворота южного города
  [[836,487],[830,478],[820,462],[800,452],[786,436],[776,412],[766,388]],    // южный город → перекрёсток в горах
  [[766,388],[786,376],[804,366],[811,356],[806,340],[798,326],[790,309]],    // к горной деревне и северному городу
  [[790,309],[780,300],[770,292]],                                            // ворота северного города → к границе
  [[700,545],[718,556],[740,566],[762,586],[776,604]],                        // западная деревня → южная
  [[700,545],[712,520],[724,500],[738,480],[756,462],[772,446]]               // западная деревня → в горы
];
// Патрули Торгарда на дорогах: [px, py, мечники, лучники]
const WAR_PATROLS = [
  [760, 372, 2, 1], [790, 452, 2, 1], [820, 500, 1, 2], [838, 524, 2, 1],
  [772, 580, 2, 1], [700, 528, 1, 2], [810, 345, 2, 1], [878, 520, 0, 2]
];

function warPx(px, py) {
  return { x: (px - WAR_DATA.px0) * WAR_DATA.k, y: (py - WAR_DATA.py0) * WAR_DATA.k };
}
// Точка внутри границы двух королевств (полигон обвода эталона)
function warInPoly(poly, px, py) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
    if (((yi > py) !== (yj > py)) && (px < (xj - xi) * (py - yi) / (yj - yi) + xi)) inside = !inside;
  }
  return inside;
}
// Сторона границы королевств: луч на запад пересекает разделительную линию нечётно раз → восток (Морват)
function warEast(px, py) {
  let n = 0;
  for (let i = 1; i < WAR_DIV.length; i++) {
    const a = WAR_DIV[i - 1], b = WAR_DIV[i];
    if ((a[1] > py) === (b[1] > py)) continue;
    if (a[0] + (b[0] - a[0]) * (py - a[1]) / (b[1] - a[1]) < px) n++;
  }
  return (n & 1) === 1;
}

// ---- Дорога: полилиния в 3 тайла шириной (через воду — каменная гать) ----
function warRoadPut(m, occ, pts) {
  for (let i = 1; i < pts.length; i++) {
    const a = warPx(pts[i - 1][0], pts[i - 1][1]), b = warPx(pts[i][0], pts[i][1]);
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y)));
    for (let k = 0; k <= n; k++) {
      const t = k / n, cx = Math.round(a.x + (b.x - a.x) * t), cy = Math.round(a.y + (b.y - a.y) * t);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (dx && dy) continue;
        const x = cx + dx, y = cy + dy;
        if (!mapIn(m, x, y)) continue;
        m.tiles[y][x] = m.tiles[y][x] === 'water' ? 'cobble' : 'dirt';
        occ[y * m.w + x] = 1;
      }
    }
  }
}

// ---- Город в стенах: стена в 5 ростов героя (RPG_WALL_H[4]), ворота 2 тайла в ближней стене, внутри пусто ----
function warTown(m, occ, cx, cy, w, h) {
  const x0 = Math.round(cx - w / 2), y0 = Math.round(cy - h / 2), x1 = x0 + w - 1, y1 = y0 + h - 1;
  const gx = Math.round((x0 + x1) / 2) - 1, HW = 5;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    if (!mapIn(m, x, y)) continue;
    m.tiles[y][x] = 'cobble';
    occ[y * m.w + x] = 1;
    if (!(x === x0 || x === x1 || y === y0 || y === y1)) continue;
    const gate = (y === y1 && (x === gx || x === gx + 1));
    m.objects.push({ k: gate ? 'gate' : 'wall', x: x, y: y, h: HW });
  }
  return { gx: gx, gy: y1 };
}

// ---- Наш замок: стены ×4, угловые башни ×5, донжон с каменной крышей, двор-брусчатка ----
function warCastle(m, occ, cx, cy) {
  const w = 22, h = 18;
  const x0 = Math.round(cx - w / 2), y0 = Math.round(cy - h / 2), x1 = x0 + w - 1, y1 = y0 + h - 1;
  const gx = Math.round((x0 + x1) / 2) - 1;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    if (!mapIn(m, x, y)) continue;
    m.tiles[y][x] = 'cobble';
    occ[y * m.w + x] = 1;
    if (!(x === x0 || x === x1 || y === y0 || y === y1)) continue;
    const gate = (y === y1 && (x === gx || x === gx + 1));
    m.objects.push({ k: gate ? 'gate' : 'wall', x: x, y: y, h: 4 });
  }
  [[x0, y0], [x1, y0], [x0, y1], [x1, y1]].forEach(function (c) {
    m.objects.push({ k: 'wallPost', x: c[0], y: c[1], h: 5 });
  });
  PCottage(m.objects, x0 + 6, y0 + 4, 9, 7, 4, 'roofStone', 'roofStonePeak', { chest: true, shelf: true });
  m.objects.push({ k: 'campfire', x: x0 + 15, y: y0 + 13 }, { k: 'barrel', x: x0 + 4, y: y0 + 12 },
                 { k: 'barrel', x: x0 + 17, y: y0 + 11 }, { k: 'chest', x: x0 + 17, y: y0 + 7 });
  return { x0: x0, y0: y0, sx: x0 + 8, sy: y0 + 13 };
}

// ---- Пшеничное поле: вспаханная земля (dirt) рядами и снопы пшеницы, пугало в центре ----
function warField(m, occ, x0, y0, w, h) {
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const tx = x0 + x, ty = y0 + y;
    if (!mapIn(m, tx, ty)) continue;
    m.tiles[ty][tx] = 'dirt';
    occ[ty * m.w + tx] = 1;
    const border = (x === 0 || y === 0 || x === w - 1 || y === h - 1);
    if (!border && ((x + y) % 2 === 0)) m.objects.push({ k: 'wheat', x: tx, y: ty });
  }
  if (mapIn(m, x0 + (w >> 1), y0 + (h >> 1))) m.objects.push({ k: 'scarecrow', x: x0 + (w >> 1), y: y0 + (h >> 1) });
}
// ---- Плодовый сад: яблони сеткой на траве, дорожка по центру ----
function warOrchard(m, occ, x0, y0, w, h) {
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const tx = x0 + x, ty = y0 + y;
    if (!mapIn(m, tx, ty)) continue;
    m.tiles[ty][tx] = 'grass';
    occ[ty * m.w + tx] = 1;
    if (x === (w >> 1) || y === (h >> 1)) continue;
    if (x % 3 === 1 && y % 3 === 1) m.objects.push({ k: 'appleTree', x: tx, y: ty });
  }
}
// ---- Загон со скотиной: плетень по периметру, грязь, свиньи или куры ----
function warPen(m, occ, x0, y0, w, h, kind) {
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const tx = x0 + x, ty = y0 + y;
    if (!mapIn(m, tx, ty)) continue;
    m.tiles[ty][tx] = 'grass';
    occ[ty * m.w + tx] = 1;
    const edge = (x === 0 || x === w - 1 || y === 0 || y === h - 1);
    if (edge) {
      if (!(y === h - 1 && x === (w >> 1))) m.objects.push({ k: 'fence', x: tx, y: ty });
      continue;
    }
    if (kind === 'pig') {
      if ((x + y) % 2 === 0) m.objects.push({ k: 'mud', x: tx, y: ty });
      if (x === 2 && y === 2) m.objects.push({ k: 'pig', x: tx, y: ty });
      if (x === w - 3 && y === h - 2) m.objects.push({ k: 'pig', x: tx, y: ty });
    } else {
      if (x === 2 && y === 1) m.objects.push({ k: 'chicken', x: tx, y: ty });
      if (x === w - 3 && y === 2) m.objects.push({ k: 'chicken', x: tx, y: ty });
      if (x === 2 && y === h - 2) m.objects.push({ k: 'chicken', x: tx, y: ty });
      if (x === w - 2 && y === h - 1) m.objects.push({ k: 'pot', x: tx, y: ty });
    }
  }
}

// ---- Деревня: избы с соломенными крышами (PVillageBuild), вокруг — поля, сад, загоны ----
function warVillage(m, occ, s) {
  const p = warPx(s.x, s.y);
  const v = PVillageBuild({ houses: s.houses || 8, base: 'g', road: 'd', seed: s.seed || 5 });
  const ox = Math.round(p.x - v.w / 2), oy = Math.round(p.y - v.h / 2);
  for (let y = 0; y < v.h; y++) for (let x = 0; x < v.w; x++) {
    if (!mapIn(m, ox + x, oy + y)) continue;
    m.tiles[oy + y][ox + x] = TILE_LEGEND[v.rows[y][x]] || 'grass';
    occ[(oy + y) * m.w + ox + x] = 1;
  }
  v.objects.forEach(function (o) {
    if (!mapIn(m, ox + o.x, oy + o.y)) return;
    const ob = { k: o.k, x: ox + o.x, y: oy + o.y };
    if (o.h) ob.h = o.h;
    if (o.lay) ob.lay = o.lay;
    if (o.f) ob.f = 1;
    m.objects.push(ob);
  });
  const nf = s.fields || 0;
  for (let i = 0; i < nf; i++) {                                  // поля вокруг деревни
    const fw = 10, fh = 7;
    const fx = i === 0 ? ox - fw - 2 : (i === 1 ? ox + v.w + 2 : ox + 6 + (i - 2) * (fw + 3));
    const fy = i === 0 ? oy + 3 : (i === 1 ? oy + 3 : oy + v.h + 3);
    warField(m, occ, fx, fy, fw, fh);
  }
  if (s.farm) {                                                   // сад, свинарник, курятник
    warOrchard(m, occ, ox + v.w + 2, oy + 13, 9, 7);
    warPen(m, occ, ox - 10, oy + 13, 7, 5, 'pig');
    warPen(m, occ, ox - 10, oy + 20, 6, 4, 'chicken');
  }
  if (s.garrison) {
    warGarrison(m, occ, ox + v.w + 3, oy + 1);
    m.spawns.push({ t: 'warArcher', x: ox + 8, y: oy - 3, n: 2 }, { t: 'warSword', x: ox + v.w - 8, y: oy + v.h + 2, n: 2 },
                  { t: 'warSword', x: ox - 8, y: oy + 9, n: 2 }, { t: 'warArcher', x: ox + v.w + 5, y: oy + 19, n: 2 },
                  { t: 'warSword', x: ox + 20, y: oy + 15, n: 2 });
  }
  return { ox: ox, oy: oy, w: v.w, h: v.h };
}

// ---- Гарнизон: лагерь у деревни (частокол с проходом, караульня, башня, костёр), мечники и лучники Торгарда ----
function warGarrison(m, occ, gx, gy) {
  const w = 13, h = 9;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const tx = gx + x, ty = gy + y;
    if (!mapIn(m, tx, ty)) continue;
    m.tiles[ty][tx] = 'cobble';
    occ[ty * m.w + tx] = 1;
    const edge = (x === 0 || x === w - 1 || y === 0 || y === h - 1);
    if (!edge) continue;
    if (y === h - 1 && (x === 5 || x === 6)) continue;            // проход в лагерь
    m.objects.push({ k: 'fence', x: tx, y: ty });
  }
  PCottage(m.objects, gx + 2, gy + 2, 8, 6, 3, 'roofStraw', 'roofStrawPeak', { chest: true, shelf: true });
  m.objects.push({ k: 'colTall', x: gx + 11, y: gy + 1, h: 3 });
  m.objects.push({ k: 'campfire', x: gx + 10, y: gy + 6 }, { k: 'barrel', x: gx + 9, y: gy + 5 },
                 { k: 'barrel', x: gx + 11, y: gy + 7 }, { k: 'chest', x: gx + 11, y: gy + 4 });
  m.spawns.push({ t: 'warSword', x: gx + 8, y: gy + 8, n: 2 }, { t: 'warArcher', x: gx + 11, y: gy + 5, n: 2 });
}

// ---- ПЛАН КАРТЫ (считается ОДИН РАЗ): владение, рельеф, дороги, замок, города, деревни,
// поля, лес, спавны. Тайлы плана — эталон (с дорогами/постройками), объекты — по чанкам 32x32.
let WAR_PLAN = null;
function warPlan() {
  if (WAR_PLAN) return WAR_PLAN;
  const W = WAR_N, H = WAR_N, seed = 51;
  const poly = WAR_DATA.outline, ter = WAR_DATA.terrain;
  const cellN = ter.length, per = W / cellN;                     // 8 тайлов на клетку растра (64x64)
  const chCls = { G: 1, D: 2, r: 3, s: 4, '~': 5 };              // 1 пашня · 2 лес · 3 охотугодья · 4 скалы · 5 вода
  // 1) маска: владение (0 вне · 1 Торгард · 2 Морват) и класс рельефа
  const own = new Uint8Array(W * H), cls = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) {
    const row = ter[Math.min(cellN - 1, Math.floor(y / per))];
    for (let x = 0; x < W; x++) {
      const ch = row.charAt(Math.min(cellN - 1, Math.floor(x / per)));
      const c = chCls[ch] || 0, i = y * W + x;
      const px = WAR_DATA.px0 + x / WAR_DATA.k, py = WAR_DATA.py0 + y / WAR_DATA.k;
      if (!warInPoly(poly, px, py)) { if (c === 5) cls[i] = 5; continue; }   // вне обвода — закрытые горы (и вода эталона)
      own[i] = warEast(px, py) ? 2 : 1;
      cls[i] = c || 1;                                            // внутри обвода пустых клеток нет
    }
  }
  // 2) рельеф: классы → тайлы (вне королевств — непроходимые скалы), у воды — отмель
  const pt = { w: W, h: H, tiles: [], objects: [], spawns: [] };  // план: тайлы + объекты + спавны
  for (let y = 0; y < H; y++) {
    const row = new Array(W);
    for (let x = 0; x < W; x++) {
      const c = cls[y * W + x];
      row[x] = c === 1 ? 'grass' : (c === 2 || c === 3 ? 'darkgrass' : (c === 4 ? 'stone' : (c === 5 ? 'water' : 'rock')));
    }
    pt.tiles.push(row);
  }
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const i = y * W + x;
    if (cls[i] !== 5) continue;
    if (cls[i - 1] !== 5 || cls[i + 1] !== 5 || cls[i - W] !== 5 || cls[i + W] !== 5) pt.tiles[y][x] = 'shallow';
  }
  // 3) дороги, замок, города, деревни (поля, сады, загоны, гарнизон — внутри деревень)
  const occ = new Uint8Array(W * H);
  for (let i = 0; i < WAR_ROADS.length; i++) warRoadPut(pt, occ, WAR_ROADS[i]);
  let start = { x: 8, y: 8 };
  for (let i = 0; i < WAR_SITES.length; i++) {
    const s = WAR_SITES[i], p = warPx(s.x, s.y);
    if (s.k === 'castle') { const c = warCastle(pt, occ, p.x, p.y); start = { x: c.sx, y: c.sy }; }
    else if (s.k === 'town') warTown(pt, occ, p.x, p.y, s.w || 26, s.h || 22);
    else warVillage(pt, occ, s);
  }
  // 4) вокруг дорог и построек — свободная полоса (проходы, дворы, поля): скалы и лес туда не ставим
  const clear = new Uint8Array(W * H);
  for (let y = 2; y < H - 2; y++) for (let x = 2; x < W - 2; x++) {
    if (!occ[y * W + x]) continue;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) clear[(y + dy) * W + x + dx] = 1;
  }
  // 5) рудные кряжи внутри королевств: каменные месы. Скалы-объекты — только на кромке
  // (rock рядом с проходимым тайлом, см. warCliffRim): глубину массива рисует канва чанка (mapChunkRow)
  const mesa = new Uint8Array(W * H);
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const i = y * W + x;
    if (cls[i] !== 4 || occ[i] || clear[i] || mesa[i]) continue;
    if (rpgHash(x, y, seed + 21) <= 0.93) continue;
    pt.objects.push({ k: rpgHash(x, y, seed + 33) > 0.5 ? 'cliffMesaTop' : 'cliffMesa', x: x, y: y });
    for (let dy = -3; dy <= 3; dy++) for (let dx = -5; dx <= 5; dx++) {
      const mx = x + dx, my = y + dy;
      if (mx > 0 && my > 0 && mx < W - 1 && my < H - 1) mesa[my * W + mx] = 1;
    }
  }
  // 6) леса: охотугодья и чащи — рощами, поля — редкими группами (без цветов, кустов и грибов)
  const treeCnt = new Int32Array(64), terrCnt = new Int32Array(64);
  const blockOf = function (x, y) { return Math.floor(y / 100) * 8 + Math.floor(x / 100); };
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const i = y * W + x, c = cls[i];
    if (c) terrCnt[blockOf(x, y)]++;
    if (!c || c === 4 || c === 5 || occ[i] || clear[i] || mesa[i]) continue;
    const h = rpgHash(x, y, seed + 31), cl = rpgHash(Math.floor(x / 6), Math.floor(y / 6), seed + 37);
    let k = null;
    if (c === 3 && cl > 0.33 && h > 0.5) k = h > 0.8 ? 'tree' : 'pine';
    else if (c === 2 && cl > 0.45 && h > 0.58) k = 'pine';
    else if (c === 1 && cl > 0.9 && h > 0.72) k = 'tree';
    if (!k) continue;
    pt.objects.push({ k: k, x: x, y: y });
    treeCnt[blockOf(x, y)]++;
  }
  // правило: в каждом квадрате 100x100 тайлов земель королевств — не меньше 4 деревьев группой
  for (let by = 0; by < H; by += 100) for (let bx = 0; bx < W; bx += 100) {
    const bi = blockOf(bx + 1, by + 1);
    if (terrCnt[bi] < 40 || treeCnt[bi] >= 4) continue;
    for (let k = 0; k < 60 && treeCnt[bi] < 4; k++) {
      const tx = bx + 4 + Math.floor(rpgHash(bx + k, by, seed + 71) * 92);
      const ty = by + 4 + Math.floor(rpgHash(k, by + 3, seed + 73) * 92);
      const i = ty * W + tx;
      if (!cls[i] || cls[i] === 4 || cls[i] === 5 || occ[i] || clear[i] || mesa[i]) continue;
      if (!tileWalk(pt.tiles[ty][tx])) continue;
      pt.objects.push({ k: k % 2 ? 'pine' : 'tree', x: tx, y: ty });
      treeCnt[bi]++;
    }
  }
  // 7) спавны: патрули Торгарда на дорогах и звери в лесах (клетки под объектами — busy)
  for (let i = 0; i < WAR_PATROLS.length; i++) {
    const p = warPx(WAR_PATROLS[i][0], WAR_PATROLS[i][1]);
    if (WAR_PATROLS[i][2]) pt.spawns.push({ t: 'warSword', x: Math.round(p.x), y: Math.round(p.y), n: WAR_PATROLS[i][2] });
    if (WAR_PATROLS[i][3]) pt.spawns.push({ t: 'warArcher', x: Math.round(p.x) + 1, y: Math.round(p.y) + 1, n: WAR_PATROLS[i][3] });
  }
  const busy = new Uint8Array(W * H);
  for (let i = 0; i < pt.objects.length; i++) {
    const o = pt.objects[i], def = RPG_PROPS[o.k];
    if (def && def.block) {
      const hw = def.block.w / 2, hh = def.block.h / 2;
      for (let ty = Math.round(o.y - hh) - 1; ty <= Math.round(o.y + hh) + 1; ty++)
        for (let tx = Math.round(o.x - hw) - 1; tx <= Math.round(o.x + hw) + 1; tx++)
          if (tx >= 0 && ty >= 0 && tx < W && ty < H) busy[ty * W + tx] = 1;
    }
    const ox = Math.round(o.x), oy = Math.round(o.y);
    if (ox >= 0 && oy >= 0 && ox < W && oy < H) busy[oy * W + ox] = 1;
  }
  let wild = 0;
  for (let k = 0; k < 900 && wild < 12; k++) {
    const x = 20 + Math.floor(rpgHash(k, 1, seed + 91) * (W - 40)), y = 20 + Math.floor(rpgHash(k, 2, seed + 93) * (H - 40));
    const i = y * W + x;
    if (!cls[i] || cls[i] === 4 || cls[i] === 5 || occ[i] || own[i] === 2) continue;   // нечисть — в лесах Торгарда
    if (!tileWalk(pt.tiles[y][x]) || busy[i]) continue;
    pt.spawns.push({ t: rpgHash(k, 3, seed + 95) > 0.5 ? 'spider' : 'bat', x: x, y: y,
                    n: 1 + (rpgHash(k, 4, seed + 97) > 0.6 ? 1 : 0) });
    wild++;
  }
  // 8) объекты — по чанкам 32x32 (формат v3): компактные массивы [k, x, y, h?, lay?, f?]
  const N = MAP_DCHUNK, objCh = {};
  for (let i = 0; i < pt.objects.length; i++) {
    const o = pt.objects[i];
    const key = mapChunkKey(Math.floor(Math.round(o.x) / N), Math.floor(Math.round(o.y) / N));
    (objCh[key] || (objCh[key] = [])).push(mapObjPack(o));
  }
  WAR_PLAN = { W: W, H: H, seed: seed, tiles: pt.tiles, objCh: objCh, spawns: pt.spawns, start: start };
  return WAR_PLAN;
}

// ---- ЧАНКИ КАРТЫ ВОЙНЫ (формат v3: тайлы 32x32 в RLE + объекты чанка) ----
// Тайлы чанка (cx,cy) -> RLE-строка легенды TILE_LEGEND (рельеф из растра WAR_DATA.terrain: 1 клетка = 8 тайлов,
// дороги/постройки — из плана); '' — чанк пустой (сплошной void)
function warChunkTiles(cx, cy) {
  const p = warPlan(), N = MAP_DCHUNK, W = p.W, H = p.H;
  let any = false, prev = '', run = 0, rle = '';
  for (let j = 0; j < N; j++) {
    const y = cy * N + j, row = y < H ? p.tiles[y] : null;
    for (let i = 0; i < N; i++) {
      const x = cx * N + i;
      const tid = (row && x < W) ? row[x] : 'void';
      if (tid !== 'void') any = true;
      const ch = TILE_CHAR[tid] || '.';
      if (ch === prev) { run++; continue; }
      if (run) rle += prev + (run > 1 ? run : '');
      prev = ch; run = 1;
    }
  }
  if (run) rle += prev + (run > 1 ? run : '');
  return any ? rle : '';
}
// Кромочные скалы чанка: только rock-тайлы, касающиеся проходимого тайла (4 стороны).
// Глубину каменного массива рисует канва чанка (mapChunkRow -> drawRockPeak), а не спрайты-объекты.
function warCliffRim(cx, cy) {
  const p = warPlan(), N = MAP_DCHUNK, W = p.W, H = p.H, T = p.tiles, out = [];
  const walk = function (x, y) { return x >= 0 && y >= 0 && x < W && y < H && tileWalk(T[y][x]); };
  for (let j = 0; j < N; j++) {
    const y = cy * N + j;
    if (y >= H) break;
    for (let i = 0; i < N; i++) {
      const x = cx * N + i;
      if (x >= W) break;
      if (T[y][x] !== 'rock') continue;
      if (!(walk(x - 1, y) || walk(x + 1, y) || walk(x, y - 1) || walk(x, y + 1))) continue;
      const h = rpgHash(x, y, p.seed + 21);
      out.push([h > 0.84 ? 'cliffTall' : (h > 0.62 ? 'cliff' : (h > 0.36 ? 'cliffS' : 'cliffHuge')), x, y]);
    }
  }
  return out;
}
// Объекты чанка: посадки/постройки/поля/месы из плана + кромочные скалы
function warChunkObjs(cx, cy) {
  const p = warPlan(), out = [];
  const list = p.objCh[mapChunkKey(cx, cy)];
  if (list) for (let i = 0; i < list.length; i++) out.push(list[i]);
  const rim = warCliffRim(cx, cy);
  for (let i = 0; i < rim.length; i++) out.push(rim[i]);
  return out;
}

// ---- СБОРКА КАРТЫ ВОЙНЫ (фасад: сплошная карта из плана и чанков — для игры, тестов и редактора) ----
function buildWarMap() {
  const p = warPlan(), N = MAP_DCHUNK, W = p.W, H = p.H;
  const m = mapNew(W, H);
  m.name = 'ВОЙНА ДВУХ КОРОЛЕВСТВ';
  m.exitKind = 'cliff';
  m.gen = 'war'; m.seed = p.seed;
  const cw = Math.ceil(W / N), ch = Math.ceil(H / N);
  for (let cy = 0; cy < ch; cy++) for (let cx = 0; cx < cw; cx++) {
    const s = mapRunDec(warChunkTiles(cx, cy));                 // тайлы чанка — как в формате v3
    for (let j = 0; j < N; j++) {
      const y = cy * N + j;
      if (y >= H) break;
      const row = m.tiles[y];
      for (let i = 0; i < N; i++) {
        const x = cx * N + i;
        if (x >= W) break;
        row[x] = TILE_LEGEND[s.charAt(j * N + i)] || 'void';
      }
    }
    const objs = warChunkObjs(cx, cy);
    for (let i = 0; i < objs.length; i++) mapObjUnpack(objs[i], m);
  }
  for (let i = 0; i < p.spawns.length; i++) {
    const s = p.spawns[i];
    m.spawns.push({ t: s.t, x: s.x, y: s.y, n: s.n || 1 });
  }
  m.start = { x: p.start.x, y: p.start.y };
  mapRebuild(m);
  return m;
}
