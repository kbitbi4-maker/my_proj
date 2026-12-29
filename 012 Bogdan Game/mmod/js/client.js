/* ===================== MMO-КЛИЕНТ: СВЯЗЬ С ШАРДОМ И СОСТОЯНИЕ МИРА (mmod/js/client.js) ===================== */
// Браузерный клиент шарда (server/ + протокол common/mmod-bin.js): WebSocket → ввод 0x01 (20 Гц: маска WASD,
// прицел, seq) и действия 0x05 (умение/цель/действие F/крафт/очко характеристики/выбор умения); от шарда:
// свой герой 0x10 (2 Гц), дельты 0x11, спавн 0x12, деспавн 0x13, события боя 0x14, чанк статики 0x15,
// статы героя/кошелька/квестов 0x16 (только изменившиеся записи). Мир — та же ленивая карта v3 «Ролевой»
// (rpg/js/world.js), герой и прокачка — те же таблицы и формулы «Ролевой» (rpg/js/party.js: heroNew, heroStats,
// abilityDef/abilScale, xpNeed).
// ДВИЖЕНИЕ (как в Quake/Valve: клиентское предсказание + подтверждение ввода + переигровка):
// шаг предсказания фиксированный — 1/20 с, ровно один шаг на один отправленный вход (0x01 с номером seq);
// шард тратит РОВНО один присланный вход за свой тик той же функцией kwMove и тем же dt, поэтому наша
// запись seqHist[seq] — то же состояние, что и у шарда, при любой задержке и джиттере сети. По 0x10 (в нём
// номер подтверждённого входа) расхождение считается от подтверждённого состояния с переигровкой своих
// неподтверждённых шагов и гасится плавно (MMO_COR_T) — без телепортов и «откатов» (рывков).
// МОДЕЛЬ СЕТИ (как Source/Dota 2): шард авторитетен, у клиента три независимых слоя:
// 1) свой герой — предсказание движения по usercmd (выше): управление отзывается сразу при любом пинге;
// 2) чужие герои и монстры — ИНТЕРПОЛЯЦИЯ по буферу точек шарда с задержкой (mmoStep п.5): мир рисуется на
//    задержку интерполяции назад (≈2 интервала дельт), поэтому движение плавное при любом пинге и джиттере;
// 3) свои действия (удар/умение/снаряд) — по ОТВЕТУ шарда (событие 0x14 CAST/HIT): шард обработал — увидели.
// В входе (0x01) шлём задержку обзора (RTT + интерполяция) — по ней шард перематывает монстров при проверке
// попадания (лаг-компенсация удара героя, kingdom.js): бьём по тому, что видели, а не по тому, что «сейчас».
'use strict';
const MMO_VERSION = '0.5.8';
const MMO_STEP_DT = 1 / 20;            // шаг предсказания = шаг тика шарда (K_TICK=20), один шаг на один вход
const MMO_HERO_R = 0.3;                // радиус тела героя — как K_HERO_R шарда
const MMO_SNAP_ERR = 1.25;             // ошибка предсказания (тайлы), после которой герой встаёт на позицию сервера
const MMO_SYNC_EPS = 0.2;              // меньше — считаем квантованием позиции шарда (1/4 тайла)
const MMO_COR_T = 0.12;                // с: постоянная сглаживания поправки позиции (визуально без рывка)
const MMO_IN_MAX = 5;                  // максимум шагов предсказания за кадр (после паузы вкладки не копим долг)
const MMO_ENT_DLY_MIN = 0.12;          // с: минимальная задержка интерполяции чужих сущностей (буфер точек шарда)
const MMO_ENT_DLY_MAX = 0.6;           // с: максимум (медленные кольца LOD — сущность далеко/за экраном)
const MMO_ENT_JUMP = 3.5;              // тайлов: скачок точки шарда (рывок умения/респавн) — не интерполируем
const MMO_ENT_SMOOTH = 0.045;          // с: мягкое сглаживание отрисованной позиции (джиттер/поправки буфера)
const MMO_F_OWN = 1, MMO_F_HERO = 2;   // флаги 0x12: своя сущность / герой (иначе монстр)
const MMO_DIRS = ['down', 'up', 'left', 'right'];   // ракурсы: 0 вниз, 1 вверх, 2 влево, 3 вправо (kwDirOf)
const MMO_SLOTS = ['basic', 'q', 'e', 'r'];         // слоты умений: 0 — обычная атака, 1..3 — Q/E/R
const MMO_SLOT_KEYS = ['ПРОБЕЛ', 'Q', 'E', 'R'];
const MMO_SLOT_BINDS = ['basic', 'q', 'e', 'r'];    // что можно назначить на ЛКМ/ПКМ (панель «МЫШЬ»)
const MMO_BIND_NAME = { basic: 'АВТОАТАКА', q: 'УМЕНИЕ Q', e: 'УМЕНИЕ E', r: 'УМЕНИЕ R' };
const MMO_HERO_DOWN = 10;              // с: павший герой встаёт (как K_HERO_DOWN шарда)
const MMO_MAPS = {                     // размеры карт шарда (в пакетах размер не передаётся — смотреть KM_MAP сервера)
  war: { w: 512, h: 512, name: 'ВОЙНА КОРОЛЕВСТВ' },
  level2: { w: 256, h: 256, name: 'КОРОЛЕВСТВО' }
};
const MMO_MAP_DEF = 'war';
let mmo = mmoNew();
let MMO_CLS = null, MMO_PROPS = null, MMO_WALKCH = null, MMO_ITEMIDS = null;

