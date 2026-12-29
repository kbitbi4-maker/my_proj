/* ===================== КОРОЛЕВСТВО ММО (server/kingdom.js) ===================== */
// Один шард-королевство: тик 20 Гц, карта из чанков 32×32 (server/rpg-map.js), сущности (герои + монстры карты
// с ИИ и LOD — server/ai.js), AOI окном чанков (радиус 3, лимит 48 сущностей), спавн/деспавн 0x12/0x13, дельты 0x11 с LOD 10/5/2 Гц
// (только изменившиеся, сдвиг int8 от прошлой позиции), своё подтверждение 0x10 (2 Гц), статика чанка 0x15 при
// входе в чанк. Бой и прокачка (M8): герой игрока и его прогресс считаются функциями «Ролевой» из песочницы
// (server/rpg-map.js fx: heroNew/heroRecalc/heroSkill/heroGainXp/giveReward/doCraft/questCheck); действия 0x05 —
// умение/цель/F/крафт/очко характеристики/выбор умения; урон монстрам и героям, смерть/респавн монстров
// (server/ai.js), опыт/золото/материалы/квесты — герою, события боя 0x14 в AOI, состояние героя/кошелька/квестов —
// пакетами 0x16 (только изменившиеся записи). Транспорт клиента — любой объект {send(u8)}: ws-сокет или in-process бот.
// СЕТЬ — модель Source/Dota 2: шард авторитетен (герои и монстры живут на его тиках, ИИ видит pl.ent, а не
// предсказание клиента); клиент предсказывает только своё движение (usercmd со seq), чужие сущности рисует
// интерполяцией по буферу точек с задержкой, а свои действия видит ответом шарда (события 0x14). Удар героя
// разрешается с лаг-компенсацией: позиции монстров перематываются на задержку обзора клиента (pl.lagView).
'use strict';
const MMOD = require('../common/mmod-bin.js');
const rpgMap = require('./rpg-map.js');
const AI = require('./ai.js');
const MM = MMOD.MM, MM_ACT = MMOD.MM_ACT, MM_EV = MMOD.MM_EV, MM_ST = MMOD.MM_ST, MM_ST_KIND = MMOD.MM_ST_KIND;

const K_TICK = 20;             // Гц тика королевства
const K_DT = 1 / K_TICK;
const K_AOI = 3;               // радиус AOI в чанках (видимость: окно 7×7; ближнее окно 3×3 — кольцо ≤1)
const K_MAX_ENT = 48;          // лимит сущностей на клиента (в бою 64 — этап 3)
const K_LOD = [2, 5, 12];      // тиков на отправку дельт: кольцо ≤1 → 10 Гц, 2 → 4 Гц, 3 → 1,7 Гц
const K_LOD_LIGHT = [3, 5, 10]; // облегчённый LOD стоп-крана: ≈8/4/2 Гц
const K_LOD_MON = [3, 8, 12];   // тиков на дельты МОНСТРОВ (kind 1): кольцо ≤1 → 6,7 Гц (бой и интерполяция), 2 → 2,5 Гц, 3 → 1,7 Гц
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
const K_HERO_DOWN = 10;        // с: павший герой встаёт (60% HP, 50% маны) — как heroDown «Ролевой»
const K_PARTY_R = 8;           // радиус отряда: лечение/баффы/щит достаются героям рядом (тайлы)
const K_IFRAMES = 0.32;        // с: неуязвимость героя после удара (как hurtHero «Ролевой»)
const K_SLOTS = ['basic', 'q', 'e', 'r'];   // слоты умений героя: 0 — обычная атака, 1..3 — Q/E/R
const K_IN_Q = 12;             // предел очереди ввода (0,6 с при 20 Гц): старые входы отбрасываются
const K_IN_DRAIN = 4;          // входов за тик (слив очереди после пачки из сети/туннеля), каждый со своим шагом 1/20 с
const K_LAG_MAX = 0.6;         // с: предел лаг-компенсации удара героя (перемотка позиций монстров)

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
// Шаг по вектору (рывок героя): та же проверка проходимости тела, что в kwMove, но направление любое
function kwStepVec(walkAt, x, y, ux, uy, dist) {
  const nx = x + ux * dist, ny = y + uy * dist, r = K_HERO_R;
  const ok = function (px, py) {
    return walkAt(Math.round(px + r), Math.round(py)) && walkAt(Math.round(px - r), Math.round(py)) &&
           walkAt(Math.round(px), Math.round(py + r)) && walkAt(Math.round(px), Math.round(py - r));
  };
  if (ok(nx, ny)) return { x: nx, y: ny };
  if (ux && ok(nx, y)) return { x: nx, y: y };
  if (uy && ok(x, ny)) return { x: x, y: ny };
  return null;
}

