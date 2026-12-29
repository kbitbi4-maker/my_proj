/* ===================== MMO-КЛИЕНТ: СВЯЗЬ С ШАРДОМ И СОСТОЯНИЕ МИРА (mmod/js/client.js) ===================== */
// Браузерный клиент шарда (server/ + протокол common/mmod-bin.js): WebSocket → ввод 0x01 (15 Гц, ~90 Б/с);
// от шарда: свой герой 0x10 (подтверждение 2 Гц), дельты 0x11, спавн 0x12, деспавн 0x13, чанк статики 0x15.
// Мир — та же ленивая карта v3, что в «Ролевой» (rpg/js/world.js): чанк 0x15 кладётся в map.cd и map.objects,
// землю и объекты рисует её движок (rpg/js/render.js), сущности — её спрайты. Свой герой предсказывается тем же
// движением, что считает сервер (mmoMove = kwMove шарда: маска ввода 1/2/4/8 = W/S/A/D, скольжение по осям),
// расхождение сверяется с подтверждением 0x10 (с поправкой на задержку — по истории своей позиции).
'use strict';
const MMO_VERSION = '0.1.2';
const MMO_IN_T = 1 / 15;               // период отправки ввода (как у бота; ~90 Б/с на игрока)
const MMO_HERO_R = 0.3;                // радиус тела героя — как K_HERO_R шарда
const MMO_SNAP_ERR = 1.25;             // ошибка предсказания (тайлы), после которой герой встаёт на позицию сервера
const MMO_F_OWN = 1, MMO_F_HERO = 2;   // флаги 0x12: своя сущность / герой (иначе монстр)
const MMO_DIRS = ['down', 'up', 'left', 'right'];   // ракурсы: 0 вниз, 1 вверх, 2 влево, 3 вправо (kwDirOf)
const MMO_MAPS = {                     // размеры карт шарда (в пакетах размер не передаётся — смотреть KM_MAP сервера)
  war: { w: 512, h: 512, name: 'ВОЙНА КОРОЛЕВСТВ' },
  level2: { w: 256, h: 256, name: 'КОРОЛЕВСТВО' }
};
const MMO_MAP_DEF = 'war';
let mmo = mmoNew();
let MMO_CLS = null, MMO_PROPS = null, MMO_WALKCH = null;

