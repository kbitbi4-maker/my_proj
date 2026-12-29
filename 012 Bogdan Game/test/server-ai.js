/*
 * Проверка ИИ монстров шарда (веха M7): LOD active/simulated/dormant, агр, dead reckoning (цель раз в 1 с +
 * коррекция при застревании), шаг тем же kwMove, дельты 0x11 существующим AOI-путём, респавн у спавн-точки,
 * метрики монстров в stats(). Нагрузка: 150 ботов + монстры — тик ≤ 8 мс, трафик ≤ 1,2 КБ/с на бота,
 * 0 рассинхронов ботов; лимит AOI и стоп-краны не сломаны.
 * Запуск:  node test/server-ai.js
 */
'use strict';
const K = require('../server/kingdom.js');
const AI = require('../server/ai.js');
const BOT = require('../server/bot.js');

let failed = 0;
function ok(cond, msg) {
  if (cond) console.log('  [OK]   ' + msg);
  else { console.log('  [FAIL] ' + msg); failed++; }
}
const hr = () => Number(process.hrtime.bigint()) / 1e6;
const run = (k, n) => { for (let i = 0; i < n; i++) k.step(); };

console.log('=== M7. ИИ монстров шарда: LOD active/simulated/dormant + dead reckoning (монстры из MONSTERS) ===');
const k = K.kingdomCreate({ map: 'war' });
const st0 = k.stats();
const mons = k.mon.list();
console.log('  шард: карта ' + st0.W + 'x' + st0.H + ', монстров ' + st0.monN + ' (сущностей на старте ' + st0.ents +
  '), загрузка ' + k.map.loadMs + ' мс');

/* ---------- 1. Таблица монстров «Ролевой» (MONSTERS) доехала до шарда ---------- */
const tbl = k.mon.table(), zi = k.map.monOrder.indexOf('zombie'), bi = k.map.monOrder.indexOf('bat');
ok(tbl[zi] && tbl[zi].hp === 36 && tbl[zi].speed === 2.1 && tbl[bi] && tbl[bi].speed === 6.4,
  'таблица монстров: зомби hp ' + tbl[zi].hp + ' / скорость ' + tbl[zi].speed + ', мышь hp ' + tbl[bi].hp +
  ' / скорость ' + tbl[bi].speed + ' (из MONSTERS «Ролевой»)');
let spdOk = 0;
for (const e of mons) if (e.spd === k.mon.defOf(e).speed && e.mhp === k.mon.defOf(e).hp) spdOk++;
ok(spdOk === mons.length, 'у всех ' + mons.length + ' монстров HP и скорость взяты из таблицы по типу сущности');

/* ---------- 2. Игроков нет: все монстры dormant, движения нет ---------- */
console.log('--- 2. Игроков нет (3 с): LOD и dormant ---');
run(k, 60);
const st1 = k.stats();
let homeOk = 0;
for (const e of mons) if (e.x === e.homeX && e.y === e.homeY) homeOk++;
ok(st1.monActive === 0 && st1.monSim === 0 && st1.monDorm === st1.monN,
  'без игроков все монстры dormant: active ' + st1.monActive + ', simulated ' + st1.monSim + ', dormant ' + st1.monDorm);
ok(st1.monMoves === 0 && homeOk === mons.length, 'dormant не двигаются: шагов ' + st1.monMoves + ', на спавн-точке ' +
  homeOk + ' из ' + mons.length);

/* ---------- 3. Dormant: респавн у спавн-точки по таймеру ---------- */
console.log('--- 3. Dormant: убитый монстр встаёт у спавн-точки по таймеру ---');
const m0 = mons[0];
m0.x = m0.homeX + 7; m0.y = m0.homeY;                 // как будто ушёл за игроком
k.mon.kill(m0, 1);
run(k, 25);                                            // 1,25 с
const st3 = k.stats();
ok(!m0.dead && st3.monResp === 1 && Math.abs(m0.x - m0.homeX) < 0.001 && m0.hp === 100,
  'респавн: монстр ' + m0.id + ' встал у спавн-точки (' + m0.x.toFixed(1) + ', ' + m0.y.toFixed(1) + '), hp ' + m0.hp +
  ', респавнов ' + st3.monResp);

