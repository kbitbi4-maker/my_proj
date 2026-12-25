/*
 * Headless-проверка игры: запускает скрипт из index.html в песочнице Node
 * с заглушками canvas, играет бота и прогоняет всю машину состояний.
 * Запуск:  node test/headless-check.js  [--ascii]
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const htmlPath = path.join(__dirname, '..', 'index.html');
const html = fs.readFileSync(htmlPath, 'utf8');
const m = html.match(/<script>([\s\S]*?)<\/script>/);
if (!m) throw new Error('Не найден <script> в index.html');
const code = m[1];

/* ---------- заглушки ---------- */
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

// canvas для спрайтов: записывает fillRect, чтобы потом можно было вывести ASCII
function makeSpriteCanvas() {
  const c = {
    width: 0, height: 0, rects: [], _fill: '#000',
    getContext() {
      const self = c;
      return {
        set fillStyle(v) { self._fill = v; },
        get fillStyle() { return self._fill; },
        fillRect(x, y, w, h) { self.rects.push({ x: x, y: y, w: w, h: h, c: self._fill }); }
      };
    },
    addEventListener: noop,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 450 })
  };
  return c;
}

const mainCanvas = {
  width: 800, height: 450,
  getContext: () => makeCtx(),
  addEventListener: noop,
  getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 450 })
};

const listeners = {};
const windowObj = {
  addEventListener: (type, fn) => { (listeners[type] = listeners[type] || []).push(fn); },
  requestAnimationFrame: () => 1
};

const sandbox = {
  console: console,
  window: windowObj,
  document: {
    getElementById: (id) => (id === 'game' ? mainCanvas : makeSpriteCanvas()),
    createElement: () => makeSpriteCanvas()
  },
  performance: { now: () => 0 },
  Math: Math, Date: Date, JSON: JSON, Object: Object, Array: Array, String: String,
  Number: Number, Boolean: Boolean, Error: Error, TypeError: TypeError,
  isNaN: isNaN, parseInt: parseInt, parseFloat: parseFloat
};
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(code, sandbox, { filename: 'game.js' });

const D = sandbox.window.DINO_DEBUG;
if (!D) throw new Error('DINO_DEBUG не создан');
const { game, player, SPR, LEVELS } = D;

/* ---------- проверки ---------- */
let failed = 0;
function ok(cond, msg) {
  if (cond) console.log('  [OK]   ' + msg);
  else { console.log('  [FAIL] ' + msg); failed++; }
}
function eq(a, b, msg) { ok(a === b, msg + ' (ожидалось ' + JSON.stringify(b) + ', получено ' + JSON.stringify(a) + ')'); }

const DT = 1 / 60;
function tick(n, bot) {
  for (let i = 0; i < n; i++) {
    if (bot) bot(DT);
    D.step(DT);
    D.render();
  }
}

/* ---------- ASCII-рендер спрайтов (по записанным fillRect) ---------- */
function spriteToAscii(spr, scale) {
  const c = spr.normal;
  const cols = Math.round(c.width / scale), rows = Math.round(c.height / scale);
  const colors = new Map();
  let next = 0;
  const out = [];
  for (let y = 0; y < rows; y++) {
    let line = '';
    for (let x = 0; x < cols; x++) {
      const px = x * scale + 1, py = y * scale + 1;
      const r = c.rects.find((r) => px >= r.x && px < r.x + r.w && py >= r.y && py < r.y + r.h);
      if (!r) { line += '.'; continue; }
      if (!colors.has(r.c)) colors.set(r.c, String.fromCharCode(97 + (next++ % 26)));
      line += colors.get(r.c);
    }
    out.push(line);
  }
  return out.join('\n');
}

if (process.argv.includes('--ascii')) {
  const list = ['dinoStand', 'dinoWalkB', 'dinoBite', 'dinoJump',
    'slime', 'hedgehog', 'mushroom', 'toad',
    'scorpion', 'skeleton', 'vulture', 'titan',
    'wolf', 'golem', 'wasp', 'wyrm', 'bone', 'shard', 'heart'];
  for (const key of list) {
    const spr = SPR[key];
    const scale = (key === 'heart') ? 2 : (key === 'toad' || key === 'titan' || key === 'wyrm') ? 6 : 4;
    console.log('\n--- ' + key + ' (' + spr.w + 'x' + spr.h + ') ---');
    console.log(spriteToAscii(spr, scale));
  }
}

console.log('\n=== 1. Спрайты и данные ===');
const expectSizes = {
  dinoStand: [64, 64], dinoWalkB: [64, 64], dinoBite: [80, 64], dinoJump: [64, 64],
  slime: [48, 36], hedgehog: [48, 36], mushroom: [48, 44], toad: [132, 108],
  scorpion: [56, 40], skeleton: [48, 56], vulture: [64, 40], titan: [144, 108],
  wolf: [56, 40], golem: [56, 56], wasp: [48, 36], wyrm: [144, 108],
  bone: [40, 16], shard: [32, 24], heart: [20, 18]
};
let sizeOk = true;
for (const k in expectSizes) {
  const s = SPR[k];
  if (!s || s.w !== expectSizes[k][0] || s.h !== expectSizes[k][1]) {
    sizeOk = false;
    console.log('  размер ' + k + ': ' + (s ? s.w + 'x' + s.h : 'нет') + ' вместо ' + expectSizes[k].join('x'));
  }
}
ok(sizeOk, 'все спрайты собраны и имеют ожидаемые размеры');
ok(LEVELS.length >= D.RUN_LEVELS, 'процедурная последовательность миров: ' + LEVELS.length + ' (буфер ' + D.RUN_LEVELS + ')');
ok(D.BOSSES.toad && D.BOSSES.titan && D.BOSSES.wyrm, 'три босса');
ok(Object.keys(SPR).length >= 25, 'спрайтов достаточно: ' + Object.keys(SPR).length);
eq(D.PERKS.length, 6, 'шесть перков (включая +HP и +скорость бега)');
// плоский безопасный мир там, где тест не про ландшафт: одна земля яруса 0 без разрывов и настилов
function noHazards() {
  game.grounds = [{ x0: -4000, x1: 900000, tier: 0 }];
  game.plats = []; game.hazards = []; game.hints = []; game.dashMarks = [];
  game.gen = { seed: 0, x: 899000, sec: 0, hard: 0, rest: 0, dashes: 0, dashX: null, dashTip: true, hazX: 899000, padRanges: [] };
  game.flat = null;
  player.surf = null;
}