function mmoNowMs() { return (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now(); }

function mmoNew() {
  return {
    phase: 'lobby',                    // 'lobby' (выбор шарда) | 'conn' (подключение) | 'play' (в мире)
    url: '', id: '', name: '', cls: 'warrior', mapName: MMO_MAP_DEF,
    ws: null, open: false, err: '',
    map: null,                         // ленивая карта v3 (rpg/js/world.js) — собирается из чанков 0x15
    chunks: new Map(),                 // ключ чанка 32×32 -> Uint8Array(1024) проходимости
    self: { id: 0, ready: false, x: 0, y: 0, dir: 0, hp: 100, mask: 0, seq: 0, speed: 5.8,
            anim: 'idle', animT: 0, movT: 0, flip: false },
    ents: new Map(),                   // чужие сущности по id (герои и монстры шарда)
    prev: {},                          // прошлые позиции для mmDeltaUnpack (int8-сдвиги)
    hist: [],                          // история своей позиции [{t,x,y}] — сверка с 0x10 с учётом задержки
    keys: { up: false, down: false, left: false, right: false },
    sentAt: {},                        // seq&255 -> время отправки (замер задержки по эху seq в 0x10)
    inAcc: 0, sendN: 0, actN: 0,
    t: 0, camX: 0, camY: 0, camSet: false, fps: 0,
    rtt: 0, rttMin: 0, rttN: 0,
    bytesIn: 0, bytesOut: 0, pktIn: 0, pktOut: 0, bps: 0, _b0: 0, _sec: 0,
    syncN: 0, syncErr: 0, syncMax: 0, syncSnap: 0,
    saw: { self: 0, delta: 0, spawn: 0, despawn: 0, chunk: 0, event: 0 },
    oSelf: {}, oDel: {}, oSp: {}, oDe: {}, oCh: {}, oEv: {}, oIn: {}
  };
}

// ---- таблицы «Ролевой» (порядок ключей совпадает с песочницей шарда: те же скрипты в том же порядке) ----
function mmoClsList() {                 // индекс вида героя (0..3) = порядок HERO_CLASSES, как clsIndex сервера
  if (!MMO_CLS) MMO_CLS = (typeof HERO_CLASSES === 'object') ? Object.keys(HERO_CLASSES) : ['warrior', 'archer', 'mage', 'cleric'];
  return MMO_CLS;
}
function mmoPropIds() {                 // индекс вида объекта в чанке 0x15 = порядок RPG_PROPS (propIds сервера)
  if (!MMO_PROPS) MMO_PROPS = Object.keys(RPG_PROPS);
  return MMO_PROPS;
}
function mmoWalkCh() {                  // символ легенды RLE -> проходимость (как walkCh шарда)
  if (!MMO_WALKCH) {
    const m = {};
    for (const ch in TILE_LEGEND) m[ch] = tileWalk(TILE_LEGEND[ch]) ? 1 : 0;
    MMO_WALKCH = m;
  }
  return MMO_WALKCH;
}

// ---- проходимость и движение (копия kwWalkDecode / kwMove / kwDirOf шарда: предсказание совпадает) ----
function mmoWalkDecode(rle) {
  const w = new Uint8Array(1024), wc = mmoWalkCh();
  let i = 0, q = 0;
  while (i < rle.length && q < 1024) {
    const ch = rle.charAt(i++);
    let n = 0;
    while (i < rle.length) { const c = rle.charCodeAt(i); if (c < 48 || c > 57) break; n = n * 10 + c - 48; i++; }
    if (!n) n = 1;
    const v = wc[ch] || 0;
    while (n-- > 0 && q < 1024) w[q++] = v;
  }
  return w;
}
function mmoWalkAt(tx, ty) {            // по уже принятым чанкам; неизвестный чанк — непроходим
  const w = mmo.chunks.get((tx >> 5) * 4096 + (ty >> 5));
  if (!w) return 0;
  return w[(ty & 31) * 32 + (tx & 31)];
}
function mmoMove(x, y, mask, speed, dt) {
  const mx = ((mask & 8) ? 1 : 0) - ((mask & 4) ? 1 : 0), my = ((mask & 2) ? 1 : 0) - ((mask & 1) ? 1 : 0);
  if (!mx && !my) return null;
  const k = (mx && my) ? 0.7071067811865476 : 1;
  const dx = mx * k * speed * dt, dy = my * k * speed * dt, r = MMO_HERO_R;
  const free = function (px, py) {
    return mmoWalkAt(Math.round(px + r), Math.round(py)) && mmoWalkAt(Math.round(px - r), Math.round(py)) &&
           mmoWalkAt(Math.round(px), Math.round(py + r)) && mmoWalkAt(Math.round(px), Math.round(py - r));
  };
  if (free(x + dx, y + dy)) return { x: x + dx, y: y + dy, mx: mx, my: my };
  if (dx && free(x + dx, y)) return { x: x + dx, y: y, mx: mx, my: 0 };
  if (dy && free(x, y + dy)) return { x: x, y: y + dy, mx: 0, my: my };
  return null;
}
function mmoDirOf(mx, my) {             // ракурс по вектору в осях тайлов (kwDirOf шарда)
  if (!mx && !my) return -1;
  const sx = mx - my, sy = (mx + my) * 0.5;
  if (Math.abs(sx) >= Math.abs(sy)) return sx < 0 ? 2 : 3;
  return sy < 0 ? 1 : 0;
}

// ---- карта мира: чанки 0x15 кладутся в ленивую карту v3 (map.cd + map.objects) и в проходимость ----
function mmoMapReset(mapName) {
  const d = MMO_MAPS[mapName] || MMO_MAPS[MMO_MAP_DEF];
  mmo.mapName = MMO_MAPS[mapName] ? mapName : MMO_MAP_DEF;
  mmo.map = mapFromJSON3({ v: 3, name: 'MMO', w: d.w, h: d.h, chunks: [] });
  mmo.map.cacheKey = 1;
  mmo.chunks.clear();
}
// Погасить готовую канву чанка 16×16 (как mapChunksDrop в world.js)
function mmoDropCanvas(map, cx, cy) {
  if (!map.chunks) return;
  const key = cx * 1000 + cy, ch = map.chunks[key];
  if (!ch) return;
  try { if (ch.c) ch.c.width = 0; } catch (e) { /* канва уже освобождена */ }
  delete map.chunks[key];
  if (map._chunkN) map._chunkN--;
  if (map._cb && map._cb.key === key) map._cb = null;
}
// Чанк статики 0x15 -> карта «Ролевой» (тайлы в map.cd, объекты в map.objects) + проходимость для предсказания
function mmoChunkIn(o) {
  const map = mmo.map;
  if (!map) return;
  const cx = o.cx | 0, cy = o.cy | 0, key = cx * 4096 + cy;
  if (mmo.chunks.has(key)) return;                 // этот чанк уже был (вернулись в кольцо)
  mmo.chunks.set(key, mmoWalkDecode(o.rle || ''));
  const objs = o.objs || [];
  for (let i = 0; i < objs.length; i++) {
    const q = objs[i];
    if (q && RPG_PROPS[q[0]]) mapObjUnpack(q, map);
  }
  map.cd[mapChunkKey(cx, cy)] = { cx: cx, cy: cy, rle: o.rle || '' };
  map._oi = null;                                  // индекс объектов пересобрать
  map.cacheKey++;                                  // сброс кэшей вариантов объектов и полей крыш
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) mapDropChunk(map, cx + dx, cy + dy);
  for (let rcy = cy * 2 - 1; rcy <= cy * 2 + 2; rcy++)
    for (let rcx = cx * 2 - 1; rcx <= cx * 2 + 2; rcx++) mmoDropCanvas(map, rcx, rcy);
  map._rf = null; map._rfKey = -1;
  mmo.saw.chunk++;
}