/* ---------- 4. Active: игрок в окне AOI → агр и сближение (цель раз в 1 с) ---------- */
console.log('--- 4. Active: игрок рядом — агр, сближение, dead reckoning ---');
function probeSpot(e, d) {
  for (let r = d; r <= d + 8; r++) for (let a = 0; a < 24; a++) {
    const ang = a * Math.PI / 12, x = Math.round(e.homeX + Math.cos(ang) * r), y = Math.round(e.homeY + Math.sin(ang) * r);
    if (k.walkAt(x, y) && k.walkAt(x + 1, y) && k.walkAt(x - 1, y) && k.walkAt(x, y + 1) && k.walkAt(x, y - 1)) return { x: x, y: y };
  }
  return null;
}
let mA = null, sA = null;
for (const e of mons) {
  if (k.mon.defOf(e).kind !== 'melee') continue;
  const p = probeSpot(e, 9);
  if (p) { mA = e; sA = p; break; }
}
const probeA = k.join({ id: 'probeA', name: 'Проба-А', cls: 'warrior', x: sA.x, y: sA.y, send: function () {}, close: function () {} });
const pe = probeA.player.ent;
const distA0 = Math.hypot(mA.x - pe.x, mA.y - pe.y);
run(k, 60);                                            // 3 с
const distA1 = Math.hypot(mA.x - pe.x, mA.y - pe.y);
const st4 = k.stats();
ok(mA.lod === 2 && mA.aggro === 1 && st4.monActive >= 1, 'монстр активен и взял цель: lod ' + mA.lod + ', агр ' + mA.aggro +
  ', active ' + st4.monActive + ', target repick ' + st4.monRepick);
ok(distA1 < distA0 - 1, 'монстр сближается с игроком: ' + distA0.toFixed(1) + ' → ' + distA1.toFixed(1) + ' тайла (шагов ' +
  st4.monMoves + ', пересчётов цели ' + st4.monRepick + ', застреваний ' + k.mon.stats().stuck + ')');
probeA.onClose();
run(k, 60);                                            // игрок ушёл — LOD снова dormant, монстр возвращён на спавн-точку
const st4b = k.stats();
ok(st4b.monActive === 0 && mA.lod === 0 && Math.abs(mA.x - mA.homeX) < 0.001 && st4b.monDorm === st4b.monN,
  'игрок ушёл: все снова dormant (' + st4b.monDorm + '), монстр на спавн-точке (' + mA.x.toFixed(1) + ', ' + mA.y.toFixed(1) + ')');
const movesA = st4b.monMoves;
run(k, 40);
ok(k.stats().monMoves === movesA, 'в dormant шагов нет: ' + k.stats().monMoves + ' = ' + movesA);

/* ---------- 5. Simulated: игрок в 5 чанках (вне AOI) — блуждание у спавн-точки на 2 Гц ---------- */
console.log('--- 5. Simulated: игрок в 5 чанках (вне AOI) — 2 Гц, блуждание у спавн-точки ---');
const noop = function () {};
function probeFar(e, chunks) {
  const d = chunks * 32;
  for (let sgn = 1; sgn >= -1; sgn -= 2) for (let dy = -12; dy <= 12; dy += 4) {
    const x = Math.round(e.homeX) + sgn * d, y = Math.round(e.homeY) + dy;
    if (k.walkAt(x, y) && k.walkAt(x + 1, y) && k.walkAt(x - 1, y) && k.walkAt(x, y + 1) && k.walkAt(x, y - 1)) return { x: x, y: y };
  }
  return null;
}
let mS = null, lodS = -1, movedS = 0, chS = 0, simN = 0;
for (let n = 0; n < 10 && !mS; n++) {
  const e = mons[(n * 17 + 3) % mons.length];
  if (k.mon.defOf(e).speed < 2) continue;
  const p = probeFar(e, 5);
  if (!p) continue;
  const pr = k.join({ id: 'probeS' + n, name: 'Проба-С', cls: 'mage', x: p.x, y: p.y, send: noop, close: noop });
  const x0 = e.x, y0 = e.y, off0 = Math.max(Math.abs(x0 - e.homeX), Math.abs(y0 - e.homeY));
  run(k, 45);
  const stS = k.stats();
  const d = Math.hypot(e.x - x0, e.y - y0);
  chS = Math.max(Math.abs((Math.floor(pr.player.ent.x) >> 5) - (Math.floor(e.x) >> 5)),
    Math.abs((Math.floor(pr.player.ent.y) >> 5) - (Math.floor(e.y) >> 5)));
  if (e.lod === 1 && d > 0.05 && off0 < 1) { mS = e; lodS = e.lod; movedS = d; simN = stS.monSim; }
  pr.onClose();
  run(k, 25);
}
if (mS) ok(lodS === 1 && simN >= 1 && movedS > 0.05, 'монстр в ' + chS + ' чанках от игрока — simulated (LOD ' + lodS +
  '), сдвинулся на ' + movedS.toFixed(2) + ' тайла за 2 с (2 Гц), simulated-монстров ' + simN);
else ok(false, 'не нашли монстра в simulated-зоне для проверки');

