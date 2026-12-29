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

function botCreate(kdom, opt) {
  opt = opt || {};
  const b = {
    id: opt.id || 'bot', name: opt.name || opt.id || 'БОТ', cls: opt.cls || 'warrior',
    home: { x: opt.x || 0, y: opt.y || 0 }, r: opt.r == null ? 6 : opt.r, ang: opt.ang == null ? 0 : opt.ang,
    x: opt.x || 0, y: opt.y || 0, speed: 5.8, ownId: 0, ready: false, mask: 0, seq: 0, tick: 0, stuck: 0,
    moved: 0, chunks: new Map(), prev: {}, others: new Map(),
    walkCh: kdom.map.walkCh, propIds: kdom.map.propIds,
    bytesIn: 0, bytesOut: 0, pktIn: 0, pktOut: 0,
    saw: { self: 0, delta: 0, spawn: 0, despawn: 0, chunk: 0, event: 0 },
    sync: { n: 0, bad: 0, maxErr: 0 },
    oSelf: {}, oDel: {}, oSp: {}, oDe: {}, oCh: {}, oEv: {}, oIn: {}
  };
  b.speed = kdom.map.classes[b.cls] ? kdom.map.classes[b.cls].speed : 5.8;
  // Проходимость по уже присланным чанкам (0x15); неизвестный чанк — непроходим
  b.walkAt = function (tx, ty) {
    const w = b.chunks.get((tx >> 5) * 4096 + (ty >> 5));
    if (!w) return 0;
    return w[(ty & 31) * 32 + (tx & 31)];
  };
  b.handle = kdom.join({
    id: b.id, name: b.name, cls: b.cls, x: opt.x, y: opt.y,
    send: function (u8) { botRecv(b, u8); },
    close: function () {}
  });
  b.unHook = kdom.onStep(function (dt) { botStep(b, dt); });
  return b;
}

// Приём пакета сервера (копия данных не нужна: разбор синхронный)
function botRecv(b, u8) {
  b.bytesIn += u8.length; b.pktIn++;
  const t = u8[0];
  if (t === MM.SELF) {
    const o = MMOD.mmSelfUnpack(u8, b.oSelf);
    b.saw.self++;
    if (b.ready) {                                       // сверка предсказания с сервером
      const dx = o.x - b.x, dy = o.y - b.y, err = Math.sqrt(dx * dx + dy * dy);
      b.sync.n++;
      if (err > b.sync.maxErr) b.sync.maxErr = err;
      if (err > BOT_SYNC_TOL) b.sync.bad++;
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

// Тик бота (хук после тика королевства): ввод 15 Гц и предсказание своего положения.
// Маска меняется ТОЛЬКО в момент отправки ввода: сервер применяет последнюю присланную маску
// на каждом тике, поэтому предсказание считается по b.mask (иначе расхождение на пропущенных тиках).
function botStep(b, dt) {
  if (!b.handle) return;
  b.tick++;
  if (!b.ready) return;                                  // ждём свой спавн 0x12 (id + стартовая позиция)
  if (b.tick % 4 !== 3) {                                // ввод 15 Гц (тик 20 Гц: пропускаем каждый 4-й)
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
    const pk = Uint8Array.from(MMOD.mmInputPack(mask, null, 0, b.seq));
    b.bytesOut += pk.length; b.pktOut++;
    b.handle.onData(pk);
  }
  // Предсказание своей позиции: та же функция движения, что на сервере, тот же dt и та же маска
  const mv = K.kwMove(b.walkAt, b.x, b.y, b.mask, b.speed, dt);
  if (mv) { b.x = mv.x; b.y = mv.y; b.moved++; b.stuck = 0; }
  else if (b.mask) b.stuck += dt;
}

// Отключить бота (герой сохраняется в хранилище, остальные получат деспавн)
function botStop(b) {
  if (!b.handle) return;
  const h = b.handle;
  b.handle = null;
  if (b.unHook) { b.unHook(); b.unHook = null; }
  h.onClose();
}

module.exports = { botCreate: botCreate, botStop: botStop, BOT_SYNC_TOL: BOT_SYNC_TOL };
