/* ===================== «РОЛЕВАЯ»: МИР КАРТЫ И ЧАСТИ ===================== */
// Карта (как уровни в Diablo 3): не «шум», а набор ГАНДМЕЙД-ЧАСТЕЙ (префабов) — лоскутов рельефа,
// объектов и спавнов, собранных вручную и соединяемых в уровень. Любую часть можно переставить,
// подправить кистью или пересобрать в редакторе уровней (rpg/js/editor.js).
// Данные: tiles[y][x] — id тайла (RPG_TILES), objects [{k,x,y}] — объекты (RPG_PROPS),
// spawns [{t,x,y,n}] — группы монстров, boss {t,x,y}, start {x,y}.
const TILE_LEGEND = { '.': 'void', 'g': 'grass', 'G': 'darkgrass', 'd': 'dirt', 'c': 'cobble', 's': 'stone', 'w': 'water', '~': 'shallow', 'a': 'sand', 'r': 'rock' };
const TILE_CHAR = {};                             // id тайла -> символ легенды (RLE чанков)
for (const k in TILE_LEGEND) TILE_CHAR[TILE_LEGEND[k]] = k;
// ---- ФОРМАТ КАРТЫ v3: ЧАНКИ 32x32 (RLE тайлов + объекты); сплошные массивы карты собираются лениво ----
const MAP_DCHUNK = 32;                            // сторона чанка КАРТЫ (хранения/сети) в тайлах
function mapChunkKey(cx, cy) { return cx * 4096 + cy; }
// RLE: 'gggdd' -> 'g3d2' (число повторов опускается, если 1)
function mapRunEnc(s) {
  let out = '', prev = '', run = 0;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === prev) { run++; continue; }
    if (run) out += prev + (run > 1 ? run : '');
    prev = ch; run = 1;
  }
  return run ? out + prev + (run > 1 ? run : '') : '';
}
// RLE обратно: 'g3d2' -> 'gggdd'
function mapRunDec(s) {
  let out = '';
  for (let i = 0; i < s.length;) {
    const ch = s[i++];
    let n = 0;
    while (i < s.length) {
      const c = s.charCodeAt(i);
      if (c < 48 || c > 57) break;
      n = n * 10 + c - 48; i++;
    }
    if (!n) n = 1;
    while (n-- > 0) out += ch;
  }
  return out;
}
const RPG_PARTS = {};                             // реестр частей карты (rpg/maps/parts.js)
function RPGPart(id, def) { def.id = id; RPG_PARTS[id] = def; }

function mapNew(w, h) {
  const m = { name: 'КАРТА', w: w, h: h, tiles: [], objects: [], spawns: [], boss: null,
              start: { x: 2, y: 2 }, solid: [], canvas: null, mini: null, cacheKey: 0 };
  for (let y = 0; y < h; y++) {
    const row = [];
    for (let x = 0; x < w; x++) row.push('void');
    m.tiles.push(row);
  }
  mapRebuild(m);
  return m;
}
function mapIn(m, x, y) { return x >= 0 && y >= 0 && x < m.w && y < m.h; }
function mapGet(m, x, y) { x = Math.round(x); y = Math.round(y); return mapIn(m, x, y) ? m.tiles[y][x] : 'void'; }
function mapSet(m, x, y, id) {
  x = Math.round(x); y = Math.round(y);
  if (!mapIn(m, x, y)) return;
  m.tiles[y][x] = id;
  m.dirty = true;
}
// Пересчёт «твёрдых» клеток под объектами (дом, дерево, стена...) и сброс кэшей отрисовки.
// map.ocells — быстрый поиск объекта по тайлу (снаряды/разрушаемые объекты): клетки хранят ссылки на объекты.
function mapRebuild(map) {
  if (map.chunked) mapEnsureAll(map);            // v3-карта: сперва собрать сплошные массивы из чанков
  map.solid = [];
  for (let y = 0; y < map.h; y++) {
    const row = [];
    for (let x = 0; x < map.w; x++) row.push(false);
    map.solid.push(row);
  }
  map.ocells = new Array(map.w * map.h);
  map.roofCells = new Array(map.w * map.h);          // клетки под крышами зданий (для «крыша исчезает, когда герой внутри»)
  map.roofRidgeCells = new Array(map.w * map.h);     // клетки конька крыш (от них считаются скаты — трапециевидная крыша)
  for (let i = 0; i < map.roofCells.length; i++) { map.roofCells[i] = 0; map.roofRidgeCells[i] = 0; }
  (map.objects || []).forEach(function (o) {
    const def = RPG_PROPS[o.k];
    if (!def) return;
    if (o.dead) return;
    const ti = Math.round(o.x), tj = Math.round(o.y);
    if (mapIn(map, ti, tj)) {
      const ci = tj * map.w + ti;
      if (!map.ocells[ci]) map.ocells[ci] = [];
      map.ocells[ci].push(o);
      if (def.roof) { map.roofCells[ci] = 1; if (def.ridge) map.roofRidgeCells[ci] = 1; }
    }
    if (!def.block) return;
    const hw = def.block.w / 2, hh = def.block.h / 2;
    for (let ty = Math.round(o.y - hh) - 1; ty <= Math.round(o.y + hh) + 1; ty++) {
      for (let tx = Math.round(o.x - hw) - 1; tx <= Math.round(o.x + hw) + 1; tx++) {
        if (mapIn(map, tx, ty) && Math.abs(tx - o.x) < hw - 0.01 && Math.abs(ty - o.y) < hh - 0.01) {
          map.solid[ty][tx] = true;
          if (tx !== ti || ty !== tj) {                     // большой объект (дом/стена) — в каждую занятую клетку
            const cj = ty * map.w + tx;
            if (!map.ocells[cj]) map.ocells[cj] = [];
            if (map.ocells[cj].indexOf(o) < 0) map.ocells[cj].push(o);
          }
        }
      }
    }
  });
  map.canvas = null; map.chunks = null; map.mini = null; map._cb = null; map._chunkN = 0; map._og = null;
  map.cacheKey = (map.cacheKey || 0) + 1;
  map.dirty = false;
}
// Сброс состояния объектов перед новым забегом (разрушенные — снова целы, сундуки закрыты)
function mapResetProps(map) {
  (map.objects || []).forEach(function (o) { delete o.dead; delete o.hp; });
  mapRebuild(map);
}
// Объект в клетке (живой, из списка ocells)
function propInCell(map, x, y) {
  const tx = Math.round(x), ty = Math.round(y);
  if (!mapIn(map, tx, ty) || !map.ocells) return null;
  const cell = map.ocells[ty * map.w + tx];
  if (cell) for (let i = 0; i < cell.length; i++) if (!cell[i].dead) return cell[i];
  return null;
}
// Простреливаемость: возвращает препятствие для снаряда или null (путь свободен).
// Вода и низкие кусты пропускают снаряды (tile.shot / prop.shot); разрушаемые объекты можно пробить.
function shotBlocked(map, x, y) {
  const tx = Math.round(x), ty = Math.round(y);
  if (!mapIn(map, tx, ty)) return { prop: null, tile: true };
  const tid = map.tiles[ty][tx], td = RPG_TILES[tid];
  if (!td) return { prop: null, tile: true };
  if (td.walk === false && !td.shot) return { prop: null, tile: true };
  const cell = map.ocells ? map.ocells[ty * map.w + tx] : null;
  if (cell) {
    for (let i = 0; i < cell.length; i++) {
      const o = cell[i];
      if (o.dead) continue;
      const def = RPG_PROPS[o.k];
      if (!def || !def.block || def.shot) continue;
      return { prop: o, def: def };
    }
  }
  return null;
}
// ---- Лёгкая правка карты для ОДНОГО объекта (разрушение / появление): земля и её чанки НЕ сбрасываются,
// поэтому экран не мигает — пересчитываются только клетки объекта (твёрдость, список объектов, индекс отрисовки).
function propSolidAt(def, o, x, y) {
  return !!(def && def.block && !o.dead &&
    Math.abs(x - o.x) < def.block.w / 2 - 0.01 && Math.abs(y - o.y) < def.block.h / 2 - 0.01);
}
function mapPropTouch(map, o, def) {
  const ti = Math.round(o.x), tj = Math.round(o.y);
  let x0 = ti, x1 = ti, y0 = tj, y1 = tj;
  if (def.block) {                                  // область, которую объект занимал (как в mapRebuild)
    x0 = Math.round(o.x - def.block.w / 2) - 1; x1 = Math.round(o.x + def.block.w / 2) + 1;
    y0 = Math.round(o.y - def.block.h / 2) - 1; y1 = Math.round(o.y + def.block.h / 2) + 1;
  }
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      if (!mapIn(map, x, y)) continue;
      const ci = y * map.w + x, cell = map.ocells[ci];
      if (!cell) continue;
      let sol = false;
      for (let i = cell.length - 1; i >= 0; i--) {
        if (cell[i] === o) { cell.splice(i, 1); continue; }         // объект убираем из клетки
        if (propSolidAt(RPG_PROPS[cell[i].k], cell[i], x, y)) sol = true;
      }
      if (map.solid[y]) map.solid[y][x] = sol;
    }
  }
  if (def.roof && map.roofCells && mapIn(map, ti, tj)) {            // клетка под крышей и её конёк
    const ci = tj * map.w + ti, cell = map.ocells[ci] || [];
    let has = false, ridge = false;
    for (let i = 0; i < cell.length; i++) {
      const q = cell[i];
      if (q === o || q.dead) continue;
      const qd = RPG_PROPS[q.k];
      if (qd && qd.roof && Math.round(q.x) === ti && Math.round(q.y) === tj) { has = true; if (qd.ridge) ridge = true; }
    }
    map.roofCells[ci] = has ? 1 : 0;
    if (map.roofRidgeCells) map.roofRidgeCells[ci] = ridge ? 1 : 0;
    map._roofKey = -1; map._slopeKey = -1; map._peakKey = -1;       // группы крыш/скаты/подъём пересчитаются
  }
  if (map._og) {                                                    // убираем элемент из индекса отрисовки
    const g = map._og, cx = Math.floor(o.x / OBJ_CELL), cy = Math.floor(o.y / OBJ_CELL);
    if (cx >= 0 && cy >= 0 && cx < g.cw && cy < g.ch) {
      const cell = g.cells[cy * g.cw + cx];
      if (cell) for (let i = cell.length - 1; i >= 0; i--) if (cell[i].o === o) cell.splice(i, 1);
    }
  }
}
// Объект разрушен (dead): убрать из клеток, «твёрдости» и индекса — без mapRebuild (земля не перерисовывается)
function mapPropGone(map, o) {
  const def = RPG_PROPS[o.k];
  if (!map || !def || !map.ocells) return;
  mapPropTouch(map, o, def);
}
// Объект добавлен в готовую карту (лодка/проход после босса) — тоже без сброса кэша земли
function mapPropAdd(map, o) {
  const def = RPG_PROPS[o.k];
  if (!map || !def || !map.ocells) { mapRebuild(map); return; }
  const ti = Math.round(o.x), tj = Math.round(o.y);
  if (mapIn(map, ti, tj)) {
    const ci = tj * map.w + ti;
    if (!map.ocells[ci]) map.ocells[ci] = [];
    if (map.ocells[ci].indexOf(o) < 0) map.ocells[ci].push(o);
    if (def.roof) { map.roofCells[ci] = 1; if (def.ridge) map.roofRidgeCells[ci] = 1; }
  }
  if (def.block) {
    const hw = def.block.w / 2, hh = def.block.h / 2;
    for (let y = Math.round(o.y - hh) - 1; y <= Math.round(o.y + hh) + 1; y++) {
      for (let x = Math.round(o.x - hw) - 1; x <= Math.round(o.x + hw) + 1; x++) {
        if (!mapIn(map, x, y) || !propSolidAt(def, o, x, y)) continue;
        const ci = y * map.w + x;
        if (!map.ocells[ci]) map.ocells[ci] = [];
        if (map.ocells[ci].indexOf(o) < 0) map.ocells[ci].push(o);
        if (map.solid[y]) map.solid[y][x] = true;
      }
    }
  }
  map._og = null;                                                  // индекс объектов пересоберётся на следующем кадре
  map._roofKey = -1; map._slopeKey = -1; map._peakKey = -1;
}
// Урон разрушаемому объекту (надгробие, колонна, кувшин, бочка): ломается — даёт добычу и перестаёт мешать
function damageProp(o, dmg) {
  if (typeof net !== 'undefined' && net.on && net.role === 'client') return false;   // разрушения подтверждает хост
  const def = RPG_PROPS[o.k];
  if (!def || !def.hp || o.dead) return false;
  if (o.hp == null) o.hp = def.hp;
  o.hp -= Math.max(1, Math.round(dmg || 1));
  if (o.hp > 0) return false;
  o.dead = true; o.hp = 0;
  if (typeof addFx === 'function') {
    addFx({ kind: 'boom', x: o.x, y: o.y, r: 0.55, dur: 0.28, col: def.fxCol || '#b8b0a0' });
  }
  if (typeof lootAdd === 'function' && def.loot) {
    const m = {};
    for (const k in def.loot) { if (k !== 'gold' && def.loot[k]) m[k] = def.loot[k]; }
    lootAdd(def.loot.gold || 0, m);
    if (typeof addFloat === 'function') addFloat(o.x, o.y - 0.4, '+' + (def.loot.gold || 0) + ' ЗОЛ.', '#ffd24a');
  }
  if (typeof rsfx !== 'undefined') rsfx.bash ? rsfx.bash() : rsfx.hit();
  mapPropGone(rg.map, o);                            // только клетки объекта: земля не перерисовывается (нет мигания)
  return true;
}

