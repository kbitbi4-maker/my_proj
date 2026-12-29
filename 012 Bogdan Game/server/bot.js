/* ===================== КЛИЕНТ-БОТ ММО (server/bot.js) ===================== */
// Бот-клиент в процессе сервера (как в test/net-check.js у «ДИНО»): тот же протокол common/mmod-bin.js, но без
// сокета. Ходит по кругу вокруг дома, предсказывает своё положение той же функцией kwMove, что считает сервер,
// и сверяет его с подтверждениями 0x10 (0 рассинхронов — критерий вехи M5). Статику чанков (0x15) разбирает в
// свою карту проходимости, поэтому предсказание совпадает с сервером и на препятствиях.
'use strict';
const MMOD = require('../common/mmod-bin.js');
const K = require('./kingdom.js');
const MM = MMOD.MM;

const BOT_SYNC_TOL = 0.4;      // допуск сверки позиции (тайлы): четверть тайла квантования × √2 + запас

// Общие поля бота (in-process и сетевой): состояние, разбор пакетов, предсказание, сверка
function botMake(opt, map) {
  opt = opt || {};
  const b = {
    id: opt.id || 'bot', name: opt.name || opt.id || 'БОТ', cls: opt.cls || 'warrior',
    home: { x: opt.x || 0, y: opt.y || 0 }, r: opt.r == null ? 6 : opt.r, ang: opt.ang == null ? 0 : opt.ang,
    x: opt.x || 0, y: opt.y || 0, speed: 5.8, ownId: 0, ready: false, mask: 0, seq: 0, tick: 0, stuck: 0,
    moved: 0, chunks: new Map(), prev: {}, others: new Map(), seqHist: [],
    walkCh: map.walkCh, propIds: map.propIds,
    bytesIn: 0, bytesOut: 0, pktIn: 0, pktOut: 0, err: 0, byT: new Float64Array(32),
    saw: { self: 0, delta: 0, spawn: 0, despawn: 0, chunk: 0, event: 0 },
    sync: { n: 0, bad: 0, maxErr: 0, snap: 0 }, ping: { n: 0, sum: 0, max: 0, last: 0 }, sentAt: {},
    oSelf: {}, oDel: {}, oSp: {}, oDe: {}, oCh: {}, oEv: {}, oIn: {}
  };
  b.speed = map.classes[b.cls] ? map.classes[b.cls].speed : 5.8;
  // Проходимость по уже присланным чанкам (0x15); неизвестный чанк — непроходим
  b.walkAt = function (tx, ty) {
    const w = b.chunks.get((tx >> 5) * 4096 + (ty >> 5));
    if (!w) return 0;
    return w[(ty & 31) * 32 + (tx & 31)];
  };
  return b;
}

// Бот в процессе сервера (хук после тика королевства — точная сверка предсказания)
function botCreate(kdom, opt) {
  opt = opt || {};
  const b = botMake(opt, kdom.map);
  b.handle = kdom.join({
    id: b.id, name: b.name, cls: b.cls, x: opt.x, y: opt.y,
    send: function (u8) { botRecv(b, u8); },
    close: function () {}
  });
  b.unHook = kdom.onStep(function (dt) { botStep(b, dt); });
  return b;
}

// Сетевой бот: тот же протокол, но по настоящему WebSocket к внешнему шарду (server/botrun.js --url=...).
// opt.map — контекст карты {walkCh, propIds, classes} (server/rpg-map.js), opt.url — ws://host:8088
function botNetCreate(opt) {
  opt = opt || {};
  const b = botMake(opt, opt.map);
  const q = 'id=' + encodeURIComponent(b.id) + '&name=' + encodeURIComponent(b.name) + '&cls=' + encodeURIComponent(b.cls);
  const ws = new WebSocket(opt.url + (opt.url.indexOf('?') >= 0 ? '&' : '?') + q);
  ws.binaryType = 'arraybuffer';
  b.ws = ws; b.open = false;
  ws.onopen = function () { b.open = true; };
  ws.onmessage = function (ev) { botRecv(b, new Uint8Array(ev.data)); };
  ws.onerror = function () { b.err++; };
  ws.onclose = function () { b.open = false; };
  b.handle = {
    onData: function (u8) { if (b.open) { try { ws.send(u8); } catch (e) { b.err++; } } },
    onClose: function () { try { ws.close(); } catch (e) { /* уже закрыт */ } }
  };
  b.timer = setInterval(function () { botStep(b, K.K_DT); }, 1000 / K.K_TICK);
  return b;
}

