/*
 * Проверка боя и прокачки шарда ММО (веха M8): герой игрока (heroNew/heroRecalc «Ролевой»), удары по монстрам
 * (0x05 CAST / события 0x14), смерть и респавн монстров, опыт/золото/материалы/квесты (0x16), уровни и очки
 * характеристик, выбор умений, крафт экипировки, умения по площади (рассекающий), падение героя и возврат,
 * взаимодействие F (костёр/сундук), сохранение прогресса в хранилище, боты без рассинхронов, тик и трафик.
 * Запуск:  node test/server-fight.js
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const K = require('../server/kingdom.js');
const BOT = require('../server/bot.js');
const STORE = require('../server/store.js');
const MMOD = require('../common/mmod-bin.js');
const MM = MMOD.MM, MM_ST = MMOD.MM_ST, MM_EV = MMOD.MM_EV, MM_ACT = MMOD.MM_ACT, MM_ST_KIND = MMOD.MM_ST_KIND;

let failed = 0;
function ok(cond, msg) {
  if (cond) console.log('  [OK]   ' + msg);
  else { console.log('  [FAIL] ' + msg); failed++; }
}
const run = (k, n) => { for (let i = 0; i < n; i++) k.step(); };

// Клиент-приёмник пакетов шарда (как бот, но с разбором статов/событий/спавнов/дельт)
function mkClient(k, opt) {
  const c = { kdom: k, st: {}, loot: {}, quest: {}, ev: [], spawn: [], own: 0, prev: {}, others: new Map(),
              chunk: 0, delta: 0, self: 0, bytes: 0, despawn: 0 };
  const o = Object.assign({ id: 't', name: 'Тест', cls: 'warrior', send: null, close: function () {} }, opt || {});
  o.send = function (u8) { c.bytes += u8.length; feed(c, u8); };
  c.handle = k.join(o);
  c.pl = c.handle.player;
  return c;
}
function feed(c, u8) {
  const t = u8[0];
  if (t === MM.STATS) {
    const o = MMOD.mmStatsUnpack(u8);
    const dst = o.kind === MM_ST_KIND.HERO ? c.st : (o.kind === MM_ST_KIND.LOOT ? c.loot : c.quest);
    for (let i = 0; i < o.n; i++) dst[o.recs[i].k] = o.recs[i].v;
  } else if (t === MM.EVENT) {
    const o = MMOD.mmEventUnpack(u8);
    c.ev.push({ kind: o.kind, id: o.id, val: o.val });
  } else if (t === MM.SPAWN) {
    const o = MMOD.mmSpawnUnpack(u8);
    if (o.flags & K.K_F_OWN) c.own = o.id;
    else { c.others.set(o.id, { x: o.x, y: o.y, hp: o.hp, hero: !!(o.flags & K.K_F_HERO) }); c.prev[o.id] = { x: o.x, y: o.y }; }
    c.spawn.push(o);
  } else if (t === MM.DESPAWN) {
    const o = MMOD.mmDespawnUnpack(u8);
    c.others.delete(o.id); delete c.prev[o.id];
    c.despawn++;
  } else if (t === MM.DELTA) {
    const o = MMOD.mmDeltaUnpack(u8, null, c.prev);
    c.delta++;
    for (let i = 0; i < o.n; i++) {
      const d = o.list[i], e = c.others.get(d.id), p = c.prev[d.id] || (c.prev[d.id] = { x: d.x, y: d.y });
      p.x = d.x; p.y = d.y;
      if (e) { e.x = d.x; e.y = d.y; if (d.hp >= 0) e.hp = d.hp; }
    }
  } else if (t === MM.CHUNK) c.chunk++;
  else if (t === MM.SELF) c.self++;
}
// Отправить действие 0x05 / ввод 0x01 от клиента
function act(c, kind, slot, id) { c.handle.onData(Uint8Array.from(MMOD.mmActPack(kind, slot || 0, id || 0))); }
function input(c, mask, aim, seq) { c.handle.onData(Uint8Array.from(MMOD.mmInputPack(mask, aim == null ? null : aim, 0, seq || 1))); }
// Подвести героя к монстру (телепорт в тесте) и подлечить — монстры бьют в ответ
function gotoMon(c, m, dx, dy) {
  const e = c.pl.ent;
  e.x = Math.round((m.x + (dx || 0)) * 4) / 4; e.y = Math.round((m.y + (dy || 0)) * 4) / 4;
  c.pl.h.hp = c.pl.h.maxHp; c.pl.h.mp = c.pl.h.maxMp;
}
// Бить монстра (слот 0 — обычная атака) до смерти; возвращает число применений
function killWith(c, m, slotI) {
  const k = c.kdom;
  let hits = 0;
  for (let n = 0; n < 60 && !m.dead; n++) {
    if (n === 0 || (c.pl.h.cd.basic <= 0 && c.pl.h.cd.q <= 0)) { act(c, MM_ACT.CAST, slotI || 0, m.id); hits++; }
    c.pl.h.hp = c.pl.h.maxHp;
    run(k, 12);                                   // 0.6 с — КД обычной атаки 0.55
  }
  return hits;
}

console.log('=== M8. Шард ММО: бой, прокачка, умения, крафт, квесты (логика «Ролевой» на сервере) ===');
const k = K.kingdomCreate({ map: 'war' });
const st0 = k.stats();
const mons = k.mon.list();
console.log('  шард: карта ' + st0.W + 'x' + st0.H + ', монстров ' + st0.monN + ', загрузка ' + k.map.loadMs + ' мс');

/* ---------- 1. Вход: полное состояние героя в 0x16 (герой/кошелёк/квесты) ---------- */
console.log('--- 1. Вход: герой создан логикой «Ролевой» (heroNew), состояние пришло в 0x16 ---');
const c1 = mkClient(k, { id: 't1', name: 'Воин', cls: 'warrior' });
run(k, 2);
const h1 = c1.pl.h;
ok(c1.st[MM_ST.LVL] === 1 && c1.st[MM_ST.HP] === h1.maxHp && c1.st[MM_ST.MHP] === h1.maxHp &&
   c1.st[MM_ST.MP] === h1.maxMp && c1.st[MM_ST.STR] === h1.str && c1.st[MM_ST.PTS] === 0,
  'герой класса warrior: уровень ' + c1.st[MM_ST.LVL] + ', HP ' + c1.st[MM_ST.HP] + '/' + c1.st[MM_ST.MHP] +
  ', мана ' + c1.st[MM_ST.MP] + ', сила ' + c1.st[MM_ST.STR] + ' (heroStats «Ролевой»: ' + h1.maxHp + ')');
