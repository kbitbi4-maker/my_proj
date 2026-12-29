/* ===================== «РОЛЕВАЯ»: ОТРЯД, ХАРАКТЕРИСТИКИ, КРАФТ ===================== */
// Формулы (от характеристик растут урон/здоровье):
//   физ. урон = (dmg класса + оружие) * (1 + ключевой стат * коэф), ключевой стат класса — def.dmgStat:
//               у воина/целителя СИЛА (2.5%), у ЛУЧНИКА ЛОВКОСТЬ (3%) — автоатаки и умения
//   магия     = (mag класса + оружие) * (1 + ИНТЕЛЛЕКТ * 0.05) — урон магии мага и целителя растёт от ИНТЕЛЛЕКТА
//   здоровье  = 50 + ЖИВУЧЕСТЬ * 9 + уровень * 8 + броня(hp)
//   мана      = 20 + ИНТЕЛЛЕКТ * 5 + уровень * 3 + броня(mp)
//   крит      = 3% + ЛОВКОСТЬ * 0.6% (максимум 45%), скорость атаки = 1 + ЛОВКОСТЬ * 0.8%
function xpNeed(level) {
  return RPG_PROGRESS.xpBase + (level - 1) * RPG_PROGRESS.xpPerLevel + (level - 1) * (level - 1) * 6;
}

