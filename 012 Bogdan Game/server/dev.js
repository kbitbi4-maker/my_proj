/* ===================== DEV-РЕЖИМ ШАРДА: HTTP-API РЕДАКТОРОВ (server/dev.js) ===================== */
// Тот же порт, что у шарда (ws.js отдаёт /status — dev.js добавляет /dev/*). Правки идут В ЖИВОЙ ШАРД
// (kingdom: карта/таблицы/модели) и пишутся в файлы server/data/maps/<карта>.json и server/data/tune.json
// (перед записью — .bak); при следующем старте шард берёт их с диска (KM_MAP, KM_TUNE).
//   GET  /dev/info?t=<токен>  → {dev:1, map, ver, needToken, ok}  (dev:0 — выключен; 403 — не локалхост/туннель)
//   GET  /dev/map?name=       → {ok:1, map:<v3>}       POST /dev/map    {map:<v3>} → применить карту + файл
//   GET  /dev/tune            → {ok:1, tune:<снимок>}  POST /dev/tune   {tune:…}  → таблицы + файл + 0x19
//   POST /dev/model {kind,id,model,size,body} → вариант модели/размер/тело + файл + 0x19
//   POST /dev/reload          → перечитать tune.json и карту с диска
// Защита: KM_DEV (1 у server.js, 0 у pub.js/туннеля), remoteAddress = 127.0.0.1/::1, Host не туннельный домен,
// токен из server/data/dev_token (печатается при старте шарда; клиент хранит в localStorage).
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const MMOD = require('../common/mmod-bin.js');
const DEV_MAX = 8 * 1024 * 1024;                // предел тела запроса (карта войны v3 ~ 221 КБ с запасом)