/* ---------- 6. Нагрузка: 150 ботов + монстры с ИИ, 30 с (600 тиков 20 Гц — окно как в M6) ---------- */
const NB = 150, SEC = 30, CLS = ['warrior', 'archer', 'mage', 'cleric'];
console.log('--- 6. Нагрузка: 150 ботов + монстры на ИИ, ' + SEC + ' с (' + SEC * K.K_TICK + ' тиков) ---');
const spots = BOT.botSpots(k.map, k.walkAt, NB, false), bots = [];
for (let i = 0; i < NB; i++) {
  const s = spots[i];
  bots.push(BOT.botCreate(k, { id: 'ai' + (i + 1), name: 'ИИ-' + (i + 1), cls: CLS[i % 4], x: s.x, y: s.y, r: s.r, ang: s.ang }));
}
const monBefore = Object.assign({}, k.mon.stats());
const t1 = hr();
run(k, SEC * K.K_TICK);
const wall = hr() - t1;
const st6 = k.stats();
let sum = 0, sumNC = 0, worstNC = 0, bad = 0, syncN = 0, maxErr = 0, movedMin = 1e9;
for (const b of bots) {
  const bps = b.bytesIn / SEC, nc = (b.bytesIn - b.byT[0x15]) / SEC;
  sum += bps; sumNC += nc;
  if (nc > worstNC) worstNC = nc;
  bad += b.sync.bad; syncN += b.sync.n;
  if (b.sync.maxErr > maxErr) maxErr = b.sync.maxErr;
  if (b.moved < movedMin) movedMin = b.moved;
}
const avg = sum / NB;
console.log('  трафик на бота: средний ' + Math.round(avg) + ' Б/с (без чанков ' + Math.round(sumNC / NB) + '), худший без чанков ' +
  Math.round(worstNC) + ' Б/с; AOI ' + st6.aoiAvg.toFixed(1) + ' сущностей, сущностей в мире ' + st6.ents);
console.log('  шард: тик ' + st6.tickAvg.toFixed(2) + ' мс (p95 ' + st6.tickP95.toFixed(2) + ', макс ' + st6.tickMax.toFixed(2) +
  '), стена ' + wall.toFixed(0) + ' мс; монстры: active ' + st6.monActive + ', simulated ' + st6.monSim + ', dormant ' +
  st6.monDorm + ', шагов ' + st6.monMoves + ', пересчётов цели ' + st6.monRepick + '; стоп-кран gov=' + st6.gov + ' (LOD ' +
  st6.lod.join('/') + ', лимит ' + st6.maxEnt + '), heapUsed ' + st6.heapMB + ' МБ');
ok(st6.tickAvg <= 8 && st6.tickP95 <= 8, 'тик ≤ 8 мс с монстрами на ИИ: средний ' + st6.tickAvg.toFixed(2) + ' мс, p95 ' +
  st6.tickP95.toFixed(2) + ' мс, максимум ' + st6.tickMax.toFixed(2) + ' мс');
ok(avg <= 1228.8 && worstNC <= K.K_GOV_BPS, 'трафик ≤ 1,2 КБ/с на бота: средний ' + Math.round(avg) + ' Б/с, худший без чанков ' +
  Math.round(worstNC) + ' Б/с (порог стоп-крана ' + K.K_GOV_BPS + ')');
ok(bad === 0 && syncN >= NB * 2, '0 рассинхронов ботов при монстрах на ИИ: сверок ' + syncN + ', макс. расхождение ' +
  maxErr.toFixed(3) + ' тайла');
ok(movedMin > 0 && st6.badPkts === 0 && st6.aoiAvg <= st6.maxEnt, 'боты идут (минимум ' + movedMin +
  ' тиков с движением), битых пакетов ' + st6.badPkts + ', AOI ' + st6.aoiAvg.toFixed(1) + ' ≤ ' + st6.maxEnt);
ok(st6.monActive > 0 && st6.monMoves > monBefore.moves && st6.monRepick > monBefore.repick && st6.monN === st0.monN,
  'монстры живут своей жизнью: active ' + st6.monActive + ', шагов +' + (st6.monMoves - monBefore.moves) +
  ', пересчётов цели +' + (st6.monRepick - monBefore.repick) + ', монстров ' + st6.monN + ' (как на старте)');
ok(st6.monActive + st6.monSim + st6.monDorm === st6.monN, 'LOD сходится: ' + st6.monActive + ' active + ' + st6.monSim +
  ' simulated + ' + st6.monDorm + ' dormant = ' + st6.monN);
for (const b of bots) BOT.botStop(b);

console.log('----------------------------------------');
console.log(failed ? ('ПРОВАЛЕНО: ' + failed) : 'Все проверки ИИ монстров шарда ММО пройдены.');
process.exit(failed ? 1 : 0);
