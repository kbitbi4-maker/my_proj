/*
 * Нагрузочная проверка шарда ММО (веха M6): 150 ботов-клиентов, 30 с игры (600 тиков 20 Гц), карта войны.
 * Критерии: средний трафик ≤ 1,2 КБ/с на бота (со статикой чанков), худший клиент без статики чанков
 * ≤ 1,5 КБ/с (порог стоп-крана), тик ≤ 8 мс (средний и p95), 0 рассинхронов, все боты идут.
 * Стоп-краны: плотная толпа 150 ботов включает облегчённый режим (LOD 3/5/10 тиков + лимит AOI 32),
 * после ухода игроков шард возвращается к обычному режиму (LOD 2/5/12, лимит 48).
 * Запуск:  node test/server-load.js
 */
'use strict';
const K = require('../server/kingdom.js');
const BOT = require('../server/bot.js');

let failed = 0;
function ok(cond, msg) {
  if (cond) console.log('  [OK]   ' + msg);
  else { console.log('  [FAIL] ' + msg); failed++; }
}
const hr = () => Number(process.hrtime.bigint()) / 1e6;
const NB = 150, SEC = 30, CLS = ['warrior', 'archer', 'mage', 'cleric'];

console.log('=== M6. Нагрузка: ' + NB + ' ботов, ' + SEC + ' с игры (' + SEC * K.K_TICK + ' тиков 20 Гц) ===');
const t0 = hr();
const k = K.kingdomCreate({ map: 'war' });
const st0 = k.stats();
console.log('  шард: карта ' + st0.W + 'x' + st0.H + ' (' + st0.chunks + ' чанков), сущностей на старте ' + st0.ents +
  ', загрузка ' + (hr() - t0).toFixed(0) + ' мс');

function makeBots(cluster, tag) {
  const spots = BOT.botSpots(k.map, k.walkAt, NB, cluster), bots = [];
  for (let i = 0; i < NB; i++) {
    const s = spots[i];
    bots.push(BOT.botCreate(k, { id: tag + (i + 1), name: 'Нагр-' + (i + 1), cls: CLS[i % 4], x: s.x, y: s.y, r: s.r, ang: s.ang }));
  }
  return bots;
}
function sumUp(bots, sec) {
  let sum = 0, worst = 0, sumNC = 0, worstNC = 0, bad = 0, syncN = 0, maxErr = 0, movedMin = 1e9;
  for (let i = 0; i < bots.length; i++) {
    const b = bots[i], bps = b.bytesIn / sec, nc = (b.bytesIn - b.byT[0x15]) / sec;
    sum += bps; sumNC += nc;
    if (bps > worst) worst = bps;
    if (nc > worstNC) worstNC = nc;
    bad += b.sync.bad; syncN += b.sync.n;
    if (b.sync.maxErr > maxErr) maxErr = b.sync.maxErr;
    if (b.moved < movedMin) movedMin = b.moved;
  }
  return { avg: sum / bots.length, worst: worst, avgNC: sumNC / bots.length, worstNC: worstNC,
    bad: bad, syncN: syncN, maxErr: maxErr, movedMin: movedMin };
}

/* ---------- 1. 150 ботов равномерно по карте (как разбредшиеся игроки) ---------- */
console.log('--- 1. 150 ботов по карте, ' + SEC + ' с ---');
const bots = makeBots(false, 'lb');
const t1 = hr();
for (let i = 0; i < SEC * K.K_TICK; i++) k.step();
const wall = hr() - t1;
const st = k.stats();
const tb = sumUp(bots, SEC);
console.log('  трафик на бота: средний ' + Math.round(tb.avg) + ' Б/с (без чанков ' + Math.round(tb.avgNC) + '), худший ' +
  Math.round(tb.worst) + ' Б/с (без чанков ' + Math.round(tb.worstNC) + '); вход ' +
  Math.round(st.bytesIn / SEC / NB) + ' Б/с; AOI ' + st.aoiAvg.toFixed(1) + ' сущностей, сущностей в мире ' + st.ents);
console.log('  шард: тик ' + st.tickAvg.toFixed(2) + ' мс (p95 ' + st.tickP95.toFixed(2) + ', макс ' + st.tickMax.toFixed(2) +
  '), стена ' + wall.toFixed(0) + ' мс; спавнов ' + st.spawns + ', деспавнов ' + st.despawns + '; стоп-кран gov=' + st.gov +
  ' (LOD ' + st.lod.join('/') + ', лимит ' + st.maxEnt + '), heapUsed ' + st.heapMB + ' МБ');