function mmoNowMs() { return (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now(); }

function mmoNew() {
  return {
    phase: 'lobby',                    // 'lobby' (выбор шарда) | 'conn' (подключение) | 'play' (в мире)
    url: '', id: '', name: '', cls: 'warrior', sk: '', mapName: MMO_MAP_DEF,
    ws: null, open: false, err: '',
    srvVer: '', hello: false, noHelloT: 0, stale: false,   // приветствие 0x17: версия шарда; нет 4 с — шард старого кода
    map: null,                         // ленивая карта v3 (rpg/js/world.js) — собирается из чанков 0x15
    chunks: new Map(),                 // ключ чанка 32×32 -> Uint8Array(1024) проходимости
    mini: null,                        // канва миникарты (2 px на тайл), чанки дорисовываются по 0x15
    self: { id: 0, ready: false, x: 0, y: 0, sx: 0, sy: 0, corX: 0, corY: 0, dir: 0, hp: 100, mask: 0, seq: 0, speed: 5.8,
            anim: 'idle', animT: 0, movT: 0, flip: false, atkT: 0, flash: 0 },
    hero: null,                        // герой игрока — объект «Ролевой» (уровень, статы, умения, экипировка)
    loot: { gold: 0, mats: {} },       // кошелёк: золото и материалы (0x16 kind LOOT)
    quest: { idx: 0, kills: 0 },       // квесты (0x16 kind QUEST)
    target: 0,                         // захваченная цель (id сущности) — клик по врагу
    aim: null, aimOn: false,           // прицел (радианы в осях тайлов) и признак «прицел задан»
    ents: new Map(),                   // чужие сущности по id (герои и монстры шарда)
    prev: {},                          // прошлые позиции для mmDeltaUnpack (int8-сдвиги)
    seqHist: [],                       // seq&127 -> {seq, mask, x, y}: реплика шага шарда для сверки 0x10 (см. mmoSyncSelf)
    keys: { up: false, down: false, left: false, right: false },
    held: { atk: false, q: false, e: false, r: false },      // удержание атаки/умений (клавиши, тач)
    mouse: { x: 400, y: 225, live: false, lmb: false, rmb: false },
    mouseBind: { lmb: 'basic', rmb: 'q' },                   // назначение ЛКМ/ПКМ (как в «Ролевой»: basic/q/e/r)
    touch: { on: false, mv: { x: 0, y: 0 }, aim: { x: 0, y: 0 }, aimActive: false, atk: false, atkBtn: false,
             q: false, e: false, r: false, ptrs: {} },       // сенсорное управление (mmod/js/touch.js)
    menu: '',                          // открытая панель: '' | char | abil | craft | quests | pause | mouse | settings
    btns: [],                          // кнопки панелей (клик/тап — по ним)
    msg: '', msgT: 0, hurtT: 0,        // сообщение по центру и вспышка урона
    fx: [], floats: [], shots: [],     // эффекты и цифры урона (0x14) и снаряды (их полёт рисует сам клиент)
    near: '',                          // подсказка F: костёр / кузница / сундук рядом
    sentAt: {},                        // seq&255 -> время отправки (замер задержки по эху seq в 0x10)
    inAcc: 0, sendN: 0, actN: 0,
    t: 0, camX: 0, camY: 0, camSet: false, fps: 0,
    rtt: 0, rttMin: 0, rttN: 0,
    entDly: 0.2,                       // с: задержка интерполяции чужих сущностей рядом (задержка обзора для шарда)
    bytesIn: 0, bytesOut: 0, pktIn: 0, pktOut: 0, bps: 0, _b0: 0, _sec: 0,
    syncN: 0, syncErr: 0, syncMax: 0, syncSnap: 0,
    saw: { self: 0, delta: 0, spawn: 0, despawn: 0, chunk: 0, event: 0, stats: 0, models: 0 },
    oSelf: {}, oDel: {}, oSp: {}, oDe: {}, oCh: {}, oEv: {}, oIn: {}, oSt: {}, oChat: {}, oMd: {}
  };
}

// ---- таблицы «Ролевой» (порядок ключей совпадает с песочницей шарда: те же скрипты в том же порядке) ----
function mmoClsList() {                 // индекс вида героя (0..3) = порядок HERO_CLASSES, как clsIndex сервера
  if (!MMO_CLS) MMO_CLS = (typeof HERO_CLASSES === 'object') ? Object.keys(HERO_CLASSES) : ['warrior', 'archer', 'mage', 'cleric'];
  return MMO_CLS;
}
function mmoPropIds() {                 // индекс вида объекта в чанке 0x15 = порядок RPG_PROPS (propIds сервера)
  if (!MMO_PROPS) MMO_PROPS = Object.keys(RPG_PROPS);
  return MMO_PROPS;
}
function mmoItemIds() {                 // порядок ITEMS — общий с шардом (номера экипировки в 0x16)
  if (!MMO_ITEMIDS) MMO_ITEMIDS = Object.keys(ITEMS);
  return MMO_ITEMIDS;
}
function mmoWalkCh() {                  // символ легенды RLE -> проходимость (как walkCh шарда)
  if (!MMO_WALKCH) {
    const m = {};
    for (const ch in TILE_LEGEND) m[ch] = tileWalk(TILE_LEGEND[ch]) ? 1 : 0;
    MMO_WALKCH = m;
  }
  return MMO_WALKCH;
}

// ---- проходимость и движение (копия kwWalkDecode / kwMove / kwDirOf шарда: предсказание совпадает) ----
function mmoWalkDecode(rle) {
  const w = new Uint8Array(1024), wc = mmoWalkCh();
  let i = 0, q = 0;
  while (i < rle.length && q < 1024) {
    const ch = rle.charAt(i++);
    let n = 0;
    while (i < rle.length) { const c = rle.charCodeAt(i); if (c < 48 || c > 57) break; n = n * 10 + c - 48; i++; }
    if (!n) n = 1;
    const v = wc[ch] || 0;
    while (n-- > 0 && q < 1024) w[q++] = v;
  }
  return w;
}
function mmoWalkAt(tx, ty) {            // по уже принятым чанкам; неизвестный чанк — непроходим
  const w = mmo.chunks.get((tx >> 5) * 4096 + (ty >> 5));
  if (!w) return 0;
  return w[(ty & 31) * 32 + (tx & 31)];
}
function mmoMove(x, y, mask, speed, dt) {
  const mx = ((mask & 8) ? 1 : 0) - ((mask & 4) ? 1 : 0), my = ((mask & 2) ? 1 : 0) - ((mask & 1) ? 1 : 0);
  if (!mx && !my) return null;
  const k = (mx && my) ? 0.7071067811865476 : 1;
  const dx = mx * k * speed * dt, dy = my * k * speed * dt, r = MMO_HERO_R;
  const free = function (px, py) {
    return mmoWalkAt(Math.round(px + r), Math.round(py)) && mmoWalkAt(Math.round(px - r), Math.round(py)) &&
           mmoWalkAt(Math.round(px), Math.round(py + r)) && mmoWalkAt(Math.round(px), Math.round(py - r));
  };
  if (free(x + dx, y + dy)) return { x: x + dx, y: y + dy, mx: mx, my: my };
  if (dx && free(x + dx, y)) return { x: x + dx, y: y, mx: mx, my: 0 };
  if (dy && free(x, y + dy)) return { x: x, y: y + dy, mx: 0, my: my };
  return null;
}
function mmoDirOf(mx, my) {             // ракурс по вектору в осях тайлов (kwDirOf шарда)
  if (!mx && !my) return -1;
  const sx = mx - my, sy = (mx + my) * 0.5;
  if (Math.abs(sx) >= Math.abs(sy)) return sx < 0 ? 2 : 3;
  return sy < 0 ? 1 : 0;
}
// Экранное направление (sx вправо, sy вниз) -> единичный вектор в осях тайлов (как screenDirToTile «Ролевой»)
function mmoScreenDir(sx, sy) {
  const tx = sy + sx, ty = sy - sx, l = Math.hypot(tx, ty) || 1;
  return { x: tx / l, y: ty / l };
}
// Экранные 800×450 -> тайл под курсором мыши (для прицела и клика по врагу)
function mmoMouseTile() {
  const Z = RPG_ZOOM;
  const wx = (mmo.mouse.x - RW / 2) / Z + mmo.camX, wy = (mmo.mouse.y - RH / 2) / Z + mmo.camY;
  return isoToTile(wx, wy);
}

// ---- карта мира: чанки 0x15 кладутся в ленивую карту v3 (map.cd + map.objects) и в проходимость ----
function mmoMapReset(mapName) {
  const d = MMO_MAPS[mapName] || MMO_MAPS[MMO_MAP_DEF];
  mmo.mapName = MMO_MAPS[mapName] ? mapName : MMO_MAP_DEF;
  mmo.map = mapFromJSON3({ v: 3, name: 'MMO', w: d.w, h: d.h, chunks: [] });
  mmo.map.cacheKey = 1;
  mmo.chunks.clear();
  mmo.mini = null;
}
// Погасить готовую канву чанка 16×16 (как mapChunksDrop в world.js)
function mmoDropCanvas(map, cx, cy) {
  if (!map.chunks) return;
  const key = cx * 1000 + cy, ch = map.chunks[key];
  if (!ch) return;
  try { if (ch.c) ch.c.width = 0; } catch (e) { /* канва уже освобождена */ }
  delete map.chunks[key];
  if (map._chunkN) map._chunkN--;
  if (map._cb && map._cb.key === key) map._cb = null;
}
// Миникарта шарда: канва 2 px на тайл, чанки дорисовываются по мере прихода 0x15 (mmoMiniInit — лениво в HUD)
function mmoMiniChunk(cx, cy, rle) {
  const c = mmo.mini;
  if (!c) return;
  const g = c.getContext('2d');
  let i = 0, q = 0;
  const x0 = cx * 32, y0 = cy * 32;
  while (i < rle.length && q < 1024) {
    const ch = rle.charAt(i++);
    let n = 0;
    while (i < rle.length) { const cc = rle.charCodeAt(i); if (cc < 48 || cc > 57) break; n = n * 10 + cc - 48; i++; }
    if (!n) n = 1;
    const t = RPG_TILES[TILE_LEGEND[ch] || 'void'];
    g.fillStyle = (t && t.col) || '#0a0d11';
    for (let j = 0; j < n && q < 1024; j++, q++) g.fillRect((x0 + (q & 31)) * 2, (y0 + (q >> 5)) * 2, 2, 2);
  }
}
function mmoMiniInit() {
  if (mmo.mini) return mmo.mini;
  const d = MMO_MAPS[mmo.mapName] || MMO_MAPS[MMO_MAP_DEF];
  const c = document.createElement('canvas');
  c.width = d.w * 2; c.height = d.h * 2;
  const g = c.getContext('2d');
  g.fillStyle = '#0a0d11'; g.fillRect(0, 0, c.width, c.height);
  mmo.mini = c;
  const cd = mmo.map && mmo.map.cd;
  if (cd) for (const k in cd) mmoMiniChunk(cd[k].cx, cd[k].cy, cd[k].rle);   // уже принятые чанки
  return c;
}
// Чанк статики 0x15 -> карта «Ролевой» (тайлы в map.cd, объекты в map.objects) + проходимость для предсказания
function mmoChunkIn(o) {
  const map = mmo.map;
  if (!map) return;
  const cx = o.cx | 0, cy = o.cy | 0, key = cx * 4096 + cy;
  if (mmo.chunks.has(key)) {                       // чанк пришёл повторно (вернулись в кольцо / правка шарда): заменить его
    const bx0 = cx * 32, by0 = cy * 32, objs = map.objects;
    for (let i = objs.length - 1; i >= 0; i--) {
      const q = objs[i];
      if (q.x >= bx0 && q.x < bx0 + 32 && q.y >= by0 && q.y < by0 + 32) objs.splice(i, 1);
    }
  }
  mmo.chunks.set(key, mmoWalkDecode(o.rle || ''));
  const objs = o.objs || [];
  for (let i = 0; i < objs.length; i++) {
    const q = objs[i];
    if (q && RPG_PROPS[q[0]]) mapObjUnpack(q, map);
  }
  map.cd[mapChunkKey(cx, cy)] = { cx: cx, cy: cy, rle: o.rle || '' };
  map._oi = null;                                  // индекс объектов пересобрать
  map.cacheKey++;                                  // сброс кэшей вариантов объектов и полей крыш
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) mapDropChunk(map, cx + dx, cy + dy);
  for (let rcy = cy * 2 - 1; rcy <= cy * 2 + 2; rcy++)
    for (let rcx = cx * 2 - 1; rcx <= cx * 2 + 2; rcx++) mmoDropCanvas(map, rcx, rcy);
  map._rf = null; map._rfKey = -1;
  mmoMiniChunk(cx, cy, o.rle || '');
  mmo.saw.chunk++;
}