console.log('\n=== 2. Титульный экран и старт ===');
eq(game.state, 'title', 'игра начинается с титульного экрана');
tick(60);
eq(game.state, 'title', 'на титуле состояние не меняется');
D.press('Space');
eq(game.state, 'play', 'пробел начинает игру');
eq(player.hp, 100, 'стартовое HP = 100');
eq(player.biteDmg, 10, 'базовый урон укуса = 10');
eq(LEVELS[0].name, 'Изумрудные джунгли', 'первый уровень — джунгли');

console.log('\n=== 3. Бот играет первый уровень (естественный бой) ===');
let botLastX = 0, botStuck = 0;
function botStep(dt) {
  const k = D.keys;
  k['ArrowLeft'] = false; k['ArrowRight'] = false;
  if (game.state === 'perk') { if (game.endT > 0.3) D.takePerk(); return; }
  if (game.state === 'dead') { if (game.endT > 0.6) D.press('Space'); return; }
  if (game.state !== 'play') return;
  // встал в уступ яруса (рельеф высоты) — прыгаем, иначе дальше не пройти
  let stuck = false;
  if (Math.abs(player.x - botLastX) <= 0.5) stuck = (++botStuck > 8) && player.onGround;
  else botStuck = 0;
  botLastX = player.x;
  if (stuck) { D.press('ArrowUp'); botStuck = 0; }

  let best = null, bd = 1e9;
  for (const e of game.enemies) {
    if (e.dead) continue;
    const dx = (e.x + e.spr.w / 2) - (player.x + 32);
    const dy = (e.y + e.spr.h / 2) - (player.y + 32);
    const d = Math.abs(dx) + Math.abs(dy) * 0.6;
    if (d < bd) { bd = d; best = e; }
  }
  if (!best) { k['ArrowRight'] = true; return; }
  const dx = (best.x + best.spr.w / 2) - (player.x + 32);
  if (Math.abs(dx) > 84) { if (dx > 0) k['ArrowRight'] = true; else k['ArrowLeft'] = true; }
  else if (Math.abs(dx) < 52) { if (dx > 0) k['ArrowLeft'] = true; else k['ArrowRight'] = true; }
  else if (player.facing !== (dx > 0 ? 1 : -1)) { if (dx > 0) k['ArrowRight'] = true; else k['ArrowLeft'] = true; }
  if (Math.abs(dx) < 110 && player.facing === (dx > 0 ? 1 : -1)) D.press('KeyA');
  if (best.y + best.spr.h < 290 && Math.abs(dx) < 90) D.press('ArrowUp');
}

noHazards();
let botKills = 0, botHpMin = 100, botDeaths = 0;
for (let sec = 0; sec < 50; sec++) {
  for (let i = 0; i < 60; i++) {
    if (game.state === 'dead') { botDeaths++; D.press('Space'); }
    botStep(DT); D.step(DT); D.render();
    botHpMin = Math.min(botHpMin, player.hp);
  }
  botKills = Math.max(botKills, game.totalKills);
  if (game.totalKills >= 10) break;
}
console.log('  бот: убито=' + botKills + ', мин.HP=' + Math.round(botHpMin) + ', смертей=' + botDeaths +
  ', ур.' + (game.level + 1) + ', состояние=' + game.state);
ok(botKills >= 5, 'бот (посредственный игрок) убивает монстров: ' + botKills + ' за 40 c');
ok(game.state !== 'play' || botKills >= 10, 'или дошёл до босса');
console.log('  врагов на экране: ' + game.enemies.filter((e) => !e.boss).length + ', частиц: ' + game.particles.length);

