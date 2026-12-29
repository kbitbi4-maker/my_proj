/* ===================== «РОЛЕВАЯ»: РЕДАКТОР ЗДАНИЙ (псевдо-3D постройки) ===================== */
// Отдельный режим (rg.state === 'build', клавиша B на титуле / кнопка «ЗДАНИЯ» в редакторе уровней):
// строит дома, залы и крепости из элементов-объёмов: стены (высота ×1..×4 — до 176 px, в такой зал
// входит даже босс), окна, дверные проёмы 2 тайла (просвет 152 px), арки, крыши (дерево/солома/камень —
// ложатся НА ВЕРХ стен и НЕ заменяют их), колонны, мебель (кровать/стол/стул/ковёр), декор на стенах
// (картина/витраж/чучело/доспех/оружие) и монстры внутри. Тянем прямоугольник мышью/пальцем —
// получаем стену, окно, ряд крыш или сразу КОМНАТУ/ДОМ/ЗАЛ (стены + окна + дверь 2 тайла + пол + крыша).
// ПКМ — стереть, Z — отмена, WASD/стрелки или кнопки-стрелки — камера, сохраняется та же карта.
const bd = {
  tool: 'room', floor: 0, hgt: RPG_WALL_MIN, roofMat: 0, mon: 'skeleton', camX: 0, camY: 0, camInit: false,
  hover: null, drag: null, msg: '', msgT: 0, undo: [], pc: true
};
const BD_TOOLS = [
  ['room', 'КОМН.'], ['house', 'ДОМ'], ['hall', 'ЗАЛ'], ['wall', 'СТЕНА'], ['tall', 'ВЫС.СТ.'],
  ['win', 'ОКНО'], ['door', 'ДВЕРЬ 2т.'], ['arch', 'АРКА'], ['roof', 'КРЫША'], ['roofp', 'КОНЁК'],
  ['col', 'КОЛОН.'], ['colb', 'ОБЛОМ.'], ['floor', 'ПОЛ'], ['erase', 'СТЕРЕТЬ'],
  ['bed', 'КРОВАТЬ'], ['table', 'СТОЛ'], ['chair', 'СТУЛ'], ['carpet', 'КОВЁР'], ['mon', 'МОНСТР'],
  ['pic', 'КАРТИНА'], ['awn', 'ВИТРАЖ'], ['hd', 'ЧУЧЕЛО'], ['arm', 'ДОСПЕХ'], ['wpn', 'ОРУЖИЕ']
];
const BD_PROP = {
  wall: 'wall', tall: 'wallTall', win: 'wallWindow', door: 'door', arch: 'arch',
  col: 'colTall', colb: 'colBroken',
  bed: 'bed', table: 'table', chair: 'chair', carpet: 'carpet',
  pic: 'decorPicture', awn: 'decorWindow', hd: 'decorTrophy', arm: 'decorArmor', wpn: 'decorWeapons'
};
// Крыши по материалам: [кровля, кровля с коньком]
const BD_ROOFS = [['roof', 'roofPeak'], ['roofStraw', 'roofStrawPeak'], ['roofStone', 'roofStonePeak']];
const BD_ROOF_NAMES = ['ДЕР', 'СОЛ', 'КАМ'];
const BD_FLOORS = ['stone', 'cobble', 'dirt', 'grass'];
const BD_FLOOR_NAMES = ['КАМЕНЬ', 'БРУСЧАТКА', 'ТРОПА', 'ТРАВА'];
function bdRoofTools() { return BD_ROOFS[clamp(bd.roofMat | 0, 0, BD_ROOFS.length - 1)]; }