// ---- сущности ----
// Буфер точек шарда (snaps) — основа интерполяции чужих сущностей: каждая дельта кладёт точку со временем
// приёма, рисуем на задержку dly (≈1,5 интервала дельт этой сущности) — плавно при любом пинге и джиттере.
function mmoEntNew(o) {
  return { id: o.id, type: o.mtype, hero: !!(o.flags & MMO_F_HERO), x: o.x, y: o.y,
           snaps: [{ t: mmo.t, x: o.x, y: o.y, dir: 0 }], intT: 0.15, dly: MMO_ENT_DLY_MIN,
           dir: 0, hp: o.hp, movT: 0, anim: 'idle', animT: 0, flip: false, flash: 0, atk: 0 };
}
// Новая точка шарда в буфер: интервал дельт (LOD кольца сущности) и потолок буфера. Шард шлёт дельты только
// по изменению, поэтому после стоянки (или на первом пакете после спавна) приходит разрыв больше задержки
// отрисовки — тогда перед новой точкой ставим «якорь» (прежняя позиция на задержку раньше), иначе интерполяция
// прыгала бы в конец длинного отрезка.
function mmoSnapPush(e, x, y, dir) {
  const sn = e.snaps, last = sn[sn.length - 1];
  const dtE = mmo.t - last.t;
  if (dtE > 0.02 && dtE < 0.55) e.intT += (dtE - e.intT) * (dtE > e.intT ? 0.6 : 0.2);   // LOD-интервал дельт
  if (dtE > e.dly * 1.1)
    sn.push({ t: mmo.t - Math.min(0.55, Math.max(e.intT, e.dly)), x: last.x, y: last.y, dir: last.dir });
  sn.push({ t: mmo.t, x: x, y: y, dir: dir | 0 });
  while (sn.length > 2 && mmo.t - sn[0].t > 1.2) sn.shift();
  if (sn.length > 24) sn.shift();
}
function mmoSelfDef() { return (typeof HERO_CLASSES === 'object' && HERO_CLASSES[mmo.cls]) || null; }
function mmoEntDef(e) {                // строка таблицы «Ролевой» по типу сущности шарда (для спрайта)
  if (e.hero) return HERO_CLASSES[mmoClsList()[e.type]] || null;
  const id = (typeof MON_ORDER !== 'undefined') ? MON_ORDER[e.type - 16] : '';
  return (id && MONSTERS[id]) || null;
}
// ---- таблица моделей 0x19 (dev-режим шарда): вариант модели, размер и тело персонажа → таблицы «Ролевой» ----
// Применяется теми же правилами, что редактор персонажей (tuneSetVal): смена модели/размера без перезахода.
function mmoModelsApply(o) {
  const cls = mmoClsList();
  for (let i = 0; i < o.n; i++) {
    const e = o.list[i];
    const kind = e.kind === 0 ? 'hero' : 'mon';
    const id = kind === 'hero' ? cls[e.ix] : ((typeof MON_ORDER !== 'undefined') ? MON_ORDER[e.ix] : '');
    if (!id || typeof tuneSetVal !== 'function') continue;
    if (e.model) tuneSetVal(kind, id, 'model', e.model);
    if (e.size > 0) tuneSetVal(kind, id, 'size', e.size);
    if (e.body > 0) tuneSetVal(kind, id, 'body', e.body);
    if (kind === 'hero' && id === mmo.cls) { const d = HERO_CLASSES[id]; if (d && d.speed) mmo.self.speed = d.speed; }
  }
  mmo.saw.models++;
}

// ---- ГЕРОЙ ИГРОКА: прогресс приходит с шарда (0x16), формулы/таблицы — «Ролевой» (rpg/js/party.js) ----
function mmoHeroMake() {                 // заготовка героя класса (heroNew «Ролевой»); значения придут в 0x16
  const cls = mmo.cls;
  if (typeof heroNew !== 'function' || !HERO_CLASSES[cls]) return null;
  const h = heroNew(cls, false, mmo.sk || '');
  h.auto = false; h.isPlayer = true; h.buffs = []; h.shield = 0; h.shieldT = 0;
  if (!h.cd) h.cd = { basic: 0, q: 0, e: 0, r: 0 };
  mmo.hero = h;
  return h;
}
function mmoSkill(h, slot) {             // умение героя в слоте с учётом ранга (как heroSkill «Ролевой»)
  if (!h || !h.def) return null;
  if (slot === 'basic') return h.def.basic;
  const i = slot === 'q' ? 0 : (slot === 'e' ? 1 : (slot === 'r' ? 2 : -1));
  if (i < 0) return null;
  const own = h.skills && h.skills[i];
  if (!own) return null;
  const def = abilityDef(h.cls, own.id);
  return def ? abilScale(def, own.rank) : null;
}
function mmoHeroApply(o) {               // пакет 0x16 kind HERO: применяем только пришедшие поля
  const h = mmo.hero || mmoHeroMake();
  if (!h) return;
  const ab = (h.def && h.def.abilities) || [];
  const sk = [-1, -1, -1];
  let hp = -1, mp = -1, gw = -1, ga = -1;
  for (let i = 0; i < o.n; i++) {
    const r = o.recs[i], v = r.v;
    switch (r.k) {
      case MM_ST.LVL: h.level = v; break;
      case MM_ST.XP: h.xp = v; break;
      case MM_ST.XPN: h.xpNext = v || 1; break;
      case MM_ST.HP: hp = v; break;
      case MM_ST.MP: mp = v; break;
      case MM_ST.MHP: h._mhp = v; break;
      case MM_ST.MMP: h._mmp = v; break;
      case MM_ST.STR: h.str = v; break;
      case MM_ST.DEX: h.dex = v; break;
      case MM_ST.INT: h.int = v; break;
      case MM_ST.VIT: h.vit = v; break;
      case MM_ST.PTS: h.points = v; break;
      case MM_ST.ABIL: h.abilPts = v; break;
      case MM_ST.SQ: sk[0] = v; break;
      case MM_ST.SE: sk[1] = v; break;
      case MM_ST.SR: sk[2] = v; break;
      case MM_ST.GW: gw = v; break;
      case MM_ST.GA: ga = v; break;
      case MM_ST.DEAD: h.dead = !!v; break;
      case MM_ST.DOWN: h.downT = v; break;
    }
  }
  for (let i = 0; i < 3; i++) {
    const v = sk[i];
    if (v < 0) continue;
    if (!v) { if (h.skills[i]) h.skills.splice(i, 1); continue; }
    const a = ab[((v >> 4) & 15) - 1];
    if (!a) continue;
    if (h.skills[i]) { h.skills[i].id = a.id; h.skills[i].rank = v & 15; }
    else h.skills[i] = { id: a.id, rank: v & 15 };
  }
  if (gw >= 0) { const ids = mmoItemIds(); h.gear.weapon = gw ? (ids[gw - 1] || null) : null; }
  if (ga >= 0) { const ids = mmoItemIds(); h.gear.armor = ga ? (ids[ga - 1] || null) : null; }
  h.stats = heroStats(h);                // производные по формулам «Ролевой»
  if (h._mhp > 0) { h.maxHp = h._mhp; h.stats.maxHp = h._mhp; }
  if (h._mmp > 0) { h.maxMp = h._mmp; h.stats.maxMp = h._mmp; }
  h.hp = hp >= 0 ? Math.min(hp, h.maxHp) : Math.min(h.hp, h.maxHp);
  h.mp = mp >= 0 ? Math.min(mp, h.maxMp) : Math.min(h.mp, h.maxMp);
  if (!h.dead) h.downT = 0;
}
function mmoLootApply(o) {               // пакет 0x16 kind LOOT: золото (k=1), материалы (k=2+i по порядку MATERIALS)
  const ids = Object.keys(MATERIALS);
  for (let i = 0; i < o.n; i++) {
    const r = o.recs[i];
    if (r.k === 1) mmo.loot.gold = r.v;
    else if (r.k >= 2) { const id = ids[r.k - 2]; if (id) mmo.loot.mats[id] = r.v; }
  }
}
function mmoQuestApply(o) {              // пакет 0x16 kind QUEST: номер квеста (k=1), убито монстров (k=2)
  for (let i = 0; i < o.n; i++) {
    const r = o.recs[i];
    if (r.k === 1) mmo.quest.idx = r.v;
    else if (r.k === 2) mmo.quest.kills = r.v;
  }
}