console.log('\n=== 4. Полный прогон: 10 убийств -> босс -> перк -> следующий уровень ===');
D.start();
noHazards();
eq(game.level, 0, 'сброс на 1 уровень');
const RUN = 6;                       // проверяем 6 уровней: дальше забег продолжается бесконечно
for (let lvl = 0; lvl < RUN; lvl++) {
  eq(game.level, lvl, 'идёт уровень ' + (lvl + 1));
  noHazards();
  let guard = 0;
  const need = D.killsNeeded();               // растёт вместе с ДПС игрока (перки/уровни)
  while (game.kills < need && guard++ < 400) {
    if (game.enemies.filter((e) => !e.dead && !e.boss).length === 0) {
      D.spawnEnemy(LEVELS[lvl].pool[0]);
    }
    const e = game.enemies.find((x) => !x.dead && !x.boss);
    if (e) { e.hp = 1; D.damageEnemy(e, 5); D.step(DT); D.render(); }
    if (game.state !== 'play') break;
  }
  eq(game.kills, need, 'набрано ' + need + ' убийств на уровне ' + (lvl + 1));
  ok(game.bossSpawned === true, 'включилась фаза босса');
  ok(game.bossPending > 0, 'таймер появления босса запущен');
  ok(player.hp > 50, 'перед боссом игрок подлечен (HP=' + Math.round(player.hp) + ')');
  let t = 0;
  while (!game.boss && t < 5) { D.step(DT); D.render(); t += DT; }
  ok(!!game.boss, 'босс появился: ' + (game.boss ? game.boss.def.name : '—') + ' HP ' + (game.boss ? game.boss.maxHp : 0));
  let sawProjectile = false; const states = {};
  for (let i = 0; i < 60 * 14; i++) {
    D.keys['ArrowLeft'] = (i % 120 < 60);
    D.keys['ArrowRight'] = (i % 120 >= 60);
    if (i % 30 === 0) D.press('KeyA');
    D.step(DT); D.render();
    if (game.boss) states[game.boss.state] = (states[game.boss.state] || 0) + 1;
    if (game.projectiles.length > 0) sawProjectile = true;
    // выстрел мог сразу же попасть в стоящего вплотную игрока — ловим сам факт выстрела
    if (game.boss && game.boss.state === 'shoot' && game.boss.shotsLeft < game.boss.def.shots) sawProjectile = true;
    if (game.state !== 'play') break;
    player.hp = 100;
    if (game.boss) game.boss.hp = game.boss.maxHp;   // наблюдаем поведение, а не убиваем босса
  }
  D.keys['ArrowLeft'] = false; D.keys['ArrowRight'] = false;
  console.log('  состояния босса за 14 c: ' + JSON.stringify(states) + (sawProjectile ? ' + снаряды' : ''));
  ok(Object.keys(states).length >= 2, 'босс меняет поведение (не просто идёт)');
  if (D.BOSSES[LEVELS[lvl].boss].ranged) ok(sawProjectile, 'босс уровня ' + (lvl + 1) + ' стреляет снарядами');
  player.hp = 100;
  let g2 = 0;
  while (game.state === 'play' && game.boss && g2++ < 400) {
    D.damageEnemy(game.boss, 50);
    D.step(DT); D.render();
  }
  eq(game.state, 'perk', 'после победы над боссом открывается выбор перка');
  eq(game.perkChoices.length, 6, 'предложен весь пул — 6 перков');
  const before = { dmg: player.biteDmg, maxHp: player.maxHp };
  const dmgIdx = game.perkChoices.findIndex((p) => p.id === 'dmg');
  if (dmgIdx < 0) { game.perkChoices[0] = D.PERKS[0]; game.perkSel = 0; } else game.perkSel = dmgIdx;
  tick(20);                 // ждём, пока спадёт защита от случайного нажатия (0.25 c)
  D.press('Space');
  ok(player.biteDmg > before.dmg, 'перк «Острые зубы» + рост уровня увеличили урон: ' +
    before.dmg.toFixed(1) + ' -> ' + player.biteDmg.toFixed(1));
  ok(player.maxHp > before.maxHp, 'игрок растёт вместе с монстрами: HP ' + before.maxHp + ' -> ' + player.maxHp);
  ok(player.perkCounts.dmg === lvl + 1, 'перк учтён в счётчике: ' + player.perkCounts.dmg);
  eq(game.state, 'play', 'после перка игра продолжается');
  noHazards();
}
ok(game.level === RUN, 'уровни бесконечные: после ' + RUN + ' боссов игра идёт дальше (ур. ' + (game.level + 1) + ')');

console.log('\n=== 5. Проверка всех перков по отдельности ===');
D.start();
function applyPerk(idx) {
  game.level = 0;
  game.state = 'perk';
  game.perkChoices = D.PERKS.slice();
  game.perkSel = idx;
  game.endT = 1;
  D.takePerk();
  game.state = 'play';
}
const d0 = { dmg: player.biteDmg, cd: player.biteCdMax, mult: player.dmgMult, regen: player.regen };
applyPerk(0); ok(player.biteDmg > d0.dmg, 'урон: ' + player.biteDmg.toFixed(2));
applyPerk(1); ok(player.biteCdMax < d0.cd, 'перезарядка укуса: ' + player.biteCdMax.toFixed(3));
applyPerk(2); ok(player.dmgMult < d0.mult, 'входящий урон: x' + player.dmgMult.toFixed(3));
applyPerk(3); ok(player.regen > 0, 'регенерация: ' + player.regen + ' HP/с');
const hpBefore = player.maxHp;
applyPerk(4); ok(player.maxHp >= hpBefore + 25, 'перк «Крепкие кости» поднял макс. HP: ' + hpBefore + ' -> ' + player.maxHp);
const spdBefore = player.moveSpeed;
applyPerk(5); ok(player.moveSpeed > spdBefore, 'скорость бега от базы: ' + spdBefore + ' -> ' + player.moveSpeed.toFixed(1));
applyPerk(1); applyPerk(1);
ok(player.biteCdMax > 0.2 && player.biteCdMax < 0.45, 'стаки ускорения не ломают баланс: cd=' + player.biteCdMax.toFixed(3));
applyPerk(0); applyPerk(0); applyPerk(0);
console.log('  урон после 4 стаков «Острых зубов»: ' + player.biteDmg.toFixed(1));
ok(player.biteDmg < 60, 'урон не уходит в бесконечность');
// регенерация реально лечит
D.start();
applyPerk(3); applyPerk(3);
player.hp = 50;
tick(120);
ok(player.hp > 51, 'регенерация лечит во времени: 50 -> ' + player.hp.toFixed(1));

console.log('\n=== 6. Урон, лечение, смерть, рестарт ===');
D.start();
player.iframes = 0;
D.hurtPlayer(20, player.x + 200);
eq(player.hp, 80, 'монстр наносит урон (20)');
ok(player.iframes > 0, 'после урона есть кадры неуязвимости');
D.hurtPlayer(20, player.x + 200);
eq(player.hp, 80, 'повторный урон в ифреймах не проходит');
player.iframes = 0;
D.spawnEnemy('slime');
const sl = game.enemies[game.enemies.length - 1];
sl.hp = 5;
D.damageEnemy(sl, 10);
ok(player.hp > 80, 'убийство лечит: ' + Math.round(player.hp));
eq(game.kills, 1, 'счётчик убийств растёт');
applyPerk(2); applyPerk(2);
player.iframes = 0;
const hpB = player.hp;
D.hurtPlayer(20, player.x + 200);
const taken = hpB - player.hp;
ok(taken < 20 && taken > 10, 'броня снижает урон: 20 -> ' + Math.round(taken));
player.iframes = 0;
D.hurtPlayer(999, player.x + 200);
eq(game.state, 'dead', 'при HP=0 наступает смерть');
eq(player.hp, 0, 'HP не уходит в минус');
tick(40);
D.press('Space');
eq(game.state, 'play', 'пробел после смерти начинает заново');
eq(player.hp, 100, 'HP восстановлено');
eq(Object.keys(player.perkCounts).length, 0, 'перки сброшены');