ok(c1.st[MM_ST.SQ] === 17 && c1.st[MM_ST.SE] === 0 && c1.st[MM_ST.GW] === 0,
  'умения: слот Q = ' + c1.st[MM_ST.SQ] + ' (умение пула 1, ранг 1 — «РАССЕКАЮЩИЙ»), E/R пусты, экипировки нет');
ok(c1.st[MM_ST.XPN] === 55 && c1.st[MM_ST.XP] === 0 && c1.loot[1] === 0 && c1.quest[1] === 0 && c1.quest[2] === 0,
  'опыт 0/55, кошелёк пуст, квест 0 (убито 0) — полный набор записей 0x16');

/* ---------- 2. Один удар и смерть монстра: урон, событие, награда ---------- */
console.log('--- 2. Удар по монстру: урон/смерть/награда ---');
const m1 = mons.find(function (m) { return !m.dead && k.mon.defOf(m).kind === 'melee'; });
const def1 = k.mon.defOf(m1);
gotoMon(c1, m1, 1.0, 0);
const hpBefore = m1.hpCur;
act(c1, MM_ACT.CAST, 0, m1.id);
run(k, 2);
const hitEv = c1.ev.filter(function (e) { return e.kind === MM_EV.HIT && e.id === m1.id; });
ok(hitEv.length === 1 && hitEv[0].val >= 1 && m1.hpCur === hpBefore - hitEv[0].val && m1.hp < 100,
  'удар обычной атакой: урон ' + (hitEv[0] && hitEv[0].val) + ' («' + def1.name + '» hp ' + hpBefore + ' → ' + m1.hpCur +
  ', в пакетах hp ' + m1.hp + '%)');
