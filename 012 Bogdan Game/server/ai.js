/* ===================== ИИ МОНСТРОВ ШАРДА (server/ai.js) ===================== */
// Веха M7/M8 (этап 3): LOD монстров, dead reckoning и бой. Монстры карты — сущности шарда (kind 1, тип 16 +
// номер в MON_ORDER), их HP/скорость/дальность/вид берутся из таблицы MONSTERS «Ролевой» (server/rpg-map.js).
// Три уровня LOD (пересчёт раз в секунду по окну чанков игроков):
//   active   (2) — игрок ближе aoi (K_AOI) чанков, монстра видно в AOI: полный ИИ 20 Гц, агр радиусом
//                  K_MON_AGGRO, шаг тем же kwMove (без pathfinding), дальнобойные держат дистанцию keep;
//                  в радиусе удара бьёт по герою: замах windup (стоит) → удар (opt.hit: урон считает шард) → отдых;
//   simulated (1) — игрок ближе K_MON_SIM_R чанков: шаг на каждый K_MON_SIM_T-й тик (2 Гц; в облегчённом режиме
//                  стоп-крана 1 Гц) — блуждание у спавн-точки; вне AOI, поэтому шаг на K_DT (без «прыжков» сквозь стены);
//   dormant   (0) — игроков рядом нет: сущность стоит на спавн-точке, живёт только таймер респавна.
// Цель (кому агриться) пересчитывается раз в секунду (K_MON_TGT тиков); точка подхода к живой цели — КАЖДЫЙ тик
// active (chase): монстр идёт к герою непрерывно, без «залипания» на точке секундной давности. При отклонении
// (застрял / ушёл за поводок K_MON_LEASH) — пересчёт цели сразу. ИИ видит только авторитетные позиции шарда
// (ppos = pl.ent), предсказание клиента в него не подмешивается — монстры не «магнитятся» к герою игрока.
// История позиций (K_MON_HIST тиков) — для лаг-компенсации удара героя (posAt, см. kingdom.js cast).
// Бой: e.hpCur — настоящее HP (для пакетов — процент e.hp, как раньше), e.stun/e.slow — оглушение/замедление от
// умений героя. Смерть — kill(e, t) (респавн у спавн-точки по таймеру), опыт/добычу выдаёт шард (kingdom.js).
// Метрики — в kingdom.stats(): monN/monActive/monSim/monDorm/monMoves/monRepick/monResp.
'use strict';

const K_MON_AGGRO = 14;         // радиус агра монстра (тайлы): как у монстров игры (nearestHero 8.5 → агр 16)
const K_MON_LEASH = 26;         // дальше от спавн-точки — агр выключен, монстр возвращается домой
const K_MON_WANDER = 4.5;       // радиус блуждания у спавн-точки (тайлы)
const K_MON_TGT = 20;           // тиков между пересчётами цели у active (1 с)
const K_MON_SIM_T = 10;         // тиков simulated-тика (2 Гц)
const K_MON_SIM_T_LIGHT = 20;   // ... в облегчённом режиме стоп-крана (1 Гц)
const K_MON_LOD_T = 20;         // тиков между пересчётами LOD (1 с)
const K_MON_SIM_R = 6;          // чанков: дальше — dormant
const K_MON_STUCK = 0.6;        // с без движения к цели → пересчёт цели (коррекция dead reckoning)
const K_MON_RESPAWN = 20;       // с до респавна убитого монстра (встаёт у спавн-точки в dormant)
const K_MON_HIST = 16;          // тиков истории позиций (0,8 с при 20 Гц) — лаг-компенсация удара героя

const DEF_MON = { name: 'МОНСТР', hp: 40, dmg: 5, speed: 3, range: 1.25, keep: 4.2, kind: 'melee', atkCd: 1.5,
                  windup: 0.35, xp: 0, gold: 0, loot: null };

// Детерминированное «случайное» 0..1 (без Math.random — прогоны и тесты повторяемы)
function hash01(a, b) {
  let h = Math.imul(a | 0, 73856093) ^ Math.imul(b | 0, 19349663);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h >>> 8) & 1023) / 1024;
}

