/* ===================== НАГРУЗОЧНЫЙ ПРОГОН БОТОВ ММО (server/botrun.js) ===================== */
// node server/botrun.js --bots=150 --sec=30 [--url=ws://host:8088] [--map=war|level2] [--cluster]
// Без --url  — in-process: шард поднимается в этом же процессе, тики идут синхронно (быстро и точно, 0 рассинхронов).
// С --url    — настоящие WebSocket-клиенты к внешнему шарду (`node server/server.js`), темп реального времени,
//              трафик как в сети, RTT по эху seq; метрики тика берутся из /status шарда.
// --cluster  — все боты плотной толпой у старта (проверка стоп-кранов шарда: LOD 8/4/2 + лимит 32).
// Вывод: байт/с на бота (вх./исх.), пакеты/с, тик (средний/p95/макс), сущности/AOI, спавны/деспавны,
// рассинхроны (в сети — подтяжки), RTT, heapUsed. Код возврата 1 — критерии вехи M6 не выполнены.
'use strict';
const K = require('./kingdom.js');
const BOT = require('./bot.js');
const rpgMap = require('./rpg-map.js');

const argv = {};
process.argv.slice(2).forEach(function (a) {
  const m = /^--([a-z0-9]+)(?:=(.*))?$/i.exec(a);
  if (m) argv[m[1].toLowerCase()] = m[2] == null ? '1' : m[2];
});
const NB = Math.max(1, +(argv.bots || 150));
const SEC = Math.max(1, +(argv.sec || 30));
const MAP = argv.map || 'war';
const WURL = argv.url || '';
const CLUSTER = !!argv.cluster;
const CLS = ['warrior', 'archer', 'mage', 'cleric'];
const hr = function () { return Number(process.hrtime.bigint()) / 1e6; };
let failed = 0;
function ok(cond, msg) {
  if (cond) console.log('  [OK]   ' + msg);
  else { console.log('  [FAIL] ' + msg); failed++; }
}


// Точки старта ботов и проходимость карты — общие с тестом нагрузки (server/bot.js: botSpots, botWalkOf)

// ---- отчёт по ботам: 3 самых тяжёлых и 3 самых лёгких строки + агрегаты ----
function botTable(bots, sim) {
  const rows = bots.map(function (b) {
    return { b: b, bps: b.bytesIn / sim, out: b.bytesOut / sim, pps: b.pktIn / sim };
  }).sort(function (a, c) { return c.bps - a.bps; });
  let sum = 0, min = 1e9, sumNC = 0, worstNC = 0;
  for (let i = 0; i < rows.length; i++) {
    const b0 = rows[i].b, nc = (b0.bytesIn - b0.byT[0x15]) / sim;
    sum += rows[i].bps; if (rows[i].bps < min) min = rows[i].bps;
    sumNC += nc; if (nc > worstNC) worstNC = nc;
  }
  const pick = rows.length <= 6 ? rows : rows.slice(0, 3).concat(rows.slice(rows.length - 3));
  console.log('  бот         Б/с вх  Б/с исх пк/с | спавн десп  дельт чанк  подтв | других  прошёл');
  for (let i = 0; i < pick.length; i++) {
    const r = pick[i], b = r.b;
    console.log('  ' + b.id.padEnd(11) + String(Math.round(r.bps)).padStart(6) + String(Math.round(r.out)).padStart(7) +
      String(r.pps.toFixed(1)).padStart(5) + '  | ' + String(b.saw.spawn).padStart(4) + ' ' + String(b.saw.despawn).padStart(4) + ' ' +
      String(b.saw.delta).padStart(5) + ' ' + String(b.saw.chunk).padStart(4) + ' ' + String(b.saw.self).padStart(5) + '  | ' +
      String(b.others.size).padStart(4) + ' ' + String(b.moved).padStart(7));
  }
  if (rows.length) {
    const w = rows[0].b, r = function (t) { return Math.round(w.byT[t] / sim); };
    console.log('  худший ' + w.id + ': дельты 0x11 ' + r(0x11) + ' Б/с, спавн 0x12 ' + r(0x12) + ', деспавн 0x13 ' + r(0x13) +
      ', чанки 0x15 ' + r(0x15) + ', своё 0x10 ' + r(0x10) + ' (сущностей в AOI ' + w.others.size + ')');
  }
  return { worst: rows.length ? rows[0].bps : 0, avg: rows.length ? sum / rows.length : 0, min: rows.length ? min : 0,
    avgNC: rows.length ? sumNC / rows.length : 0, worstNC: worstNC, rows: rows };
}

