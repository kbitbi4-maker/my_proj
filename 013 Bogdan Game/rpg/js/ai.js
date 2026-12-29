/* ===================== «РОЛЕВАЯ»: БОЙ, ИИ, СНАРЯДЫ ===================== */
// Мир идёт в реальном времени (как в Diablo 3): герой бьёт по курсору/пробелу, умения — Q и E,
// напарники-ИИ держат дистанцию своего класса, лечат и добивают. Монстры патрулируют, агрятся
// по радиусу, бьют с замахом; ranged-монстры стреляют, если есть прямая видимость.
const PROJ_DEF = {
  arrow:    { col: '#e8d9a0', trail: '#8a7a4a', len: 0.5, size: 3 },
  bone:     { col: '#e8e8d8', trail: '#9a9c8c', len: 0.36, size: 3 },
  fire:     { col: '#ffb04a', trail: '#e0562a', len: 0, size: 7 },
  fireball: { col: '#ffdd66', trail: '#e0562a', len: 0, size: 10 },
  holy:     { col: '#fff2a8', trail: '#ffd24a', len: 0, size: 7 },
  venom:    { col: '#8ae05a', trail: '#4a8a2a', len: 0, size: 5 },
  dark:     { col: '#b07aff', trail: '#5a2a8a', len: 0, size: 6 }
};

// ---- Эффекты и всплывающие числа ----
function addFx(o) { o.t = 0; rg.fx.push(o); return o; }
// head — высота подъёма над опорной точкой в px (rpgHeadPx(def): у крупных цифры выше, 52 по умолчанию)
function addFloat(x, y, txt, col, head) {
  if (rg.floats.length > 60) rg.floats.shift();
  rg.floats.push({ x: x, y: y, txt: String(txt), col: col || '#ffffff', head: head || 0, t: 0, dur: 0.95, ox: (Math.random() - 0.5) * 14 });
}
function updateFx(dt) {
  for (let i = rg.fx.length - 1; i >= 0; i--) {
    const f = rg.fx[i];
    f.t += dt;
    if (f.t >= f.dur) rg.fx.splice(i, 1);
  }
  for (let i = rg.floats.length - 1; i >= 0; i--) {
    const f = rg.floats[i];
    f.t += dt;
    if (f.t >= f.dur) rg.floats.splice(i, 1);
  }
  if (rg.shake > 0) rg.shake -= dt;
}

// ---- Поиск целей ----
function nearestHero(x, y, r) {
  let best = null, bd = r || 9999;
  for (let i = 0; i < rg.heroes.length; i++) {
    const h = rg.heroes[i];
    if (h.dead) continue;
    const d = Math.hypot(h.x - x, h.y - y);
    if (d < bd) { bd = d; best = h; }
  }
  return best;
}
function nearestMonster(x, y, r) {
  let best = null, bd = r || 9999;
  for (let i = 0; i < rg.monsters.length; i++) {
    const m = rg.monsters[i];
    if (!m.alive) continue;
    // эффективная дистанция: у крупных цель «ближе» — по ним проще попасть наводкой
    const d = Math.hypot(m.x - x, m.y - y) - Math.max(0, rpgHitR(m.def) - RPG_HIT_REF);
    if (d < bd) { bd = d; best = m; }
  }
  return best;
}
// Прямая видимость по тайлам (для стрелков: сквозь стены не стреляют; вода/кусты не мешают — shotBlocked)
function losClear(map, x0, y0, x1, y1) {
  const dx = x1 - x0, dy = y1 - y0, d = Math.hypot(dx, dy);
  const steps = Math.ceil(d / 0.4);
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    if (shotBlocked(map, x0 + dx * t, y0 + dy * t)) return false;
  }
  return true;
}
// Свободен ли прямой шаг по земле (для выбора «идти напрямую или по полю потока»)
function walkLineClear(map, x0, y0, x1, y1) {
  const dx = x1 - x0, dy = y1 - y0, d = Math.hypot(dx, dy);
  if (d < 0.01) return true;
  const steps = Math.ceil(d / 0.35);
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    if (cellBlocked(map, x0 + dx * t, y0 + dy * t)) return false;
  }
  return true;
}

// ===================== ПОИСК ПУТИ: ПОЛЕ ПОТОКА (BFS-дистанции) =====================
// Как в удачных экшенах (Diablo/Warcraft/Valve: flow field): раз в ~0.3 с считаем BFS-расстояния
// до цели по проходимым клеткам, монстр идёт «под горку» — больше не втыкается в стены и углы.
// Полей немного: по одному на каждого героя (+ цель клика игрока), кэш по ключу.
const AI_FLOW_T = 0.32;
function flowGet(key, sx, sy) {
  const map = rg.map;
  if (!rg.flows) rg.flows = {};
  let F = rg.flows[key];
  if (!F || F.w !== map.w || F.h !== map.h) {
    F = rg.flows[key] = { w: map.w, h: map.h, dist: new Int16Array(map.w * map.h), sx: -99, sy: -99, t: -99 };
  }
  if (F.sx === sx && F.sy === sy && rg.t - F.t < AI_FLOW_T) return F;
  F.sx = sx; F.sy = sy; F.t = rg.t;
  const w = map.w, h = map.h, d = F.dist;
  d.fill(-1);
  if (!mapIn(map, sx, sy)) return F;
  const q = [sy * w + sx];
  d[sy * w + sx] = 0;
  for (let qi = 0; qi < q.length; qi++) {
    const c = q[qi], cx = c % w, cy = (c - cx) / w, cd = d[c];
    if (cd > 40) break;                                // цели ИИ рядом (агр ≤ 16): глубже поле не нужно — окно чанков не раздуваем
    for (let k = 0; k < 4; k++) {
      const nx = cx + (k === 0 ? 1 : k === 1 ? -1 : 0), ny = cy + (k === 2 ? 1 : k === 3 ? -1 : 0);
      if (!mapIn(map, nx, ny)) continue;
      const ni = ny * w + nx;
      if (d[ni] >= 0 || cellBlocked(map, nx, ny)) continue;
      d[ni] = cd + 1;
      q.push(ni);
    }
  }
  return F;
}
// Направление «под горку» от (ex,ey) к цели-источнику поля (sx,sy — клетка источника)
function flowDirTo(key, sx, sy, ex, ey) {
  const map = rg.map;
  const F = flowGet(key, sx, sy);
  const tx = Math.round(ex), ty = Math.round(ey);
  if (!mapIn(map, tx, ty)) return null;
  const d = F.dist, cur = d[ty * map.w + tx];
  if (cur <= 0) return null;
  let tgx = sx - ex, tgy = sy - ey;
  const tl = Math.hypot(tgx, tgy) || 1; tgx /= tl; tgy /= tl;
  let bx = 0, by = 0, bdMin = 9999, bscore = -9;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = tx + dx, ny = ty + dy;
      if (!mapIn(map, nx, ny)) continue;
      const nd = d[ny * map.w + nx];
      if (nd < 0 || nd >= cur) continue;
      if (dx && dy) {                                   // по диагонали — только если оба прохода свободны
        if (cellBlocked(map, tx + dx, ty) || cellBlocked(map, tx, ty + dy)) continue;
      }
      const vx = nx - ex, vy = ny - ey;
      const l = Math.hypot(vx, vy) || 1;
      const sc = (vx / l) * tgx + (vy / l) * tgy;
      if (nd < bdMin || (nd === bdMin && sc > bscore)) { bdMin = nd; bscore = sc; bx = vx / l; by = vy / l; }
    }
  }
  if (bdMin === 9999) return null;
  return { x: bx, y: by };
}
// Шаг сущности к точке: напрямую, если путь по земле свободен, иначе — по полю потока
function stepToward(map, e, tx, ty, sp, dt, r, flowKey) {
  const dx = tx - e.x, dy = ty - e.y, d = Math.hypot(dx, dy) || 0.001;
  if (walkLineClear(map, e.x, e.y, tx, ty)) {
    return { moved: moveEnt(map, e, dx / d * sp * dt, dy / d * sp * dt, r), ux: dx / d, uy: dy / d };
  }
  const sx = Math.round(tx), sy = Math.round(ty);
  const fv = flowDirTo(flowKey || ('pt' + sx + '_' + sy), sx, sy, e.x, e.y);
  if (fv) return { moved: moveEnt(map, e, fv.x * sp * dt, fv.y * sp * dt, r), ux: fv.x, uy: fv.y };
  return { moved: moveEnt(map, e, dx / d * sp * dt, dy / d * sp * dt, r), ux: dx / d, uy: dy / d };
}
// Застрял (движение почти не идёт) — короткий боковой обход, чтобы не толкаться в угол
function stuckCheck(m, ox, oy, sp, dt, want) {
  const movedD = Math.hypot(m.x - ox, m.y - oy);
  if (want && movedD < sp * dt * 0.4) {
    m.stuckT = (m.stuckT || 0) + dt;
    if (m.stuckT > 0.22) {
      m.stuckT = 0;
      m.side = m.side ? -m.side : (rpgHash(Math.round(m.x), Math.round(m.y), 3) > 0.5 ? 1 : -1);
      m.strafeT = 0.55;
    }
  } else if (m.stuckT > 0) m.stuckT = Math.max(0, m.stuckT - dt);
}
function strafeStep(m, map, ux, uy, sp, dt, r) {
  if (!(m.strafeT > 0)) return false;
  m.strafeT -= dt;
  return moveEnt(map, m, -uy * (m.side || 1) * sp * dt * 0.85, ux * (m.side || 1) * sp * dt * 0.85, r);
}

