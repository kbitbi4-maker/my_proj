/* ===================== КОРОЛЕВСТВО ММО (server/kingdom.js) ===================== */
// Один шард-королевство: тик 20 Гц, карта из чанков 32×32 (server/rpg-map.js), сущности (герои + монстры карты
// с ИИ и LOD — server/ai.js), AOI окном чанков (радиус 3, лимит 48 сущностей), спавн/деспавн 0x12/0x13, дельты 0x11 с LOD 10/5/2 Гц
// (только изменившиеся, сдвиг int8 от прошлой позиции), своё подтверждение 0x10 (2 Гц), статика чанка 0x15 при
// входе в чанк. Транспорт клиента — любой объект {send(u8)}: ws-сокет (server/ws.js) или in-process бот.
'use strict';
const MMOD = require('../common/mmod-bin.js');
const rpgMap = require('./rpg-map.js');
const AI = require('./ai.js');
const MM = MMOD.MM;

const K_TICK = 20;             // Гц тика королевства
const K_DT = 1 / K_TICK;
const K_AOI = 3;               // радиус AOI в чанках (видимость: окно 7×7; ближнее окно 3×3 — кольцо ≤1)
const K_MAX_ENT = 48;          // лимит сущностей на клиента (в бою 64 — этап 3)
const K_LOD = [2, 5, 12];      // тиков на отправку дельт: кольцо ≤1 → 10 Гц, 2 → 4 Гц, 3 → 1,7 Гц
const K_LOD_LIGHT = [3, 5, 10]; // облегчённый LOD стоп-крана: ≈8/4/2 Гц
const K_LOD_MON = [5, 8, 12];   // тиков на дельты МОНСТРОВ (kind 1): кольцо ≤1 → 4 Гц, 2 → 2,5 Гц, 3 → 1,7 Гц
const K_LOD_MON_LIGHT = [5, 10, 15]; // ... у монстров в облегчённом режиме стоп-крана: 4/2/1,3 Гц
const K_MAX_ENT_LIGHT = 32;    // облегчённый лимит AOI стоп-крана (обычный K_MAX_ENT = 48)
const K_GOV_BPS = 1536;        // стоп-кран: трафик > 1,5 КБ/с на бота → облегчённый режим
const K_GOV_TICK = 8;          // стоп-кран: средний тик > 8 мс → облегчённый режим
const K_SELF_T = 10;           // своё подтверждение 0x10 — каждые 10 тиков (2 Гц)
const K_SAVE_T = 100;          // сохранение героев в хранилище — каждые 5 с
const K_HERO_R = 0.3;          // радиус тела героя (тайлы), как posFree в игре
const K_HYST = 225;            // гистерезис лимита AOI: новая сущность должна быть ближе на ~225 тайлов² (15 тайлов)
const K_F_OWN = 1;             // флаги 0x12: сущность этого клиента (остальным — обычный спавн)
const K_F_HERO = 2;            // флаги 0x12: герой (иначе монстр/босс)

// ---- RLE чанка (легенда mapRunEnc) → проходимость 32×32 ----
function kwWalkDecode(rle, walkCh) {
  const w = new Uint8Array(1024);
  let i = 0, q = 0;
  while (i < rle.length && q < 1024) {
    const ch = rle.charAt(i++);
    let n = 0;
    while (i < rle.length) { const c = rle.charCodeAt(i); if (c < 48 || c > 57) break; n = n * 10 + c - 48; i++; }
    if (!n) n = 1;
    const v = walkCh[ch] || 0;
    while (n-- > 0 && q < 1024) w[q++] = v;
  }
  return w;
}

