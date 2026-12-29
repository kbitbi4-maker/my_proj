/*
 * Проверка сервера ММО (веха M5): шард-королевство (server/) с 10 ботами-клиентами в процессе,
 * 0 рассинхронов (позиция бота = позиция на сервере), AOI/спавны/деспавны, чанки статики 0x15, LOD дельт 0x11,
 * своё подтверждение 0x10, хранилище героев (node:sqlite / JSON), живой WebSocket-клиент (RFC 6455).
 * Запуск:  node test/server-check.js
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const K = require('../server/kingdom.js');
const BOT = require('../server/bot.js');
const STORE = require('../server/store.js');
const WS = require('../server/ws.js');
const MMOD = require('../common/mmod-bin.js');

let failed = 0;
function ok(cond, msg) {
  if (cond) console.log('  [OK]   ' + msg);
  else { console.log('  [FAIL] ' + msg); failed++; }
}
const hr = () => Number(process.hrtime.bigint()) / 1e6;

console.log('=== M5. Шард-королевство ММО (server/): 10 ботов, AOI, LOD, чанки, хранилище ===');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mmo-shard-'));
const store = STORE.storeOpen(path.join(tmp, 'mmo.db'));
const t0 = hr();
const k = K.kingdomCreate({ map: 'war', store: store });
const st0 = k.stats();
ok(st0.W === 512 && st0.H === 512 && st0.chunks === 256, 'карта войны 512×512 из 256 чанков 32×32 (загрузка ' +
  (hr() - t0).toFixed(0) + ' мс, хранилище ' + store.kind + ')');
ok(st0.ents >= 40, 'спящие монстры карты в сущностях шарда: ' + st0.ents);

/* ---------- 1. 10 ботов-клиентов: 75 с игры (1500 тиков по 20 Гц) ---------- */
const NB = 10, TICKS = 1500, SIM = TICKS / K.K_TICK;
const CLS = ['warrior', 'archer', 'mage', 'cleric'];
const bots = [];
for (let i = 0; i < NB; i++) {
  const south = i >= 7;                       // 3 бота — у спавнов войск Торгарда (проверка монстров в AOI)
  bots.push(BOT.botCreate(k, south ? {
    id: 'bot' + (i + 1), name: 'Бот-' + (i + 1), cls: CLS[i % 4],
    x: 313 + (i - 7) * 2, y: 350, r: 5 + (i - 7) * 2, ang: i * 0.8
  } : {
    id: 'bot' + (i + 1), name: 'Бот-' + (i + 1), cls: CLS[i % 4],
    x: 334 + (i % 3) * 2, y: 140 + Math.floor(i / 3) * 2,
    r: i < 5 ? 4 + i : 13 + i, ang: i * 0.7        // 5 и 6 — круги с переходом через границы чанков
  }));
}
console.log('--- 1. 10 ботов, ' + SIM.toFixed(0) + ' с игры (тик 20 Гц) ---');
const t1 = hr();
for (let i = 0; i < TICKS; i++) k.step();
const wall = hr() - t1;
const st = k.stats();
console.log('  бот        Б/с  вх.  пк/с | спавн десп  дельт чанк  подтв | других  прошёл');
let worst = 0, bad = 0, maxErr = 0, syncN = 0, spawnMin = 1e9, chunkMin = 1e9;
for (const b of bots) {
  const bps = b.bytesIn / SIM;
  if (bps > worst) worst = bps;
  bad += b.sync.bad; syncN += b.sync.n;
  if (b.sync.maxErr > maxErr) maxErr = b.sync.maxErr;
  if (b.saw.spawn < spawnMin) spawnMin = b.saw.spawn;
  if (b.saw.chunk < chunkMin) chunkMin = b.saw.chunk;
  console.log('  ' + b.id.padEnd(9) + (' ' + bps.toFixed(0)).slice(-5) + ' ' + (b.bytesOut / SIM).toFixed(0).padStart(4) + ' ' +
    (b.pktIn / SIM).toFixed(1).padStart(4) + '  | ' + String(b.saw.spawn).padStart(4) + ' ' + String(b.saw.despawn).padStart(4) + ' ' +
    String(b.saw.delta).padStart(5) + ' ' + String(b.saw.chunk).padStart(4) + ' ' + String(b.saw.self).padStart(5) + '  | ' +
    String(b.others.size).padStart(4) + ' ' + String(b.moved).padStart(7));
}
ok(bad === 0 && syncN >= NB * 2, '0 рассинхронов: сверок с сервером ' + syncN + ', макс. расхождение ' +
  maxErr.toFixed(3) + ' тайла (допуск ' + BOT.BOT_SYNC_TOL + ', квант позиции 0,25)');