// ---- события боя 0x14: цифры урона, вспышки, эффекты, звук (rsfx «Ролевой») ----
function mmoSay(txt, t) { mmo.msg = txt; mmo.msgT = t || 2.4; }
function mmoFloat(x, y, txt, col) {
  mmo.floats.push({ x: x, y: y, txt: txt, col: col || '#ffffff', head: 56, t: 0, dur: 0.9 });
  if (mmo.floats.length > 60) mmo.floats.shift();
}
function mmoFx(o) { o.t = 0; mmo.fx.push(o); if (mmo.fx.length > 40) mmo.fx.shift(); }
function mmoEv(o) {
  const k = o.kind, id = o.id, v = o.val, s = mmo.self;
  const e = mmo.ents.get(id), own = id === s.id;
  if (k === MM_EV.HIT) {                     // удар по монстру
    if (e) {
      e.flash = 0.14;
      const d = Math.hypot(e.x - s.x, e.y - s.y);
      if (d < 14) mmoFloat(e.x, e.y, String(v), '#ffffff', e.hero ? 0.6 : 0.7);
      if (d < 10) rsfx.hit();
    }
  } else if (k === MM_EV.KILL) {             // монстр убит
    if (e) {
      mmoFx({ kind: 'ring', x: e.x, y: e.y, r: 0.9, dur: 0.4, col: '#ffd24a' });
      mmo.ents.delete(id); delete mmo.prev[id];
      if (mmo.target === id) mmo.target = 0;
    }
    rsfx.die();
  } else if (k === MM_EV.HURT) {             // урон герою (и полёт снаряда от монстра-стрелка)
    if (own) { mmo.hurtT = 0.34; mmoFloat(s.x, s.y, '-' + v, '#ff6a5a', 0.7); rsfx.hurt(); mmoMonShot(s.x, s.y); }
    else if (e) { e.flash = 0.16; mmoFloat(e.x, e.y, '-' + v, '#ff6a5a', 0.7); mmoMonShot(e.x, e.y); }
  } else if (k === MM_EV.DOWN) {
    if (own) { mmoSay('ВЫ ПАЛИ! ВЕРНЁТЕСЬ ЧЕРЕЗ ' + MMO_HERO_DOWN + ' С'); rsfx.die(); }
    else if (e) mmoFloat(e.x, e.y, 'ПАЛ', '#ff6a5a', 0.8);
  } else if (k === MM_EV.UP) {
    if (own) { mmoSay('ВЫ ВЕРНУЛИСЬ В БОЙ'); rsfx.heal(); mmoFx({ kind: 'ring', x: s.x, y: s.y, r: 1.1, dur: 0.5, col: '#8fe6a0' }); }
    else if (e) mmoFloat(e.x, e.y, 'В БОЙ', '#8fe6a0', 0.8);
  } else if (k === MM_EV.LVL) {              // новый уровень
    if (own || !id) {
      mmoSay('НОВЫЙ УРОВЕНЬ ' + v + '! +' + (RPG_PROGRESS.points || 3) + ' ОЧКОВ ХАРАКТЕРИСТИК (C)');
      rsfx.levelup();
      mmoFx({ kind: 'ring', x: s.x, y: s.y, r: 1.6, dur: 0.6, col: '#ffe66a' });
    }
  } else if (k === MM_EV.CAST) {             // применение умения (ответ шарда): анимация удара и полёт снаряда
    if (own) {
      s.anim = 'attack'; s.animT = 0; s.atkT = 0.28;
      mmoCastFx(mmoSkill(mmo.hero, MMO_SLOTS[v]), mmo.target);   // свой выстрел — по подтверждению шарда
    } else if (e) { e.atk = 0.28; mmoOtherCastFx(e, v); }
  } else if (k === MM_EV.HEAL) {             // лечение
    if (own) mmoFloat(s.x, s.y, '+' + v, '#8fe6a0', 0.7);
    else if (e) mmoFloat(e.x, e.y, '+' + v, '#8fe6a0', 0.7);
    if (v > 0) rsfx.heal();
  } else if (k === MM_EV.CRAFT) {            // рецепт создан
    const rec = RECIPES[id];
    if (rec && ITEMS[rec.item]) mmoSay('СОЗДАНО: ' + ITEMS[rec.item].name, 2.4);
    rsfx.craft();
  } else if (k === MM_EV.NOMANA) {           // отказ умения (нет слота / КД / мана)
    const h = mmo.hero, slot = MMO_SLOTS[v];
    if (h && slot && id === 1) h.cd[slot] = 0;      // КД разошёлся с шардом — сброс предсказания
    if (id === 2) { mmoSay('НЕ ХВАТАЕТ МАНЫ', 1.0); rsfx.alert(); }
  } else if (k === MM_EV.REST) {             // отдых у костра
    mmoSay('ОТДЫХ У КОСТРА: ЗДОРОВЬЕ И МАНА ВОССТАНОВЛЕНЫ'); rsfx.heal();
    mmoFx({ kind: 'ring', x: s.x, y: s.y, r: 2.2, dur: 0.6, col: '#ffd24a' });
  } else if (k === MM_EV.QUEST) {            // квест выполнен
    const q = QUESTS[id];
    mmoSay('КВЕСТ ВЫПОЛНЕН: ' + (q ? q.title : '') + ' — НАГРАДА ПОЛУЧЕНА', 3.2); rsfx.quest();
  } else if (k === MM_EV.CHEST) {            // сундук
    if (id === 1) { mmoSay('СУНДУК: +' + v + ' ЗОЛОТА', 2.6); rsfx.coin(); mmoFx({ kind: 'ring', x: s.x, y: s.y, r: 1.0, dur: 0.4, col: '#ffd24a' }); }
    else mmoSay('СУНДУК ПУСТ / РЯДОМ НЕЧЕГО', 1.6);
  } else if (k === MM_EV.FORGE) {            // рядом кузница — панель крафта
    mmo.menu = 'craft'; rsfx.ui();
  }
}

// ---- подтверждение своего героя 0x10: сверка по НОМЕРУ ВХОДА (seq) — шард подтверждает, какой вход применён ----
// 1) rec = наше состояние ПОСЛЕ этого же шага (seqHist) — при точном совпадении модели оно равно позиции шарда;
// 2) расхождение пересчитывается от позиции шарда с переигровкой своих неподтверждённых шагов (rewind + replay);
// 3) поправка не телепортирует: она копится в s.corX/corY и гасится плавно за ~MMO_COR_T (визуально без рывка).
function mmoSyncSelf(o) {
  const s = mmo.self;
  mmo.syncN++;
  const rec = mmo.seqHist[o.seq & 127];
  // в 0x10 номер входа 8-битный (mmSelfPack: seq & 255), у нас счётчик 16-битный — сверяем младший байт
  if (!rec || (rec.seq & 255) !== o.seq) return;                // подтверждение очень старого входа — пропускаем
  const back = (s.seq - rec.seq) & 65535;                       // сколько наших шагов шард ещё не подтвердил
  if (back > 127) return;
  const ex = o.x - rec.x, ey = o.y - rec.y;
  const err = Math.sqrt(ex * ex + ey * ey);
  mmo.syncErr = err;
  if (err > mmo.syncMax) mmo.syncMax = err;
  if (err < MMO_SYNC_EPS) return;                               // в пределах кванта 1/4 тайла — не трогаем
  const snap = err > MMO_SNAP_ERR;                              // совсем разошлись (рывок умения/застряли) — телепорт
  let px = o.x, py = o.y;                                       // позиция шарда на подтверждённом входе
  for (let i = 1; i <= back; i++) {                             // переигровка своих неподтверждённых шагов
    const q = (rec.seq + i) & 65535, r = mmo.seqHist[q & 127];
    if (!r || r.seq !== q) break;
    const mv = mmoMove(px, py, r.mask, s.speed, MMO_STEP_DT);
    if (mv) { px = mv.x; py = mv.y; }
    r.x = px; r.y = py;
  }
  const ddx = px - s.sx, ddy = py - s.sy;                       // на сколько исправленная позиция отличается от предсказанной
  s.sx = px; s.sy = py;                                         // реплика — на исправленную (шард + наши шаги)
  if (snap) { mmo.syncSnap++; s.x = px; s.y = py; s.corX = 0; s.corY = 0; return; }
  s.corX += ddx; s.corY += ddy;                                 // видимую позицию подтягиваем плавно, без рывка
}

