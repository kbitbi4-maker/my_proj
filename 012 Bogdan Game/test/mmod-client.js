/*
 * Проверка браузерного MMO-клиента без браузера (headless): скрипты mmod/index.html в песочнице Node,
 * фальшивый WebSocket к шарду in-process, 60 Гц кадры клиента против 20 Гц тика шарда.
 * Проверяет: вход и герой из 0x16 (уровень/HP/умения), движение с предсказанием (расхождение/телепорты),
 * бой по удержанию ПРОБЕЛ (цель → урон → смерть → опыт/золото), уровень и очко характеристики,
 * умение Q (мана/КД), все панели (рендер без ошибок, кнопки), сенсорный джойстик, HUD/миникарта.
 * Запуск:  node test/mmod-client.js
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const K = require('../server/kingdom.js');
const ROOT = path.join(__dirname, '..'), MMOD = path.join(ROOT, 'mmod');

const noop = function () {};
function makeCtx() {
  const t = {};
  return new Proxy(t, {
    get(o, key) {
      if (key in o) return o[key];
      if (key === 'measureText') return function () { return { width: 10 }; };
      if (key === 'createLinearGradient' || key === 'createRadialGradient') return function () { return { addColorStop: noop }; };
      if (key === 'getImageData') return function () { return { data: new Uint8ClampedArray(4) }; };
      return noop;
    },
    set(o, key, v) { o[key] = v; return true; }
  });
}
function makeSpriteCanvas() {
  return {
    width: 0, height: 0, getContext: function () { return makeCtx(); }, addEventListener: noop,
    getBoundingClientRect: function () { return { left: 0, top: 0, width: 800, height: 450 }; }
  };
}
const mainCanvas = {
  width: 800, height: 450, getContext: function () { return makeCtx(); }, addEventListener: noop,
  getBoundingClientRect: function () { return { left: 0, top: 0, width: 800, height: 450 }; }, setPointerCapture: noop
};
function mkEl(id) {
  return {
    id: id, style: {}, children: [], firstChild: null, _attrs: {}, _lis: {}, innerHTML: '', value: '', textContent: '',
    addEventListener: function (t, f) { (this._lis[t] = this._lis[t] || []).push(f); },
    appendChild: function (c) { this.children.push(c); if (!this.firstChild) this.firstChild = c; return c; },
    setAttribute: function (k, v) { this._attrs[k] = v; },
    getAttribute: function (k) { return this._attrs[k]; },
    classList: { add: noop, remove: noop, toggle: noop }
  };
}
const els = {};
const ls = {};
const k = K.kingdomCreate({ map: 'war' });

// Фальшивый WebSocket: соединение = k.join(...), сервер→клиент копится в очереди (flush в кадре клиента)
let wsBox = null;
function FakeWS(url) {
  const qs = String(url).split('?')[1] || '';
  const q = {};
  qs.split('&').forEach(function (kv) {
    const p = kv.split('=');
    if (p[0]) q[p[0]] = decodeURIComponent(p[1] || '');
  });
  const box = { toClient: [], ws: null, handle: null, url: url };
  const handle = k.join({
    id: q.id || '', name: q.name || '', cls: q.cls || 'warrior', sk: q.sk || '',
    send: function (u8) { box.toClient.push(Uint8Array.from(u8)); },
    close: function () {}
  });
  box.handle = handle;
  const ws = {
    binaryType: 'arraybuffer', onopen: null, onmessage: null, onerror: null, onclose: null, readyState: 1,
    send: function (u8) { handle.onData(Uint8Array.from(u8)); },
    close: function () { handle.onClose(); }
  };
  box.ws = ws;
  wsBox = box;
  return ws;
}
const sandbox = {
  console: console,
  window: { addEventListener: noop, requestAnimationFrame: function () { return 1; } },
  document: {
    getElementById: function (id) { return id === 'game' ? mainCanvas : (els[id] || (els[id] = mkEl(id))); },
    createElement: function (tag) { return tag === 'canvas' ? makeSpriteCanvas() : mkEl(tag); },
    addEventListener: noop, readyState: 'complete'
  },
  localStorage: {
    getItem: function (key) { return key in ls ? ls[key] : null; },
    setItem: function (key, v) { ls[key] = String(v); },
    removeItem: function (key) { delete ls[key]; }
  },
  location: { protocol: 'file:', search: '', href: 'file:///mmod/index.html' },
  navigator: {}, performance: { now: function () { return 0; } },
  WebSocket: FakeWS,
  setTimeout: setTimeout, clearTimeout: clearTimeout, setInterval: function () { return 0; }, clearInterval: noop,
  Math: Math, Date: Date, JSON: JSON, Object: Object, Array: Array, String: String, Number: Number,
  Boolean: Boolean, Error: Error, TypeError: TypeError, Map: Map, URLSearchParams: URLSearchParams,
  isNaN: isNaN, parseInt: parseInt, parseFloat: parseFloat
};
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
// Скрипты в том же порядке, что в mmod/index.html
function scriptList() {
  const html = fs.readFileSync(path.join(MMOD, 'index.html'), 'utf8');
  const out = [], re = /<script\s+src="([^"]+)"><\/script>/g;
  let m;
  while ((m = re.exec(html))) out.push(path.join(MMOD, m[1]));
  if (!out.length) throw new Error('Не найдены <script src> в mmod/index.html');
  return out;
}
const tLoad = Date.now();
for (const f of scriptList()) vm.runInContext(fs.readFileSync(f, 'utf8'), sandbox, { filename: path.basename(f) });
const S = function (code) { return vm.runInContext(code, sandbox); };
function flush() {
  const b = wsBox;
  if (!b) return;
  while (b.toClient.length) {
    const u8 = b.toClient.shift();
    if (b.ws.onmessage) b.ws.onmessage({ data: u8.buffer });
  }
}
// Кадр: тик шарда (20 Гц) + кадр клиента (60 Гц)
function frames(n, stepEvery) {
  for (let i = 0; i < n; i++) {
    if (stepEvery && i % stepEvery === 0) k.step();
    flush();
    S('mmoStep(1/60); mmoRender(1/60);');
  }
}
let failed = 0;
function ok(cond, msg) {
  if (cond) console.log('  [OK]   ' + msg);
  else { console.log('  [FAIL] ' + msg); failed++; }
}

console.log('=== MMO-клиент (браузерные скрипты mmod/) без браузера: ' + scriptList().length + ' скриптов за ' +
  (Date.now() - tLoad) + ' мс ===');

/* ---------- 1. Подключение и герой из 0x16 ---------- */
console.log('--- 1. Подключение к шарду, свой герой и состояние 0x16 ---');
S("mmoConnect({ url: 'ws://test/ws', id: 'web1', name: 'Клиент', cls: 'warrior' })");
ok(!!wsBox && S('mmo.phase') === 'conn', 'клиент открыл WebSocket и ждёт свой спавн (фаза conn)');
if (wsBox.ws.onopen) wsBox.ws.onopen();
frames(60, 3);
const srvH = wsBox.handle.player.h;
ok(S('mmo.phase') === 'play' && S('mmo.self.ready') && S('mmo.saw.chunk') >= 9,
  'мир пришёл: фаза ' + S('mmo.phase') + ', чанков статики ' + S('mmo.saw.chunk') + ', сущностей в AOI ' + S('mmo.ents.size'));