// ---- Движение героя по маске ввода (биты 1/2/4/8 = W/S/A/D), как moveEnt в игре: скольжение по осям ----
// walkAt(tx, ty) → 0/1 (проходимость тайла). Функция общая для сервера и бота (предсказание совпадает точно).
function kwMove(walkAt, x, y, mask, speed, dt) {
  const mx = ((mask & 8) ? 1 : 0) - ((mask & 4) ? 1 : 0), my = ((mask & 2) ? 1 : 0) - ((mask & 1) ? 1 : 0);
  if (!mx && !my) return null;
  const k = (mx && my) ? 0.7071067811865476 : 1;
  const dx = mx * k * speed * dt, dy = my * k * speed * dt, r = K_HERO_R;
  const free = function (px, py) {
    return walkAt(Math.round(px + r), Math.round(py)) && walkAt(Math.round(px - r), Math.round(py)) &&
           walkAt(Math.round(px), Math.round(py + r)) && walkAt(Math.round(px), Math.round(py - r));
  };
  if (free(x + dx, y + dy)) return { x: x + dx, y: y + dy, mx: mx, my: my };
  if (dx && free(x + dx, y)) return { x: x + dx, y: y, mx: mx, my: 0 };
  if (dy && free(x, y + dy)) return { x: x, y: y + dy, mx: 0, my: my };
  return null;
}
// Ракурс (0 вниз, 1 вверх, 2 влево, 3 вправо) по вектору движения в осях тайлов (экран изометрии 2:1)
function kwDirOf(mx, my) {
  if (!mx && !my) return -1;
  const sx = mx - my, sy = (mx + my) * 0.5;
  if (Math.abs(sx) >= Math.abs(sy)) return sx < 0 ? 2 : 3;
  return sy < 0 ? 1 : 0;
}