// ---- Проходимость: тайл (RPG_TILES[id].walk) + объекты (map.solid) ----
function tileWalk(id) { const t = RPG_TILES[id]; return !t || t.walk !== false; }
function cellBlocked(map, x, y) {
  const tx = Math.round(x), ty = Math.round(y);
  if (!mapIn(map, tx, ty)) return true;
  if (!tileWalk(map.tiles[ty][tx])) return true;
  return !!(map.solid[ty] && map.solid[ty][tx]);
}
function posFree(map, x, y, r) {
  r = r || 0.3;
  return !cellBlocked(map, x + r, y) && !cellBlocked(map, x - r, y) && !cellBlocked(map, x, y + r) && !cellBlocked(map, x, y - r);
}
// Движение с «скольжением» по осям (если по диагонали занято — пробуем по одной оси)
function moveEnt(map, e, dx, dy, r) {
  if (!dx && !dy) return false;
  if (posFree(map, e.x + dx, e.y + dy, r)) { e.x += dx; e.y += dy; return true; }
  if (dx && posFree(map, e.x + dx, e.y, r)) { e.x += dx; return true; }
  if (dy && posFree(map, e.x, e.y + dy, r)) { e.y += dy; return true; }
  return false;
}
// Ближайший свободный тайл (для спавна/редактора)
function nearestFree(map, x, y, maxR) {
  if (posFree(map, x, y)) return { x: x, y: y };
  for (let r = 1; r <= (maxR || 6); r++) {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
      if (posFree(map, x + dx, y + dy)) return { x: x + dx, y: y + dy };
    }
  }
  return { x: x, y: y };
}

// ---- Экранные координаты сущности (изометрия 2:1) ----
function entSX(e) { return (e.x - e.y) * (TW / 2); }
function entSY(e) { return (e.x + e.y) * (TH / 2) + TH / 2; }