ok(worst <= 1228.8, 'трафик сервер→клиент ≤ 1,2 КБ/с на бота: максимум ' + worst.toFixed(0) + ' Б/с (' +
  (worst / 1024).toFixed(2) + ' КБ/с), средний ' + (st.bytesOut / SIM / NB).toFixed(0) + ' Б/с');
ok(st.tickAvg <= 8 && st.tickP95 <= 8, 'тик ≤ 8 мс: средний ' + st.tickAvg.toFixed(3) + ' мс, p95 ' +
  st.tickP95.toFixed(3) + ' мс, максимум ' + st.tickMax.toFixed(3) + ' мс (стена ' + wall.toFixed(0) + ' мс на ' +
  TICKS + ' тиков)');
ok(spawnMin >= 9 && chunkMin >= 9, 'AOI: у каждого бота не меньше 9 чужих сущностей (' + spawnMin + ') и 9 чанков статики (' + chunkMin + ')');
ok(st.badPkts === 0 && st.pktsIn >= NB * 500, 'принято пакетов ввода: ' + st.pktsIn + ', битых: ' + st.badPkts);
let movedMin = 1e9, southSpawns = 0;
for (let i = 0; i < NB; i++) { if (bots[i].moved < movedMin) movedMin = bots[i].moved; if (i >= 7) southSpawns += bots[i].saw.spawn; }
ok(movedMin > 500, 'боты реально идут по кругу: минимум тиков с движением ' + movedMin);
ok(southSpawns > 60, 'у 3 южных ботов в AOI монстры карты (спавнов 0x12: ' + southSpawns + ', лимит ' +
  K.K_MAX_ENT + ' сущностей на клиента)');

/* ---------- 2. Выход и повторный вход: сохранение героя, деспавн у соседей ---------- */
console.log('--- 2. Хранилище героев и деспавн при выходе ---');
const b0 = bots[0], bx = b0.x, by = b0.y, des0 = bots[1].saw.despawn;
BOT.botStop(b0);
k.step(); k.step();
const heroSaved = store.get('bot1');
ok(!!heroSaved && Math.abs(heroSaved.x - bx) < 0.5 && Math.abs(heroSaved.y - by) < 0.5,
  'герой bot1 сохранён (' + store.kind + '): ' + (heroSaved && heroSaved.x) + ', ' + (heroSaved && heroSaved.y) +
  ', класс ' + (heroSaved && heroSaved.cls));
ok(bots[1].saw.despawn > des0, 'сосед получил деспавн 0x13 вышедшего героя');
const back = BOT.botCreate(k, { id: 'bot1', name: 'Бот-1', cls: 'warrior' });
back.home.x = heroSaved.x; back.home.y = heroSaved.y;
k.step(); k.step();
ok(back.ready && Math.abs(back.sx - heroSaved.x) < 0.5 && Math.abs(back.sy - heroSaved.y) < 0.5,
  'повторный вход: герой поднят из хранилища на сохранённой позиции (' + back.sx + ', ' + back.sy + ')');

