/* ===================== ПУЛЬТ ШАРДА: ЛОКАЛЬНЫЙ АГЕНТ (server/agent.js) ===================== */
// Браузер сам процессы не запускает, поэтому «серверное окно» клиента (mmod/server.html) просит этот агент:
// node server/agent.js  → HTTP на порту KM_AGENT_PORT (8090): запуск/остановка/перезапуск шарда
// (node server/server.js с редакторами /dev/* либо server/pub.js — шард + туннель serveo), живое состояние
// (/status шарда), лог его консоли (stdout+stderr, кольцо AGENT_LOG_MAX строк), публичный адрес туннеля,
// dev-токен (server/data/dev_token).
//   GET  /agent/info            → состояние пульта и шарда (то же, что /agent/status; проба из лобби клиента)
//   GET  /agent/status          → {agent:1, ver, pid, port, agentPort, map, mode, dev,
//                                  shard:{run, our, pid, ver, up, mode, dev, pub, exit, st:<полный /status шарда>}, log:{seq}}
//   GET  /agent/log?since=N     → {ok:1, seq, lines:[{i,t,s}], reset?}   (только новые строки лога шарда)
//   GET  /agent/token           → {ok:1, token}                          (его создаёт шард при первом старте в DEV)
//   POST /agent/start   {mode:'local'|'pub', dev:0|1} → запуск шарда (local — с редакторами /dev/*)
//   POST /agent/stop            → остановка шарда (свой процесс; чужой на порту — по pid из /status)
//   POST /agent/restart {mode, dev} → стоп + старт (по умолчанию в прежнем режиме)
// Защита: только локалхост (127.0.0.1/::1) и локальный Host; POST требует заголовок x-agent: 1 (чужой сайт его
// не пошлёт без CORS-префлайта, а префлайт агент отклоняет); Origin — только свой (file://, локалхост, страницы проекта).
'use strict';
const fs = require('fs');
const path = require('path');
const http = require('http');
const { spawn, exec } = require('child_process');

const AGENT_VER = '1.1.0';
const AGENT_LOG_MAX = 600;                                    // строк лога шарда в кольце
const AGENT_BODY_MAX = 16 * 1024;                             // предел тела запроса (только маленький JSON)
const AGENT_ORIGINS = ['https://kbitbi4-maker.github.io'];    // страницы проекта (GitHub Pages), которым можно говорить с пультом
const AGENT_PUB_RE = /wss:\/\/[a-z0-9-]+\.(?:serveousercontent\.com|lhr\.life|serveo\.net)/i;

// Запрос с локалхоста и с локальным Host (туннель serveo/любой внешний домен — отказ)
function agentIsLocal(req) {
  const ip = String((req.socket && req.socket.remoteAddress) || '').replace(/^::ffff:/, '');
  if (ip !== '127.0.0.1' && ip !== '::1') return false;
  const host = String((req.headers && req.headers.host) || '').toLowerCase().replace(/:\d+$/, '');
  return host === '' || host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]';
}
// Кто спрашивает: file:// (Origin: null), локалхост или страница проекта; чужой сайт — отказ
function agentOriginOk(req, origins) {
  const o = String((req.headers && req.headers.origin) || '');
  if (!o) return true;                                        // curl/тесты (без Origin)
  if (o === 'null') return true;                              // mmod/server.html открыт с диска
  let u = null;
  try { u = new URL(o); } catch (e) { return false; }
  if (u.hostname === 'localhost' || u.hostname === '127.0.0.1' || u.hostname === '::1' || u.hostname === '[::1]') return true;
  return (origins || []).indexOf(o) >= 0;
}