// ===================== УМЕНИЯ ГЕРОЯ (пул класса из 10 → слоты Q/E/R с рангами 1..5) =====================
// Герой начинает с ОДНОЙ основной абилкой (abilities[0] в слоте Q). Каждые RPG_PROGRESS.abilEvery (3) уровня
// даётся выбор: выучить НОВОЕ умение из пула (в свободный слот) или УСИЛИТЬ изученное (ранг +1).
const ABIL_SLOTS = ['q', 'e', 'r'];
const ABIL_KEYS = { q: 'Q', e: 'E', r: 'R' };
const ABIL_CACHE = {};                            // 'id@rank' -> усиленная копия умения
function abilityDef(cls, id) {
  const c = HERO_CLASSES[cls];
  if (!c || !c.abilities) return null;
  for (let i = 0; i < c.abilities.length; i++) if (c.abilities[i].id === id) return c.abilities[i];
  return null;
}
function abilRankMax() { return RPG_PROGRESS.abilRankMax || 5; }
// Усиление по рангу: сила +25%/ранг, КД −8%/ранг (не ниже 55%), радиус/дальность +6%/ранг
function abilScale(def, rank) {
  rank = clamp(rank | 0 || 1, 1, abilRankMax());
  if (!def || rank <= 1) return def;
  const key = def.id + '@' + rank;
  if (ABIL_CACHE[key]) return ABIL_CACHE[key];
  const o = {};
  for (const k in def) o[k] = def[k];
  const k = 1 + 0.25 * (rank - 1);
  if (def.mult) o.mult = def.mult * k;
  if (def.amount) o.amount = Math.min(0.95, def.amount * (1 + 0.15 * (rank - 1)));
  if (def.cd) o.cd = Math.max(def.cd * 0.55, def.cd * (1 - 0.08 * (rank - 1)));
  if (def.radius) o.radius = def.radius * (1 + 0.06 * (rank - 1));
  if (def.range) o.range = def.range * (1 + 0.06 * (rank - 1));
  if (def.shield) o.shield = def.shield * k;
  if (def.stun) o.stun = def.stun * (1 + 0.15 * (rank - 1));
  if (def.selfHeal) o.selfHeal = def.selfHeal * k;
  if (def.buff) {
    o.buff = {};
    for (const b in def.buff) o.buff[b] = b === 'dur' ? def.buff[b] * (1 + 0.1 * (rank - 1)) : def.buff[b] * k;
  }
  o.rank = rank;
  ABIL_CACHE[key] = o;
  return o;
}
// Варианты выбора: усилить изученные (ранг < макс) + выучить новые (если есть свободный слот)
function abilChoices(h) {
  const out = [];
  const pool = (h.def && h.def.abilities) || [];
  for (let i = 0; i < h.skills.length; i++) {
    const s = h.skills[i];
    if (s.rank >= abilRankMax()) continue;
    out.push({ kind: 'up', id: s.id, slot: ABIL_SLOTS[i], rank: s.rank, sk: abilityDef(h.cls, s.id) });
  }
  if (h.skills.length < ABIL_SLOTS.length) {
    for (let i = 0; i < pool.length && out.length < 4; i++) {
      const a = pool[i];
      let has = false;
      for (let j = 0; j < h.skills.length; j++) if (h.skills[j].id === a.id) has = true;
      if (has) continue;
      out.push({ kind: 'new', id: a.id, slot: ABIL_SLOTS[h.skills.length], rank: 1, sk: a });
    }
  }
  return out.slice(0, 4);
}
// Применить выбор (кнопка в панели «УМЕНИЯ»): новая абилка в свободный слот или +1 ранг изученной
function applyAbilityPick(h, id, up) {
  if (!h || !h.abilPts) return false;
  if (!abilityDef(h.cls, id)) return false;
  if (up) {
    for (let i = 0; i < h.skills.length; i++) {
      const s = h.skills[i];
      if (s.id !== id || s.rank >= abilRankMax()) continue;
      s.rank++; h.abilPts--;
      return true;
    }
    return false;
  }
  if (h.skills.length >= ABIL_SLOTS.length) return false;
  for (let i = 0; i < h.skills.length; i++) if (h.skills[i].id === id) return false;
  h.skills.push({ id: id, rank: 1 });
  h.abilPts--;
  return true;
}
// Напарник-ИИ выбирает сам: сперва новые умения в свободные слоты, затем усиливает первые по порядку
function autoPickAbil(h) {
  let guard = 0;
  while (h.abilPts > 0 && guard++ < 12) {
    const ch = abilChoices(h);
    if (!ch.length) break;
    let pick = null;
    for (let i = 0; i < ch.length; i++) if (ch[i].kind === 'new') { pick = ch[i]; break; }
    if (!pick) pick = ch[0];
    if (!applyAbilityPick(h, pick.id, pick.kind === 'up')) break;
  }
}
// Сумма активных БАФФОВ героя (умения kind:'buff'): урон/броня/скорость/регенерация
function heroBuffSum(h) {
  const s = { dmg: 0, armor: 0, speed: 0, regen: 0 };
  const bl = h.buffs || [];
  for (let i = 0; i < bl.length; i++) {
    s.dmg += bl[i].dmg || 0; s.armor += bl[i].armor || 0;
    s.speed += bl[i].speed || 0; s.regen += bl[i].regen || 0;
  }
  return s;
}
// Наложить бафф (обновляется, если такой же уже висит) и пересчитать характеристики
function heroBuffAdd(h, buff, dur) {
  if (!h || h.dead) return;
  h.buffs = h.buffs || [];
  const b = { dmg: buff.dmg || 0, armor: buff.armor || 0, speed: buff.speed || 0, regen: buff.regen || 0,
              t: dur || buff.dur || 6 };
  h.buffs.push(b);
  heroRecalc(h, false);
}

// Стартовое умение героя: выбор игрока на экране отряда (rg.startSkill[класс]) или первое из пула
function startSkillOf(cls) {
  const c = HERO_CLASSES[cls];
  if (!c || !c.abilities || !c.abilities.length) return null;
  const id = (rg.startSkill && rg.startSkill[cls]) || '';
  for (let i = 0; i < c.abilities.length; i++) if (c.abilities[i].id === id) return c.abilities[i];
  return c.abilities[0];
}
function heroNew(clsId, auto, startId) {
  const c = HERO_CLASSES[clsId];
  const sk0 = (startId && abilityDef(clsId, startId)) ? startId
    : ((c.abilities && c.abilities[0]) ? c.abilities[0].id : '');
  const h = {
    cls: clsId, def: c, name: c.name, level: 1, xp: 0, xpNext: xpNeed(1), points: 0,
    str: c.base.str, dex: c.base.dex, int: c.base.int, vit: c.base.vit,
    hp: 0, mp: 0, maxHp: 0, maxMp: 0, stats: null,
    x: 0, y: 0, facing: 1, flip: false, anim: 'idle', animT: 0,
    atkT: 0, atkDur: 0, atkSlot: '', atkHit: false, atkTarget: null,
    cd: { basic: 0, q: 0, e: 0, r: 0 }, gear: { weapon: null, armor: null },
    // умения: изученные абилки класса (слоты Q/E/R) с рангами; abilPts — неиспользованные выборы умений
    skills: [{ id: sk0, rank: 1 }],
    abilPts: 0, buffs: [], shield: 0, shieldT: 0,
    dead: false, downT: 0, hitFlash: 0, target: null, aiT: 0,
    isPlayer: !auto, auto: !!auto
  };
  heroRecalc(h, true);
  return h;
}