function builderEnter() {
  if (!rg.map) rg.map = defaultMap();
  rg.state = 'build';
  rg.menu = '';
  bd.camInit = false; bd.drag = null; bd.undo = [];
  bd.pc = edIsPc();
  mapResetProps(rg.map);
  mapRebuild(rg.map);
  bd.msg = 'ТЯНИТЕ ПРЯМОУГОЛЬНИК · ВЫСОТА СТЕН ×3..×4 (144/176 px — не ниже 2 ростов героя) · КРЫША ЛОЖИТСЯ НА СТЕНЫ · ПКМ — стереть · Z — отмена';
  bd.msgT = 6;
}
// Экранные координаты -> тайл под курсором (камера + отдаление RPG_ZOOM, как в игре)
function bdTileAt(mx, my) {
  const w = rpgScreenToWorld(mx, my, bd.camX, bd.camY);
  const t = isoToTile(w.x, w.y);
  return { x: Math.round(t.x), y: Math.round(t.y) };
}
function builderStep(dt) {
  const k = rg.keys, sp = 1100 * dt;
  let dx = 0, dy = 0;
  if (k['KeyA'] || k['ArrowLeft']) dx -= 1;
  if (k['KeyD'] || k['ArrowRight']) dx += 1;
  if (k['KeyW'] || k['ArrowUp']) dy -= 1;
  if (k['KeyS'] || k['ArrowDown']) dy += 1;
  if (dx || dy) { bd.camX += dx * sp; bd.camY += dy * sp; }
  const map = rg.map;
  if (map) {                                  // не уезжаем далеко за пределы карты
    const lim = (map.w + map.h) * (TW / 2);
    bd.camX = clamp(bd.camX, -lim, lim);
    bd.camY = clamp(bd.camY, -lim / 2, lim);
    const ct = isoToTile(bd.camX, bd.camY);   // v3-карта: поток чанков вокруг камеры (окно 3x3 + LRU)
    mapEnsureAround(map, ct.x, ct.y);
  }
  if (!bd.camInit && map) { bd.camX = entSX(map.start); bd.camY = entSY(map.start) - 80; bd.camInit = true; }
  bd.hover = bdTileAt(rg.mouse.x, rg.mouse.y);
  if (bd.msgT > 0) bd.msgT -= dt;
}
// ---- Правка карты: объекты и тайлы ----
// Слот объекта в клетке: 'w' — стены/окна/двери/колонны, 'r' — крыша, 'd' — декор на стене,
// 'f' — прочее (мебель, бочки, костры…). В одной клетке могут жить стена + декор + крыша + мебель.
function bdSlotOf(k) {
  const d = RPG_PROPS[k];
  if (!d) return 'f';
  if (d.decor) return 'd';
  if (d.roof) return 'r';
  if (d.wall) return 'w';
  return 'f';
}
function bdPropAt(map, x, y, slot) {
  for (let i = 0; i < map.objects.length; i++) {
    const o = map.objects[i];
    if (o.dead || Math.round(o.x) !== x || Math.round(o.y) !== y) continue;
    if (!slot || bdSlotOf(o.k) === slot) return o;
  }
  return null;
}
// Поставить объект: крыша НЕ стирает стену (кладётся на её верх), декор живёт на стене,
// мебель — под крышей; стена же занимает клетку целиком (вытесняет мебель).
function bdPut(map, k, x, y, h) {
  if (!mapIn(map, x, y)) return;
  const slot = bdSlotOf(k);
  const def = RPG_PROPS[k] || {};
  let lvl = clamp(Math.max(((h == null ? bd.hgt : h) | 0) || RPG_WALL_MIN, RPG_WALL_MIN), 1, 4);
  if (def.roof) {                                   // крыша садится на высоту стены в этой клетке
    const w = bdPropAt(map, x, y, 'w');
    if (w) lvl = clamp(Math.max((w.h | 0) || RPG_WALL_MIN, RPG_WALL_MIN), 1, 4);
  }
  for (let i = map.objects.length - 1; i >= 0; i--) {
    const o = map.objects[i];
    if (Math.round(o.x) !== x || Math.round(o.y) !== y) continue;
    const s2 = bdSlotOf(o.k);
    if (s2 === slot || (slot === 'w' && s2 === 'f')) map.objects.splice(i, 1);
  }
  if (!k) return;
  const o = { k: k, x: x, y: y };
  if (lvl >= RPG_WALL_MIN && (def.hgtLvl || def.roof)) o.h = lvl;   // уровень высоты (стены/колонны/крыши)
  map.objects.push(o);
}
function builderSnapshot() {
  try {
    bd.undo.push(mapEditSnap(rg.map));                 // v3: дельта-слой + списки объектов (без JSON всей карты)
    if (bd.undo.length > 24) bd.undo.shift();
  } catch (e) { /* нет памяти на снимок */ }
}
function builderUndo() {
  const s = bd.undo.pop();
  if (!s) { bd.msg = 'ОТМЕНЯТЬ НЕЧЕГО'; bd.msgT = 1.6; return; }
  if (mapEditUndo(rg.map, s)) { bd.msg = 'ОТМЕНЕНО'; bd.msgT = 1.4; rsfx.ui(); }
  else { bd.msg = 'ОТМЕНА НЕДОСТУПНА'; bd.msgT = 1.6; }
}
// ДВУСКАТНАЯ КРЫША над прямоугольником (x0..x1, y0..y1): конёк-гребень по всей длине крыши (ряд по центру,
// вдоль оси X), скаты — в обе стороны от конька (mapRoofSlope/mapRoofPeak), торцы крыши — фронтоны.
// Плиты ложатся и на клетки стен (слот 'r' не стирает стены) и берут их высоту; крайние ряды скатов
// автоматически получают свес-фартук (propModelId → def.eave).
function bdRoofRect(map, x0, y0, x1, y1, h) {
  const rk = bdRoofTools();
  const two = (y1 - y0) >= 1, midY = y0 + ((y1 - y0) >> 1);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) bdPut(map, (two && y === midY) ? rk[1] : rk[0], x, y, h);
}
// Комната/дом/зал по прямоугольнику: пол, периметр стен на текущей высоте (bd.hgt), окна, ДВЕРЬ 2 тайла
// в ближней стене, колонны с ковром (зал) и КРЫША на той же высоте (дом/зал). Крыша не стирает стены.
function bdRoom(map, x0, y0, x1, y1, kind, floorTile) {
  const h = clamp(Math.max(bd.hgt | 0 || RPG_WALL_MIN, RPG_WALL_MIN), 1, 4);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {   // пол и чистка внутренностей
    if (!mapIn(map, x, y)) continue;
    if (x === x0 || x === x1 || y === y0 || y === y1) continue;
    mapSet(map, x, y, floorTile);
    for (let i = map.objects.length - 1; i >= 0; i--) {
      const o = map.objects[i];
      if (Math.round(o.x) === x && Math.round(o.y) === y) map.objects.splice(i, 1);
    }
  }
  const wide = (x1 - x0) >= 4;                        // хватает ли места на дверь в 2 тайла
  const doorX = Math.round((x0 + x1) / 2) - (wide ? 1 : 0);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {   // периметр
    if (!mapIn(map, x, y)) continue;
    if (!(x === x0 || x === x1 || y === y0 || y === y1)) continue;
    const front = y === y1 && x > x0 && x < x1;      // ближняя к камере стена — с дверным проёмом
    const back = y === y0 && x > x0 && x < x1;
    const side = (x === x0 || x === x1) && y > y0 && y < y1;
    let k = 'wall';
    if (front && (x === doorX || (wide && x === doorX + 1))) k = 'door';
    else if ((front || back) && (x - x0) % 3 === 2) k = 'wallWindow';
    else if (side && (y - y0) % 3 === 2) k = 'wallWindow';
    bdPut(map, k, x, y, h);
  }
  if (kind === 'hall') {                            // зал: колонны внутри с шагом 3 и ковёр в центре
    for (let y = y0 + 2; y <= y1 - 2; y += 3) for (let x = x0 + 2; x <= x1 - 2; x += 3) {
      if (!bdPropAt(map, x, y, 'w')) bdPut(map, 'colTall', x, y, h);
    }
    const cx0 = Math.round((x0 + x1) / 2), cy0 = Math.round((y0 + y1) / 2);
    for (let x = Math.max(x0 + 1, cx0 - 1); x <= Math.min(x1 - 1, cx0 + 1); x++) bdPut(map, 'carpet', x, cy0, h);
  }
  if (kind === 'house' || kind === 'hall') {        // двускатная крыша на ТОЙ ЖЕ высоте, что стены (свес над стенами)
    bdRoofRect(map, x0, y0, x1, y1, h);
  }
}
function builderApply(x0, y0, x1, y1, erase) {
  const map = rg.map;
  if (!map) return false;
  if (!mapIn(map, x0, y0) && !mapIn(map, x1, y1)) return false;
  builderSnapshot();
  if (erase) {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      if (!mapIn(map, x, y)) continue;
      for (let i = map.objects.length - 1; i >= 0; i--) {
        const o = map.objects[i];
        if (Math.round(o.x) === x && Math.round(o.y) === y) map.objects.splice(i, 1);
      }
      for (let i = map.spawns.length - 1; i >= 0; i--) {
        const s = map.spawns[i];
        if (Math.round(s.x) === x && Math.round(s.y) === y) map.spawns.splice(i, 1);
      }
    }
    mapRebuild(map);
    rsfx.ui();
    return true;
  }
  const tool = bd.tool;
  const floorTile = BD_FLOORS[bd.floor % BD_FLOORS.length];
  if (tool === 'floor') {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (mapIn(map, x, y)) mapSet(map, x, y, floorTile);
    mapRebuild(map);
    rsfx.ui();
    return true;
  }
  if (tool === 'mon') {                              // монстр: точка спавна выбранного вида
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      if (!mapIn(map, x, y)) continue;
      for (let i = map.spawns.length - 1; i >= 0; i--) {
        const s = map.spawns[i];
        if (Math.round(s.x) === x && Math.round(s.y) === y) map.spawns.splice(i, 1);
      }
      map.spawns.push({ t: bd.mon, x: x, y: y, n: 1 });
    }
    rsfx.ui();
    return true;
  }
  if (tool === 'room' || tool === 'house' || tool === 'hall') {
    if (x1 - x0 < RPG_BUILD_MIN_W - 1 || y1 - y0 < RPG_BUILD_MIN - 1) {
      bd.undo.pop();
      bd.msg = 'ПРАВИЛО СТРОЙКИ: ЗДАНИЕ НЕ МЕНЬШЕ ' + RPG_BUILD_MIN_W + 'x' + RPG_BUILD_MIN + ' ТАЙЛОВ (ПРОТЯНИТЕ БОЛЬШЕ — МОЖНО ПРЯМОУГОЛЬНИКОМ)';
      bd.msgT = 2.6; rsfx.alert();
      return false;
    }
    bdRoom(map, x0, y0, x1, y1, tool, floorTile);
    mapRebuild(map);
    rsfx.ui();
    return true;
  }
  if (tool === 'door') {                             // дверь — ПАРА проёмов (ширина 2 тайла)
    const horiz = (x1 - x0) >= (y1 - y0);
    if (horiz) { for (let x = x0; x <= x1; x += 2) { bdPut(map, 'door', x, y0); bdPut(map, 'door', x + 1, y0); } }
    else { for (let y = y0; y <= y1; y += 2) { bdPut(map, 'door', x0, y); bdPut(map, 'door', x0, y + 1); } }
    const hd = clamp(bd.hgt | 0 || RPG_WALL_MIN, RPG_WALL_MIN, 4);
    if (hd < 4) {
      bd.msg = 'ПРОСВЕТ ДВЕРИ ' + Math.round((RPG_WALL_H[hd - 1] - 2.6) * 2) +
        ' px — ДЛЯ БОССА (144 px) НУЖНЫ СТЕНЫ ×4';
      bd.msgT = 3.2;
    }
    mapRebuild(map);
    rsfx.ui();
    return true;
  }
  let k = BD_PROP[tool];
  if (tool === 'roof') {                             // КРЫША — сразу двускатная по прямоугольнику (конёк по центру)
    bdRoofRect(map, x0, y0, x1, y1);
    mapRebuild(map);
    rsfx.ui();
    return true;
  }
  if (tool === 'roofp') k = bdRoofTools()[1];        // КОНЁК — ручная линия конька (гребень)
  if (k) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) bdPut(map, k, x, y);
  mapRebuild(map);
  rsfx.ui();
  return true;
}
// ---- Ввод: протяжка прямоугольника мышью/пальцем, ПКМ — стереть ----
function builderClick(pt, right, e) {
  for (let i = rg.btns.length - 1; i >= 0; i--) {
    const b = rg.btns[i];
    if (pt.x >= b.x && pt.x <= b.x + b.w && pt.y >= b.y && pt.y <= b.y + b.h) { builderAct(b); return; }
  }
  if (pt.y <= 56 || pt.y >= RH - 34) return;
  rg.mouse.x = pt.x; rg.mouse.y = pt.y;
  const t = bdTileAt(pt.x, pt.y);
  bd.hover = t;
  bd.drag = { x0: t.x, y0: t.y, x1: t.x, y1: t.y, erase: !!right };
}
function builderMove(pt) {
  if (!bd.drag) return;
  const t = bdTileAt(pt.x, pt.y);
  bd.hover = t;
  bd.drag.x1 = t.x; bd.drag.y1 = t.y;
}
function builderUp() {
  const d = bd.drag;
  if (!d) return;
  bd.drag = null;
  builderApply(Math.min(d.x0, d.x1), Math.min(d.y0, d.y1), Math.max(d.x0, d.x1), Math.max(d.y0, d.y1), d.erase);
}
// ---- Кнопки и клавиши ----
function builderAct(b) {
  const a = b.act, d = b.data;
  if (a === 'bdTool') { bd.tool = d; rsfx.ui(); return; }
  if (a === 'bdFloor') { bd.floor = (bd.floor + 1) % BD_FLOORS.length; rsfx.ui(); return; }
  if (a === 'bdHgt') {
    const cur = clamp(bd.hgt | 0 || RPG_WALL_MIN, RPG_WALL_MIN, 4);
    bd.hgt = cur >= 4 ? RPG_WALL_MIN : cur + 1;        // высота стен: ×3 (144 px) / ×4 (176 px)
    rsfx.ui();
    return;
  }
  if (a === 'bdRoofMat') { bd.roofMat = (bd.roofMat + 1) % BD_ROOFS.length; rsfx.ui(); return; }
  if (a === 'bdMon') {
    const i = MON_ORDER.indexOf(bd.mon);
    bd.mon = MON_ORDER[(i + 1) % MON_ORDER.length];
    rsfx.ui();
    return;
  }
  if (a === 'bdUndo') { builderUndo(); return; }
  if (a === 'bdSave') { bd.msg = mapSaveMsg(mapSave(rg.map)); bd.msgT = 2.6; rsfx.craft(); return; }
  if (a === 'bdPlay') {
    const s = rg.map.start;
    if (!s || cellBlocked(rg.map, s.x, s.y)) {
      bd.msg = 'СТАРТ В НЕПРОХОДИМОМ МЕСТЕ — ПЕРЕСТАВЬТЕ В РЕДАКТОРЕ УРОВНЕЙ';
      bd.msgT = 2.8; rsfx.alert();
      return;
    }
    mapSave(rg.map);
    runStart(rg.map);
    return;
  }
  if (a === 'bdExit') { rg.state = 'title'; rg.menu = ''; rsfx.ui(); return; }
  if (a === 'bdPan') {
    const sp = 300;
    if (d === 'l') bd.camX -= sp;
    else if (d === 'r') bd.camX += sp;
    else if (d === 'u') bd.camY -= sp;
    else if (d === 'd') bd.camY += sp;
    rsfx.ui();
    return;
  }
}
function builderKey(code) {
  if (code === 'Escape') { builderAct({ act: 'bdExit' }); return; }
  if (code === 'KeyZ') { builderUndo(); return; }
  if (code === 'KeyN') { builderAct({ act: 'bdFloor' }); return; }
  if (code === 'KeyH') { builderAct({ act: 'bdHgt' }); return; }
  if (code === 'KeyK') { builderAct({ act: 'bdRoofMat' }); return; }
  if (code === 'KeyM') { builderAct({ act: 'bdMon' }); return; }
  if (code === 'KeyS' && (rg.keys['ControlLeft'] || rg.keys['ControlRight'])) {
    bd.msg = mapSaveMsg(mapSave(rg.map)); bd.msgT = 2.6; rsfx.craft();
  }
}