// ---- Спавн монстров и босса ----
function spawnMonster(type, x, y, hpMul) {
  const def = MONSTERS[type];
  if (!def) return null;
  const hp = Math.max(1, Math.round(def.hp * (hpMul || 1)));
  const m = {
    type: type, def: def, x: x, y: y, hp: hp, maxHp: hp, dmg: def.dmg,
    cd: def.atkCd * (0.4 + Math.random() * 0.6), wind: 0, rec: 0,
    anim: 'idle', animT: Math.random() * 3, flip: Math.random() < 0.5, hitFlash: 0,
    slow: 0, target: null, alive: true, boss: false, aggro: false, stun: 0,
    nid: ++rg.nidSeq
  };
  rg.monsters.push(m);
  return m;
}
function spawnBoss(defId, x, y, hpMul) {
  const def = BOSSES[defId];
  if (!def) return null;
  const hp = Math.max(1, Math.round(def.hp * (hpMul || 1)));
  const b = {
    type: defId, def: def, x: x, y: y, hp: hp, maxHp: hp, dmg: def.dmg,
    cd: 1.4, wind: 0, rec: 0, anim: 'idle', animT: 0, flip: true, hitFlash: 0, slow: 0,
    target: null, alive: true, boss: true, aggro: false, stun: 0,
    state: 'sleep', phase: 1, slamT: 3.5, summonT: 6, chargeT: 7,
    slamX: x, slamY: y, chargeLeft: 0, cdx: 0, cdy: 0, hitDone: false,
    nid: ++rg.nidSeq
  };
  rg.monsters.push(b);
  rg.boss = b;
  return b;
}
function spawnAll(map) {
  const hpMul = 1 + 0.75 * Math.max(0, rg.heroes.length - 1);
  (map.spawns || []).forEach(function (s) {
    const n = s.n || 1;
    for (let i = 0; i < n; i++) {
      const off = n > 1 ? (i - (n - 1) / 2) * 0.9 : 0;
      const p = nearestFree(map, s.x + off, s.y + (i % 2 ? 0.6 : -0.6), 5);
      spawnMonster(s.t, p.x, p.y, hpMul);
    }
  });
  if (map.boss) spawnBoss(map.boss.t, map.boss.x, map.boss.y, hpMul);
}

// ---- Снаряды ----
function spawnProj(o) {
  rg.proj.push({
    x: o.x, y: o.y, vx: o.vx, vy: o.vy, dmg: o.dmg || 1, kind: o.kind || 'arrow', from: o.from || 'hero',
    life: o.life || 2.6, pierce: o.pierce || 0, blast: o.blast || 0, blest: !!o.blest, slow: o.slow || 0,
    crit: !!o.crit, owner: o.owner || null, hit: [], t: 0
  });
}
function updateProjectiles(dt) {
  const map = rg.map;
  for (let i = rg.proj.length - 1; i >= 0; i--) {
    const p = rg.proj[i];
    p.t += dt;
    p.life -= dt;
    const nx = p.x + p.vx * dt, ny = p.y + p.vy * dt;
    const hit = p.life > 0 ? shotBlocked(map, nx, ny) : null;
    if (p.life <= 0 || hit) {                            // стены гасят снаряд; вода/кусты — простреливаются
      if (p.life > 0) {
        if (hit && hit.prop && hit.def && hit.def.hp) damageProp(hit.prop, p.dmg || 1);   // разрушаемые — бьём
        if (p.blast) projBlast(p, nx, ny);
      }
      rg.proj.splice(i, 1);
      continue;
    }
    p.x = nx; p.y = ny;
    if (p.from === 'hero') {
      let removed = false;
      for (let j = 0; j < rg.monsters.length; j++) {
        const m = rg.monsters[j];
        if (!m.alive || p.hit.indexOf(m) >= 0) continue;
        if (Math.hypot(m.x - p.x, m.y - p.y) > 0.2 + rpgHitR(m.def)) continue;   // хитбокс снаряда — от размера монстра
        p.hit.push(m);
        if (p.blast) { projBlast(p, p.x, p.y); removed = true; break; }
        damageMonster(m, p.dmg, { crit: p.crit, blest: p.blest, slow: p.slow, by: p.owner });
        if (p.pierce > 0) { p.pierce--; } else { removed = true; break; }
      }
      if (removed) { rg.proj.splice(i, 1); continue; }
    } else {
      let removed = false;
      for (let j = 0; j < rg.heroes.length; j++) {
        const h = rg.heroes[j];
        if (h.dead) continue;
        if (Math.hypot(h.x - p.x, h.y - p.y) > 0.5) continue;
        hurtHero(h, p.dmg);
        removed = true;
        break;
      }
      if (removed) { rg.proj.splice(i, 1); continue; }
    }
  }
}
// Взрыв «огненного шара»: урон по площади
function projBlast(p, x, y) {
  addFx({ kind: 'boom', x: x, y: y, r: p.blast, dur: 0.45, col: '#ff8a3a' });
  rsfx.fire();
  rg.shake = 0.2;
  for (let j = 0; j < rg.monsters.length; j++) {
    const m = rg.monsters[j];
    if (!m.alive) continue;
    if (Math.hypot(m.x - x, m.y - y) <= p.blast + Math.max(0, rpgHitR(m.def) - RPG_HIT_REF)) {
      damageMonster(m, p.dmg * 0.85, { crit: p.crit, blest: p.blest, slow: p.slow, by: p.owner });
    }
  }
  const near = propsNear(rg.map, x, y, p.blast);
  for (let j = 0; j < near.length; j++) damageProp(near[j], p.dmg * 0.85);
}