// ---- приём пакета шарда ----
function mmoRecv(u8) {
  if (!u8 || !u8.length) return;
  mmo.bytesIn += u8.length; mmo.pktIn++;
  const t = u8[0], s = mmo.self;
  if (t === MM.SELF) {
    const o = mmSelfUnpack(u8, mmo.oSelf);
    if (!o) return;
    mmo.saw.self++;
    const t0 = mmo.sentAt[o.seq];
    if (t0 != null) {                               // задержка по эху seq (включает ожидание 0x10 — 2 Гц)
      const rtt = mmoNowMs() - t0;
      delete mmo.sentAt[o.seq];
      if (rtt >= 0 && rtt < 5000) {
        mmo.rtt = rtt; mmo.rttN++;
        if (!mmo.rttMin || rtt < mmo.rttMin) mmo.rttMin = rtt;
        else mmo.rttMin += (rtt - mmo.rttMin) * 0.02;
      }
    }
    s.hp = o.hp;
    if (o.dir >= 0 && o.dir <= 3 && !(s.mask & 15)) s.dir = o.dir;
    if (s.ready) mmoSyncSelf(o);
  } else if (t === MM.CHUNK) {
    const o = mmChunkUnpack(u8, mmo.oCh, mmoPropIds());
    if (o) mmoChunkIn(o);
  } else if (t === MM.SPAWN) {
    const o = mmSpawnUnpack(u8, mmo.oSp);
    if (!o) return;
    mmo.saw.spawn++;
    if (o.flags & MMO_F_OWN) {                      // своя сущность: сервер сообщает id и стартовую позицию
      s.id = o.id; s.x = o.x; s.y = o.y; s.hp = o.hp; s.ready = true; s.dir = o.dir | 0;
      s.sx = o.x; s.sy = o.y; s.corX = 0; s.corY = 0; s.mask = 0; mmo.seqHist.length = 0;
      mmo.camSet = false;
      if (!mmo.hero) mmoHeroMake();                 // прогресс (0x16) мог прийти раньше или позже
      if (mmo.phase === 'conn') mmo.phase = 'play';
    } else {
      mmo.ents.set(o.id, mmoEntNew(o));
      mmo.prev[o.id] = { x: o.x, y: o.y };
    }
  } else if (t === MM.DESPAWN) {
    const o = mmDespawnUnpack(u8, mmo.oDe);
    if (!o) return;
    mmo.saw.despawn++;
    mmo.ents.delete(o.id); delete mmo.prev[o.id];
    if (mmo.target === o.id) mmo.target = 0;
  } else if (t === MM.DELTA) {
    const o = mmDeltaUnpack(u8, mmo.oDel, mmo.prev);
    if (!o) return;
    mmo.saw.delta++;
    for (let i = 0; i < o.n; i++) {
      const d = o.list[i], p = mmo.prev[d.id] || (mmo.prev[d.id] = { x: d.x, y: d.y });
      p.x = d.x; p.y = d.y;
      const e = mmo.ents.get(d.id);
      if (!e) continue;
      const lp = e.snaps[e.snaps.length - 1];                     // точка шарда в буфер интерполяции (mmoStep п.5)
      if (lp.x !== d.x || lp.y !== d.y || lp.dir !== d.dir) mmoSnapPush(e, d.x, d.y, d.dir);
      if (d.hp >= 0) e.hp = d.hp;
    }
  } else if (t === MM.EVENT) {
    const o = mmEventUnpack(u8, mmo.oEv);
    if (!o) return;
    mmo.saw.event++;
    mmoEv(o);
  } else if (t === MM.STATS) {
    const o = mmStatsUnpack(u8, mmo.oSt);
    if (!o) return;
    mmo.saw.stats++;
    if (o.kind === MM_ST_KIND.HERO) mmoHeroApply(o);
    else if (o.kind === MM_ST_KIND.LOOT) mmoLootApply(o);
    else if (o.kind === MM_ST_KIND.QUEST) mmoQuestApply(o);
  } else if (t === MM.MODELS) {
    const o = mmModelsUnpack(u8, mmo.oMd);
    if (o) mmoModelsApply(o);
  } else if (t === MM.CHAT) {
    const o = mmChatUnpack(u8, mmo.oChat);
    if (!o) return;
    if (o.kind === 3 && o.text.indexOf('MMO ') === 0) {     // приветствие шарда: версия сервера
      mmo.hello = true; mmo.srvVer = o.text.slice(4); mmo.stale = false;
      mmoStoreSet('mmo_srv', mmo.srvVer);                   // живой шард — в шапку лобби и в HUD (mmoVerSync)
      if (typeof mmoVerSync === 'function') mmoVerSync();
      if (mmo.srvVer !== MMOD_VER)
        mmoSay('ВЕРСИЯ ШАРДА ' + mmo.srvVer + ' ≠ КЛИЕНТА ' + MMOD_VER + ' — ОБНОВИТЕ СТРАНИЦУ (CTRL+F5)', 5);
    }
  }
}