// ---- Пространственный индекс объектов (сетка OBJ_CELL x OBJ_CELL тайлов, как сетки видимости Diablo) ----
// В кадр попадают только объекты видимых клеток (≈1 тыс. из 33 тыс. на большой карте); экранные координаты
// и порядок отрисовки считаются ОДИН раз на версию карты (map.cacheKey) — в кадре нет обхода всей карты,
// нет аллокаций на каждый объект (меньше мусора для сборщика → нет «подлагиваний»).
const OBJ_CELL = 8;
function rpgObjCmp(a, b) { return (a.lay - b.lay) || (a.y - b.y) || ((a.z || 0) - (b.z || 0)); }
function mapObjGrid(map) {
  if (!map) return null;
  if (map._og && map._ogKey === map.cacheKey) return map._og;
  const cw = Math.ceil(map.w / OBJ_CELL), ch = Math.ceil(map.h / OBJ_CELL);
  const cells = new Array(cw * ch);
  for (let i = 0; i < cells.length; i++) cells[i] = null;
  for (let i = 0; i < map.objects.length; i++) {
    const o = map.objects[i];
    const def = RPG_PROPS[o.k];
    if (!def) continue;
    const cx = Math.floor(o.x / OBJ_CELL), cy = Math.floor(o.y / OBJ_CELL);
    if (cx < 0 || cy < 0 || cx >= cw || cy >= ch) continue;
    const k = cy * cw + cx;
    let cell = cells[k];
    if (!cell) cell = cells[k] = [];
    const sy = entSY(o);
    cell.push({ type: 'prop', o: o, def: def, sx: entSX(o), sy: sy, y: sy, lay: propLayer(o), z: propZ(def) });
  }
  for (let i = 0; i < cells.length; i++) if (cells[i]) cells[i].sort(rpgObjCmp);
  map._og = { cw: cw, ch: ch, cells: cells };
  map._ogKey = map.cacheKey;
  return map._og;
}
// Объекты, чьи опорные точки попадают в видимый прямоугольник вокруг центра вида (vx,vy);
// padX/padUp/padDown — поля кадра (высокие деревья/стены видны и за пределами ромба кадра).
// Возвращает число записанных в out[] элементов (ссылки на элементы индекса — без копий и мусора).
function mapQueryObjs(map, vx, vy, padX, padUp, padDown, out) {
  const g = mapObjGrid(map);
  if (!g) return 0;
  const hvw = RW / (2 * RPG_ZOOM), hvh = RH / (2 * RPG_ZOOM);
  const x0 = vx - hvw - padX, x1 = vx + hvw + padX;
  const y0 = vy - hvh - padUp, y1 = vy + hvh + padDown;
  const a0 = x0 / (TW / 2), a1 = x1 / (TW / 2);
  const b0 = (y0 - TH / 2) / (TH / 2), b1 = (y1 - TH / 2) / (TH / 2);
  const cx0 = Math.max(0, Math.floor((a0 + b0) / 2 / OBJ_CELL)), cx1 = Math.min(g.cw - 1, Math.floor((a1 + b1) / 2 / OBJ_CELL));
  const cy0 = Math.max(0, Math.floor((b0 - a1) / 2 / OBJ_CELL)), cy1 = Math.min(g.ch - 1, Math.floor((b1 - a0) / 2 / OBJ_CELL));
  let n = 0;
  for (let cy = cy0; cy <= cy1; cy++) {
    const row = cy * g.cw;
    for (let cx = cx0; cx <= cx1; cx++) {
      const cell = g.cells[row + cx];
      if (!cell) continue;
      for (let i = 0; i < cell.length; i++) {
        const it = cell[i];
        if (it.o.dead) continue;
        if (it.sx < x0 || it.sx > x1 || it.sy < y0 || it.sy > y1) continue;
        out[n++] = it;
      }
    }
  }
  return n;
}

// ---- ПЕРЕХОДНЫЕ ТАЙЛЫ (как в HoMM3): граница разных ландшафтов не «рубится» по ромбу, а получает
// естественную кайму — пятна/траву/песок/пену соседнего ландшафта, выползающие на стык. Для каждой пары
// тайлов и каждого из 4 направлений кромка своя (форма/глубина/цвет зависят от пары и хэша тайла).
const TILE_EDGE_STYLE = {
  water:     { col: '#1c4560', col2: '#5c9cc4', foam: '#a8d8f0', depth: 1.3 },
  shallow:   { col: '#2f6f8a', col2: '#6fb0c0', depth: 0.9 },
  sand:      { col: '#766646', col2: '#8f8a72', depth: 1.25 },
  grass:     { col: '#2f4d2b', col2: '#4c7d3f', depth: 0.9 },
  darkgrass: { col: '#232f25', col2: '#3b5a34', depth: 0.85 },
  dirt:      { col: '#463726', col2: '#6a6250', depth: 0.95 },
  cobble:    { col: '#26262e', col2: '#5a5a67', depth: 0.55 },
  stone:     { col: '#343a42', col2: '#465c3a', depth: 0.6 },
  rock:      { col: '#2c333b', col2: '#4a5560', depth: 1.2 }
};
// маленький ромбик-пятно (кайма перехода)
function blendBlob(g, x, y, rw, rh, col) {
  g.fillStyle = col;
  g.beginPath();
  g.moveTo(x, y - rh); g.lineTo(x + rw, y); g.lineTo(x, y + rh); g.lineTo(x - rw, y);
  g.closePath(); g.fill();
}
// ---- БЕРЕГ (вода / мелководье / песок): вместо «пятен» — полоса влажного песка, просвечивающий песок
// под отмелью и пенная линия по урезу. Кромка идёт зигзагом (хэш тайла), поэтому берег живой, а не рубленый.
const SHORE_TILES = { water: 1, shallow: 1, sand: 1 };
function shoreBand(g, A, B, nx, ny, d, col, tx, ty, seed, wob) {
  const N = 10;
  g.fillStyle = col;
  g.beginPath();
  g.moveTo(A[0], A[1]); g.lineTo(B[0], B[1]);
  for (let i = N; i >= 0; i--) {
    const t = i / N;
    const w = d + (wob || 0) * (rpgHash(tx + i, ty, seed + 41) - 0.5) * 2;
    g.lineTo(A[0] + (B[0] - A[0]) * t + nx * w, A[1] + (B[1] - A[1]) * t + ny * w);
  }
  g.closePath(); g.fill();
}
function shoreFoam(g, A, B, nx, ny, off, col, lw, tx, ty, seed) {
  g.strokeStyle = col; g.lineWidth = lw || 2.5; g.lineCap = 'round';
  g.beginPath();
  const N = 9;
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const w = off + (rpgHash(tx + i, ty, seed + 7) - 0.5) * 3.4;
    const x = A[0] + (B[0] - A[0]) * t + nx * w, y = A[1] + (B[1] - A[1]) * t + ny * w;
    if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
  }
  g.stroke(); g.lineCap = 'butt';
}
function drawShoreEdge(g, tx, ty, dir, id, nb, A, B, nx, ny) {
  const seed = (tx * 7 + ty * 13 + dir * 31) | 0;
  if (id === 'sand') {                             // песок у воды: мокрая тёмная кайма, блеск, камешки
    shoreBand(g, A, B, nx, ny, 15, '#5c4d34', tx, ty, seed, 2.5);
    shoreBand(g, A, B, nx, ny, 8, '#4e422d', tx, ty, seed, 2);
    shoreFoam(g, A, B, nx, ny, 1.4, '#93a89f', 2, tx, ty, seed);
    for (let i = 0; i < 3; i++) {
      const t = (i + 0.5) / 3, hh = rpgHash(tx + i, ty + dir, seed + 21);
      if (hh < 0.45) continue;
      const d = 5 + hh * 7;
      blendBlob(g, A[0] + (B[0] - A[0]) * t + nx * d, A[1] + (B[1] - A[1]) * t + ny * d, 2.6, 1.4,
        hh > 0.72 ? '#8b8b7a' : '#6a5f48');
    }
    return;
  }
  if (id === 'shallow') {
    if (nb === 'sand') {                           // отмель у берега: сквозь воду видно песок
      shoreBand(g, A, B, nx, ny, 11, 'rgba(112,98,68,0.62)', tx, ty, seed, 2.6);
      shoreBand(g, A, B, nx, ny, 5, 'rgba(96,84,58,0.55)', tx, ty, seed, 2);
      shoreFoam(g, A, B, nx, ny, 2.2, '#d2ecf4', 2.2, tx, ty, seed);
    } else {                                       // отмель к глубине: тёмная кайма и пена
      shoreBand(g, A, B, nx, ny, 10, 'rgba(20,48,70,0.5)', tx, ty, seed, 2.4);
      shoreFoam(g, A, B, nx, ny, 2, '#c2e6f2', 2, tx, ty, seed);
    }
    return;
  }
  if (nb === 'shallow') {                          // глубина у отмели: светлая кайма и пена
    shoreBand(g, A, B, nx, ny, 7, 'rgba(74,150,176,0.42)', tx, ty, seed, 2.2);
    shoreFoam(g, A, B, nx, ny, 1.6, '#d8f0f8', 2, tx, ty, seed);
  } else {                                         // глубина у песка: тёмная кайма и пена
    shoreBand(g, A, B, nx, ny, 9, 'rgba(22,54,78,0.55)', tx, ty, seed, 2.4);
    shoreFoam(g, A, B, nx, ny, 1.8, '#d8f0f8', 2.2, tx, ty, seed);
  }
}
// Кромка перехода для одного тайла и одного соседа (dir: 0 +x, 1 +y, 2 -x, 3 -y)
function drawTileEdge(g, cx, cy, tx, ty, dir, id, nb) {
  const st = TILE_EDGE_STYLE[nb];
  if (!st) return;
  const hw = TW / 2, hh = TH / 2;
  const V = [[0, -hh], [hw, 0], [0, hh], [-hw, 0]];   // вершины ромба: верх, право, низ, лево
  const A = [V[[1, 2, 3, 0][dir]][0] + cx, V[[1, 2, 3, 0][dir]][1] + cy];
  const B = [V[(([1, 2, 3, 0][dir]) + 1) % 4][0] + cx, V[(([1, 2, 3, 0][dir]) + 1) % 4][1] + cy];
  const mx = cx, my = cy;                          // центр тайла — вглубь от ребра
  const emx = (A[0] + B[0]) / 2, emy = (A[1] + B[1]) / 2;
  let nx = mx - emx, ny = my - emy;
  const nl = Math.hypot(nx, ny) || 1; nx /= nl; ny /= nl;
  if (SHORE_TILES[id] && SHORE_TILES[nb] && id !== nb) {   // берег рисуется по-своему (песок/пена/отмель)
    drawShoreEdge(g, tx, ty, dir, id, nb, A, B, nx, ny);
    return;
  }
  const N = 9;
  const seed = (tx * 7 + ty * 13 + dir * 31 + (nb.length * 3)) | 0;
  for (let i = 0; i < N; i++) {
    const t = (i + 0.5) / N + (rpgHash(tx, ty, seed + i) - 0.5) * 0.08;
    if (t <= 0 || t >= 1) continue;
    const px = A[0] + (B[0] - A[0]) * t, py = A[1] + (B[1] - A[1]) * t;
    const h1 = rpgHash(tx + i, ty + dir * 5, seed + 7);
    const dep = (3.5 + h1 * 7) * (st.depth || 1);
    const bx = px + nx * (dep * 0.55), by = py + ny * (dep * 0.55);
    const rw = 4.5 + rpgHash(tx + i, ty, seed + 11) * 4.5;
    blendBlob(g, bx, by, rw, rw * 0.5, st.col);
    if (h1 > 0.45) blendBlob(g, bx + nx * 4, by + ny * 2 + 0.5, rw * 0.5, rw * 0.25, st.col2);
  }
  if (st.foam) {                                   // вода: пенная линия по урезу
    g.strokeStyle = st.foam; g.lineWidth = 2;
    g.beginPath();
    for (let i = 0; i <= 6; i++) {
      const t = i / 6, jj = (rpgHash(tx + i, ty + dir, seed + 5) - 0.5) * 3;
      const px = A[0] + (B[0] - A[0]) * t + nx * (2 + jj), py = A[1] + (B[1] - A[1]) * t + ny * (2 + jj);
      if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
    }
    g.stroke();
  }
}
// Все кромки-переходы тайла (вызывается после отрисовки базового тайла в кэше ландшафта)
function tileBlends(g, map, tx, ty, sx, sy) {
  const id = mapIn(map, tx, ty) ? map.tiles[ty][tx] : 'void';
  if (!id || id === 'void' || !RPG_TILES[id]) return;
  for (let d = 0; d < 4; d++) {
    const nx = tx + (d === 0 ? 1 : d === 2 ? -1 : 0), ny = ty + (d === 1 ? 1 : d === 3 ? -1 : 0);
    const nb = mapIn(map, nx, ny) ? map.tiles[ny][nx] : 'void';
    if (!nb || nb === 'void' || nb === id) continue;
    drawTileEdge(g, sx, sy, tx, ty, d, id, nb);
  }
}