function kingdomCreate(opt) {
  opt = opt || {};
  const t0 = Date.now();
  const M = rpgMap.rpgMapLoad(opt.map || 'war');
  const W = M.W, H = M.H, CW = (W + 31) >> 5, CH = (H + 31) >> 5;
  const cdata = new Map();          // key чанка -> {cx, cy, rle, objs, walk}
  for (let i = 0; i < M.chunks.length; i++) {
    const c = M.chunks[i];
    cdata.set(c[0] * 4096 + c[1], { cx: c[0], cy: c[1], rle: c[2], objs: c[3], walk: null });
  }
  const ents = new Map();           // id сущности -> сущность
  const chunkEnts = new Map();      // key чанка -> Set(сущностей)
  const players = new Map();        // pid -> клиент
  const hooks = [];                 // хуки после тика (in-process боты)
  const tickMs = [];
  const store = opt.store || null;
  const stat = { bytesOut: 0, pktsOut: 0, bytesIn: 0, pktsIn: 0, badPkts: 0, spawnN: 0, despawnN: 0, bytesCh: 0 };
  const kIn = {}, kAct = {};
  let nextId = 0, nextPid = 0, tick = 0, time = 0, timer = null;
  let lodArr = K_LOD, maxEnt = K_MAX_ENT;              // текущий режим (стоп-кран может включить облегчённый)
  let lodMon = K_LOD_MON;                              // LOD дельт монстров (фон — реже героев)
  let govLvl = 0, govWarm = 0, govBps = 0, govTick = 0;

  function chunkGet(cx, cy) {
    const key = cx * 4096 + cy;
    let c = cdata.get(key);
    if (!c) { c = { cx: cx, cy: cy, rle: '', objs: [], walk: null }; cdata.set(key, c); }
    if (!c.walk) c.walk = kwWalkDecode(c.rle, M.walkCh);
    return c;
  }
  function walkAt(tx, ty) {
    if (tx < 0 || ty < 0 || tx >= W || ty >= H) return 0;
    return chunkGet(tx >> 5, ty >> 5).walk[(ty & 31) * 32 + (tx & 31)];
  }
  function freeSpot(x, y) { return !!walkAt(Math.round(x), Math.round(y)); }
  function nearestWalk(x, y, maxR) {
    for (let r = 0; r <= maxR; r++) {
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const px = Math.round(x) + dx, py = Math.round(y) + dy;
        if (walkAt(px, py)) return { x: px, y: py };
      }
    }
    return { x: Math.round(x), y: Math.round(y) };
  }
  function chKeyOf(x, y) {
    const cx = Math.min(CW - 1, Math.max(0, Math.floor(x) >> 5)), cy = Math.min(CH - 1, Math.max(0, Math.floor(y) >> 5));
    return cx * 4096 + cy;
  }
  function addEnt(o) {
    const e = { id: ++nextId, kind: o.kind | 0, type: o.type | 0, x: o.x, y: o.y, dir: o.dir | 0,
                hp: o.hp == null ? 100 : o.hp, owner: o.owner || 0, key: 0 };
    e.key = chKeyOf(e.x, e.y);
    ents.set(e.id, e);
    let s = chunkEnts.get(e.key);
    if (!s) { s = new Set(); chunkEnts.set(e.key, s); }
    s.add(e);
    return e;
  }
  function delEnt(e) {
    const s = chunkEnts.get(e.key);
    if (s) s.delete(e);
    ents.delete(e.id);
  }
  function chUpd(e) {
    const k = chKeyOf(e.x, e.y);
    if (k === e.key) return;
    const s = chunkEnts.get(e.key);
    if (s) s.delete(e);
    e.key = k;
    let t = chunkEnts.get(k);
    if (!t) { t = new Set(); chunkEnts.set(k, t); }
    t.add(e);
  }

  // ИИ монстров (веха M7): LOD active/simulated/dormant, агр, dead reckoning — server/ai.js
  const monAi = AI.aiCreate({
    M: M, walkAt: walkAt, move: kwMove, dirOf: kwDirOf, chUpd: chUpd, ents: ents, players: players,
    aoi: K_AOI, gov: function () { return govLvl; }
  });

  // Монстры карты — сущности у точек спавнов (kind 1, тип 16 + номер в MON_ORDER), ИИ и LOD — server/ai.js
  (M.spawns || []).forEach(function (s) {
    const n = s.n || 1;
    for (let i = 0; i < n; i++) {
      const off = n > 1 ? (i - (n - 1) / 2) * 0.9 : 0;
      let x = s.x + off, y = s.y + (i % 2 ? 0.6 : -0.6);
      if (!freeSpot(x, y)) { const p = nearestWalk(x, y, 6); x = p.x; y = p.y; }
      monAi.add(addEnt({ kind: 1, type: M.monType[s.t] || 16, x: x, y: y, dir: 0, hp: 100, owner: 0 }));
    }
  });

  function sendTo(pl, view, ch) {
    pl.msg++; stat.pktsOut++; stat.bytesOut += view.length;
    if (ch) stat.bytesCh += view.length;               // статика чанков (0x15) — разовая, в стоп-кран не входит
    else pl.winB += view.length;                       // окно 1 с для стоп-крана по клиенту
    try { pl.send(view); } catch (e) { /* сокет закрылся — уйдёт по onClose */ }
  }
  function saveHero(pl) {
    if (!store) return;
    try {
      store.put({ id: pl.cid, name: pl.name, cls: pl.cls, x: Math.round(pl.ent.x * 4) / 4,
        y: Math.round(pl.ent.y * 4) / 4, hp: pl.ent.hp | 0, lvl: pl.lvl | 0 });
    } catch (e) { /* хранилище недоступно — не роняем тик */ }
  }

  // Вход игрока: opts {id, name, cls, x?, y?, send(u8), close()}. Возвращает ручку {onData, onClose, player}
  function join(o) {
    o = o || {};
    const pid = ++nextPid;
    const cls = (o.cls && M.classes[o.cls]) ? o.cls : 'warrior';
    let hero = null, x = o.x, y = o.y, hp = 100, lvl = 1;
    if (!(x >= 0) && store && o.id) { try { hero = store.get(o.id); } catch (e) { hero = null; } }
    if (hero && !(x >= 0)) { x = hero.x; y = hero.y; hp = hero.hp == null ? 100 : hero.hp; lvl = hero.lvl | 0 || 1; }
    if (!(x >= 0) || !freeSpot(x, y)) { const sp = nearestWalk(M.start.x, M.start.y, 8); x = sp.x; y = sp.y; }
    const ent = addEnt({ kind: 0, type: M.clsIndex[cls], x: x, y: y, dir: 0, hp: hp, owner: pid });
    const pl = {
      pid: pid, cid: String(o.id || ('p' + pid)).slice(0, 32), name: String(o.name || ('Герой-' + pid)).slice(0, 24),
      cls: cls, lvl: lvl, ent: ent, send: o.send || function () {}, close: o.close || function () {},
      mask: 0, seq: 0, inN: 0, actN: 0, msg: 0,
      vis: new Map(), sentCh: new Map(), cand: [], buf: [], ownSent: false, chcx: -1, chcy: -1, winB: 0
    };
    players.set(pid, pl);
    return {
      id: pl.cid, entId: ent.id, player: pl,
      onData: function (u8) { onData(pl, u8); },
      onClose: function () { leave(pl); }
    };
  }
  function leave(pl) {
    if (!players.has(pl.pid)) return;
    saveHero(pl);
    players.delete(pl.pid);
    delEnt(pl.ent);                              // остальные получат 0x13 на ближайшем тике (AOI)
    try { pl.close(); } catch (e) { /* уже закрыт */ }
  }
  function onData(pl, u8) {
    if (!u8 || !u8.length) return;
    stat.pktsIn++; stat.bytesIn += u8.length;
    try {
      const t = u8[0];
      if (t === MM.INPUT) {
        const o = MMOD.mmInputUnpack(u8, kIn);
        if (!o) return;
        pl.mask = o.mask; pl.seq = o.seq; pl.inN++;
      } else if (t === MM.ACT) {
        const o = MMOD.mmActUnpack(u8, kAct);
        if (o) pl.actN++;                        // умения/цель/взять — боевая логика в вехе M8
      }
    } catch (e) { stat.badPkts++; }
  }

  // AOI одного клиента: статика чанков (окно 3×3), спавн/деспавн, дельты с LOD, своё подтверждение
  function aoiStep(pl) {
    const e = pl.ent, pcx = Math.floor(e.x) >> 5, pcy = Math.floor(e.y) >> 5;
    // 1. Статика 0x15: чанки окна 3×3 вокруг героя (пришли один раз; вне кольца 2 — забываем и пришлём снова)
    if (pcx !== pl.chcx || pcy !== pl.chcy) {
      pl.chcx = pcx; pl.chcy = pcy;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const cx = pcx + dx, cy = pcy + dy;
        if (cx < 0 || cy < 0 || cx >= CW || cy >= CH) continue;
        const key = cx * 4096 + cy;
        if (pl.sentCh.has(key)) continue;
        pl.sentCh.set(key, tick);
        const c = chunkGet(cx, cy);
        sendTo(pl, MMOD.mmChunkPack(cx, cy, c.rle, c.objs, M.propIds), 1);
      }
      if (pl.sentCh.size > 64) {
        for (const kv of pl.sentCh) {
          const k = kv[0];
          if (Math.abs((k >> 12) - pcx) > 2 || Math.abs((k & 4095) - pcy) > 2) pl.sentCh.delete(k);
        }
      }
    }
    if (!pl.ownSent) {                           // своя сущность: клиент узнаёт свой id (флаг K_F_OWN)
      pl.ownSent = true;
      sendTo(pl, MMOD.mmSpawnPack(e.id, e.type, e.x, e.y, e.hp, K_F_OWN | K_F_HERO));
    }
    // 2. Видимое окно: сущности чанков радиуса K_AOI, ближние первыми, лимит K_MAX_ENT (с гистерезисом)
    const cand = pl.cand; cand.length = 0;
    for (let cy = pcy - K_AOI; cy <= pcy + K_AOI; cy++) {
      if (cy < 0 || cy >= CH) continue;
      for (let cx = pcx - K_AOI; cx <= pcx + K_AOI; cx++) {
        if (cx < 0 || cx >= CW) continue;
        const set = chunkEnts.get(cx * 4096 + cy);
        if (!set || !set.size) continue;
        const ring = Math.max(Math.abs(cx - pcx), Math.abs(cy - pcy));
        for (const o of set) {
          if (o.owner === pl.pid) continue;      // свой герой — только через 0x10
          const dx = o.x - e.x, dy = o.y - e.y, d2 = dx * dx + dy * dy;
          cand.push({ e: o, ring: ring, sc: pl.vis.has(o.id) ? d2 : d2 + K_HYST });
        }
      }
    }
    cand.sort(function (a, b) { return a.sc - b.sc; });
    if (cand.length > maxEnt) cand.length = maxEnt;
    for (let i = 0; i < cand.length; i++) {
      const o = cand[i].e, s = pl.vis.get(o.id);
      if (s) { s.seen = tick; s.ring = cand[i].ring; continue; }
      pl.vis.set(o.id, { x: Math.round(o.x * 4) / 4, y: Math.round(o.y * 4) / 4, dir: o.dir, hp: o.hp, seen: tick, ring: cand[i].ring });
      stat.spawnN++;
      sendTo(pl, MMOD.mmSpawnPack(o.id, o.type, o.x, o.y, o.hp, o.kind === 1 ? 0 : K_F_HERO));
    }
    for (const kv of pl.vis) {                   // деспавн: не попало в окно/лимит или сущность ушла
      if (kv[1].seen === tick) continue;
      pl.vis.delete(kv[0]);
      stat.despawnN++;
      sendTo(pl, MMOD.mmDespawnPack(kv[0]));
    }
    // 3. Дельты 0x11: кольцо ≤1 — 10 Гц, 2 — 5 Гц, 3 — 2 Гц; только изменившиеся; сдвиг int8 от прошлой посылки
    let bn = 0;
    for (let i = 0; i < cand.length; i++) {
      const o = cand[i].e, ring = cand[i].ring, s = pl.vis.get(o.id);
      if (!s) continue;
      const stepT = (o.kind === 1 ? lodMon : lodArr)[ring <= 1 ? 0 : Math.min(2, ring - 1)];
      if ((tick + o.id) % stepT !== 0) continue;  // разнос по тикам, чтобы не сыпать всё в один тик
      const qx = Math.round(o.x * 4) / 4, qy = Math.round(o.y * 4) / 4;
      if (s.x === qx && s.y === qy && s.dir === o.dir && s.hp === o.hp) continue;
      const it = pl.buf[bn] || (pl.buf[bn] = {});
      it.id = o.id; it.x = qx; it.y = qy; it.dir = o.dir;
      it.hp = (s.hp !== o.hp) ? o.hp : undefined;
      it.inst = 1; it.lx = s.x; it.ly = s.y;
      bn++;
      s.x = qx; s.y = qy; s.dir = o.dir; s.hp = o.hp;
    }
    if (bn) sendTo(pl, MMOD.mmDeltaPack(pl.buf, bn));
    // 4. Подтверждение своего героя 0x10 (2 Гц): по нему клиент сверяет предсказание
    if (tick % K_SELF_T === 0) {
      sendTo(pl, MMOD.mmSelfPack(pl.seq & 255, e.x, e.y, e.hp | 0, 100, e.dir, (pl.mask & 15) ? 1 : 0));
    }
  }

  function step(dt) {
    const t0 = process.hrtime.bigint();
    dt = dt || K_DT;
    tick++; time += dt;
    // 1. Движение героев по маске ввода: одинаковый dt — клиент предсказывает своё положение так же
    for (const pl of players.values()) {
      if (!(pl.mask & 15)) continue;
      const e = pl.ent, mv = kwMove(walkAt, e.x, e.y, pl.mask, M.classes[pl.cls].speed, dt);
      if (!mv) continue;
      e.x = mv.x; e.y = mv.y;
      const d = kwDirOf(mv.mx, mv.my);
      if (d >= 0) e.dir = d;
      chUpd(e);
    }
    // 1b. Монстры: LOD (active/simulated/dormant), агр, dead reckoning — до AOI, чтобы дельты ушли с новой позицией
    monAi.step(dt, tick);
    // 2. AOI, спавн/деспавн, дельты, своё подтверждение
    for (const pl of players.values()) aoiStep(pl);
    // 3. Сохранение героев (5 с)
    if (store && tick % K_SAVE_T === 0) for (const pl of players.values()) saveHero(pl);
    // 4. Метрики тика
    const ms = Number(process.hrtime.bigint() - t0) / 1e6;
    tickMs.push(ms); if (tickMs.length > 1200) tickMs.shift();
    // 5. Стоп-краны: раз в секунду сверяем трафик на бота и средний тик
    govStep();
    // 6. Хуки после тика (in-process боты: разбирают пакеты и шлют ввод на следующий тик)
    for (let i = 0; i < hooks.length; i++) hooks[i](dt);
    return ms;
  }

  // Стоп-краны (раздел 10 MMO_PLAN.md): трафик > 1,5 КБ/с на ЛЮБОГО бота (без разовой статики чанков) или средний тик > 8 мс
  // → облегчённый режим (LOD ≈8/4/2 Гц + лимит AOI 32); возврат к обычному — после 3 спокойных секунд подряд
  function govStep() {
    if (tick % K_TICK !== 0) return;
    const win = K_TICK * K_DT;
    let maxB = 0, np = players.size;
    for (const pl of players.values()) {
      const b = pl.winB / win;
      if (b > maxB) maxB = b;
      pl.winB = 0;
    }
    let s = 0, n = 0;
    for (let i = Math.max(0, tickMs.length - K_TICK); i < tickMs.length; i++) { s += tickMs[i]; n++; }
    govBps = np ? maxB : 0; govTick = n ? s / n : 0;
    if (!np) { govLvl = 0; govWarm = 0; }
    else if (govLvl === 0) { if (govBps > K_GOV_BPS || govTick > K_GOV_TICK) { govLvl = 1; govWarm = 0; } }
    else if (govBps < K_GOV_BPS * 0.6 && govTick < K_GOV_TICK * 0.5) {
      if (++govWarm >= 3) { govLvl = 0; govWarm = 0; }
    } else govWarm = 0;
    lodArr = govLvl ? K_LOD_LIGHT : K_LOD;
    lodMon = govLvl ? K_LOD_MON_LIGHT : K_LOD_MON;
    maxEnt = govLvl ? K_MAX_ENT_LIGHT : K_MAX_ENT;
  }

  function start() {
    if (timer) return;
    timer = setInterval(function () { step(K_DT); }, 1000 / K_TICK);
  }
  function stop() { if (timer) { clearInterval(timer); timer = null; } }

  function stats() {
    const arr = tickMs.slice().sort(function (a, b) { return a - b; });
    let sum = 0;
    for (let i = 0; i < arr.length; i++) sum += arr[i];
    const np = players.size;
    let vis = 0;
    for (const pl of players.values()) vis += pl.vis.size;
    const ms = monAi.stats();
    const mu = process.memoryUsage();
    return {
      map: opt.map || 'war', W: W, H: H, tick: tick, time: time, players: np, ents: ents.size,
      chunks: cdata.size, tickAvg: arr.length ? sum / arr.length : 0,
      tickP95: arr.length ? arr[Math.min(arr.length - 1, Math.floor(arr.length * 0.95))] : 0,
      tickMax: arr.length ? arr[arr.length - 1] : 0,
      bytesOut: stat.bytesOut, pktsOut: stat.pktsOut, bytesIn: stat.bytesIn, pktsIn: stat.pktsIn, badPkts: stat.badPkts,
      spawns: stat.spawnN, despawns: stat.despawnN, aoiAvg: np ? vis / np : 0,
      bpsBot: (np && time > 0) ? stat.bytesOut / time / np : 0, pktBot: (np && time > 0) ? stat.pktsOut / time / np : 0,
      gov: govLvl, govBps: govBps, govTick: govTick, lod: lodArr.slice(), lodMon: lodMon.slice(), maxEnt: maxEnt,
      monN: monAi.count(), monActive: ms.active, monSim: ms.sim, monDorm: ms.dorm,
      monMoves: ms.moves, monRepick: ms.repick, monResp: ms.resp,
      heapMB: Math.round(mu.heapUsed / 10485.76) / 100, rssMB: Math.round(mu.rss / 10485.76) / 100
    };
  }

  return {
    map: M, W: W, H: H, CW: CW, CH: CH, store: store,
    TICK: K_TICK, DT: K_DT,
    join: join, step: step, start: start, stop: stop, stats: stats,
    onStep: function (cb) { hooks.push(cb); return function () { const i = hooks.indexOf(cb); if (i >= 0) hooks.splice(i, 1); }; },
    players: function () { return players; }, ents: function () { return ents; },
    mon: monAi, walkAt: walkAt
  };
}

module.exports = {
  kingdomCreate: kingdomCreate, kwMove: kwMove, kwDirOf: kwDirOf, kwWalkDecode: kwWalkDecode,
  K_TICK: K_TICK, K_DT: K_DT, K_AOI: K_AOI, K_MAX_ENT: K_MAX_ENT, K_LOD: K_LOD, K_F_OWN: K_F_OWN, K_F_HERO: K_F_HERO,
  K_LOD_LIGHT: K_LOD_LIGHT, K_LOD_MON: K_LOD_MON, K_LOD_MON_LIGHT: K_LOD_MON_LIGHT,
  K_MAX_ENT_LIGHT: K_MAX_ENT_LIGHT, K_GOV_BPS: K_GOV_BPS, K_GOV_TICK: K_GOV_TICK
};