ok(tb.avg <= 1228.8, 'средний трафик ≤ 1,2 КБ/с на бота: ' + Math.round(tb.avg) + ' Б/с (' + (tb.avg / 1024).toFixed(2) + ' КБ/с)');
ok(tb.worstNC <= K.K_GOV_BPS, 'худший бот без статики чанков ≤ 1,5 КБ/с (порог стоп-крана): ' + Math.round(tb.worstNC) + ' Б/с');
ok(st.tickAvg <= 8 && st.tickP95 <= 8, 'тик ≤ 8 мс: средний ' + st.tickAvg.toFixed(2) + ' мс, p95 ' + st.tickP95.toFixed(2) +
  ' мс, максимум ' + st.tickMax.toFixed(2) + ' мс');
ok(tb.bad === 0 && tb.syncN >= NB * 2, '0 рассинхронов: сверок ' + tb.syncN + ', макс. расхождение ' +
  tb.maxErr.toFixed(3) + ' тайла');
ok(tb.movedMin > 0 && st.badPkts === 0, 'все боты идут (минимум тиков с движением ' + tb.movedMin + '), битых пакетов ' +
  st.badPkts + ', heapUsed ' + st.heapMB + ' МБ');
ok(st.aoiAvg >= 20 && st.aoiAvg <= K.K_MAX_ENT, 'AOI в пределах лимита: в среднем ' + st.aoiAvg.toFixed(1) + ' из ' + st.maxEnt +
  ' сущностей (лимит соблюдён)');
for (const b of bots) BOT.botStop(b);
k.step();

/* ---------- 2. Стоп-краны: плотная толпа 150 ботов у старта (15 с) ---------- */
console.log('--- 2. Стоп-краны: 150 ботов плотной толпой у старта, 15 с ---');
const SEC2 = 15;
const cbots = makeBots(true, 'lc');
for (let i = 0; i < SEC2 * K.K_TICK; i++) k.step();
const st2 = k.stats();
const tc = sumUp(cbots, SEC2);
console.log('  трафик на бота: средний ' + Math.round(tc.avg) + ' Б/с (без чанков ' + Math.round(tc.avgNC) +
  '), худший без чанков ' + Math.round(tc.worstNC) + ' Б/с; AOI ' + st2.aoiAvg.toFixed(1) + ' сущностей, тик ' +
  st2.tickAvg.toFixed(2) + ' мс (p95 ' + st2.tickP95.toFixed(2) + '), стоп-кран gov=' + st2.gov + ': LOD ' +
  st2.lod.join('/') + ' тиков, лимит AOI ' + st2.maxEnt + ', худший клиент в окне 1 с ' + Math.round(st2.govBps) + ' Б/с');
ok(st2.gov === 1 && st2.lod[0] === K.K_LOD_LIGHT[0] && st2.maxEnt === K.K_MAX_ENT_LIGHT,
  'толпа включила облегчённый режим: gov=1, LOD ' + st2.lod.join('/') + ' (≈8/4/2 Гц), лимит AOI ' + st2.maxEnt);
ok(st2.aoiAvg <= K.K_MAX_ENT_LIGHT, 'лимит AOI соблюдён: в среднем ' + st2.aoiAvg.toFixed(1) + ' ≤ ' + st2.maxEnt);
ok(tc.worstNC <= K.K_GOV_BPS, 'в облегчённом режиме худший бот без чанков ≤ 1,5 КБ/с: ' + Math.round(tc.worstNC) + ' Б/с');
ok(tc.avgNC <= 1228.8 && st2.tickAvg <= 8 && st2.tickP95 <= 8, 'толпа: средний трафик без чанков ' +
  Math.round(tc.avgNC) + ' Б/с ≤ 1,2 КБ/с, тик ' + st2.tickAvg.toFixed(2) + ' мс ≤ 8');
ok(tc.bad === 0, 'толпа: 0 рассинхронов (сверок ' + tc.syncN + ', макс. расхождение ' + tc.maxErr.toFixed(3) + ' тайла)');
for (const b of cbots) BOT.botStop(b);

/* ---------- 3. Возврат к обычному режиму после ухода игроков ---------- */
console.log('--- 3. Возврат стоп-крана: игроков нет, 3 с ---');
for (let i = 0; i < 3 * K.K_TICK; i++) k.step();
const st3 = k.stats();
ok(st3.players === 0 && st3.gov === 0 && st3.lod[0] === K.K_LOD[0] && st3.maxEnt === K.K_MAX_ENT,
  'после ухода всех: игроков ' + st3.players + ', gov=' + st3.gov + ', LOD ' + st3.lod.join('/') + ' тиков, лимит AOI ' +
  st3.maxEnt + ', сущностей ' + st3.ents);
ok(st3.ents === st0.ents, 'сущности вернулись к монстрам карты: ' + st3.ents + ' (на старте ' + st0.ents + ')');

console.log('----------------------------------------');
console.log(failed ? ('ПРОВАЛЕНО: ' + failed) : 'Все проверки нагрузки шарда ММО пройдены.');
process.exit(failed ? 1 : 0);