// ---- Кэш ландшафта: земля рисуется один раз в offscreen-canvas ЧАНКАМИ (карта может быть большой) ----
// Чанк MAP_CHUNK x MAP_CHUNK тайлов. Готовый чанк хранится в ПОЛОВИННОМ разрешении (RPG_ZOOM = 0.5 → на
// экран он идёт 1:1, вид тот же), поэтому памяти и блитов вчетверо меньше (0.53 МБ вместо 2.13 МБ на чанк).
// Память ограничена: держим CHUNK_KEEP последних чанков (LRU), давние освобождаются (canvas.width = 0).
// Сборка чанка размазана по кадрам (бюджет CHUNK_BUDGET_MS на кадр) — нет рывков при беге по карте.
const MAP_CHUNK = 16;
const CHUNK_KEEP = 48;                     // сколько готовых чанков держим (не больше ~26 МБ)
const CHUNK_BUDGET_MS = 6;                 // бюджет времени кадра на досборку земли
const CHUNK_BUDGET_FAST_MS = 14;           // первая заливка кадра (карта только открылась) — собираем быстрее
const chunkVis = [];                       // переиспользуемый список видимых чанков (без мусора каждый кадр)
function mapNowMs() { return (typeof performance !== 'undefined' && performance.now) ? performance.now() : 0; }
// ---- ГЛУБИНА КАМЕННОГО МАССИВА: тайлы rock рисуются в канве чанка (один раз) силуэтом горы —
// спрайты-скалы остаются только на кромке (rock рядом с проходимым тайлом), см. warCliffRim.
// Глубина (0 — кромка, 1 — глубина массива) = доля rock-тайлов в кольце вокруг.
function mapRockDepth(map, tx, ty) {
  const R = [[2, 0], [-2, 0], [0, 2], [0, -2], [5, 0], [-5, 0], [0, 5], [0, -5], [3, 3], [-3, -3], [3, -3], [-3, 3]];
  let n = 0, t = 0;
  for (let i = 0; i < R.length; i++) {
    const x = tx + R[i][0], y = ty + R[i][1];
    if (!mapIn(map, x, y)) continue;
    t++;
    if (map.tiles[y][x] === 'rock') n++;
  }
  return t ? n / t : 0;
}
// Силуэт горы на тайле rock: тёмное тело из двух граней, светлая грань и снег на высоких пиках
function drawRockPeak(g, map, tx, ty, sx, sy) {
  const hw = TW / 2, hh = TH / 2;
  const d = mapRockDepth(map, tx, ty);
  const h = 8 + d * 26 + rpgHash(tx, ty, 5) * 8;             // высота пика: у кромки низкая, в глубине — гора
  const ax = sx + (rpgHash(tx, ty, 6) - 0.5) * 12, ay = sy - h;
  g.beginPath(); g.moveTo(sx - hw, sy); g.lineTo(ax, ay); g.lineTo(sx, sy + hh); g.closePath();
  g.fillStyle = '#39424c'; g.fill();
  g.beginPath(); g.moveTo(sx + hw, sy); g.lineTo(ax, ay); g.lineTo(sx, sy + hh); g.closePath();
  g.fillStyle = '#222931'; g.fill();
  if (h > 30) {                                              // снежная шапка на высоких пиках
    const k = 0.3;
    g.beginPath();
    g.moveTo(ax + (sx - hw - ax) * k, ay + (sy - ay) * k);
    g.lineTo(ax, ay);
    g.lineTo(ax + (sx + hw - ax) * k, ay + (sy - ay) * k);
    g.lineTo(ax + (sx - ax) * k, ay + (sy + hh - ay) * k);
    g.closePath();
    g.fillStyle = '#c8d2dc'; g.fill();
  }
}
// Один ряд чанка (MAP_CHUNK тайлов) в полноразмерный canvas
function mapChunkRow(map, rec) {
  const N = MAP_CHUNK, g = rec.g;
  const j = rec.j, x0 = rec.cx * N, y0 = rec.cy * N;
  for (let i = 0; i < N; i++) {
    const tx = x0 + i, ty = y0 + j;
    const sx = (i - j + N) * (TW / 2), sy = (i + j) * (TH / 2) + TH / 2;
    const id = mapIn(map, tx, ty) ? map.tiles[ty][tx] : 'void';
    const t = RPG_TILES[id];
    if (!t) { isoFill(g, sx, sy, '#0a0d11'); continue; }
    if (id === 'rock') {
      t.draw(g, sx, sy, tx, ty);                     // каменное основание
      drawRockPeak(g, map, tx, ty, sx, sy);          // силуэт горы (глубина массива — в канве чанка)
    } else t.draw(g, sx, sy, tx, ty);
    tileBlends(g, map, tx, ty, sx, sy);              // переходные кромки к соседним ландшафтам
  }
  rec.j++;
}
function mapChunkStart(map, cx, cy) {
  const N = MAP_CHUNK;
  const cw = 2 * N * (TW / 2), chh = 2 * N * (TH / 2) + TH;
  const c = document.createElement('canvas');
  c.width = cw; c.height = chh;
  return { key: cx * 1000 + cy, cx: cx, cy: cy, j: 0, fc: c, g: c.getContext('2d'),
    cw: cw, chh: chh, ox: (cx * N - cy * N - N) * (TW / 2), oy: (cx * N + cy * N) * (TH / 2) };
}
// Сборка с бюджетом: дорисовываем ряды, пока не вышло время кадра; true — чанк готов
function mapChunkStep(map, rec, deadline) {
  while (rec.j < MAP_CHUNK) {
    mapChunkRow(map, rec);
    if (mapNowMs() >= deadline) break;
  }
  return rec.j >= MAP_CHUNK;
}
// Готовый чанк: уменьшаем вдвое и кладём в кэш, полноразмерный canvas сразу освобождаем
function mapChunkDone(map, rec) {
  const c = document.createElement('canvas');
  c.width = Math.ceil(rec.cw / 2); c.height = Math.ceil(rec.chh / 2);
  c.getContext('2d').drawImage(rec.fc, 0, 0, rec.cw, rec.chh, 0, 0, c.width, c.height);
  rec.fc.width = 0; rec.fc.height = 0;
  if (!map.chunks) map.chunks = {};
  map._chunkTick = (map._chunkTick || 0) + 1;
  map.chunks[rec.key] = { c: c, w: rec.cw, h: rec.chh, ox: rec.ox, oy: rec.oy, use: map._chunkTick };
  map._chunkN = (map._chunkN || 0) + 1;
  return map.chunks[rec.key];
}
// Синхронный готовый canvas чанка (для тестов/утилит; бой и редакторы рисуют через drawTerrainChunks)
function mapChunkCanvas(map, cx, cy) {
  if (!map.chunks) map.chunks = {};
  const key = cx * 1000 + cy;
  if (map.chunks[key]) return map.chunks[key].c;
  const rec = mapChunkStart(map, cx, cy);
  while (rec.j < MAP_CHUNK) mapChunkRow(map, rec);
  return mapChunkDone(map, rec).c;
}
// Отрисовка видимых чанков вокруг центра вида (vx,vy — мировые экранные координаты центра).
// Чанки вне кадра не строятся и не рисуются; недостающие собираются по одному с бюджетом времени.
function drawTerrainChunks(map, vx, vy) {
  const N = MAP_CHUNK;
  const cw = 2 * N * (TW / 2), chh = 2 * N * (TH / 2) + TH;
  const hw = RW / (2 * RPG_ZOOM), hh = RH / (2 * RPG_ZOOM);   // мир отдалён (RPG_ZOOM)
  const vx0 = vx - hw - 180, vx1 = vx + hw + 180, vy0 = vy - hh - 240, vy1 = vy + hh + 280;
  let tx0 = 999, tx1 = -999, ty0 = 999, ty1 = -999;
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
    const t = isoToTile(i ? vx1 : vx0, j ? vy1 : vy0);
    tx0 = Math.min(tx0, Math.floor(t.x)); tx1 = Math.max(tx1, Math.ceil(t.x));
    ty0 = Math.min(ty0, Math.floor(t.y)); ty1 = Math.max(ty1, Math.ceil(t.y));
  }
  tx0 -= 1; ty0 -= 1; tx1 += 1; ty1 += 1;
  const ax0 = Math.max(-1, Math.floor(tx0 / N)), ax1 = Math.min(Math.ceil(map.w / N), Math.floor(tx1 / N));
  const ay0 = Math.max(-1, Math.floor(ty0 / N)), ay1 = Math.min(Math.ceil(map.h / N), Math.floor(ty1 / N));
  if (!map.chunks) map.chunks = {};
  if (!map._chunkTick) map._chunkTick = 0;
  chunkVis.length = 0;
  let bestKey = 0, bestD = 1e18, bestCx = 0, bestCy = 0, hasBest = false, readyN = 0;
  for (let cy = ay0; cy <= ay1; cy++) {
    for (let cx = ax0; cx <= ax1; cx++) {
      const x0 = cx * N, y0 = cy * N;
      const ox = (x0 - y0 - N) * (TW / 2), oy = (x0 + y0) * (TH / 2);
      if (ox + cw < vx0 || ox > vx1 || oy + chh < vy0 || oy > vy1) continue;   // чанк вне кадра
      const key = cx * 1000 + cy;
      chunkVis.push((cx + 2) * 1024 + (cy + 2));
      const ch = map.chunks[key];
      if (ch) { ch.use = ++map._chunkTick; ctx.drawImage(ch.c, ch.ox, ch.oy, ch.w, ch.h); readyN++; continue; }
      const d = Math.abs(ox + cw / 2 - vx) + Math.abs(oy + chh / 2 - vy);
      if (d < bestD) { bestD = d; bestKey = key; bestCx = cx; bestCy = cy; hasBest = true; }
    }
  }
  // досборка: один недостающий чанк за кадр, рядами в пределах бюджета времени
  let rec = map._cb;
  if (rec && !map.chunks[rec.key]) {
    let vis = false;
    const enc = (rec.cx + 2) * 1024 + (rec.cy + 2);
    for (let i = 0; i < chunkVis.length; i++) if (chunkVis[i] === enc) { vis = true; break; }
    if (!vis) { if (rec.fc) { rec.fc.width = 0; rec.fc.height = 0; } rec = map._cb = null; }   // ушёл из кадра — бросаем
  }
  if (!rec && hasBest) rec = map._cb = mapChunkStart(map, bestCx, bestCy);
  if (rec) {
    const budget = readyN < 6 ? CHUNK_BUDGET_FAST_MS : CHUNK_BUDGET_MS;
    const done = map.chunks[rec.key] || (mapChunkStep(map, rec, mapNowMs() + budget) ? mapChunkDone(map, rec) : null);
    if (done) { map._cb = null; ctx.drawImage(done.c, done.ox, done.oy, done.w, done.h); }
    else if (rec.fc) ctx.drawImage(rec.fc, rec.ox, rec.oy, rec.cw, rec.chh);
  }
  // LRU: давно не видимые чанки освобождаем — память не растёт при беге по большой карте
  if ((map._chunkN || 0) > CHUNK_KEEP) {
    const keys = Object.keys(map.chunks);
    keys.sort(function (a, b) { return map.chunks[a].use - map.chunks[b].use; });
    const drop = keys.length - CHUNK_KEEP;
    for (let i = 0; i < drop; i++) {
      const ch = map.chunks[keys[i]];
      if (ch && ch.c) { ch.c.width = 0; ch.c.height = 0; }
      delete map.chunks[keys[i]];
    }
    map._chunkN = keys.length - drop;
  }
}
// Полный кэш карты (для миниатюр/тестов; на больших картах не используется)
function mapTerrainCanvas(map) {
  if (map.canvas) return map.canvas;
  const cw = Math.max(8, (map.w + map.h) * (TW / 2));
  const ch = Math.max(8, (map.w + map.h) * (TH / 2) + TH);
  const c = document.createElement('canvas');
  c.width = cw; c.height = ch;
  const g = c.getContext('2d');
  g.fillStyle = '#070a0d';
  g.fillRect(0, 0, cw, ch);
  for (let ty = 0; ty < map.h; ty++) {
    for (let tx = 0; tx < map.w; tx++) {
      const t = RPG_TILES[map.tiles[ty][tx]];
      const cx = (tx - ty + map.h) * (TW / 2);
      const cy = (tx + ty) * (TH / 2) + TH / 2;
      if (!t) { isoFill(g, cx, cy, '#0a0d11'); continue; }
      t.draw(g, cx, cy, tx, ty);
      tileBlends(g, map, tx, ty, cx, cy);              // переходные кромки к соседним ландшафтам
    }
  }
  map.canvas = c;
  return c;
}
// Миникарта (2 px на тайл) — тоже кэшируется
function mapMiniCanvas(map) {
  if (map.mini) return map.mini;
  const c = document.createElement('canvas');
  c.width = map.w * 2; c.height = map.h * 2;
  const g = c.getContext('2d');
  g.fillStyle = '#0a0d11'; g.fillRect(0, 0, c.width, c.height);
  for (let ty = 0; ty < map.h; ty++) {
    for (let tx = 0; tx < map.w; tx++) {
      const t = RPG_TILES[map.tiles[ty][tx]];
      if (!t || map.tiles[ty][tx] === 'void') continue;
      g.fillStyle = t.col || '#333';
      g.fillRect(tx * 2, ty * 2, 2, 2);
    }
  }
  map.mini = c;
  return c;
}