// ---- Урон монстрам и смерть ----
function damageMonster(m, dmg, opts) {
  if (typeof net !== 'undefined' && net.on && net.role === 'client') return 0;   // клиент не считает урон — подтверждает хост
  if (!m.alive) return 0;
  opts = opts || {};
  if (opts.blest && m.def.undead) dmg *= 1.5;
  const real = Math.max(1, Math.round(dmg));
  m.hp -= real;
  m.hitFlash = 0.12;
  addFloat(m.x, m.y + (m.boss ? -1.2 : -0.5), (opts.crit ? '!' : '') + real,
    opts.crit ? '#ffe066' : (m.boss ? '#ffd0c0' : '#ffffff'), rpgHeadPx(m.def));
  if (opts.slow) { m.slow = Math.max(m.slow || 0, opts.slow); if (m.boss) m.slow = Math.max(m.slow, opts.slow * 0.4); }
  if (opts.stun) {                                     // оглушение: боссы не станятся — только замедляются
    if (m.boss) m.slow = Math.max(m.slow || 0, opts.stun * 0.6);
    else { m.stun = Math.max(m.stun || 0, opts.stun); m.wind = 0; }
  }
  if (opts.by && !m.target) m.target = opts.by;
  if (m.hp <= 0) { m.hp = 0; killMonster(m); }
  return real;
}
function killMonster(m) {
  if (!m.alive) return;
  m.alive = false;
  const def = m.def;
  addFx({ kind: 'boom', x: m.x, y: m.y, r: m.boss ? 2.6 : 0.8, dur: m.boss ? 0.9 : 0.35, col: m.boss ? '#ff5030' : '#c0c8d8' });
  rsfx.die();
  lootAdd(def.gold || 0, def.loot || null);
  addFloat(m.x, m.y - 0.8, '+' + (def.gold || 0) + ' ЗОЛ.', '#ffd24a', rpgHeadPx(def));
  if (m.boss) {
    m.target = null;
    rg.bossDead = true;
    rg.boss = null;
    rg.bossName = def.name || 'БОСС';
    rg.bossPos = { x: m.x, y: m.y };
    rg.msg = (rg.bossName) + ' ПОВЕРЖЕН! ИЩИТЕ ПЕРЕХОД ДАЛЬШЕ';
    rg.msgT = 4;
    rg.portalT = 2.2;                          // через 2.2 с рядом с ареной откроется лодка или скальный проход
    rg.shake = 0.6;
    rsfx.boss();
  } else {
    rg.killsTotal++;
  }
  const ups = partyGainXp(def.xp || 0);
  if (ups) {
    rg.msg = 'НОВЫЙ УРОВЕНЬ! +' + (ups * RPG_PROGRESS.points) + ' ОЧКОВ ХАРАКТЕРИСТИК (C)';
    rg.msgT = 2.8;
    rsfx.levelup();
  }
  questCheck();
}

// ---- Урон героям и падение ----
function hurtHero(h, dmg) {
  if (typeof net !== 'undefined' && net.on && net.role === 'client') return;     // урон героям подтверждает хост (снапшот)
  if (h.dead || (h.iframes || 0) > 0) return;
  const real = Math.max(1, Math.round(heroMitigate(h, dmg)));
  let left = real;
  if (h.shield > 0) {                                  // ЩИТ (kind: 'shield') гасит урон первым
    const abs = Math.min(h.shield, left);
    h.shield -= abs; left -= abs;
    if (h.shield <= 0) { h.shield = 0; h.shieldT = 0; }
    if (left <= 0) {
      h.hitFlash = 0.1; h.iframes = 0.32;
      addFloat(h.x, h.y - 0.6, 'ЩИТ ' + abs, '#8fd0ff', rpgHeadPx(h.def));
      rsfx.hit();
      return;
    }
  }
  h.hp -= left;
  h.hitFlash = 0.16;
  h.iframes = 0.32;
  addFloat(h.x, h.y - 0.6, '-' + left, '#ff6a5a', rpgHeadPx(h.def));
  rsfx.hurt();
  if (h.hp <= 0) { h.hp = 0; heroDown(h); }
}
function heroDown(h) {
  h.dead = true;
  h.downT = 10;
  h.anim = 'idle';
  addFx({ kind: 'ring', x: h.x, y: h.y, r: 1.2, dur: 0.5, col: '#ff5a4a' });
  rsfx.die();
  rg.msg = h.name + ' ПАЛ! ВЕРНЁТСЯ ЧЕРЕЗ 10 С';
  rg.msgT = 2.4;
  let alive = 0;
  for (let i = 0; i < rg.heroes.length; i++) if (!rg.heroes[i].dead) alive++;
  if (!alive) { rg.state = 'dead'; rg.endT = 0; }
}


