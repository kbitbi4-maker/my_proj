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
  
  console.log('----------------------------------------');
  console.log(failed ? ('ПРОВАЛЕНО: ' + failed) : 'Все проверки «Ролевой» пройдены.');
  process.exit(failed ? 1 : 0);
  
  module.exports = { sandbox, D, ok, get failed() { return failed; } };
}
module.exports = { sandbox, D, ok, runChecks, get failed() { return failed; } };
if (require.main === module) { runChecks(); process.exit(failed ? 1 : 0); }
