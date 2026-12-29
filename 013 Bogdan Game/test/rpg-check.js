/*
 * Проверка «Ролевой» без браузера: валидирует модели (одинаковая длина строк в кадре,
 * все символы есть в палитре), собирает карту, играет бота и проверяет бой/уровни/крафт/редактор.
 * Запуск:  node test/rpg-check.js
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.join(__dirname, '..');
const RPG = path.join(ROOT, 'rpg');

const noop = function () {};
function makeCtx() {
  const t = {};
  return new Proxy(t, {
    get(o, k) {
      if (k in o) return o[k];
      if (k === 'measureText') return () => ({ width: 10 });
      if (k === 'createLinearGradient' || k === 'createRadialGradient') return () => ({ addColorStop: noop });
      return noop;
    },
    set(o, k, v) { o[k] = v; return true; }
  });
}
function makeSpriteCanvas() {
  return {
    width: 0, height: 0,
    getContext: () => makeCtx(),
    addEventListener: noop,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 450 })
  };
}
const store = {};
const mainCanvas = {
  width: 800, height: 450,
  getContext: () => makeCtx(),
  addEventListener: noop,
  getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 450 }),
  setPointerCapture: noop
};
const sandbox = {
  console: console,
  window: { addEventListener: noop, requestAnimationFrame: () => 1 },
  document: {
    getElementById: (id) => (id === 'game' ? mainCanvas : null),
    createElement: () => makeSpriteCanvas(),
    addEventListener: noop
  },
  localStorage: {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; }
  },
  navigator: {},
  performance: { now: () => 0 },
  setTimeout: setTimeout, clearTimeout: clearTimeout, setInterval: setInterval, clearInterval: clearInterval,
  Math: Math, Date: Date, JSON: JSON, Object: Object, Array: Array, String: String,
  Number: Number, Boolean: Boolean, Error: Error, TypeError: TypeError, Map: Map,
  isNaN: isNaN, parseInt: parseInt, parseFloat: parseFloat
};
sandbox.globalThis = sandbox;
vm.createContext(sandbox);

// Скрипты в том же порядке, что в rpg/index.html
function scriptList() {
  const html = fs.readFileSync(path.join(RPG, 'index.html'), 'utf8');
  const out = [];
  const re = /<script\s+src="([^"]+)"><\/script>/g;
  let m;
  while ((m = re.exec(html))) out.push(path.join(RPG, m[1]));
  if (!out.length) throw new Error('Не найдены <script src> в rpg/index.html');
  return out;
}
for (const f of scriptList()) vm.runInContext(fs.readFileSync(f, 'utf8'), sandbox, { filename: path.basename(f) });

const D = sandbox.window.RPG_DEBUG;
let failed = 0;
function ok(cond, msg) {
  if (cond) console.log('  [OK]   ' + msg);
  else { console.log('  [FAIL] ' + msg); failed++; }
}
function runChecks() {
  
  /* ---------- 1. Модели: строки кадров одной длины, символы есть в палитре ---------- */
  console.log('=== 1. Модели (спрайты) ===');
  const models = vm.runInContext('RPG_MODELS', sandbox);
  let modelCount = 0, frameCount = 0, badRows = 0;
  for (const id in models) {
    const def = models[id];
    modelCount++;
    for (const anim in def.frames) {
      for (let fi = 0; fi < def.frames[anim].length; fi++) {
        const rows = def.frames[anim][fi];
        frameCount++;
        const len = rows[0].length;
        for (let i = 0; i < rows.length; i++) {
          if (rows[i].length !== len) {
            console.log('  [FAIL] ' + id + '.' + anim + '[' + fi + '] строка ' + i + ': ' + rows[i].length + ' вместо ' + len);
            badRows++;
          }
          for (let j = 0; j < rows[i].length; j++) {
            const ch = rows[i][j];
            if (ch !== '.' && ch !== ' ' && !(ch in def.pal)) {
              console.log('  [FAIL] ' + id + '.' + anim + '[' + fi + '] нет цвета для "' + ch + '"');
              badRows++;
              break;
            }
          }
        }
      }
    }
    try { sandbox.rpgBuildModel(id); }
    catch (e) { console.log('  [FAIL] rpgBuildModel("' + id + '"): ' + e.message); badRows++; }
  }
  ok(modelCount >= 25, 'моделей загружено: ' + modelCount + ', кадров: ' + frameCount);
  ok(badRows === 0, 'все кадры корректны (длина строк и палитра)');
  
  /* ---------- 2. Реестры: тайлы, объекты, герои, монстры ---------- */
  console.log('=== 2. Реестры и таблицы ===');
  const tiles = vm.runInContext('RPG_TILES', sandbox);
  const props = vm.runInContext('RPG_PROPS', sandbox);
  const classes = vm.runInContext('HERO_CLASSES', sandbox);
  const mons = vm.runInContext('MONSTERS', sandbox);
  const bosses = vm.runInContext('BOSSES', sandbox);
  ok(Object.keys(tiles).length >= 6, 'моделей ландшафта: ' + Object.keys(tiles).length);
  ok(Object.keys(props).length >= 10, 'моделей объектов: ' + Object.keys(props).length);
  let badProp = 0;
  for (const id in props) if (!models[props[id].model]) { badProp++; console.log('  [FAIL] объект ' + id + ': нет модели ' + props[id].model); }
  ok(badProp === 0, 'у всех объектов есть модели');
  ok(Object.keys(classes).length === 4, 'классов героев: ' + Object.keys(classes).length + ' (воин/лучник/маг/целитель)');
  ok(Object.keys(mons).length >= 10, 'видов монстров: ' + Object.keys(mons).length + ' (вкл. некроманта)');
  ok(Object.keys(bosses).length >= 1, 'босс: ' + Object.keys(bosses).map((k) => bosses[k].name).join(', '));
  let badModel = 0;
  for (const id in mons) if (!models[mons[id].model]) { badModel++; console.log('  [FAIL] монстр ' + id + ': нет модели'); }
  for (const id in bosses) if (!models[bosses[id].model]) { badModel++; console.log('  [FAIL] босс ' + id + ': нет модели'); }
  for (const id in classes) if (!models[classes[id].model]) { badModel++; console.log('  [FAIL] герой ' + id + ': нет модели'); }
  ok(badModel === 0, 'у героев, монстров и босса есть модели');
  ok(!!D && !!D.rg && D.rg.state === 'title', 'игра стартует в состоянии title');
  
  /* ---------- 3. Карта из частей ---------- */
  console.log('=== 3. Карта первого уровня ===');
  const map = D.defaultMap();
  ok(!!map && map.w > 20 && map.h > 20, 'карта собрана: ' + map.w + 'x' + map.h + ' тайлов');
  ok(!!map.start, 'точка старта: ' + (map.start && (map.start.x + ',' + map.start.y)));
  ok(map.spawns.length >= 10, 'групп монстров на карте: ' + map.spawns.length);
  ok(!!map.boss && map.boss.t === 'madKing', 'босс на карте: ' + (map.boss && map.boss.t));
  ok(map.objects.length >= 40, 'объектов на карте: ' + map.objects.length);
  
  /* ---------- 4. Бой, опыт, уровни, крафт, редактор (см. rpg-run.js) ---------- */
  require('./rpg-run.js')(sandbox, D, ok);

  /* ---------- 12. Карта v3: 6-я карта — чанки 32×32, кромочные скалы, ленивая загрузка ---------- */
  console.log('=== 12. Карта v3 (ВОЙНА КОРОЛЕВСТВ) ===');
  const hr = () => Number(process.hrtime.bigint()) / 1e6;
  const war = vm.runInContext('buildWarMap()', sandbox);
  const wjson = D.mapToJSON(war);
  const wtxt = JSON.stringify(wjson);
  let t0 = hr();
  const w3 = D.mapFromJSON(JSON.parse(wtxt));
  const msLoad = hr() - t0;
  ok(wjson.v === 3 && wjson.chunks.length > 0, 'карта войны — формат v3: чанков ' + wjson.chunks.length);
  ok(wtxt.length <= 250 * 1024, 'mapToJSON 6-й карты ≤ 250 КБ: ' + (wtxt.length / 1024).toFixed(1) + ' КБ');
  const rimRocks = war.objects.filter(function (o) { return /^cliff(Tall|Huge|S)?$/.test(o.k); }).length;
  ok(war.objects.length <= 11200, 'объектов ≤ 11 200: ' + war.objects.length + ' (кромочных скал ' + rimRocks + ')');
  ok(msLoad < 60 && w3.chunked === 1, 'mapFromJSON v3 < 60 мс и ленивый (chunked): ' + msLoad.toFixed(1) + ' мс');
  const warChunk = vm.runInContext('(function (cx, cy) { warChunkTiles(cx, cy); warChunkObjs(cx, cy); })', sandbox);
  let chunkTot = 0, chunkMax = 0, chunkN = 0;
  for (let cy = 0; cy < Math.ceil(war.h / 32); cy++) for (let cx = 0; cx < Math.ceil(war.w / 32); cx++) {
    const tc = hr(); warChunk(cx, cy); const d = hr() - tc;
    chunkTot += d; chunkN++; if (d > chunkMax) chunkMax = d;
  }
  ok(chunkMax < 2, 'сборка чанка warChunk < 2 мс: среднее ' + (chunkTot / chunkN).toFixed(2) +
    ' мс, максимум ' + chunkMax.toFixed(2) + ' мс (' + chunkN + ' чанков)');
  let sameW = true;
  for (let y = 0; y < war.h && sameW; y += 7) for (let x = 0; x < war.w; x++) if (war.tiles[y][x] !== w3.tiles[y][x]) { sameW = false; break; }
  ok(sameW && w3.objects.length === war.objects.length, 'тайлы и объекты совпадают после round-trip v3 (' + w3.objects.length + ')');

  /* ---------- 13. Чанковый поток v3 (M2): дельта-слой, крыши по окну, прогулка по 5120×5120 ---------- */
  console.log('=== 13. Чанковый поток (M2): дельта и большая карта ===');
  const propsD = D.RPG_PROPS;
  const wl = D.mapFromJSON(JSON.parse(wtxt));
  D.mapTileSet(wl, 100, 100, 'sand');
  ok(D.mapTileAt(wl, 100, 100) === 'sand', 'mapTileSet пишет тайл в дельту — mapTileAt видит');
  for (let i = 0; i < 64; i++) D.mapEnsureChunk(wl, 6 + (i % 8), 6 + ((i / 8) | 0));   // 64 чужих чанка — LRU выгружает старое
  ok(!wl._cc[D.mapChunkKey(3, 3)], 'чанк (3,3) выгружен LRU');
  ok(D.mapTileAt(wl, 100, 100) === 'sand', 'правка тайла пережила выгрузку чанка (дельта)');
  const ob0 = wl.objects.find(function (o) { const d = propsD[o.k]; return d && (o.k === 'barrel' || o.k === 'pot' || o.k === 'grave'); });
  if (ob0) {
    const ox = Math.round(ob0.x), oy = Math.round(ob0.y), ccx = Math.floor(ox / 32), ccy = Math.floor(oy / 32);
    D.mapEnsureChunk(wl, ccx, ccy);
    const had = (D.mapCellObjs(wl, ox, oy) || []).indexOf(ob0) >= 0;
    ob0.dead = true;
    D.mapPropGone(wl, ob0);
    const gone1 = !((D.mapCellObjs(wl, ox, oy) || []).indexOf(ob0) >= 0);
    D.mapDropChunk(wl, ccx, ccy);
    const gone2 = !((D.mapCellObjs(wl, ox, oy) || []).indexOf(ob0) >= 0);
    ok(had && gone1 && gone2, 'mapPropGone: разрушенный объект убран и не вернулся после пересборки чанка');
  }
  const nb2o = { k: 'pot', x: 105, y: 105 };
  D.mapPropAdd(wl, nb2o);
  D.mapDropChunk(wl, 3, 3);
  ok(wl.objects.indexOf(nb2o) >= 0 && (D.mapCellObjs(wl, 105, 105) || []).indexOf(nb2o) >= 0,
    'mapPropAdd: объект в map.objects и в клетке (дельта пережила выгрузку чанка)');
  const roofO = wl.objects.find(function (o) { const d = propsD[o.k]; return d && d.roof && d.ridge; });
  if (roofO) {
    const rx = Math.round(roofO.x), ry = Math.round(roofO.y);
    ok(D.mapRoofAt(wl, rx, ry) === 1 && D.mapRoofGroupAt(wl, rx, ry) > 0 &&
       D.mapRoofSlopeAt(wl, rx, ry) >= 0 && D.mapRoofPeakAt(wl, rx, ry) >= D.mapRoofSlopeAt(wl, rx, ry),
      'крыши v3: клетка/группа/скат/подъём считаются по окну 3x3 чанка');
  }
  // Большая карта 5120x5120 = 160x160 чанков 32x32 (26,2 млн тайлов): храним только данные чанков
  const bigData = { v: 3, name: 'СТРЕСС 5120', w: 5120, h: 5120, gen: 'test', seed: 7, chunks: [], spawns: [], boss: null, start: { x: 96, y: 96 } };
  const B = Math.ceil(5120 / 32);
  for (let cy = 0; cy < B; cy++) for (let cx = 0; cx < B; cx++) {
    const objs = (cx % 8 === 4 && cy % 8 === 4) ? [['tree', cx * 32 + 16, cy * 32 + 16]] : [];
    bigData.chunks.push([cx, cy, cy < 3 ? 'r1024' : 'g1024', objs]);
  }
  const big = D.mapFromJSON(bigData);
  bigData.chunks.length = 0;
  const mb = function (v) { return (v / 1048576).toFixed(1); };
  const buf2 = [];
  let maxChunks = 0, maxHeap = 0, bx2 = 96, by2 = 96, memMid = 0;
  for (let i = 0; i < 4200; i++) {
    bx2 += 1.2; by2 += 1.2;                                            // шаг ~1,2 тайла: из угла в угол карты
    D.mapEnsureAround(big, bx2, by2);                                  // окно 3x3 чанка + LRU (как в playerUpdate)
    D.cellBlocked(big, bx2 + 1.2, by2 + 1.2);
    D.mapTileAt(big, bx2 + 2, by2 - 2);
    D.mapSolidAt(big, bx2, by2);
    D.mapCellObjs(big, bx2, by2);
    D.mapQueryObjs(big, (bx2 - by2) * 32, (bx2 + by2) * 16 + 16, 220, 260, 380, buf2);
    if (i % 8 === 0) D.drawTerrainChunks(big, (bx2 - by2) * 32, (bx2 + by2) * 16);
    if (i % 100 === 0) {
      const cn = Object.keys(big._cc).length;
      if (cn > maxChunks) maxChunks = cn;
      const hp = process.memoryUsage().heapUsed;
      if (hp > maxHeap) maxHeap = hp;
      if (i === 1000) memMid = hp;                                     // прогретая память (после сборки мусора V8)
    }
  }
  if (typeof global.gc === 'function') global.gc();
  const mem1 = process.memoryUsage().heapUsed;
  ok(big.chunked === 1, '5120x5120: карта осталась чанковой (сплошные массивы не строились)');
  ok(maxChunks <= D.MAP_CHUNK_KEEP, 'LRU чанков данных: максимум ' + maxChunks + ' (≤ ' + D.MAP_CHUNK_KEEP + ')');
  ok(mem1 < 200 * 1048576, 'память после прогулки < 200 МБ: ' + mb(mem1) + ' МБ (пик ' + mb(maxHeap) + ' МБ)');
  ok(mem1 - memMid < 40 * 1048576, 'память не растёт на прогулке: ' + mb(memMid) + ' → ' + mb(mem1) + ' МБ (+' + mb(mem1 - memMid) + ')');
  ok(D.cellBlocked(big, 96, 96) === false && D.mapTileAt(big, 96, 96) === 'grass', 'фасад читает тайлы большой карты');

  /* ---------- 14. Редакторы на чанках (M3): точечная правка чанков, отмена по дельте, хранилище ---------- */
  console.log('=== 14. Редакторы на чанках (M3) ===');
  const em = D.mapFromJSON(JSON.parse(wtxt));                 // свежая карта войны (чанковая)
  em.chunks = {};                                             // канвы ландшафта 16x16 — подставные записи
  em.chunks[6 * 1000 + 6] = { c: null, use: 1 };
  em.chunks[6 * 1000 + 7] = { c: null, use: 1 };
  em.chunks[8 * 1000 + 6] = { c: null, use: 1 };
  em._chunkN = 3;
  D.mapTileSet(em, 100, 100, 'dirt');
  ok(!em.chunks[6 * 1000 + 6] && !!em.chunks[6 * 1000 + 7] && !!em.chunks[8 * 1000 + 6] && em._chunkN === 2,
    'правка тайла гасит только задетые канвы ландшафта (1 из 3 чанков 16x16)');
  em.chunks = null; em._chunkN = 0;
  const e0 = em.objects.length;
  D.mapPropAdd(em, { k: 'pot', x: 100, y: 100 });
  const tSnap = hr(); const snap = D.mapEditSnap(em); const msSnap = hr() - tSnap;
  const tJs = hr(); const jsAll = JSON.stringify(D.mapToJSON(em)); const msJs = hr() - tJs;
  ok(em.objects.length === e0 + 1 && snap && !snap.t, 'mapPropAdd: объект добавлен в чанковую карту (объектов ' + em.objects.length + ')');
  ok(msSnap * 4 < msJs, 'снимок отмены по дельте быстрее полного JSON: ' + msSnap.toFixed(2) + ' мс против ' + msJs.toFixed(1) + ' мс');
  D.mapTileSet(em, 100, 100, 'sand');
  D.mapPropAdd(em, { k: 'barrel', x: 101, y: 100 });
  ok(D.mapTileAt(em, 100, 100) === 'sand' && em.objects.length === e0 + 2, 'правки редактора идут через дельту чанка (тайл + объект)');
  ok(D.mapEditUndo(em, snap) && D.mapTileAt(em, 100, 100) === 'dirt' && em.objects.length === e0 + 1 && em.chunked === 1,
    'mapEditUndo вернул дельту и объекты на месте (карта осталась чанковой)');
  const keyE = D.mapChunkKey(3, 3), keyF = D.mapChunkKey(3, 4);
  const baseRleE = (em.cd[keyE] || {}).rle, baseRleF = (em.cd[keyF] || {}).rle;
  D.mapTileSet(em, 100, 100, 'cobble');
  const tS = hr(); const ej = D.mapToJSON(em); const msSave = hr() - tS;
  const ejTxt = JSON.stringify(ej);
  const ejCh = function (cx, cy) { return ej.chunks.find(function (c) { return c[0] === cx && c[1] === cy; }); };
  const chE = ejCh(3, 3), chF = ejCh(3, 4);
  ok(ej.v === 3 && chE && chE[2] !== baseRleE, 'сохранение v3: RLE изменённого чанка (3,3) пересчитан из дельты');
  ok(!chF || (!!baseRleF && chF[2] === baseRleF), 'сохранение v3: нетронутый чанк (3,4) взят из cd без пересчёта RLE');
  const e3 = D.mapFromJSON(JSON.parse(ejTxt));
  const potCell = D.mapCellObjs(e3, 100, 100) || [];
  ok(D.mapTileAt(e3, 100, 100) === 'cobble' && potCell.some(function (o) { return o.k === 'pot'; }) &&
     e3.objects.length === em.objects.length && e3.chunked === 1,
    'round-trip v3 с правками: тайл, объект и число объектов совпали (' + e3.objects.length + '), сохранение ' +
    (ej.chunks.length) + ' чанков / ' + (ejTxt.length / 1024).toFixed(0) + ' КБ за ' + msSave.toFixed(1) + ' мс');
  const saveR = D.mapSave(em);                                // карта войны ≈221 КБ ≤ MAP_LS_MAX — localStorage
  const back = D.mapLoadSaved();
  ok(saveR === 'ls' && !!back && back.w === em.w && D.mapTileAt(back, 100, 100) === 'cobble',
    'mapSave/mapLoadSaved: ' + D.mapSaveMsg(saveR) + ' (' + (ejTxt.length / 1024).toFixed(0) + ' КБ, порог ' + (D.MAP_LS_MAX / 1024) + ' КБ)');
  D.mapClearSaved();
  ok(D.mapLoadSaved() === null, 'mapClearSaved очистил сохранение карты');
  
  console.log('----------------------------------------');
  console.log(failed ? ('ПРОВАЛЕНО: ' + failed) : 'Все проверки «Ролевой» пройдены.');
  process.exit(failed ? 1 : 0);
  
  module.exports = { sandbox, D, ok, get failed() { return failed; } };
}
module.exports = { sandbox, D, ok, runChecks, get failed() { return failed; } };
if (require.main === module) { runChecks(); process.exit(failed ? 1 : 0); }
