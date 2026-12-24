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

  let t = 0, deaths = 0, nextThink = 0, deadWait = 0, perkCount = 0, wasDead = false, cross = 0, brainDir = 0;
  let lastBotX = 0, botStuck = 0;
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
      const ex = e.x + e.spr.w / 2;
      // враги позади менее приоритетны (не бегаем назад через всё озеро за каждым)
      const d = Math.abs(ex - (player.x + 32)) + ((e.y + e.spr.h / 2) < 260 ? 700 : 0) + (ex < player.x + 32 - 60 ? 320 : 0);
      if (d < bd) { bd = d; target = e; }
    }
    const dx = target ? (target.x + target.spr.w / 2) - (player.x + 32) : 0;
    // «руки»: человек жмёт A (укус), пока враг в зоне укуса
    if (target && Math.abs(dx) < 125 && player.facing === (dx > 0 ? 1 : -1)) D.press('KeyA');
    // враг на пригорке выше — подходим и запрыгиваем на уступ (как человек), но не прыгаем в опасность
    if (target && target.y + target.spr.h < player.y - 24 && Math.abs(dx) < 150 && player.onGround) {
      const dirK = dx > 12 ? 'ArrowRight' : dx < -12 ? 'ArrowLeft' : null;
      const landX = player.x + 32 + (dx > 0 ? 144 : -144);
      const landHaz = game.hazards.some((h) => landX > h.x + 10 && landX < h.x + h.w - 10 &&
        !(h.pads && h.pads.some((pd) => landX > pd.x && landX < pd.x + pd.w)));
      if (!landHaz) {
        if (dirK) D.keys[dirK] = true;
        D.press('ArrowUp');
      }
    }
    if (t >= nextThink) {
      nextThink = t + opts.react;
      const k = D.keys;
      k['ArrowLeft'] = false; k['ArrowRight'] = false;
      brainDir = target ? (dx > 0 ? 1 : dx < 0 ? -1 : 0) : 1;   // куда «хочет» идти мозг

      let danger = null;
      for (const pr of game.projectiles) {
        const d2 = (pr.x + pr.w / 2) - (player.x + 32);
        if (d2 * pr.vx < 0 && Math.abs(d2) < 260) { danger = pr; break; }
      }
      // враг замахнулся на рывок/выпад (телеграф) — умный бот отступает дэшем
      // (замах стрелка — это выстрел: от него уклоняемся прыжком, а не дэшем)
      let charge = null;
      for (const e of game.enemies) {
        if (e.dead || e.dying || e.boss) continue;
        const cdx = (e.x + e.spr.w / 2) - (player.x + 32);
        const meleeTele = e.tele > 0 && !e.nextShot;
        if ((meleeTele || e.dashT > 0 || e.mode === 'tele') && Math.abs(cdx) < 240) { charge = e; break; }
      }
      const nearHaz = (function () {
        const cx = player.x + 32;
        return game.hazards.some((h) => cx > h.x - 190 && cx < h.x + h.w + 190);
      })();
      if (danger && opts.smart) {
        k['ArrowLeft'] = false; k['ArrowRight'] = false;   // прыжок на месте через снаряд (никуда не улетаем)
        D.press('ArrowUp');
      } else if (charge && opts.smart && player.dashCharges >= 2 && !nearHaz && Math.abs(dx) < 300 &&
                 (player.iframes <= 0)) {
        // замах на рывок — отпрыгиваем дэшем назад (фреймы неуязвимости), если не в опасность
        const cdx = (charge.x + charge.spr.w / 2) - (player.x + 32);
        const away = cdx > 0 ? 'ArrowLeft' : 'ArrowRight';
        const awayX = player.x + 32 + (away === 'ArrowLeft' ? -167 : 167);
        const segA = Math.min(player.x + 32, awayX), segB = Math.max(player.x + 32, awayX);
        // дэш не должен проходить над опасностью и заканчиваться у её края
        const dashBad = game.hazards.some((h) => segB > h.x - 30 && segA < h.x + h.w + 30);
        if (!dashBad) { D.keys['ShiftLeft'] = true; D.press(away); D.keys['ShiftLeft'] = false; }
      } else if (target) {
        const toward = dx > 0 ? 1 : -1;
        const key = toward > 0 ? 'ArrowRight' : 'ArrowLeft';
        // шаг в сторону не должен заводить вплотную к краю опасности (отброс/толчок сбросит вниз)
        const cx0 = player.x + 32;
        const cx1 = cx0 + (toward > 0 ? 34 : -34);
        const stepBad = game.hazards.some((h) => (toward > 0 ? (cx0 < h.x && cx1 > h.x - 80) : (cx0 > h.x + h.w && cx1 < h.x + h.w + 80)));
        if (player.facing !== toward) k[key] = true;          // развернуться к врагу
        else if (Math.abs(dx) > 88 && !stepBad) k[key] = true; // подойти (не в опасность)
      } else {
        k['ArrowRight'] = true;
      }
    }

    // «ноги» (после «мозга»): опасности перепрыгиваем, прицеливаясь в ближайшую кувшинку/берег впереди
    // (полный прыжок = 144 px; окно разбега = точка приземления минус 144)
    {
      const pcx = player.x + 32;
      let inZone = false;
      // в полёте через опасность держим направление перехода (мозг не разворачивает на лету)
      if (!player.onGround && cross !== 0) {
        D.keys['ArrowLeft'] = cross < 0;
        D.keys['ArrowRight'] = cross > 0;
        inZone = true;
      }
      for (const h of game.hazards) {
        if (inZone) break;
        // «над опасностью» — стоим на ЕЁ кувшинке или летим над ней; на берегу цепляемся,
        // только если идём к опасности (иначе прыгали бы обратно через озеро, убегая от него)
        const onPadHere = !!h.pads && h.pads.some((pd) => pcx > pd.x - 10 && pcx < pd.x + pd.w + 10);
        // в воздухе цепляемся, только если это уже начатый переход (иначе отброс/урон уводил бы в воду)
        const over = onPadHere || (!player.onGround && cross !== 0 && pcx > h.x - 40 && pcx < h.x + h.w + 40);
        const wantR = brainDir > 0 || (player.onGround && player.vx > 60);
        const wantL = brainDir < 0 || (player.onGround && player.vx < -60);
        const nearL = pcx <= h.x && pcx > h.x - 120 && wantR;
        const nearR = pcx >= h.x + h.w && pcx < h.x + h.w + 120 && wantL;
        if (over || nearL || nearR) {
          // направление перехода: на берегу — по стороне от опасности; на кувшинке/в полёте — держим
          if ((player.onGround && !onPadHere) || !cross) cross = pcx < h.x + h.w / 2 ? 1 : -1;
          const dir = cross > 0 ? 'ArrowRight' : 'ArrowLeft';
          let key = dir, jump = false;
          if (player.onGround) {
            let L0, L1, pad = null;                                      // [L0, L1] — куда хотим приземлиться
            if (h.pads) {
              for (const pd of h.pads) {
                if (pcx > pd.x - 10 && pcx < pd.x + pd.w + 10) continue;  // эту кувшинку уже топчем
                if (cross > 0 ? pd.x <= pcx : pd.x + pd.w >= pcx) continue;
                if (!pad || (cross > 0 ? pd.x < pad.x : pd.x > pad.x)) pad = pd;
              }
            }
            if (pad) { L0 = pad.x + 6; L1 = pad.x + pad.w - 6; }
            else if (cross > 0) { L0 = h.x + h.w + 8; L1 = h.x + h.w + 152; }
            else { L0 = h.x - 152; L1 = h.x - 8; }
            const w0 = L0 - cross * 144, w1 = L1 - cross * 144;          // окно разбега для прыжка
            if (pcx < w0) key = 'ArrowRight';
            else if (pcx > w1) key = 'ArrowLeft';
            else jump = true;
          }
          D.keys['ArrowLeft'] = (key === 'ArrowLeft');
          D.keys['ArrowRight'] = (key === 'ArrowRight');
          if (jump) D.press('ArrowUp');
          inZone = true;
          break;
        }
      }
      if (!inZone) cross = 0;
    }
    // упёрся в уступ яруса (рельеф высоты) — запрыгиваем на него, как человек
    if (player.onGround && Math.abs(player.x - lastBotX) < 0.4) botStuck++; else botStuck = 0;
    lastBotX = player.x;
    if (botStuck > 8) { D.press('ArrowUp'); botStuck = 0; }
    D.step(DT);
    t += DT;
    if (game.damageTaken < lastDmg) lastDmg = 0;
    if (game.damageTaken > lastDmg) { totalDmg += game.damageTaken - lastDmg; lastDmg = game.damageTaken; }
    if (process.env.TRACE === '1' && (Math.floor(t * 4) !== Math.floor((t - DT) * 4))) {
      console.log(t.toFixed(2), game.state, 'lvl' + (game.level + 1), 'pit', game.deathBySand ? 'sand' : game.deathByPit ? 'water' : '-',
        'hp', Math.round(player.hp), 'px', Math.round(player.x),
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