// Бонусы надетых предметов
function equipBonus(h) {
  const b = { dmg: 0, mag: 0, str: 0, dex: 0, int: 0, vit: 0, hp: 0, mp: 0, armor: 0 };
  ['weapon', 'armor'].forEach(function (s) {
    const it = h.gear[s] && ITEMS[h.gear[s]];
    if (!it) return;
    for (const k in it.bonus) b[k] += it.bonus[k];
  });
  return b;
}

// Все производные характеристики героя (пересчитываются при смене экипировки/очков/уровня)
function heroStats(h) {
  const c = h.def, g = equipBonus(h);
  const str = h.str + g.str, dex = h.dex + g.dex, int = h.int + g.int, vit = h.vit + g.vit;
  const dexDmg = c.dmgStat === 'dex';                      // лучник: урон от ЛОВКОСТИ (автоатаки и умения)
  const bf = heroBuffSum(h);                               // активные БАФФЫ умений (урон/броня/бег/реген)
  return {
    str: str, dex: dex, int: int, vit: vit,
    phys: (c.dmg + g.dmg) * (1 + (dexDmg ? dex * 0.03 : str * 0.025)) * (1 + bf.dmg),
    mag: (c.mag + g.mag) * (1 + int * 0.05) * (1 + bf.dmg),
    maxHp: Math.round(50 + vit * 9 + h.level * RPG_PROGRESS.hpPerLevel + g.hp),
    maxMp: Math.round(20 + int * 5 + h.level * RPG_PROGRESS.mpPerLevel + g.mp),
    crit: Math.min(0.45, 0.03 + dex * 0.006),
    aspd: 1 + dex * 0.008,
    armor: Math.round((str * 0.2 + dex * 0.3 + vit * 0.4 + h.level * 1.5 + g.armor) * (1 + bf.armor)),
    speed: (c.speed + dex * 0.01) * (1 + bf.speed),
    regen: bf.regen
  };
}
function heroRecalc(h, full) {
  const st = heroStats(h);
  const oldHp = h.maxHp || 0, oldMp = h.maxMp || 0;
  h.stats = st; h.maxHp = st.maxHp; h.maxMp = st.maxMp;
  if (full || !oldHp) { h.hp = st.maxHp; h.mp = st.maxMp; return; }
  if (st.maxHp > oldHp) h.hp += st.maxHp - oldHp;
  if (st.maxMp > oldMp) h.mp += st.maxMp - oldMp;
  h.hp = Math.min(h.hp, st.maxHp);
  h.mp = Math.min(h.mp, st.maxMp);
}
// Урон по герою: броня снижает (100 / (100 + броня*3)), у воина ещё множитель класса
function heroMitigate(h, dmg) {
  const ar = h.stats ? h.stats.armor : 0;
  return dmg * (100 / (100 + ar * 3)) * (h.def.armorMul || 1);
}