// opt: {M (карта rpg-map.js), walkAt, move (kwMove), dirOf (kwDirOf), chUpd(e), ents (Map), players (Map),
//       aoi (K_AOI), gov() → 0/1 (облегчённый режим стоп-крана),
//       ppos(pl) → {x, y} — позиция героя, которую видит его игрок (предсказание клиента; иначе pl.ent),
//       hit(e, pl, def) → удар монстра по герою (урон/смерть считает шард: kingdom.js hurtHero)}
function aiCreate(opt) {
  const walkAt = opt.walkAt, move = opt.move, dirOf = opt.dirOf, chUpd = opt.chUpd;
  const ppos = opt.ppos || function (pl) { return pl.ent; };
  const ents = opt.ents, players = opt.players, aoi = opt.aoi || 3;
  const MO = opt.M.monOrder || [], MT = opt.M.monsters || {}, defs = [];
  for (let i = 0; i < MO.length; i++) defs[i] = MT[MO[i]] || DEF_MON;
  const mons = [];
  const st = { active: 0, sim: 0, dorm: 0, moves: 0, repick: 0, stuck: 0, resp: 0, aggroN: 0, wind: 0, hits: 0 };
  let lastTick = 0;

  function defOf(e) { return defs[e.type - 16] || DEF_MON; }

  // Завести монстра-сущность: спавн-точка (home), HP/скорость из таблицы, состояние ИИ и боя
  function add(e) {
    const def = defOf(e);
    e.lod = 0; e.homeX = e.x; e.homeY = e.y; e.mhp = def.hp; e.hpCur = def.hp; e.spd = def.speed;
    e.tx = e.x; e.ty = e.y; e.wt = 0; e.stuckT = 0; e.aggro = 0; e.dead = 0; e.respawnT = 0;
    e.tpl = null; e.wind = 0; e.atkCd = 0; e.rec = 0; e.stun = 0; e.slow = 0;
    e.hx = new Float32Array(K_MON_HIST); e.hy = new Float32Array(K_MON_HIST);   // история позиций (posAt)
    e.hk = new Int32Array(K_MON_HIST); e.hk.fill(-1);
    mons.push(e);
    return e;
  }

  // Плавное преследование (active): точка подхода к живой цели пересчитывается каждый тик — монстр идёт к герою
  // непрерывно (никаких «залипаний» на точке, взятой секунду назад); дальнобойные держат дистанцию keep
  function chase(e, def, pl) {
    const p = ppos(pl);
    const keep = def.kind === 'ranged' ? (def.keep || 4.2) : Math.max(0.7, (def.range || 1.25) - 0.4);
    const dx = p.x - e.x, dy = p.y - e.y;
    if (dx * dx + dy * dy > keep * keep) { e.tx = p.x; e.ty = p.y; }        // сближение
    else { e.tx = e.x; e.ty = e.y; }                                        // на дистанции удара — стоим и бьём
  }

  // Цель монстра (dead reckoning): агр — ближайший живой игрок в радиусе K_MON_AGGRO (идём к нему, дальнобойные —
  // до дистанции keep), иначе поводок (возврат к спавн-точке) или блуждание вокруг неё
  function pickTarget(e) {
    const def = defOf(e);
    st.repick++;
    const hx = e.homeX - e.x, hy = e.homeY - e.y, home2 = hx * hx + hy * hy;
    let tgt = null, bd = K_MON_AGGRO * K_MON_AGGRO;
    if (home2 <= K_MON_LEASH * K_MON_LEASH) {
      for (const pl of players.values()) {
        if (pl.h && pl.h.dead) continue;                        // павший герой — не цель
        const p = ppos(pl), dx = p.x - e.x, dy = p.y - e.y, d2 = dx * dx + dy * dy;
        if (d2 < bd) { bd = d2; tgt = pl; }
      }
    }
    if (tgt) {
      e.aggro = 1; st.aggroN++; e.tpl = tgt;
      chase(e, def, tgt);
      return;
    }
    e.aggro = 0; e.tpl = null;
    if (home2 > (K_MON_WANDER + 1) * (K_MON_WANDER + 1)) { e.tx = e.homeX; e.ty = e.homeY; return; }
    for (let k = 0; k < 4; k++) {                                  // блуждание у спавн-точки (проходимая точка)
      const q = ++e.wt, a = hash01(e.id, q) * 6.283185307179586, r = 1.4 + hash01(e.id + 31, q) * K_MON_WANDER;
      const x = e.homeX + Math.cos(a) * r, y = e.homeY + Math.sin(a) * r;
      if (walkAt(Math.round(x), Math.round(y))) { e.tx = x; e.ty = y; return; }
    }
    e.tx = e.homeX; e.ty = e.homeY;
  }

  // Шаг к цели тем же kwMove, что и у героев (скольжение по осям, скорость из таблицы монстра; замедление — ×0.5)
  function moveTo(e, dt) {
    const dx = e.tx - e.x, dy = e.ty - e.y;
    if (dx * dx + dy * dy < 0.04) return;
    let mask = 0;
    if (dy < -0.05) mask |= 1; else if (dy > 0.05) mask |= 2;
    if (dx < -0.05) mask |= 4; else if (dx > 0.05) mask |= 8;
    const sp = e.spd * (e.slow > 0 ? 0.5 : 1);
    const mv = move(walkAt, e.x, e.y, mask, sp, dt);
    if (mv) {
      e.x = mv.x; e.y = mv.y; e.stuckT = 0; st.moves++;
      const d = dirOf(mv.mx, mv.my);
      if (d >= 0) e.dir = d;
      chUpd(e);
    } else e.stuckT += dt;
  }

  // Удар в конце замаха: ближний — по дистанции удара, дальнобойный — по дистанции стрельбы (урон считает шард)
  function strike(e) {
    const def = defOf(e), pl = e.tpl;
    if (!pl || !pl.ent || (pl.h && pl.h.dead)) return;
    const p = ppos(pl), d = Math.hypot(p.x - e.x, p.y - e.y);
    const reach = def.kind === 'ranged' ? (def.range || 5) + 0.5 : (def.range || 1.25) + 0.6;
    if (d > reach) return;                                       // цель убежала — промах
    st.hits++;
    if (opt.hit) opt.hit(e, pl, def);
    e.rec = 0.3;
  }
  // Радиус удара монстра (тайлы): с запасом на хитбокс героя — как monsterStrike «Ролевой» (+0.2 + hitR)
  function reachOf(def) {
    return def.kind === 'ranged' ? (def.range || 5) : (def.range || 1.25) + 0.25;
  }
  function activeStep(e, dt, tick) {
    if (e.stun > 0) { e.stun -= dt; return; }                   // оглушён — не бьёт и не идёт
    if (e.slow > 0) e.slow -= dt;
    if (e.wind > 0) {                                           // замах: стоит, в конце — удар
      e.wind -= dt;
      if (e.wind <= 0) strike(e);
      return;
    }
    if (e.rec > 0) { e.rec -= dt; return; }
    if (e.atkCd > 0) e.atkCd -= dt;
    if ((tick + e.id) % K_MON_TGT === 0) pickTarget(e);                        // цель раз в 1 с
    const def = defOf(e), pl = e.tpl;
    if (pl && pl.ent && !(pl.h && pl.h.dead)) {
      const pp = ppos(pl), d = Math.hypot(pp.x - e.x, pp.y - e.y);
      if (d <= reachOf(def) && e.atkCd <= 0) {                 // в радиусе и перезарядка прошла — замах
        e.wind = def.windup || 0.35; e.atkCd = def.atkCd || 1.5; st.wind++;
        return;
      }
      chase(e, def, pl);                                       // цель жива — точка подхода обновляется каждый тик
    }
    moveTo(e, dt);
    if (e.stuckT > K_MON_STUCK) { e.stuckT = 0; st.stuck++; pickTarget(e); }   // застрял — коррекция цели
  }
  // simulated: 2 Гц, шаг на K_DT (монстр вне AOI — «прыжков» сквозь стены нет), цель раз в 2 с
  function simStep(e, tick, dt) {
    if ((tick + e.id) % (K_MON_TGT * 2) === 0) pickTarget(e);
    moveTo(e, dt);
    if (e.stuckT > K_MON_STUCK) { e.stuckT = 0; st.stuck++; pickTarget(e); }
  }

  // LOD раз в секунду: расстояние в чанках до ближайшего игрока → active / simulated / dormant
  function lodUpdate() {
    const pc = [];
    for (const pl of players.values()) pc.push(Math.floor(pl.ent.x) >> 5, Math.floor(pl.ent.y) >> 5);
    let a = 0, s = 0, d = 0;
    for (let i = 0; i < mons.length; i++) {
      const e = mons[i], ex = Math.floor(e.x) >> 5, ey = Math.floor(e.y) >> 5;
      let best = 999;
      for (let j = 0; j < pc.length; j += 2) {
        const dx = Math.abs(pc[j] - ex), dy = Math.abs(pc[j + 1] - ey);
        const dd = dx > dy ? dx : dy;
        if (dd < best) best = dd;
      }
      const lod = best <= aoi ? 2 : best <= K_MON_SIM_R ? 1 : 0;
      if (lod === 0 && e.lod !== 0) {            // ушёл в dormant: только спавн-точка (ближе K_MON_SIM_R чанков пусто)
        e.x = e.homeX; e.y = e.homeY; e.aggro = 0; e.tx = e.x; e.ty = e.y; e.stuckT = 0; chUpd(e);
      }
      e.lod = lod;
      if (lod === 2) a++; else if (lod === 1) s++; else d++;
    }
    st.active = a; st.sim = s; st.dorm = d;
  }

  function respawn(e) {
    const def = defOf(e);
    e.dead = 0; e.x = e.homeX; e.y = e.homeY; e.tx = e.x; e.ty = e.y; e.aggro = 0; e.stuckT = 0; e.hp = 100;
    e.mhp = def.hp; e.hpCur = def.hp; e.stun = 0; e.slow = 0; e.wind = 0; e.rec = 0; e.atkCd = 0; e.tpl = null;
    st.resp++; chUpd(e);
  }
  // Убить монстра (M8): таймер респавна, встаёт у спавн-точки, когда рядом никого; опыт/добычу даёт шард
  function kill(e, t) { e.dead = 1; e.aggro = 0; e.wind = 0; e.tpl = null; e.respawnT = t == null ? K_MON_RESPAWN : t; }
  // Сброс всех монстров (dev-режим: спавны карты перечитаны — сущности монстров заводятся заново, kingdom.js)
  function clear() { mons.length = 0; st.active = st.sim = st.dorm = 0; }

  // Тик ИИ (вызывается из kingdom.step до AOI, чтобы дельты 0x11 ушли с новой позицией)
  function step(dt, tick) {
    lastTick = tick;
    if (tick % K_MON_LOD_T === 0) lodUpdate();
    const simT = (opt.gov && opt.gov()) ? K_MON_SIM_T_LIGHT : K_MON_SIM_T;
    for (let i = 0; i < mons.length; i++) {
      const e = mons[i];
      if (!ents.has(e.id)) continue;
      if (e.dead) {                              // мёртв: таймер респавна (встаёт у спавн-точки, когда рядом пусто)
        if (e.respawnT > 0) e.respawnT -= dt;
        if (e.respawnT <= 0 && e.lod === 0) respawn(e);
        continue;
      }
      if (e.lod === 2) activeStep(e, dt, tick);
      else if (e.lod === 1 && (tick + e.id) % simT === 0) simStep(e, tick, dt);
      const hi = tick & (K_MON_HIST - 1);        // история позиций (лаг-компенсация удара героя)
      e.hx[hi] = e.x; e.hy[hi] = e.y; e.hk[hi] = tick;
    }
  }

  return {
    add: add, step: step, kill: kill, clear: clear, defOf: defOf,
    // Позиция монстра back тиков назад (лаг-компенсация: удар героя считается по тому, что видел игрок)
    posAt: function (e, back) {
      if (!(back > 0) || !e.hk) return { x: e.x, y: e.y };
      const want = lastTick - back;
      let bx = e.x, by = e.y, bt = -1;
      for (let i = 0; i < K_MON_HIST; i++) {
        const t = e.hk[i];
        if (t < 0 || t > want || t <= bt) continue;
        bt = t; bx = e.hx[i]; by = e.hy[i];
      }
      return { x: bx, y: by };
    },
    count: function () { return mons.length; },
    list: function () { return mons; },
    table: function () { return defs; },
    stats: function () { return st; }
  };
}

module.exports = {
  aiCreate: aiCreate, hash01: hash01, K_MON_AGGRO: K_MON_AGGRO, K_MON_LEASH: K_MON_LEASH, K_MON_TGT: K_MON_TGT,
  K_MON_SIM_T: K_MON_SIM_T, K_MON_SIM_T_LIGHT: K_MON_SIM_T_LIGHT, K_MON_SIM_R: K_MON_SIM_R,
  K_MON_LOD_T: K_MON_LOD_T, K_MON_RESPAWN: K_MON_RESPAWN, K_MON_STUCK: K_MON_STUCK, K_MON_WANDER: K_MON_WANDER,
  K_MON_HIST: K_MON_HIST
};