function kingdomCreate(opt) {
  opt = opt || {};
  const t0 = Date.now();
  const M = rpgMap.rpgMapLoad(opt.map || 'war', { file: opt.mapFile });
  const FX = M.fx || {}, RG = M.RG || null, PROPS = M.props || {};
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
  const stat = { bytesOut: 0, pktsOut: 0, bytesIn: 0, pktsIn: 0, badPkts: 0, spawnN: 0, despawnN: 0, bytesCh: 0,
                 castN: 0, hitN: 0, killN: 0, hurtN: 0, expN: 0 };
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

  // ИИ монстров (M7/M8): LOD active/simulated/dormant, агр, dead reckoning, удары по героям — server/ai.js
  const monAi = AI.aiCreate({
    M: M, walkAt: walkAt, move: kwMove, dirOf: kwDirOf, chUpd: chUpd, ents: ents, players: players,
    aoi: K_AOI, gov: function () { return govLvl; },
    ppos: function (pl) { return pl.ent; },                        // авторитетная позиция героя на шарде (не предсказание клиента)
    hit: function (e, pl, def) { hurtHero(pl, def.dmg || 5); }      // удар монстра: урон/смерть считает шард
  });
  const mons = monAi.list();

  // Монстры карты — сущности у точек спавнов (kind 1, тип 16 + номер в MON_ORDER), ИИ и LOD — server/ai.js
  function spawnMapMons() {
    const sp = M.spawns || [];
    for (let si = 0; si < sp.length; si++) {
      const s = sp[si], n = s.n || 1;
      for (let i = 0; i < n; i++) {
        const off = n > 1 ? (i - (n - 1) / 2) * 0.9 : 0;
        let x = s.x + off, y = s.y + (i % 2 ? 0.6 : -0.6);
        if (!freeSpot(x, y)) { const p = nearestWalk(x, y, 6); x = p.x; y = p.y; }
        monAi.add(addEnt({ kind: 1, type: M.monType[s.t] || 16, x: x, y: y, dir: 0, hp: 100, owner: 0 }));
      }
    }
  }
  spawnMapMons();

  function sendTo(pl, view, ch) {
    pl.msg++; stat.pktsOut++; stat.bytesOut += view.length;
    if (ch) stat.bytesCh += view.length;               // статика чанков (0x15) — разовая, в стоп-кран не входит
    else pl.winB += view.length;                       // окно 1 с для стоп-крана по клиенту
    try { pl.send(view); } catch (e) { /* сокет закрылся — уйдёт по onClose */ }
  }
  function saveHero(pl) {
    if (!store) return;
    try {
      const h = pl.h;
      store.put({ id: pl.cid, name: pl.name, cls: pl.cls, x: Math.round(pl.ent.x * 4) / 4,
        y: Math.round(pl.ent.y * 4) / 4, hp: MMOD.mmHpPct(h.hp, h.maxHp), lvl: h.level | 0,
        data: { cls: pl.cls, level: h.level | 0, xp: Math.floor(h.xp), xpNext: h.xpNext | 0, points: h.points | 0,
          str: h.str, dex: h.dex, int: h.int, vit: h.vit, skills: h.skills, abilPts: h.abilPts | 0,
          gear: h.gear, gold: pl.loot.gold | 0, mats: pl.loot.mats, kills: pl.kills | 0, questIdx: pl.questIdx | 0,
          opened: Object.keys(pl.opened).slice(0, 64) } });
    } catch (e) { /* хранилище недоступно — не роняем тик */ }
  }

  // ---- ГЕРОЙ ИГРОКА (логика «Ролевой» из песочницы): heroNew/heroRecalc/heroSkill/heroGainXp и др. ----
  // На время вызова функций добычи/крафта/квестов (они читают rg песочницы) подставляем в RG героя игрока
  function withRg(pl, fn) {
    if (!RG) return fn();
    RG.heroes = [pl.h]; RG.leader = 0; RG.loot = pl.loot; RG.killsTotal = pl.kills; RG.questIdx = pl.questIdx;
    RG.bossDead = false; RG.msg = ''; RG.msgT = 0;
    const r = fn(RG);
    pl.kills = RG.killsTotal; pl.questIdx = RG.questIdx;
    return r;
  }
  // Создать героя класса (heroNew «Ролевой») и поднять сохранённый прогресс (data из store)
  function heroInit(pl, s, startId) {
    const h = FX.heroNew(pl.cls, false, startId || '');
    h.auto = false; h.isPlayer = true; h.buffs = []; h.shield = 0; h.shieldT = 0;
    if (!h.cd) h.cd = { basic: 0, q: 0, e: 0, r: 0 };
    pl.loot = { gold: 0, mats: {} };
    pl.kills = 0; pl.questIdx = 0; pl.opened = {};
    if (s && typeof s === 'object') {
      if (s.level > 0) h.level = s.level | 0;
      h.xp = Math.max(0, s.xp | 0); h.xpNext = s.xpNext > 0 ? s.xpNext | 0 : FX.xpNeed(h.level);
      h.points = Math.max(0, s.points | 0);
      const stf = ['str', 'dex', 'int', 'vit'];
      for (let i = 0; i < 4; i++) if (s[stf[i]] > 0) h[stf[i]] = s[stf[i]] | 0;
      if (Array.isArray(s.skills) && s.skills.length) {          // умения: только из пула класса, порядок слотов
        const skl = [];
        for (let i = 0; i < s.skills.length && skl.length < 3; i++) {
          const q = s.skills[i];
          if (q && FX.abilityDef(pl.cls, q.id) && skl.length === i)
            skl.push({ id: q.id, rank: Math.max(1, Math.min(15, q.rank | 0)) });
        }
        if (skl.length) h.skills = skl;
      }
      h.abilPts = Math.max(0, s.abilPts | 0);
      if (s.gear && typeof s.gear === 'object') {
        const w = s.gear.weapon ? M.items[s.gear.weapon] : null, a = s.gear.armor ? M.items[s.gear.armor] : null;
        if (w && w.type === 'weapon' && (!w.cls || w.cls === pl.cls)) h.gear.weapon = s.gear.weapon;
        if (a && a.type === 'armor') h.gear.armor = s.gear.armor;
      }
      if (s.gold > 0) pl.loot.gold = s.gold | 0;
      if (s.mats && typeof s.mats === 'object') {
        for (const k in s.mats) if (M.mats.indexOf(k) >= 0 && s.mats[k] > 0) pl.loot.mats[k] = s.mats[k] | 0;
      }
      if (s.kills > 0) pl.kills = s.kills | 0;
      if (s.questIdx > 0) pl.questIdx = Math.min(M.quests.length, s.questIdx | 0);
      if (Array.isArray(s.opened)) for (let i = 0; i < s.opened.length && i < 64; i++) pl.opened[String(s.opened[i])] = 1;
    }
    FX.heroRecalc(h, true);                                     // полное здоровье/мана, производные статы
    pl.h = h; pl.lvl = h.level | 0;
  }

  // ---- Пакеты 0x16: состояние героя / кошелька / квестов; шлём только изменившиеся записи ----
  // Буферы записей переиспользуются (pl.bufH/bufL/bufQ), без замыканий; вызов — раз в 3 тика (≈7 Гц, разнос по pid)
  const ITEM_IX = {};                                    // id предмета -> номер в ITEMS + 1 (0 — пусто)
  for (let i = 0; i < M.itemIds.length; i++) ITEM_IX[M.itemIds[i]] = i + 1;
  const AB_IX = {};                                      // класс -> { id умения: (номер в пуле класса + 1) << 4 }
  const HD = M.heroDefs || {};
  for (const cls in M.classes) {
    const ab = (HD[cls] && HD[cls].abilities) || [], m = AB_IX[cls] = {};
    for (let i = 0; i < ab.length; i++) m[ab[i].id] = (i + 1) << 4;
  }
  function stPut(buf, n, k, v) {                         // запись (тег, значение) в переиспользуемый буфер
    const r = buf[n] || (buf[n] = {});
    r.k = k; r.v = v < 0 ? 0 : Math.round(v);
    return n + 1;
  }
  function diffSend(pl, kind, recs, n, prev) {           // отправить только изменившиеся записи (prev — прошлые значения)
    const out = pl.bufD;
    let m = 0;
    for (let i = 0; i < n; i++) {
      const r = recs[i];
      if (prev[r.k] === r.v) continue;
      prev[r.k] = r.v;
      const q = out[m] || (out[m] = {}); q.k = r.k; q.v = r.v; m++;
    }
    if (m) sendTo(pl, MMOD.mmStatsPack(kind, out, m));
    return m;
  }
  function syncStats(pl) {
    const h = pl.h, bh = pl.bufH;
    let n = 0;
    n = stPut(bh, n, MM_ST.LVL, h.level); n = stPut(bh, n, MM_ST.XP, Math.floor(h.xp)); n = stPut(bh, n, MM_ST.XPN, h.xpNext);
    n = stPut(bh, n, MM_ST.HP, Math.floor(h.hp)); n = stPut(bh, n, MM_ST.MP, Math.floor(h.mp));
    n = stPut(bh, n, MM_ST.MHP, h.maxHp); n = stPut(bh, n, MM_ST.MMP, h.maxMp);
    n = stPut(bh, n, MM_ST.STR, h.str); n = stPut(bh, n, MM_ST.DEX, h.dex);
    n = stPut(bh, n, MM_ST.INT, h.int); n = stPut(bh, n, MM_ST.VIT, h.vit);
    n = stPut(bh, n, MM_ST.PTS, h.points); n = stPut(bh, n, MM_ST.ABIL, h.abilPts);
    const ab = AB_IX[pl.cls] || {}, sk = h.skills || [];
    for (let i = 0; i < 3; i++) {
      const s = sk[i];
      n = stPut(bh, n, MM_ST.SQ + i, s ? ((ab[s.id] || 0) | Math.min(15, s.rank | 0)) : 0);
    }
    const gear = h.gear || {};
    n = stPut(bh, n, MM_ST.GW, ITEM_IX[gear.weapon] || 0); n = stPut(bh, n, MM_ST.GA, ITEM_IX[gear.armor] || 0);
    n = stPut(bh, n, MM_ST.DEAD, h.dead ? 1 : 0); n = stPut(bh, n, MM_ST.DOWN, h.dead ? Math.ceil(h.downT || 0) : 0);
    diffSend(pl, MM_ST_KIND.HERO, bh, n, pl.sentH);
    const bl = pl.bufL, l = pl.loot, mats = l.mats || {};
    n = stPut(bl, 0, 1, l.gold || 0);
    for (let i = 0; i < M.mats.length; i++) n = stPut(bl, n, 2 + i, mats[M.mats[i]] || 0);
    diffSend(pl, MM_ST_KIND.LOOT, bl, n, pl.sentL);
    const bq = pl.bufQ;
    n = stPut(bq, 0, 1, pl.questIdx || 0); n = stPut(bq, n, 2, pl.kills || 0);
    diffSend(pl, MM_ST_KIND.QUEST, bq, n, pl.sentQ);
  }

  // ---- События 0x14: бой видят все игроки в AOI точки (evNear), личные — только адресату (evSelf) ----
  function evNear(x, y, kind, id, val) {
    const cx = Math.floor(x) >> 5, cy = Math.floor(y) >> 5;
    for (const pl of players.values()) {
      const e = pl.ent;
      if (Math.abs((Math.floor(e.x) >> 5) - cx) > K_AOI || Math.abs((Math.floor(e.y) >> 5) - cy) > K_AOI) continue;
      sendTo(pl, MMOD.mmEventPack(kind, id, val));
    }
  }
  function evSelf(pl, kind, id, val) { sendTo(pl, MMOD.mmEventPack(kind, id, val)); }

  // ---- Бой: урон монстру (как damageMonster «Ролевой»), смерть, награда герою ----
  function hurtMonster(pl, m, dmg, sk, crit) {
    if (!m || m.dead) return 0;
    const def = monAi.defOf(m);
    let d = dmg;
    if (sk && sk.blest && def.undead) d *= 1.5;                // святой урон бьёт сильнее по нежити
    if (crit) d *= 1.75;
    const real = Math.max(1, Math.round(d));
    m.hpCur -= real;
    if (m.hpCur < 0) m.hpCur = 0;
    m.hp = Math.round(m.hpCur * 100 / (m.mhp || 1));
    if (sk && sk.slow) m.slow = Math.max(m.slow || 0, sk.slow);
    if (sk && sk.stun) m.stun = Math.max(m.stun || 0, sk.stun);
    m.tpl = pl; m.aggro = 1;                                   // монстр запоминает обидчика
    stat.hitN++;
    evNear(m.x, m.y, MM_EV.HIT, m.id, Math.min(65535, real));
    if (m.hpCur <= 0) killMon(m, pl);
    return real;
  }
  function killMon(m, pl) {
    if (m.dead) return;
    monAi.kill(m);                                             // таймер респавна у спавн-точки (20 с)
    stat.killN++;
    evNear(m.x, m.y, MM_EV.KILL, m.id, 0);
    if (pl && pl.h) rewardKill(pl, m);
  }
  // Награда за убийство: опыт/золото/материалы/квесты — функциями «Ролевой» (giveReward/questCheck)
  function rewardKill(pl, m) {
    const def = monAi.defOf(m);
    const lvl0 = pl.h.level, q0 = pl.questIdx;
    withRg(pl, function () {
      RG.killsTotal++;
      FX.giveReward({ xp: def.xp || 0, gold: def.gold || 0, mats: def.loot || null });
      FX.questCheck();
    });
    for (let q = q0; q < pl.questIdx; q++) evSelf(pl, MM_EV.QUEST, q, 0);
    if (pl.h.level > lvl0) {
      stat.expN++;
      evSelf(pl, MM_EV.LVL, pl.ent.id, pl.h.level);
    }
    pl.lvl = pl.h.level | 0;
  }
  // ---- Бой: урон герою от монстра (броня/щит/неуязвимость — как hurtHero «Ролевой») ----
  function hurtHero(pl, dmg) {
    const h = pl.h;
    if (!h || h.dead || pl.iframes > 0) return 0;
    const real = Math.max(1, Math.round(FX.heroMitigate(h, dmg)));
    let left = real;
    if (h.shield > 0) {                                        // ЩИТ гасит урон первым
      const abs = Math.min(h.shield, left);
      h.shield -= abs; left -= abs;
      if (h.shield <= 0) { h.shield = 0; h.shieldT = 0; }
      if (left <= 0) { pl.iframes = K_IFRAMES; return 0; }
    }
    h.hp -= left;
    if (h.hp < 0) h.hp = 0;
    pl.iframes = K_IFRAMES;
    pl.ent.hp = MMOD.mmHpPct(h.hp, h.maxHp);
    stat.hurtN++;
    evNear(pl.ent.x, pl.ent.y, MM_EV.HURT, pl.ent.id, Math.min(65535, real));
    if (h.hp <= 0) heroDown(pl);
    return left;
  }
  function heroDown(pl) {
    const h = pl.h;
    h.dead = true; h.downT = K_HERO_DOWN; h.shield = 0; h.shieldT = 0;
    evNear(pl.ent.x, pl.ent.y, MM_EV.DOWN, pl.ent.id, 0);
  }

  // ---- Умения героя (0x05 вид CAST): таблица и формулы «Ролевой» (heroSkill/abilScale/heroStats) ----
  const castBuf = [];
  // ---- Лаг-компенсация удара героя (как в Source/Dota 2): попадание проверяется по монстрам там, где их видел
  //      игрок — позиции перематываются на задержку обзора клиента (RTT + задержка интерполяции, pl.lagView).
  //      Сама симуляция (ИИ, движение) остаётся авторитетной и по перемотке не живёт.
  let lagBack = 0;                                             // тиков назад (0 — без перемотки)
  function mpos(m) { return lagBack > 0 ? monAi.posAt(m, lagBack) : m; }
  function nearMonsters(x, y, r, out) {                        // живые монстры в радиусе (с запасом на хитбокс)
    out.length = 0;
    for (let i = 0; i < mons.length; i++) {
      const m = mons[i];
      if (m.dead) continue;
      const p = mpos(m);
      const dx = p.x - x, dy = p.y - y, d = Math.sqrt(dx * dx + dy * dy);
      if (d <= r + Math.max(0, FX.rpgHitR(monAi.defOf(m)) - 0.35)) out.push(m);
    }
    return out;
  }
  function dealTo(pl, m, sk) {                                 // урон одной цели (физ./магия, крит, благо, станы)
    const st = pl.h.stats;
    const base = sk.mag ? st.mag : st.phys;
    const crit = Math.random() < st.crit;
    return hurtMonster(pl, m, base * (sk.mult || 1), sk, crit);
  }
  // Ближний бой/рассекающий: конус перед героем (цель по клику — без проверки угла)
  function castMelee(pl, sk, tgt) {
    const h = pl.h, e = pl.ent;
    const range = sk.range || h.def.range;
    const arcDot = Math.cos((sk.arc || 1.15) / 2);
    const maxT = sk.targets || 1;
    let hits = 0;
    nearMonsters(e.x, e.y, range + 0.9, castBuf);
    for (let i = 0; i < castBuf.length && hits < maxT; i++) {
      const m = castBuf[i], mp = mpos(m);
      const dx = mp.x - e.x, dy = mp.y - e.y, d = Math.hypot(dx, dy) || 0.001;
      if (d > range + FX.rpgHitR(monAi.defOf(m))) continue;
      if (m !== tgt && d > 0.7 && (dx * pl.faceX + dy * pl.faceY) / d < arcDot) continue;
      dealTo(pl, m, sk); hits++;
    }
    return hits;
  }
  // Дальний бой: стрелы/болты/огненный шар (blast — взрыв вокруг цели, count/pierce — соседние враги рядом)
  function castShoot(pl, sk, tgt) {
    const e = pl.ent;
    const range = sk.range || pl.h.def.range;
    if (!tgt) {                                                // без цели — ближайший враг в радиусе (спереди лучше)
      let best = null, bd = 1e9;
      nearMonsters(e.x, e.y, range + 0.4, castBuf);
      for (let i = 0; i < castBuf.length; i++) {
        const m = castBuf[i], mp = mpos(m), dx = mp.x - e.x, dy = mp.y - e.y, d = Math.hypot(dx, dy) || 0.001;
        const sc = d + ((dx * pl.faceX + dy * pl.faceY) / d < 0 ? 6 : 0);
        if (sc < bd) { bd = sc; best = m; }
      }
      tgt = best;
    }
    if (!tgt) return 0;
    const tp = mpos(tgt);
    const d0 = Math.hypot(tp.x - e.x, tp.y - e.y);
    if (d0 > range + 1.2) return 0;                            // вне дальности
    let hits = 0;
    dealTo(pl, tgt, sk); hits++;
    if (sk.blast) {                                            // огненный шар/метеор: взрыв по площади у цели
      nearMonsters(tp.x, tp.y, sk.blast, castBuf);
      for (let i = 0; i < castBuf.length; i++) if (castBuf[i] !== tgt) { dealTo(pl, castBuf[i], sk); hits++; }
    } else if (sk.pierce) {                                    // пробивающая: насквозь по линии выстрела до конца дальности
      const ux = (tp.x - e.x) / (d0 || 1), uy = (tp.y - e.y) / (d0 || 1);
      const maxD = range + 1.2, line = [];
      for (let i = 0; i < mons.length; i++) {
        const m = mons[i];
        if (m.dead || m === tgt) continue;
        const p = mpos(m), rx = p.x - e.x, ry = p.y - e.y;
        const t = rx * ux + ry * uy;
        if (t <= 0.3 || t > maxD) continue;
        if (Math.abs(rx * uy - ry * ux) > 0.9 + FX.rpgHitR(monAi.defOf(m))) continue;
        line.push({ m: m, t: t });
      }
      line.sort(function (a, b) { return a.t - b.t; });
      for (let i = 0, n = Math.min(line.length, sk.pierce); i < n; i++) { dealTo(pl, line[i].m, sk); hits++; }
    } else if ((sk.count || 1) > 1) {                          // залп: ещё враги рядом с целью
      nearMonsters(tp.x, tp.y, 1.6, castBuf);
      const extra = Math.min(Math.max(0, castBuf.length - 1), (sk.count || 1) - 1);
      for (let i = 0, n = 0; i < castBuf.length && n < extra; i++) {
        if (castBuf[i] === tgt) continue;
        dealTo(pl, castBuf[i], sk); hits++; n++;
      }
    }
    return hits;
  }
  // Нова: урон (и замедление/оглушение из таблицы умения) по всем врагам в радиусе вокруг героя
  function castNova(pl, sk) {
    const e = pl.ent;
    let hits = 0;
    nearMonsters(e.x, e.y, sk.radius || 2, castBuf);
    for (let i = 0; i < castBuf.length; i++) { dealTo(pl, castBuf[i], sk); hits++; }
    return hits;
  }
  // Рывок: герой едет к цели (или по направлению прицела) и бьёт всех на пути
  function castDash(pl, sk, tgt) {
    const e = pl.ent;
    let ux = pl.faceX, uy = pl.faceY, dist = sk.range || 4;
    if (tgt) {
      const tp = mpos(tgt), dx = tp.x - e.x, dy = tp.y - e.y, d = Math.hypot(dx, dy) || 1;
      ux = dx / d; uy = dy / d; dist = Math.min(dist, Math.max(0, d - 0.4));
    }
    const hitSet = [];
    let left = dist;
    while (left > 0.001) {
      const s = Math.min(0.3, left);
      const mv = kwStepVec(walkAt, e.x, e.y, ux, uy, s);
      if (!mv) break;
      e.x = mv.x; e.y = mv.y; left -= s;
      nearMonsters(e.x, e.y, 0.85, castBuf);
      for (let i = 0; i < castBuf.length; i++) {
        const m = castBuf[i];
        if (hitSet.indexOf(m) >= 0) continue;
        hitSet.push(m); dealTo(pl, m, sk);
      }
    }
    chUpd(e);
    return hitSet.length;
  }
  // Отряд рядом (радиус K_PARTY_R): лечение/баффы/щит — как у «Ролевой» для всего отряда
  function forParty(pl, fn) {
    const e = pl.ent;
    for (const o of players.values()) {
      if (!o.h || o.h.dead) continue;
      if (Math.hypot(o.ent.x - e.x, o.ent.y - e.y) > K_PARTY_R) continue;
      fn(o);
    }
  }
  function castHeal(pl, sk) {
    forParty(pl, function (o) {
      const add = o.h.maxHp * (sk.amount || 0.4);
      o.h.hp = Math.min(o.h.maxHp, o.h.hp + add);
      evNear(o.ent.x, o.ent.y, MM_EV.HEAL, o.ent.id, Math.round(add));
    });
  }
  function castBuff(pl, sk) {
    const b = sk.buff || {};
    forParty(pl, function (o) { FX.heroBuffAdd(o.h, b, b.dur || 6); });
  }
  function castShield(pl, sk) {
    const one = function (o) {
      o.h.shield = Math.max(o.h.shield || 0, Math.round(o.h.maxHp * (sk.shield || 0.3)));
      o.h.shieldT = Math.max(o.h.shieldT || 0, sk.dur || 8);
    };
    if (sk.party) forParty(pl, one); else one(pl);
  }
  // Применить умение/атаку (0x05 CAST): проверки КД/маны — как heroTryCast «Ролевой», эффект — сразу
  function cast(pl, slotI, tgtId) {
    const h = pl.h, slot = K_SLOTS[slotI | 0];
    if (!h || h.dead || !slot || !FX.heroSkill) return false;
    const sk = FX.heroSkill(h, slot);
    if (!sk) { evSelf(pl, MM_EV.NOMANA, 0, slotI | 0); return false; }
    if ((h.cd[slot] || 0) > 0) { evSelf(pl, MM_EV.NOMANA, 1, slotI | 0); return false; }
    if (sk.mp && h.mp < sk.mp) { evSelf(pl, MM_EV.NOMANA, 2, slotI | 0); return false; }
    if (sk.mp) h.mp -= sk.mp;
    const kind = sk.kind;
    const instant = kind === 'dash' || kind === 'nova' || kind === 'heal' || kind === 'buff' || kind === 'shield';
    h.cd[slot] = (sk.cd || h.def.basic.cd) / (instant ? 1 : ((h.stats && h.stats.aspd) || 1));
    const e = pl.ent;
    lagBack = Math.max(0, Math.round((pl.lagView || 0) * K_TICK));   // перемотка монстров на задержку обзора клиента
    let tgt = tgtId ? ents.get(tgtId) : null;
    if (tgt && (tgt.kind !== 1 || tgt.dead)) tgt = null;
    let fx = pl.faceX || 0, fy = pl.faceY || 1;
    if (tgt) { const tp = mpos(tgt), dx = tp.x - e.x, dy = tp.y - e.y, d = Math.hypot(dx, dy) || 1; fx = dx / d; fy = dy / d; }
    else if (pl.aimAng != null) { fx = Math.cos(pl.aimAng); fy = Math.sin(pl.aimAng); }
    pl.faceX = fx; pl.faceY = fy;
    const dr = kwDirOf(fx, fy);
    if (dr >= 0) e.dir = dr;
    stat.castN++; pl.actCast++;
    evNear(e.x, e.y, MM_EV.CAST, e.id, slotI | 0);
    let hits = 0;
    if (kind === 'melee' || kind === 'cleave') hits = castMelee(pl, sk, tgt);
    else if (kind === 'dash') hits = castDash(pl, sk, tgt);
    else if (kind === 'shot' || kind === 'bolt' || kind === 'volley' || kind === 'fireball') hits = castShoot(pl, sk, tgt);
    else if (kind === 'nova') hits = castNova(pl, sk);
    else if (kind === 'heal') castHeal(pl, sk);
    else if (kind === 'buff') castBuff(pl, sk);
    else if (kind === 'shield') castShield(pl, sk);
    if (hits && sk.selfHeal) {                                 // само-лечение от умения (доля HP за попадание)
      const add = h.maxHp * sk.selfHeal;
      h.hp = Math.min(h.maxHp, h.hp + add);
      evSelf(pl, MM_EV.HEAL, e.id, Math.round(add));
    }
    lagBack = 0;
    return true;
  }

  // ---- Взаимодействие F (0x05 USE): объекты чанка рядом с героем — костёр/кузница/сундук ----
  function nearProp(x, y, act, maxD) {
    const tx = Math.round(x), ty = Math.round(y), cx = tx >> 5, cy = ty >> 5;
    let best = null, bd = maxD || 2.2;
    for (let ccy = cy - 1; ccy <= cy + 1; ccy++) for (let ccx = cx - 1; ccx <= cx + 1; ccx++) {
      const c = cdata.get(ccx * 4096 + ccy);
      if (!c) continue;
      const objs = c.objs || [];
      for (let i = 0; i < objs.length; i++) {
        const o = objs[i], arr = Array.isArray(o);
        const k = arr ? o[0] : o.k, ox = arr ? o[1] : o.x, oy = arr ? o[2] : o.y;
        const def = PROPS[k];
        if (!def || def.act !== act) continue;
        const d = Math.hypot(ox - x, oy - y);
        if (d < bd) { bd = d; best = { k: k, x: ox, y: oy }; }
      }
    }
    return best;
  }
  function interact(pl) {
    const e = pl.ent, h = pl.h;
    const fire = nearProp(e.x, e.y, 'rest', 2.2);
    if (fire) {                                                // костёр — отдых: полное здоровье и мана
      h.hp = h.maxHp; h.mp = h.maxMp; h.dead = false; h.downT = 0;
      pl.ent.hp = 100;
      evSelf(pl, MM_EV.REST, 0, 0);
      evNear(fire.x, fire.y, MM_EV.HEAL, e.id, Math.round(h.maxHp * 0.4));
      return;
    }
    const forge = nearProp(e.x, e.y, 'craft', 2.2);
    if (forge) { evSelf(pl, MM_EV.FORGE, 0, 0); return; }      // кузница — клиент открывает панель крафта
    const chest = nearProp(e.x, e.y, 'chest', 2.0);
    if (chest) {
      const key = Math.round(chest.x) + ',' + Math.round(chest.y);
      if (pl.opened[key]) { evSelf(pl, MM_EV.CHEST, 0, 0); return; }
      pl.opened[key] = 1;
      const gold = 25 + Math.floor(Math.random() * 35);
      const m1 = M.mats[Math.floor(Math.random() * M.mats.length) % M.mats.length] || 'iron';
      const cnt = 1 + Math.floor(Math.random() * 2);
      withRg(pl, function () {
        RG.loot.gold += gold;
        RG.loot.mats[m1] = (RG.loot.mats[m1] || 0) + cnt;
      });
      evSelf(pl, MM_EV.CHEST, 1, gold);
      return;
    }
    evSelf(pl, MM_EV.CHEST, 0, 0);                              // рядом нечего взаимодействовать
  }
  // Действия клиента 0x05: умение/цель/F/крафт/очко характеристики/выбор умения
  function doAct(pl, kind, slot, id) {
    const h = pl.h;
    if (!h) return;
    if (kind === MM_ACT.CAST) cast(pl, slot, id);
    else if (kind === MM_ACT.TARGET) pl.aimEnt = id | 0;
    else if (kind === MM_ACT.USE) interact(pl);
    else if (kind === MM_ACT.STAT) {
      const st = M.statOrder[slot | 0];
      if (st && FX.heroSpend(h, st)) pl.actUse++;
    } else if (kind === MM_ACT.ABIL) {
      const ab = (h.def && h.def.abilities) || [];
      const a = ab[(id | 0) - 1];
      if (a && FX.applyAbilityPick(h, a.id, !!slot)) pl.actUse++;
    } else if (kind === MM_ACT.CRAFT) {
      const rec = M.recipes[slot | 0];                           // номер рецепта — в поле slot
      if (!rec) return;
      let okc = false;
      withRg(pl, function () { okc = FX.doCraft(rec); });
      if (okc) { pl.actUse++; evSelf(pl, MM_EV.CRAFT, slot | 0, 0); }
    }
  }

  // Вход игрока: opts {id, name, cls, sk?, x?, y?, send(u8), close()}. Возвращает ручку {onData, onClose, player}
  function join(o) {
    o = o || {};
    const pid = ++nextPid;
    const cls = (o.cls && M.classes[o.cls]) ? o.cls : 'warrior';
    let hero = null, x = o.x, y = o.y;
    if (!(x >= 0) && store && o.id) { try { hero = store.get(o.id); } catch (e) { hero = null; } }
    if (hero && !(x >= 0)) { x = hero.x; y = hero.y; }
    if (!(x >= 0) || !freeSpot(x, y)) { const sp = nearestWalk(M.start.x, M.start.y, 8); x = sp.x; y = sp.y; }
    const ent = addEnt({ kind: 0, type: M.clsIndex[cls], x: x, y: y, dir: 0, hp: 100, owner: pid });
    const pl = {
      pid: pid, cid: String(o.id || ('p' + pid)).slice(0, 32), name: String(o.name || ('Герой-' + pid)).slice(0, 24),
      cls: cls, lvl: 1, ent: ent, send: o.send || function () {}, close: o.close || function () {},
      mask: 0, seq: 0, inN: 0, actN: 0, actCast: 0, actUse: 0, msg: 0, aimAng: null, aimEnt: 0,
      vis: new Map(), sentCh: new Map(), cand: [], buf: [], ownSent: false, chcx: -1, chcy: -1, winB: 0,
      h: null, loot: null, kills: 0, questIdx: 0, opened: {}, iframes: 0, faceX: 0, faceY: 1,
      sentH: [], sentL: [], sentQ: [], bufH: [], bufL: [], bufQ: [], bufD: [],
      lagView: 0,                                                // задержка обзора клиента (RTT + интерполяция), с — лаг-компенсация удара
      qm: new Uint8Array(32), qs: new Uint16Array(32), qh: 0, qt: 0     // очередь входов (маска + seq), один вход за тик
    };
    heroInit(pl, (hero && hero.data && hero.data.cls === cls) ? hero.data : null, o.sk);
    ent.hp = MMOD.mmHpPct(pl.h.hp, pl.h.maxHp);
    players.set(pid, pl);
    syncStats(pl);                                             // полное состояние героя/кошелька/квестов (0x16)
    sendTo(pl, MMOD.mmModelsPack(modelsList()));               // таблица моделей 0x19 (dev-режим: варианты/размеры)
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
    delEnt(pl.ent);                                            // остальные получат 0x13 на ближайшем тике (AOI)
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
        // Вход кладём в очередь: шард тратит РОВНО один присланный вход за тик (как usercmd в Quake/Valve) —
        // тогда предсказание клиента (шаг 1/20 с на вход) совпадает с шардом шаг-в-шаг при любой задержке сети.
        if (pl.qt - pl.qh >= K_IN_Q) pl.qh++;                  // очередь переполнена — самый старый вход прочь
        pl.qm[pl.qt & 31] = o.mask; pl.qs[pl.qt & 31] = o.seq; pl.qt++;
        pl.inN++;
        pl.aimAng = o.aim >= 255 ? null : o.aimAng;            // прицел (радианы в осях тайлов) или авто-цель
        pl.lagView = Math.min(K_LAG_MAX, (o.flags & 255) / 100); // задержка обзора клиента (RTT + интерполяция), с
      } else if (t === MM.ACT) {
        const o = MMOD.mmActUnpack(u8, kAct);
        if (!o) return;
        pl.actN++;
        doAct(pl, o.kind, o.slot, o.id);                       // умение/цель/F/крафт/очко/выбор умения (M8)
      }
    } catch (e) { stat.badPkts++; }
  }

  // AOI одного клиента: статика чанков (окно 3×3), спавн/деспавн, дельты с LOD, своё подтверждение, статы 0x16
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
    // 2. Видимое окно: сущности чанков радиуса K_AOI, ближние первыми, лимит K_MAX_ENT (с гистерезисом);
    //    павшие монстры из окна убираются (деспавн), при респавне придут заново спавном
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
          if (o.kind === 1 && o.dead) continue;  // павший монстр скрыт до респавна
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
    // 3. Дельты 0x11: кольцо ≤1 — 10 Гц, 2 — 4–5 Гц, 3 — 2 Гц; только изменившиеся; сдвиг int8 от прошлой посылки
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
    // 4. Подтверждение своего героя 0x10 (2 Гц): по нему клиент сверяет предсказание; res — мана %
    if (tick % K_SELF_T === 0) {
      sendTo(pl, MMOD.mmSelfPack(pl.seq & 255, e.x, e.y, e.hp | 0,
        MMOD.mmHpPct(pl.h.mp, pl.h.maxMp), e.dir, (pl.mask & 15) ? 1 : 0));
    }
    // 5. Статы 0x16: только изменившиеся записи (герой / кошелёк / квесты)
    if ((tick + pl.pid) % 3 === 0) syncStats(pl);             // ≈7 Гц, разнос по тикам между игроками
  }

  function step(dt) {
    const t0 = process.hrtime.bigint();
    dt = dt || K_DT;
    tick++; time += dt;
    // 1. Таймеры героев: неуязвимость, КД умений, баффы/щит, падение и регенерация (как updateHeroes «Ролевой»)
    for (const pl of players.values()) {
      const h = pl.h, e = pl.ent;
      if (pl.iframes > 0) pl.iframes -= dt;
      for (let i = 0; i < K_SLOTS.length; i++) { const sl = K_SLOTS[i]; if (h.cd[sl] > 0) h.cd[sl] -= dt; }
      if (h.buffs && h.buffs.length) {
        let gone = false;
        for (let i = h.buffs.length - 1; i >= 0; i--) {
          h.buffs[i].t -= dt;
          if (h.buffs[i].t <= 0) { h.buffs.splice(i, 1); gone = true; }
        }
        if (gone) FX.heroRecalc(h, false);                     // бафф кончился — броня/урон/реген пересчитаны
      }
      if (h.shieldT > 0) { h.shieldT -= dt; if (h.shieldT <= 0) { h.shieldT = 0; h.shield = 0; } }
      if (h.dead) {                                            // павший герой встаёт через K_HERO_DOWN (60% HP)
        h.downT -= dt;
        if (h.downT <= 0) {
          h.dead = false; h.hp = Math.round(h.maxHp * 0.6); h.mp = Math.round(h.maxMp * 0.5);
          pl.iframes = 1;
          evNear(e.x, e.y, MM_EV.UP, e.id, 0);
        }
      } else {
        const regenMp = 1.1 + (pl.cls === 'mage' ? 1.4 : pl.cls === 'cleric' ? 1.0 : 0);
        h.mp = Math.min(h.maxMp, h.mp + regenMp * dt);
        h.hp = Math.min(h.maxHp, h.hp + (0.35 + ((h.stats && h.stats.regen) || 0)) * dt);
      }
      e.hp = MMOD.mmHpPct(h.hp, h.maxHp);
    }
    // 2. Движение героев: входы из очереди pl.qm/qs, каждый — шаг kwMove с dt=1/20 с (как у клиента, поэтому его
    //    предсказание совпадает с шардом). За тик сливаем до K_IN_DRAIN входов: сеть (особенно туннель/высокий пинг)
    //    отдаёт пакеты пачками — при «строго один вход за тик» очередь копилась и вход применялся через ~0,6 с.
    for (const pl of players.values()) {
      if (pl.qh === pl.qt) { pl.mask = 0; continue; }          // ввода нет (клиент молчит) — герой стоит
      const e = pl.ent;
      let n = 0;
      while (pl.qh !== pl.qt && n < K_IN_DRAIN) {
        const mask = pl.qm[pl.qh & 31];
        pl.seq = pl.qs[pl.qh & 31]; pl.qh++;
        pl.mask = mask; n++;
        if (!(mask & 15)) continue;
        const mv = kwMove(walkAt, e.x, e.y, mask, M.classes[pl.cls].speed, K_DT);
        if (!mv) continue;
        e.x = mv.x; e.y = mv.y;
        const d = kwDirOf(mv.mx, mv.my);
        if (d >= 0) e.dir = d;
        const l = Math.hypot(mv.mx, mv.my) || 1;
        pl.faceX = mv.mx / l; pl.faceY = mv.my / l;
        chUpd(e);
      }
    }
    // 3. Монстры: LOD (active/simulated/dormant), агр, преследование и удары по героям — до AOI
    monAi.step(dt, tick);
    // 4. AOI, спавн/деспавн, дельты, своё подтверждение, статы 0x16
    for (const pl of players.values()) aoiStep(pl);
    // 5. Сохранение героев (5 с)
    if (store && tick % K_SAVE_T === 0) for (const pl of players.values()) saveHero(pl);
    // 6. Метрики тика
    const ms = Number(process.hrtime.bigint() - t0) / 1e6;
    tickMs.push(ms); if (tickMs.length > 1200) tickMs.shift();
    // 7. Стоп-краны: раз в секунду сверяем трафик на бота и средний тик
    govStep();
    // 8. Хуки после тика (in-process боты: разбирают пакеты и шлют ввод на следующий тик)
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

  /* ---------- DEV-РЕЖИМ (этап D): правка карты/таблиц/моделей на живом шарде (server/dev.js) ---------- */
  // Размеры моделей: в «Ролевой» size лежит на модели (RPG_MODELS), которой в песочнице шарда нет — держим
  // свою таблицу «модель -> size» и рассылаем её клиентам пакетом 0x19 (применяют через tuneSetVal).
  const modelSizes = {};
  const HERO_ORDER_D = M.heroOrder || [], MON_ORDER_D = M.monOrder || [], BOSS_IDS_D = M.bossIds || [];
  const TUNE_H = ['dmg', 'mag', 'speed', 'range', 'str', 'dex', 'int', 'vit', 'cd', 'size', 'body'];
  const TUNE_M = ['hp', 'dmg', 'speed', 'range', 'atkCd', 'xp', 'gold', 'size', 'body'];
  function tuneDef(kind, id) {
    if (kind === 'hero') return (M.heroDefs && M.heroDefs[id]) || null;
    if (kind === 'boss') return (M.bosses && M.bosses[id]) || null;
    return (M.monsters && M.monsters[id]) || null;
  }
  function tuneClamp(v, a, b) { v = +v; if (!isFinite(v)) v = a; return v < a ? a : (v > b ? b : v); }
  function tuneField(kind, id, k) {
    const def = tuneDef(kind, id);
    if (!def) return 0;
    if (k === 'model') return def.model || '';
    if (k === 'size') return modelSizes[def.model] != null ? modelSizes[def.model] : 1;
    if (k === 'body') return def.body == null ? 1 : def.body;
    return FX.tuneGetVal(kind, id, k);
  }
  function tuneSet(kind, id, k, v) {
    const def = tuneDef(kind, id);
    if (!def) return;
    if (k === 'model') { if (typeof v === 'string' && v) def.model = v; return; }
    if (k === 'size') { modelSizes[def.model] = Math.round(tuneClamp(v, 0.2, 4) * 100) / 100; return; }
    if (k === 'body') { const n = Math.round(tuneClamp(v, 0.2, 5) * 100) / 100; if (n === 1) delete def.body; else def.body = n; return; }
    FX.tuneSetVal(kind, id, k, +v);          // числа — теми же правилами, что редактор «Ролевой» (basic.cd, base.str…)
  }
  function devTuneSnap() {
    const snap = { hero: {}, mon: {}, boss: {} };
    const fill = function (kind, ids, fields) {
      for (let i = 0; i < ids.length; i++) {
        const id = ids[i], o = snap[kind][id] = {};
        for (let j = 0; j < fields.length; j++) o[fields[j]] = tuneField(kind, id, fields[j]);
        o.model = tuneField(kind, id, 'model');
      }
    };
    fill('hero', HERO_ORDER_D, TUNE_H);
    fill('mon', MON_ORDER_D, TUNE_M);
    fill('boss', BOSS_IDS_D, TUNE_M);
    return snap;
  }
  // Пересчёт живого мира под новые таблицы: скорость классов, HP/скорость живых монстров (та же доля HP),
  // статы героев + полная рассылка 0x16 (sentH сброшен — записи уйдут заново).
  function tuneRefresh() {
    for (const cls in M.classes) M.classes[cls].speed = (M.heroDefs[cls] && M.heroDefs[cls].speed) || 5.8;
    const list = monAi.list();
    for (let i = 0; i < list.length; i++) {
      const m = list[i], def = monAi.defOf(m);
      const ratio = m.mhp > 0 ? m.hpCur / m.mhp : 1;
      m.mhp = def.hp > 0 ? def.hp : 1;
      m.spd = def.speed || m.spd;
      if (m.dead) { m.hpCur = 0; m.hp = 0; }
      else { m.hpCur = Math.max(1, Math.min(m.mhp, Math.round(m.mhp * ratio))); m.hp = Math.round(m.hpCur * 100 / m.mhp); }
    }
    for (const pl of players.values()) {
      const h = pl.h;
      if (!h) continue;
      FX.heroRecalc(h, false);
      if (h.hp > h.maxHp) h.hp = h.maxHp;
      if (h.mp > h.maxMp) h.mp = h.maxMp;
      h.xpNext = FX.xpNeed(h.level);
      pl.sentH = []; pl.sentL = [];
    }
  }
  // Таблица моделей (0x19): герои (номер вида = clsIndex) и монстры (номер = MON_ORDER)
  function modelsList() {
    const out = [];
    for (let i = 0; i < HERO_ORDER_D.length; i++) {
      const id = HERO_ORDER_D[i], def = M.heroDefs[id] || {};
      out.push({ kind: 0, ix: M.clsIndex[id] | 0, model: def.model || '', size: tuneField('hero', id, 'size'), body: tuneField('hero', id, 'body') });
    }
    for (let i = 0; i < MON_ORDER_D.length; i++) {
      const id = MON_ORDER_D[i], def = M.monsters[id] || {};
      out.push({ kind: 1, ix: i, model: def.model || '', size: tuneField('mon', id, 'size'), body: tuneField('mon', id, 'body') });
    }
    return out;
  }
  function broadcastModels() {
    const list = modelsList();
    for (const pl of players.values()) sendTo(pl, MMOD.mmModelsPack(list));
  }
  // POST /dev/tune: снимок таблиц редактора персонажей (числа + model + size + body) → таблицы шарда
  function devTuneApply(snap) {
    if (!snap || typeof snap !== 'object') return { ok: 0, err: 'нужен снимок таблиц' };
    const t0 = Date.now();
    let n = 0;
    ['hero', 'mon', 'boss'].forEach(function (kind) {
      const part = snap[kind] || {};
      for (const id in part) {
        const f = part[id];
        if (!f || typeof f !== 'object' || !tuneDef(kind, id)) continue;
        if (typeof f.model === 'string' && f.model) { tuneSet(kind, id, 'model', f.model); n++; }   // модель — до size
        for (const k in f) {
          if (k === 'model' || typeof f[k] !== 'number' || !isFinite(f[k])) continue;
          tuneSet(kind, id, k, f[k]); n++;
        }
      }
    });
    tuneRefresh();
    broadcastModels();
    stat.tuneN = (stat.tuneN || 0) + 1;
    return { ok: 1, fields: n, ms: Date.now() - t0 };
  }
  // POST /dev/model: вариант модели/размер/тело одного персонажа (клиенты узнают таблицей 0x19 — без перезахода)
  function devModelSet(o) {
    o = o || {};
    const kind = o.kind === 'hero' ? 'hero' : (o.kind === 'boss' ? 'boss' : 'mon');
    const id = String(o.id || '');
    if (!tuneDef(kind, id)) return { ok: 0, err: 'нет персонажа ' + kind + ':' + id };
    if (typeof o.model === 'string' && o.model) tuneSet(kind, id, 'model', o.model);
    if (o.size != null && isFinite(+o.size)) tuneSet(kind, id, 'size', o.size);
    if (o.body != null && isFinite(+o.body)) tuneSet(kind, id, 'body', o.body);
    tuneRefresh();
    broadcastModels();
    return { ok: 1, kind: kind, id: id, model: tuneField(kind, id, 'model'), size: tuneField(kind, id, 'size'),
             body: tuneField(kind, id, 'body') };
  }
  // GET /dev/map: текущая карта шарда в формате v3 (чанки 32×32, спавны, старт)
  function devMapJSON() {
    const chunks = [];
    for (const c of cdata.values()) {
      if (!c.rle && !(c.objs && c.objs.length)) continue;
      chunks.push([c.cx, c.cy, c.rle || '', c.objs || []]);
    }
    const sp = [];
    for (let i = 0; i < (M.spawns || []).length; i++) { const s = M.spawns[i]; sp.push({ t: s.t, x: s.x, y: s.y, n: s.n || 1 }); }
    return {
      v: 3, name: M.name, w: W, h: H, chunks: chunks, spawns: sp,
      boss: M.boss ? { t: M.boss.t, x: M.boss.x, y: M.boss.y } : null,
      start: { x: M.start.x, y: M.start.y }
    };
  }
  // POST /dev/map: применить карту v3 на живой шард — чанки (тайлы + объекты), спавны, старт;
  // монстры пересоздаются по новым спавнам (клиенты получат 0x13/0x12), в зоне — обновлённые чанки 0x15.
  // Герой в новых стенах НЕ телепортируется — просто не может пройти (kwMove проверяет walkAt).
  function applyMap(json) {
    if (!json || json.v !== 3 || !json.chunks) return { ok: 0, err: 'нужен формат карты v3' };
    if ((json.w | 0) !== W || (json.h | 0) !== H) return { ok: 0, err: 'размер карты не совпадает с шардом (' + W + 'x' + H + ')' };
    const t0 = Date.now();
    cdata.clear();
    const chs = json.chunks;
    for (let i = 0; i < chs.length; i++) {
      const c = chs[i];
      if (!c || c.length < 2) continue;
      const cx = c[0] | 0, cy = c[1] | 0;
      if (cx < 0 || cy < 0 || cx >= CW || cy >= CH) continue;
      cdata.set(cx * 4096 + cy, { cx: cx, cy: cy, rle: String(c[2] || ''), objs: Array.isArray(c[3]) ? c[3] : [], walk: null });
    }
    const sp = [];
    for (let i = 0; i < (json.spawns || []).length; i++) {
      const s = json.spawns[i];
      if (s && M.monType[s.t] != null) sp.push({ t: s.t, x: +s.x || 0, y: +s.y || 0, n: Math.max(1, s.n | 0) || 1 });
    }
    M.spawns = sp;
    if (json.start && isFinite(+json.start.x) && isFinite(+json.start.y)) M.start = { x: +json.start.x, y: +json.start.y };
    M.boss = json.boss ? { t: json.boss.t, x: +json.boss.x || 0, y: +json.boss.y || 0 } : null;
    M.chunks = chs;
    for (let i = 0; i < mons.length; i++) if (ents.has(mons[i].id)) delEnt(mons[i]);   // старые сущности монстров
    monAi.clear();
    spawnMapMons();
    for (const pl of players.values()) { pl.sentCh.clear(); pl.chcx = -1; pl.chcy = -1; }   // окно 0x15 заново
    stat.mapN = (stat.mapN || 0) + 1;
    return { ok: 1, chunks: cdata.size, spawns: sp.length, mons: monAi.count(), ms: Date.now() - t0 };
  }

  function start() {
    if (timer) return;
    // Тик 20 Гц по НАСТЕННЫМ часам с коррекцией дрейфа: setInterval(50) на Windows из-за гранулярности таймера
    // срабатывает через ~62 мс (16–17 Гц) — шард отставал от клиента (он шлёт входы ровно 20 Гц, накапливая
    // реальное время кадров), очередь входа (K_IN_Q) переполнялась и удар/движение применялись с задержкой
    // ~0,7 с (в HUD это «задержка 800 мс»). Догон — не больше 4 шагов подряд, долгий простой не копим.
    let next = Date.now();
    function loop() {
      const now = Date.now();
      let n = 0;
      while (now >= next && n < 4) { step(K_DT); next += 1000 / K_TICK; n++; }
      if (now - next > 4 * (1000 / K_TICK)) next = now + 1000 / K_TICK;
      timer = setTimeout(loop, Math.max(0, next - now));
    }
    loop();
  }
  function stop() { if (timer) { clearTimeout(timer); timer = null; } }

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
      map: opt.map || 'war', mapFile: M.fromFile ? 1 : 0, tuneN: stat.tuneN || 0, mapN: stat.mapN || 0,
      ver: MMOD.MMOD_VER || '', pid: process.pid, W: W, H: H, tick: tick, time: time, players: np, ents: ents.size,
      chunks: cdata.size, tickAvg: arr.length ? sum / arr.length : 0,
      tickP95: arr.length ? arr[Math.min(arr.length - 1, Math.floor(arr.length * 0.95))] : 0,
      tickMax: arr.length ? arr[arr.length - 1] : 0,
      bytesOut: stat.bytesOut, pktsOut: stat.pktsOut, bytesIn: stat.bytesIn, pktsIn: stat.pktsIn, badPkts: stat.badPkts,
      spawns: stat.spawnN, despawns: stat.despawnN, aoiAvg: np ? vis / np : 0,
      bpsBot: (np && time > 0) ? stat.bytesOut / time / np : 0, pktBot: (np && time > 0) ? stat.pktsOut / time / np : 0,
      gov: govLvl, govBps: govBps, govTick: govTick, lod: lodArr.slice(), lodMon: lodMon.slice(), maxEnt: maxEnt,
      monN: monAi.count(), monActive: ms.active, monSim: ms.sim, monDorm: ms.dorm,
      monMoves: ms.moves, monRepick: ms.repick, monResp: ms.resp, monWind: ms.wind, monHits: ms.hits,
      casts: stat.castN, hits: stat.hitN, kills: stat.killN, hurts: stat.hurtN, levels: stat.expN,
      heapMB: Math.round(mu.heapUsed / 10485.76) / 100, rssMB: Math.round(mu.rss / 10485.76) / 100
    };
  }

  return {
    map: M, W: W, H: H, CW: CW, CH: CH, store: store,
    TICK: K_TICK, DT: K_DT,
    join: join, step: step, start: start, stop: stop, stats: stats,
    onStep: function (cb) { hooks.push(cb); return function () { const i = hooks.indexOf(cb); if (i >= 0) hooks.splice(i, 1); }; },
    players: function () { return players; }, ents: function () { return ents; },
    mon: monAi, walkAt: walkAt,
    devMapJSON: devMapJSON, applyMap: applyMap, devTuneSnap: devTuneSnap, devTuneApply: devTuneApply,
    devModelSet: devModelSet, broadcastModels: broadcastModels, modelsList: modelsList
  };
}

module.exports = {
  kingdomCreate: kingdomCreate, kwMove: kwMove, kwDirOf: kwDirOf, kwWalkDecode: kwWalkDecode,
  K_TICK: K_TICK, K_DT: K_DT, K_AOI: K_AOI, K_MAX_ENT: K_MAX_ENT, K_LOD: K_LOD, K_F_OWN: K_F_OWN, K_F_HERO: K_F_HERO,
  K_LOD_LIGHT: K_LOD_LIGHT, K_LOD_MON: K_LOD_MON, K_LOD_MON_LIGHT: K_LOD_MON_LIGHT, K_HERO_DOWN: K_HERO_DOWN,
  K_PARTY_R: K_PARTY_R, K_MAX_ENT_LIGHT: K_MAX_ENT_LIGHT, K_GOV_BPS: K_GOV_BPS, K_GOV_TICK: K_GOV_TICK
};
