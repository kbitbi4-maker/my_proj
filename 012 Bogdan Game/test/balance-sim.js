/*
 * Симуляция баланса: бот с «человеческой» реакцией проходит все 3 уровня.
 * Запуск: node test/balance-sim.js
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const code = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8')
  .match(/<script>([\s\S]*?)<\/script>/)[1];
const noop = function () {};

function makeCtx() {
  const t = {};
  return new Proxy(t, {
    get(o, k) {
      if (k in o) return o[k];
      if (k === 'measureText') return () => ({ width: 10 });
      if (k === 'createLinearGradient') return () => ({ addColorStop: noop });
      return noop;
    },
    set(o, k, v) { o[k] = v; return true; }
  });
}
function makeCanvas() {
  return { width: 0, height: 0, getContext: () => makeCtx(), addEventListener: noop,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 450 }) };
}

function boot(seed) {
  const canvas = makeCanvas();
  let s = seed >>> 0;
  const mathObj = Object.create(Math);
  mathObj.random = function () {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  const sandbox = {
    console: console,
    window: { addEventListener: noop, requestAnimationFrame: () => 1 },
    document: { getElementById: () => canvas, createElement: () => makeCanvas() },
    performance: { now: () => 0 },
    Math: mathObj, Date: Date, JSON: JSON, Object: Object, Array: Array, String: String,
    Number: Number, Boolean: Boolean, Error: Error, TypeError: TypeError,
    isNaN: isNaN, parseInt: parseInt, parseFloat: parseFloat
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox, { filename: 'game.js' });
  return sandbox.window.DINO_DEBUG;
}

// opts: react — задержка реакции (с), smart — умеет ли убегать от рывка босса и прыгать через снаряды
function playthrough(seed, opts) {
  const D = boot(seed);
  const { game, player } = D;
  const DT = 1 / 60;
  D.start();

  let t = 0, deaths = 0, nextThink = 0, deadWait = 0, perkCount = 0, wasDead = false, cross = 0;
  let totalDmg = 0, lastDmg = 0, bestKills = 0;
  const perkOrder = ['dmg', 'hp', 'armor', 'regen', 'speed'];
  const log = { deaths: 0, levels: [] };
  let cur = { level: 0, kills: 0, hpMin: 100, bossHp: 0, time: 0 };

  while (t < 900) {
    if (game.level >= 5 && game.state !== 'dead') break;   // зачёт: 5 боссов пройдено

    if (game.state === 'dead') {
      if (!wasDead) { deaths++; wasDead = true; bestKills = Math.max(bestKills, game.totalKills); }
      log.deaths = deaths;
      deadWait += DT;
      if (deadWait > 0.7) {
        D.press('Space'); deadWait = 0; D.start(); wasDead = false;
        totalDmg = 0; lastDmg = 0;
      }
      D.step(DT); t += DT;
      continue;
    }
    wasDead = false;
    if (game.state === 'perk') {
      D.step(DT); t += DT;
      if (game.endT > 0.35) {
        const want = perkOrder[perkCount % perkOrder.length];
        perkCount++;
        const idx = D.PERKS.findIndex((p) => p.id === want);
        game.perkSel = idx >= 0 ? idx : 0;
        D.takePerk();
      }
      continue;
    }

    // «глаза»: цель и направление на неё считаем каждый кадр
    let target = null, bd = 1e9;
    for (const e of game.enemies) {
      if (e.dead) continue;
      const d = Math.abs((e.x + e.spr.w / 2) - (player.x + 32)) + ((e.y + e.spr.h / 2) < 260 ? 400 : 0);
      if (d < bd) { bd = d; target = e; }
    }
    const dx = target ? (target.x + target.spr.w / 2) - (player.x + 32) : 0;
    // «руки»: человек жмёт A (укус), пока враг в зоне укуса
    if (target && Math.abs(dx) < 125 && player.facing === (dx > 0 ? 1 : -1)) D.press('KeyA');
    if (t >= nextThink) {
      nextThink = t + opts.react;
      const k = D.keys;
      k['ArrowLeft'] = false; k['ArrowRight'] = false;

      let danger = null;
      for (const pr of game.projectiles) {
        const d2 = (pr.x + pr.w / 2) - (player.x + 32);
        if (d2 * pr.vx < 0 && Math.abs(d2) < 260) { danger = pr; break; }
      }
      // враг замахнулся на рывок (телеграф) — умный бот отступает
      let charge = null;
      for (const e of game.enemies) {
        if (e.dead || e.dying || e.boss) continue;
        const cdx = (e.x + e.spr.w / 2) - (player.x + 32);
        if ((e.tele > 0 || e.dashT > 0 || e.mode === 'tele') && Math.abs(cdx) < 240) { charge = e; break; }
      }
      const nearHaz = (function () {
        const cx = player.x + 32;
        return game.hazards.some((h) => cx > h.x - 70 && cx < h.x + h.w + 70);
      })();
      if (danger && opts.smart && !nearHaz) {
        D.press('ArrowUp');
      } else if (charge && opts.smart && player.dashCharges >= 2 && !nearHaz && Math.abs(dx) < 300 &&
                 (player.iframes <= 0)) {
        // замах на рывок — отпрыгиваем дэшем назад (фреймы неуязвимости)
        const cdx = (charge.x + charge.spr.w / 2) - (player.x + 32);
        const away = cdx > 0 ? 'ArrowLeft' : 'ArrowRight';
        D.keys['ShiftLeft'] = true; D.press(away); D.keys['ShiftLeft'] = false;
      } else if (target) {
        const toward = dx > 0 ? 1 : -1;
        const key = toward > 0 ? 'ArrowRight' : 'ArrowLeft';
        if (player.facing !== toward) k[key] = true;          // развернуться к врагу
        else if (Math.abs(dx) > 88) k[key] = true;             // подойти
      } else {
        k['ArrowRight'] = true;
      }
    }

    // «ноги» (после «мозга»): у края лужи/пропасти держим направление перехода и прыгаем
    {
      const pcx = player.x + 32;
      let inZone = false;
      for (const h of game.hazards) {
        const over = pcx > h.x - 12 && pcx < h.x + h.w + 12;              // уже над опасностью
        const nearL = pcx <= h.x && pcx > h.x - 34 && player.vx > 40;     // идём к ней слева
        const nearR = pcx >= h.x + h.w && pcx < h.x + h.w + 34 && player.vx < -40;
        if (over || nearL || nearR) {
          if (!cross) cross = pcx < h.x + h.w / 2 ? 1 : -1;
          const dir = cross > 0 ? 'ArrowRight' : 'ArrowLeft';
          D.keys[dir === 'ArrowRight' ? 'ArrowLeft' : 'ArrowRight'] = false;
          D.keys[dir] = true;
          if (player.onGround) D.press('ArrowUp');
          inZone = true;
          break;
        }
      }
      if (!inZone) cross = 0;
    }
    D.step(DT);
    t += DT;
    if (game.damageTaken < lastDmg) lastDmg = 0;
    if (game.damageTaken > lastDmg) { totalDmg += game.damageTaken - lastDmg; lastDmg = game.damageTaken; }
    if (process.env.TRACE === '1' && (Math.floor(t * 4) !== Math.floor((t - DT) * 4))) {
      console.log(t.toFixed(2), game.state, 'hp', Math.round(player.hp), 'px', Math.round(player.x),
        'keys', Object.keys(D.keys).filter((k) => D.keys[k]).join(','), 'face', player.facing,
        'iframes', player.iframes.toFixed(2),
        game.boss ? ('BOSS ' + game.boss.state + ' x' + Math.round(game.boss.x) + ' hp' + Math.round(game.boss.hp)) : '',
        'enemies', game.enemies.filter((e) => !e.boss).map((e) => e.type + ':' + Math.round(e.x) + ':hp' + Math.round(e.hp)).join(' '));
    }
    cur.hpMin = Math.min(cur.hpMin, player.hp);
    if (game.level !== cur.level) {
      cur.level = game.level;
      cur.time = Math.round(t);
      log.levels.push(cur);
      cur = { level: game.level, kills: 0, hpMin: 100, bossHp: 0, time: 0 };
    }
    cur.kills = Math.max(cur.kills, game.kills);
    if (game.boss) cur.bossHp = Math.round(game.boss.hp);
  }
  cur.level = game.level;
  log.levels.push(cur);
  log.won = game.level >= 5;
  log.time = Math.round(t);
  log.hp = Math.round(player.hp);
  log.level = game.level + 1;
  log.totalKills = game.totalKills;
  log.bestKills = Math.max(bestKills, game.totalKills);
  log.totalDmg = Math.round(totalDmg);
  log.perks = JSON.parse(JSON.stringify(player.perkCounts));
  return log;
}

const profiles = [
  { name: 'новичок (реакция 0.45 c, без уклонений)', react: 0.45, smart: false },
  { name: 'средний (реакция 0.30 c, уклоняется)', react: 0.30, smart: true },
  { name: 'опытный (реакция 0.18 c, уклоняется)', react: 0.18, smart: true }
];

for (const p of profiles) {
  const res = [];
  for (let i = 0; i < 5; i++) res.push(playthrough(1000 + i * 77, p));
  const wins = res.filter((r) => r.won).length;
  const deaths = res.reduce((a, r) => a + r.deaths, 0) / res.length;
  const time = res.reduce((a, r) => a + r.time, 0) / res.length;
  const hpEnd = res.reduce((a, r) => a + r.hp, 0) / res.length;
  const lvl = res.reduce((a, r) => a + r.level, 0) / res.length;
  console.log('\n' + p.name);
  console.log('  побед: ' + wins + '/5, смертей за забег: ' + deaths.toFixed(1) +
    ', средний ур. на финише: ' + lvl.toFixed(1) + ', время: ' + Math.round(time) + ' c, HP в конце: ' + Math.round(hpEnd));
  for (const r of res) {
    console.log('   ' + (r.won ? 'ПОБЕДА' : 'лучший забег: ур.' + r.level + ', монстров ' + r.bestKills) +
      ', смертей ' + r.deaths + ', время ' + r.time + ' c' +
      ', урон/монстр в последнем забеге ' + (r.totalKills ? (r.totalDmg / r.totalKills).toFixed(1) : '—') +
      ', перки ' + JSON.stringify(r.perks));
  }
}