ok(Math.abs(S('mmo.hero.maxHp') - srvH.maxHp) < 0.01 && S('mmo.hero.level') === 1 &&
   S('mmo.hero.skills.length') === 1 && S('mmo.hero.stats.phys') > 0,
  'герой из 0x16: уровень ' + S('mmo.hero.level') + ', HP ' + S('mmo.hero.maxHp') + ' (шард ' + srvH.maxHp +
  '), умение Q = ' + S('mmo.hero.skills[0] && mmo.hero.skills[0].id') + ', физ. урон ' + S('mmo.hero.stats.phys').toFixed(1));
ok(S('mmoMiniInit().width') === 1024 && S('mmo.btns.length') >= 0, 'миникарта 2 px/тайл (1024 px на карту войны 512×512)');

/* ---------- 2. Движение с предсказанием: клавиши (экранные оси) и сверка с 0x10 ---------- */
console.log('--- 2. Движение: WASD/стрелки, предсказание, сверка с 0x10 ---');
const x0 = S('mmo.self.x'), y0 = S('mmo.self.y');
S('mmo.keys.right = true');
frames(60, 3);
S('mmo.keys.right = false');
frames(24, 3);
const x1 = S('mmo.self.x'), y1 = S('mmo.self.y');
const ent = wsBox.handle.player.ent;
ok(Math.abs(x1 - x0) > 2 && Math.abs(y1 - y0) > 2 && Math.hypot(ent.x - x1, ent.y - y1) < 0.4,
  'герой идёт по D: клиент (' + x0.toFixed(1) + ',' + y0.toFixed(1) + ') → (' + x1.toFixed(1) + ',' + y1.toFixed(1) +
  '), шард (' + ent.x.toFixed(2) + ',' + ent.y.toFixed(2) + ')');