const hitsN = killWith(c1, m1);
run(k, 2);
ok(m1.dead === 1 && c1.ev.some(function (e) { return e.kind === MM_EV.KILL && e.id === m1.id; }),
  'монстр убит за ' + hitsN + ' ударов (событие KILL), деспавн из AOI: ' + c1.despawn);
ok(c1.st[MM_ST.XP] === (def1.xp || 0) && c1.loot[1] === (def1.gold || 0) && c1.quest[2] === 1,
  'награда за убийство: опыт ' + c1.st[MM_ST.XP] + ', золото ' + c1.loot[1] + ', убито ' + c1.quest[2] +
  ' (xp/gold/добыча из таблицы MONSTERS)');
const matSum = function (c) { let s = 0; for (let i = 2; i <= 6; i++) s += (c.loot[i] || 0); return s; };
ok(matSum(c1) === Object.keys(def1.loot || {}).reduce(function (s, key) { return s + def1.loot[key]; }, 0),
  'материалы в кошелёк: ' + matSum(c1) + ' шт (' + JSON.stringify(def1.loot || {}) + ')');

/* ---------- 3. Серия убийств: квесты, уровни, очки характеристик и выборы умений ---------- */
console.log('--- 3. Серия убийств до 45: квесты, уровни, очки характеристик и выборы умений ---');
let killedN = 1, grinded = 0;
const byXp = mons.filter(function (m) { return !m.dead; });
for (let pass = 0; pass < 3 && c1.pl.kills < 45; pass++) {
  for (let i = 0; i < byXp.length && c1.pl.kills < 45; i++) {
    const m = byXp[i];
    if (m.dead) continue;
    gotoMon(c1, m, 1.0, 0);
    killWith(c1, m);
    grinded++;
  }
  run(k, 8);
}
run(k, 6);
const lvlEv = c1.ev.filter(function (e) { return e.kind === MM_EV.LVL; }).length;
const questEv = c1.ev.filter(function (e) { return e.kind === MM_EV.QUEST; });
ok(c1.quest[2] >= 45 && c1.quest[1] === 2 && questEv.length === 2 && questEv[0].id === 0 && questEv[1].id === 1,
  'убито ' + c1.quest[2] + ' (добито ' + grinded + '): квесты 1 и 2 выполнены (события QUEST 0 и 1), номер квеста ' + c1.quest[1]);
ok(c1.st[MM_ST.LVL] >= 6 && lvlEv >= 5 && c1.st[MM_ST.PTS] === 3 * (c1.st[MM_ST.LVL] - 1) && c1.st[MM_ST.ABIL] >= 2,
  'уровень ' + c1.st[MM_ST.LVL] + ' (событий LVL: ' + lvlEv + '), очков характеристик ' + c1.st[MM_ST.PTS] +
  ', выборов умений ' + c1.st[MM_ST.ABIL] + ' (каждый 3-й уровень)');
// очко характеристики: сила +1, очков меньше, физический урон вырос
const phys0 = h1.stats.phys, pts0 = h1.points, str0 = h1.str;
act(c1, MM_ACT.STAT, 0, 0);                       // 0 = СИЛА (RPG_STATS)
run(k, 6);
ok(h1.str === str0 + 1 && h1.points === pts0 - 1 && h1.stats.phys > phys0 && c1.st[MM_ST.STR] === h1.str,
  'очко в СИЛУ: сила ' + str0 + ' → ' + h1.str + ', физ. урон ' + phys0.toFixed(1) + ' → ' + h1.stats.phys.toFixed(1) +
  ', очков ' + h1.points);
// выбор умения: выучить «РЫВОК» (пул warrior, номер 2 — id действия 2)
const ab0 = c1.st[MM_ST.ABIL], sk0 = h1.skills.length;
act(c1, MM_ACT.ABIL, 0, 2);                       // slot 0 — выучить новое, id 2 — второй слот пула
run(k, 6);
ok(h1.skills.length === sk0 + 1 && h1.skills[1] && h1.skills[1].id === 'dash' && c1.st[MM_ST.SE] === 33 &&
   c1.st[MM_ST.ABIL] === ab0 - 1,
  'выбор умения: изучено «' + ((k.map.fx.abilityDef('warrior', 'dash') || {}).name || 'dash') +
  '» в слот E (запись 0x16: ' + c1.st[MM_ST.SE] + '), выборов осталось ' + c1.st[MM_ST.ABIL]);