// ---- действия 0x05: умение/атака, цель, F, крафт, очко характеристики, выбор умения ----
function mmoTargetEnt() {                // захваченная кликом цель (живой монстр не дальше 11 тайлов)
  const id = mmo.target;
  if (!id) return null;
  const e = mmo.ents.get(id), s = mmo.self;
  if (!e || e.hero || Math.hypot(e.x - s.x, e.y - s.y) > 11) { mmo.target = 0; return null; }
  return e;
}
function mmoNearestMonster(range) {      // ближайший монстр в радиусе (для авто-цели умений)
  const s = mmo.self;
  let best = null, bd = range;
  for (const e of mmo.ents.values()) {
    if (e.hero) continue;
    const d = Math.hypot(e.x - s.x, e.y - s.y);
    if (d <= bd) { bd = d; best = e; }
  }
  return best;
}
// ---- снаряды: полёт рисует КЛИЕНТ (шард бьёт мгновенно, снаряды не моделирует — только события 0x14) ----
function mmoShotAdd(x0, y0, x1, y1, kind, speed, blast, opt) {
  const d = Math.hypot(x1 - x0, y1 - y0);
  if (d < 0.05) return;
  mmo.shots.push({ x0: x0, y0: y0, x1: x1, y1: y1, kind: kind || 'arrow', blast: blast || 0,
    hit: !!opt, pierce: (opt && opt.pierce) || 0, hitIds: [],      // hit: стрела гаснет на первом монстре по пути
    t: 0, dur: Math.max(0.06, d / (speed || 14)) });
  if (mmo.shots.length > 48) mmo.shots.shift();
}
// Первый монстр на отрезке полёта стрелы (для гашения снаряда при попадании): ближайший к началу отрезка
function mmoShotFirstHit(x0, y0, x1, y1, hitIds) {
  let best = null, bt = 2;
  const sx = x1 - x0, sy = y1 - y0, sl = sx * sx + sy * sy || 0.0001;
  for (const e of mmo.ents.values()) {
    if (e.hero) continue;
    if (hitIds && hitIds.indexOf(e.id) >= 0) continue;
    const def = mmoEntDef(e);
    let t = ((e.x - x0) * sx + (e.y - y0) * sy) / sl;
    t = t < 0 ? 0 : (t > 1 ? 1 : t);
    const r = 0.2 + (def && typeof rpgHitR === 'function' ? rpgHitR(def) : 0.3);
    if (Math.hypot(e.x - (x0 + sx * t), e.y - (y0 + sy * t)) > r) continue;
    if (t < bt) { bt = t; best = e; }
  }
  return best;
}
function mmoShotFan(sk, x0, y0, dx, dy, dist) {   // веер (залп): count снарядов с разбросом spread
  const n = sk.kind === 'volley' ? Math.max(1, sk.count || 1) : 1;
  const sp = sk.spread || 0.4, proj = sk.proj || (sk.kind === 'shot' || sk.kind === 'volley' ? 'arrow' : 'fire');
  const opt = { pierce: sk.pierce || 0 };          // без pierce стрела исчезает на первой же цели
  for (let i = 0; i < n; i++) {
    const a = n > 1 ? ((i / (n - 1)) - 0.5) * sp : 0, ca = Math.cos(a), sa = Math.sin(a);
    mmoShotAdd(x0, y0, x0 + (dx * ca - dy * sa) * dist, y0 + (dx * sa + dy * ca) * dist, proj, sk.speed || 14, sk.blast || 0, opt);
  }
}
function mmoDirVec(dir) {                 // ракурс (0 вниз,1 вверх,2 влево,3 вправо) -> единичный вектор в осях тайлов
  const d = MMO_DIRS[dir | 0] || 'down';
  return mmoScreenDir(d === 'left' ? -1 : (d === 'right' ? 1 : 0), d === 'up' ? -1 : (d === 'down' ? 1 : 0));
}
function mmoShotSkill(sk) {               // умение со снарядом? (shot/bolt/fireball/volley)
  if (!sk) return false;
  const k = sk.kind;
  return k === 'shot' || k === 'bolt' || k === 'fireball' || k === 'volley';
}
// Свой выстрел: от героя к цели (или по прицелу/лицу на дальность умения)
function mmoCastFx(sk, tgtId) {
  if (!mmoShotSkill(sk)) return;
  const s = mmo.self, range = sk.range || 6;
  const tgt = tgtId ? mmo.ents.get(tgtId) : null;
  let dx, dy, dist;
  if (tgt) {
    dx = tgt.x - s.x; dy = tgt.y - s.y; dist = Math.hypot(dx, dy);
    if (dist < 0.05) return;
    dx /= dist; dy /= dist;
    if (sk.pierce) dist = range + 0.6;            // пробивающая летит дальше цели (насквозь)
  } else {
    if (mmo.aimOn && mmo.aim != null) { dx = Math.cos(mmo.aim); dy = Math.sin(mmo.aim); }
    else { const v = mmoDirVec(s.dir); dx = v.x; dy = v.y; }
    dist = range;
  }
  mmoShotFan(sk, s.x, s.y, dx, dy, Math.min(dist, range + 0.6));
}
// Чужой герой применил умение (CAST: id — сущность, val — слот 0..3): веер к ближайшему монстру или по лицу
function mmoOtherCastFx(e, slotI) {
  if (!e || !e.hero) return;
  const def = mmoEntDef(e);
  if (!def) return;
  const sk = slotI ? ((def.abilities || [])[slotI - 1] || null) : def.basic;
  if (!mmoShotSkill(sk)) return;
  const range = sk.range || 6;
  let best = null, bd = range + 0.6;
  for (const o of mmo.ents.values()) {
    if (o.hero || o === e) continue;
    const d = Math.hypot(o.x - e.x, o.y - e.y);
    if (d < bd) { bd = d; best = o; }
  }
  let dx, dy, dist;
  if (best) { dx = best.x - e.x; dy = best.y - e.y; dist = Math.hypot(dx, dy) || 1; dx /= dist; dy /= dist; }
  else { const v = mmoDirVec(e.dir); dx = v.x; dy = v.y; dist = range; }
  mmoShotFan(sk, e.x, e.y, dx, dy, Math.min(dist, range + 0.6));
}
// Монстр-стрелок попал по герою (HURT: id героя): показать полёт снаряда от ближайшего монстра с proj
function mmoMonShot(hx, hy) {
  let best = null, bd = 9;
  for (const o of mmo.ents.values()) {
    if (o.hero) continue;
    const def = mmoEntDef(o);
    if (!def || !def.proj) continue;
    const d = Math.hypot(o.x - hx, o.y - hy);
    if (d > bd || d < 1.5) continue;
    bd = d; best = o;
  }
  if (!best) return;
  mmoShotAdd(best.x, best.y, hx, hy, mmoEntDef(best).proj, (mmoEntDef(best).pspeed || 12) * 1.6, 0);
}

// Применить умение (slotI: 0 basic, 1 Q, 2 E, 3 R) по цели/цели кликом/прицелу. Шард обработает действие сам
// (с задержкой сети) и пришлёт событие CAST/HIT — по нему клиент и рисует удар/снаряд (mmoEv). Здесь только
// отправка 0x05 и локальный КД/мана как «заявка» (отказ шарда NOMANA сбрасывает КД — mmoEv).
function mmoCast(slotI, tgtId) {
  const h = mmo.hero, s = mmo.self;
  if (!h || h.dead || mmo.menu || !s.ready) return false;
  const slot = MMO_SLOTS[slotI];
  const sk = mmoSkill(h, slot);
  if (!sk) return false;
  if ((h.cd[slot] || 0) > 0) return false;
  if (sk.mp && h.mp < sk.mp) return false;
  let t = tgtId | 0;
  if (!t) { const tc = mmoTargetEnt(); if (tc) t = tc.id; }
  if (!mmoAct(MM_ACT.CAST, slotI, t)) return false;
  if (sk.mp) h.mp = Math.max(0, h.mp - sk.mp);
  const instant = sk.kind === 'dash' || sk.kind === 'nova' || sk.kind === 'heal' || sk.kind === 'buff' || sk.kind === 'shield';
  h.cd[slot] = (sk.cd || h.def.basic.cd) / (instant ? 1 : ((h.stats && h.stats.aspd) || 1));
  return true;
}
function mmoSelect(id) {                 // захват цели кликом по врагу / снятие (id = 0)
  id = id | 0;
  if (mmo.target === id) return;
  mmo.target = id;
  if (mmo.self.ready) mmoAct(MM_ACT.TARGET, 0, id);
}
function mmoInteract() { if (mmo.self.ready) mmoAct(MM_ACT.USE, 0, 0); }
function mmoSpend(statIx) { if (mmo.self.ready) mmoAct(MM_ACT.STAT, statIx | 0, 0); }
function mmoCraft(recIx) { if (mmo.self.ready) mmoAct(MM_ACT.CRAFT, recIx | 0, 0); }
function mmoPickAbil(id, up) {           // id — умение класса (строка), up — усилить изученное (иначе выучить)
  const h = mmo.hero;
  if (!h || !mmo.self.ready) return;
  const ab = (h.def && h.def.abilities) || [];
  let ix = -1;
  for (let i = 0; i < ab.length; i++) if (ab[i].id === id) { ix = i; break; }
  if (ix < 0) return;
  mmoAct(MM_ACT.ABIL, up ? 1 : 0, ix + 1);
}
// Направление движения: экранное направление (клавиши + джойстик бега) -> маска 1/2/4/8 в осях тайлов
function mmoMoveMask() {
  const k = mmo.keys, tch = mmo.touch;
  let sx = (k.right ? 1 : 0) - (k.left ? 1 : 0), sy = (k.down ? 1 : 0) - (k.up ? 1 : 0);
  if (!sx && !sy && tch.on && (tch.mv.x || tch.mv.y)) { sx = tch.mv.x; sy = tch.mv.y; }
  if (!sx && !sy) return 0;
  const d = mmoScreenDir(sx, sy);
  let m = 0;
  if (d.y < -0.36) m |= 1; else if (d.y > 0.36) m |= 2;
  if (d.x < -0.36) m |= 4; else if (d.x > 0.36) m |= 8;
  return m;
}
// Подсказка F: объект с действием рядом с героем (костёр / кузница / сундук) — по объектовым клеткам карты
function mmoNearAct(x, y) {
  const map = mmo.map;
  if (!map) return '';
  const tx = Math.round(x), ty = Math.round(y);
  for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) {
    const cell = mapCellObjs(map, tx + i, ty + j);
    if (!cell) continue;
    for (let k = 0; k < cell.length; k++) {
      const o = cell[k], def = RPG_PROPS[o.k];
      if (!def || !def.act) continue;
      if (Math.hypot(o.x - x, o.y - y) > (def.act === 'chest' ? 2.0 : 2.2)) continue;
      if (def.act === 'rest') return 'ОТДОХНУТЬ У КОСТРА';
      if (def.act === 'craft') return 'КУЗНИЦА (КРАФТ)';
      if (def.act === 'chest') return 'ОТКРЫТЬ СУНДУК';
    }
  }
  return '';
}
// Удержание атаки/умений (клавиши, мышь по назначению ЛКМ/ПКМ, сенсор): цель кликом → ближайший враг в радиусе
// удара → прицел (курсор/джойстик). Автонаведение на ближайшего врага работает и при заданном прицеле: в MMO с
// задержкой и изометрией удар «по курсору» часто уходил бы в молоко мимо стоящего вплотную монстра.
function mmoAutoCast() {
  const h = mmo.hero, s = mmo.self, mb = mmo.mouse, tch = mmo.touch;
  const hold = function (slot) {
    if (slot === 'basic')
      return mmo.held.atk || tch.atk || tch.atkBtn || (mb.lmb && mmo.mouseBind.lmb === 'basic') ||
             (mb.rmb && mmo.mouseBind.rmb === 'basic');
    return mmo.held[slot] || (tch.on && tch[slot]) || (mb.lmb && mmo.mouseBind.lmb === slot) ||
           (mb.rmb && mmo.mouseBind.rmb === slot);
  };
  const tgt = mmoTargetEnt();
  const range0 = h.def.basic.range || h.def.range || 1.5;
  if (hold('basic')) {
    if (tgt && Math.hypot(tgt.x - s.x, tgt.y - s.y) <= range0 + 1.0) mmoCast(0, tgt.id);
    else { const n = mmoNearestMonster(range0 + 0.6); mmoCast(0, n ? n.id : 0); }
  }
  for (let i = 1; i < MMO_SLOTS.length; i++) {
    const slot = MMO_SLOTS[i];
    if (!hold(slot)) continue;
    const sk = mmoSkill(h, slot);
    if (!sk) continue;
    const inst = sk.kind === 'nova' || sk.kind === 'heal' || sk.kind === 'buff' || sk.kind === 'shield';
    const rg = sk.range || range0;
    let id = -1;
    if (tgt && Math.hypot(tgt.x - s.x, tgt.y - s.y) <= rg + 1.0) id = tgt.id;
    else if (!inst) {
      const n = mmoNearestMonster(rg + 0.5);
      if (n) id = n.id;
      else if (!mmo.aimOn) continue;              // нет врага и прицела — умение не тратим
    }
    if (id < 0) id = 0;                           // инстантные (нова/лечение/бафф/щит) — по себе
    mmoCast(i, id);
  }
}
function mmoMenuOpen() { return !!mmo.menu; }