function agentCreate(opt) {
  opt = opt || {};
  const root = opt.root || path.join(__dirname, '..');
  const shardPort = +(opt.port || 8088);
  const agentPort = +(opt.agentPort || 8090);
  const dataDir = opt.dataDir || path.join(__dirname, 'data');
  const mapName = opt.map || 'war';
  const origins = (opt.origins || AGENT_ORIGINS).slice();
  const t0 = Date.now();
  const st = { child: null, pid: 0, mode: '', dev: 0, upAt: 0, exit: '' };
  const LOG = { seq: 0, lines: [] };
  let stCache = { at: 0, v: null };

  // ---- лог консоли шарда: кольцо строк с номерами (клиент просит только новые) ----
  function logPush(s) {
    const t = String(s == null ? '' : s).replace(/\r+$/, '');
    if (!t.replace(/\s+/g, '')) return;
    LOG.seq++;
    LOG.lines.push({ i: LOG.seq, t: Date.now(), s: t.length > 300 ? t.slice(0, 300) + '…' : t });
    while (LOG.lines.length > AGENT_LOG_MAX) LOG.lines.shift();
  }
  function logPipe(stream) {
    if (!stream) return;
    let buf = '';
    stream.setEncoding('utf8');
    stream.on('data', function (d) {
      buf += d;
      let k = -1;
      while ((k = buf.indexOf('\n')) >= 0) { logPush(buf.slice(0, k)); buf = buf.slice(k + 1); }
      if (buf.length > 4096) { logPush(buf); buf = ''; }
    });
    stream.on('end', function () { if (buf) { logPush(buf); buf = ''; } });
    stream.on('error', function () { /* поток уже закрыт */ });
  }
  function logSince(since) {
    const n = (since == null || since === '') ? -1 : (+since | 0);
    if (n < 0 || n > LOG.seq) return { ok: 1, seq: LOG.seq, reset: 1, lines: LOG.lines.slice(-200) };
    const out = [];
    for (let i = 0; i < LOG.lines.length; i++) if (LOG.lines[i].i > n) out.push(LOG.lines[i]);
    return { ok: 1, seq: LOG.seq, lines: out };
  }
  function tokenRead() {
    try { const s = fs.readFileSync(path.join(dataDir, 'dev_token'), 'utf8').trim(); if (s) return s; } catch (e) { /* нет файла */ }
    return '';
  }
  function pubUrl() {                                         // публичный адрес туннеля из лога pub.js (последний)
    for (let i = LOG.lines.length - 1; i >= 0; i--) {
      const m = String(LOG.lines[i].s).match(AGENT_PUB_RE);
      if (m) return m[0];
    }
    return '';
  }
  // ---- живое состояние шарда: его /status на порту (null — порт свободен или отвечает не шард) ----
  function shardHttp(cb) {
    let done = false;
    const fin = function (v) { if (!done) { done = true; cb(v); } };
    let req = null;
    try {
      req = http.get({ host: '127.0.0.1', port: shardPort, path: '/status', timeout: 1200 }, function (res) {
        let b = '';
        res.setEncoding('utf8');
        res.on('data', function (d) { b += d; });
        res.on('end', function () { try { const j = JSON.parse(b); fin(j && j.W ? j : null); } catch (e) { fin(null); } });
      });
    } catch (e) { fin(null); return; }
    req.on('timeout', function () { req.destroy(); fin(null); });
    req.on('error', function () { fin(null); });
  }
  function shardCheck(cb) {                                   // /status шарда с кэшем 0,7 с (окно опрашивает раз в секунду)
    if (Date.now() - stCache.at < 700) { cb(stCache.v); return; }
    shardHttp(function (v) { stCache = { at: Date.now(), v: v }; cb(v); });
  }

  function status(cb) {
    shardCheck(function (s) {
      const child = st.child;
      const schPid = (s && s.pid) || (child && st.mode === 'local' ? (child.pid || 0) : 0) || 0;
      cb({
        ok: 1, agent: 1, ver: AGENT_VER, pid: process.pid, node: process.version, platform: process.platform,
        uptime: Math.round((Date.now() - t0) / 1000),
        port: shardPort, agentPort: agentPort, map: mapName, data: dataDir,
        mode: st.mode || '', dev: st.dev || 0,
        shard: {
          run: !!(s || child), our: !!child, pid: schPid || 0, ver: (s && s.ver) || '',
          mode: st.mode || '', dev: st.dev || 0,
          up: (s && s.time) ? Math.round(s.time) : (child && st.upAt ? Math.round((Date.now() - st.upAt) / 1000) : 0),
          pub: st.mode === 'pub' ? pubUrl() : '', exit: st.exit || '', st: s || null
        },
        log: { seq: LOG.seq }
      });
    });
  }

  function killPid(pid, cb) {
    if (!pid || !(+pid > 0)) { cb(); return; }
    const cmd = process.platform === 'win32' ? 'taskkill /F /PID ' + (+pid) : 'kill -9 ' + (+pid);
    exec(cmd, { timeout: 6000 }, function () { cb(); });
  }
  function spawnShard(b, cb) {
    const mode = b.mode === 'pub' ? 'pub' : 'local';
    const dev = (mode === 'local' && (b.dev === undefined ? 1 : (b.dev ? 1 : 0))) ? 1 : 0;
    const script = mode === 'pub' ? 'pub.js' : 'server.js';
    const env = Object.assign({}, process.env, { KM_PORT: String(shardPort), KM_MAP: mapName, KM_DATA: dataDir, KM_DEV: dev ? '1' : '0', KM_AGENT_AUTO: '0' });
    logPush('--- пульт: запуск ' + (mode === 'pub' ? 'server/pub.js (шард + туннель)' : 'server/server.js') +
      ' — порт ' + shardPort + ', карта ' + mapName + ', dev ' + (dev ? 'вкл' : 'выкл') + ' ---');
    let p = null;
    try {
      p = spawn(process.execPath, [path.join(__dirname, script)], { cwd: root, env: env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    } catch (e) {
      st.exit = 'шард не запущен: ' + e.message;
      logPush('--- ' + st.exit + ' ---');
      cb({ ok: 0, err: st.exit });
      return;
    }
    st.child = p; st.pid = p.pid || 0; st.mode = mode; st.dev = dev; st.upAt = Date.now(); st.exit = '';
    logPipe(p.stdout); logPipe(p.stderr);
    p.on('error', function (e) { logPush('--- ошибка процесса шарда: ' + e.message + ' ---'); });
    p.on('exit', function (c, sig) {
      if (st.child === p) { st.child = null; st.mode = ''; st.pid = 0; }
      st.exit = 'шард завершился (код ' + (c == null ? (sig || '?') : c) + ')';
      logPush('--- ' + st.exit + ' ---');
      stCache = { at: 0, v: null };
    });
    cb({ ok: 1, pid: st.pid, mode: mode, dev: dev });
  }
  function start(b, cb) {
    b = b || {};
    if (st.child) { cb({ ok: 1, already: 1, pid: st.child.pid || 0, mode: st.mode }); return; }
    stCache = { at: 0, v: null };
    shardCheck(function (s) {
      if (s) { cb({ ok: 1, already: 1, foreign: 1, pid: s.pid || 0, ver: s.ver || '' }); return; }   // порт уже держит шард (не пультом запущен)
      spawnShard(b, cb);
    });
  }
  function stop(b, cb) {
    b = b || {};
    const child = st.child;
    if (child) {
      const cpid = child.pid || 0, mode = st.mode;
      st.child = null; st.mode = ''; st.pid = 0;              // обработчик exit уже не тронет состояние
      logPush('--- пульт: остановка ' + (mode === 'pub' ? 'туннеля и шарда' : 'шарда') + ' (pid ' + cpid + ') ---');
      shardCheck(function (s) {                               // в режиме pub.js шард — его дочерний процесс: гасим и по pid из /status
        const spid = (s && s.pid) || 0;
        killPid(cpid, function () {
          const fin = function () { setTimeout(function () { stCache = { at: 0, v: null }; cb({ ok: 1, pid: cpid, shard: spid || 0, mode: mode }); }, 500); };
          if (spid && spid !== cpid) killPid(spid, fin); else fin();
        });
      });
      return;
    }
    stCache = { at: 0, v: null };
    shardCheck(function (s) {                                 // шард поднят не пультом (pub.js/server.js из консоли) — гасим по pid из /status
      if (!s) { cb({ ok: 1, none: 1 }); return; }
      const pid = s.pid || 0;
      if (!pid) { cb({ ok: 0, err: 'ШАРД НЕ НАШ И PID НЕИЗВЕСТЕН (/status без pid)' }); return; }
      logPush('--- пульт: остановка шарда, запущенного не пультом (pid ' + pid + ') ---');
      killPid(pid, function () { setTimeout(function () { stCache = { at: 0, v: null }; cb({ ok: 1, pid: pid, foreign: 1 }); }, 500); });
    });
  }
  function restart(b, cb) {
    b = b || {};
    const keep = { mode: b.mode || st.mode || 'local', dev: b.dev === undefined ? (st.dev ? 1 : 0) : b.dev };
    stop({}, function () { setTimeout(function () { start(keep, cb); }, 500); });
  }

  // ---- HTTP-API пульта ----
  const H = {
    'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'content-type, x-agent',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Private-Network': 'true',
    'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store'
  };
  function send(res, code, obj) {
    try { res.writeHead(code, H); res.end(JSON.stringify(obj)); } catch (e) { /* соединение уже закрыто */ }
  }
  function readBody(req, cb) {
    const parts = []; let n = 0, done = false;
    req.on('data', function (c) {
      if (done) return;
      n += c.length;
      if (n > AGENT_BODY_MAX) { done = true; cb('СЛИШКОМ БОЛЬШОЕ ТЕЛО ЗАПРОСА'); return; }
      parts.push(c);
    });
    req.on('end', function () { if (!done) { done = true; cb(null, Buffer.concat(parts).toString('utf8')); } });
    req.on('error', function () { if (!done) { done = true; cb('ОШИБКА ЧТЕНИЯ ЗАПРОСА'); } });
  }
  function handle(req, res) {
    let u = null;
    try { u = new URL(req.url || '/', 'http://localhost'); } catch (e) { u = null; }
    if (!u || u.pathname.indexOf('/agent/') !== 0) return false;
    if (req.method === 'OPTIONS') {
      if (!agentOriginOk(req, origins)) { try { res.writeHead(403, H); res.end(); } catch (e) { /* закрыт */ } return true; }
      try { res.writeHead(204, H); res.end(); } catch (e) { /* закрыт */ }
      return true;
    }
    if (!agentIsLocal(req)) { send(res, 403, { ok: 0, err: 'ПУЛЬТ ТОЛЬКО С ЛОКАЛХОСТА' }); return true; }
    if (!agentOriginOk(req, origins)) { send(res, 403, { ok: 0, err: 'ЧУЖОЙ САЙТ — ПУЛЬТ ЗАКРЫТ' }); return true; }
    if (req.method === 'GET') {
      if (u.pathname === '/agent/info' || u.pathname === '/agent/status') { status(function (j) { send(res, 200, j); }); return true; }
      if (u.pathname === '/agent/log') { send(res, 200, logSince(u.searchParams.get('since'))); return true; }
      if (u.pathname === '/agent/token') {
        const t = tokenRead();
        send(res, 200, t ? { ok: 1, token: t } : { ok: 0, err: 'ТОКЕНА ЕЩЁ НЕТ — его создаёт шард при первом старте в DEV' });
        return true;
      }
      send(res, 404, { ok: 0, err: 'НЕТ ТАКОГО МЕТОДА' });
      return true;
    }
    if (req.method === 'POST') {
      if (String((req.headers && req.headers['x-agent']) || '') !== '1') { send(res, 403, { ok: 0, err: 'НУЖЕН ЗАГОЛОВОК x-agent: 1' }); return true; }
      readBody(req, function (err, txt) {
        if (err) { send(res, 413, { ok: 0, err: err }); return; }
        let body = null;
        try { body = txt ? JSON.parse(txt) : {}; } catch (e) { body = null; }
        if (!body) { send(res, 400, { ok: 0, err: 'НУЖЕН JSON В ТЕЛЕ ЗАПРОСА' }); return; }
        if (u.pathname === '/agent/start') { start(body, function (r) { send(res, 200, r); }); return; }
        if (u.pathname === '/agent/stop') { stop(body, function (r) { send(res, 200, r); }); return; }
        if (u.pathname === '/agent/restart') { restart(body, function (r) { send(res, 200, r); }); return; }
        send(res, 404, { ok: 0, err: 'НЕТ ТАКОГО МЕТОДА' });
      });
      return true;
    }
    send(res, 405, { ok: 0, err: 'ТОЛЬКО GET/POST' });
    return true;
  }

  return {
    agentPort: agentPort, shardPort: shardPort, map: mapName, handle: handle,
    start: start, stop: stop, restart: restart, status: status, logSince: logSince, token: tokenRead,
    child: function () { return st.child; }
  };
}

// ---- Автозапуск пульта рядом с шардом ----------------------------------------------------------
// Браузер процессы не запускает, поэтому шард на своём порту (server.js / pub.js) сам поднимает агента,
// если на его порту никто не отвечает: окно mmod/server.html тогда работает без ручного «node server/agent.js».
// Выключается переменной KM_AGENT_AUTO=0 (её получает и шард, которого запустил сам пульт).
function agentProbe(agentPort, cb) {                          // отвечает ли пульт на порту (GET /agent/info)
  let done = false;
  const fin = function (v) { if (!done) { done = true; cb(v); } };
  let req = null;
  try {
    req = http.get({ host: '127.0.0.1', port: agentPort, path: '/agent/info', timeout: 900 }, function (res) {
      let b = '';
      res.setEncoding('utf8');
      res.on('data', function (d) { b += d; });
      res.on('end', function () { let j = null; try { j = JSON.parse(b); } catch (e) { j = null; } fin(!!(j && j.agent)); });
    });
  } catch (e) { fin(false); return; }
  req.on('timeout', function () { req.destroy(); fin(false); });
  req.on('error', function () { fin(false); });
}
function agentEnsure(opt) {                                   // поднять пульт отдельным процессом (живёт дольше шарда)
  opt = opt || {};
  if (process.env.KM_AGENT_AUTO === '0') return;
  const ap = +(opt.agentPort || process.env.KM_AGENT_PORT || 8090);
  agentProbe(ap, function (on) {
    if (on) return;
    const env = Object.assign({}, process.env, { KM_AGENT_PORT: String(ap), KM_AGENT_AUTO: '0' });
    try {
      const p = spawn(process.execPath, [path.join(__dirname, 'agent.js')], {
        cwd: path.join(__dirname, '..'), env: env, detached: true, stdio: 'ignore', windowsHide: true
      });
      p.unref();
      console.log('пульт (агент ' + AGENT_VER + ') не отвечал на порту ' + ap + ' — запущен автоматически, pid ' + (p.pid || '?'));
    } catch (e) { console.log('пульт не запущен автоматически: ' + e.message); }
  });
}
// ---- Автозагрузка Windows: скрипт-ярлык в папке Startup текущего пользователя (права администратора не нужны) ----
//   node server/agent.js --install    → пульт поднимается при входе в Windows (окно сервера работает всегда)
//   node server/agent.js --uninstall  → снять автозагрузку
function startupFile() {
  const d = process.env.APPDATA ? path.join(process.env.APPDATA, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup') : '';
  return d ? path.join(d, 'bogdan-mmo-agent.vbs') : '';
}
function autostartInstall(un) {
  const f = startupFile();
  if (!f) { console.log('автозагрузка: только Windows (папка Startup не найдена)'); return; }
  if (un) {
    try { fs.unlinkSync(f); console.log('автозагрузка пульта снята: ' + f); } catch (e) { console.log('автозагрузки нет: ' + f); }
    return;
  }
  const js = path.join(__dirname, 'agent.js');
  try {
    fs.writeFileSync(f, 'CreateObject("WScript.Shell").Run """' + process.execPath + '"" ""' + js + '""", 0, False\r\n', 'utf8');
    console.log('автозагрузка пульта включена (запуск при входе в Windows): ' + f);
    console.log('  команда: "' + process.execPath + '" "' + js + '"   · снять: node server/agent.js --uninstall');
  } catch (e) { console.log('автозагрузка не записалась: ' + e.message); }
}

module.exports = {
  AGENT_VER: AGENT_VER, agentCreate: agentCreate, agentIsLocal: agentIsLocal, agentOriginOk: agentOriginOk,
  agentEnsure: agentEnsure, autostartInstall: autostartInstall
};

// Запуск из консоли: node server/agent.js  (пульт на KM_AGENT_PORT или 8090; шард — на KM_PORT или 8088)
//   node server/agent.js --install | --uninstall  — автозагрузка пульта при входе в Windows
if (require.main === module) {
  if (process.argv.indexOf('--install') >= 0) { autostartInstall(false); process.exit(0); }
  if (process.argv.indexOf('--uninstall') >= 0) { autostartInstall(true); process.exit(0); }
  const A = agentCreate({
    port: process.env.KM_PORT || 8088, agentPort: process.env.KM_AGENT_PORT || 8090,
    dataDir: process.env.KM_DATA || path.join(__dirname, 'data'), map: process.env.KM_MAP || 'war'
  });
  const srv = http.createServer(function (req, res) {
    if (!A.handle(req, res)) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('ПУЛЬТ ШАРДА: GET /agent/info|status|log?since=N|token, POST /agent/start|stop|restart');
    }
  });
  srv.on('error', function (e) {
    if (e && e.code === 'EADDRINUSE') console.error('порт ' + A.agentPort + ' занят — пульт уже запущен?');
    else console.error('пульт не открылся: ' + e.message);
    process.exit(1);
  });
  srv.listen(A.agentPort, function () {
    console.log('ПУЛЬТ ШАРДА (агент ' + AGENT_VER + ') слушает http://localhost:' + A.agentPort + ' · шард на порту ' +
      A.shardPort + ', карта ' + A.map);
    console.log('серверное окно: mmod/server.html?agent=http://localhost:' + A.agentPort + ' (кнопка «СЕРВЕР» в лобби и в паузе игры)');
    console.log('GET /agent/info|status|log?since=N|token · POST /agent/start {mode,dev}|stop|restart (заголовок x-agent: 1)');
    A.status(function (j) {
      console.log(j.shard.run
        ? ('шард уже работает: версия ' + (j.shard.ver || '?') + ', pid ' + j.shard.pid + (j.shard.our ? '' : ' (запущен не пультом)'))
        : 'шард не запущен — кнопка «ЗАПУСТИТЬ» в серверном окне');
    });
  });
  function bye() { try { srv.close(); } catch (e) { /* уже закрыт */ } process.exit(0); }
  process.on('SIGINT', bye);
  process.on('SIGTERM', bye);
}