// ===================== АТАКИ И УМЕНИЯ ГЕРОЕВ (общие для игрока и напарников-ИИ) =====================
function faceToward(h, x, y) {
  const dx = x - h.x, dy = y - h.y, d = Math.hypot(dx, dy);
  if (d < 0.0001) return;
  h.faceX = dx / d; h.faceY = dy / d;
  h.flip = (dx - dy) < 0;                      // «влево» по экрану — это dx-dy < 0
}
// Умение героя в слоте: 'basic' — обычная атака; 'q'/'e'/'r' — ИЗУЧЕННЫЕ абилки героя (h.skills) с учётом ранга
function heroSkill(h, slot) {
  if (slot === 'basic') return h.def.basic;
  const i = slot === 'q' ? 0 : (slot === 'e' ? 1 : (slot === 'r' ? 2 : -1));
  if (i < 0) return null;
  const own = h.skills && h.skills[i];
  if (!own) return null;
  const def = abilityDef(h.cls, own.id);
  return def ? abilScale(def, own.rank) : null;
}
// Запуск атаки/умения: проверка перезарядки и маны, запуск анимации, урон — в heroResolve.
// aim (ax, ay) — направление прицела в осях тайлов (курсор/джойстик): бьём и стреляем туда, куда целимся.
function heroTryCast(h, slot, target, ax, ay) {
  if (h.dead) return false;
  const sk = heroSkill(h, slot);
  if (!sk) return false;
  if ((h.cd[slot] || 0) > 0) return false;
  if (sk.mp && h.mp < sk.mp) {
    if (h.isPlayer) { rg.msg = 'НЕ ХВАТАЕТ МАНЫ'; rg.msgT = 1.0; }
    return false;
  }
  if (sk.mp) h.mp -= sk.mp;
  const instant = sk.kind === 'dash' || sk.kind === 'nova' || sk.kind === 'heal' ||
                  sk.kind === 'buff' || sk.kind === 'shield';
  const speedMul = instant ? 1 : h.stats.aspd;
  h.cd[slot] = (sk.cd || h.def.basic.cd) / speedMul;
  h.atkSlot = slot; h.atkDur = 0.24; h.atkT = instant ? 0.02 : 0.1; h.atkHit = false;
  h.atkTarget = target || null;
  if (target && !target.dead) faceToward(h, target.x, target.y);
  else if (typeof ax === 'number' && typeof ay === 'number' && (ax || ay)) faceToward(h, h.x + ax, h.y + ay);
  h.atkAim = (!target || target.dead) && typeof ax === 'number' ? { x: ax, y: ay } : null;
  h.anim = 'attack'; h.animT = 0;
  if (sk.kind === 'melee' || sk.kind === 'cleave' || sk.kind === 'dash') rsfx.swing();
  return true;
}
// Урон одной цели от героя (физ. или магия — зависит от умения)
function heroDealDamage(h, m, sk) {
  const st = h.stats;
  const base = sk.mag ? st.mag : st.phys;
  const crit = Math.random() < st.crit;
  const dmg = base * (sk.mult || 1) * (crit ? 1.75 : 1);
  damageMonster(m, dmg, { crit: crit, blest: !!sk.blest, slow: sk.slow || 0, stun: sk.stun || 0, by: h });
}
// Само-лечение от умения (selfHeal — доля максимального здоровья за применение)
function heroSelfHeal(h, sk, hits) {
  if (!sk.selfHeal || !hits) return;
  const add = h.maxHp * sk.selfHeal;
  h.hp = Math.min(h.maxHp, h.hp + add);
  addFloat(h.x, h.y - 0.7, '+' + Math.round(add), '#8fe6a0', rpgHeadPx(h.def));
}
// Ближний бой/рассекающий: конус перед героем (h.faceX, h.faceY), урон всем в секторе
function heroMeleeHit(h, sk) {
  const range = sk.range || h.def.range;
  const arcDot = Math.cos((sk.arc || 1.15) / 2);
  const fl = Math.hypot(h.faceX, h.faceY) || 1;            // лицо — единичный вектор (при беге его пишет шаг)
  const fx = h.faceX / fl, fy = h.faceY / fl;
  const aimM = h.atkTarget && h.atkTarget.alive && !h.atkTarget.dead ? h.atkTarget : null;   // выбранная цель — без проверки угла
  let hits = 0;
  const maxT = sk.targets || 1;
  for (let i = 0; i < rg.monsters.length && hits < maxT; i++) {
    const m = rg.monsters[i];
    if (!m.alive) continue;
    const dx = m.x - h.x, dy = m.y - h.y, d = Math.hypot(dx, dy) || 0.001;
    if (d > range + rpgHitR(m.def)) continue;              // хитбокс цели — от размера её спрайта
    const dot = (dx * fx + dy * fy) / d;
    if (m !== aimM && d > 0.7 && dot < arcDot) continue;   // вплотную и по выбранной цели бьём в любую сторону
    heroDealDamage(h, m, sk);
    hits++;
  }
  // разрушаемые объекты (надгробия, колонны, кувшины, бочки) в конусе удара тоже бьются
  const pr = propsNear(rg.map, h.x, h.y, range);
  const baseP = (sk.mag ? h.stats.mag : h.stats.phys) * (sk.mult || 1);
  for (let i = 0; i < pr.length; i++) {
    const o = pr[i];
    const dx = o.x - h.x, dy = o.y - h.y, d = Math.hypot(dx, dy) || 0.001;
    if (d > 0.75 && (dx * fx + dy * fy) / d < arcDot) continue;
    if (damageProp(o, baseP)) hits++;
  }
  addFx({ kind: 'arc', x: h.x, y: h.y, r: range, dur: 0.18, col: '#e8eef8',
          ang: Math.atan2(fy, fx), span: sk.arc || 1.15 });
  if (hits) { rsfx.hit(); heroSelfHeal(h, sk, 1); }
  return hits;
}
// Дальний бой: стрелы/болты/огненный шар; count/веер/pierce/blast — из таблицы умения
function heroShoot(h, sk, target) {
  let tx, ty;
  if (target && !target.dead) { tx = target.x; ty = target.y; }
  else { tx = h.x + h.faceX * 3; ty = h.y + h.faceY * 3; }
  faceToward(h, tx, ty);
  const base = sk.mag ? h.stats.mag : h.stats.phys;
  const dmg = base * (sk.mult || 1);
  const crit = Math.random() < h.stats.crit;
  const baseAng = Math.atan2(h.faceY, h.faceX);
  const count = sk.count || 1, spread = sk.spread || 0;
  for (let i = 0; i < count; i++) {
    const ang = baseAng + (count > 1 ? (i - (count - 1) / 2) * spread : 0);
    spawnProj({
      x: h.x + h.faceX * 0.35, y: h.y + h.faceY * 0.35,
      vx: Math.cos(ang) * sk.speed, vy: Math.sin(ang) * sk.speed,
      dmg: dmg, kind: sk.proj, from: 'hero', pierce: sk.pierce || 0, blast: sk.blast || 0,
      blest: !!sk.blest, slow: sk.slow || 0, crit: crit, owner: h, life: (sk.range || 6) / sk.speed + 0.4
    });
  }
  if (sk.proj === 'arrow') rsfx.arrow();
  else if (sk.proj === 'fire' || sk.proj === 'fireball') rsfx.fire();
  else rsfx.magic();
}


// Ледяная нова: урон и замедление всех врагов вокруг мага (оглушение/замедление — из таблицы умения)
function heroNova(h, sk) {
  addFx({ kind: 'ring', x: h.x, y: h.y, r: sk.radius, dur: 0.45, col: '#7fd4ff' });
  rsfx.frost();
  let hits = 0;
  for (let i = 0; i < rg.monsters.length; i++) {
    const m = rg.monsters[i];
    if (!m.alive) continue;
    if (Math.hypot(m.x - h.x, m.y - h.y) <= sk.radius + Math.max(0, rpgHitR(m.def) - RPG_HIT_REF)) { heroDealDamage(h, m, sk); hits++; }
  }
  const pr = propsNear(rg.map, h.x, h.y, sk.radius);
  const baseP = (sk.mag ? h.stats.mag : h.stats.phys) * (sk.mult || 1);
  for (let i = 0; i < pr.length; i++) damageProp(pr[i], baseP);
  heroSelfHeal(h, sk, hits);
}
// БАФФ отряду (kind: 'buff'): +урон / +броня / +бег / +регенерация на время (см. heroBuffAdd / heroStats)
function heroBuff(h, sk) {
  const b = sk.buff || {};
  for (let i = 0; i < rg.heroes.length; i++) {
    const o = rg.heroes[i];
    if (o.dead) continue;
    heroBuffAdd(o, b, b.dur || 6);
    addFloat(o.x, o.y - 0.8, 'БАФФ', '#ffd24a', rpgHeadPx(o.def));
  }
  addFx({ kind: 'heal', x: h.x, y: h.y, r: 2.6, dur: 0.6, col: '#ffd24a' });
  rsfx.levelup();
}
// ЩИТ-ПОГЛОЩЕНИЕ (kind: 'shield'): shield — доля максимального здоровья; party: true — всему отряду
function heroShield(h, sk) {
  const list = sk.party ? rg.heroes : [h];
  for (let i = 0; i < list.length; i++) {
    const o = list[i];
    if (!o || o.dead) continue;
    o.shield = Math.max(o.shield || 0, Math.round(o.maxHp * (sk.shield || 0.3)));
    o.shieldT = Math.max(o.shieldT || 0, sk.dur || 8);
    addFx({ kind: 'ring', x: o.x, y: o.y, r: 1.1, dur: 0.45, col: '#8fd0ff' });
    addFloat(o.x, o.y - 0.7, 'ЩИТ', '#8fd0ff', rpgHeadPx(o.def));
  }
  rsfx.magic();
}
// Исцеление: лечит весь отряд на долю максимального здоровья
function heroHeal(h, sk) {
  rg.heroes.forEach(function (o) {
    if (o.dead) return;
    const add = o.maxHp * (sk.amount || 0.4);
    o.hp = Math.min(o.maxHp, o.hp + add);
    addFloat(o.x, o.y - 0.7, '+' + Math.round(add), '#8fe6a0', rpgHeadPx(o.def));
  });
  addFx({ kind: 'heal', x: h.x, y: h.y, r: 2.4, dur: 0.6, col: '#8fe6a0' });
  rsfx.heal();
}
// Рывок воина: проезд к цели и удар по всем, кого задел
function heroDash(h, sk, target) {
  let tx, ty;
  if (target && !target.dead) { tx = target.x; ty = target.y; }
  else { tx = h.x + h.faceX * sk.range; ty = h.y + h.faceY * sk.range; }
  const dx = tx - h.x, dy = ty - h.y, d = Math.hypot(dx, dy) || 0.001;
  const ux = dx / d, uy = dy / d;
  faceToward(h, tx, ty);
  const dist = (target && !target.dead) ? Math.min(sk.range, Math.max(0, d - h.def.range * 0.5)) : sk.range;
  const hitSet = [];
  const step = 0.22;
  let left = dist;
  while (left > 0.001) {
    const s = Math.min(step, left);
    if (!moveEnt(rg.map, h, ux * s, uy * s, rpgBodyR(h.def, 0.3))) break;
    left -= s;
    for (let i = 0; i < rg.monsters.length; i++) {
      const m = rg.monsters[i];
      if (!m.alive || hitSet.indexOf(m) >= 0) continue;
      if (Math.hypot(m.x - h.x, m.y - h.y) < 0.6 + rpgHitR(m.def)) { hitSet.push(m); heroDealDamage(h, m, sk); }
    }
    const pr = propsNear(rg.map, h.x, h.y, 0.85);
    const baseP = (sk.mag ? h.stats.mag : h.stats.phys) * (sk.mult || 1);
    for (let i = 0; i < pr.length; i++) damageProp(pr[i], baseP);
  }
  addFx({ kind: 'ring', x: h.x, y: h.y, r: 0.9, dur: 0.22, col: '#ffe9a0' });
  if (hitSet.length) rsfx.hit();
}
// Момент попадания атаки (вызывается из updateHeroes, когда h.atkT дошёл до нуля)
function heroResolve(h) {
  const sk = heroSkill(h, h.atkSlot);
  if (!sk) return;
  if (sk.kind === 'melee' || sk.kind === 'cleave') { heroMeleeHit(h, sk); return; }
  if (sk.kind === 'shot' || sk.kind === 'bolt' || sk.kind === 'volley' || sk.kind === 'fireball') {
    let t = h.atkTarget;
    if (t && (!t.alive || t.dead)) t = null;
    if (!t && !h.atkAim) t = nearestMonster(h.x, h.y, sk.range || h.def.range);   // прицел задан — стреляем туда
    if (t) faceToward(h, t.x, t.y);
    heroShoot(h, sk, t);
    heroSelfHeal(h, sk, 1);
    return;
  }
  if (sk.kind === 'nova') { heroNova(h, sk); return; }
  if (sk.kind === 'heal') { heroHeal(h, sk); return; }
  if (sk.kind === 'buff') { heroBuff(h, sk); return; }
  if (sk.kind === 'shield') { heroShield(h, sk); return; }
  if (sk.kind === 'dash') { heroDash(h, sk, h.atkTarget); return; }
}


