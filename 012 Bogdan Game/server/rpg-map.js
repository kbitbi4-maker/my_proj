/* ===================== ЗАГРУЗКА МИРА «РОЛЕВОЙ» ДЛЯ СЕРВЕРА (server/rpg-map.js) ===================== */
// Сервер переиспользует библиотеку «Ролевой»: скрипты из ЯВНОГО списка rpg/lib-list.js выполняются в песочнице Node,
// из неё берутся карта (mapToJSON v3: чанки 32×32, спавны, старт), проходимость тайлов (TILE_LEGEND + tileWalk),
// таблицы (RPG_PROPS, HERO_CLASSES, MONSTERS, ITEMS, RECIPES, QUESTS, MATERIALS, RPG_PROGRESS, tune* редактора)
// и функции боя/прогресса (fx: heroNew/heroRecalc/heroGainXp/giveReward/doCraft/questCheck/heroSkill/…/tuneApply).
// Функции героя чистые (работают с объектом героя), функции добычи/крафта/квестов читают rg песочницы —
// шард на время вызова подставляет в RG героя игрока (kingdom.js). Карта может браться с диска (формат v3,
// файл из dev-режима: server/data/maps/<карта>.json), иначе строится генератором.
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const LIB = require('../rpg/lib-list.js');
const ROOT = path.join(__dirname, '..');
const RPG = path.join(ROOT, 'rpg');

// Состояние rg «Ролевой» для песочницы (в офлайн-игре его объявляет game.js — в онлайне его нет):
// поля, которые читают/пишут функции боя, добычи и квестов библиотеки.
const RG0 = {
  state: 'play', t: 0, map: null, heroes: [], leader: 0, monsters: [], proj: [], fx: [], floats: [],
  boss: null, bossFight: false, bossDead: false, victoryT: 0, exit: null, portalT: 0, bossPos: null,
  cam: { x: 0, y: 0, init: false }, keys: {}, mouse: { x: 400, y: 225, down: false, attack: false, held: { lmb: '', rmb: '' } },
  mouseLive: false, netAim: null, loot: { gold: 0, mats: {} }, opened: {}, killsTotal: 0, questIdx: 0,
  msg: '', msgT: 0, shake: 0, endT: 0, btns: [], partySel: [true, true, false, false], startSkill: {},
  mouseBind: { lmb: 'basic', rmb: 'q' }, levelSel: 0, menu: '', panelHero: 0,
  touch: { on: false, mv: { x: 0, y: 0 }, aim: { x: 0, y: 0 }, aimActive: false, atk: false, atkBtn: false, q: false, e: false, r: false, ptrs: {} }
};

const noop = function () {};

function makeCtx() {
  const t = {};
  return new Proxy(t, {
    get(o, k) {
      if (k in o) return o[k];
      if (k === 'measureText') return function () { return { width: 10 }; };
      if (k === 'createLinearGradient' || k === 'createRadialGradient') return function () { return { addColorStop: noop }; };
      return noop;
    },
    set(o, k, v) { o[k] = v; return true; }
  });
}
function makeSpriteCanvas() {
  return {
    width: 0, height: 0, getContext: function () { return makeCtx(); }, addEventListener: noop,
    getBoundingClientRect: function () { return { left: 0, top: 0, width: 800, height: 450 }; }
  };
}

// Песочница со скриптами библиотеки «Ролевой» в порядке rpg/lib-list.js (общая глобальная область, как в браузере)
function rpgSandbox() {
  const store = {};
  const mainCanvas = {
    width: 800, height: 450, getContext: function () { return makeCtx(); }, addEventListener: noop,
    getBoundingClientRect: function () { return { left: 0, top: 0, width: 800, height: 450 }; }, setPointerCapture: noop
  };
  const sb = {
    console: console,
    window: { addEventListener: noop, requestAnimationFrame: function () { return 1; } },
    document: {
      getElementById: function (id) { return id === 'game' ? mainCanvas : null; },
      createElement: function () { return makeSpriteCanvas(); }, addEventListener: noop
    },
    localStorage: {
      getItem: function (k) { return k in store ? store[k] : null; },
      setItem: function (k, v) { store[k] = String(v); }, removeItem: function (k) { delete store[k]; }
    },
    navigator: {}, performance: { now: function () { return 0; } },
    setTimeout: setTimeout, clearTimeout: clearTimeout, setInterval: setInterval, clearInterval: clearInterval,
    Math: Math, Date: Date, JSON: JSON, Object: Object, Array: Array, String: String,
    Number: Number, Boolean: Boolean, Error: Error, TypeError: TypeError, Map: Map,
    isNaN: isNaN, parseInt: parseInt, parseFloat: parseFloat
  };
  sb.globalThis = sb;
  vm.createContext(sb);
  sb.rg = JSON.parse(JSON.stringify(RG0));                 // rg «Ролевой» (в онлайне game.js нет — состояние своё)
  // общие модули (common/): clamp/rnd/pick нужны картам, buildSprite — моделям, AudioCore — звукам rsfx (без звука — no-op)
  const pre = ['util.js', 'sprite.js', 'audio.js'];
  for (let i = 0; i < pre.length; i++) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'common', pre[i]), 'utf8'), sb, { filename: pre[i] });
  }
  const list = LIB.RPG_LIB_SCRIPTS;
  for (let i = 0; i < list.length; i++) {
    vm.runInContext(fs.readFileSync(path.join(RPG, list[i]), 'utf8'), sb, { filename: path.basename(list[i]) });
  }
  if (!list.length) throw new Error('пустой список скриптов библиотеки rpg/lib-list.js');
  return sb;
}