// Приём пакета сервера (копия данных не нужна: разбор синхронный)
function botRecv(b, u8) {
  b.bytesIn += u8.length; b.pktIn++; b.byT[u8[0] & 31] += u8.length;
  const t = u8[0];
  if (t === MM.SELF) {
    const o = MMOD.mmSelfUnpack(u8, b.oSelf);
    b.saw.self++;
    if (b.ws && o && b.sentAt[o.seq]) {                   // RTT по эху seq: сеть + до тика сервера (≤50 мс)
      const rtt = Date.now() - b.sentAt[o.seq];
      b.ping.n++; b.ping.sum += rtt; b.ping.last = rtt;
      if (rtt > b.ping.max) b.ping.max = rtt;
      delete b.sentAt[o.seq];
    }
    if (b.ready) {                                       // сверка предсказания с сервером
      // 0x10 подтверждает вход seq (в пакете он 8-битный): сравниваем с состоянием бота ПОСЛЕ этого же шага (seqHist)
      const r = o ? b.seqHist[o.seq & 127] : null;
      const ok = r && (r.seq & 255) === o.seq;
      const rx = ok ? r.x : b.x, ry = ok ? r.y : b.y;
      const dx = o.x - rx, dy = o.y - ry, err = Math.sqrt(dx * dx + dy * dy);
      b.sync.n++;
      if (err > b.sync.maxErr) b.sync.maxErr = err;
      if (err > BOT_SYNC_TOL) {
        if (b.ws) { b.sync.snap++; b.x += dx; b.y += dy; }   // сетевой бот: подтяжка к серверу (джиттер тиков/сети)
        else b.sync.bad++;                                    // in-process: это и есть рассинхрон
      }
    }
  } else if (t === MM.CHUNK) {
    const o = MMOD.mmChunkUnpack(u8, b.oCh, b.propIds);
    b.chunks.set(o.cx * 4096 + o.cy, K.kwWalkDecode(o.rle, b.walkCh));
    b.saw.chunk++;
  } else if (t === MM.SPAWN) {
    const o = MMOD.mmSpawnUnpack(u8, b.oSp);
    b.saw.spawn++;
    if (o.flags & K.K_F_OWN) {                           // своя сущность: id и старт предсказания
      b.ownId = o.id; b.x = o.x; b.y = o.y; b.sx = o.x; b.sy = o.y; b.ready = true;
    } else {
      b.others.set(o.id, { x: o.x, y: o.y, dir: 0, hp: o.hp });
      b.prev[o.id] = { x: o.x, y: o.y };
    }
  } else if (t === MM.DESPAWN) {
    const o = MMOD.mmDespawnUnpack(u8, b.oDe);
    b.saw.despawn++;
    b.others.delete(o.id); delete b.prev[o.id];
  } else if (t === MM.DELTA) {
    const o = MMOD.mmDeltaUnpack(u8, b.oDel, b.prev);
    b.saw.delta++;
    for (let i = 0; i < o.n; i++) {
      const e = o.list[i], p = b.prev[e.id] || (b.prev[e.id] = { x: e.x, y: e.y });
      p.x = e.x; p.y = e.y;
      const m = b.others.get(e.id) || (b.others.set(e.id, {}), b.others.get(e.id));
      m.x = e.x; m.y = e.y; m.dir = e.dir; m.hp = e.hp;
    }
  } else if (t === MM.EVENT) {
    b.saw.event++;
  }
}

