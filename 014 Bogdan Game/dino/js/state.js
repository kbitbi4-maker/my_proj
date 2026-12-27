/* ===================== ИГРОК И СОСТОЯНИЕ ===================== */

/* ===================== ИГРОК И СОСТОЯНИЕ ===================== */
// Герой (дино/жаба). Фабрика нужна для второго героя в сетевой игре (net.p2 / зеркало напарника)
function newPlayer(ch) {
  ch = ch || CHARS[0];
  return {
    x: 160, y: GROUND_Y - DINO_H, vx: 0, vy: 0, knockVx: 0,
    facing: 1, onGround: true,
    hp: 100, maxHp: 100,
    iframes: 0, hurtFlash: 0,
    char: ch,                          // выбранный герой (дино/жаба)
    baseDmg: ch.dmg, baseCd: ch.cd, baseMove: ch.speed, baseDps: ch.dmg / ch.cd,   // БАЗА героя (от неё — перки и уровни)
    moveSpeed: ch.speed,               // скорость бега = база + «Лёгкий бег»
    jumpV: -790 * Math.sqrt(ch.jump || 1),   // скорость прыжка героя (у жабы выше на 30%)
    biteT: 0, biteCd: 0, biteCdMax: ch.cd, biteDmg: ch.dmg, biteId: 0,
    biteUp: false, upT: 0,              // укус вверх (кнопка ⬆): направление хитбокса и кадр поднятой головы
    combo: 0, comboT: 0,               // шаг комбо (1..3) и таймер окна комбо
    hopAir: false,                     // жаба в воздухе после мелкого прыжочка (из него можно в длинный прыжок)
    dmgMult: 1, regen: 0,
    dashT: 0, dashVx: 0, dashCharges: DASH_CHARGES, dashRe: 0,   // дэш: 3 заряда, общий КД
    stompGrace: 0,                     // короткая неуязвимость после топтания (чтобы касание не било)
    surf: null, dropT: 0, dropFrom: null, downHeld: false,   // опора под ногами (земля/настил/кувшинка) и «спрыгнуть» (▼)
    sinkT: 0, sinkH: null,             // погружение в зыбучий песок
    animT: 0, jumpBuf: 0, perkCounts: {},
    down: false, downT: 0              // пал в кооперативе — встанет у напарника через RESPAWN_T
  };
}
let player = newPlayer(CHARS[0]);

const PLAYER_HB = { ox: 14, oy: 8, w: 34, h: 52 };

function playerBox() {
  return { x: player.x + PLAYER_HB.ox, y: player.y + PLAYER_HB.oy, w: PLAYER_HB.w, h: PLAYER_HB.h };
}

// fin — добивающий укус комбо: хитбокс шире и выше.
// player.biteUp (укус вверх, кнопка ⬆): пасть над головой — достаёт летунов сверху.
function biteBox(fin) {
  const p = player;
  if (p.biteUp) {
    const bw = fin ? 46 : 38, bh = fin ? 64 : 56;
    return { x: p.x + DINO_W / 2 - bw / 2, y: p.y - bh + 8, w: bw, h: bh };
  }
  const bw = fin ? 54 : 44, bh = fin ? 50 : 40, by = p.y + (fin ? 6 : 12);
  return { x: p.facing > 0 ? p.x + 38 : p.x + DINO_W - 38 - bw, y: by, w: bw, h: bh };
}

function enemyBox(e) {
  return { x: e.x + 4, y: e.y + 4, w: e.spr.w - 8, h: e.spr.h - 8 };
}

const game = {
  state: 'title', t: 0, endT: 0,
  level: 0, kills: 0, totalKills: 0,
  camX: 0, shake: 0,
  enemies: [], projectiles: [], particles: [], tongues: [],
  boss: null, bossSpawned: false, bossPending: 0,
  spawnT: 1.2, banner: null,
  perkChoices: [], perkSel: 0,
  nextWorlds: [], nextWorldSel: 0,       // выбор локации после босса: 0 — «СЛУЧАЙНО», 1..3 — биом из nextWorlds
  damageTaken: 0, runTime: 0, diff: 1,
  grounds: [], plats: [], hazards: [], hints: [], dashMarks: [],   // многослойный мир уровня (генератор)
  gen: null, flat: null,                 // состояние генератора и ровная арена босса {x0,x1,tier}
  camYo: 0, floorY: GROUND_Y,            // камера по высоте (плавно) и пол арены босса
  floaters: [], deathByPit: false, deathBySand: false,
  superAtk: null                       // активная супер-атака босса (см. startSuper)
};

// ---- Скорость монстров и путь до босса зависят от ДПС игрока ----
// База — старт забега: укус 10 за 0.45 с. Взял +30% урона/скорости укуса — ДПС x1.3:
// монстры спавнятся на 30% чаще, одновременно их больше, а до босса надо убить на 30% больше.
const PLAYER_BASE_DPS = 10 / 0.45;
function dpsScale() {
  return Math.max(1, (player.biteDmg / player.biteCdMax) / (player.baseDps || PLAYER_BASE_DPS));
}
function killsNeedCalc() {
  return Math.max(KILLS_PER_LEVEL, Math.round(KILLS_PER_LEVEL * dpsScale()));
}
// В кооперативе порог босса фиксируется на уровне (game.needKills): не зависит от того, кто добил врага
function killsNeeded() {
  return (net.coop && game.needKills) ? game.needKills : killsNeedCalc();
}
// Босс в таране (супер-атака 'ram'): урон считает супер-атака, а не обычное касание
function bossRamming(e) {
  return !!(e.boss && e.state === 'super' && game.superAtk && game.superAtk.kind === 'ram');
}

let keys = Object.create(null);      // let: хост подменяет объект клавиш на ввод второго героя (netStepP2)
let perkRects = [], perkWorldRects = [], charRects = [];
const GEAR = { x: W - 46, y: 36, w: 32, h: 32 };   // кнопка паузы/сложности
let diffRects = [], pauseRects = [];
let pauseHelp = 0;                     // 0 — меню паузы, 1..N — страницы справки «БОССЫ»

// ---- Тач-управление (Android/iOS): кнопки рисуются в canvas ----
// Включается при первом касании, выключается при вводе с клавиатуры.
const touch = {
  on: false,              // показывать экранные кнопки
  ptrs: new Map(),        // pointerId -> id кнопки ('left'|'right'|'jump'|'bite')
  btns: []                // хит-зоны кнопок в логических координатах (заполняет touchButtons)
};

// ---- Автопилот героя «БОТ» (кнопка в HUD справа под шестерёнкой паузы или клавиша B в бою) ----
// В любой момент боя управление героя переходит ИИ (тот же, что у бота-напарника), повторное нажатие — обратно игроку.
// В кооперативе бот ведёт героя хоста за напарником, второй игрок продолжает играть; перк и рестарт бот тоже берёт на себя.
const BOT_BTN = { x: W - 94, y: 86, w: 80, h: 26 };
const autoBot = { on: false, mem: null, inp: { k: 0, j: 0, dash: 0 }, keys: Object.create(null) };
function autoBotToggle() {
  autoBot.on = !autoBot.on;
  autoBot.mem = autoBot.on ? { dashWait: 0, jumpDir: 0, stuck: 0, lastX: 0, down: false } : null;
  autoBot.inp.k = 0; autoBot.inp.j = 0; autoBot.inp.dash = 0;
  if (autoBot.on) { clearTouch(); for (const k in keys) keys[k] = false; }   // отпускаем зажатые клавиши/кнопки
  if (game.state === 'play') sfx.perk();
}