ok(S('mmo.syncN') >= 3 && S('mmo.syncMax') < 0.6 && S('mmo.syncSnap') === 0,
  'сверка предсказания с 0x10: сверок ' + S('mmo.syncN') + ', макс. расхождение ' + S('mmo.syncMax').toFixed(3) +
  ' тайла, телепортов ' + S('mmo.syncSnap'));
ok(S('mmo.bytesOut') > 0 && S('mmo.actN') >= 0 && S('mmo.sendN') > 10,
  'ввод уходит 20 Гц (шаг 1/20 с): пакетов ' + S('mmo.sendN') + ' за ' + (144 / 60).toFixed(1) + ' с, трафик ' + Math.round(S('mmo.bps')) + ' Б/с принято');

/* ---------- 3. Бой по удержанию ПРОБЕЛ: цель → удар → смерть → опыт/золото ---------- */
console.log('--- 3. Бой: клик-цель, удержание ПРОБЕЛ (автоатака), урон/смерть/награда ---');
const mons = k.mon.list();
const m1 = mons.find(function (m) { return !m.dead && k.mon.defOf(m).kind === 'melee'; });
ent.x = Math.round((m1.x + 1.0) * 4) / 4; ent.y = m1.y;                // шард: герой рядом с монстром
wsBox.handle.player.h.hp = wsBox.handle.player.h.maxHp;
frames(30, 3);
ok(S('mmo.ents.has(' + m1.id + ')') === true, 'монстр ' + m1.id + ' (' + k.mon.defOf(m1).name + ') виден клиенту (спавн 0x12)');
S('mmoSelect(' + m1.id + '); mmo.held.atk = true;');
let atkFrames = 0;
for (let i = 0; i < 600 && !m1.dead; i++) { frames(1, 3); atkFrames++; }
S('mmo.held.atk = false;');
frames(24, 3);
const xpC = S('mmo.hero.xp'), goldC = S('mmo.loot.gold');
ok(m1.dead === 1 && xpC >= (k.mon.defOf(m1).xp || 0) && goldC >= (k.mon.defOf(m1).gold || 0),
  'монстр убит автоатакой за ' + (atkFrames / 60).toFixed(1) + ' с: опыт клиента ' + xpC + ', золото ' + goldC +
  ', событий 0x14: ' + S('mmo.saw.event'));
ok(S('mmo.ents.has(' + m1.id + ')') === false && S('mmo.target') === 0,
  'после смерти монстр убран из мира клиента, цель сброшена');
ok(S('mmo.saw.event') >= 2 && S('mmo.saw.stats') > 0,
  'события боя и статы дошли: 0x14 — ' + S('mmo.saw.event') + ', 0x16 — ' + S('mmo.saw.stats'));

