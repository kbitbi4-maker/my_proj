/*
 * Проверка dev-режима шарда ММО (этап D): HTTP-API /dev/* на порту шарда — токен, отказ туннельному Host,
 * выключенный KM_DEV, карта v3 (GET/POST + файл на диске + рассылка 0x15), таблицы (GET/POST /dev/tune →
 * пересчёт живых монстров/героев + 0x16), модель (/dev/model → 0x19), /dev/reload, старт шарда с картой с диска.
 * Запуск:  node test/server-dev.js
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const K = require('../server/kingdom.js');
const DEV = require('../server/dev.js');
const WS = require('../server/ws.js');
const MMOD = require('../common/mmod-bin.js');
const MM = MMOD.MM;

let failed = 0;
function ok(cond, msg) {
  if (cond) console.log('  [OK]   ' + msg);
  else { console.log('  [FAIL] ' + msg); failed++; }
}
// HTTP-запрос к шарду: o {method, path, token, host, body}
function req(port, o) {
  return new Promise(function (resolve) {
    const data = o.body != null ? JSON.stringify(o.body) : null;
    const headers = {};
    if (o.token) headers['x-dev-token'] = o.token;
    if (o.host) headers['Host'] = o.host;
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
// Клиент-приёмник пакетов шарда (как в server-fight.js): считает 0x15/0x12/0x13/0x19/0x16
function mkClient(k, opt) {
  const c = { st: {}, models: null, chunk: 0, chunkList: [], spawn: 0, despawn: 0 };
  const o = Object.assign({ id: 'dev1', name: 'Дев', cls: 'warrior', close: function () {} }, opt || {});
  o.send = function (u8) {
    const t = u8[0];
    if (t === MM.STATS) {
      const q = MMOD.mmStatsUnpack(u8);
      if (q.kind === MMOD.MM_ST_KIND.HERO) for (let i = 0; i < q.n; i++) c.st[q.recs[i].k] = q.recs[i].v;
    } else if (t === MM.CHUNK) { c.chunk++; c.chunkList.push(MMOD.mmChunkUnpack(u8, null, k.map.propIds)); }
    else if (t === MM.SPAWN) c.spawn++;
    else if (t === MM.DESPAWN) c.despawn++;
    else if (t === MM.MODELS) c.models = MMOD.mmModelsUnpack(u8);
  };
  c.handle = k.join(o);
  c.pl = c.handle.player;
  return c;
}

(async function main() {
  console.log('=== D. Dev-режим шарда: HTTP /dev/* (карта, таблицы, модели), живой шард и файлы на диске ===');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mmo-dev-'));
  const t0 = Date.now();
  const k = K.kingdomCreate({ map: 'war' });
  console.log('  шард загружен за ' + (Date.now() - t0) + ' мс: ' + k.stats().chunks + ' чанков, ' + k.stats().ents + ' сущностей');
  const dev = DEV.devCreate({ kdom: k, dataDir: tmp, mapName: 'war', dev: true });
  const srv = WS.wsListen({
    port: 0, host: '127.0.0.1',
    http: function (rq, rs) { return dev.handle(rq, rs); },
    onConn: function (conn, rq, url) {
      const q = url ? url.searchParams : { get: function () { return ''; } };
      const p = k.join({ id: q.get('id') || '', name: q.get('name') || '', cls: q.get('cls') || 'warrior', send: conn.send, close: conn.close });
      conn.onData = p.onData; conn.onClose = p.onClose;
      conn.send(MMOD.mmChatPack(3, 0, 0, 'MMO ' + MMOD.MMOD_VER));
    }
  });
  await new Promise(function (res) { srv.on('listening', res); });
  const port = srv.address().port;
  const TOK = dev.token;
  ok(!!TOK && TOK.length >= 8 && fs.existsSync(path.join(tmp, 'dev_token')), 'токен создан в server/data/dev_token: ' + TOK);
  k.start();

  /* ---------- 1. /dev/info, токен, туннель ---------- */
  console.log('--- 1. /dev/info, токен и защита от туннеля ---');
  const c1 = mkClient(k);
  for (let i = 0; i < 6; i++) k.step();
  const info0 = await req(port, { path: '/dev/info' });
  ok(info0.code === 200 && info0.json.dev === 1 && info0.json.ok === 0 && info0.json.needToken === 1,
    '/dev/info без токена: dev=1, ok=0, needToken=1 (шард ' + info0.json.ver + ' = MMOD_VER ' + MMOD.MMOD_VER + ')');
  ok(info0.json.map === 'war' && info0.json.ver === MMOD.MMOD_VER, '/dev/info отдаёт карту и версию шарда');
  const info1 = await req(port, { path: '/dev/info?t=' + TOK });
  ok(info1.json.ok === 1, '/dev/info?t=<токен> → ok=1');
  const noTok = await req(port, { path: '/dev/map' });
  ok(noTok.code === 403 && noTok.json.ok === 0, '/dev/map без токена → 403 (' + noTok.json.err + ')');
  const badTok = await req(port, { path: '/dev/map', token: 'wrong-token-123' });
  ok(badTok.code === 403, '/dev/map с чужим токеном → 403');
  const tun = await req(port, { path: '/dev/info?t=' + TOK, host: 'bogdanmmo.serveousercontent.com' });
  ok(tun.code === 403 && tun.json.dev === 0, 'туннельный Host (serveo) → 403, редактор наружу закрыт');
  const opt = await req(port, { method: 'OPTIONS', path: '/dev/map' });
  ok(opt.code === 204 && opt.headers['access-control-allow-origin'] === '*', 'OPTIONS (CORS preflight) → 204 и Access-Control-Allow-Origin: *');
  const devOff = DEV.devCreate({ kdom: k, dataDir: tmp, mapName: 'war', dev: false });
  ok(devOff.token === '' && devOff.loadTune() === 0, 'KM_DEV=0 (pub.js/туннель): токен не создаётся, таблицы с диска не читаются');
  ok(DEV.devIsLocal({ method: 'GET', headers: {}, socket: { remoteAddress: '10.0.0.5' } }) === false, 'не-локалхост (10.0.0.5) — dev закрыт');
  ok(DEV.devIsLocal({ headers: { host: 'localhost:8088' }, socket: { remoteAddress: '::ffff:127.0.0.1' } }) === true, '127.0.0.1 + Host localhost — dev открыт');

  /* ---------- 2. /dev/tune: таблицы, живые монстры, 0x16 ---------- */
  console.log('--- 2. /dev/tune: таблицы редактора персонажей на живой шард ---');
  const tune0 = await req(port, { path: '/dev/tune', token: TOK });
  ok(tune0.json.ok === 1 && tune0.json.tune.hero.warrior && tune0.json.tune.mon.zombie && tune0.json.tune.boss.madKing,
    'GET /dev/tune: герои (' + Object.keys(tune0.json.tune.hero).length + '), монстры (' +
    Object.keys(tune0.json.tune.mon).length + '), боссы (' + Object.keys(tune0.json.tune.boss).length + ')');
  const snap = JSON.parse(JSON.stringify(tune0.json.tune));
  const MT = k.map.spawns[0].t;                      // вид монстра, который точно есть на карте (войска/звери)
  const oldHp = snap.mon[MT].hp;
  snap.mon[MT].hp = oldHp * 2;                       // больше здоровья этому виду
  snap.hero.warrior.speed = 6.4;                     // быстрее воин
  const zMon = k.mon.list().filter(function (m) { return k.mon.defOf(m) === k.map.monsters[MT]; })[0];
  const zRatio0 = zMon ? zMon.hpCur / zMon.mhp : 0;
  const post1 = await req(port, { method: 'POST', path: '/dev/tune', token: TOK, body: { tune: snap } });
  ok(post1.json.ok === 1 && post1.json.fields > 20, 'POST /dev/tune: полей применено ' + post1.json.fields + ' за ' + post1.json.ms + ' мс');
  ok(fs.existsSync(path.join(tmp, 'tune.json')), 'таблицы записаны в server/data/tune.json');
  ok(!fs.existsSync(path.join(tmp, 'tune.json.bak')), 'первая запись tune.json — без бэкапа (.bak)');
  ok(zMon && zMon.mhp === oldHp * 2 && Math.abs(zMon.hpCur / zMon.mhp - zRatio0) < 0.02,
    'живой монстр (' + MT + ') пересчитан: HP ' + (zMon ? zMon.mhp : 0) + ' (было ' + oldHp + '), доля здоровья сохранена (' +
    (zMon ? (zMon.hpCur / zMon.mhp).toFixed(2) : '—') + ')');
  k.step(); k.step(); k.step();
  ok(c1.models && c1.models.n > 10, 'клиенты получили таблицу моделей 0x19 (' + (c1.models ? c1.models.n : 0) + ' записей)');
  const wSpeed = k.map.classes.warrior.speed;
  ok(Math.abs(wSpeed - 6.4) < 0.001, 'скорость класса на шарде обновлена: ' + wSpeed + ' тайл/с');
  ok(c1.st[MMOD.MM_ST.STR] > 0 && c1.pl.h.maxHp > 0, 'статы героя (0x16) пересланы: HP ' + c1.pl.h.maxHp + ', STR ' + c1.st[MMOD.MM_ST.STR]);

  /* ---------- 3. /dev/model: смена модели без перезахода ---------- */
  console.log('--- 3. /dev/model: вариант модели, размер и тело → 0x19 ---');
  c1.models = null;
  const mdl = await req(port, { method: 'POST', path: '/dev/model', token: TOK, body: { kind: 'mon', id: 'skeleton', model: 'skeleton_hd', size: 1.25, body: 1.1 } });
  ok(mdl.json.ok === 1 && mdl.json.model === 'skeleton_hd' && Math.abs(mdl.json.size - 1.25) < 0.001,
    'POST /dev/model: skeleton → skeleton_hd, размер ' + mdl.json.size + ', тело ' + mdl.json.body);
  k.step(); k.step();
  const me = c1.models ? c1.models.list.filter(function (e) { return e.kind === 1 && e.model === 'skeleton_hd'; })[0] : null;
  ok(!!me && Math.abs(me.size - 1.25) < 0.001 && Math.abs(me.body - 1.1) < 0.001,
    'клиент узнал модель из 0x19 (size ' + (me && me.size) + ', body ' + (me && me.body) + ')');
  const badM = await req(port, { method: 'POST', path: '/dev/model', token: TOK, body: { kind: 'mon', id: 'нет-такого', model: 'x' } });
  ok(badM.json.ok === 0, 'неизвестный персонаж → ok=0 (' + badM.json.err + ')');
  const tune2 = await req(port, { path: '/dev/tune', token: TOK });
  ok(tune2.json.tune.mon[MT].hp === oldHp * 2 && Math.abs(tune2.json.tune.mon.skeleton.size - 1.25) < 0.001,
    'GET /dev/tune видит новые значения (' + MT + ' HP ' + tune2.json.tune.mon[MT].hp + ', скелет size ' + tune2.json.tune.mon.skeleton.size + ')');

  /* ---------- 4. /dev/map: карта на живой шард, 0x15, монстры, файл ---------- */
  console.log('--- 4. /dev/map: правка карты (тайл, объект, спавн) на живом шарде ---');
  const gm = await req(port, { path: '/dev/map', token: TOK });
  const mapJson = gm.json.map;
  ok(gm.json.ok === 1 && mapJson.v === 3 && mapJson.w === 512 && mapJson.chunks.length > 200 && mapJson.spawns.length > 5,
    'GET /dev/map: карта v3 ' + mapJson.w + 'x' + mapJson.h + ', чанков ' + mapJson.chunks.length + ', спавнов ' + mapJson.spawns.length);
  const px = Math.round(c1.pl.ent.x), py = Math.round(c1.pl.ent.y);
  const pcx = px >> 5, pcy = py >> 5;
  const chKey = pcx * 4096 + pcy;
  const ch = mapJson.chunks.filter(function (c) { return (c[0] | 0) * 4096 + (c[1] | 0) === chKey; })[0];
  ok(!!ch && k.walkAt(px, py) === 1, 'герой стоит на проходимом тайле (' + px + ',' + py + ') в чанке ' + pcx + ',' + pcy);
  // правим чанк героя: тайлы «в ничто» (непроходимо), объект-маркер и новый спавн зомби
  const beforeMons = k.mon.count();
  ch[2] = '.' + 1024;                                       // весь чанк — void (непроходим)
  const bx = pcx * 32 + 4, by = pcy * 32 + 4;
  ch[3] = (ch[3] || []).concat([['rock', bx, by]]);
  mapJson.spawns.push({ t: 'zombie', x: pcx * 32 + 10, y: pcy * 32 + 10, n: 3 });
  mapJson.start = { x: pcx * 32 + 6, y: pcy * 32 + 6 };
  c1.chunk = 0; c1.spawn = 0; c1.despawn = 0; c1.chunkList.length = 0;
  const pm = await req(port, { method: 'POST', path: '/dev/map', token: TOK, body: { map: mapJson } });
  ok(pm.json.ok === 1 && pm.json.spawns === mapJson.spawns.length, 'POST /dev/map: применено — чанков ' + pm.json.chunks +
    ', спавнов ' + pm.json.spawns + ', монстров ' + pm.json.mons + ' за ' + pm.json.ms + ' мс');
  ok(fs.existsSync(path.join(tmp, 'maps', 'war.json')), 'карта записана в server/data/maps/war.json');
  ok(k.walkAt(px, py) === 0 && k.walkAt(pcx * 32 + 10, pcy * 32 + 10) === 0, 'тайлы применены: герой и спавн теперь в непроходимой зоне (walkAt = 0)');
  ok(k.map.spawns.length === mapJson.spawns.length && k.mon.count() !== beforeMons, 'спавны карты перечитаны: монстров было ' +
    beforeMons + ', стало ' + k.mon.count());
  ok(k.map.start.x === mapJson.start.x && k.map.start.y === mapJson.start.y, 'старт карты обновлён: ' + k.map.start.x + ',' + k.map.start.y);
  for (let i = 0; i < 4; i++) k.step();
  ok(c1.chunk >= 1, 'клиенту в зоне пришёл обновлённый чанк 0x15 (пакетов: ' + c1.chunk + ')');
  const rep = c1.chunkList.filter(function (q) { return q && (q.cx * 4096 + q.cy) === chKey; })[0];
  ok(!!rep && rep.rle.charAt(0) === '.' && (rep.objs || []).length >= 1, 'новый чанк ' + pcx + ',' + pcy + ' — тайлы void и объект rock (' +
    ((rep && rep.objs) || []).length + ' объект(ов))');
  ok(c1.despawn >= 1 && c1.spawn >= 1, 'монстры пересозданы: деспавнов ' + c1.despawn + ', спавнов ' + c1.spawn + ' (0x13/0x12)');
  // герой не может войти в стену (kwMove не пускает), но и не телепортирован
  const hx0 = c1.pl.ent.x, hy0 = c1.pl.ent.y;
  const mv = K.kwMove(k.walkAt, hx0, hy0, 8, 5.8, 1 / 20);
  ok(mv === null && Math.abs(c1.pl.ent.x - hx0) < 0.001 && Math.abs(c1.pl.ent.y - hy0) < 0.001,
    'герой в непроходимой зоне не телепортирован и не проходит вперёд (kwMove → null)');
  const badMap = await req(port, { method: 'POST', path: '/dev/map', token: TOK, body: { map: { v: 3, w: 64, h: 64, chunks: [] } } });
  ok(badMap.json.ok === 0, 'карта чужого размера отклонена (' + badMap.json.err + ')');

  /* ---------- 5. /dev/reload и старт шарда с файлами с диска ---------- */
  console.log('--- 5. /dev/reload и подхват файлов при старте ---');
  const rl = await req(port, { method: 'POST', path: '/dev/reload', token: TOK });
  ok(rl.json.ok === 1 && rl.json.map === 1 && rl.json.tune === 1, '/dev/reload: таблицы и карта перечитаны с диска');
  const tuneFile = path.join(tmp, 'tune.json');
  const t1 = Date.now();
  const k2 = K.kingdomCreate({ map: 'war', mapFile: path.join(tmp, 'maps', 'war.json') });
  const st2 = k2.stats();
  const spN = k.map.spawns.reduce(function (s, q) { return s + (q.n || 1); }, 0);
  ok(st2.mapFile === 1 && st2.W === 512 && st2.H === 512 && st2.ents === spN,
    'новый шард взял карту с диска (mapFile=1, ' + st2.ents + ' сущностей = спавнов ' + spN + ', загрузка ' + (Date.now() - t1) + ' мс)');
  const dev2 = DEV.devCreate({ kdom: k2, dataDir: tmp, mapName: 'war', dev: true });
  ok(dev2.loadTune() > 0 && k2.devTuneSnap().mon[MT].hp === oldHp * 2 && Math.abs(k2.devTuneSnap().mon.skeleton.size - 1.25) < 0.001,
    'новый шард подхватил tune.json (' + MT + ' HP ' + k2.devTuneSnap().mon[MT].hp + ', скелет size ' + k2.devTuneSnap().mon.skeleton.size + ')');
  await req(port, { method: 'POST', path: '/dev/model', token: TOK, body: { kind: 'hero', id: 'warrior', model: 'warrior_hd', size: 1.05 } });
  ok(fs.existsSync(tuneFile + '.bak'), 'повторная запись tune.json оставила бэкап tune.json.bak');
  const pkt = MMOD.mmModelsPack([{ kind: 0, ix: 0, model: 'warrior_hd', size: 1.05, body: 1.2 }]);
  const dec = MMOD.mmModelsUnpack(pkt, null);
  ok(dec && dec.n === 1 && dec.list[0].model === 'warrior_hd' && Math.abs(dec.list[0].size - 1.05) < 0.001 && pkt.length < 40,
    'протокол 0x19: пакет ' + pkt.length + ' Б, round-trip модель/размер/тело');

  /* ---------- Итог ---------- */
  k.stop();
  c1.handle.onClose();
  await new Promise(function (res) { srv.close(res); });
  console.log(failed ? ('\nПРОВАЛЕНО проверок: ' + failed) : '\nВсе проверки dev-режима шарда пройдены');
  process.exit(failed ? 1 : 0);
})().catch(function (e) { console.error(e); process.exit(1); });