// ---- сущности ----
function mmoEntNew(o) {
  return { id: o.id, type: o.mtype, hero: !!(o.flags & MMO_F_HERO), x: o.x, y: o.y, tx: o.x, ty: o.y,
           dir: 0, hp: o.hp, movT: 0, anim: 'idle', animT: 0, flip: false };
}
function mmoSelfDef() { return (typeof HERO_CLASSES === 'object' && HERO_CLASSES[mmo.cls]) || null; }
function mmoEntDef(e) {                // строка таблицы «Ролевой» по типу сущности шарда (для спрайта)
  if (e.hero) return HERO_CLASSES[mmoClsList()[e.type]] || null;
  const id = (typeof MON_ORDER !== 'undefined') ? MON_ORDER[e.type - 16] : '';
  return (id && MONSTERS[id]) || null;
}

// ---- подтверждение своего героя 0x10: сверка предсказания ----
function mmoHistAt(t) {                // своя позиция на момент t (история последних кадров)
  const h = mmo.hist;
  for (let i = h.length - 1; i >= 0; i--) if (h[i].t <= t) return h[i];
  return h.length ? h[0] : null;
}
function mmoSyncSelf(o) {
  const s = mmo.self;
  mmo.syncN++;
  const back = Math.max(0.02, Math.min(0.4, mmo.rtt / 2000));   // сервер сообщает позицию «на rtt/2 назад»
  const h = mmoHistAt(mmo.t - back);
  const hx = h ? h.x : s.x, hy = h ? h.y : s.y;
  const dx = o.x - hx, dy = o.y - hy, err = Math.sqrt(dx * dx + dy * dy);
  mmo.syncErr = err;
  if (err > mmo.syncMax) mmo.syncMax = err;
  if (err < 0.06) return;                                       // расхождение в пределах кванта 1/4 тайла
  if (err > MMO_SNAP_ERR) {                                     // застряли на препятствии — встаём на позицию сервера
    s.x = o.x; s.y = o.y; mmo.syncSnap++; mmo.hist.length = 0;
    return;
  }
  s.x += dx * 0.5; s.y += dy * 0.5;                             // плавная подтяжка к серверу
}