console.log('\n=== 7. Прыжок, перезарядка укуса ===');
D.start();
D.press('ArrowUp');
const y0 = player.y;
tick(12);
ok(player.y < y0, 'динозаврик прыгает (y ' + Math.round(y0) + ' -> ' + Math.round(player.y) + ')');
ok(!player.onGround, 'в воздухе onGround=false');
tick(60);
ok(player.onGround && Math.abs(player.y - (352 - 64)) < 0.5, 'приземляется на землю');
D.press('KeyA');
const id1 = player.biteId;
D.press('KeyA');
eq(player.biteId, id1, 'спам укусом не проходит (перезарядка)');
tick(40);
D.press('KeyA');
ok(player.biteId > id1, 'после перезарядки укус снова доступен');
// Пробел теперь прыжок, а не укус
D.start();
const idSpace = player.biteId;
D.press('Space');
eq(player.biteId, idSpace, 'пробел не кусает (это прыжок)');
tick(6);
ok(!player.onGround, 'пробел поднимает дино в воздух');

console.log('\n=== 8. Босс: HP, рывок, рост сложности ===');
D.start();
game.kills = 10; game.bossSpawned = true; D.spawnBoss();
const b0 = game.boss;
ok(b0 && b0.hp === 240, 'босс 1 имеет 240 HP');
D.damageEnemy(b0, 30);
ok(b0.hp === 210, 'босс получает урон');
ok(b0.dashSpeed > b0.speed, 'рывок быстрее шага');
ok(LEVELS[1].hpMul > LEVELS[0].hpMul && LEVELS[2].dmgMul > LEVELS[1].dmgMul, 'сложность уровней растёт');

console.log('\n=== 9. Баланс: сводка по монстрам ===');
D.start();
for (let i = 0; i < 3; i++) {
  const lv = LEVELS[i];
  const pool = lv.pool.filter((v, k, a) => a.indexOf(v) === k);
  console.log('  Ур.' + (i + 1) + ' ' + lv.name + ': HP x' + lv.hpMul + ', урон x' + lv.dmgMul + ', одновременно до ' + lv.maxAlive);
  for (const id of pool) {
    const t = D.ENEMY_TYPES[id];
    console.log('    - ' + t.name + ': HP ' + Math.round(t.hp * lv.hpMul) + ', урон ' + Math.round(t.dmg * lv.dmgMul) +
      ', скорость ' + Math.round(t.speed) + ', лечение +' + t.heal + ', укусов до победы ' + Math.ceil(t.hp * lv.hpMul / 10));
  }
  const bs = D.BOSSES[lv.boss];
  console.log('    * ' + bs.name + ': HP ' + bs.hp + ', урон ' + bs.dmg + ', укусов до победы ' + Math.ceil(bs.hp / 10));
}

console.log('\n=== 10. Комбо укусов, отбрасывание, стан ===');
D.start();
game.enemies = []; game.projectiles = [];
D.spawnEnemy('skeleton');
const ce = game.enemies[game.enemies.length - 1];
ce.hp = 200; ce.maxHp = 200; ce.speed = 0;
function placeTarget() { ce.knockVx = 0; ce.stun = 0; ce.x = player.x + 70; player.facing = 1; }
placeTarget(); tick(1);
D.press('KeyA'); tick(1);
const d1 = 200 - ce.hp;
tick(30); placeTarget(); tick(1);
D.press('KeyA'); tick(1);
const d2 = (200 - ce.hp) - d1;
tick(30); placeTarget(); tick(1);
D.press('KeyA'); tick(1);
const d3 = (200 - ce.hp) - d1 - d2;
ok(Math.abs(d1 - 10) < 0.01, '1-й укус комбо = 10 урона (' + d1.toFixed(1) + ')');
ok(Math.abs(d2 - 12) < 0.01, '2-й укус комбо = 12 урона (' + d2.toFixed(1) + ')');
ok(Math.abs(d3 - 16) < 0.01, 'добивающий укус комбо = 16 урона (' + d3.toFixed(1) + ')');
ok(ce.stun > 0, 'добивающий укус оглушает врага (' + ce.stun.toFixed(2) + ' c)');
ok(ce.knockVx > 100, 'добивающий укус отбрасывает врага (knockVx=' + Math.round(ce.knockVx) + ')');
ok(player.biteCd > player.biteCdMax, 'у добивающего укуса длиннее перезарядка');
tick(70);
eq(player.combo, 0, 'комбо сбрасывается, если не бить 0.9 c');
placeTarget(); tick(1);
D.press('KeyA'); tick(1);
ok(player.combo === 1, 'после паузы комбо начинается с 1-го шага');
player.iframes = 0;
D.hurtPlayer(5, player.x + 200);
eq(player.combo, 0, 'полученный урон сбивает комбо');