// ---- Части карты: «штамп» префаба в точку (ox,oy) — используется сборкой уровня и редактором ----
function mapStamp(map, partId, ox, oy) {
  const p = RPG_PARTS[partId];
  if (!p) return false;
  const rows = p.rows || [];
  for (let y = 0; y < rows.length; y++) {
    for (let x = 0; x < rows[y].length; x++) {
      const ch = rows[y][x];
      const tid = TILE_LEGEND[ch] || (p.legend && p.legend[ch]) || 'void';
      mapSet(map, ox + x, oy + y, tid);
    }
  }
  (p.objects || []).forEach(function (o) {
    const ob = { k: o.k, x: ox + o.x, y: oy + o.y };
    if (o.lay) ob.lay = o.lay;
    if (o.h && o.h !== 1) ob.h = clamp(o.h | 0, 1, 5);      // уровень высоты (стены/крыши/колонны)
    if (o.f) ob.f = 1;                                      // сторона стены для декора (0 — SE, 1 — SW)
    map.objects.push(ob);
  });
  (p.spawns || []).forEach(function (s) { map.spawns.push({ t: s.t, x: ox + s.x, y: oy + s.y, n: s.n || 1 }); });
  if (p.boss) map.boss = { t: p.boss.t, x: ox + p.boss.x, y: oy + p.boss.y };
  if (p.start) map.start = { x: ox + p.start.x, y: oy + p.start.y };
  mapRebuild(map);
  return true;
}