// ---- Кадр редактора зданий: карта (как в бою: масштаб RPG_ZOOM, слои объектов), сетка, предпросмотр ----
function bdViewTiles() {
  const pts = [[0, 56], [RW, 56], [0, RH - 34], [RW, RH - 34]];
  let x0 = 999, x1 = -999, y0 = 999, y1 = -999;
  for (let i = 0; i < pts.length; i++) {
    const w = rpgScreenToWorld(pts[i][0], pts[i][1], bd.camX, bd.camY);
    const t = isoToTile(w.x, w.y);
    x0 = Math.min(x0, Math.floor(t.x) - 2); x1 = Math.max(x1, Math.ceil(t.x) + 2);
    y0 = Math.min(y0, Math.floor(t.y) - 2); y1 = Math.max(y1, Math.ceil(t.y) + 2);
  }
  return { x0: x0, x1: x1, y0: y0, y1: y1 };
}
function drawBuild() {
  ctx.fillStyle = '#070a0d';
  ctx.fillRect(0, 0, RW, RH);
  const map = rg.map;
  if (!map) { text('КАРТА НЕ ЗАГРУЖЕНА', RW / 2, 200, 14, '#e05252', 'center'); return; }
  ctx.save();
  ctx.translate(RW / 2, RH / 2);
  ctx.scale(RPG_ZOOM, RPG_ZOOM);
  ctx.translate(-bd.camX, -bd.camY);
  drawTerrain(map, bd.camX, bd.camY);
  drawMapObjects(map, rg.t, bd.camX, bd.camY);    // объекты — как в бою (стена → декор → крыша, подъём по высоте), только видимые
  const v = bdViewTiles();                              // сетка тайлов
  ctx.strokeStyle = 'rgba(200,220,255,0.10)';
  ctx.lineWidth = 2;
  for (let ty = v.y0; ty <= v.y1; ty++) {
    for (let tx = v.x0; tx <= v.x1; tx++) {
      if (!mapIn(map, tx, ty)) continue;
      isoDiamond(ctx, (tx - ty) * (TW / 2), (tx + ty) * (TH / 2) + TH / 2, 1);
      ctx.stroke();
    }
  }
  // предпросмотр: протянутый прямоугольник (или клетка под курсором)
  const r = bd.drag
    ? { x0: Math.min(bd.drag.x0, bd.drag.x1), y0: Math.min(bd.drag.y0, bd.drag.y1), x1: Math.max(bd.drag.x0, bd.drag.x1), y1: Math.max(bd.drag.y0, bd.drag.y1), er: bd.drag.erase }
    : (bd.hover ? { x0: bd.hover.x, y0: bd.hover.y, x1: bd.hover.x, y1: bd.hover.y, er: false } : null);
  if (r) {
    ctx.fillStyle = r.er ? 'rgba(255,90,80,0.18)' : 'rgba(255,230,106,0.16)';
    ctx.strokeStyle = r.er ? '#ff5a50' : '#ffe66a';
    ctx.lineWidth = 3;
    const big = (r.x1 - r.x0) * (r.y1 - r.y0) > 1400;
    for (let ty = r.y0; ty <= r.y1; ty++) {
      for (let tx = r.x0; tx <= r.x1; tx++) {
        if (big && !((tx === r.x0 || tx === r.x1) && (ty === r.y0 || ty === r.y1))) continue;
        if (!mapIn(map, tx, ty)) continue;
        isoDiamond(ctx, (tx - ty) * (TW / 2), (tx + ty) * (TH / 2) + TH / 2, 1);
        ctx.fill(); ctx.stroke();
      }
    }
  }
  ctx.restore();
  builderUI();
}
function builderUI() {
  const map = rg.map;
  const lvl = clamp(Math.max(bd.hgt | 0 || RPG_WALL_MIN, RPG_WALL_MIN), 1, 4);
  ctx.fillStyle = 'rgba(8,12,18,0.94)';
  ctx.fillRect(0, 0, RW, 54);
  for (let i = 0; i < 14 && i < BD_TOOLS.length; i++) {        // ряд 1: инструменты зданий
    const t = BD_TOOLS[i];
    uiBtn(4 + i * 56, 3, 54, 22, t[1], 'bdTool', t[0], { sel: bd.tool === t[0], size: 7 });
  }
  for (let i = 14; i < BD_TOOLS.length; i++) {                 // ряд 2: мебель, монстры, декор + настройки
    const t = BD_TOOLS[i], x = 4 + (i - 14) * 52;
    uiBtn(x, 28, 50, 22, t[1], 'bdTool', t[0], { sel: bd.tool === t[0], size: 7 });
  }
  uiBtn(530, 28, 76, 22, 'ВЫС ×' + lvl, 'bdHgt', null, { sel: lvl !== 1, size: 8 });
  uiBtn(610, 28, 78, 22, 'КР: ' + BD_ROOF_NAMES[clamp(bd.roofMat | 0, 0, 2)], 'bdRoofMat', null, { size: 8 });
  uiBtn(692, 28, 104, 22, 'МОН: ' + (MONSTERS[bd.mon] ? MONSTERS[bd.mon].name.slice(0, 7) : '—'), 'bdMon', null, { size: 7 });
  // нижняя панель: пол, отмена, сохранение, запуск, выход и кнопки-стрелки камеры (для сенсора)
  ctx.fillStyle = 'rgba(8,12,18,0.94)';
  ctx.fillRect(0, RH - 34, RW, 34);
  const y = RH - 30;
  uiBtn(6, y, 122, 26, 'ПОЛ: ' + BD_FLOOR_NAMES[bd.floor % BD_FLOORS.length], 'bdFloor', null, { size: 8 });
  uiBtn(132, y, 84, 26, 'ОТМЕНА (Z)', 'bdUndo', null, { size: 8 });
  uiBtn(220, y, 96, 26, 'СОХРАНИТЬ', 'bdSave', null, { size: 8 });
  uiBtn(320, y, 84, 26, '▶ ИГРАТЬ', 'bdPlay', null, { size: 9 });
  uiBtn(408, y, 96, 26, 'ВЫХОД (Esc)', 'bdExit', null, { size: 8 });
  uiBtn(516, y, 34, 26, '◀', 'bdPan', 'l', { size: 11 });
  uiBtn(552, y, 34, 26, '▲', 'bdPan', 'u', { size: 11 });
  uiBtn(588, y, 34, 26, '▼', 'bdPan', 'd', { size: 11 });
  uiBtn(624, y, 34, 26, '▶', 'bdPan', 'r', { size: 11 });
  let cur = '—';
  for (let i = 0; i < BD_TOOLS.length; i++) if (BD_TOOLS[i][0] === bd.tool) cur = BD_TOOLS[i][1];
  const hpx = RPG_WALL_H[lvl - 1] * 2;
  text(map.name + '  ' + map.w + 'x' + map.h + ' · объектов ' + map.objects.length +
    ' · стены ×' + lvl + ' (' + hpx + ' px) · крыша ' + BD_ROOF_NAMES[clamp(bd.roofMat | 0, 0, 2)], 8, 59, 8, '#9fb3c8');
  text('ПРОТЯНИТЕ ПРЯМОУГОЛЬНИК: ' + cur + ' · КРЫША — двускатная (конёк по центру) · H — высота стен · K — материал крыши · M — монстр · ПКМ — стереть · Z — отмена',
    8, 71, 8, '#7f95ae');
  if (bd.msgT > 0 && bd.msg) text(bd.msg, RW / 2, 88, 12, '#ffe66a', 'center');
}