// ===================== ОБНОВЛЕНИЕ ГЕРОЕВ =====================
// Ввод игрока: 8 направлений экрана в осях тайлов (экран: x = (tx-ty), y = (tx+ty)).
// Сенсорный джойстик бега (rg.touch.mv) задаёт только НАПРАВЛЕНИЕ — скорость всегда максимальная
// (наклон джойстика героя не замедляет).
function playerMoveVec() {
  const k = rg.keys;
  let sx = 0, sy = 0;                       // направление НА ЭКРАНЕ: sx вправо, sy вниз
  if (k['KeyA'] || k['ArrowLeft']) sx -= 1;
  if (k['KeyD'] || k['ArrowRight']) sx += 1;
  if (k['KeyW'] || k['ArrowUp']) sy -= 1;
  if (k['KeyS'] || k['ArrowDown']) sy += 1;
  if (!sx && !sy && rg.touch && rg.touch.on && rg.touch.mv) {
    const t = rg.touch.mv;
    if (Math.abs(t.x) + Math.abs(t.y) > 0.16) { sx = t.x; sy = t.y; }
  }
  if (!sx && !sy) return null;
  const l = Math.hypot(sx, sy) || 1;
  const px = sx / l, py = sy / l;
  return { x: (py + px) / 2, y: (py - px) / 2, sx: px, sy: py };   // экран -> оси тайлов (всегда полная скорость)
}
// Экранное направление -> оси тайлов (единичный вектор)
function screenDirToTile(sx, sy) {
  const tx = sy + sx, ty = sy - sx;
  const l = Math.hypot(tx, ty) || 1;
  return { x: tx / l, y: ty / l };
}
// Прицел игрока: джойстик прицела (сенсор) -> курсор мыши (если мышь двигалась) -> null (авто-цель).
// Используется для атаки/умений по направлению и для индикатора прицела (render.js).
function aimDir(h) {
  if (rg.netAim) return rg.netAim;
  const t = rg.touch;
  if (t && t.on && t.aimActive && (t.aim.x || t.aim.y)) return screenDirToTile(t.aim.x, t.aim.y);
  if (!(t && t.on) && rg.mouseLive) {
    const m = mouseTile();
    const dx = m.x - h.x, dy = m.y - h.y, d = Math.hypot(dx, dy);
    if (d > 0.5) return { x: dx / d, y: dy / d };
  }
  return null;
}
function updateHeroes(dt) {
  const map = rg.map;
  const lead = rg.heroes[rg.leader] || rg.heroes[0];
  for (let i = 0; i < rg.heroes.length; i++) {
    const h = rg.heroes[i];
    h.animT += dt;
    if (h.hitFlash > 0) h.hitFlash -= dt;
    if (h.iframes > 0) h.iframes -= dt;
    for (const s in h.cd) if (h.cd[s] > 0) h.cd[s] -= dt;
    // БАФФЫ умений (kind: 'buff') и ЩИТ (kind: 'shield') тают со временем
    if (h.buffs && h.buffs.length) {
      let gone = false;
      for (let bi = h.buffs.length - 1; bi >= 0; bi--) {
        h.buffs[bi].t -= dt;
        if (h.buffs[bi].t <= 0) { h.buffs.splice(bi, 1); gone = true; }
      }
      if (gone) heroRecalc(h, false);
    }
    if (h.shieldT > 0) { h.shieldT -= dt; if (h.shieldT <= 0) { h.shieldT = 0; h.shield = 0; } }
    // мана восстанавливается сама, здоровье — понемногу вне боя (+ регенерация от баффов)
    const regenMp = 1.1 + (h.cls === 'mage' ? 1.4 : h.cls === 'cleric' ? 1.0 : 0);
    if (!h.dead) {
      h.mp = Math.min(h.maxMp, h.mp + regenMp * dt);
      if (h.anim !== 'attack') h.hp = Math.min(h.maxHp, h.hp + (0.35 + ((h.stats && h.stats.regen) || 0)) * dt);
    }
    // павший герой возвращается через 10 секунд рядом с ведомым
    if (h.dead) {
      h.downT -= dt;
      if (h.downT <= 0) {
        h.dead = false; h.hp = Math.round(h.maxHp * 0.6); h.mp = Math.round(h.maxMp * 0.5);
        const p = nearestFree(map, lead.x + 0.8, lead.y + 0.8, 4);
        h.x = p.x; h.y = p.y;
        addFx({ kind: 'ring', x: h.x, y: h.y, r: 1.1, dur: 0.5, col: '#8fe6a0' });
        rg.msg = h.name + ' ВЕРНУЛСЯ В БОЙ'; rg.msgT = 2;
        rsfx.heal();
      }
      continue;
    }
    // идёт анимация удара — в её середине наносим урон, затем отпускаем слот атаки
    if (h.atkSlot || h.atkT > 0) {
      h.atkT -= dt;
      if (!h.atkHit && h.atkT <= 0) { h.atkHit = true; heroResolve(h); }
      if (h.atkT <= -0.2) { h.atkSlot = ''; h.anim = 'idle'; }
    } else if (h.anim === 'attack') h.anim = 'idle';
    if (i === rg.leader) playerUpdate(h, dt, lead);
    else if (typeof net !== 'undefined' && net.on) netHeroUpdate(h, dt);   // сетевой кооп: герой напарника
    else heroAI(h, dt, lead);
  }
  // мягкое расталкивание героев (не стоят в одной точке)
  for (let i = 0; i < rg.heroes.length; i++) {
    for (let j = i + 1; j < rg.heroes.length; j++) {
      const a = rg.heroes[i], b = rg.heroes[j];
      if (a.dead || b.dead) continue;
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
      if (d > 0.0001 && d < 0.6) { const push = (0.6 - d) * 0.5; moveEnt(map, a, -dx / d * push, -dy / d * push, 0.25); }
    }
  }
}

