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
function mapGet(m, x, y) { return mapTileAt(m, x, y); }
function mapSet(m, x, y, id) { mapTileSet(m, x, y, id); }
// Пересчёт «твёрдых» клеток под объектами (дом, дерево, стена...) и сброс кэшей отрисовки.
// map.ocells — быстрый поиск объекта по тайлу (снаряды/разрушаемые объекты): клетки хранят ссылки на объекты.
function mapRebuild(map) {
  if (map.chunked) {                             // v3-карта: сплошные массивы НЕ строим — чанки пересоберутся по требованию
    map._cc = null; map._ccN = 0; map._oi = null; map._rf = null; map._rfKey = -1;
    map.canvas = null; map.chunks = null; map.mini = null; map._cb = null; map._chunkN = 0;
    map._og = null; map._ogKey = -1; map._roofKey = -1; map._slopeKey = -1; map._peakKey = -1;
    map.cacheKey = (map.cacheKey || 0) + 1;
    map.dirty = false;
    return;
  }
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
  if (map.deltas) for (const k in map.deltas) { if (map.deltas[k]) map.deltas[k].gone = null; }   // дельта: разрушенные снова целы
  mapRebuild(map);
}
// Объект в клетке (живой, из списка ocells — через фасад чанков)
function propInCell(map, x, y) {
  const cell = mapCellObjs(map, x, y);
  if (cell) for (let i = 0; i < cell.length; i++) if (!cell[i].dead) return cell[i];
  return null;
}
// Простреливаемость: возвращает препятствие для снаряда или null (путь свободен).
// Вода и низкие кусты пропускают снаряды (tile.shot / prop.shot); разрушаемые объекты можно пробить.
function shotBlocked(map, x, y) {
  const tx = Math.round(x), ty = Math.round(y);
  if (!mapIn(map, tx, ty)) return { prop: null, tile: true };
  const tid = mapTileAt(map, tx, ty), td = RPG_TILES[tid];
  if (!td) return { prop: null, tile: true };
  if (td.walk === false && !td.shot) return { prop: null, tile: true };
  const cell = mapCellObjs(map, tx, ty);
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
// Объект разрушен/открыт (dead): убрать из клеток, «твёрдости» и индекса — без mapRebuild (земля не перерисовывается)
function mapPropGone(map, o) {
  const def = RPG_PROPS[o.k];
  if (!map || !def) return;
  if (map.chunked) {                                // v3: пишем в дельту чанка — правка переживёт выгрузку чанка
    const N = MAP_DCHUNK, cx = Math.floor(Math.round(o.x) / N), cy = Math.floor(Math.round(o.y) / N);
    const dl = mapDelta(map, cx, cy);
    if (dl.gone) { if (dl.gone.indexOf(o) < 0) dl.gone.push(o); } else dl.gone = [o];
    mapChunksTouch(map, o, def);                    // загруженные чанки объекта пересоберутся без него
    map.cacheKey = (map.cacheKey || 0) + 1;
    map._rf = null; map._rfKey = -1;
    return;
  }
  if (!map.ocells) return;
  mapPropTouch(map, o, def);
}
// Объект добавлен в готовую карту (лодка/проход после босса): сам встаёт в map.objects + дельта чанка (v3)
function mapPropAdd(map, o) {
  const def = RPG_PROPS[o.k];
  if (!map || !def) { mapRebuild(map); return; }
  if (map.objects && map.objects.indexOf(o) < 0) map.objects.push(o);
  if (map.chunked) {
    const N = MAP_DCHUNK, cx = Math.floor(Math.round(o.x) / N), cy = Math.floor(Math.round(o.y) / N);
    const dl = mapDelta(map, cx, cy);
    if (dl.add) { if (dl.add.indexOf(o) < 0) dl.add.push(o); } else dl.add = [o];
    const idx = mapObjIndex(map), key = mapChunkKey(cx, cy);
    const l = idx[key] || (idx[key] = []);
    if (l.indexOf(o) < 0) l.push(o);
    mapChunksTouch(map, o, def);
    map.cacheKey = (map.cacheKey || 0) + 1;
    map._rf = null; map._rfKey = -1;
    return;
  }
  if (!map.ocells) { mapRebuild(map); return; }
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

// ---- Проходимость: тайл (RPG_TILES[id].walk) + объекты (mapSolidAt) ----
function tileWalk(id) { const t = RPG_TILES[id]; return !t || t.walk !== false; }
function cellBlocked(map, x, y) {
  const tx = Math.round(x), ty = Math.round(y);
  if (!mapIn(map, tx, ty)) return true;
  if (!tileWalk(mapTileAt(map, tx, ty))) return true;
  return mapSolidAt(map, tx, ty);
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
// v3-карты (chunked) хранят индекс НА ЧАНК (4x4 клетки на чанк 32x32) и строят его только для видимых чанков.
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
// Индекс объектов ЧАНКА v3-карты (клетки OBJ_CELL внутри чанка 32x32): строится по требованию и живёт в чанке
function mapChunkGrid(map, rec) {
  const per = MAP_DCHUNK / OBJ_CELL, key = rec.key, cells = new Array(per * per);
  const list = mapObjIndex(map)[key];
  const dl = map.deltas ? map.deltas[key] : null, gone = dl && dl.gone ? dl.gone : null;
  if (list) {
    const x0 = rec.cx * MAP_DCHUNK, y0 = rec.cy * MAP_DCHUNK;
    for (let i = 0; i < list.length; i++) {
      const o = list[i], def = RPG_PROPS[o.k];
      if (!def || o.dead) continue;
      if (gone && gone.indexOf(o) >= 0) continue;
      const gx = Math.floor(o.x / OBJ_CELL) - Math.floor(x0 / OBJ_CELL);
      const gy = Math.floor(o.y / OBJ_CELL) - Math.floor(y0 / OBJ_CELL);
      if (gx < 0 || gy < 0 || gx >= per || gy >= per) continue;
      const k = gy * per + gx;
      let cell = cells[k];
      if (!cell) cell = cells[k] = [];
      const sy = entSY(o);
      cell.push({ type: 'prop', o: o, def: def, sx: entSX(o), sy: sy, y: sy, lay: propLayer(o), z: propZ(def) });
    }
  }
  for (let i = 0; i < cells.length; i++) if (cells[i]) cells[i].sort(rpgObjCmp);
  rec.grid = cells; rec.gridKey = map.cacheKey;
  return cells;
}
// Клетка пространственного индекса (cx,cy в единицах OBJ_CELL) — общий вход для сплошных и чанковых карт
function mapObjCellAt(map, cx, cy) {
  if (!map || cx < 0 || cy < 0) return null;
  if (!map.chunked) {
    const g = mapObjGrid(map);
    if (!g || cx >= g.cw || cy >= g.ch) return null;
    return g.cells[cy * g.cw + cx];
  }
  const per = MAP_DCHUNK / OBJ_CELL, qx = Math.floor(cx / per), qy = Math.floor(cy / per);
  const rec = mapEnsureChunk(map, qx, qy);
  if (!rec) return null;
  if (!rec.grid || rec.gridKey !== map.cacheKey) mapChunkGrid(map, rec);
  return rec.grid[(cy - qy * per) * per + (cx - qx * per)] || null;
}
// Объекты, чьи опорные точки попадают в видимый прямоугольник вокруг центра вида (vx,vy);
// padX/padUp/padDown — поля кадра (высокие деревья/стены видны и за пределами ромба кадра).
// Возвращает число записанных в out[] элементов (ссылки на элементы индекса — без копий и мусора).
function mapQueryObjs(map, vx, vy, padX, padUp, padDown, out) {
  if (!map) return 0;
  const g = map.chunked ? null : mapObjGrid(map);
  if (!map.chunked && !g) return 0;
  const gcw = g ? g.cw : Math.ceil(map.w / OBJ_CELL), gch = g ? g.ch : Math.ceil(map.h / OBJ_CELL);
  const hvw = RW / (2 * RPG_ZOOM), hvh = RH / (2 * RPG_ZOOM);
  const x0 = vx - hvw - padX, x1 = vx + hvw + padX;
  const y0 = vy - hvh - padUp, y1 = vy + hvh + padDown;
  const a0 = x0 / (TW / 2), a1 = x1 / (TW / 2);
  const b0 = (y0 - TH / 2) / (TH / 2), b1 = (y1 - TH / 2) / (TH / 2);
  const cx0 = Math.max(0, Math.floor((a0 + b0) / 2 / OBJ_CELL)), cx1 = Math.min(gcw - 1, Math.floor((a1 + b1) / 2 / OBJ_CELL));
  const cy0 = Math.max(0, Math.floor((b0 - a1) / 2 / OBJ_CELL)), cy1 = Math.min(gch - 1, Math.floor((b1 - a0) / 2 / OBJ_CELL));
  let n = 0;
  for (let cy = cy0; cy <= cy1; cy++) {
    for (let cx = cx0; cx <= cx1; cx++) {
      const cell = g ? g.cells[cy * gcw + cx] : mapObjCellAt(map, cx, cy);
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
  const id = mapTileAt(map, tx, ty);
  if (!id || id === 'void' || !RPG_TILES[id]) return;
  for (let d = 0; d < 4; d++) {
    const nx = tx + (d === 0 ? 1 : d === 2 ? -1 : 0), ny = ty + (d === 1 ? 1 : d === 3 ? -1 : 0);
    const nb = mapTileAt(map, nx, ny);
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
    if (mapTileAt(map, x, y) === 'rock') n++;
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
  // канва 16x16 целиком лежит в одном чанке данных 32x32 — берём его один раз (без вызова фасада на тайл)
  const ch = map.chunked ? mapEnsureChunk(map, x0 >> 5, y0 >> 5) : null;
  for (let i = 0; i < N; i++) {
    const tx = x0 + i, ty = y0 + j;
    const sx = (i - j + N) * (TW / 2), sy = (i + j) * (TH / 2) + TH / 2;
    const id = ch ? ch.tiles[ty & 31][tx & 31] : mapTileAt(map, tx, ty);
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
  // поле кадра — с запасом на полутайл ромба и кайму перехода (не тянем лишние чанки данных в окно 3x3)
  const vx0 = vx - hw - 64, vx1 = vx + hw + 64, vy0 = vy - hh - 64, vy1 = vy + hh + 64;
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
      const t = RPG_TILES[mapTileAt(map, tx, ty)];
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
      const tid = mapTileAt(map, tx, ty), t = RPG_TILES[tid];
      if (!t || tid === 'void') continue;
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

// ---- ЧАНКОВЫЙ ФАСАД КАРТЫ v3: чанк 32x32 несёт тайлы + solid/ocells/крыши/индекс объектов, собирается
// по требованию (mapEnsureChunk), окно 3x3 чанка вокруг героя (mapEnsureAround), LRU MAP_CHUNK_KEEP
// (выгрузка освобождает память). Сплошные tiles/solid/ocells на всю карту НЕ выделяются: игра, рендер и
// редактор читают через mapTileAt/mapTileSet/mapSolidAt/mapCellObjs/mapObjCellAt. Дельта-слой map.deltas
// (по чанкам: правки тайлов, разрушенные/поставленные объекты) переживает выгрузку чанка.
// v2-карты и собранные mapNew — сплошные (map.chunked не задан): фасад работает по их массивам.
const MAP_CHUNK_KEEP = 25;                        // сколько чанков данных держим (окно 3x3 + запас на кадр)
function mapNewLazy(w, h) {
  const m = { name: 'КАРТА', w: w, h: h, objects: [], spawns: [], boss: null, start: { x: 2, y: 2 },
              gen: '', seed: 0, canvas: null, mini: null, cacheKey: 0, chunked: 1, cd: {}, deltas: {},
              _cc: null, _ccN: 0, _ctick: 0, _oi: null, _rf: null, _rfKey: -1 };
  const L = ['tiles', 'solid', 'ocells', 'roofCells', 'roofRidgeCells'];
  for (let i = 0; i < L.length; i++) (function (k) {
    Object.defineProperty(m, k, { configurable: true, enumerable: true,
      get: function () { mapEnsureAll(m); return m[k]; },
      set: function (v) { Object.defineProperty(m, k, { value: v, writable: true, enumerable: true, configurable: true }); } });
  })(L[i]);
  return m;
}
// Дельта чанка (cx,cy): {t: {индекс 0..1023: id тайла}, gone: [разрушенные/открытые], add: [поставленные]}
function mapDelta(map, cx, cy) {
  if (!map.deltas) map.deltas = {};
  const key = mapChunkKey(cx, cy);
  return map.deltas[key] || (map.deltas[key] = { t: null, gone: null, add: null });
}
// Индекс объектов по чанку хранения (якорь объекта): key -> [объекты]; сбрасывается в mapRebuild
function mapObjIndex(map) {
  if (map._oi) return map._oi;
  const N = MAP_DCHUNK, out = {}, list = map.objects || [];
  for (let i = 0; i < list.length; i++) {
    const o = list[i];
    const key = mapChunkKey(Math.floor(Math.round(o.x) / N), Math.floor(Math.round(o.y) / N));
    (out[key] || (out[key] = [])).push(o);
  }
  map._oi = out;
  return out;
}
// Сбросить загруженные чанки, которые задевает объект (пересоберутся с учётом правки)
function mapChunksTouch(map, o, def) {
  if (!map || !map._cc) return;
  const N = MAP_DCHUNK;
  let x0 = Math.round(o.x), x1 = x0, y0 = Math.round(o.y), y1 = y0;
  if (def && def.block) {
    x0 = Math.round(o.x - def.block.w / 2) - 1; x1 = Math.round(o.x + def.block.w / 2) + 1;
    y0 = Math.round(o.y - def.block.h / 2) - 1; y1 = Math.round(o.y + def.block.h / 2) + 1;
  }
  for (let cy = Math.floor(y0 / N); cy <= Math.floor(y1 / N); cy++)
    for (let cx = Math.floor(x0 / N); cx <= Math.floor(x1 / N); cx++) mapDropChunk(map, cx, cy);
}
// Сборка чанка (cx,cy): тайлы из RLE + дельта тайлов; объекты из индекса (±1 чанк) + дельта; solid/ocells/крыши
function mapChunkBuild(map, cx, cy, key) {
  const N = MAP_DCHUNK, N2 = N * N;
  const d = map.cd ? map.cd[key] : null;
  const s = mapRunDec(d && d.rle ? d.rle : '');
  const rec = { cx: cx, cy: cy, key: key, tiles: [], solid: new Uint8Array(N2), ocells: new Array(N2),
                roof: new Uint8Array(N2), ridge: new Uint8Array(N2), grid: null, gridKey: -1, use: ++map._ctick };
  for (let j = 0; j < N; j++) {
    const row = new Array(N);
    for (let i = 0; i < N; i++) row[i] = TILE_LEGEND[s.charAt(j * N + i)] || 'void';
    rec.tiles.push(row);
  }
  const dl = map.deltas ? map.deltas[key] : null;
  if (dl && dl.t) for (const q in dl.t) { const k = q | 0; rec.tiles[(k / N) | 0][k % N] = dl.t[q]; }
  const solid = rec.solid, ocells = rec.ocells, roof = rec.roof, ridge = rec.ridge;
  const x0 = cx * N, y0 = cy * N, idx = mapObjIndex(map);
  const list = [];
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const l = idx[mapChunkKey(cx + dx, cy + dy)];
    if (l) for (let i = 0; i < l.length; i++) list.push(l[i]);
  }
  if (dl && dl.add) for (let i = 0; i < dl.add.length; i++) if (list.indexOf(dl.add[i]) < 0) list.push(dl.add[i]);
  const gone = dl && dl.gone ? dl.gone : null;
  for (let i = 0; i < list.length; i++) {
    const o = list[i];
    if (o.dead || (gone && gone.indexOf(o) >= 0)) continue;
    const def = RPG_PROPS[o.k];
    if (!def) continue;
    const ti = Math.round(o.x), tj = Math.round(o.y);
    if (ti >= x0 && ti < x0 + N && tj >= y0 && tj < y0 + N) {          // якорь объекта — в этом чанке
      const ci = (tj - y0) * N + (ti - x0);
      if (!ocells[ci]) ocells[ci] = [];
      ocells[ci].push(o);
      if (def.roof) { roof[ci] = 1; if (def.ridge) ridge[ci] = 1; }
    }
    if (!def.block) continue;
    const hw = def.block.w / 2, hh = def.block.h / 2;
    for (let ty = Math.round(o.y - hh) - 1; ty <= Math.round(o.y + hh) + 1; ty++) {
      if (ty < y0 || ty >= y0 + N) continue;
      for (let tx = Math.round(o.x - hw) - 1; tx <= Math.round(o.x + hw) + 1; tx++) {
        if (tx < x0 || tx >= x0 + N) continue;
        if (!(Math.abs(tx - o.x) < hw - 0.01 && Math.abs(ty - o.y) < hh - 0.01)) continue;
        const ci = (ty - y0) * N + (tx - x0);
        solid[ci] = 1;
        if (tx !== ti || ty !== tj) {
          if (!ocells[ci]) ocells[ci] = [];
          if (ocells[ci].indexOf(o) < 0) ocells[ci].push(o);
        }
      }
    }
  }
  return rec;
}
// Загрузить/получить чанк данных (cx,cy); лишние чанки выгружаются (LRU) — память не растёт
function mapEnsureChunk(map, cx, cy) {
  if (!map || !map.chunked) return null;
  const N = MAP_DCHUNK;
  if (cx < 0 || cy < 0 || cx * N >= map.w || cy * N >= map.h) return null;
  if (!map._cc) { map._cc = {}; map._ccN = 0; }
  const key = mapChunkKey(cx, cy);
  let rec = map._cc[key];
  if (rec) { rec.use = ++map._ctick; return rec; }
  rec = mapChunkBuild(map, cx, cy, key);
  map._cc[key] = rec; map._ccN = (map._ccN || 0) + 1;
  if (map._ccN > MAP_CHUNK_KEEP) mapChunkPrune(map);
  return rec;
}
// Выгрузка чанка данных: массивы освобождаются, дельта и данные чанка (cd) остаются
function mapDropChunk(map, cx, cy) {
  if (!map || !map._cc) return;
  const key = mapChunkKey(cx, cy), rec = map._cc[key];
  if (!rec) return;
  rec.tiles = null; rec.solid = null; rec.ocells = null; rec.roof = null; rec.ridge = null; rec.grid = null;
  delete map._cc[key];
  map._ccN = Math.max(0, (map._ccN || 1) - 1);
}
// LRU: оставить MAP_CHUNK_KEEP самых свежих чанков данных
function mapChunkPrune(map) {
  if (!map || !map._cc) return;
  const keys = Object.keys(map._cc);
  if (keys.length <= MAP_CHUNK_KEEP) { map._ccN = keys.length; return; }
  keys.sort(function (a, b) { return map._cc[a].use - map._cc[b].use; });
  const drop = keys.length - MAP_CHUNK_KEEP;
  for (let i = 0; i < drop; i++) { const r = map._cc[keys[i]]; if (r) mapDropChunk(map, r.cx, r.cy); }
}
// Окно 3x3 чанка вокруг точки (x,y в тайлах) + LRU; зовётся из playerUpdate и renderPlay.
// Тот же чанк становится центром окна крыш (mapRoofField): одна таблица крыш на кадр вместо сплошной.
function mapEnsureAround(map, x, y) {
  if (!map || !map.chunked) return;
  const N = MAP_DCHUNK, cx = Math.floor(x / N), cy = Math.floor(y / N);
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) mapEnsureChunk(map, cx + dx, cy + dy);
  if ((map._ccN || 0) > MAP_CHUNK_KEEP) mapChunkPrune(map);
  if (map._rfcx !== cx || map._rfcy !== cy) { map._rfcx = cx; map._rfcy = cy; map._rf = null; }
}
// Погасить канвы ландшафта, задетые правкой тайла (x,y): только нужные чанки 16x16 — соседи ±5 тайлов
// (переходные кромки ±1 и глубина горного силуэта ±5), остальные готовые канвы остаются в кэше.
function mapChunksDrop(map, x, y) {
  if (!map.chunks) return;
  const N = MAP_CHUNK, c0 = Math.floor((x - 5) / N), c1 = Math.floor((x + 5) / N);
  const r0 = Math.floor((y - 5) / N), r1 = Math.floor((y + 5) / N);
  for (let cy = r0; cy <= r1; cy++) for (let cx = c0; cx <= c1; cx++) {
    const key = cx * 1000 + cy, ch = map.chunks[key];
    if (!ch) continue;
    try { if (ch.c) ch.c.width = 0; } catch (e) { /* канва уже освобождена */ }
    delete map.chunks[key];
    if (map._chunkN) map._chunkN--;
    if (map._cb && map._cb.key === key) map._cb = null;      // недостроенный чанк тоже гасим
  }
}
// ---- ФАСАД ЧТЕНИЯ/ПРАВКИ КЛЕТОК (сплошные и чанковые карты одинаково) ----
function mapTileAt(map, x, y) {
  const tx = Math.round(x), ty = Math.round(y);
  if (!map || tx < 0 || ty < 0 || tx >= map.w || ty >= map.h) return 'void';
  if (!map.chunked) return map.tiles[ty][tx];
  const rec = mapEnsureChunk(map, tx >> 5, ty >> 5);
  return rec ? rec.tiles[ty & 31][tx & 31] : 'void';
}
function mapTileSet(map, x, y, id) {
  const tx = Math.round(x), ty = Math.round(y);
  if (!map || !mapIn(map, tx, ty)) return;
  if (!map.chunked) { map.tiles[ty][tx] = id; map.dirty = true; return; }
  const N = MAP_DCHUNK, cx = tx >> 5, cy = ty >> 5, key = mapChunkKey(cx, cy);
  const dl = mapDelta(map, cx, cy);
  if (!dl.t) dl.t = {};
  dl.t[(ty & 31) * N + (tx & 31)] = id;                      // дельта тайла — переживёт выгрузку чанка
  const rec = map._cc ? map._cc[key] : null;
  if (rec) { rec.tiles[ty & 31][tx & 31] = id; }
  mapChunksDrop(map, tx, ty);                                // канвы ландшафта: только задетые чанки
  map._rf = null; map._rfKey = -1;
  map.dirty = true;
}
function mapSolidAt(map, x, y) {
  const tx = Math.round(x), ty = Math.round(y);
  if (!map || tx < 0 || ty < 0 || tx >= map.w || ty >= map.h) return false;
  if (!map.chunked) return !!(map.solid && map.solid[ty] && map.solid[ty][tx]);
  const rec = mapEnsureChunk(map, tx >> 5, ty >> 5);
  return !!(rec && rec.solid[(ty & 31) * MAP_DCHUNK + (tx & 31)]);
}
function mapCellObjs(map, x, y) {
  const tx = Math.round(x), ty = Math.round(y);
  if (!map || tx < 0 || ty < 0 || tx >= map.w || ty >= map.h) return null;
  if (!map.chunked) return map.ocells ? map.ocells[ty * map.w + tx] : null;
  const rec = mapEnsureChunk(map, tx >> 5, ty >> 5);
  return rec ? rec.ocells[(ty & 31) * MAP_DCHUNK + (tx & 31)] : null;
}
function mapRoofAt(map, x, y) {
  const tx = Math.round(x), ty = Math.round(y);
  if (!map || tx < 0 || ty < 0 || tx >= map.w || ty >= map.h) return 0;
  if (!map.chunked) return (map.roofCells && map.roofCells[ty * map.w + tx]) ? 1 : 0;
  const rec = mapEnsureChunk(map, tx >> 5, ty >> 5);
  return rec ? rec.roof[(ty & 31) * MAP_DCHUNK + (tx & 31)] : 0;
}
// Собрать всю карту v3 в сплошные tiles/solid/ocells (совместимость: тесты, утилиты, старый код)
function mapEnsureAll(map) {
  if (!map || !map.chunked) return map;
  const N = MAP_DCHUNK, W = map.w, H = map.h;
  const tiles = [];
  for (let y = 0; y < H; y++) { const row = new Array(W); for (let x = 0; x < W; x++) row[x] = 'void'; tiles.push(row); }
  const cw = Math.ceil(W / N), chh = Math.ceil(H / N);
  for (let cy = 0; cy < chh; cy++) for (let cx = 0; cx < cw; cx++) {
    const key = mapChunkKey(cx, cy);
    if (!(map.cd && map.cd[key]) && !(map.deltas && map.deltas[key])) continue;   // пустой чанк — сразу void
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
  map._cc = null; map._ccN = 0; map.cd = null; map.deltas = null; map._oi = null;   // данные чанков больше не нужны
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
  if (map.chunked) return mapJSONChunked(map);                 // v3-карта: прямо из чанков + дельт (без сплошных массивов)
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
// Сохранение v3-карты (chunked) прямо из данных чанков + дельт: сплошные массивы тайлов не строятся
function mapJSONChunked(map) {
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
  const dlAll = map.deltas || {};
  for (let cy = 0; cy < ch; cy++) {
    for (let cx = 0; cx < cw; cx++) {
      const key = mapChunkKey(cx, cy), rec = map.cd ? map.cd[key] : null, b = byChunk[key];
      const dl = dlAll[key];
      done[key] = 1;
      if (!rec && !b && !(dl && dl.t)) continue;               // пустой чанк не пишем
      let rle = rec ? (rec.rle || '') : '';
      let s = mapRunDec(rle);                                  // 1024 символа легенды
      if (dl && dl.t) {                                        // правки тайлов из дельты — поверх RLE
        let out = '';
        for (let q = 0; q < N * N; q++) {
          const t = dl.t[q];
          out += TILE_CHAR[t != null ? t : (TILE_LEGEND[s.charAt(q)] || 'void')] || '.';
        }
        s = out; rle = mapRunEnc(s);
      }
      const any = /[^.]/.test(s);
      if (!any && !b) continue;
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
// Загрузка v3: данные чанков (RLE тайлов) + объекты в map.objects — сплошные массивы собираются лениво
function mapFromJSON3(data) {
  const m = mapNewLazy(data.w, data.h);
  m.name = String(data.name || 'КАРТА');
  m.gen = String(data.gen || ''); m.seed = data.seed | 0;
  (data.chunks || []).forEach(function (c) {
    if (!c || c.length < 2) return;
    const cx = c[0] | 0, cy = c[1] | 0;
    const raw = c[3] || [];
    for (let i = 0; i < raw.length; i++) {
      const o = raw[i];
      if (!RPG_PROPS[Array.isArray(o) ? o[0] : o.k]) continue;
      mapObjUnpack(o, m);
    }
    m.cd[mapChunkKey(cx, cy)] = { cx: cx, cy: cy, rle: String(c[2] || '') };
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
const RPG_MAP_BIG = 'rpg3_map_idb';              // метка: карта лежит в IndexedDB (в localStorage не влезла)
const MAP_LS_MAX = 512 * 1024;                   // до этого размера — localStorage (квота ~5 МБ), больше — IndexedDB
let mapSavedIdb = null;                          // большая карта, поднятая из IndexedDB (mapLoadIdb)
function mapIdbAvail() {
  try { return typeof indexedDB !== 'undefined' && !!indexedDB; } catch (e) { return false; }
}
// Один запрос к IndexedDB ('rpg3_maps', таблица 'm', ключ 'map'): fn(store) -> request; cb(результат | null)
function mapIdbReq(mode, fn, cb) {
  let idb = null;
  try { idb = (typeof indexedDB !== 'undefined') ? indexedDB : null; } catch (e) { idb = null; }
  if (!idb) { if (cb) cb(null); return; }
  let pr = null;
  try { pr = idb.open('rpg3_maps', 1); } catch (e) { if (cb) cb(null); return; }
  pr.onupgradeneeded = function () { try { pr.result.createObjectStore('m'); } catch (e) { /* таблица уже есть */ } };
  pr.onerror = function () { if (cb) cb(null); };
  pr.onsuccess = function () {
    try {
      const db = pr.result, tx = db.transaction('m', mode), rq = fn(tx.objectStore('m'));
      let res = null;
      tx.oncomplete = function () { try { db.close(); } catch (e) { /* уже закрыт */ } if (cb) cb(res); };
      tx.onerror = function () { try { db.close(); } catch (e) { /* уже закрыт */ } if (cb) cb(null); };
      if (rq) rq.onsuccess = function () { res = rq.result; };
    } catch (e) { if (cb) cb(null); }
  };
}
// Сохранение карты: маленькая — localStorage (синхронная загрузка на старте), большая — IndexedDB.
// Возвращает 'ls' | 'idb' | false (текст для интерфейса — mapSaveMsg).
function mapSave(map) {
  const txt = JSON.stringify(mapToJSON(map));
  const ls = (typeof localStorage !== 'undefined');
  if (ls && (txt.length <= MAP_LS_MAX || !mapIdbAvail())) {
    try {
      localStorage.setItem(RPG_MAP_KEY, txt);
      try { localStorage.removeItem(RPG_MAP_BIG); } catch (e) { /* метки не было */ }
      return 'ls';
    } catch (e) { /* не влезло (квота) — пробуем IndexedDB */ }
  }
  if (!mapIdbAvail()) return false;
  mapIdbReq('readwrite', function (st) { return st.put(txt, 'map'); }, function (r) {
    if (r === null) return;                                    // запись не удалась — старое сохранение цело
    try { if (ls) { localStorage.removeItem(RPG_MAP_KEY); localStorage.setItem(RPG_MAP_BIG, '1'); } } catch (e) { /* метка не критична */ }
  });
  return 'idb';
}
function mapSaveMsg(r) {
  if (r === 'idb') return 'КАРТА СОХРАНЕНА (IndexedDB)';
  if (r === 'ls') return 'КАРТА СОХРАНЕНА (localStorage)';
  return 'КАРТА НЕ СОХРАНЕНА — ХРАНИЛИЩЕ НЕДОСТУПНО';
}
function mapLoadSaved() {
  try {
    if (typeof localStorage === 'undefined') return null;
    if (localStorage.getItem(RPG_MAP_BIG)) return mapSavedIdb;  // большая карта: её поднимает mapLoadIdb
    const s = localStorage.getItem(RPG_MAP_KEY);
    if (s) return mapFromJSON(JSON.parse(s));
  } catch (e) { /* битое сохранение — берём встроенную карту */ }
  return null;
}
// Большая карта из IndexedDB (асинхронно, после старта игры): cb(карта | null)
function mapLoadIdb(cb) {
  if (!mapIdbAvail()) { if (cb) cb(null); return; }
  mapIdbReq('readonly', function (st) { return st.get('map'); }, function (txt) {
    let m = null;
    try { if (txt) m = mapFromJSON(JSON.parse(txt)); } catch (e) { m = null; }
    if (m) mapSavedIdb = m;
    if (cb) cb(m);
  });
}
function mapClearSaved() {
  try { if (typeof localStorage !== 'undefined') { localStorage.removeItem(RPG_MAP_KEY); localStorage.removeItem(RPG_MAP_BIG); } } catch (e) { /* нет хранилища */ }
  mapSavedIdb = null;
  mapIdbReq('readwrite', function (st) { return st.delete('map'); }, null);
}
// ---- Снимок правки карты для отмены в редакторах: v3 — дельта-слой + списки объектов/спавнов (без JSON всей
// карты), сплошная — копии строк тайлов. Восстановление — mapEditUndo, на месте (та же карта, без mapFromJSON). ----
function mapEditSnap(map) {
  if (!map) return null;
  const s = { o: map.objects.slice(), s: map.spawns.slice(), b: map.boss, st: { x: map.start.x, y: map.start.y } };
  if (!map.chunked) { s.t = map.tiles.map(function (r) { return r.slice(); }); return s; }
  const dl = {};
  for (const k in (map.deltas || {})) {
    const d = map.deltas[k];
    if (!d) continue;
    dl[k] = { t: d.t ? Object.assign({}, d.t) : null, gone: d.gone ? d.gone.slice() : null, add: d.add ? d.add.slice() : null };
  }
  s.d = dl;
  return s;
}
function mapEditUndo(map, snap) {
  if (!map || !snap) return false;
  if (snap.t) map.tiles = snap.t;                      // сплошная карта: строки тайлов
  else if (map.chunked) map.deltas = snap.d || {};     // v3: дельта-слой чанков
  map.objects = snap.o; map.spawns = snap.s; map.boss = snap.b;
  map.start = { x: snap.st.x, y: snap.st.y };
  mapRebuild(map);                                     // чанки, индексы и канвы пересоберутся по требованию
  return true;
}
// Разрушаемые объекты рядом с точкой (для урона по площади/конусу)
function propsNear(map, x, y, r) {
  const out = [];
  if (!map) return out;
  const tx0 = Math.round(x - r), tx1 = Math.round(x + r), ty0 = Math.round(y - r), ty1 = Math.round(y + r);
  for (let ty = ty0; ty <= ty1; ty++) {
    for (let tx = tx0; tx <= tx1; tx++) {
      if (!mapIn(map, tx, ty)) continue;
      const cell = mapCellObjs(map, tx, ty);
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
  if (!map || map.chunked || !map.roofCells) return null;      // v3-карта: поля крыш считаются по окну (mapRoofField)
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
  if (!map || map.chunked || !map.roofCells) return null;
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
  if (!map || map.chunked || !map.roofCells) return null;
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
// ---- КРЫШИ v3-КАРТЫ (chunked): поля (группы/скаты/подъём) считаются по ОДНОМУ окну 3x3 чанка,
// центр которого ставит mapEnsureAround (чанк героя/камеры) — сплошные массивы не выделяются;
// клетки вне окна (за пределами вида) считаются «без крыши».
function mapRoofField(map) {
  const N = MAP_DCHUNK, n = N * 3;
  const cx = map._rfcx | 0, cy = map._rfcy | 0;
  if (map._rf && map._rfKey === map.cacheKey && map._rf.cx === cx && map._rf.cy === cy) return map._rf;
  const x0 = (cx - 1) * N, y0 = (cy - 1) * N;
  const rc = new Uint8Array(n * n), rr = new Uint8Array(n * n);
  let any = false;
  for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) {
    const rec = mapEnsureChunk(map, cx - 1 + i, cy - 1 + j);
    if (!rec) continue;
    for (let tj = 0; tj < N; tj++) for (let ti = 0; ti < N; ti++) {
      const q = tj * N + ti;
      if (!rec.roof[q]) continue;
      const idx = (j * N + tj) * n + i * N + ti;
      rc[idx] = 1; if (rec.ridge[q]) rr[idx] = 1;
      any = true;
    }
  }
  const f = { cx: cx, cy: cy, x0: x0, y0: y0, n: n, g: null, sl: null, pk: null };
  if (any) {
    const g = new Int16Array(n * n), stack = [];              // группы крыш (4-связность)
    let id = 0;
    for (let i = 0; i < n * n; i++) {
      if (g[i] || !rc[i]) continue;
      id++; g[i] = id; stack.push(i);
      while (stack.length) {
        const c = stack.pop(), ccx = c % n, ccy = (c - ccx) / n;
        if (ccx > 0 && !g[c - 1] && rc[c - 1]) { g[c - 1] = id; stack.push(c - 1); }
        if (ccx < n - 1 && !g[c + 1] && rc[c + 1]) { g[c + 1] = id; stack.push(c + 1); }
        if (ccy > 0 && !g[c - n] && rc[c - n]) { g[c - n] = id; stack.push(c - n); }
        if (ccy < n - 1 && !g[c + n] && rc[c + n]) { g[c + n] = id; stack.push(c + n); }
      }
    }
    const sl = new Int8Array(n * n), q = [];                  // скаты: BFS от коньков (≤12 рядов)
    for (let i = 0; i < n * n; i++) {
      if (!rc[i]) { sl[i] = -1; continue; }
      if (rr[i]) { sl[i] = 0; q.push(i); } else sl[i] = 99;
    }
    for (let qi = 0; qi < q.length; qi++) {
      const c = q[qi], ccx = c % n, ccy = (c - ccx) / n, cd = sl[c];
      if (cd >= 12) continue;
      const nb = [ccx > 0 ? c - 1 : -1, ccx < n - 1 ? c + 1 : -1, ccy > 0 ? c - n : -1, ccy < n - 1 ? c + n : -1];
      for (let k = 0; k < 4; k++) {
        const ni = nb[k];
        if (ni < 0 || !rc[ni] || sl[ni] <= cd + 1) continue;
        sl[ni] = cd + 1; q.push(ni);
      }
    }
    for (let i = 0; i < n * n; i++) if (sl[i] === 99) sl[i] = 0;   // крыши без конька — ровные
    const mx = {}, pk = new Int8Array(n * n);                 // подъём: максимум ската в группе
    for (let i = 0; i < n * n; i++) {
      const gi = g[i];
      if (!gi || !rc[i]) continue;
      const d = sl[i];
      if (mx[gi] == null || d > mx[gi]) mx[gi] = d;
    }
    for (let i = 0; i < n * n; i++) { const gi = g[i]; pk[i] = (gi && mx[gi] != null) ? mx[gi] : 0; }
    f.g = g; f.sl = sl; f.pk = pk;
  }
  map._rfKey = map.cacheKey; map._rf = f;
  return f;
}
// Доступ к полям крыш одной клетки (сплошные и чанковые карты одинаково)
function mapRoofGroupAt(map, tx, ty) {
  if (!map || !mapIn(map, tx, ty)) return 0;
  if (!map.chunked) { const g = mapRoofGroups(map); return g ? g[ty * map.w + tx] : 0; }
  if (map._rfcx == null) { map._rfcx = tx >> 5; map._rfcy = ty >> 5; }
  const f = mapRoofField(map);
  if (!f || !f.g) return 0;
  const fx = tx - f.x0, fy = ty - f.y0;
  return (fx >= 0 && fy >= 0 && fx < f.n && fy < f.n) ? f.g[fy * f.n + fx] : 0;
}
function mapRoofSlopeAt(map, tx, ty) {
  if (!map || !mapIn(map, tx, ty)) return -1;
  if (!map.chunked) { const sl = mapRoofSlope(map); return sl ? sl[ty * map.w + tx] : -1; }
  if (map._rfcx == null) { map._rfcx = tx >> 5; map._rfcy = ty >> 5; }
  const f = mapRoofField(map);
  if (!f || !f.sl) return -1;
  const fx = tx - f.x0, fy = ty - f.y0;
  return (fx >= 0 && fy >= 0 && fx < f.n && fy < f.n) ? f.sl[fy * f.n + fx] : -1;
}
function mapRoofPeakAt(map, tx, ty) {
  if (!map || !mapIn(map, tx, ty)) return 0;
  if (!map.chunked) { const pk = mapRoofPeak(map); return pk ? pk[ty * map.w + tx] : 0; }
  if (map._rfcx == null) { map._rfcx = tx >> 5; map._rfcy = ty >> 5; }
  const f = mapRoofField(map);
  if (!f || !f.pk) return 0;
  const fx = tx - f.x0, fy = ty - f.y0;
  return (fx >= 0 && fy >= 0 && fx < f.n && fy < f.n) ? f.pk[fy * f.n + fx] : 0;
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
    if (mapIn(map, fx, fy)) {
      const cell = mapCellObjs(map, fx, fy);
      if (cell) for (let i = 0; i < cell.length; i++) {
        const q = cell[i];
        if (q === o || q.dead) continue;
        const qd = RPG_PROPS[q.k];
        if (qd && qd.roof) { has = true; break; }
      }
    }
    if (!has && RPG_MODELS[def.eave]) mid = def.eave;     // крайний ряд ската — свес
    else if (needFar && RPG_MODELS[def.far]) {            // скат, уходящий от зрителя (конёк ниже/правее) — в тени
      const d0 = mapRoofSlopeAt(map, ti, tj);
      if (d0 > 0) {
        const nb = function (dx, dy) { return mapRoofSlopeAt(map, ti + dx, tj + dy); };
        if (nb(0, 1) === d0 - 1 || nb(1, 0) === d0 - 1) mid = def.far;
      }
    }
  }
  if (needAuto) {
    const tx = Math.round(o.x), ty = Math.round(o.y);
    const wallAt = function (dx, dy) {
      const x = tx + dx, y = ty + dy;
      if (!mapIn(map, x, y)) return false;
      const cell = mapCellObjs(map, x, y);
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