/* ---------- 3. Все вышли: сущности вернулись к монстрам карты ---------- */
for (const b of bots) BOT.botStop(b);
BOT.botStop(back);
k.step();
const stEnd = k.stats();
ok(stEnd.players === 0 && stEnd.ents === st0.ents, 'после выхода всех: игроков ' + stEnd.players + ', сущностей ' + stEnd.ents +
  ' (монстры карты ' + st0.ents + ')');

/* ---------- 4. WebSocket-транспорт: живой клиент (RFC 6455) ---------- */
console.log('--- 4. WebSocket (свой сервер: handshake + бинарные кадры) ---');
function wsTest(done) {
  const srv = WS.wsListen({
    port: 0, host: '127.0.0.1',
    onConn: function (conn, req, url) {
      const q = url.searchParams;
      const p = k.join({ id: q.get('id') || '', name: q.get('name') || '', cls: q.get('cls') || 'warrior',
        send: conn.send, close: conn.close });
      conn.onData = p.onData; conn.onClose = p.onClose;
    }
  });
  srv.on('error', function (e) { ok(false, 'WebSocket: сервер не поднялся — ' + e.message); done(); });
  srv.on('listening', function () {
    const port = srv.address().port;
    let ws;
    try { ws = new WebSocket('ws://127.0.0.1:' + port + '/ws?id=wsbot&name=%D0%A2%D0%B5%D1%81%D1%82&cls=mage'); }
    catch (e) { ok(false, 'WebSocket: клиент не создан — ' + e.message); srv.close(); done(); return; }
    ws.binaryType = 'arraybuffer';
    const got = { own: 0, spawn: 0, chunk: 0, self: 0, delta: 0, bytes: 0 };
    let finished = false;
    function fin() {
      if (finished) return;
      finished = true;
      try { ws.close(); } catch (e) { /* уже закрыт */ }
      try { srv.close(); } catch (e) { /* уже закрыт */ }
      done();
    }
    ws.onmessage = function (ev) {
      const u8 = new Uint8Array(ev.data);
      got.bytes += u8.length;
      const t = u8[0];
      if (t === 0x12) { got.spawn++; const o = MMOD.mmSpawnUnpack(u8, {}); if (o.flags & 1) got.own = o.id; }
      else if (t === 0x15) got.chunk++;
      else if (t === 0x10) got.self++;
      else if (t === 0x11) got.delta++;
    };
    ws.onerror = function () { ok(false, 'WebSocket: ошибка соединения'); fin(); };
    ws.onopen = function () {
      let n = 0;
      const tm = setInterval(function () {
        k.step();
        if (ws.readyState === 1) { n++; ws.send(Uint8Array.from(MMOD.mmInputPack(8, null, 0, n & 65535))); }
      }, 50);
      setTimeout(function () {
        clearInterval(tm);
        ok(got.own > 0 && got.chunk >= 9 && got.self >= 1,
          'WebSocket: свой спавн id=' + got.own + ', чанков статики ' + got.chunk + ', подтверждений 0x10 ' + got.self +
          ', байт принято ' + got.bytes);
        const pl = k.players().get(1);
        let wsPl = null;
        for (const p of k.players().values()) if (p.cid === 'wsbot') wsPl = p;
        ok(!!wsPl && wsPl.inN >= 10 && wsPl.ent.x > 331.5, 'WebSocket: ввод 0x01 дошёл (пакетов ' + (wsPl ? wsPl.inN : 0) +
          '), герой сдвинулся вправо: x=' + (wsPl ? wsPl.ent.x.toFixed(2) : '—'));
        fin();
      }, 1300);
    };
  });
}

wsTest(function () {
  try { store.close(); } catch (e) { /* уже закрыто */ }
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) { /* временная папка осталась */ }
  console.log('----------------------------------------');
  console.log(failed ? ('ПРОВАЛЕНО: ' + failed) : 'Все проверки сервера ММО пройдены.');
  process.exit(failed ? 1 : 0);
});