// Управляемый герой: WASD/стрелки/джойстик бега — идти (ходьбы кликом нет), атака в сторону прицела
// (курсор мыши / джойстик прицела) или по захваченной кликом цели; Q/E/R — умения
function playerUpdate(h, dt, lead) {
  const map = rg.map, k = rg.keys, m = rg.mouse;
  mapEnsureAround(map, h.x, h.y);                 // окно 3x3 чанка вокруг героя (v3-карта: поток чанков + LRU)
  const mv = playerMoveVec();
  const sp = h.stats.speed;
  const aim = aimDir(h);
  if (mv) {
    const bodyR = rpgBodyR(h.def, 0.3);
    if (moveEnt(map, h, mv.x * sp * dt, mv.y * sp * dt, bodyR)) {
      if (h.anim !== 'attack') h.anim = 'walk';
      h.flip = mv.sx < 0;
      const ml = Math.hypot(mv.x, mv.y) || 1;      // лицо — единичный вектор (от него конус удара)
      h.faceX = mv.x / ml; h.faceY = mv.y / ml;
    } else if (h.anim !== 'attack') h.anim = 'idle';
  } else if (h.anim !== 'attack') h.anim = 'idle';
  // стоим и целимся — герой поворачивается в сторону прицела
  if (aim && !mv && h.anim !== 'attack') {
    h.flip = (aim.x - aim.y) < 0; h.faceX = aim.x; h.faceY = aim.y;
  }

  // цель по клику живёт, пока враг жив и рядом
  let tgt = h.target && h.target.alive && !h.target.dead ? h.target : null;
  if (tgt && Math.hypot(tgt.x - h.x, tgt.y - h.y) > 9) tgt = null;
  h.target = tgt;

  const c = h.def, basic = c.basic;
  const range = basic.range || c.range;
  const touch = rg.touch && rg.touch.on;
  const mb = (m && m.held) || {};                   // назначенные на ЛКМ/ПКМ умения (зажаты)
  if (!h.atkSlot) {
    const atkHeld = m.attack || k['Space'] || (touch && (rg.touch.atk || rg.touch.atkBtn)) ||
      mb.lmb === 'basic' || mb.rmb === 'basic';
    if (atkHeld) {
      let tc = tgt;
      if (!tc && !aim) tc = nearestMonster(h.x, h.y, range + 0.4);     // без прицела — ближайший враг
      if (tc) {
        if (Math.hypot(tc.x - h.x, tc.y - h.y) > range + rpgHitR(tc.def)) {
          // цель далеко: подходим к ней
          const dx = tc.x - h.x, dy = tc.y - h.y, d = Math.hypot(dx, dy) || 1;
          if (moveEnt(map, h, dx / d * sp * dt, dy / d * sp * dt, rpgBodyR(h.def, 0.3))) {
            if (h.anim !== 'attack') h.anim = 'walk';
            h.flip = (dx - dy) < 0; h.faceX = dx / d; h.faceY = dy / d;
          }
        } else heroTryCast(h, 'basic', tc);
      } else if (aim) {
        heroTryCast(h, 'basic', null, aim.x, aim.y);                   // удар/выстрел в сторону прицела
      }
    }
    // умения: Q / E / R (изученные абилки героя; пустые слоты молчат)
    const slotCast = function (slot, held, defRange) {
      if (!held) return;
      const sk = heroSkill(h, slot);
      if (!sk) return;
      const tc = tgt || (!aim ? nearestMonster(h.x, h.y, sk.range || defRange) : null);
      if (tc) heroTryCast(h, slot, tc); else if (aim) heroTryCast(h, slot, null, aim.x, aim.y);
    };
    slotCast('q', k['KeyQ'] || (touch && rg.touch.q) || mb.lmb === 'q' || mb.rmb === 'q', 2);
    slotCast('e', k['KeyE'] || (touch && rg.touch.e) || mb.lmb === 'e' || mb.rmb === 'e', 2.5);
    slotCast('r', k['KeyR'] || (touch && rg.touch.r) || mb.lmb === 'r' || mb.rmb === 'r', 2.5);
  }
}


// Напарник-ИИ: держит дистанцию класса, бьёт цель, лечит, идёт за ведомым
function heroAI(h, dt, lead) {
  const c = h.def;
  const sp = h.stats.speed * 0.95;
  const range = c.basic.range || c.range;
  const ranged = c.basic.kind === 'shot' || c.basic.kind === 'bolt';
  let tgt = h.target && h.target.alive && !h.target.dead ? h.target : null;
  if (!tgt || h.aiT <= 0) {
    h.aiT = 0.35;
    tgt = nearestMonster(h.x, h.y, 9.5);
    if (!tgt && lead && !lead.dead) tgt = nearestMonster(lead.x, lead.y, 8);
    h.target = tgt;
  }
  h.aiT -= dt;
  // умения напарника: лечение — когда кто-то просел; баффы и щит — в бою (если ещё не висят)
  if (!h.atkSlot) {
    for (let si = 0; si < ABIL_SLOTS.length; si++) {
      const slot = ABIL_SLOTS[si], sk = heroSkill(h, slot);
      if (!sk) continue;
      if (sk.kind === 'heal') {
        for (let i = 0; i < rg.heroes.length; i++) {
          const o = rg.heroes[i];
          if (!o.dead && o.hp < o.maxHp * 0.6) { heroTryCast(h, slot, null); break; }
        }
      } else if (sk.kind === 'buff') {
        if (tgt && !(h.buffs && h.buffs.length)) heroTryCast(h, slot, null);
      } else if (sk.kind === 'shield') {
        if (tgt && !(h.shieldT > 0)) heroTryCast(h, slot, null);
      }
    }
  }
  if (!tgt) {
    if (lead && lead !== h && !lead.dead) {          // без цели — держимся рядом с ведомым (в обход стен)
      const dx = lead.x - h.x, dy = lead.y - h.y, d = Math.hypot(dx, dy);
      if (d > 2.2) {
        const res = stepToward(rg.map, h, lead.x, lead.y, sp, dt, rpgBodyR(h.def, 0.3), 'hl' + rg.heroes.indexOf(h));
        if (res.moved) {
          if (h.anim !== 'attack') h.anim = 'walk';
          h.flip = (res.ux - res.uy) < 0; h.faceX = res.ux; h.faceY = res.uy;
        }
      } else if (h.anim !== 'attack') h.anim = 'idle';
    } else if (h.anim !== 'attack') h.anim = 'idle';
    return;
  }
  const dx = tgt.x - h.x, dy = tgt.y - h.y, d = Math.hypot(dx, dy) || 0.001;
  const ux = dx / d, uy = dy / d;
  faceToward(h, tgt.x, tgt.y);
  const want = ranged ? Math.max(1.6, range * 0.75) : range * 0.8;
  if (d > want + 0.15) {
    const res = stepToward(rg.map, h, tgt.x, tgt.y, sp, dt, rpgBodyR(h.def, 0.3), 'c' + rg.heroes.indexOf(h));
    if (res.moved && h.anim !== 'attack') h.anim = 'walk';
  } else if (ranged && d < want * 0.55) {
    if (moveEnt(rg.map, h, -ux * sp * dt, -uy * sp * dt, rpgBodyR(h.def, 0.3)) && h.anim !== 'attack') h.anim = 'walk';
  } else if (h.anim !== 'attack') h.anim = 'idle';
  if (h.atkSlot) return;
  // боевые умения по слотам Q/E/R: площадь (nova) — когда врагов рядом много, остальные — по дистанции
  for (let si = 0; si < ABIL_SLOTS.length; si++) {
    const slot = ABIL_SLOTS[si], sk = heroSkill(h, slot);
    if (!sk) continue;
    if (sk.kind === 'heal' || sk.kind === 'buff' || sk.kind === 'shield') continue;    // применены выше
    if (sk.kind === 'nova') {
      let near = 0;
      for (let i = 0; i < rg.monsters.length; i++) {
        if (rg.monsters[i].alive && Math.hypot(rg.monsters[i].x - h.x, rg.monsters[i].y - h.y) < (sk.radius || 2) - 0.3) near++;
      }
      if (near >= 2) { heroTryCast(h, slot, tgt); return; }
      continue;
    }
    if (d <= (sk.range || range) + 0.2 && (sk.kind !== 'dash' || d > 1.2)) { if (heroTryCast(h, slot, tgt)) return; }
  }
  if (d <= range + rpgHitR(tgt.def)) heroTryCast(h, 'basic', tgt);
}