// усилить изученное: «РАССЕКАЮЩИЙ» ранг 1 → 2 (slot 1 — усилить, id 1 — первый слот пула)
act(c1, MM_ACT.ABIL, 1, 1);
run(k, 6);
ok(h1.skills[0].rank === 2 && (c1.st[MM_ST.SQ] & 15) === 2 && h1.abilPts === 0,
  'усиление умения: «РАССЕКАЮЩИЙ» ранг ' + h1.skills[0].rank + ' (запись Q = ' + c1.st[MM_ST.SQ] + '), выборов ' + h1.abilPts);

/* ---------- 4. Крафт экипировки (рецепты «Ролевой»): золото и материалы тратятся, урон растёт ---------- */
console.log('--- 4. Крафт: железный меч (рецепт 0) и кожаный доспех (рецепт 4) ---');
const gold0 = c1.loot[1], iron0 = c1.loot[4], hide0 = c1.loot[3];   // k: 1 золото, 2 кости, 3 шкура, 4 железо…
const phys1 = h1.stats.phys, mhp1 = h1.maxHp;
act(c1, MM_ACT.CRAFT, 0, 0);                      // ironSword: 40 золота, 5 железа
run(k, 6);
act(c1, MM_ACT.CRAFT, 4, 0);                      // leatherArmor: 45 золота, 5 шкуры
run(k, 6);
ok(h1.gear.weapon === 'ironSword' && h1.gear.armor === 'leatherArmor' && c1.st[MM_ST.GW] > 0 && c1.st[MM_ST.GA] > 0,
  'скрафчено и надето: ' + (h1.gear.weapon || '—') + ' (' + c1.st[MM_ST.GW] + ') и ' + (h1.gear.armor || '—') +
  ' (' + c1.st[MM_ST.GA] + ')');
ok(c1.loot[1] === gold0 - 85 && c1.loot[4] === iron0 - 5 && c1.loot[3] === hide0 - 5 && h1.stats.phys > phys1 &&
   h1.maxHp > mhp1 && c1.ev.filter(function (e) { return e.kind === MM_EV.CRAFT; }).length === 2,
  'кошелёк: золото ' + gold0 + ' → ' + c1.loot[1] + ', железо ' + iron0 + ' → ' + c1.loot[4] + ', шкура ' +
  hide0 + ' → ' + c1.loot[3] + '; урон ' + phys1.toFixed(1) + ' → ' + h1.stats.phys.toFixed(1) + ', HP ' +
  mhp1 + ' → ' + h1.maxHp + ' (события CRAFT: 2)');
// чужой класс — отказ (рецепт 1 — лук лучника)
const gold1 = c1.loot[1];
act(c1, MM_ACT.CRAFT, 1, 0);
run(k, 6);
ok(h1.gear.weapon === 'ironSword' && c1.loot[1] === gold1, 'рецепт чужого класса не создаётся (лук лучника воину недоступен)');