// ---- in-process: шард в этом же процессе, тики синхронно ----
function runInProcess() {
  console.log('=== M6. Нагрузочный прогон: ' + NB + ' ботов, ' + SEC + ' с (' + SEC * K.K_TICK + ' тиков), карта ' + MAP +
    (CLUSTER ? ', плотная толпа (стоп-краны)' : ', боты по карте') + ' ===');
  const k = K.kingdomCreate({ map: MAP });
  const st0 = k.stats();
  console.log('  шард: карта ' + st0.W + 'x' + st0.H + ', сущностей на старте ' + st0.ents + ', загрузка ' + k.map.loadMs + ' мс');
  const spots = BOT.botSpots(k.map, k.walkAt, NB, CLUSTER);
  const bots = [];
  for (let i = 0; i < NB; i++) {
    const s = spots[i];
    bots.push(BOT.botCreate(k, { id: 'bot' + (i + 1), name: 'Бот-' + (i + 1), cls: CLS[i % 4], x: s.x, y: s.y, r: s.r, ang: s.ang }));
  }
  const ticks = SEC * K.K_TICK;
  const t1 = hr();
  for (let i = 0; i < ticks; i++) k.step();
  const wall = hr() - t1;
  const st = k.stats();
  const tb = botTable(bots, SEC);
  let bad = 0, syncN = 0, maxErr = 0, movedMin = 1e9;
  for (let i = 0; i < bots.length; i++) {
    bad += bots[i].sync.bad; syncN += bots[i].sync.n;
    if (bots[i].sync.maxErr > maxErr) maxErr = bots[i].sync.maxErr;
    if (bots[i].moved < movedMin) movedMin = bots[i].moved;
  }
  console.log('  трафик на бота: средний ' + Math.round(tb.avg) + ' Б/с, максимум ' + Math.round(tb.worst) + ' Б/с; ' +
    'вход клиент→сервер ' + Math.round(st.bytesIn / SEC / NB) + ' Б/с; AOI ' + st.aoiAvg.toFixed(1) + ' сущностей');
  console.log('  шард: тик ' + st.tickAvg.toFixed(2) + ' мс (p95 ' + st.tickP95.toFixed(2) + ', макс ' + st.tickMax.toFixed(2) +
    '), стена ' + wall.toFixed(0) + ' мс на ' + ticks + ' тиков (' + (wall / ticks).toFixed(3) + ' мс/тик); ' +
    'спавнов ' + st.spawns + ', деспавнов ' + st.despawns + '; heapUsed ' + st.heapMB + ' МБ');
  console.log('--- критерии M6 ---');
  ok(tb.avgNC <= 1228.8, 'средний трафик без статики чанков ≤ 1,2 КБ/с на бота: ' + Math.round(tb.avgNC) + ' Б/с' +
    (CLUSTER ? '' : '; со статикой чанков ' + Math.round(tb.avg) + ' Б/с'));
  ok(tb.worstNC <= K.K_GOV_BPS, 'худший бот без статики чанков ≤ порога стоп-крана 1,5 КБ/с: ' + Math.round(tb.worstNC) + ' Б/с');
  if (!CLUSTER) ok(tb.avg <= 1228.8, 'полный средний трафик (со статикой чанков) ≤ 1,2 КБ/с на бота: ' +
    Math.round(tb.avg) + ' Б/с (' + (tb.avg / 1024).toFixed(2) + ' КБ/с)');
  ok(st.tickAvg <= 8 && st.tickP95 <= 8, 'тик ≤ 8 мс: средний ' + st.tickAvg.toFixed(2) + ' мс, p95 ' + st.tickP95.toFixed(2) +
    ' мс, максимум ' + st.tickMax.toFixed(2) + ' мс');
  ok(bad === 0 && syncN >= NB * 2, '0 рассинхронов: сверок ' + syncN + ', макс. расхождение ' + maxErr.toFixed(3) + ' тайла');
  ok(movedMin > 0 && st.badPkts === 0, 'все боты идут (минимум тиков с движением ' + movedMin + '), битых пакетов ' + st.badPkts);
  console.log('  стоп-кран: gov=' + st.gov + ', LOD ' + st.lod.join('/') + ' тиков, лимит AOI ' + st.maxEnt +
    ', худший клиент в окне 1 с: ' + Math.round(st.govBps) + ' Б/с (порог ' + K.K_GOV_BPS + ')');
  if (CLUSTER) {
    ok(st.gov === 1 && st.lod[0] === K.K_LOD_LIGHT[0] && st.maxEnt === K.K_MAX_ENT_LIGHT,
      'плотная толпа включила облегчённый режим стоп-крана: gov=' + st.gov + ', LOD ' + st.lod.join('/') + ' тиков (≈8/4/2 Гц), лимит AOI ' +
      st.maxEnt);
  }
  for (let i = 0; i < bots.length; i++) BOT.botStop(bots[i]);
  return failed;
}