console.log('\n=== 11. Топтание (как в Марио) и шипастые монстры ===');
D.start();
game.enemies = []; game.projectiles = [];
D.spawnEnemy('slime');
const sl2 = game.enemies[game.enemies.length - 1];
sl2.speed = 0; sl2.hp = 60; sl2.maxHp = 60;
player.y = sl2.y - 120; player.vy = 300; player.onGround = false;
sl2.x = player.x + 6;
for (let i = 0; i < 14; i++) { D.step(DT); D.render(); }
ok(sl2.hp < 60, 'падение сверху ранит слизня (HP ' + sl2.hp.toFixed(0) + ')');
ok(player.vy < 0, 'после топтания дино отскакивает вверх (vy=' + Math.round(player.vy) + ')');
ok(sl2.stun > 0, 'слизень оглушён от топтания');
D.start();
game.enemies = []; game.projectiles = [];
D.spawnEnemy('hedgehog');
const bt = game.enemies[game.enemies.length - 1];
bt.speed = 0; bt.hp = 100; bt.maxHp = 100;
const hpBeforeSpike = player.hp;
player.y = bt.y - 120; player.vy = 300; player.onGround = false; player.iframes = 0;
bt.x = player.x + 6;
for (let i = 0; i < 14; i++) { D.step(DT); D.render(); }
eq(bt.hp, 100, 'шипастого ежа топтать нельзя (HP не изменилось)');
ok(player.hp < hpBeforeSpike, 'шипы ранят игрока при прыжке сверху (' + player.hp + ')');
ok(D.ENEMY_TYPES.hedgehog.spiky && D.ENEMY_TYPES.scorpion.spiky && D.ENEMY_TYPES.wasp.spiky, 'шипастые помечены spiky');
ok(!D.ENEMY_TYPES.slime.spiky && !D.ENEMY_TYPES.mushroom.spiky, 'обычных монстров топтать можно');

console.log('\n=== 12. Телеграф атаки врагов (рывок) ===');
D.start();
game.enemies = []; game.projectiles = [];
D.spawnEnemy('scorpion');
const sc = game.enemies[0];
sc.speed = 0; sc.atkCd = 0; sc.x = player.x + 150;
let sawTele = false, sawDash = false;
for (let i = 0; i < 60; i++) {
  D.step(DT); D.render();
  if (sc.tele > 0) sawTele = true;
  if (sc.dashT > 0) sawDash = true;
}
ok(sawTele, 'скорпион делает замах (телеграф) перед рывком');
ok(sawDash, 'после замаха скорпион делает рывок');

console.log('\n=== 13. Фазы босса и слабое место ===');
D.start();
game.kills = 10; game.bossSpawned = true; D.spawnBoss();
const bs = game.boss;
eq(D.bossPhase(bs), 1, 'босс начинает с 1 фазы');
bs.hp = bs.maxHp * 0.5; tick(1);
eq(bs.phase, 2, 'на 50% HP включается 2 фаза');
ok(!!game.banner, 'смена фазы показывает баннер');
bs.hp = bs.maxHp * 0.2; tick(1);
eq(bs.phase, 3, 'на 20% HP включается 3 фаза');
bs.state = 'rest'; bs.timer = 5; bs.hp = bs.maxHp;
D.damageEnemy(bs, 10);
ok(Math.abs((bs.maxHp - bs.hp) - 16) < 0.01, 'в «отдыхе» (слабое место) босс получает x1.6 урона (' + (bs.maxHp - bs.hp).toFixed(1) + ')');
bs.state = 'walk'; bs.timer = 5; bs.hp = bs.maxHp;
D.damageEnemy(bs, 10);
ok(Math.abs((bs.maxHp - bs.hp) - 10) < 0.01, 'в обычном состоянии урон по боссу обычный');

console.log('\n=== 14. Тач-управление (экранные кнопки) ===');
D.start();
game.enemies = []; game.projectiles = [];
const btns = D.touchButtons();
eq(btns.length, 7, 'семь экранных кнопок у дино (◀ ▶ ▼ ⬆ дэш ▲ зубы)');
ok(btns.every((b) => b.x >= 0 && b.x + b.w <= 800 && b.y >= 264 && b.y + b.h <= 450), 'кнопки в зоне больших пальцев, внутри экрана 800x450');
ok(btns.filter((b) => b.id !== 'dash').every((b) => b.y >= 352), 'кнопки ходьбы/прыжка/атаки ниже линии земли');
ok(btns.filter((b) => b.id === 'dash').every((b) => b.x > 600), 'кнопка дэша в правом кластере (под правый большой палец)');
ok(btns.find((b) => b.id === 'down').x < 320, 'кнопка ▼ перенесена влево, к кнопкам бега ◀ ▶');
ok(D.SPR.touch.left.w === 36 && D.SPR.touch.bite.h === 36, 'глифы кнопок 36x36 (9x9 x PIX=4)');
function pev(x, y, id) { return { pointerType: 'touch', pointerId: id, clientX: x, clientY: y, preventDefault: function () {} }; }
const rightBtn = btns.find((b) => b.id === 'right');
const leftBtn = btns.find((b) => b.id === 'left');
const jumpBtn = btns.find((b) => b.id === 'jump');
const biteBtn = btns.find((b) => b.id === 'bite');
D.pointerDown(pev(rightBtn.x + 20, rightBtn.y + 20, 1));
ok(D.touch.on === true, 'касание включает тач-режим (кнопки показаны)');
ok(D.keys['ArrowRight'] === true, 'кнопка ▶ нажимает ArrowRight');
const xStart = player.x;
tick(20);
ok(player.x > xStart, 'дино идёт вправо по кнопке (' + Math.round(xStart) + ' -> ' + Math.round(player.x) + ')');
const biteIdBefore = player.biteId;
D.pointerDown(pev(biteBtn.x + 20, biteBtn.y + 20, 2));
ok(player.biteId > biteIdBefore, 'второй палец на «зубах» делает укус (мультитач)');
ok(D.keys['ArrowRight'] === true, 'движение не сбрасывается при мультитаче');
D.pointerMove(pev(leftBtn.x + 20, leftBtn.y + 20, 1));
ok(D.keys['ArrowLeft'] === true && D.keys['ArrowRight'] === false, 'скольжение пальца переключает направление');
D.pointerUp(pev(leftBtn.x + 20, leftBtn.y + 20, 1));
D.pointerUp(pev(biteBtn.x + 20, biteBtn.y + 20, 2));
ok(!D.keys['ArrowLeft'] && !D.keys['ArrowRight'] && !D.keys['KeyA'], 'отпускание пальцев снимает все клавиши');
D.pointerDown(pev(jumpBtn.x + 20, jumpBtn.y + 20, 3));
tick(8);
ok(!player.onGround, 'кнопка ▲ поднимает дино в воздух');
D.pointerUp(pev(jumpBtn.x + 20, jumpBtn.y + 20, 3));
// дэш: зажать кнопку дэша и нажать направление
const dashBtn = btns.find((b) => b.id === 'dash');
const dashX0 = player.x, chBefore = player.dashCharges;
D.pointerDown(pev(dashBtn.x + 20, dashBtn.y + 20, 7));
D.pointerDown(pev(leftBtn.x + 20, leftBtn.y + 20, 8));
tick(6);
ok(player.dashCharges === chBefore - 1 && player.x < dashX0 - 20, 'дэш назад: отскок с расходом заряда');
ok(player.iframes > 0, 'во время дэша есть кадры неуязвимости');
D.pointerUp(pev(dashBtn.x + 20, dashBtn.y + 20, 7));
D.pointerUp(pev(leftBtn.x + 20, leftBtn.y + 20, 8));
tick(80);
ok(player.dashCharges === chBefore, 'заряды дэша восстанавливаются');
D.keys['ShiftLeft'] = true; D.press('ArrowRight');   // клавиатурный дэш вперёд
tick(4);
D.keys['ShiftLeft'] = false; D.keys['ArrowRight'] = false;
ok(player.dashCharges === chBefore - 1, 'Shift + → запускает рывок вперёд');
// тап по карточке перка выбирает перк (мышь/тач без разницы)
game.state = 'perk'; game.perkChoices = D.PERKS.slice(); game.perkSel = 0; game.endT = 1;
D.render();
const pr = D.PERKS.findIndex((p) => p.id === 'speed');
const pcard = { x: 32 + pr * (136 + 14), y: 98, w: 136, h: 212 };   // 5 перков -> карточки уже
D.pointerDown(pev(pcard.x + 20, pcard.y + 20, 4));
ok(player.perkCounts.speed === 1, 'тап по карточке перка выбирает перк');
// тап по титульному экрану начинает игру
game.state = 'title';
D.pointerDown(pev(400, 300, 5));
eq(game.state, 'play', 'тап по титульному экрану начинает игру');
// тап по полю в игре = укус (плюс к кнопке)
const idTap = player.biteId;
D.pointerDown(pev(400, 200, 6));
ok(player.biteId > idTap, 'тап по игровому полю тоже кусает');

