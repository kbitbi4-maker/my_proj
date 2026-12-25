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

  let t = 0, deaths = 0, nextThink = 0, deadWait = 0, perkCount = 0, wasDead = false, brainDir = 0;
  let lastBotX = 0, botStuck = 0, dashWant = 0, jumpDir = 0;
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
      // у края площадки/обрыва (в пределах длины прыжка) «прыжок на месте» сносит в пропасть — там не прыгаем
      const supT = player.onGround ? D.supportAt(player.x + 32, player.y + 64) : null;
      const nearEdge = !!(supT && supT.ref && (supT.ref.x1 - (player.x + 32) < 170 || (player.x + 32) - supT.ref.x0 < 170));
      if (danger && opts.smart && !nearEdge) {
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
        // края и разрывы разруливают «ноги»: мозг просто идёт к цели
        if (player.facing !== toward) k[key] = true;          // развернуться к врагу
        else if (Math.abs(dx) > 88) k[key] = true;            // подойти
      } else {
        k['ArrowRight'] = true;
      }
    }

    // «ноги» (после «мозга»): навигация по многослойному рельефу — края поверхностей, разрывы,
    // подъём на настил сверху, спуск вниз по ▼, дэш-разрывы (прыжок + рывок)
    let navStop = false;
    {
      const pcx = player.x + 32, feet = player.y + 64;
      const dir = brainDir || 1;
      let act = null;                                  // 'jump' | 'dashJump'
      let fwd = false, stop = false;
      if (player.onGround) jumpDir = 0;                // приземлились — направление прыжка больше не держим
      if (player.onGround && player.surf) {
        const sup = player.surf;
        // спрыгнуть вниз по ▼, если цель заметно ниже и мы на настиле/кувшинке
        const lowTarget = target && (target.y + target.spr.h) > feet + 40;
        if (sup.kind !== 'ground' && lowTarget) {
          if (D.keys['ArrowDown']) D.keys['ArrowDown'] = false;   // свежее нажатие ▼ (фронт)
          else D.keys['ArrowDown'] = true;
        } else {
          D.keys['ArrowDown'] = false;
          if (sup.ref) {
            const edge = dir > 0 ? sup.ref.x1 : sup.ref.x0;
            const de = (edge - pcx) * dir;             // расстояние до края своей поверхности впереди
            if (de < 260) {
              // 1) впереди над нами настил выше (заход на верхний маршрут) — прыгаем на него
              let upDu = null;
              const upMax = D.TIER_STEP * 2;             // подъём на ярус вверх (маршруты 0/2/4)
              for (let d = 8; d <= 240; d += 8) {
                const x = pcx + dir * d;
                if ((x - edge) * dir > 160) break;
                const s = D.surfUnder(x, feet - upMax + 2);
                if (s && s.y < feet - 30 && s.y >= feet - upMax) { upDu = d; break; }
              }
              // 2) иначе — куда приземлимся за краем (разрыв впереди); с 16 px, чтобы не принять
              //    «зацеп» самого края (8 px) за площадку за разрывом
              let gap = null;
              if (de < 180) {
                for (let d = 16; d <= 260; d += 8) {
                  const x = edge + dir * d;
                  const s = D.surfUnder(x, feet);
                  if (s && s.y >= feet - 4 && s.y <= 352 + 8) { gap = d; break; }
                }
              }
              if (upDu != null) {
                fwd = true;
                if (upDu <= 24) act = 'jump';          // у начала настила сверху — прыжок вверх
              } else if (gap != null) {
                const fast = player.vx * dir >= 150;   // разбег: с места прыжок короче
                if (gap <= D.GAP_J) {                  // обычный разрыв — прыжок
                  fwd = true;
                  const lim = Math.max(10, D.GAP_J - gap); // прыгаем так, чтобы сесть на 16 px глубже берега
                  if (de <= lim && (fast || de <= 8)) act = 'jump';
                } else if (gap <= D.GAP_DASH_MAX && player.dashCharges > 0) {
                  fwd = true;
                  if (de <= 44 && (fast || de <= 8)) act = 'dashJump';   // широкий разрыв — прыжок + дэш
                } else stop = de < 60;                 // нет заряда дэша — ждём у края
              } else stop = de < 24;                   // за краем пустота — не идём
            }
          }
        }
      }
      if (fwd) { D.keys['ArrowLeft'] = dir < 0; D.keys['ArrowRight'] = dir > 0; }
      if (stop) { D.keys['ArrowLeft'] = false; D.keys['ArrowRight'] = false; }
      navStop = stop;
      if (act === 'jump' && player.onGround) { D.press('ArrowUp'); jumpDir = dir; }
      if (act === 'dashJump' && player.onGround) { D.press('ArrowUp'); jumpDir = dir; dashWant = 0.14; }
      if (dashWant > 0) {
        dashWant -= DT;
        if (!player.onGround && D.tryDash(dir)) dashWant = 0;
      }
      if (!player.onGround && jumpDir) {               // в полёте держим направление прыжка
        D.keys['ArrowLeft'] = jumpDir < 0;
        D.keys['ArrowRight'] = jumpDir > 0;
      }
    }
    // упёрся в уступ яруса (рельеф высоты) — запрыгиваем на него, как человек
    // (не считаем «упёрся», если стоим и добиваем обычного врага вплотную;
    //  в бою с боссом подпрыгиваем — так уклоняемся от волн/ударов по земле)
    const fighting = target && !target.boss && Math.abs(dx) < 120;
    if (player.onGround && Math.abs(player.x - lastBotX) < 0.4 && !fighting) botStuck++; else botStuck = 0;
    lastBotX = player.x;
    if (botStuck > 8) { if (!navStop) D.press('ArrowUp'); botStuck = 0; }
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