// ---- ЛЕНИВАЯ КАРТА v3: сплошные tiles/solid/ocells при чтении JSON НЕ строятся —
// чанк собирается по требованию (mapEnsureChunk), а сплошные массивы — при первом обращении к ним
// (map.tiles / map.solid / map.ocells…): старый код игры, редактор и тесты работают как раньше.
function mapNewLazy(w, h) {
  const m = { name: 'КАРТА', w: w, h: h, objects: [], spawns: [], boss: null, start: { x: 2, y: 2 },
              gen: '', seed: 0, canvas: null, mini: null, cacheKey: 0, chunked: 1, cd: {}, _cc: null };
  const L = ['tiles', 'solid', 'ocells', 'roofCells', 'roofRidgeCells'];
  for (let i = 0; i < L.length; i++) (function (k) {
    Object.defineProperty(m, k, { configurable: true, enumerable: true,
      get: function () { mapEnsureAll(m); return m[k]; },
      set: function (v) { Object.defineProperty(m, k, { value: v, writable: true, enumerable: true, configurable: true }); } });
  })(L[i]);
  return m;
}
// Собрать чанк (cx,cy) из данных v3: 32x32 тайлов + объекты чанка (кэшируется в map._cc)
function mapEnsureChunk(map, cx, cy) {
  if (!map || !map.cd) return null;
  const N = MAP_DCHUNK, key = mapChunkKey(cx, cy);
  if (!map._cc) map._cc = {};
  if (map._cc[key]) return map._cc[key];
  const rec = map.cd[key];
  if (!rec) return null;
  const s = mapRunDec(rec.rle || '');
  const tiles = [];
  for (let j = 0; j < N; j++) {
    const row = new Array(N);
    for (let i = 0; i < N; i++) row[i] = TILE_LEGEND[s.charAt(j * N + i)] || 'void';
    tiles.push(row);
  }
  map._cc[key] = { cx: cx, cy: cy, tiles: tiles, objs: rec.objs || [] };
  return map._cc[key];
}
// Собрать всю карту v3 в сплошные tiles/solid/ocells: по чанкам через mapEnsureChunk, затем mapRebuild
function mapEnsureAll(map) {
  if (!map || !map.chunked) return map;
  const N = MAP_DCHUNK, W = map.w, H = map.h;
  const tiles = [];
  for (let y = 0; y < H; y++) { const row = new Array(W); for (let x = 0; x < W; x++) row[x] = 'void'; tiles.push(row); }
  const cw = Math.ceil(W / N), chh = Math.ceil(H / N);
  for (let cy = 0; cy < chh; cy++) for (let cx = 0; cx < cw; cx++) {
    const ch = mapEnsureChunk(map, cx, cy);
    if (!ch) continue;
    for (let j = 0; j < N; j++) {
      const y = cy * N + j;
      if (y >= H) break;
      const src = ch.tiles[j], row = tiles[y];
      for (let i = 0; i < N; i++) { const x = cx * N + i; if (x < W) row[x] = src[i]; }
    }
  }
  map.chunked = 0;
  const L = ['tiles', 'solid', 'ocells', 'roofCells', 'roofRidgeCells'];   // снять ленивые свойства
  for (let i = 0; i < L.length; i++) { const d = Object.getOwnPropertyDescriptor(map, L[i]); if (d && d.get) delete map[L[i]]; }
  map._cc = null; map.cd = null;                                            // данные чанков больше не нужны
  map.tiles = tiles;
  mapRebuild(map);
  return map;
}