// ---- приём пакета шарда ----
function mmoRecv(u8) {
  if (!u8 || !u8.length) return;
  mmo.bytesIn += u8.length; mmo.pktIn++;
  const t = u8[0], s = mmo.self;
  if (t === MM.SELF) {
    const o = mmSelfUnpack(u8, mmo.oSelf);
    if (!o) return;
    mmo.saw.self++;
    const t0 = mmo.sentAt[o.seq];
    if (t0 != null) {                               // задержка по эху seq (включает ожидание 0x10 — 2 Гц)
      const rtt = mmoNowMs() - t0;
      delete mmo.sentAt[o.seq];
      if (rtt >= 0 && rtt < 5000) {
        mmo.rtt = rtt; mmo.rttN++;
        if (!mmo.rttMin || rtt < mmo.rttMin) mmo.rttMin = rtt;
        else mmo.rttMin += (rtt - mmo.rttMin) * 0.02;
      }
    }
    s.hp = o.hp;
    if (o.dir >= 0 && o.dir <= 3 && !(s.mask & 15)) s.dir = o.dir;
    if (s.ready) mmoSyncSelf(o);
  } else if (t === MM.CHUNK) {
    const o = mmChunkUnpack(u8, mmo.oCh, mmoPropIds());
    if (o) mmoChunkIn(o);
  } else if (t === MM.SPAWN) {
    const o = mmSpawnUnpack(u8, mmo.oSp);
    if (!o) return;
    mmo.saw.spawn++;
    if (o.flags & MMO_F_OWN) {                      // своя сущность: сервер сообщает id и стартовую позицию
      s.id = o.id; s.x = o.x; s.y = o.y; s.hp = o.hp; s.ready = true; s.dir = o.dir | 0;
      mmo.hist.length = 0; mmo.camSet = false;
      if (mmo.phase === 'conn') mmo.phase = 'play';
    } else {
      mmo.ents.set(o.id, mmoEntNew(o));
      mmo.prev[o.id] = { x: o.x, y: o.y };
    }
  } else if (t === MM.DESPAWN) {
    const o = mmDespawnUnpack(u8, mmo.oDe);
    if (!o) return;
    mmo.saw.despawn++;
    mmo.ents.delete(o.id); delete mmo.prev[o.id];
  } else if (t === MM.DELTA) {
    const o = mmDeltaUnpack(u8, mmo.oDel, mmo.prev);
    if (!o) return;
    mmo.saw.delta++;
    for (let i = 0; i < o.n; i++) {
      const d = o.list[i], p = mmo.prev[d.id] || (mmo.prev[d.id] = { x: d.x, y: d.y });
      p.x = d.x; p.y = d.y;
      const e = mmo.ents.get(d.id);
      if (!e) continue;
      if (e.tx !== d.x || e.ty !== d.y || e.dir !== d.dir) e.movT = 0.4;
      e.tx = d.x; e.ty = d.y; e.dir = d.dir;
      if (d.hp >= 0) e.hp = d.hp;
    }
  } else if (t === MM.EVENT) {
    mmo.saw.event++;
  }
}