/* ---------- 5. Умение по площади (Q — «РАССЕКАЮЩИЙ»): бьёт нескольких врагов, тратит ману, есть КД ---------- */
console.log('--- 5. Умение Q: рассeкающий удар по нескольким врагам, мана и перезарядка ---');
let pair = null;
for (let i = 0; i < mons.length && !pair; i++) {
  const a = mons[i];
  if (a.dead) continue;
  for (let j = i + 1; j < mons.length; j++) {
    const b = mons[j];
    if (b.dead) continue;
    if (Math.hypot(a.x - b.x, a.y - b.y) <= 2.2) { pair = [a, b]; break; }
  }
}
if (!pair) {                                      // живых рядом нет — подождать респавнов
  for (let t = 0; t < 30 && !pair; t++) {
    run(k, 20);
    for (let i = 0; i < mons.length && !pair; i++) {
      const a = mons[i];
      if (a.dead) continue;
      for (let j = i + 1; j < mons.length; j++) {
        const b = mons[j];
        if (b.dead) continue;
        if (Math.hypot(a.x - b.x, a.y - b.y) <= 2.2) { pair = [a, b]; break; }
      }
    }
  }
}
if (pair) {
  const mx = (pair[0].x + pair[1].x) / 2, my = (pair[0].y + pair[1].y) / 2;
  c1.pl.ent.x = mx; c1.pl.ent.y = my; c1.pl.h.hp = c1.pl.h.maxHp; c1.pl.h.mp = c1.pl.h.maxMp;
  run(k, 1);
  const mp0 = c1.pl.h.mp, evs0 = c1.ev.length;
  act(c1, MM_ACT.CAST, 1, 0);                     // Q + прицел отсутствует? цель — ближайший по направлению/радиусу
  run(k, 2);
  const hitsQ = c1.ev.slice(evs0).filter(function (e) { return e.kind === MM_EV.HIT; });
  ok(hitsQ.length >= 1 && c1.pl.h.mp < mp0 && c1.pl.h.cd.q > 0,
    'Q-умение: попаданий ' + hitsQ.length + ' по врагам в конусе, мана ' + mp0.toFixed(0) + ' → ' + c1.pl.h.mp.toFixed(0) +
    ', КД ' + c1.pl.h.cd.q.toFixed(1) + ' с');
  const evs1 = c1.ev.length;
  act(c1, MM_ACT.CAST, 1, 0);                     // повторно сразу — отказ по КД
  run(k, 2);
  ok(c1.ev.slice(evs1).some(function (e) { return e.kind === MM_EV.NOMANA && e.id === 1; }),
    'повторное умение в перезарядке отклонено шардом (событие NOMANA, причина «КД»)');
} else ok(false, 'не нашлось пары монстров в радиусе 2.2 для проверки умения по площади');

/* ---------- 6. Взаимодействие F: костёр (отдых) и сундук (золото) ---------- */
console.log('--- 6. Взаимодействие F: костёр — отдых, сундук — золото ---');
function findProp(actName) {
  for (const c of k.map.chunks) {
    const objs = c[3] || [];
    for (let i = 0; i < objs.length; i++) {
      const o = objs[i], key = Array.isArray(o) ? o[0] : o.k;
      const def = k.map.props[key];
      if (def && def.act === actName) return { x: Array.isArray(o) ? o[1] : o.x, y: Array.isArray(o) ? o[2] : o.y };
    }
  }
  return null;
}
const fire = findProp('rest'), chest = findProp('chest');
if (fire) {
  c1.pl.ent.x = fire.x; c1.pl.ent.y = fire.y; c1.pl.h.hp = 12; c1.pl.h.mp = 1;
  run(k, 1);
  const evs = c1.ev.length;
  act(c1, MM_ACT.USE, 0, 0);
  run(k, 4);
  ok(c1.pl.h.hp === c1.pl.h.maxHp && c1.pl.h.mp === c1.pl.h.maxMp &&
     c1.ev.slice(evs).some(function (e) { return e.kind === MM_EV.REST; }) && c1.st[MM_ST.HP] === c1.pl.h.maxHp,
     'костёр: отдых восстановил HP ' + Math.round(c1.pl.h.hp) + ' и ману ' + Math.round(c1.pl.h.mp) + ' (событие REST)');
} else ok(false, 'костёр на карте не найден');
if (chest) {
  const g0 = c1.loot[1];
  c1.pl.ent.x = chest.x; c1.pl.ent.y = chest.y;
  run(k, 1);
  const evs = c1.ev.length;
  act(c1, MM_ACT.USE, 0, 0);
  run(k, 4);
  const ch = c1.ev.slice(evs).filter(function (e) { return e.kind === MM_EV.CHEST; });
  ok(ch.length === 1 && ch[0].id === 1 && ch[0].val > 0 && c1.loot[1] === g0 + ch[0].val,
    'сундук: +' + (ch[0] && ch[0].val) + ' золота (кошелёк ' + g0 + ' → ' + c1.loot[1] + ')');
  const evs2 = c1.ev.length;
  act(c1, MM_ACT.USE, 0, 0);
  run(k, 4);
  ok(c1.ev.slice(evs2).some(function (e) { return e.kind === MM_EV.CHEST && e.id === 0; }),
    'повторно тот же сундук пуст (событие CHEST id 0)');
} else ok(false, 'сундук на карте не найден');