// ---- сетевой режим: настоящие WebSocket-клиенты к внешнему шарду ----
function statusOf(url) {
  return new Promise(function (resolve) {
    let u;
    try { u = new URL(url.replace(/^ws/, 'http')); } catch (e) { resolve(null); return; }
    u.pathname = '/status'; u.search = '';
    const mod = u.protocol === 'https:' ? require('https') : require('http');   // внешний шард за туннелем — wss/https
    const req = mod.get(u, function (res) {
      let s = '';
      res.on('data', function (c) { s += c; });
      res.on('end', function () { let o = null; try { o = JSON.parse(s); } catch (e) { o = null; } resolve(o); });
    });
    req.on('error', function () { resolve(null); });
    req.setTimeout(2000, function () { req.destroy(); resolve(null); });
  });
}
function runNet() {
  const M = rpgMap.rpgMapLoad(MAP);
  const walkAt = BOT.botWalkOf(M);
  console.log('=== M6. Сетевой прогон: ' + NB + ' ботов по WebSocket → ' + WURL + ', ' + SEC + ' с ===');
  const spots = BOT.botSpots(M, walkAt, NB, CLUSTER);
  const bots = [];
  for (let i = 0; i < NB; i++) {
    const s = spots[i];
    try {
      bots.push(BOT.botNetCreate({ url: WURL, map: M, id: 'nbot' + (i + 1), name: 'НБот-' + (i + 1), cls: CLS[i % 4],
        x: s.x, y: s.y, r: s.r, ang: s.ang }));
    } catch (e) { console.log('  бот не создан: ' + e.message); break; }
  }
  return new Promise(function (resolve) {
    setTimeout(async function () {
      const tb = botTable(bots, SEC);
      let bad = 0, snap = 0, syncN = 0, maxErr = 0, errs = 0, pn = 0, psum = 0, pmax = 0, outSum = 0;
      for (let i = 0; i < bots.length; i++) {
        const b = bots[i];
        bad += b.sync.bad; snap += b.sync.snap; syncN += b.sync.n; errs += b.err;
        if (b.sync.maxErr > maxErr) maxErr = b.sync.maxErr;
        pn += b.ping.n; psum += b.ping.sum; if (b.ping.max > pmax) pmax = b.ping.max;
        outSum += b.bytesOut;
      }
      const st = await statusOf(WURL);
      console.log('  трафик на бота: сервер→клиент средний ' + Math.round(tb.avg) + ' Б/с (без статики чанков ' +
        Math.round(tb.avgNC) + '), максимум ' + Math.round(tb.worst) + ' Б/с (без чанков ' + Math.round(tb.worstNC) +
        '); клиент→сервер ' + Math.round(outSum / SEC / Math.max(1, bots.length)) + ' Б/с; RTT до тика ' +
        (pn ? (psum / pn).toFixed(0) : '—') + ' мс (макс ' + (pn ? pmax : '—') + '), замеров ' + pn);
      if (st) console.log('  шард (/status): игроков ' + st.players + ', сущностей ' + st.ents + ', тик ' + st.tickAvg.toFixed(2) +
        ' мс (p95 ' + st.tickP95.toFixed(2) + ', макс ' + st.tickMax.toFixed(2) + '), стоп-кран gov=' + st.gov +
        ', трафик на бота ' + Math.round(st.bpsBot) + ' Б/с, heapUsed ' + st.heapMB + ' МБ');
      else console.log('  шард (/status) не ответил');
      console.log('--- критерии M6 (сеть) ---');
      ok(errs === 0 && bots.length === NB, 'подключено ботов ' + bots.length + ' из ' + NB + ', ошибок сокетов ' + errs);
      ok(tb.avgNC <= 1228.8, 'средний трафик без статики чанков ≤ 1,2 КБ/с на бота: ' + Math.round(tb.avgNC) +
        ' Б/с (со статикой ' + Math.round(tb.avg) + ' Б/с)');
      ok(tb.worstNC <= K.K_GOV_BPS, 'худший бот без статики чанков ≤ порога стоп-крана 1,5 КБ/с: ' + Math.round(tb.worstNC) + ' Б/с');
      ok(bad === 0, 'рассинхронов нет: сверок ' + syncN + ', макс. расхождение ' + maxErr.toFixed(3) + ' тайла, подтяжек ' + snap);
      if (st) ok(st.tickAvg <= 8 && st.tickP95 <= 8, 'тик шарда ≤ 8 мс: средний ' + st.tickAvg.toFixed(2) + ' мс, p95 ' +
        st.tickP95.toFixed(2) + ' мс');
      for (let i = 0; i < bots.length; i++) BOT.botStop(bots[i]);
      setTimeout(function () { resolve(failed); }, 300);
    }, SEC * 1000);
  });
}

if (WURL) {
  runNet().then(function (f) {
    console.log('----------------------------------------');
    console.log(f ? ('ПРОВАЛЕНО: ' + f) : 'Критерии M6 (сеть) выполнены.');
    process.exit(f ? 1 : 0);
  });
} else {
  const f = runInProcess();
  console.log('----------------------------------------');
  console.log(f ? ('ПРОВАЛЕНО: ' + f) : 'Критерии M6 выполнены.');
  process.exit(f ? 1 : 0);
}