/* ---------- 4. Уровень, очко характеристики, умение Q (мана/КД) — через клиентский API ---------- */
console.log('--- 4. Прокачка через клиента: уровень, очко характеристики («+» в панели), умение Q ---');
function fightNext(skip) {
  for (const m of mons) {
    if (m.dead || skip.indexOf(m) >= 0) continue;
    ent.x = Math.round((m.x + 1.0) * 4) / 4; ent.y = m.y;
    wsBox.handle.player.h.hp = wsBox.handle.player.h.maxHp;
    frames(24, 3);
    if (!S('mmo.ents.has(' + m.id + ')')) continue;
    S('mmoSelect(' + m.id + '); mmo.held.atk = true;');
    for (let i = 0; i < 600 && !m.dead; i++) frames(1, 3);
    S('mmo.held.atk = false;');
    frames(12, 3);
    return m;
  }
  return null;
}
const k1 = fightNext([m1]), k2 = fightNext([m1, k1]), k3 = fightNext([m1, k1, k2]);
frames(12, 3);
ok(k1 && k2 && k3 && k1.dead && k2.dead && k3.dead && S('mmo.hero.level') >= 2 && S('mmo.hero.points') >= 3 && S('mmo.quest.kills') >= 4,
  'после 4 убийств: уровень ' + S('mmo.hero.level') + ', очки характеристик ' + S('mmo.hero.points') +
  ', убито ' + S('mmo.quest.kills') + ', опыт ' + S('mmo.hero.xp') + '/' + S('mmo.hero.xpNext'));
const strA = S('mmo.hero.str'), ptsA = S('mmo.hero.points'), physA = S('mmo.hero.stats.phys');
S("mmoUiAct({ act: 'spend', data: 'str' })");             // клик по «+» в панели героя
frames(15, 3);
ok(S('mmo.hero.str') === strA + 1 && S('mmo.hero.points') === ptsA - 1 && S('mmo.hero.stats.phys') > physA,
  'очко в СИЛУ из панели клиента: сила ' + strA + ' → ' + S('mmo.hero.str') + ', физ. урон ' +
  physA.toFixed(1) + ' → ' + S('mmo.hero.stats.phys').toFixed(1) + ', очков ' + S('mmo.hero.points'));
const mp0 = S('mmo.hero.mp'), skQ = S('mmoSkill(mmo.hero, "q")');
const castQ = S('mmoCast(1, 0)');                        // Q-умение (слот 1) без цели — по направлению
frames(12, 3);
ok(castQ && skQ && S('mmo.hero.mp') < mp0 && S('mmo.hero.cd.q') > 0 &&
   Math.abs(S('mmo.hero.mp') - wsBox.handle.player.h.mp) < 1.5,
  'умение Q «' + (skQ && skQ.name) + '»: мана ' + mp0.toFixed(0) + ' → ' + S('mmo.hero.mp').toFixed(0) +
  ' (шард ' + wsBox.handle.player.h.mp.toFixed(1) + '), КД ' + S('mmo.hero.cd.q').toFixed(1) + ' с');
ok(S('mmoCast(1, 0)') === false, 'повторный каст в перезарядке клиент не отправляет (КД предсказан локально)');