// Мир для шарда: mapName 'war' (карта войны 512×512) или 'level2' (встроенная «КОРОЛЕВСТВО»).
// opt.file — файл карты v3 на диске (dev-режим); нет файла — карта строится генератором.
function rpgMapLoad(mapName, opt) {
  opt = opt || {};
  const t0 = Date.now();
  const sb = rpgSandbox();
  const E = function (code) { return vm.runInContext(code, sb); };
  let json = null, fromFile = '';
  if (opt.file && fs.existsSync(opt.file)) {
    try {
      const j = JSON.parse(fs.readFileSync(opt.file, 'utf8'));
      if (j && j.v === 3 && j.chunks) { json = j; fromFile = opt.file; }
    } catch (e) { json = null; }
  }
  if (!json) json = E('mapToJSON(' + (mapName === 'level2' ? 'buildLevel2()' : 'buildWarMap()') + ')');
  // Проходимость по символу легенды RLE (как tileWalk в игре: нет флага walk:false → проходим)
  const legend = E('TILE_LEGEND'), tileWalk = E('tileWalk'), walkCh = {};
  for (const ch in legend) walkCh[ch] = tileWalk(legend[ch]) ? 1 : 0;
  // Классы героев: скорость бега и индекс вида сущности (0..3) для пакета спавна 0x12
  const hc = E('HERO_CLASSES'), classes = {}, clsIndex = {};
  let ci = 0;
  for (const id in hc) { classes[id] = { name: hc[id].name, speed: hc[id].speed || 5.8 }; clsIndex[id] = ci++; }
  // Типы монстров: 16 + номер в MON_ORDER; таблица MONSTERS «Ролевой» целиком (hp/dmg/speed/range/keep/kind/
  // atkCd/windup/xp/gold/loot/undead/proj/pspeed/raise) — её читают ИИ шарда и бой (server/ai.js, kingdom.js)
  const mo = E('MON_ORDER'), monType = {}, MON = E('MONSTERS'), monsters = {};
  for (let i = 0; i < mo.length; i++) {
    monType[mo[i]] = 16 + i;
    const d = MON[mo[i]];
    monsters[mo[i]] = d || { name: mo[i], hp: 40, dmg: 5, speed: 3, range: 1.25, keep: 4.2, kind: 'melee', atkCd: 1.5 };
  }
  // Таблицы и функции боя/прогресса «Ролевой» (M8: бой, опыт/уровни, умения, крафт, квесты на шарде)
  const items = E('ITEMS'), recipes = E('RECIPES'), quests = E('QUESTS'), mats = E('MATERIALS');
  const fx = {
    xpNeed: E('xpNeed'), heroNew: E('heroNew'), heroStats: E('heroStats'), heroRecalc: E('heroRecalc'),
    heroGainXp: E('heroGainXp'), heroSpend: E('heroSpend'), heroEquip: E('heroEquip'), heroMitigate: E('heroMitigate'),
    heroSkill: E('heroSkill'), heroBuffAdd: E('heroBuffAdd'), heroBuffSum: E('heroBuffSum'),
    abilityDef: E('abilityDef'), abilScale: E('abilScale'), abilChoices: E('abilChoices'),
    applyAbilityPick: E('applyAbilityPick'), giveReward: E('giveReward'), doCraft: E('doCraft'),
    questCheck: E('questCheck'), lootCan: E('lootCan'), recipeHero: E('recipeHero'), rpgHitR: E('rpgHitR'),
    tuneApply: E('tuneApply'), tuneSnapshot: E('tuneSnapshot'), tuneGetVal: E('tuneGetVal'),
    tuneSetVal: E('tuneSetVal'), tuneTable: E('tuneTable')
  };
  return {
    name: json.name || mapName, W: json.w, H: json.h, chunks: json.chunks, fromFile: fromFile,
    boss: json.boss || null,
    spawns: json.spawns || [], start: json.start || { x: 1, y: 1 },
    heroOrder: E('HERO_ORDER'), bosses: E('BOSSES'), bossIds: Object.keys(E('BOSSES')),
    propIds: Object.keys(E('RPG_PROPS')), props: E('RPG_PROPS'),
    walkCh: walkCh, classes: classes, clsIndex: clsIndex, monType: monType, heroDefs: hc,
    monsters: monsters, monOrder: mo.slice(),
    items: items, itemIds: Object.keys(items), recipes: recipes, quests: quests, mats: Object.keys(mats),
    progress: E('RPG_PROGRESS'), statOrder: E('RPG_STATS').map(function (s) { return s.id; }),
    slots: E('ABIL_SLOTS'), fx: fx, RG: E('rg'),
    loadMs: Date.now() - t0
  };
}

module.exports = { rpgMapLoad: rpgMapLoad, rpgSandbox: rpgSandbox };