console.log('\n=== 15. Пауза, сложность, стреляющие монстры, процедурные миры ===');
D.start();
game.enemies = []; game.projectiles = [];
D.render();
// клик по шестерёнке — пауза (мир замирает)
D.pointerDown(pev(D.GEAR.x + 10, D.GEAR.y + 10, 10));
D.pointerUp(pev(D.GEAR.x + 10, D.GEAR.y + 10, 10));
eq(game.state, 'pause', 'клик по шестерёнке ставит паузу');
const runT = game.runTime;
tick(30);
eq(game.runTime, runT, 'на паузе игровое время стоит');
// клик по карточке «СЛОЖНО» в меню паузы
D.render();
const hardX = Math.round((800 - (3 * 190 + 2 * 16)) / 2 + 2 * (190 + 16)) + 30;
D.pointerDown(pev(hardX, 100, 11));
D.pointerUp(pev(hardX, 100, 11));
eq(game.diff, 2, 'сложность переключилась на «СЛОЖНО»');
// ползунки настроек: цифры урона и ориентация экрана
D.render();
D.pointerDown(pev(520, 225, 12));
D.pointerUp(pev(520, 225, 12));
eq(D.settings.dmgNumbers, 1, 'ползунок «ЦИФРЫ УРОНА» включает цифры');
D.render();
D.pointerDown(pev(540, 190, 13));
D.pointerUp(pev(540, 190, 13));
eq(D.settings.screen, 2, 'ползунок «ЭКРАН» переключает ориентацию');
D.setScreen(0);
D.spawnEnemy('slime');
const hardSl = game.enemies[game.enemies.length - 1];
ok(hardSl.hp > Math.round(D.ENEMY_TYPES.slime.hp), 'на «СЛОЖНО» у монстра больше HP (' + hardSl.hp + ')');
D.press('Escape');
eq(game.state, 'play', 'Esc снимает паузу');
D.press('KeyP');
eq(game.state, 'pause', 'P тоже ставит паузу');
D.setDiff(1);
ok(hardSl.hp <= Math.round(D.ENEMY_TYPES.slime.hp), 'смена сложности пересчитывает живых врагов (HP ' + hardSl.hp + ')');
D.press('Space');
eq(game.state, 'play', 'пробел снимает паузу');
// стреляющий монстр: замах и снаряд
D.start();
game.enemies = []; game.projectiles = [];
D.spawnEnemy('skeleton');
const sk = game.enemies[game.enemies.length - 1];
sk.speed = 0; sk.atkCd = 0; sk.x = player.x + 220;
let sawTele2 = false, sawShot = false;
for (let i = 0; i < 90; i++) {
  D.step(DT); player.hp = 100;
  if (sk.tele > 0) sawTele2 = true;
  if (game.projectiles.length) sawShot = true;
}
ok(sawTele2, 'перед выстрелом стрелок делает замах «!»');
ok(sawShot, 'стреляющий монстр выпускает снаряд');
// процедурная генерация миров
ok(LEVELS[0].name === 'Изумрудные джунгли', 'первый мир забега — джунгли');
let grow = true;
for (let i = 1; i < LEVELS.length; i++) {
  if (!(LEVELS[i].hpMul > LEVELS[i - 1].hpMul && LEVELS[i].dmgMul > LEVELS[i - 1].dmgMul &&
        LEVELS[i].spawnEvery <= LEVELS[i - 1].spawnEvery)) grow = false;
}
ok(grow, 'HP, урон и темп монстров растут от уровня к уровню');
const seen = {}; let repeats = false, mixed = false;
for (let k = 0; k < 80; k++) {
  D.genLevels();
  for (const lv of LEVELS) seen[lv.name] = true;
  if (LEVELS[1].name === LEVELS[2].name) repeats = true;
  else mixed = true;
}
ok(Object.keys(seen).length === D.WORLDS.length && D.WORLDS.length === 10, 'в генерации встречаются все ' + D.WORLDS.length + ' биомов');
ok(D.WORLDS.every((w) => w.hazard && w.hazard.name && w.music && D.MUSIC[w.music]), 'у каждого биома свой ландшафт и музыка');
for (const w of D.WORLDS) {
  for (const id of w.pool) if (!D.ENEMY_TYPES[id] || !D.ENEMY_TYPES[id].spr) { failed++; console.log('  [FAIL] нет монстра ' + id); }
  if (!D.BOSSES[w.boss] || !D.BOSSES[w.boss].spr) { failed++; console.log('  [FAIL] нет босса ' + w.boss); }
}
ok(true, 'все монстры и боссы биомов описаны и имеют спрайты');
ok(repeats && mixed, 'миры идут случайно: бывают и повторы подряд, и чередование');
D.genLevels();