// ---- Сохранение/загрузка: JSON (файл, формат v3 — чанки 32x32) и localStorage ----
// Объект карты -> компактный массив [k, x, y, h?, lay?, f?]; разбор (и старый {k,x,y}) — mapObjUnpack
function mapObjPack(o) {
  const r = [o.k, o.x, o.y];
  const hh = (o.h && o.h !== 1) ? clamp(o.h | 0, 1, 5) : 0;     // уровень высоты стен/крыш/колонн (1..5)
  const ll = (o.lay && o.lay !== 2) ? clamp(o.lay | 0, 1, 3) : 0;   // слой (1 задний / 2 обычный / 3 передний)
  if (hh || ll || o.f) {
    r.push(hh, ll);
    if (o.f) r.push(1);                                        // декор на левой (SW) грани стены
  }
  return r;
}
function mapObjUnpack(o, m) {
  const arr = Array.isArray(o);
  const k = arr ? o[0] : o.k;
  if (!RPG_PROPS[k]) return null;
  const ob = { k: k, x: num(arr ? o[1] : o.x, 0), y: num(arr ? o[2] : o.y, 0) };
  const hh = arr ? o[3] : o.h, ll = arr ? o[4] : o.lay, ff = arr ? o[5] : o.f;
  if (ll && ll !== 2) ob.lay = clamp(ll | 0, 1, 3);
  if (hh && hh !== 1) ob.h = clamp(hh | 0, 1, 5);
  if (ff) ob.f = 1;
  m.objects.push(ob);
  return ob;
}
function mapToJSON(map) {
  if (map.chunked) mapEnsureAll(map);                          // v3-карта: сперва собрать из чанков
  const W = map.w, H = map.h, N = MAP_DCHUNK;
  const cw = Math.ceil(W / N), ch = Math.ceil(H / N);
  const byChunk = {};                                          // объекты — по чанкам своей клетки
  (map.objects || []).forEach(function (o) {
    if (o.dead) return;
    const cx = Math.floor(Math.round(o.x) / N), cy = Math.floor(Math.round(o.y) / N);
    const key = mapChunkKey(cx, cy);
    const b = byChunk[key] || (byChunk[key] = { cx: cx, cy: cy, list: [] });
    b.list.push(mapObjPack(o));
  });
  const chunks = [], done = {};
  for (let cy = 0; cy < ch; cy++) {
    for (let cx = 0; cx < cw; cx++) {
      let any = false, prev = '', run = 0, rle = '';
      for (let j = 0; j < N; j++) {
        const y = cy * N + j, row = y < H ? map.tiles[y] : null;
        for (let i = 0; i < N; i++) {
          const x = cx * N + i;
          const tid = (row && x < W) ? row[x] : 'void';
          if (tid !== 'void') any = true;
          const ch2 = TILE_CHAR[tid] || '.';
          if (ch2 === prev) { run++; continue; }
          if (run) rle += prev + (run > 1 ? run : '');
          prev = ch2; run = 1;
        }
      }
      if (run) rle += prev + (run > 1 ? run : '');
      const key = mapChunkKey(cx, cy), b = byChunk[key];
      done[key] = 1;
      if (!any && !b) continue;                                // пустой чанк не пишем
      chunks.push([cx, cy, rle, b ? b.list : []]);
    }
  }
  for (const key in byChunk) {                                 // объекты за краем карты — своим чанком
    if (done[key]) continue;
    const b = byChunk[key];
    chunks.push([b.cx, b.cy, '', b.list]);
  }
  return {
    v: 3, name: map.name, w: W, h: H, gen: map.gen || '', seed: map.seed || 0, chunks: chunks,
    spawns: map.spawns.map(function (s) { return { t: s.t, x: s.x, y: s.y, n: s.n || 1 }; }),
    boss: map.boss ? { t: map.boss.t, x: map.boss.x, y: map.boss.y } : null,
    start: { x: map.start.x, y: map.start.y }
  };
}
// Загрузка v3: только данные чанков (RLE тайлов + объекты) — сплошные массивы собираются лениво
function mapFromJSON3(data) {
  const m = mapNewLazy(data.w, data.h);
  m.name = String(data.name || 'КАРТА');
  m.gen = String(data.gen || ''); m.seed = data.seed | 0;
  (data.chunks || []).forEach(function (c) {
    if (!c || c.length < 2) return;
    const cx = c[0] | 0, cy = c[1] | 0;
    const raw = c[3] || [], objs = [];
    for (let i = 0; i < raw.length; i++) {
      const o = raw[i];
      if (!RPG_PROPS[Array.isArray(o) ? o[0] : o.k]) continue;
      objs.push(o);
      mapObjUnpack(o, m);
    }
    m.cd[mapChunkKey(cx, cy)] = { cx: cx, cy: cy, rle: String(c[2] || ''), objs: objs };
  });
  (data.spawns || []).forEach(function (s) { if (MONSTERS[s.t] || BOSSES[s.t]) m.spawns.push({ t: s.t, x: num(s.x, 0), y: num(s.y, 0), n: Math.max(1, s.n | 0) || 1 }); });
  if (data.boss && BOSSES[data.boss.t]) m.boss = { t: data.boss.t, x: num(data.boss.x, 0), y: num(data.boss.y, 0) };
  if (data.start) m.start = { x: num(data.start.x, 2), y: num(data.start.y, 2) };
  return m;
}
function mapFromJSON(data) {
  if (!data || !data.w || !data.h) return null;
  if (data.v >= 3 && data.chunks) return mapFromJSON3(data);   // v3: чанки 32x32 (ленивая сборка)
  if (!data.tiles) return null;                              // v2: сплошные строки тайлов
  const m = mapNew(data.w, data.h);
  m.name = String(data.name || 'КАРТА');
  for (let y = 0; y < m.h; y++) {
    const row = data.tiles[y] || '';
    for (let x = 0; x < m.w; x++) {
      const ch = row[x] || '.';
      m.tiles[y][x] = TILE_LEGEND[ch] || 'void';
    }
  }
  (data.objects || []).forEach(function (o) { mapObjUnpack(o, m); });
  (data.spawns || []).forEach(function (s) { if (MONSTERS[s.t] || BOSSES[s.t]) m.spawns.push({ t: s.t, x: num(s.x, 0), y: num(s.y, 0), n: Math.max(1, s.n | 0) || 1 }); });
  if (data.boss && BOSSES[data.boss.t]) m.boss = { t: data.boss.t, x: num(data.boss.x, 0), y: num(data.boss.y, 0) };
  if (data.start) m.start = { x: num(data.start.x, 2), y: num(data.start.y, 2) };
  mapRebuild(m);
  return m;
}
function num(v, def) { const n = +v; return isFinite(n) ? n : def; }
const RPG_MAP_KEY = 'rpg3_map';
function mapSave(map) {
  try { if (typeof localStorage !== 'undefined') localStorage.setItem(RPG_MAP_KEY, JSON.stringify(mapToJSON(map))); return true; } catch (e) { return false; }
}
function mapLoadSaved() {
  try {
    if (typeof localStorage === 'undefined') return null;
    const s = localStorage.getItem(RPG_MAP_KEY);
    if (s) return mapFromJSON(JSON.parse(s));
  } catch (e) { /* битое сохранение — берём встроенную карту */ }
  return null;
}
function mapClearSaved() {
  try { if (typeof localStorage !== 'undefined') localStorage.removeItem(RPG_MAP_KEY); } catch (e) { /* нет хранилища */ }
}
// Разрушаемые объекты рядом с точкой (для урона по площади/конусу)
function propsNear(map, x, y, r) {
  const out = [];
  if (!map || !map.ocells) return out;
  const tx0 = Math.round(x - r), tx1 = Math.round(x + r), ty0 = Math.round(y - r), ty1 = Math.round(y + r);
  for (let ty = ty0; ty <= ty1; ty++) {
    for (let tx = tx0; tx <= tx1; tx++) {
      if (!mapIn(map, tx, ty)) continue;
      const cell = map.ocells[ty * map.w + tx];
      if (!cell) continue;
      for (let i = 0; i < cell.length; i++) {
        const o = cell[i];
        if (o.dead || out.indexOf(o) >= 0) continue;
        const def = RPG_PROPS[o.k];
        if (!def || !def.hp) continue;
        const pad = def.block ? Math.max(def.block.w, def.block.h) / 2 : 0;
        if (Math.hypot(o.x - x, o.y - y) <= r + pad) out.push(o);
      }
    }
  }
  return out;
}

// Слой объекта (псевдо-глубина): 1 — задний план (под всеми), 2 — обычный (сортировка по Y),
// 3 — передний (поверх героев и монстров). По умолчанию — из описания объекта (RPG_PROPS[k].layer), иначе 2.
function propLayer(o) {
  if (!o) return 2;
  const def = RPG_PROPS[o.k];
  return clamp((o.lay | 0) || (def && def.layer) || 2, 1, 3);
}

// ---- Группы крыш (связные области крыш одного здания): карта клетка → номер группы (0 — не под крышей).
// Нужно, чтобы при заходе героя ВНУТРЬ здания крыша этого здания исчезала и было видно помещение.
// Считается один раз на версию карты (map.cacheKey) и кэшируется в map.roofG.
function mapRoofGroups(map) {
  if (!map || !map.roofCells) return null;
  if (map._roofKey === map.cacheKey && map.roofG) return map.roofG;
  const g = new Array(map.w * map.h);
  for (let i = 0; i < g.length; i++) g[i] = 0;
  let id = 0;
  const stack = [];
  const push = function (i) { if (!g[i] && map.roofCells[i]) { g[i] = id; stack.push(i); } };
  for (let ty = 0; ty < map.h; ty++) {
    for (let tx = 0; tx < map.w; tx++) {
      const i0 = ty * map.w + tx;
      if (g[i0] || !map.roofCells[i0]) continue;
      id++;
      g[i0] = id; stack.push(i0);
      while (stack.length) {
        const c = stack.pop(), cx = c % map.w, cy = (c - cx) / map.w;
        if (cx > 0) push(c - 1);
        if (cx < map.w - 1) push(c + 1);
        if (cy > 0) push(c - map.w);
        if (cy < map.h - 1) push(c + map.w);
      }
    }
  }
  map.roofG = g; map._roofKey = map.cacheKey;
  return g;
}
// ---- Скаты крыши: для каждой клетки крыши — расстояние в рядах до конька (0 — конёк, 1.. — ниже ряд).
// Крыши без конька (сараи/пристройки) — плоские (0). Высота ряда учитывается в propGeom (render.js):
// дальние от конька ряды опускаются → крыша становится шатровой/трапециевидной, как у хижины.
function mapRoofSlope(map) {
  if (!map || !map.roofCells) return null;
  if (map._slopeKey === map.cacheKey && map.roofSlope) return map.roofSlope;
  const N = map.w * map.h, d = new Int8Array(N), q = [];
  const rc = map.roofCells, rr = map.roofRidgeCells || rc;
  for (let i = 0; i < N; i++) {
    if (!rc[i]) { d[i] = -1; continue; }
    if (rr[i]) { d[i] = 0; q.push(i); } else d[i] = 99;
  }
  for (let qi = 0; qi < q.length; qi++) {
    const c = q[qi], cx = c % map.w, cy = (c - cx) / map.w, cd = d[c];
    if (cd >= 12) continue;
    const nb = [cx > 0 ? c - 1 : -1, cx < map.w - 1 ? c + 1 : -1, cy > 0 ? c - map.w : -1, cy < map.h - 1 ? c + map.w : -1];
    for (let k = 0; k < 4; k++) {
      const ni = nb[k];
      if (ni < 0 || !rc[ni] || d[ni] <= cd + 1) continue;
      d[ni] = cd + 1; q.push(ni);
    }
  }
  for (let i = 0; i < N; i++) if (d[i] === 99) d[i] = 0;   // крыши без конька — ровные
  map.roofSlope = d; map._slopeKey = map.cacheKey;
  return d;
}
// ---- Подъём двускатной крыши: наибольший скат в группе крыш (в рядах). Свес (самый нижний ряд) ложится
// на верх стен, а конёк поднимается выше на (peak - ряд) * roofSlope — как у хижины: скаты спускаются от
// конька к свесу, не проваливаясь внутрь стен. Кэшируется на версию карты (map.cacheKey).
function mapRoofPeak(map) {
  if (!map || !map.roofCells) return null;
  if (map._peakKey === map.cacheKey && map.roofPeak) return map.roofPeak;
  const sl = mapRoofSlope(map), g = mapRoofGroups(map);
  const out = new Int8Array(map.w * map.h);
  if (sl && g) {
    const mx = {};
    for (let i = 0; i < out.length; i++) {
      const gi = g[i];
      if (!gi || !map.roofCells[i]) continue;
      const d = sl[i];
      if (mx[gi] == null || d > mx[gi]) mx[gi] = d;
    }
    for (let i = 0; i < out.length; i++) { const gi = g[i]; out[i] = (gi && mx[gi] != null) ? mx[gi] : 0; }
  }
  map.roofPeak = out; map._peakKey = map.cacheKey;
  return out;
}