/* ---------- 5. Панели, кнопки, настройки — рендер без ошибок ---------- */
console.log('--- 5. Панели: герой, умения, кузница, квесты, меню (звук и полный экран), мышь ---');
let menuOk = true, btnsInfo = [];
for (const mn of ['char', 'abil', 'craft', 'quests', 'pause', 'mouse']) {
  S('mmo.menu = "' + mn + '"; mmo.btns.length = 0;');
  try { frames(1, 0); } catch (e) { menuOk = false; btnsInfo.push(mn + ': ' + e.message); }
  const nb = S('mmo.btns.length');
  if (!nb) { menuOk = false; btnsInfo.push(mn + ': нет кнопок'); }
  btnsInfo.push(mn + '=' + nb);
}
ok(menuOk, 'все панели рисуются без ошибок, кнопки есть: ' + btnsInfo.join(', '));
S('mmo.menu = "pause"; mmo.btns.length = 0;');
frames(1, 0);
const pActs = S('mmo.btns.map(function (b) { return b.act; }).join(",")');
ok(pActs.indexOf('sndToggle') >= 0 && pActs.indexOf('fsToggle') >= 0,
  'в меню паузы — кнопки «ЗВУК: ВКЛ/ВЫКЛ» и «НА ВЕСЬ ЭКРАН» (вместо панели настроек): ' + pActs);
S('mmo.menu = "";');
S("mmoUiAct({ act: 'openAbil' })");
ok(S('mmo.menu') === 'abil', 'кнопка HUD «ВЫБРАТЬ УМЕНИЕ» открывает панель умений (mmo.menu = ' + S('mmo.menu') + ')');
S("mmoUiAct({ act: 'closeMenu' })");
const bind0 = S('mmo.mouseBind.rmb');
S("mmoUiAct({ act: 'bindCycle', data: { key: 'rmb', d: 1 } })");
ok(S('mmo.mouseBind.rmb') !== bind0 && S('mmo.mouseBind.rmb') === 'e' && ls['mmo_mousebind'],
  'назначение ПКМ циклится и сохраняется: ' + bind0 + ' → ' + S('mmo.mouseBind.rmb'));
const mute0 = S('AudioCore.isMuted()');
S("mmoUiAct({ act: 'sndToggle' })");
ok(S('AudioCore.isMuted()') !== mute0, 'переключатель звука работает (M / кнопка в меню паузы)');
S("mmoUiAct({ act: 'sndToggle' })");
ok(S('rpgSetScreen(974, 450)') === true && S('RW') === 974 && S('RH') === 450 &&
   S('rpgSetScreen(800, 450)') === true && S('RW') === 800 && S('RH') === 450,
  'экран под окно: rpgSetScreen меняет логический экран (974×450 → 800×450) — канва на всю ширину устройства');

/* ---------- 6. Сенсорное управление: джойстик бега двигает героя ---------- */
console.log('--- 6. Сенсор: джойстик бега → маска ввода → движение героя ---');
ent.x = 331; ent.y = 133;
frames(20, 3);
const tx0 = S('mmo.self.x'), ty0 = S('mmo.self.y');
S('mmo.touch.on = true; mmo.touch.mv.x = 0; mmo.touch.mv.y = 1;');       // джойстик вниз по экрану
frames(60, 3);
S('mmo.touch.mv.x = 0; mmo.touch.mv.y = 0;');
frames(12, 3);
const tx1 = S('mmo.self.x'), ty1 = S('mmo.self.y');
ok(Math.abs(ty1 - ty0) > 1.5 && Math.hypot(ent.x - tx1, ent.y - ty1) < 0.5,
  'джойстик вниз: герой сдвинулся по экрану вниз (тайл ' + ty0.toFixed(1) + ' → ' + ty1.toFixed(1) + '), шард совпадает');
ok(S('mmo.touch.on') === true && S('MMO_TOUCH.btns.length') === 8,
  'сенсорные контролы: ' + S('MMO_TOUCH.btns.map(function (b) { return b.label; }).join(" ")'));
S('mmo.touch.on = false;');
frames(3, 0);