// Запрос с локалхоста и с локальным Host (туннель serveo/любой внешний домен — отказ)
function devIsLocal(req) {
  const ip = String((req.socket && req.socket.remoteAddress) || '').replace(/^::ffff:/, '');
  if (ip !== '127.0.0.1' && ip !== '::1') return false;
  const host = String((req.headers && req.headers.host) || '').toLowerCase().replace(/:\d+$/, '');
  return host === '' || host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]';
}
function devToken(dataDir) {
  const f = path.join(dataDir, 'dev_token');
  try { const s = fs.readFileSync(f, 'utf8').trim(); if (s) return s; } catch (e) { /* создадим */ }
  const t = crypto.randomBytes(9).toString('hex');
  try { fs.mkdirSync(dataDir, { recursive: true }); fs.writeFileSync(f, t + '\n'); } catch (e) { /* без файла токен всё равно известен */ }
  return t;
}
function devCreate(opt) {
  const kdom = opt.kdom, dataDir = opt.dataDir || path.join(__dirname, 'data');
  const mapName = opt.mapName || 'war', enabled = !!opt.dev;
  const token = enabled ? devToken(dataDir) : '';
  const mapsDir = path.join(dataDir, 'maps');
  const mapFile = path.join(mapsDir, mapName + '.json');
  const tuneFile = path.join(dataDir, 'tune.json');
  const H = {
    'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'content-type, x-dev-token',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Content-Type': 'application/json; charset=utf-8'
  };
  function send(res, code, obj) {
    try { res.writeHead(code, H); res.end(JSON.stringify(obj)); } catch (e) { /* соединение уже закрыто */ }
  }
  function readBody(req, cb) {
    const parts = []; let n = 0, done = false;
    req.on('data', function (c) {
      if (done) return;
      n += c.length;
      if (n > DEV_MAX) { done = true; cb('СЛИШКОМ БОЛЬШОЕ ТЕЛО ЗАПРОСА'); return; }
      parts.push(c);
    });
    req.on('end', function () { if (!done) { done = true; cb(null, Buffer.concat(parts).toString('utf8')); } });
    req.on('error', function () { if (!done) { done = true; cb('ОШИБКА ЧТЕНИЯ ЗАПРОСА'); } });
  }
  // Запись JSON на диск: сначала .bak прежнего файла, затем новый (папки создаются)
  function writeJson(file, obj) {
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      if (fs.existsSync(file)) { try { fs.copyFileSync(file, file + '.bak'); } catch (e) { /* бэкап не критичен */ } }
      const tmp = file + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(obj));
      fs.renameSync(tmp, file);
      return true;
    } catch (e) { return false; }
  }
  function readJson(file) {
    try { if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return null; }
    return null;
  }
  // Применить сохранённые таблицы с диска (старт шарда / POST /dev/reload)
  function loadTune() {
    if (!enabled) return 0;
    const j = readJson(tuneFile);
    if (!j) return 0;
    const r = kdom.devTuneApply(j.tune || j);
    return r.ok ? (r.fields || 1) : 0;
  }
  function reload() {
    let tune = 0, map = 0;
    const tj = readJson(tuneFile);
    if (tj) { const r = kdom.devTuneApply(tj.tune || tj); if (r.ok) tune = 1; }
    const mj = readJson(mapFile);
    if (mj) { const r = kdom.applyMap(mj.map || mj); if (r.ok) map = 1; }
    return { ok: 1, tune: tune, map: map };
  }
  function handle(req, res) {
    let u = null;
    try { u = new URL(req.url || '/', 'http://localhost'); } catch (e) { u = null; }
    if (!u || u.pathname.indexOf('/dev/') !== 0) return false;
    if (req.method === 'OPTIONS') { try { res.writeHead(204, H); res.end(); } catch (e) { /* закрыт */ } return true; }
    if (!devIsLocal(req)) { send(res, 403, { dev: 0, ok: 0, err: 'DEV ТОЛЬКО С ЛОКАЛХОСТА (туннель закрыт)' }); return true; }
    const t = String((req.headers && req.headers['x-dev-token']) || u.searchParams.get('t') || '');
    const tokOk = enabled && !!token && t === token;
    if (u.pathname === '/dev/info' && req.method === 'GET') {
      send(res, 200, enabled ? { dev: 1, map: mapName, ver: MMOD.MMOD_VER, needToken: 1, ok: tokOk ? 1 : 0 }
        : { dev: 0, ok: 0, err: 'DEV ВЫКЛЮЧЕН (KM_DEV=0)' });
      return true;
    }
    if (!enabled) { send(res, 403, { ok: 0, err: 'DEV ВЫКЛЮЧЕН (KM_DEV=0)' }); return true; }
    if (!tokOk) { send(res, 403, { ok: 0, err: 'НУЖЕН ТОКЕН (server/data/dev_token)' }); return true; }
    if (req.method === 'GET' && u.pathname === '/dev/map') { send(res, 200, { ok: 1, map: kdom.devMapJSON() }); return true; }
    if (req.method === 'GET' && u.pathname === '/dev/tune') { send(res, 200, { ok: 1, tune: kdom.devTuneSnap() }); return true; }
    if (req.method === 'POST') {
      readBody(req, function (err, txt) {
        if (err) { send(res, 413, { ok: 0, err: err }); return; }
        let body = null;
        try { body = txt ? JSON.parse(txt) : {}; } catch (e) { body = null; }
        if (!body) { send(res, 400, { ok: 0, err: 'НУЖЕН JSON В ТЕЛЕ ЗАПРОСА' }); return; }
        if (u.pathname === '/dev/map') {
          const map = body.map || body;
          const r = kdom.applyMap(map);
          if (r.ok) r.file = writeJson(mapFile, map) ? mapFile : '';
          send(res, 200, r);
        } else if (u.pathname === '/dev/tune') {
          const r = kdom.devTuneApply(body.tune || body);
          if (r.ok) r.file = writeJson(tuneFile, kdom.devTuneSnap()) ? tuneFile : '';
          send(res, 200, r);
        } else if (u.pathname === '/dev/model') {
          const r = kdom.devModelSet(body);
          if (r.ok) r.file = writeJson(tuneFile, kdom.devTuneSnap()) ? tuneFile : '';
          send(res, 200, r);
        } else if (u.pathname === '/dev/reload') {
          send(res, 200, reload());
        } else send(res, 404, { ok: 0, err: 'НЕТ ТАКОГО МЕТОДА' });
      });
      return true;
    }
    send(res, 404, { ok: 0, err: 'НЕТ ТАКОГО МЕТОДА' });
    return true;
  }
  return { enabled: enabled, token: token, mapFile: mapFile, tuneFile: tuneFile, handle: handle, loadTune: loadTune, reload: reload };
}
module.exports = { devCreate: devCreate, devIsLocal: devIsLocal };