// ===================== МОНСТРЫ =====================
// Удар монстра в момент окончания замаха (ranged — снаряд, melee — по дистанции)
function monsterStrike(m, t) {
  const def = m.def;
  if (!t || t.dead) return;
  if (def.kind === 'ranged') {
    const dx = t.x - m.x, dy = t.y - m.y, d = Math.hypot(dx, dy) || 1;
    spawnProj({ x: m.x, y: m.y, vx: dx / d * def.pspeed, vy: dy / d * def.pspeed, dmg: m.dmg, kind: def.proj,
                from: 'mon', life: 3.2 });
    rsfx.arrow();
    return;
  }
  if (Math.hypot(t.x - m.x, t.y - m.y) <= def.range + 0.2 + rpgHitR(t.def)) hurtHero(t, m.dmg);
  if (def.kind === 'brute') {
    addFx({ kind: 'ring', x: m.x, y: m.y, r: def.range + 0.3, dur: 0.28, col: '#d8c070' });
    rg.shake = Math.max(rg.shake, 0.12);
  }
}
function updateMonsters(dt) {
  const map = rg.map;
  for (let i = rg.monsters.length - 1; i >= 0; i--) {
    const m = rg.monsters[i];
    if (!m.alive) { rg.monsters.splice(i, 1); continue; }
    m.animT += dt;
    if (m.hitFlash > 0) m.hitFlash -= dt;
    if (m.slow > 0) m.slow -= dt;
    if (m.boss) { bossAI(m, dt); continue; }
    if (m.stun > 0) {                                  // оглушён — стоит, не бьёт и не идёт
      m.stun -= dt;
      if (m.anim !== 'attack') m.anim = 'idle';
      continue;
    }
    const def = m.def;
    if (!m.target || m.target.dead) m.target = nearestHero(m.x, m.y, m.aggro ? 16 : 8.5);
    if (m.target) m.aggro = true;
    if (m.rec > 0) { m.rec -= dt; m.anim = 'attack'; continue; }
    if (m.wind > 0) {
      m.wind -= dt; m.anim = 'attack';
      if (m.wind <= 0) { monsterStrike(m, m.target); m.rec = 0.3; }
      continue;
    }
    if (m.cd > 0) m.cd -= dt;
    if (def.raise) {                                    // НЕКРОМАНТ поднимает нежить, пока свита не достигла лимита
      if (m.raiseT == null) m.raiseT = def.raise.cd * (0.4 + Math.random() * 0.6);
      m.raiseT -= dt;
      if (m.raiseT <= 0) {
        m.raiseT = def.raise.cd;
        const R = def.raise;
        let cnt = 0;
        for (let j = 0; j < rg.monsters.length; j++) {
          const o = rg.monsters[j];
          if (o.alive && o !== m && o.summonedBy === m && Math.hypot(o.x - m.x, o.y - m.y) < R.range) cnt++;
        }
        if (cnt < R.cap) {
          const p = nearestFree(map, m.x + (Math.random() - 0.5) * 2.4, m.y + (Math.random() - 0.5) * 2.4, 4);
          const type = R.types[Math.floor(Math.random() * R.types.length) % R.types.length];
          const s = spawnMonster(type, p.x, p.y, 0.8);
          if (s) { s.summonedBy = m; s.target = m.target || null; s.aggro = !!m.target; }
          addFx({ kind: 'ring', x: p.x, y: p.y, r: 0.9, dur: 0.45, col: '#8aff6a' });
          addFx({ kind: 'ring', x: m.x, y: m.y, r: 1.4, dur: 0.35, col: '#6ad04a' });
          rsfx.magic();
        }
      }
    }
    const t = m.target;
    if (!t) { if (m.anim !== 'attack') m.anim = 'idle'; continue; }
    const dx = t.x - m.x, dy = t.y - m.y, d = Math.hypot(dx, dy) || 0.001;
    const ux = dx / d, uy = dy / d;
    m.flip = (dx - dy) < 0; m.faceX = ux; m.faceY = uy;      // взгляд на цель (ракурс спрайта)
    const sp = def.speed * (m.slow > 0 ? 0.45 : 1);
    const bodyR = rpgBodyR(def);                 // радиус тела от размера спрайта (не больше 0.5 — проходит двери)
    // расталкивание с другими монстрами (не слипаются в одну точку)
    let px = 0, py = 0;
    for (let j = 0; j < rg.monsters.length; j++) {
      if (j === i) continue;
      const o = rg.monsters[j];
      if (!o.alive) continue;
      const ox = m.x - o.x, oy = m.y - o.y, od = Math.hypot(ox, oy);
      if (od > 0.0001 && od < 0.8) { px += ox / od * (0.8 - od); py += oy / od * (0.8 - od); }
    }
    const ox0 = m.x, oy0 = m.y;
    const hi = rg.heroes.indexOf(t);
    const flowKey = 'h' + (hi < 0 ? 0 : hi);
    let moving = false, mx = 0, my = 0;
    if (def.kind === 'ranged') {
      const keep = def.keep || 4;
      const straight = losClear(map, m.x, m.y, t.x, t.y);
      if (d > def.range || (!straight && d > 1.6)) {
        const r1 = stepToward(map, m, t.x, t.y, sp, dt, bodyR, flowKey);
        mx = r1.ux; my = r1.uy; moving = !!r1.moved;
        if (m.anim !== 'attack') m.anim = 'walk';
      } else if (d < keep * 0.65) {
        moving = moveEnt(map, m, -ux * sp * dt, -uy * sp * dt, bodyR);
        if (!moving) moving = moveEnt(map, m, -uy * sp * dt * (m.side || 1), ux * sp * dt * (m.side || 1), bodyR);
        mx = -ux; my = -uy;
        if (m.anim !== 'attack') m.anim = 'walk';
      } else if (m.cd <= 0 && straight) {
        m.wind = def.windup; m.anim = 'attack'; m.animT = 0; m.cd = def.atkCd;
      } else if (!straight) {
        const r1 = stepToward(map, m, t.x, t.y, sp, dt, bodyR, flowKey);
        mx = r1.ux; my = r1.uy; moving = !!r1.moved;
        if (m.anim !== 'attack') m.anim = 'walk';
      } else if (m.anim !== 'attack') m.anim = 'idle';
    } else {
      if (d > def.range * 0.85) {
        const r1 = stepToward(map, m, t.x, t.y, sp, dt, bodyR, flowKey);
        mx = r1.ux; my = r1.uy; moving = !!r1.moved;
        if (m.anim !== 'attack') m.anim = 'walk';
      } else if (m.cd <= 0) {
        m.wind = def.windup; m.anim = 'attack'; m.animT = 0; m.cd = def.atkCd;
      } else if (m.anim !== 'attack') m.anim = 'idle';
    }
    if (m.strafeT > 0) { if (strafeStep(m, map, mx, my, sp, dt, bodyR)) moving = true; }
    stuckCheck(m, ox0, oy0, sp, dt, moving);
    if (px || py) moveEnt(map, m, px * dt * 2, py * dt * 2, 0.3);
  }
}