// ---- подключение ----
function mmoUrlNorm(u) {                // «хост» → ws(s)://хост/ws (для https-страницы схема wss)
  u = String(u || '').trim();
  if (!u) return '';
  if (!/^wss?:\/\//i.test(u)) {
    const https = (typeof location !== 'undefined' && location.protocol === 'https:');
    u = (https ? 'wss://' : 'ws://') + u;
  }
  if (!/\/ws(\?|$)/i.test(u)) u = u.replace(/[\/?#]+$/, '') + '/ws';
  return u;
}
// opt: {url, name, cls, map, id?}; адрес — ws://host:8088/ws или wss://<туннель> (server/pub.js)
function mmoConnect(opt) {
  opt = opt || {};
  mmoClose();
  mmo = mmoNew();
  mmo.url = mmoUrlNorm(opt.url);
  mmo.id = String(opt.id || ('web' + Math.random().toString(36).slice(2, 8)));
  mmo.name = String(opt.name || 'Герой').slice(0, 24);
  mmo.cls = opt.cls || 'warrior';
  const info = (typeof HERO_CLASSES === 'object' && HERO_CLASSES[mmo.cls]) ? HERO_CLASSES[mmo.cls] : null;
  mmo.self.speed = (info && info.speed) || 5.8;
  mmoMapReset(opt.map || MMO_MAP_DEF);
  if (!mmo.url) { mmo.err = 'не задан адрес шарда'; mmo.phase = 'lobby'; return false; }
  const q = 'id=' + encodeURIComponent(mmo.id) + '&name=' + encodeURIComponent(mmo.name) + '&cls=' + encodeURIComponent(mmo.cls);
  let ws;
  try { ws = new WebSocket(mmo.url + (mmo.url.indexOf('?') >= 0 ? '&' : '?') + q); }
  catch (e) { mmo.err = 'адрес шарда не принят: ' + mmo.url; mmo.phase = 'lobby'; return false; }
  mmo.phase = 'conn';
  ws.binaryType = 'arraybuffer';
  mmo.ws = ws;
  ws.onopen = function () { if (mmo.ws === ws) mmo.open = true; };
  ws.onmessage = function (ev) { if (mmo.ws === ws) mmoRecv(new Uint8Array(ev.data)); };
  ws.onerror = function () { if (mmo.ws === ws) mmo.err = 'нет связи с шардом: ' + mmo.url; };
  ws.onclose = function () {
    if (mmo.ws !== ws) return;
    mmo.ws = null; mmo.open = false;
    if (mmo.phase === 'play' || mmo.phase === 'conn') mmo.err = 'связь с шардом потеряна';
    mmo.phase = 'lobby';
  };
  return true;
}
function mmoClose() {
  const ws = mmo.ws;
  if (!ws) { mmo.phase = 'lobby'; return; }
  mmo.ws = null; mmo.open = false;
  ws.onopen = ws.onmessage = ws.onerror = ws.onclose = null;
  try { ws.close(); } catch (e) { /* уже закрыт */ }
  mmo.phase = 'lobby';
}
function mmoSend(u8) {
  const ws = mmo.ws;
  if (!ws || !mmo.open) return false;
  try { ws.send(u8); mmo.bytesOut += u8.length; mmo.pktOut++; return true; } catch (e) { return false; }
}
function mmoAct(kind, slot, id) {       // действие 0x05 (умение/цель/взять) — боевая логика шарда впереди (M8)
  if (!mmo.self.ready || !mmoSend(mmActPack(kind, slot || 0, id || 0))) return false;
  mmo.actN++;
  return true;
}

// ---- кадр клиента: ввод 15 Гц, предсказание своего героя, интерполяция чужих, метрики ----
function mmoStep(dt) {
  if (!(dt > 0)) return;
  mmo.t += dt;
  const s = mmo.self;
  if (mmo.phase !== 'play' || !s.ready) return;
  // 1. Ввод: маска меняется ТОЛЬКО в момент отправки (сервер применяет последнюю присланную маску на каждом тике,
  // поэтому предсказание ниже считается по той же маске — иначе расхождение на пропущенных тиках).
  mmo.inAcc += dt;
  if (mmo.inAcc >= MMO_IN_T) {
    mmo.inAcc = mmo.inAcc % MMO_IN_T;
    const k = mmo.keys;
    let mask = 0;
    if (k.up) mask |= 1;
    if (k.down) mask |= 2;
    if (k.left) mask |= 4;
    if (k.right) mask |= 8;
    s.mask = mask;
    s.seq = (s.seq + 1) & 65535;
    mmo.sentAt[s.seq & 255] = mmoNowMs();
    if (mmoSend(mmInputPack(mask, null, 0, s.seq))) mmo.sendN++;
  }
  // 2. Предсказание своего героя тем же движением, что считает сервер (маска — последняя отправленная)
  if (s.mask & 15) {
    const mv = mmoMove(s.x, s.y, s.mask, s.speed, dt);
    if (mv) {
      s.x = mv.x; s.y = mv.y;
      const d = mmoDirOf(mv.mx, mv.my);
      if (d >= 0) s.dir = d;
      s.movT = 0.22;
    }
  }
  if (s.movT > 0) s.movT = Math.max(0, s.movT - dt);
  s.anim = s.movT > 0 ? 'walk' : 'idle';
  s.animT += dt;
  s.flip = s.dir === 2;
  mmo.hist.push({ t: mmo.t, x: s.x, y: s.y });
  if (mmo.hist.length > 120) mmo.hist.shift();
  // 3. Чужие сущности: плавно к присланной позиции (дельты идут с LOD 1,7–10 Гц)
  const kk = 1 - Math.exp(-dt * 14);
  for (const e of mmo.ents.values()) {
    e.x += (e.tx - e.x) * kk; e.y += (e.ty - e.y) * kk;
    if (e.movT > 0) e.movT = Math.max(0, e.movT - dt);
    e.anim = e.movT > 0 ? 'walk' : 'idle';
    e.animT += dt;
    e.flip = e.dir === 2;
  }
  // 4. Метрики трафика (окно 1 с)
  mmo._sec += dt;
  if (mmo._sec >= 1) { mmo.bps = mmo.bytesIn - mmo._b0; mmo._b0 = mmo.bytesIn; mmo._sec -= 1; }
}