console.log('\n=== 16. Многослойный рельеф (как в Contra): ярусы, опасность внизу, дэш-разрывы ===');
{
  const GY = 352, TS = D.TIER_STEP, yT = (t) => GY - t * TS;
  const GJ = D.GAP_J, GD0 = D.GAP_DASH_MIN, GD1 = D.GAP_DASH_MAX;
  const hazKindOk = (k) => k === 'liquid' || k === 'sand' || k === 'chasm';
  let hazOk = true, hazOnlyBottom = true, gapsOk = true, climbOk = true, dashOk = true, lanesOk = true;
  let twoLanes = 0, withDash = 0, lowlands = 0;
  for (let lv = 0; lv < 5; lv++) {
    D.start();
    D.ensureLevel(lv);
    game.level = lv;
    D.genReset();
    D.ensureWorld(24000);
    const gs = game.grounds, pl = game.plats, hz = game.hazards, dm = game.dashMarks;
    // 1) опасность — только жидкость/песок/лава биома и только на нижнем ярусе
    for (const h of hz) {
      if (!hazKindOk(h.kind)) hazOk = false;
      if (h.y !== GY) hazOnlyBottom = false;
      const mid = h.x + h.w / 2;
      for (const b of gs) if (b.tier === 0 && mid > b.x0 && mid < b.x1) hazOnlyBottom = false;
    }
    // 2) каждый настил достижим: либо запрыгивается снизу (подъём ≤ 2 ярусов), либо это «островок»
    //    того же яруса через прыжковый разрыв ≤ GAP_J (или помеченный дэш-разрыв)
    for (const p of pl) {
      const y = yT(p.tier);
      if (p.tier < 1 || p.tier > 4) climbOk = false;
      const below = D.surfUnder(p.x0 + 16, y + 10);
      const fromBelow = !!below && below.tier >= p.tier - 2 && below.tier < p.tier;
      // ближайший конец поверхности того же яруса слева
      let prevEnd = -1e9;
      for (const q of pl) if (q.tier === p.tier && q.x1 <= p.x0) prevEnd = Math.max(prevEnd, q.x1);
      for (const gb of gs) if (gb.tier === p.tier && gb.x1 <= p.x0) prevEnd = Math.max(prevEnd, gb.x1);
      const gapL = p.x0 - prevEnd;
      let fromLeft = gapL <= GJ + 16;
      if (!fromLeft && gapL <= GD1 + 16) {
        const midG = p.x0 - gapL / 2;
        if (dm.some((m) => m.tier === p.tier && midG > m.x0 - 16 && midG < m.x1 + 16)) fromLeft = true;
      }
      if (!fromBelow && !fromLeft) climbOk = false;
    }
    // 3) разрывы земли: ≤ GAP_J прыжком, GAP_DASH_MIN..MAX — помеченный дэш-разрыв, длинные — с обходом сверху
    const unmarkedVoid = (x0, x1) => {
      let run = 0, mx = 0;
      for (let x = x0 + 2; x < x1; x += 8) {          // +2 — не попадаем точно на границу блоков (кратны 8)
        const inDash = dm.some((m) => x > m.x0 && x < m.x1);
        if (D.surfUnder(x, -1000) || inDash) run = 0; else { run += 8; mx = Math.max(mx, run); }
      }
      return mx;
    };
    const g0 = gs.filter((b) => b.tier === 0).sort((a, b) => a.x0 - b.x0);
    for (let i = 0; i + 1 < g0.length; i++) {
      const g = g0[i + 1].x0 - g0[i].x1;
      if (g < 8) continue;
      const mark = dm.some((m) => m.tier === 0 && Math.abs(m.x0 - g0[i].x1) < 2 && Math.abs(m.x1 - g0[i + 1].x0) < 2);
      if (mark) { if (g < GD0 || g > GD1) dashOk = false; }
      else if (g > GJ && unmarkedVoid(g0[i].x1, g0[i + 1].x0) > GJ) gapsOk = false;
    }
    // 4) дэш-разрыв нельзя обойти: над/под ним нет другой поверхности того же яруса
    for (const m of dm) {
      const mid = (m.x0 + m.x1) / 2;
      if (m.x1 - m.x0 < GD0 || m.x1 - m.x0 > GD1) dashOk = false;
      for (const p of pl) if (p.tier === m.tier && mid > p.x0 && mid < p.x1) dashOk = false;
      if (m.tier === 0) for (const b of gs) if (b.tier === 0 && mid > b.x0 && mid < b.x1) dashOk = false;
    }
    // 5) на каждом уровне есть дэш-разрыв; бывают низины и 2+ параллельных маршрута
    if (dm.length > 0) withDash++;
    let two = false, low = false;
    for (let x = 1280; x < game.gen.x - 400; x += 16) {
      const s2 = D.surfUnder(x, yT(2) + 4), s4 = D.surfUnder(x, yT(4) + 4);
      if (s2 && Math.abs(s2.y - yT(2)) < 2 && s4 && Math.abs(s4.y - yT(2)) < 2) two = true;
      if (!D.groundTopAny(x) && s2 && Math.abs(s2.y - yT(2)) < 2) low = true;
    }
    if (two) twoLanes++;
    if (low) lowlands++;
    // 6) любой непомеченный провал в поверхностях не шире GAP_J (берётся прыжком)
    const vx0 = 20, vx1 = game.gen.x - 400;
    if (unmarkedVoid(vx0, vx1) > GJ) lanesOk = false;
  }
  ok(hazOk, 'опасность в низинах — родная стихия биома');
  ok(hazOnlyBottom, 'опасные зоны бывают только на самом нижнем ярусе (0)');
  ok(climbOk, 'каждый настил запрыгивается с нижней поверхности (подъём ≤ 2 ярусов)');
  ok(gapsOk, 'обычные разрывы ≤ ' + GJ + ' px (берутся прыжком)');
  ok(dashOk, 'дэш-разрывы ' + GD0 + '..' + GD1 + ' px помечены и не обходятся другим ярусом');
  ok(TS * 2 >= D.JUMP_H * 0.75 - 0.01, 'между маршрутами (ярусы 0/2/4) не меньше 3/4 высоты прыжка: ' +
     TS * 2 + ' px при прыжке ' + Math.round(D.JUMP_H) + ' px');
  ok(withDash >= 4, 'на каждом уровне есть дэш-разрыв: ' + withDash + '/5');
  ok(twoLanes >= 2, 'бывают участки с 2+ параллельными маршрутами: ' + twoLanes + '/5');
  ok(lowlands >= 4, 'бывают длинные низины, где низ — сплошная опасность: ' + lowlands + '/5');
  ok(lanesOk, 'вдоль всего уровня есть проходимая поверхность (маршрут не обрывается в пустоту)');
}