// ===================== БОСС (общий ИИ для всех боссов таблицы BOSSES) =====================
// Состояния: sleep → walk (идёт и бьёт в упор) → slam (удар по площади с телеграфом-кругом),
// summon (зовёт монстров вида def.summon, только в ярости), charge (рывок через арену), rec (восстановление).
// Ниже 50% HP — фаза ярости: быстрее, таймеры короче, призыв чаще.
function bossAI(b, dt) {
  const def = b.def, map = rg.map;
  b.animT += dt;
  if (b.hitFlash > 0) b.hitFlash -= dt;
  if (b.slow > 0) b.slow -= dt;
  if (b.state === 'sleep') {
    b.anim = 'idle';
    if (nearestHero(b.x, b.y, 8.5)) {
      b.state = 'walk'; b.aggro = true; rg.bossFight = true;
      rg.msg = def.name + ' ПРОБУДИЛСЯ!'; rg.msgT = 3;
      rsfx.boss(); rg.shake = 0.4;
    }
    return;
  }
  const rage = b.hp <= b.maxHp * 0.5;
  if (rage && b.phase === 1) {
    b.phase = 2;
    rg.msg = def.name + ' В ЯРОСТИ!'; rg.msgT = 2.4;
    rsfx.boss();
    addFx({ kind: 'ring', x: b.x, y: b.y, r: 3.2, dur: 0.7, col: '#ff4030' });
    b.slamT = Math.min(b.slamT, 1.2);
  }
  const t = b.target && !b.target.dead ? b.target : nearestHero(b.x, b.y, 30);
  b.target = t;
  if (!t) { if (b.state === 'walk') b.anim = 'idle'; return; }
  const dx = t.x - b.x, dy = t.y - b.y, d = Math.hypot(dx, dy) || 0.001;
  const ux = dx / d, uy = dy / d;
  b.flip = (dx - dy) < 0; b.faceX = ux; b.faceY = uy;
  const spd = def.speed * (rage ? 1.3 : 1) * (b.slow > 0 ? 0.5 : 1);
  if (b.state === 'walk') {
    b.slamT -= dt; b.summonT -= dt; b.chargeT -= dt;
    if (b.cd > 0) b.cd -= dt;
    if (b.slamT <= 0 && d < 7.5) {
      b.state = 'slam'; b.wind = rage ? 0.8 : 1.05; b.anim = 'attack'; b.animT = 0;
      b.slamX = t.x; b.slamY = t.y;
      addFx({ kind: 'tele', x: b.slamX, y: b.slamY, r: def.slamR, dur: b.wind, col: '#ff4030' });
      rsfx.alert();
      return;
    }
    if (rage && b.summonT <= 0) { b.state = 'summon'; b.wind = 0.75; b.anim = 'attack'; b.animT = 0; return; }
    if (b.chargeT <= 0 && d > 2.6 && d < 8) {
      b.state = 'charge'; b.wind = 0.45; b.anim = 'attack'; b.animT = 0;
      b.cdx = ux; b.cdy = uy; b.chargeLeft = 5.5; b.hitDone = false;
      addFx({ kind: 'arc', x: b.x + ux, y: b.y + uy, r: def.range + 0.8, dur: 0.4, col: '#ff5030' });
      rsfx.alert();
      return;
    }
    if (d <= def.range && b.cd <= 0) { b.state = 'cleave'; b.wind = def.windup; b.anim = 'attack'; b.animT = 0; return; }
    if (d > def.range * 0.8) {
      if (moveEnt(map, b, ux * spd * dt, uy * spd * dt, rpgBodyR(b.def))) b.anim = 'walk';
      else b.anim = 'idle';
    } else b.anim = 'idle';
    return;
  }
  if (b.state === 'rec') { b.rec -= dt; if (b.rec <= 0) b.state = 'walk'; return; }
  b.wind -= dt;
  if (b.state === 'cleave') {
    if (b.wind <= 0) {
      if (d <= def.range + 0.55 + rpgHitR(t.def)) hurtHero(t, b.dmg);
      addFx({ kind: 'arc', x: b.x + ux * 0.8, y: b.y + uy * 0.8, r: def.range + 0.7, dur: 0.24, col: '#ff6040' });
      rsfx.swing();
      b.state = 'rec'; b.rec = rage ? 0.35 : 0.5; b.cd = def.atkCd * (rage ? 0.75 : 1);
    }
    return;
  }
  if (b.state === 'slam') {
    if (b.wind <= 0) {
      if (Math.hypot(t.x - b.slamX, t.y - b.slamY) <= def.slamR) hurtHero(t, b.dmg * 1.6);
      addFx({ kind: 'boom', x: b.slamX, y: b.slamY, r: def.slamR, dur: 0.5, col: '#ff6a3a' });
      rsfx.fire(); rg.shake = 0.35;
      b.state = 'rec'; b.rec = 0.7; b.slamT = def.slamCd * (rage ? 0.7 : 1);
    }
    return;
  }
  if (b.state === 'summon') {
    if (b.wind <= 0) {
      const n = rage ? 3 : 2;
      for (let i = 0; i < n; i++) {
        const ang = (i / n) * Math.PI * 2;
        const p = nearestFree(map, b.x + Math.cos(ang) * 1.8, b.y + Math.sin(ang) * 1.8, 4);
        const s = spawnMonster(def.summon || 'skeleton', p.x, p.y, 0.7);
        if (s) { s.target = t; s.aggro = true; }
        addFx({ kind: 'ring', x: p.x, y: p.y, r: 0.8, dur: 0.4, col: '#b07aff' });
      }
      rsfx.magic();
      rg.msg = def.name + ' ЗОВЁТ ' + (def.summonName || 'ПОМОЩНИКОВ') + '!'; rg.msgT = 2;
      b.state = 'rec'; b.rec = 0.5; b.summonT = def.summonCd * (rage ? 0.7 : 1.3);
    }
    return;
  }
  if (b.state === 'charge') {
    if (b.wind > 0) return;
    const step = 9.5 * dt;
    const moved = moveEnt(map, b, b.cdx * step, b.cdy * step, rpgBodyR(b.def));
    if (!moved) b.chargeLeft = 0; else b.chargeLeft -= step;
    if (!b.hitDone) {
      for (let i = 0; i < rg.heroes.length; i++) {
        const h = rg.heroes[i];
        if (h.dead) continue;
        if (Math.hypot(h.x - b.x, h.y - b.y) < 0.8 + rpgHitR(h.def)) { hurtHero(h, b.dmg * 1.4); b.hitDone = true; break; }
      }
    }
    if (b.chargeLeft <= 0) { b.state = 'rec'; b.rec = 0.55; b.chargeT = def.chargeCd * (rage ? 0.75 : 1); }
    return;
  }
}