// ---- Опыт и уровни: за уровень +3 очка характеристик; напарники-ИИ тратят их сами ----
function autoSpend(h) {
  if (!h.points) return;
  const g = h.def.grow, order = [];
  ['int', 'str', 'dex', 'vit'].forEach(function (k) { if (g[k] > 0) order.push(k); });
  if (!order.length) order.push('vit');
  let i = 0;
  while (h.points > 0) {
    h[order[i % order.length]]++;
    h.points--;
    i++;
    if (i > 400) break;
  }
  heroRecalc(h, false);
}
function heroGainXp(h, xp) {
  if (h.dead) return 0;
  let ups = 0;
  h.xp += xp;
  while (h.xp >= h.xpNext) {
    h.xp -= h.xpNext;
    h.level++;
    h.points += RPG_PROGRESS.points;
    h.xpNext = xpNeed(h.level);
    if (h.level % (RPG_PROGRESS.abilEvery || 3) === 0) h.abilPts++;      // выбор умения каждые 3 уровня
    if (h.auto) autoSpend(h);
    heroRecalc(h, false);
    h.hp = h.maxHp; h.mp = h.maxMp;
    ups++;
    if (ups > 30) break;
  }
  if (h.auto && h.abilPts > 0) autoPickAbil(h);       // напарник-ИИ выбирает умения сам
  return ups;
}
// Вложить очко в характеристику (панель персонажа, клавиша C)
function heroSpend(h, stat) {
  if (h.points <= 0) return false;
  if (stat !== 'str' && stat !== 'dex' && stat !== 'int' && stat !== 'vit') return false;
  h[stat]++;
  h.points--;
  heroRecalc(h, false);
  return true;
}
function heroEquip(h, itemId) {
  const it = ITEMS[itemId];
  if (!it || (it.cls && it.cls !== h.cls)) return false;
  h.gear[it.type] = itemId;
  heroRecalc(h, false);
  return true;
}

// ---- Добыча отряда (общий кошелёк: золото и материалы) ----
function lootAdd(gold, mats) {
  if (typeof net !== 'undefined' && net.on && net.role === 'client') return;   // добыча приходит снапшотом
  rg.loot.gold += gold || 0;
  if (mats) for (const k in mats) rg.loot.mats[k] = (rg.loot.mats[k] || 0) + mats[k];
}
function lootCan(rec) {
  if (rg.loot.gold < rec.gold) return false;
  for (const k in rec.mats) if ((rg.loot.mats[k] || 0) < rec.mats[k]) return false;
  return true;
}
// Кому достанется предмет: оружие — герою своего класса, броня — ведомому (rg.leader); нет класса — null
function recipeHero(rec) {
  const it = ITEMS[rec.item];
  if (it.cls) {
    for (let i = 0; i < rg.heroes.length; i++) if (rg.heroes[i].cls === it.cls) return rg.heroes[i];
    return null;
  }
  return rg.heroes[rg.leader] || rg.heroes[0] || null;
}
function recipeReady(rec) { return lootCan(rec) && !!recipeHero(rec); }
function doCraft(rec) {
  const h = recipeHero(rec);
  if (!h || !lootCan(rec)) return false;
  rg.loot.gold -= rec.gold;
  for (const k in rec.mats) rg.loot.mats[k] -= rec.mats[k];
  heroEquip(h, rec.item);
  return true;
}

// ---- Награды и квесты ----
function partyGainXp(xp) {
  let ups = 0;
  rg.heroes.forEach(function (h) { ups += heroGainXp(h, xp); });
  return ups;
}
function giveReward(rw) {
  if (!rw) return 0;
  const ups = partyGainXp(rw.xp || 0);
  lootAdd(rw.gold || 0, rw.mats || null);
  return ups;
}
// Проверка квестов (после каждого убийства и после победы над боссом)
function questCheck() {
  let changed = 0;
  while (rg.questIdx < QUESTS.length) {
    const q = QUESTS[rg.questIdx];
    const done = q.kind === 'kill' ? rg.killsTotal >= q.n : (q.kind === 'boss' ? rg.bossDead : false);
    if (!done) break;
    rg.questIdx++;
    const ups = giveReward(q.reward);
    rg.msg = 'КВЕСТ ВЫПОЛНЕН: ' + q.title + (ups ? ' (+УРОВЕНЬ!)' : '');
    rg.msgT = 3.6;
    changed++;
    if (ups) rsfx.levelup(); else rsfx.quest();
  }
  return changed;
}
function questProgress() {
  if (rg.questIdx >= QUESTS.length) return null;
  const q = QUESTS[rg.questIdx];
  const cur = q.kind === 'kill' ? Math.min(rg.killsTotal, q.n) : (rg.bossDead ? 1 : 0);
  return { q: q, cur: cur, need: q.n };
}