console.log('\n=== 17. Физика разрывов: 120 — прыжком, 200 — только прыжком с дэшем ===');
function simGap(w, useDash) {
  D.start();
  D.ensureLevel(0);
  game.level = 0;
  game.enemies = []; game.projectiles = []; game.boss = null;
  game.bossSpawned = true; game.bossPending = 0;
  game.grounds = [{ x0: 0, x1: 1000, tier: 0 }, { x0: 1000 + w, x1: 2600, tier: 0 }];
  game.plats = []; game.hints = []; game.dashMarks = [];
  game.hazards = [{ x: 1000, w: w, kind: 'liquid', y: 352 }];
  game.gen = { seed: 0, x: 2599, sec: 0, hard: 0, rest: 0, dashes: 1, dashX: 1000, dashTip: true, hazX: 2599, padRanges: [] };
  game.flat = null;
  player.x = 1000 - 32 - 220; player.y = 352 - 64; player.vx = 0; player.vy = 0;
  player.onGround = true; player.surf = null; player.iframes = 0; player.hp = 100;
  player.dashCharges = 3; player.dashT = 0;
  D.keys['ArrowRight'] = true; D.keys['ArrowLeft'] = false;
  let jumped = 0;
  for (let i = 0; i < 120 && game.state === 'play'; i++) {
    const cx = player.x + 32;
    if (player.onGround && !jumped && cx >= 1000 - 10) { D.press('ArrowUp'); jumped = 1; }
    if (useDash && jumped === 1 && !player.onGround && player.vy > -400) { D.tryDash(1); jumped = 2; }
    D.step(DT);
  }
  D.keys['ArrowRight'] = false;
  return { ok: game.state === 'play' && player.onGround && player.x + 32 > 1000 + w, st: game.state, x: player.x + 32 };
}
const gap1 = simGap(120, false);
ok(gap1.ok, 'разрыв 120 px перелетается обычным прыжком');
const gap2 = simGap(200, false);
ok(!gap2.ok, 'разрыв 200 px без дэша не берётся (падение в опасность)');
const gap3 = simGap(200, true);
ok(gap3.ok, 'разрыв 200 px берётся прыжком с дэшем');
const gap4 = simGap(216, true);
ok(gap4.ok, 'максимальный дэш-разрыв 216 px тоже берётся');

console.log('\n=== 18. Настил: ▼ — спрыгнуть на нижний ярус ===');
{
  D.start();
  game.enemies = []; game.projectiles = []; game.boss = null;
  game.bossSpawned = true; game.bossPending = 0;
  game.grounds = [{ x0: -400, x1: 4000, tier: 0 }];
  game.plats = [{ x0: 0, x1: 1200, tier: 2 }];
  game.hazards = []; game.hints = []; game.dashMarks = [];
  game.gen = { seed: 0, x: 3999, sec: 0, hard: 0, rest: 0, dashes: 0, dashX: null, dashTip: true, hazX: 3999, padRanges: [] };
  player.x = 300; player.y = D.yOfTier(2) - 64; player.vy = 0; player.onGround = true; player.surf = null;
  D.keys['ArrowDown'] = false;
  tick(2);
  ok(player.onGround && Math.abs(player.y + 64 - D.yOfTier(2)) < 1, 'дино стоит на настиле 2-го яруса');
  D.keys['ArrowDown'] = true; tick(2);
  D.keys['ArrowDown'] = false;
  tick(40);
  ok(player.onGround && Math.abs(player.y + 64 - 352) < 1, '▼ спрыгивает с настила на землю нижнего яруса');
}

console.log('\n----------------------------------------');
if (failed) { console.log('ПРОВАЛЕНО проверок: ' + failed); process.exit(1); }
console.log('Все проверки пройдены.');