// ---- подключение ----
function mmoUrlNorm(u) {                // «хост» → ws(s)://хост/ws (для https-страницы схема wss)
  u = String(u || '').trim();
  if (!u) return '';
  if (!/^wss?:\/\//i.test(u)) {
    const https = (typeof location !== 'undefined' && location.protocol === 'https:');
    u = (https ? 'wss://' : 'ws://') + u;
  }
  if (!/\/ws(\?|$)/i.test(u)) u = u.replace(/[\/?#]+$/, '') + '/ws';
  return u;
}
// opt: {url, name, cls, sk?, map, id?}; адрес — ws://host:8088/ws или wss://<туннель> (server/pub.js)
function mmoConnect(opt) {
  opt = opt || {};
  mmoClose();
  mmo = mmoNew();
  mmo.url = mmoUrlNorm(opt.url);
  mmo.id = String(opt.id || ('web' + Math.random().toString(36).slice(2, 8)));
  mmo.name = String(opt.name || 'Герой').slice(0, 24);
  mmo.cls = opt.cls || 'warrior';
  mmo.sk = String(opt.sk || '');
  const info = (typeof HERO_CLASSES === 'object' && HERO_CLASSES[mmo.cls]) ? HERO_CLASSES[mmo.cls] : null;
  mmo.self.speed = (info && info.speed) || 5.8;
  mmoHeroMake();                                        // заготовка героя класса: прогресс придёт в 0x16
  mmoMapReset(opt.map || MMO_MAP_DEF);
  if (!mmo.url) { mmo.err = 'не задан адрес шарда'; mmo.phase = 'lobby'; return false; }
  const q = 'id=' + encodeURIComponent(mmo.id) + '&name=' + encodeURIComponent(mmo.name) +
    '&cls=' + encodeURIComponent(mmo.cls) + (mmo.sk ? '&sk=' + encodeURIComponent(mmo.sk) : '');
  let ws;
  try { ws = new WebSocket(mmo.url + (mmo.url.indexOf('?') >= 0 ? '&' : '?') + q); }
  catch (e) { mmo.err = 'адрес шарда не принят: ' + mmo.url; mmo.phase = 'lobby'; return false; }
  mmo.phase = 'conn';
  ws.binaryType = 'arraybuffer';
  mmo.ws = ws;
  ws.onopen = function () { if (mmo.ws === ws) mmo.open = true; };
  ws.onmessage = function (ev) { if (mmo.ws === ws) mmoRecv(new Uint8Array(ev.data)); };
  ws.onerror = function () { if (mmo.ws === ws) mmo.err = 'нет связи с шардом: ' + mmo.url; };
  ws.onclose = function () {
    if (mmo.ws !== ws) return;
    mmo.ws = null; mmo.open = false;
    if (mmo.phase === 'play' || mmo.phase === 'conn') mmo.err = 'связь с шардом потеряна';
    mmo.phase = 'lobby';
  };
  return true;
}
function mmoClose() {
  const ws = mmo.ws;
  if (!ws) { mmo.phase = 'lobby'; return; }
  mmo.ws = null; mmo.open = false;
  ws.onopen = ws.onmessage = ws.onerror = ws.onclose = null;
  try { ws.close(); } catch (e) { /* уже закрыт */ }
  mmo.phase = 'lobby';
}
function mmoSend(u8) {
  const ws = mmo.ws;
  if (!ws || !mmo.open) return false;
  try { ws.send(u8); mmo.bytesOut += u8.length; mmo.pktOut++; return true; } catch (e) { return false; }
}
function mmoAct(kind, slot, id) {       // действие 0x05 (умение/цель/F/крафт/очко/умение)
  if (!mmo.self.ready || !mmoSend(mmActPack(kind, slot || 0, id || 0))) return false;
  mmo.actN++;
  return true;
}

// ---- эффекты и цифры урона (из событий 0x14) ----
function mmoUpdateFx(dt) {
  for (let i = mmo.shots.length - 1; i >= 0; i--) {          // полёт снарядов: долетел — взрыв по площади (если blast)
    const p = mmo.shots[i];
    const dk = p.dur > 0 ? Math.min(1, p.t / p.dur) : 1;
    const ox = p.x0 + (p.x1 - p.x0) * dk, oy = p.y0 + (p.y1 - p.y0) * dk;     // точка на прошлом кадре
    p.t += dt;
    const k = p.dur > 0 ? Math.min(1, p.t / p.dur) : 1;
    const x = p.x0 + (p.x1 - p.x0) * k, y = p.y0 + (p.y1 - p.y0) * k;
    let dead = p.t >= p.dur, hx = x, hy = y;
    if (!dead && p.hit) {                                   // стрела врезалась в первую цель — исчезает (pierce — летит дальше)
      for (let g = 0; g < 6; g++) {
        const e = mmoShotFirstHit(ox, oy, x, y, p.hitIds);
        if (!e) break;
        p.hitIds.push(e.id); hx = e.x; hy = e.y;
        if (p.pierce > 0) { p.pierce--; continue; }
        dead = true; break;
      }
    }
    if (!dead) continue;
    if (p.blast) mmoFx({ kind: 'ring', x: hx, y: hy, r: p.blast, dur: 0.3, col: '#ffb04a' });
    mmo.shots.splice(i, 1);
  }
  for (let i = mmo.fx.length - 1; i >= 0; i--) { const f = mmo.fx[i]; f.t += dt; if (f.t >= f.dur) mmo.fx.splice(i, 1); }
  for (let i = mmo.floats.length - 1; i >= 0; i--) { const f = mmo.floats[i]; f.t += dt; if (f.t >= f.dur) mmo.floats.splice(i, 1); }
  for (const e of mmo.ents.values()) {
    if (e.flash > 0) e.flash = Math.max(0, e.flash - dt);
    if (e.atk > 0) e.atk = Math.max(0, e.atk - dt);
  }
}
// ---- один шаг предсказания (1/20 с): выбор маски, отправка входа с номером seq, шаг реплики шарда ----
// Шард применяет ровно один присланный вход за тик той же kwMove и тем же dt, поэтому запись seqHist[seq] —
// это то же состояние, что и на шарде (для сверки 0x10 см. mmoSyncSelf).
function mmoInputStep(aimA) {
  const s = mmo.self;
  s.mask = mmo.menu ? 0 : mmoMoveMask();          // при открытой панели герой стоит
  s.seq = (s.seq + 1) & 65535;
  mmo.sentAt[s.seq & 255] = mmoNowMs();
  // задержка обзора клиента (RTT + интерполяция) → шард перематывает монстров при проверке попадания
  const lag = Math.min(2.55, (mmo.rttMin || 0) / 1000 + mmo.entDly);
  if (mmoSend(mmInputPack(s.mask, aimA, Math.round(lag * 100), s.seq))) mmo.sendN++;
  const mv = mmoMove(s.sx, s.sy, s.mask, s.speed, MMO_STEP_DT);
  if (mv) { s.sx = mv.x; s.sy = mv.y; }
  const i = s.seq & 127, r = mmo.seqHist[i] || (mmo.seqHist[i] = {});
  r.seq = s.seq; r.mask = s.mask; r.x = s.sx; r.y = s.sy;
}

// ---- кадр клиента: прицел, ввод 20 Гц (фиксированный шаг), предсказание своего героя, атака/умения, чужие ----
function mmoStep(dt) {
  if (!(dt > 0)) return;
  mmo.t += dt;
  if (mmo.msgT > 0) mmo.msgT -= dt;
  if (mmo.hurtT > 0) mmo.hurtT -= dt;
  mmoUpdateFx(dt);
  const s = mmo.self;
  if (mmo.phase !== 'play' || !s.ready) return;
  // шард за 4 с не прислал приветствие с версией → на порту старый код (без боя): показать предупреждение в HUD
  if (!mmo.hello) { mmo.noHelloT += dt; if (mmo.noHelloT > 4) mmo.stale = true; }
  const h = mmo.hero;
  // 0. Таймеры героя: предсказанные КД умений и анимация удара
  if (h) for (let i = 0; i < MMO_SLOTS.length; i++) { const sl = MMO_SLOTS[i]; if (h.cd[sl] > 0) h.cd[sl] = Math.max(0, h.cd[sl] - dt); }
  if (s.atkT > 0) { s.atkT = Math.max(0, s.atkT - dt); if (s.atkT <= 0 && s.anim === 'attack') s.anim = 'idle'; }
  if (s.flash > 0) s.flash = Math.max(0, s.flash - dt);
  // 1. Прицел: джойстик прицела (тач) → курсор мыши (если двигалась) → нет (авто-цель)
  const tch = mmo.touch;
  let aimA = null;
  if (tch.on && tch.aimActive && (tch.aim.x || tch.aim.y)) {
    const d = mmoScreenDir(tch.aim.x, tch.aim.y);
    aimA = Math.atan2(d.y, d.x);
  } else if (!tch.on && mmo.mouse.live) {
    const m = mmoMouseTile(), dx = m.x - s.x, dy = m.y - s.y;
    if (Math.hypot(dx, dy) > 0.5) aimA = Math.atan2(dy, dx);
  }
  mmo.aim = aimA; mmo.aimOn = aimA != null;
  // 2. Ввод и предсказание: фиксированный шаг 1/20 с = шаг тика шарда, ровно один шаг на один вход
  //    (шард тратит ровно один присланный вход за тик — см. mmoInputStep), поэтому маска и позиция
  //    совпадают с шардом шаг-в-шаг при любой задержке сети (никаких поправок «на глаз» больше не нужно).
  mmo.inAcc += dt;
  let inSteps = 0;
  while (mmo.inAcc >= MMO_STEP_DT && inSteps < MMO_IN_MAX) { mmo.inAcc -= MMO_STEP_DT; inSteps++; mmoInputStep(aimA); }
  if (mmo.inAcc > MMO_STEP_DT) mmo.inAcc = MMO_STEP_DT;   // вкладка «спала» — долг не копим
  // 3. Плавное движение между шагами (та же маска, покадровый dt — картинка без рывков)
  if (s.mask & 15) {
    const mv = mmoMove(s.x, s.y, s.mask, s.speed, dt);
    if (mv) {
      s.x = mv.x; s.y = mv.y;
      const d = mmoDirOf(mv.mx, mv.my);
      if (d >= 0) s.dir = d;
      s.movT = 0.22;
    }
  }
  // 3a. Плавное гашение поправки после сверки с шардом (mmoSyncSelf) — без телепорта и откатов
  if (s.corX || s.corY) {
    const k = 1 - Math.exp(-dt / MMO_COR_T);
    const ax = s.corX * k, ay = s.corY * k;
    s.x += ax; s.y += ay; s.corX -= ax; s.corY -= ay;
    if (Math.abs(s.corX) < 0.0005) s.corX = 0;
    if (Math.abs(s.corY) < 0.0005) s.corY = 0;
  }
  if (s.movT > 0) s.movT = Math.max(0, s.movT - dt);
  if (s.atkT <= 0) s.anim = s.movT > 0 ? 'walk' : 'idle';
  s.animT += dt;
  s.flip = s.dir === 2;
  // 4. Атака и умения по удержанию (ПРОБЕЛ / мышь / тач): цель кликом → ближайший враг в радиусе → прицел
  if (h && !h.dead && !mmo.menu) mmoAutoCast();
  // 5. Чужие сущности — ИНТЕРПОЛЯЦИЯ по буферу точек шарда (как в Source/Dota 2): рисуем на задержку
  //    интерполяции назад (≈1,4 интервала дельт этой сущности + запас на джиттер), поэтому перемещение плавное
  //    при любом пинге. Вперёд не угадываем: буфер опустел — стоим на последней точке (шард шлёт дельты только
  //    по изменению). Большие скачки (рывок/респавн) не размазываем. Задержка сущностей рядом (mmo.entDly)
  //    уходит в вход — лаг-компенсация удара на шарде.
  let nearDly = 0;
  for (const e of mmo.ents.values()) {
    const want = Math.min(MMO_ENT_DLY_MAX, Math.max(MMO_ENT_DLY_MIN, e.intT * 1.4 + 0.05));
    e.dly += (want - e.dly) * Math.min(1, dt * 1.5);
    const rt = mmo.t - e.dly, sn = e.snaps;
    let i = sn.length - 1;
    while (i > 0 && sn[i].t > rt) i--;
    const a = sn[i], b = sn[i + 1];
    let gx = a.x, gy = a.y, gd = a.dir;
    // rt между точками a и b — линейная интерполяция (буфер опустел — стоим на последней точке: шард шлёт
    // дельты только по изменению, «догадки» вперёд давали рывки при возврате)
    if (b) {
      let k = (rt - a.t) / Math.max(0.001, b.t - a.t);
      k = k < 0 ? 0 : (k > 1 ? 1 : k);
      if (Math.hypot(b.x - a.x, b.y - a.y) <= MMO_ENT_JUMP) {
        gx = a.x + (b.x - a.x) * k; gy = a.y + (b.y - a.y) * k;
        gd = k >= 0.5 ? b.dir : a.dir;
      }
    }
    const px = e.x, py = e.y;
    const ks = 1 - Math.exp(-dt / MMO_ENT_SMOOTH);              // мягкое сглаживание: ровный ход и без рывков
    e.x += (gx - e.x) * ks; e.y += (gy - e.y) * ks;
    e.dir = gd;
    if (!nearDly || want < nearDly) { if (Math.hypot(gx - s.x, gy - s.y) < 22) nearDly = want; }
    if (Math.abs(e.x - px) + Math.abs(e.y - py) > 0.0006) e.movT = 0.18;      // реально едет — кадр походки
    else if (e.movT > 0) e.movT = Math.max(0, e.movT - dt);
    e.anim = e.atk > 0 ? 'attack' : (e.movT > 0 ? 'walk' : 'idle');
    e.animT += dt;
    e.flip = e.dir === 2;
  }
  mmo.entDly += ((nearDly || MMO_ENT_DLY_MIN) - mmo.entDly) * Math.min(1, dt);   // задержка обзора для шарда
  // 6. Подсказка F (объект с действием рядом) — 4 раза в секунду
  if (!(mmo.nearT > 0)) { mmo.nearT = 0.25; mmo.near = h && !h.dead ? mmoNearAct(s.x, s.y) : ''; }
  else mmo.nearT -= dt;
  // 7. Метрики трафика (окно 1 с)
  mmo._sec += dt;
  if (mmo._sec >= 1) { mmo.bps = mmo.bytesIn - mmo._b0; mmo._b0 = mmo.bytesIn; mmo._sec -= 1; }
}