/* ---------- 7. Падение героя и возврат в бой; респавн убитого монстра у спавн-точки ---------- */
console.log('--- 7. Падение героя (10 с) и респавн монстра (20 с) ---');
c1.pl.ent.x = 40; c1.pl.ent.y = 40;                // своего героя уводим в пустое место (не мешать респавну)
const md = mons.find(function (m) { return !m.dead && k.mon.defOf(m).kind === 'melee'; });
const c2 = mkClient(k, { id: 't2', name: 'Второй', cls: 'cleric' });
c2.kdom = k;
run(k, 2);
if (md) {
  gotoMon(c2, md, 0.9, 0);
  c2.pl.h.hp = 2;                                 // один удар монстра — падение
  c2.pl.iframes = 0;
  let down = false, up = false;
  for (let t = 0; t < 400 && !down; t++) { run(k, 1); down = c2.ev.some(function (e) { return e.kind === MM_EV.DOWN; }); }
  run(k, 4);                                      // дать 0x16 дойти (статы шлются раз в 3 тика)
  ok(down && c2.pl.h.dead && c2.st[MM_ST.DEAD] === 1,
    'герой пал от удара монстра (событие DOWN, 0x16: пал) [' + k.mon.defOf(md).name + ', lod ' + md.lod + ', d ' +
    Math.hypot(md.x - c2.pl.ent.x, md.y - c2.pl.ent.y).toFixed(1) + ', hp ' + c2.pl.h.hp.toFixed(1) + ']');
  const hpDead = c2.pl.h.hp;
  run(k, 20 * 9);                                 // 9 с < 10 с — ещё лежит
  const stillDead = c2.pl.h.dead;
  for (let t = 0; t < 120 && !up; t++) { run(k, 1); up = c2.ev.some(function (e) { return e.kind === MM_EV.UP; }); }
  run(k, 6);                                      // дать 0x16 дойти (статы шлются раз в 3 тика)
  ok(stillDead && up && !c2.pl.h.dead && Math.abs(c2.pl.h.hp - c2.pl.h.maxHp * 0.6) < 1.5 && c2.st[MM_ST.DEAD] === 0,
    'павший лежит 10 с (hp ' + hpDead + '), затем встаёт: HP ' + Math.round(c2.pl.h.hp) + '/' + c2.pl.h.maxHp +
    ' (60%), событие UP');
  c2.pl.ent.x = 40; c2.pl.ent.y = 42;
  c2.pl.h.hp = c2.pl.h.maxHp;
}
const mdead = mons.find(function (m) { return m.dead && m.homeX != null; });
if (mdead) {
  const rt0 = mdead.respawnT;
  run(k, 20 * 22);                                // 22 с — респавн по таймеру K_MON_RESPAWN=20 (рядом игроков нет)
  ok(!mdead.dead && mdead.hpCur === mdead.mhp && mdead.hp === 100 && Math.abs(mdead.x - mdead.homeX) < 0.01 &&
     Math.abs(mdead.y - mdead.homeY) < 0.01,
    'убитый монстр ' + mdead.id + ' вернулся у спавн-точки через 20 с (таймер был ' + rt0.toFixed(1) + ' с, hp ' +
    mdead.hpCur + '/' + mdead.mhp + ')');
} else ok(false, 'нет убитого монстра для проверки респавна');

/* ---------- 8. Сохранение прогресса в хранилище и восстановление при повторном входе ---------- */
console.log('--- 8. Хранилище: прогресс героя переживает выход и возвращается при входе ---');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mmo-fight-'));
const store = STORE.storeOpen(path.join(tmp, 'fight.db'));
const k2 = K.kingdomCreate({ map: 'war', store: store });
const c3 = mkClient(k2, { id: 'save1', name: 'Сохранённый', cls: 'mage' });
c3.kdom = k2;
run(k2, 2);
const m2 = k2.mon.list().find(function (m) { return !m.dead && k2.mon.defOf(m).kind === 'melee'; });
gotoMon(c3, m2, 1.0, 0);
killWith(c3, m2);
run(k2, 6);
act(c3, MM_ACT.STAT, 2, 0);                       // очко в ИНТЕЛЛЕКТ (маг)
run(k2, 6);
const savedLvl = c3.pl.h.level, savedXp = c3.st[MM_ST.XP], savedGold = c3.loot[1], savedInt = c3.pl.h.int;
const savedSk = c3.pl.h.skills.map(function (s) { return s.id + ':' + s.rank; }).join(',');
const savedPts = c3.pl.h.points;
c3.handle.onClose();
const rec = store.get('save1');
ok(rec && rec.data && rec.data.level === savedLvl && rec.data.gold === savedGold && rec.data.int === savedInt &&
   Array.isArray(rec.data.skills) && rec.data.skills[0].id === c3.pl.h.skills[0].id,
  'герой сохранён (' + store.kind + '): уровень ' + (rec && rec.data && rec.data.level) + ', золото ' +
  (rec && rec.data && rec.data.gold) + ', интеллект ' + (rec && rec.data && rec.data.int) + ', умение ' +
  (rec && rec.data && rec.data.skills[0].id));