// Модель объекта с учётом авто-вариантов стены и УРОВНЯ ВЫСОТЫ: на углах/Т-стыках/концах — пилон (wallPost),
// в пролётах — вариант по месту (плющ/трещины/мох/бойница/факел); для стен/колонн с hgtLvl по o.h (1..4)
// строится модель той же стены нужной высоты (rpgArtModel). Результат кэшируется.
// ПРАВИЛО СТРОЙКИ: hgtLvl-объекты (стены, крыши, колонны) не ниже RPG_WALL_MIN (×3 = 144 px = 2 роста героя)
const propLvl = function (o) { return clamp(Math.max((o && (o.h | 0)) || 1, RPG_WALL_MIN), 1, 5); };
const propWallH = function (o) { return RPG_WALL_H[propLvl(o) - 1]; };
function rpgArtModel(id, mid, lvl) {
  const a = RPG_ART[mid];
  if (!a || RPG_MODELS[id]) return;
  const o = {};
  for (const k in a.art) o[k] = a.art[k];
  o.hgt = RPG_WALL_H[clamp(lvl | 0, 1, 5) - 1];
  RPGModel(id, { name: a.name, kind: 'prop', scale: 2, pal: a.pal, frames: { idle: [a.paint(o)] } });
}
function propModelId(map, o) {
  const def = RPG_PROPS[o.k];
  if (!def) return null;
  const needAuto = !!(def.auto || def.autoCorner);
  const needH = !!(def.hgtLvl && propLvl(o) > 1);
  const needEave = !!(def.roof && def.eave);              // край крыши (свес) — вариант с фартуком
  const needFar = !!(def.roof && def.far);                // дальний скат (в тени) — свой вариант плиты
  if (!needAuto && !needH && !needEave && !needFar) return def.model;
  const key = map.cacheKey, lvl = propLvl(o);
  if (o._mk === key && o._mkl === lvl && o._mid) return o._mid;
  let mid = def.model;
  if (needEave || needFar) {
    const ti = Math.round(o.x), tj = Math.round(o.y), fx = ti, fy = tj + 1;
    let has = false;                                      // впереди по экрану (слой +y) есть крыша?
    if (mapIn(map, fx, fy) && map.ocells) {
      const cell = map.ocells[fy * map.w + fx];
      if (cell) for (let i = 0; i < cell.length; i++) {
        const q = cell[i];
        if (q === o || q.dead) continue;
        const qd = RPG_PROPS[q.k];
        if (qd && qd.roof) { has = true; break; }
      }
    }
    if (!has && RPG_MODELS[def.eave]) mid = def.eave;     // крайний ряд ската — свес
    else if (needFar && RPG_MODELS[def.far]) {            // скат, уходящий от зрителя (конёк ниже/правее) — в тени
      const sl = mapRoofSlope(map);
      if (sl && mapIn(map, ti, tj)) {
        const d0 = sl[tj * map.w + ti];
        const nb = function (dx, dy) { const x = ti + dx, y = tj + dy; return mapIn(map, x, y) ? sl[y * map.w + x] : -1; };
        if (d0 > 0 && (nb(0, 1) === d0 - 1 || nb(1, 0) === d0 - 1)) mid = def.far;
      }
    }
  }
  if (needAuto) {
    const tx = Math.round(o.x), ty = Math.round(o.y);
    const wallAt = function (dx, dy) {
      const x = tx + dx, y = ty + dy;
      if (!mapIn(map, x, y) || !map.ocells) return false;
      const cell = map.ocells[y * map.w + x];
      if (!cell) return false;
      for (let i = 0; i < cell.length; i++) {
        const q = cell[i];
        if (q === o || q.dead) continue;
        const qd = RPG_PROPS[q.k];
        if (qd && qd.wall) return true;
      }
      return false;
    };
    const wpx = wallAt(1, 0), wnx = wallAt(-1, 0), wpy = wallAt(0, 1), wny = wallAt(0, -1);
    const cnt = (wpx ? 1 : 0) + (wnx ? 1 : 0) + (wpy ? 1 : 0) + (wny ? 1 : 0);
    if (def.autoCorner && ((wpx || wnx) && (wpy || wny)) || def.autoCorner && cnt === 1) {
      if (RPG_MODELS[def.autoCorner]) mid = def.autoCorner;
    } else if (def.auto && def.auto.length > 1) {
      const k = Math.floor(rpgHash(tx, ty, 7) * def.auto.length) % def.auto.length;
      if (RPG_MODELS[def.auto[k]]) mid = def.auto[k];
    }
  }
  if (def.hgtLvl && propLvl(o) > 1 && RPG_ART[mid]) {
    const hid = mid + ':h' + propLvl(o);
    if (!RPG_MODELS[hid]) rpgArtModel(hid, mid, propLvl(o));
    if (RPG_MODELS[hid]) mid = hid;
  }
  o._mk = key; o._mkl = lvl; o._mid = mid;
  return mid;
}
// Слой отрисовки внутри тика глубины: стена → декор на ней → крыша (по Y сортируются одинаково)
function propZ(def) {
  if (!def) return 0;
  return def.decor ? 1 : (def.roof ? 2 : 0);
}

// Текущая карта игры: сохранённая из редактора или встроенная большая карта (rpg/maps/level2.js),
// а если её нет — первый уровень (rpg/maps/level1.js)
function defaultMap() {
  const saved = mapLoadSaved();
  if (saved) return saved;
  if (typeof buildLevel2 === 'function') return buildLevel2();
  return buildLevel1();
}
// ---- Список встроенных уровней (выбор карты в меню отряда): у каждого свой босс ----
// 0 — главная карта (КОРОЛЕВСТВО, Безумный Король), 1 — первый уровень, 2..4 — дуги с новыми боссами.
const RPG_LEVELS = [
  { name: 'КОРОЛЕВСТВО (ДУГА)', build: function () { return defaultMap(); } },
  { name: 'ПРОКЛЯТЫЕ ЗЕМЛИ',    build: function () { return typeof buildLevel1 === 'function' ? buildLevel1() : defaultMap(); } },
  { name: 'ДУГА МОГИЛ',         build: function () { return typeof buildLevel3 === 'function' ? buildLevel3() : defaultMap(); } },
  { name: 'ЛЕСНОЕ КОЛЬЦО',      build: function () { return typeof buildLevel4 === 'function' ? buildLevel4() : defaultMap(); } },
  { name: 'ПЕПЕЛЬНАЯ ДУГА',     build: function () { return typeof buildLevel5 === 'function' ? buildLevel5() : defaultMap(); } },
  { name: 'ВОЙНА КОРОЛЕВСТВ',   build: function () { return typeof buildWarMap === 'function' ? buildWarMap() : defaultMap(); } }
];
function levelMap(i) {
  const L = RPG_LEVELS[clamp(i | 0, 0, RPG_LEVELS.length - 1)];
  if (!L) return defaultMap();
  try { return L.build(); } catch (e) { return defaultMap(); }
}