/* ---------- 7. Долгая сессия: сверка 0x10 после 255-го входа и интерполяция чужих сущностей ---------- */
console.log('--- 7. Долгая сессия: сверка 0x10 (seq в пакете 8-битный), интерполяция чужих сущностей ---');
const seq0 = S('mmo.self.seq'), sync0 = S('mmo.syncN');
S('mmo.keys.left = true');
frames(900, 3);                                 // 300 шагов ввода (15 с) — счётчик seq переходит через 255
S('mmo.keys.left = false');
frames(30, 3);
const seq1 = S('mmo.self.seq'), sync1 = S('mmo.syncN');
ok(seq1 > 255 && sync1 - sync0 >= 20,
  'подтверждения 0x10 принимаются и после 255-го входа: seq ' + seq0 + ' → ' + seq1 + ', сверок +' + (sync1 - sync0) +
  ', макс. расхождение ' + S('mmo.syncMax').toFixed(3) + ' тайла');
ok(Math.hypot(ent.x - S('mmo.self.x'), ent.y - S('mmo.self.y')) < 0.5 && S('mmo.syncErr') < 0.5,
  'предсказание сходится с шардом на длинной дистанции (герой шарда vs клиент: ' +
  Math.hypot(ent.x - S('mmo.self.x'), ent.y - S('mmo.self.y')).toFixed(2) + ' тайла, ошибка сверки ' +
  S('mmo.syncErr').toFixed(3) + ')');
{
  // Чужие сущности рисуются ИНТЕРПОЛЯЦИЕЙ по буферу точек шарда: картинка отстаёт на задержку интерполяции
  // (≈0,15–0,3 с — как в Source/Dota 2), зато движение плавное при любом пинге. Отставание ограничено; у далёких
  // (кольца LOD 2–3, за экраном) оно больше — проверяем тех, кто рядом с героем (то, что видит игрок).
  const hx = S('mmo.self.x'), hy = S('mmo.self.y');
  const cl = JSON.parse(S('JSON.stringify(Array.from(mmo.ents.values()).map(function (e) { return [e.id, e.x, e.y]; }))'));
  const em = k.ents();
  const ds = [];
  let n = 0;
  for (const a of cl) {
    const e = em.get(a[0]);
    if (!e) continue;
    if (Math.hypot(a[1] - hx, a[2] - hy) > 45) continue;
    ds.push(Math.hypot(e.x - a[1], e.y - a[2]));
    n++;
  }
  ds.sort(function (a, b) { return a - b; });
  const med = ds.length ? ds[Math.floor(ds.length / 2)] : 0, worst = ds.length ? ds[ds.length - 1] : 0;
  ok(n > 0 && med < 2.0 && worst < 4.0, 'чужие сущности рядом рисуются интерполяцией (отставание на задержку буфера): ' +
    n + ' сущностей, медиана ' + med.toFixed(2) + ' / макс. ' + worst.toFixed(2) + ' тайла');
  // Плавность: сдвиг сущности между кадрами клиента (1/60 с) не больше одного шага движения (скорость ≤ 6,4 тайла/с)
  const smp = [];
  for (let i = 0; i < 90; i++) {
    if (i % 3 === 0) k.step();
    flush();
    S('mmoStep(1/60); mmoRender(1/60);');
    smp.push(JSON.parse(S('JSON.stringify(Array.from(mmo.ents.values()).map(function (e) { return [e.id, e.x, e.y]; }))')));
  }
  const prev = new Map();
  let maxStep = 0, sumStep = 0, cnt = 0;
  for (const s of smp) {
    for (const a of s) {
      const p = prev.get(a[0]);
      prev.set(a[0], [a[1], a[2]]);
      if (!p) continue;
      const d = Math.hypot(a[1] - p[0], a[2] - p[1]);
      if (d > maxStep) maxStep = d;
      sumStep += d; cnt++;
    }
  }
  ok(cnt > 100 && maxStep < 0.5, 'движение чужих сущностей плавное: макс. сдвиг ' + maxStep.toFixed(3) +
    ' тайла за кадр клиента (средний ' + (sumStep / Math.max(1, cnt)).toFixed(4) + ', кадров-замеров ' + cnt + ')');
}

console.log('----------------------------------------');
console.log(failed ? ('ПРОВАЛЕНО: ' + failed) : 'Все проверки MMO-клиента (headless) пройдены.');
process.exit(failed ? 1 : 0);