const c4 = mkClient(k2, { id: 'save1', name: 'Сохранённый', cls: 'mage' });
c4.kdom = k2;
run(k2, 4);
ok(c4.st[MM_ST.LVL] === savedLvl && c4.st[MM_ST.XP] === savedXp && c4.loot[1] === savedGold &&
   c4.st[MM_ST.INT] === savedInt && c4.pl.h.skills.map(function (s) { return s.id + ':' + s.rank; }).join(',') === savedSk &&
   c4.st[MM_ST.PTS] === savedPts,
  'повторный вход: уровень ' + c4.st[MM_ST.LVL] + ', опыт ' + c4.st[MM_ST.XP] + ', золото ' + c4.loot[1] +
  ', ИНТ ' + c4.st[MM_ST.INT] + ', умения ' + savedSk + ' — прогресс восстановлен');
c4.handle.onClose();
store.close();

/* ---------- 9. Боты рядом с боем: 0 рассинхронов, тик и трафик ---------- */
console.log('--- 9. Боты + бой: 0 рассинхронов, тик ≤ 8 мс, трафик ≤ 1,2 КБ/с на бота ---');
c2.handle.onClose();
const spots = BOT.botSpots(k.map, k.walkAt, 5, false);
const bots = [];
for (let i = 0; i < 5; i++) bots.push(BOT.botCreate(k, { id: 'fb' + i, name: 'Бой-' + i, cls: 'archer', x: spots[i].x, y: spots[i].y, r: 3, ang: i }));
const ticks = 300;                                 // 15 с
const t0 = Date.now();
for (let i = 0; i < ticks; i++) { run(k, 1); if (i % 6 === 0) c1.pl.h.hp = c1.pl.h.maxHp; }
const wall = Date.now() - t0;
const stB = k.stats();
let bad = 0, syncN = 0, maxErr = 0, worstBps = 0;
for (const b of bots) {
  bad += b.sync.bad; syncN += b.sync.n;
  if (b.sync.maxErr > maxErr) maxErr = b.sync.maxErr;
  const bps = b.bytesIn / (ticks * K.K_DT);
  if (bps > worstBps) worstBps = bps;
}
ok(bad === 0 && syncN >= 5 * 4, '0 рассинхронов ботов при идущем бое: сверок ' + syncN + ', макс. расхождение ' +
  maxErr.toFixed(3) + ' тайла');
ok(stB.tickAvg <= 8, 'тик шарда с боем ≤ 8 мс: средний ' + stB.tickAvg.toFixed(2) + ' мс (p95 ' +
  stB.tickP95.toFixed(2) + ', макс ' + stB.tickMax.toFixed(2) + ', стена ' + wall + ' мс на ' + ticks + ' тиков)');
ok(worstBps <= 1228.8, 'трафик сервер→клиент ≤ 1,2 КБ/с на бота: худший ' + worstBps.toFixed(0) + ' Б/с');
ok(stB.casts > 0 && stB.hits > 0 && stB.kills > 0 && stB.hurts > 0,
  'счётчики боя шарда: применений умений ' + stB.casts + ', попаданий ' + stB.hits + ', убийств ' + stB.kills +
  ', урона героям ' + stB.hurts + ', уровней ' + stB.levels);
for (const b of bots) BOT.botStop(b);

console.log('----------------------------------------');
console.log(failed ? ('ПРОВАЛЕНО: ' + failed) : 'Все проверки боя и прокачки шарда ММО пройдены.');
process.exit(failed ? 1 : 0);