// Тик бота (хук после тика королевства): ввод 20 Гц (один вход за тик — как у браузерного клиента) и
// предсказание своего положения тем же kwMove, тем же dt и той же маской, что применит шард.
function botStep(b, dt) {
  if (!b.handle) return;
  b.tick++;
  if (!b.ready) return;                                  // ждём свой спавн 0x12 (id + стартовая позиция)
  {
    const tx = b.home.x + Math.cos(b.ang) * b.r, ty = b.home.y + Math.sin(b.ang) * b.r;
    const dx = tx - b.x, dy = ty - b.y;
    if (dx * dx + dy * dy < 1) b.ang += 0.4;             // дошли до точки — дальше по кругу
    let mask = 0;
    if (dy < -0.2) mask |= 1;
    if (dy > 0.2) mask |= 2;
    if (dx < -0.2) mask |= 4;
    if (dx > 0.2) mask |= 8;
    if (b.stuck > 1.5) { b.ang += 1.1; b.stuck = 0; }    // упёрлись — обойти по кругу
    b.mask = mask;
    b.seq = (b.seq + 1) & 65535;
    if (b.ws) b.sentAt[b.seq & 255] = Date.now();         // для замера RTT (эхо seq придёт в 0x10)
    const pk = Uint8Array.from(MMOD.mmInputPack(mask, null, 0, b.seq));
    b.bytesOut += pk.length; b.pktOut++;
    b.handle.onData(pk);
  }
  // Предсказание своей позиции: тот же kwMove, тот же dt, та же маска — состояние ПОСЛЕ шага этого входа
  const mv = K.kwMove(b.walkAt, b.x, b.y, b.mask, b.speed, dt);
  if (mv) { b.x = mv.x; b.y = mv.y; b.moved++; b.stuck = 0; }
  else if (b.mask) b.stuck += dt;
  const r = b.seqHist[b.seq & 127] || (b.seqHist[b.seq & 127] = {});
  r.seq = b.seq; r.x = b.x; r.y = b.y;                   // сверка 0x10 идёт по подтверждённому seq
}

// Отключить бота (герой сохраняется в хранилище, остальные получат деспавн)
function botStop(b) {
  if (!b.handle) return;
  const h = b.handle;
  b.handle = null;
  if (b.timer) { clearInterval(b.timer); b.timer = null; }
  if (b.unHook) { b.unHook(); b.unHook = null; }
  h.onClose();
  if (b.ws) { b.ws.onmessage = null; b.ws.onerror = null; b.ws.onclose = null; }
}

// ---- проходимость карты по её чанкам (rpgMapLoad: RLE + легенда) и точки старта ботов ----
function botWalkOf(M) {
  const rle = new Map();
  for (let i = 0; i < (M.chunks || []).length; i++) { const c = M.chunks[i]; rle.set(c[0] * 4096 + c[1], c[2]); }
  const cache = new Map();
  return function (tx, ty) {
    if (tx < 0 || ty < 0 || tx >= M.W || ty >= M.H) return 0;
    const key = (tx >> 5) * 4096 + (ty >> 5);
    let w = cache.get(key);
    if (!w) { w = K.kwWalkDecode(rle.get(key) || '', M.walkCh); cache.set(key, w); }
    return w[(ty & 31) * 32 + (tx & 31)];
  };
}
function botSnapWalk(walkAt, x, y) {
  x = Math.round(x); y = Math.round(y);
  if (walkAt(x, y)) return { x: x, y: y };
  for (let r = 1; r <= 8; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
    if (walkAt(x + dx, y + dy)) return { x: x + dx, y: y + dy };
  }
  return { x: x, y: y };
}
// Точки ботов: cluster — толпа у старта (проверка стоп-кранов), иначе равномерно по проходимой земле карты
function botSpots(M, walkAt, nb, cluster) {
  const out = [];
  if (cluster) {
    const c = M.start || { x: (M.W / 2) | 0, y: (M.H / 2) | 0 };
    for (let i = 0; i < nb; i++) {
      const ang = i * 0.9, rr = 0.4 + (i % 9) * 0.3;
      const p = botSnapWalk(walkAt, c.x + Math.cos(ang) * rr, c.y + Math.sin(ang) * rr);
      out.push({ x: p.x, y: p.y, r: rr + 1.2, ang: ang });
    }
    return out;
  }
  const cells = [];
  for (let y = 4; y < M.H - 4; y += 12) for (let x = 4; x < M.W - 4; x += 12) {
    if (walkAt(x, y) && walkAt(x + 1, y) && walkAt(x - 1, y) && walkAt(x, y + 1) && walkAt(x, y - 1)) cells.push({ x: x, y: y });
  }
  if (!cells.length) cells.push({ x: M.start.x, y: M.start.y });
  for (let i = 0; i < nb; i++) {
    const c = cells[Math.floor(i * cells.length / nb) % cells.length];
    out.push({ x: c.x, y: c.y, r: 2 + (i % 5), ang: i * 0.7 });
  }
  return out;
}

module.exports = { botCreate: botCreate, botNetCreate: botNetCreate, botStop: botStop, BOT_SYNC_TOL: BOT_SYNC_TOL,
  botWalkOf: botWalkOf, botSpots: botSpots };
