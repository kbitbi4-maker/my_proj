/*
 * Проверка пульта шарда (server/agent.js) — локальный агент для «серверного окна» клиента (mmod/server.html):
 * /agent/info|status (состояние шарда и его /status), POST /agent/start|restart|stop (живой шард server.js с dev),
 * /agent/log (лог консоли шарда), /agent/token, защита (чужой Origin, CORS-префлайт, POST без x-agent).
 * Запуск:  node test/server-agent.js
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const net = require('net');
const AG = require('../server/agent.js');
const MMOD = require('../common/mmod-bin.js');

let failed = 0;
function ok(cond, msg) {
  if (cond) console.log('  [OK]   ' + msg);
  else { console.log('  [FAIL] ' + msg); failed++; }
}
function freePort() {
  return new Promise(function (resolve) {
    const s = net.createServer();
    s.listen(0, '127.0.0.1', function () { const p = s.address().port; s.close(function () { resolve(p); }); });
  });
}
// HTTP-запрос к пульту: o {method, path, body, agent:false (без x-agent), origin}
function req(port, o) {
  return new Promise(function (resolve) {
    const data = o.body != null ? JSON.stringify(o.body) : null;
    const headers = {};
    if (o.agent !== false) headers['x-agent'] = '1';
    if (o.origin) headers['Origin'] = o.origin;
    if (data != null) { headers['Content-Type'] = 'application/json'; headers['Content-Length'] = Buffer.byteLength(data); }
    const r = http.request({ host: '127.0.0.1', port: port, path: o.path, method: o.method || 'GET', headers: headers }, function (res) {
      const parts = [];
      res.on('data', function (c) { parts.push(c); });
      res.on('end', function () {
        let j = null;
        try { j = JSON.parse(Buffer.concat(parts).toString('utf8')); } catch (e) { j = null; }
        resolve({ code: res.statusCode, json: j || {}, headers: res.headers });
      });
    });
    r.on('error', function (e) { resolve({ code: 0, json: { err: String(e.message) }, headers: {} }); });
    if (data != null) r.write(data);
    r.end();
  });
}
const sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
async function until(fn, ms) {                 // ждём условие (шард поднимается ~0,3–0,6 с)
  const t0 = Date.now();
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() - t0 > ms) return null;
    await sleep(150);
  }
}
(async function main() {
  console.log('=== ПУЛЬТ ШАРДА (server/agent.js): состояние, запуск/остановка, лог, токен, защита ===');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mmo-agent-'));
  const port = await freePort(), aport = await freePort();
  const A = AG.agentCreate({ port: port, agentPort: aport, dataDir: tmp, map: 'war' });
  const srv = http.createServer(function (rq, rs) { if (!A.handle(rq, rs)) { rs.writeHead(404); rs.end(); } });
  await new Promise(function (r) { srv.listen(0, '127.0.0.1', r); });
  const AP = srv.address().port;

  /* ---------- 1. Состояние и защита ---------- */
  console.log('--- 1. /agent/info и защита (чужой Origin, CORS-префлайт, POST без x-agent) ---');
  const i0 = await req(AP, { path: '/agent/info' });
  ok(i0.json.agent === 1 && i0.json.shard && i0.json.shard.run === false,
    'пульт отвечает: агент ' + i0.json.ver + ', pid ' + i0.json.pid + ', шард не запущен, порт шарда ' + i0.json.port);
  const evil = await req(AP, { path: '/agent/info', origin: 'https://evil.example' });
  ok(evil.code === 403 && evil.json.ok === 0, 'чужой сайт (Origin: evil.example) → 403: ' + evil.json.err);
  const evilOpt = await new Promise(function (resolve) {
    const r = http.request({ host: '127.0.0.1', port: AP, path: '/agent/start', method: 'OPTIONS',
      headers: { Origin: 'https://evil.example' } }, function (res) { res.resume(); resolve(res.statusCode); });
    r.on('error', function () { resolve(0); });
    r.end();
  });
  ok(evilOpt === 403, 'CORS-префлайт чужого сайта → 403 (' + evilOpt + ')');
  const noTok = await req(AP, { path: '/agent/start', method: 'POST', body: { mode: 'local' }, agent: false });
  ok(noTok.code === 403 && noTok.json.ok === 0, 'POST /agent/start без заголовка x-agent → 403: ' + noTok.json.err);
  ok(!A.child(), 'после отказа шард не запущен');

  /* ---------- 2. Запуск шарда пультом ---------- */
  console.log('--- 2. POST /agent/start {mode:local, dev:1} → шард поднимается и отвечает /status ---');
  const st1 = await req(AP, { path: '/agent/start', method: 'POST', body: { mode: 'local', dev: 1 } });
  ok(st1.json.ok === 1 && st1.json.pid > 0 && st1.json.mode === 'local' && st1.json.dev === 1,
    'пульт запустил server/server.js: pid ' + st1.json.pid + ', режим ' + st1.json.mode + ', dev ' + st1.json.dev);
  const alive = await until(async function () {
    const j = (await req(AP, { path: '/agent/status' })).json;
    return (j && j.shard && j.shard.run && j.shard.ver) ? j : null;
  }, 8000);
  ok(!!alive && alive.shard.ver === MMOD.MMOD_VER && alive.shard.our === true && alive.shard.pid > 0,
    'пульт видит свой шард: версия ' + (alive && alive.shard.ver) + ' (нужен ' + MMOD.MMOD_VER + '), pid ' + (alive && alive.shard.pid));
  ok(!!alive && alive.shard.st && alive.shard.st.W === 512 && alive.shard.st.map === 'war' && alive.shard.st.ents > 0,
    '/status шарда внутри пульта: карта ' + (alive && alive.shard.st && alive.shard.st.map) + ' ' +
    (alive && alive.shard.st && alive.shard.st.W) + '×' + (alive && alive.shard.st && alive.shard.st.H) +
    ', сущностей ' + (alive && alive.shard.st && alive.shard.st.ents));
  const st2 = await req(AP, { path: '/agent/start', method: 'POST', body: { mode: 'local', dev: 1 } });
  ok(st2.json.ok === 1 && st2.json.already === 1, 'повторный старт: второй шард не запускается (already)');

  /* ---------- 3. Лог и токен ---------- */
  console.log('--- 3. /agent/log и /agent/token ---');
  const lg = await req(AP, { path: '/agent/log?since=0' });
  const txt = (lg.json.lines || []).map(function (l) { return l.s; }).join('\n');
  ok(lg.json.ok === 1 && txt.indexOf('шард слушает порт') >= 0 && txt.indexOf('DEV-РЕЖИМ') >= 0,
    'лог консоли шарда собран: строк ' + (lg.json.lines || []).length + ', есть «шард слушает порт» и «DEV-РЕЖИМ»');
  const tk = await req(AP, { path: '/agent/token' });
  ok(tk.json.ok === 1 && !!tk.json.token && tk.json.token.length >= 8 && fs.existsSync(path.join(tmp, 'dev_token')),
    'dev-токен пульта = токен шарда из файла: ' + tk.json.token);
  const lg2 = await req(AP, { path: '/agent/log?since=' + lg.json.seq });
  ok(lg2.json.ok === 1 && (lg2.json.lines || []).length === 0 && !lg2.json.reset, 'лог по since отдаёт только новые строки (их нет)');

  /* ---------- 4. Перезапуск ---------- */
  console.log('--- 4. POST /agent/restart → новый процесс шарда ---');
  const pid0 = alive.shard.pid;
  const rs = await req(AP, { path: '/agent/restart', method: 'POST', body: {} });
  ok(rs.json.ok === 1 && rs.json.pid > 0 && rs.json.pid !== pid0, 'перезапуск: старый pid ' + pid0 + ' → новый ' + rs.json.pid);
  const alive2 = await until(async function () {
    const j = (await req(AP, { path: '/agent/status' })).json;
    return (j && j.shard && j.shard.run && j.shard.ver && j.shard.pid !== pid0) ? j : null;
  }, 8000);
  ok(!!alive2, 'после перезапуска шард снова отвечает (pid ' + (alive2 && alive2.shard.pid) + ')');

  /* ---------- 5. Остановка ---------- */
  console.log('--- 5. POST /agent/stop → шард гаснет ---');
  const sp = await req(AP, { path: '/agent/stop', method: 'POST', body: {} });
  ok(sp.json.ok === 1 && sp.json.pid > 0, 'остановка: пульт погасил pid ' + sp.json.pid);
  const dead = await until(async function () {
    const j = (await req(AP, { path: '/agent/status' })).json;
    return (j && j.shard && j.shard.run === false) ? j : null;
  }, 6000);
  ok(!!dead, 'пульт видит шард остановленным (run=false, «' + (dead && dead.shard.exit) + '»)');
  const stop2 = await req(AP, { path: '/agent/stop', method: 'POST', body: {} });
  ok(stop2.json.ok === 1 && stop2.json.none === 1, 'повторный стоп без шарда → none (ошибки нет)');

  srv.close();
  console.log(failed ? ('ПРОВАЛЕНО ПРОВЕРОК: ' + failed) : 'Все проверки пульта шарда пройдены');
  process.exit(failed ? 1 : 0);
})().catch(function (e) { console.error('ТЕСТ УПАЛ: ' + (e && e.stack || e)); process.exit(1); });


