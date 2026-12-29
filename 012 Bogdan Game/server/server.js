/* ===================== ЗАПУСК ШАРДА ММО (server/server.js) ===================== */
// node server/server.js  → HTTP+WebSocket на порту KM_PORT (по умолчанию 8088): один шард-королевство.
// Клиент подключается: ws://host:8088/ws?id=<id героя>&name=<имя>&cls=warrior|archer|mage|cleric
// Переменные окружения: KM_PORT (порт), KM_MAP (war|level2 — карта мира), KM_DATA (папка данных/хранилища),
// KM_DEV (1 — HTTP-API редакторов /dev/* только с локалхоста; 0 — выключен, так запускает pub.js/туннель),
// KM_TUNE (файл таблиц редактора, по умолчанию <KM_DATA>/tune.json), KM_MAP_FILE (карта v3 с диска).
'use strict';
const path = require('path');
const K = require('./kingdom.js');
const WS = require('./ws.js');
const S = require('./store.js');
const DEV = require('./dev.js');
const AG = require('./agent.js');                              // пульт шарда: поднимается сам (agentEnsure)
const MMOD = require('../common/mmod-bin.js');

const PORT = +(process.env.KM_PORT || 8088);
const MAP = process.env.KM_MAP || 'war';
const DATA = process.env.KM_DATA || path.join(__dirname, 'data');
const DEV_ON = process.env.KM_DEV !== '0';
const MAPFILE = process.env.KM_MAP_FILE || path.join(DATA, 'maps', MAP + '.json');
const store = S.storeOpen(path.join(DATA, 'mmo.db'));     // node:sqlite, иначе JSON-файл рядом

const kdom = K.kingdomCreate({ map: MAP, store: store, mapFile: MAPFILE });
const st0 = kdom.stats();
const dev = DEV.devCreate({ kdom: kdom, dataDir: DATA, mapName: MAP, dev: DEV_ON });
if (process.env.KM_TUNE) dev.tuneFile = process.env.KM_TUNE;   // своя таблица редактора
const tuneN = dev.loadTune();                                  // таблицы с диска (server/data/tune.json)
console.log('шард «' + MAP + '» ' + st0.W + 'x' + st0.H + ' (' + st0.chunks + ' чанков, ' + st0.ents + ' сущностей), ' +
  'загрузка ' + kdom.map.loadMs + ' мс, хранилище: ' + store.kind + ' (' + store.count() + ' героев)' +
  (st0.mapFile ? ', карта с диска' : '') + (tuneN ? ', таблицы из tune.json' : ''));
if (DEV_ON) console.log('DEV-РЕЖИМ: /dev/info|map|tune|model|reload на этом порту (только 127.0.0.1 + токен), токен: ' + dev.token);

const server = WS.wsListen({
  port: PORT,
  web: path.join(__dirname, '..'),                            // страница игры прямо с шарда: http://localhost:8088/mmod/index.html
  http: function (req, res) { return dev.handle(req, res); },
  onConn: function (conn, req, url) {
    const q = url ? url.searchParams : { get: function () { return ''; } };
    const p = kdom.join({
      id: q.get('id') || '', name: q.get('name') || '', cls: q.get('cls') || 'warrior', sk: q.get('sk') || '',
      send: conn.send, close: conn.close
    });
    conn.onData = p.onData;
    conn.onClose = p.onClose;
    conn.send(MMOD.mmChatPack(3, 0, 0, 'MMO ' + MMOD.MMOD_VER));   // приветствие: версия шарда (клиент сверяет и предупреждает)
    console.log('вход: ' + p.id + ' (' + conn.ip + '), игроков ' + kdom.players().size + ', сущностей ' + kdom.ents().size);
  },
  status: function () { return Object.assign({ store: store.kind, port: PORT }, kdom.stats()); }
});
server.on('error', function (e) {
  if (e && e.code === 'EADDRINUSE')
    console.error('порт ' + PORT + ' занят другим процессом (старый шард?) — запустите node server/pub.js (он сам завершит старый шард)');
  else console.error('порт ' + PORT + ' не открылся: ' + e.message);
  process.exit(1);
});
server.on('listening', function () {
  console.log('шард слушает порт ' + PORT + ' (ws /ws, статус /status), версия ' + MMOD.MMOD_VER + ', pid ' + process.pid);
  if (PORT === 8088) AG.agentEnsure({});                       // пульт (серверное окно) поднимается вместе с шардом
});
kdom.start();

setInterval(function () {
  const s = kdom.stats();
  console.log('тик ' + s.tick + ' (' + (s.time).toFixed(0) + ' с): игроков ' + s.players + ', сущностей ' + s.ents +
    ', тик ' + s.tickAvg.toFixed(2) + ' мс (p95 ' + s.tickP95.toFixed(2) + '), отдано ' +
    (s.bytesOut / 1024).toFixed(0) + ' КБ / ' + s.pktsOut + ' пакетов, принято ' + (s.bytesIn / 1024).toFixed(0) + ' КБ');
}, 30000);

function shutdown() {
  kdom.stop();
  try { server.close(); } catch (e) { /* уже закрыт */ }
  store.close();
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
