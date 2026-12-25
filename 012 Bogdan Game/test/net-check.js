/*
 * Проверка сетевого режима «на петле»: два экземпляра игры (хост и клиент) в песочницах Node,
 * вместо WebRTC — фальшивый DataChannel (строки пересылаются между экземплярами с задержкой в кадр).
 * Проверяется: старт забега вдвоём, ввод клиента, снапшоты и зеркала врагов, +75% HP монстрам,
 * урон/возрождение, перки обоим, смена уровня и совпадение рельефа, пауза.
 * Запуск:  node test/net-check.js
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const m = html.match(/<script>([\s\S]*?)<\/script>/);
if (!m) throw new Error('Не найден <script> в index.html');
const code = m[1];

const noop = function () {};
function makeCtx() {
  const t = {};
  return new Proxy(t, {
    get(o, k) {
      if (k in o) return o[k];
      if (k === 'createLinearGradient' || k === 'createRadialGradient') return () => ({ addColorStop: noop });
      if (k === 'measureText') return () => ({ width: 10 });
      return noop;
    },
    set(o, k, v) { o[k] = v; return true; }
  });
}
function makeSpriteCanvas() {
  return {
    width: 0, height: 0, addEventListener: noop,
    getContext: () => ({ fillRect: noop, fillStyle: '' }),
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 450 })
  };
}
function makeSandbox() {
  const mainCanvas = {
    width: 800, height: 450, getContext: () => makeCtx(), addEventListener: noop,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 450 })
  };
  const windowObj = { addEventListener: noop, requestAnimationFrame: () => 1 };
  const sandbox = {
    console: console, window: windowObj,
    document: {
      getElementById: (id) => (id === 'game' ? mainCanvas : makeSpriteCanvas()),
      createElement: () => makeSpriteCanvas()
    },
    performance: { now: () => Date.now() },
    Math: Math, Date: Date, JSON: JSON, Object: Object, Array: Array, String: String,
    Number: Number, Boolean: Boolean, Error: Error, TypeError: TypeError,
    isNaN: isNaN, parseInt: parseInt, parseFloat: parseFloat
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox, { filename: 'game.js' });
  const D = sandbox.window.DINO_DEBUG;
  if (!D) throw new Error('DINO_DEBUG не создан');
  return D;
}

let failed = 0;
function ok(cond, msg) {
  if (cond) console.log('  [OK]   ' + msg);
  else { console.log('  [FAIL] ' + msg); failed++; }
}

const DT = 1 / 60;
const A = makeSandbox();     // хост
const B = makeSandbox();     // клиент
const toB = [], toA = [];    // очереди сообщений «по сети»
function fakeDc(out) { return { readyState: 'open', bufferedAmount: 0, send: function (s) { out.push(String(s)); } }; }
A.net.dc = fakeDc(toB);      // хост -> клиент
B.net.dc = fakeDc(toA);      // клиент -> хост
A.net.role = 'host'; A.net.phase = 'ready'; A.net.name = 'ХОСТ'; A.net.cliChar = 0;
B.net.role = 'client'; B.net.phase = 'ready'; B.net.name = 'КЛИЕНТ'; B.net.hostChar = 0;

function drain() {
  const b = toB.splice(0, toB.length), a = toA.splice(0, toA.length);
  for (let i = 0; i < b.length; i++) B.netOnMsg(b[i]);
  for (let i = 0; i < a.length; i++) A.netOnMsg(a[i]);
}
function pump(n, extra) {
  for (let i = 0; i < n; i++) {
    drain();
    if (extra) extra(i);
    A.step(DT); B.step(DT);
    A.render(); B.render();
  }
  drain();
}
console.log('=== 1. Старт совместного забега ===');
A.netHostStart();
pump(3);
ok(A.net.coop && A.net.sim && A.net.players === 2, 'хост ведёт мир вдвоём (coop/sim/players=2)');
ok(!!A.net.p2, 'у хоста появился второй герой (net.p2)');
ok(B.game.state === 'play' && B.net.coop && !B.net.sim, 'клиент получил «go» и играет в режиме зеркала');
ok(!!B.net.mate, 'клиент получил зеркало героя хоста');

console.log('=== 2. Ввод клиента доходит до хоста ===');
const bx0 = B.player.x, ax0 = A.net.p2.x;
B.keys['ArrowRight'] = true;
pump(60);
B.keys['ArrowRight'] = false;
pump(10);
ok(B.player.x > bx0 + 60, 'клиент сдвинул своего героя вправо (предсказание)');
ok(A.net.p2.x > ax0 + 60, 'хост сдвинул второго героя по вводу клиента');
ok(Math.abs(A.net.p2.x - B.player.x) < 40, 'предсказание клиента сходится с хостом (Δ=' + Math.round(Math.abs(A.net.p2.x - B.player.x)) + ' px)');
B.keys['KeyA'] = true;
pump(4);
ok(A.net.p2.biteCd > 0 || A.net.p2.biteT > 0, 'атака клиента (A) выполняется хостом');
B.keys['KeyA'] = false;
pump(30);

console.log('=== 3. Враги: спавн у хоста, зеркало у клиента, HP +75% ===');
let guard = 0;
while (!A.game.enemies.length && guard++ < 600) pump(1);
ok(A.game.enemies.length > 0, 'хост заспавнил монстров');
pump(4);
const en = A.game.enemies.find((e) => !e.boss);
ok(!!en, 'есть обычный монстр');
if (en) {
  const lv = A.LEVELS[A.game.level];
  const dm = A.DIFFS[A.game.diff];
  const exp = Math.max(1, Math.round(A.ENEMY_TYPES[en.type].hp * lv.hpMul * dm.hp * (1 + A.COOP_HP_MUL)));
  ok(en.maxHp === exp, 'HP монстра умножено на 1.75 (' + en.maxHp + ' = ' + exp + ')');
  const mirror = B.game.enemies.find((e) => e.hp === en.hp && Math.abs(e.x - en.x) < 60);
  ok(!!mirror, 'клиент видит зеркало монстра');
  if (mirror) {
    const hp0 = mirror.hp;
    A.damageEnemy(en, 5);
    pump(4);
    ok(mirror.hp < hp0, 'урон врагу на хосте виден клиенту (HP зеркала упало)');
  }
}

console.log('=== 4. Урон клиенту и возрождение ===');
A.net.p2.iframes = 0;
A.net.p2.hp = 60;
pump(6);
ok(Math.abs(B.player.hp - 60) <= 1, 'HP клиента пришёл со снапшота (' + B.player.hp + ')');
// падение второго героя в опасность (реальный путь: netStepP2 -> updatePlayer -> pitDeath -> netDown)
const hx0 = A.net.p2.x - 160;               // разрыв земли с опасностью ровно под вторым героем
A.game.grounds = [{ x0: 0, x1: hx0, tier: 0 }, { x0: hx0 + 320, x1: 9000, tier: 0 }];
A.game.hazards = [{ x: hx0, w: 320, kind: 'liquid', y: 352 }];
A.net.p2.y = 352 - 64 - 40; A.net.p2.onGround = false; A.net.p2.vy = 120; A.net.p2.surf = null;
pump(40);
ok(A.net.p2.down === true, 'второй герой упал в опасность и пал');
ok(B.player.down === true, 'клиент видит, что его герой пал');
ok(A.game.state === 'play', 'падение одного героя не обрывает забег (напарник жив)');
const keepAlive = () => { A.player.hp = A.player.maxHp; A.player.iframes = 5; A.game.kills = 0; };   // напарник «держится»
pump(1000, keepAlive);         // ~17 с — раньше 30 с (RESPAWN_T) герой ещё лежит
ok(A.net.p2.down === true && B.player.down === true, 'до 30 с павший герой ещё не встал');
pump(900, keepAlive);          // ещё 15 с — напарник продержался, герой возрождается
ok(A.net.p2.down === false && B.player.down === false, 'герой встал у напарника, когда напарник продержался RESPAWN_T');
ok(B.player.hp > 30, 'после возрождения HP восстановлено (' + Math.round(B.player.hp) + ')');

console.log('=== 5. Перк: выбор у хоста, применение обоим, смена уровня ===');
A.game.state = 'perk';
A.game.perkChoices = A.PERKS.slice();
A.game.perkSel = A.PERKS.findIndex((p) => p.id === 'dmg');
const dmgA = A.player.biteDmg, dmgB = B.player.biteDmg, cntB = B.player.perkCounts.dmg || 0;
A.takePerk();
pump(6);
ok(A.game.level === 1 && B.game.level === 1, 'уровень сменился у обоих (' + A.game.level + '/' + B.game.level + ')');
ok((A.player.perkCounts.dmg || 0) === 1, 'хост получил перк');
ok((B.player.perkCounts.dmg || 0) === cntB + 1, 'клиент получил тот же перк');
ok(B.player.biteDmg > dmgB, 'урон клиента пересчитан (' + dmgB.toFixed(1) + ' → ' + B.player.biteDmg.toFixed(1) + ')');
ok(A.player.biteDmg > dmgA, 'урон хоста пересчитан');
pump(30);
ok(A.LEVELS[1].world === B.LEVELS[1].world, 'биом уровня совпадает (world ' + A.LEVELS[1].world + ')');
ok(A.game.grounds.length === B.game.grounds.length, 'рельеф уровня совпадает (' + A.game.grounds.length + ' блоков)');
ok(Math.abs(A.player.x - B.player.x) < 200, 'оба героя на старте уровня');

console.log('=== 6. Пауза через хоста ===');
A.press('Escape');
pump(4);
ok(A.game.state === 'pause' && B.game.state === 'pause', 'пауза хоста видна клиенту');
B.press('Escape');
pump(6);
ok(A.game.state === 'play' && B.game.state === 'play', 'клиент снял паузу через хоста');

console.log('=== 7. Снапшот и зеркала ===');
pump(60);
const snap = JSON.stringify(A.netBuildSnap());
ok(snap.length < 4000, 'снапшот компактный (' + snap.length + ' байт)');
ok(B.game.enemies.length <= A.game.enemies.length + 2, 'зеркала врагов не копятся (' + B.game.enemies.length + '/' + A.game.enemies.length + ')');

console.log('=== 8. Экран сети рисуется во всех фазах ===');
let drawErr = null;
try {
  const C = makeSandbox();
  C.game.state = 'title'; C.step(DT); C.render();          // титул с кнопкой «СЕТЕВАЯ ИГРА»
  for (const ph of ['lobby', 'host', 'conn', 'ready']) {
    C.game.state = 'net';
    C.net.phase = ph; C.net.role = ph === 'ready' || ph === 'conn' ? 'host' : 'client';
    C.net.id = 'DABC'; C.net.sigOk = true; C.net.rtt = 24;
    C.net.lobby = { D1: { id: 'D1', name: 'ИГРОК-77', c: 'pzzz', t: C.game.t } };
    C.step(DT); C.render();
  }
  C.net.phase = 'lobby'; C.net.role = ''; C.net.err = 'ЛОББИ НЕДОСТУПНО';
  C.step(DT); C.render();
  C.netKey('Space'); C.netKey('ArrowDown'); C.netKey('ArrowDown'); C.netClick({ x: 300, y: 110 });
  C.render();
} catch (e) { drawErr = e; }
ok(!drawErr, 'drawNet/drawTitle/netKey/netClick не падают' + (drawErr ? ': ' + drawErr.message : ''));

console.log('----------------------------------------');
if (failed) { console.log('ПРОВАЛЕНО ПРОВЕРОК: ' + failed); process.exit(1); }
console.log('Все проверки сетевого режима пройдены.');

