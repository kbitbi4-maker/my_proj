/* ===================== ЛОГИКА ИГРЫ ===================== */

/* ===================== ЛОГИКА ИГРЫ ===================== */
function resetPlayer(tp) {
  const p = tp || player;                          // tp — второй герой в сетевой игре
  const ch = tp && tp.char ? tp.char : charDef();
  // Метрики мира (ярусы/разрывы/дэш-зоны) — только для основного игрока; в кооперативе
  // рельеф строится под дино (jumpMul=1), чтобы его прошёл и герой с более высоким прыжком
  if (!tp) applyCharMetrics(net.coop ? 1 : ch.jump, ch.speed);
  p.char = ch;
  p.baseDmg = ch.dmg; p.baseCd = ch.cd; p.baseMove = ch.speed;
  p.baseDps = ch.dmg / ch.cd;
  p.moveSpeed = ch.speed;
  p.jumpV = -790 * Math.sqrt(ch.jump || 1);
  p.x = 160; p.y = GROUND_Y - DINO_H;
  p.vx = 0; p.vy = 0; p.knockVx = 0;
  p.facing = 1; p.onGround = true;
  p.hp = 100; p.maxHp = 100;
  p.iframes = 0; p.hurtFlash = 0;
  p.biteT = 0; p.biteCd = 0; p.biteCdMax = ch.cd;
  p.biteDmg = ch.dmg; p.biteId = 0;
  p.biteUp = false; p.upT = 0;
  p.combo = 0; p.comboT = 0; p.hopAir = false;
  p.dmgMult = 1; p.regen = 0;
  p.dashT = 0; p.dashVx = 0; p.dashCharges = DASH_CHARGES; p.dashRe = 0;
  p.animT = 0; p.jumpBuf = 0; p.perkCounts = {};
  p.surf = null; p.dropT = 0; p.dropFrom = null; p.downHeld = false; p.sinkT = 0; p.sinkH = null;
  p.down = false; p.downT = 0;
}

// ---- Опасный ландшафт и ярусы рельефа: детерминированная генерация вокруг камеры ----
function hash2(a, b) {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
// Описание опасности текущего уровня (ширины и кувшинки зависят от её вида)
function hazDef() { return LEVELS[clamp(game.level, 0, LEVELS.length - 1)].hazard; }
// ---- Поверхности мира: земля (сплошная) + настилы (односторонние) + кувшинки ----
// Ярус t: верх на высоте GROUND_Y - t*TIER_STEP. Земля — грунт от яруса вниз (стена сбоку),
// настил ловится только сверху (снизу пролетаем, ▼ — спрыгнуть). Опасность — только ярус 0.
function r8(v) { return Math.round(v / 8) * 8; }
function yOfTier(t) { return GROUND_Y - t * TIER_STEP; }
function inFlat(x) { return !!game.flat && x >= game.flat.x0 && x <= game.flat.x1; }
function flatY() { return yOfTier(game.flat.tier); }
function tierOfY(y) { return clamp(Math.round((GROUND_Y - y) / TIER_STEP), 0, TIER_MAX); }

// Блок земли в точке x (по построению он один) или null.
// Точное попадание приоритетно (на стыке ярусов берём верхний блок), а у самой кромки обрыва
// работает «зацеп» PLAT_GRAB: дино ещё стоит/приземляется за 8 px до края (как на настиле)
function groundBlockAt(x) {
  let near = null;
  for (let i = 0; i < game.grounds.length; i++) {
    const b = game.grounds[i];
    if (b.x0 - PLAT_GRAB > x) break;
    if (x >= b.x0 && x <= b.x1) return b;
    if (x >= b.x0 - PLAT_GRAB && x <= b.x1 + PLAT_GRAB) near = b;
  }
  return near;
}
// Верх земли в точке x (любой ярус) или null
function groundTopAny(x) {
  if (inFlat(x)) return flatY();
  const b = groundBlockAt(x);
  return b ? yOfTier(b.tier) : null;
}
// Земля под ногами: верх не выше ног (или null)
function groundTopAt(x, feetY) {
  const y = groundTopAny(x);
  return y != null && y >= feetY - 4 ? y : null;
}
// Ближайшая поверхность (земля/настил/кувшинка) на уровне/ниже y: {y, kind, tier, ref} или null
function surfUnder(x, y) {
  let best = null;
  const take = function (yy, kind, tier, ref) {
    if (yy < y - 4) return;
    if (!best || yy < best.y) best = { y: yy, kind: kind, tier: tier || 0, ref: ref || null };
  };
  const gb = inFlat(x) ? null : groundBlockAt(x);
  if (inFlat(x)) take(flatY(), 'ground', game.flat.tier, null);
  else if (gb) take(yOfTier(gb.tier), 'ground', gb.tier, gb);
  if (!inFlat(x)) {
    for (let i = 0; i < game.plats.length; i++) {
      const p = game.plats[i];
      if (p.x0 - PLAT_GRAB > x) break;
      if (x < p.x0 - PLAT_GRAB || x > p.x1 + PLAT_GRAB) continue;
      take(yOfTier(p.tier), 'plat', p.tier, p);
    }
    for (let i = 0; i < game.hazards.length; i++) {
      const h = game.hazards[i];
      if (!h.pads) continue;
      for (let j = 0; j < h.pads.length; j++) {
        const pd = h.pads[j];
        if (x >= pd.x - PLAT_GRAB && x <= pd.x + pd.w + PLAT_GRAB) take(pd.y, 'pad', 0, pd);
      }
    }
  }
  return best;
}
// Опора ровно под ногами (стоим на ней)
function supportAt(x, feetY) {
  const s = surfUnder(x, feetY);
  return s && Math.abs(s.y - feetY) <= 4 ? s : null;
}
// Приземление при падении: ноги пересекли верх поверхности (f0..f1); dropFrom — не цепляемся
// за покинутую площадку и всё, что на её уровне или выше
function landAt(x, f0, f1, dropFrom) {
  let best = null;
  const take = function (yy, kind, tier, ref) {
    if (yy < f0 - 2 || yy > f1) return;
    if (dropFrom != null && yy >= dropFrom - 2) return;
    if (!best || yy < best.y) best = { y: yy, kind: kind, tier: tier || 0, ref: ref || null };
  };
  if (inFlat(x)) { take(flatY(), 'ground', game.flat.tier, null); return best; }
  const gb = groundBlockAt(x);
  if (gb) take(yOfTier(gb.tier), 'ground', gb.tier, gb);
  for (let i = 0; i < game.plats.length; i++) {
    const p = game.plats[i];
    if (p.x0 - PLAT_GRAB > x) break;
    if (x < p.x0 - PLAT_GRAB || x > p.x1 + PLAT_GRAB) continue;
    take(yOfTier(p.tier), 'plat', p.tier, p);
  }
  for (let i = 0; i < game.hazards.length; i++) {
    const h = game.hazards[i];
    if (!h.pads) continue;
    for (let j = 0; j < h.pads.length; j++) {
      const pd = h.pads[j];
      if (x >= pd.x - PLAT_GRAB && x <= pd.x + pd.w + PLAT_GRAB) take(pd.y, 'pad', 0, pd);
    }
  }
  return best;
}
// Есть ли безопасная поверхность ниже ног (куда спрыгнуть с настила по ▼)
function canDrop(x, feetY) {
  const s = surfUnder(x, feetY + 6);
  return !!s && s.y > feetY + 6;
}
// Земля выше ног в точке cx (уступ вверх — стена для дино и монстров)
function enemyWall(cx, feetY) {
  const y = groundTopAny(cx);
  return y != null && y < feetY - 5;
}
// Стена-уступ: земля впереди выше ног (в крутой обрыв не войти, нужен прыжок)
function wallBlocked(px0, feetY) {
  if (game.flat) return false;
  const l = px0 + PLAYER_HB.ox, r = px0 + PLAYER_HB.ox + PLAYER_HB.w;
  return enemyWall(l, feetY) || enemyWall(r, feetY);
}
// Опасность ровно под центром (только ярус 0; на арене босса её нет).
// Границы точные: земля заканчивается ровно у края опасности (запас даёт PLAT_GRAB на настилах)
function hazardAt(x) {
  if (inFlat(x)) return null;
  for (let i = 0; i < game.hazards.length; i++) {
    const h = game.hazards[i];
    if (h.x > x) break;
    if (x > h.x && x < h.x + h.w) return h;
  }
  return null;
}

// ---- Генератор уровней (как в Contra): секции-макросы, детерминированно от сида уровня ----
// Каждая секция начинается и заканчивается землёй яруса 0; внутри — подъёмы, низины с опасностью,
// развилки на 2–3 яруса, обрывы и разрывы. Опасность выводится из разрывов земли (только ярус 0).
function addGround(x0, x1, tier) { if (x1 > x0) game.grounds.push({ x0: x0, x1: x1, tier: tier || 0 }); }
function addPlat(x0, x1, tier) { if (x1 > x0) game.plats.push({ x0: x0, x1: x1, tier: tier }); }
function addHint(x, tier) { game.hints.push({ x: x, tier: tier, used: false }); }
function hintsAlong(x0, x1, tier, step) {
  step = step || 320;
  for (let x = x0 + 160; x <= x1 - 160; x += step) addHint(x, tier);
}
// Земля/настил с разрывами: gaps = [[a,b],...] (зажимаются внутрь, по краям остаются площадки)
function addSpanGaps(kind, x0, x1, tier, gaps) {
  gaps.sort(function (a, b) { return a[0] - b[0]; });
  let cur = x0;
  for (let i = 0; i < gaps.length; i++) {
    const a = clamp(gaps[i][0], x0 + 120, x1 - 160);
    const b = clamp(gaps[i][1], a + 72, x1 - 120);
    if (kind === 'g') addGround(cur, a, tier); else addPlat(cur, a, tier);
    cur = b;
  }
  if (kind === 'g') addGround(cur, x1, tier); else addPlat(cur, x1, tier);
}
function tier0Cover(x) {
  for (let i = 0; i < game.grounds.length; i++) {
    const b = game.grounds[i];
    if (b.x0 > x) break;
    if (b.tier === 0 && x > b.x0 && x < b.x1) return true;
  }
  return false;
}
// Опасность на месте разрывов земли (ярус 0): жидкость/песок/лава биома; кувшинки — по запросу секции
function addHazardRange(x0, x1, hz, g) {
  const h = { x: x0, w: x1 - x0, kind: hz.kind || 'liquid', y: GROUND_Y };
  if (h.kind === 'liquid' && hz.pad) {
    for (let i = 0; i < g.padRanges.length; i++) {
      const r = g.padRanges[i];
      if (x0 < r[0] - 8 || x1 > r[1] + 8) continue;
      h.pad = hz.pad; h.pads = [];
      const pw = Math.round(PAD_STEP / 2);       // ширина кувшинки/льдины/камня
      let c = x0 + pw + 40;                      // шаг PAD_STEP (меньше JUMP_LEN героя — перепрыгивается)
      while (true) {
        h.pads.push({ x: c - pw / 2, w: pw, y: GROUND_Y - 2 });
        if (x1 - c <= PAD_STEP - 14) break;
        c += PAD_STEP;
      }
      break;
    }
  }
  game.hazards.push(h);
}
function addHazardsTo(xEnd) {
  const g = game.gen, hz = hazDef();
  if (xEnd <= g.hazX) return;
  const pts = [g.hazX, xEnd];
  for (let i = 0; i < game.grounds.length; i++) {
    const b = game.grounds[i];
    if (b.x1 <= g.hazX || b.x0 >= xEnd) continue;
    if (b.x0 > g.hazX) pts.push(b.x0);
    if (b.x1 < xEnd) pts.push(b.x1);
  }
  pts.sort(function (a, b) { return a - b; });
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1];
    if (b - a < 8 || a < SAFE_START) continue;
    if (!tier0Cover((a + b) / 2)) addHazardRange(a, b, hz, g);
  }
  g.hazX = xEnd;
}
function genReset() {
  game.grounds = []; game.plats = []; game.hazards = []; game.hints = []; game.dashMarks = [];
  game.gen = { seed: game.level * 31 + 5, x: SAFE_START, sec: 0, hard: 0, rest: 0,
               dashes: 0, dashX: null, dashTip: false, hazX: 0, padRanges: [],
               tri: game.level % 5 === 4, triDone: false };   // tri: третий ярус (ярус 4) — каждый 5-й уровень (20%)
  addGround(WORLD_LEFT, SAFE_START, 0);          // безопасный старт: ровная земля (с запасом влево — кадр камеры шире)
  for (let x = 640; x <= SAFE_START - 160; x += 320) addHint(x, 0);
  addHazardsTo(SAFE_START);
}
// --- секции (все: вход и выход — земля яруса 0) ---
function secLand() {
  const g = game.gen;
  const n = r8(480 + hash2(g.sec, g.seed + 11) * 480);
  addGround(g.x, g.x + n, 0);
  hintsAlong(g.x, g.x + n, 0, 320);
  g.x += n;
}
function secJump() {
  const g = game.gen;
  const w = 72 + Math.round(hash2(g.sec, g.seed + 7) * ((GAP_J - 72) / 8)) * 8;   // 72..GAP_J: обычный прыжок
  const len = r8(360 + hash2(g.sec, g.seed + 13) * 280);
  addGround(g.x + w, g.x + w + len, 0);
  hintsAlong(g.x + w, g.x + w + len, 0, 320);
  g.x += w + len;
}
function secDash() {
  const g = game.gen;
  const w = GAP_DASH_MIN + Math.round(hash2(g.sec, g.seed + 7) * ((GAP_DASH_MAX - GAP_DASH_MIN) / 8)) * 8;   // GAP_DASH_MIN..MAX: только прыжок + дэш
  const len = r8(400 + hash2(g.sec, g.seed + 13) * 240);
  const x0 = g.x, x1 = g.x + w;
  addGround(x1, x1 + len, 0);
  game.dashMarks.push({ x0: x0, x1: x1, tier: 0 });
  if (g.dashX == null) g.dashX = x0;
  g.dashes++;
  g.x = x1 + len;
}
function secTerraces() {
  const g = game.gen;
  const up = 1 + Math.round(hash2(g.sec, g.seed + 17));             // террасы земли 0 -> +1/+2 -> 0
  const x = g.x;
  addGround(x, x + 320, 0);
  addGround(x + 320, x + 800, up);
  addGround(x + 800, x + 1120, 0);
  hintsAlong(x + 320, x + 800, up, 320);
  g.x = x + 1120;
}
// Низина: земля обрывается в опасность (вода/песок/лава/пропасть), путь — по настилам сверху.
// Заход на настил — за 160 px до обрыва; если нижний настил прерывается, сверху идёт второй ярус.
function secLowland() {
  const g = game.gen, seed = g.seed, sec = g.sec, hz = hazDef();
  const span = r8((960 + hash2(sec, seed + 23) * 1600) * (1 + Math.min(0.4, game.level * 0.04)));
  const canPads = hz.kind === 'liquid' && !!hz.pad;
  const h = hash2(sec, seed + 29);
  const x = g.x, x1 = x + span;
  let mode = 'single';
  if (canPads && h < 0.30) mode = 'pads';        // низ — кувшинки (рискованно), верх — настил 2
  else if (h < 0.66) mode = 'single';            // один путь по настилу 2 (с островками)
  else if (h < 0.88) mode = 'two';               // два яруса настилов: 2 (нижний) и 4 (верхний)
  else mode = 'dash';                            // разрыв на настиле 2 — только прыжок + дэш
  if (mode === 'pads') {
    addPlat(x - 160, x1, 2);
    g.padRanges.push([x, x1]);
    hintsAlong(x, x1, 2, 400);
  } else if (mode === 'single') {
    const gaps = [];
    if (span >= 700) {
      const gw = 72 + Math.round(hash2(sec, seed + 37) * 6) * 8;
      const gx = x + r8(span * 0.42);
      gaps.push([gx, gx + gw]);                  // островок: разрыв 72..120, проходим прыжком
    }
    addSpanGaps('p', x - 160, x1, 2, gaps);
    hintsAlong(x, x1, 2, 400);
  } else if (mode === 'two') {
    const gw = 72 + Math.round(hash2(sec, seed + 47) * 6) * 8;
    const gx = x + r8(span * 0.45);
    addSpanGaps('p', x - 160, x1, 2, [[gx, gx + gw]]);   // нижний настил с разрывом
    addPlat(x + r8(Math.min(240, span * 0.25)), x1, 4);  // верхний сплошной — «спаситель»
    hintsAlong(x, x1, 2, 400); hintsAlong(x + 240, x1, 4, 480);
  } else {
    const gw = GAP_DASH_MIN + Math.round(hash2(sec, seed + 53) * ((GAP_DASH_MAX - GAP_DASH_MIN) / 8)) * 8;
    const gx = x + r8(span * 0.45);
    addSpanGaps('p', x - 160, x1, 2, [[gx, gx + gw]]);
    game.dashMarks.push({ x0: gx, x1: gx + gw, tier: 2 });
    if (g.dashX == null) g.dashX = gx;
    g.dashes++;
  }
  const shore = r8(360 + hash2(sec, seed + 59) * 240);
  addGround(x1, x1 + shore, 0);                  // берег: земля возвращается
  hintsAlong(x1, x1 + shore, 0, 320);
  g.x = x1 + shore;
}
// Развилка: земля + настил 2 (+ иногда 4) — 2–3 параллельных маршрута с врагами и своими разрывами
function secSplit() {
  const g = game.gen, seed = g.seed, sec = g.sec;
  const span = r8(960 + hash2(sec, seed + 61) * 1120);
  const x = g.x, x1 = x + span;
  const gapsG = [];
  if (hash2(sec, seed + 67) < 0.6) {
    const gw = 72 + Math.round(hash2(sec, seed + 71) * 6) * 8;
    const gx = x + r8(span * 0.5);
    gapsG.push([gx, gx + gw]);
  }
  addSpanGaps('g', x, x1, 0, gapsG);
  const gaps2 = [];
  if (hash2(sec, seed + 73) < 0.6) {
    const gw = 72 + Math.round(hash2(sec, seed + 79) * 6) * 8;
    const gx = x + r8(span * (0.3 + 0.4 * hash2(sec, seed + 83)));
    gaps2.push([gx, gx + gw]);
  }
  addSpanGaps('p', x - 160, x1, 2, gaps2);
  if (hash2(sec, seed + 89) < 0.45) {
    addPlat(x + 160, x1, 4);
    hintsAlong(x + 160, x1, 4, 480);
  }
  hintsAlong(x, x1, 0, 400); hintsAlong(x, x1, 2, 400);
  g.x = x1;
}
// Третий ярус (только на каждом 5-м уровне — 20% уровней): ярус 0 целиком опасен (земли нет),
// второй маршрут (ярус 2) обрывается — пройти можно только по третьему (ярус 4, сквозной).
function secThird() {
  const g = game.gen, seed = g.seed, sec = g.sec;
  const span = r8(720 + hash2(sec, seed + 151) * 560);
  const x = g.x, x1 = x + span;
  const brk = x + r8(Math.max(240, Math.min(span * 0.4, 480)));   // где обрывается второй маршрут
  addPlat(x - 160, brk, 2);                      // второй маршрут: заход за 160 px до обрыва земли
  addPlat(x + 80, x1, 4);                        // третий маршрут: сплошной, до самого берега
  hintsAlong(x - 160, brk, 2, 400);
  hintsAlong(x + 80, x1, 4, 400);
  const shore = r8(360 + hash2(sec, seed + 157) * 240);
  addGround(x1, x1 + shore, 0);                  // берег: земля возвращается
  hintsAlong(x1, x1 + shore, 0, 320);
  g.triDone = true;
  g.x = x1 + shore;
}
// Порядок в списках мира (секции добавляют настилы/подсказки не строго по x — сортируем после секции):
// поиск поверхностей и подсказок идёт с ранним выходом по x0, ему нужен порядок
function sortWorld() {
  game.grounds.sort(function (a, b) { return a.x0 - b.x0; });
  game.plats.sort(function (a, b) { return a.x0 - b.x0; });
  game.hazards.sort(function (a, b) { return a.x - b.x; });
  game.hints.sort(function (a, b) { return a.x - b.x; });
  game.dashMarks.sort(function (a, b) { return a.x0 - b.x0; });
}
// Выбор секции: детерминированно от номера секции и сида; гарантия — минимум 1 дэш-разрыв на уровень,
// сложные участки (низина/развилка/дэш) не идут подряд больше двух, после них — передышка
function genSection() {
  const g = game.gen, h = hash2(g.sec + 1, g.seed + 101);
  g.sec++;
  const needDash = g.dashes < 1 + (game.level >= 3 ? 1 : 0);
  let kind;
  if (needDash && g.x >= 1600) kind = 'dash';
  else if (g.hard >= 2) kind = h < 0.55 ? 'land' : (h < 0.8 ? 'jump' : 'terrace');
  else if (g.rest >= 2) kind = h < 0.55 ? 'lowland' : (h < 0.8 ? 'split' : 'lowland');
  else if (h < 0.18) kind = 'land';
  else if (h < 0.34) kind = 'jump';
  else if (h < 0.44) kind = 'terrace';
  else if (h < 0.78) kind = 'lowland';
  else if (h < 0.94) kind = 'split';
  else kind = 'dash';
  // третий ярус: на таких уровнях часть низин/развилок — секция «только по третьему маршруту»
  // (минимум одна за уровень, дальше — по сиду)
  if (g.tri && (kind === 'lowland' || kind === 'split') &&
      (!g.triDone || hash2(g.sec, g.seed + 131) < 0.4)) kind = 'third';
  if (kind === 'land') secLand();
  else if (kind === 'jump') secJump();
  else if (kind === 'terrace') secTerraces();
  else if (kind === 'lowland') secLowland();
  else if (kind === 'split') secSplit();
  else if (kind === 'third') secThird();
  else secDash();
  if (kind === 'lowland' || kind === 'split' || kind === 'dash' || kind === 'third') { g.hard++; g.rest = 0; }
  else { g.rest++; g.hard = 0; }
  addHazardsTo(g.x);
  sortWorld();
}
// Догенерировать мир до x (секции добавляются по мере ухода вправо)
function ensureWorld(x) {
  if (!game.gen) genReset();
  let guard = 0;
  while (game.gen.x < x && guard++ < 200) genSection();
}
// Обновление мира вокруг камеры: догенерация вправо и чистка далеко позади
function updateWorld() {
  ensureWorld(game.camX + VW + 1200);
  const cut = game.camX - 2600;
  if (game.grounds.length && game.grounds[0].x1 < cut) game.grounds = game.grounds.filter(function (b) { return b.x1 >= cut; });
  if (game.plats.length && game.plats[0].x1 < cut) game.plats = game.plats.filter(function (p) { return p.x1 >= cut; });
  if (game.hazards.length && game.hazards[0].x + game.hazards[0].w < cut) game.hazards = game.hazards.filter(function (h) { return h.x + h.w >= cut; });
  if (game.hints.length && game.hints[0].x < cut) game.hints = game.hints.filter(function (h) { return h.x >= cut; });
  if (game.dashMarks.length && game.dashMarks[0].x1 < cut) game.dashMarks = game.dashMarks.filter(function (m) { return m.x1 >= cut; });
}
function startLevel(i) {
  ensureLevel(i);
  game.level = i;
  game.kills = 0;
  game.enemies = [];
  game.projectiles = [];
  game.tongues = [];
  game.boss = null;
  game.bossSpawned = false;
  game.bossPending = 0;
  game.spawnT = 1.3;
  game.shake = 0;
  game.floaters = [];
  game.deathByPit = false; game.deathBySand = false;
  game.superAtk = null;
  // новый уровень — чистый старт на безопасной площадке
  player.x = 160; player.y = GROUND_Y - DINO_H;
  player.vx = 0; player.vy = 0; player.knockVx = 0;
  player.facing = 1; player.onGround = true;
  player.dashT = 0; player.dashVx = 0; player.dashCharges = DASH_CHARGES; player.dashRe = 0;
  player.jumpBuf = 0; player.combo = 0; player.comboT = 0; player.biteT = 0; player.stompGrace = 0;
  player.biteUp = false; player.upT = 0;
  player.hopAir = false;
  player.surf = null; player.dropT = 0; player.dropFrom = null; player.downHeld = false; player.sinkT = 0; player.sinkH = null;
  game.camX = player.x + DINO_W / 2 - VW / 2;
  game.camYo = 0; game.flat = null; game.floorY = GROUND_Y;
  recalcStats();                               // урон/перезарядка/бег — от базы героя, перков и уровня
  if (net.coop) {                              // кооператив: порог босса от хоста, второй герой — на старт
    game.needKills = killsNeedCalc();
    const p2 = net.p2;
    if (p2) {
      p2.x = 240; p2.y = GROUND_Y - DINO_H; p2.vx = 0; p2.vy = 0; p2.onGround = true; p2.surf = null;
      p2.down = false; p2.downT = 0; p2.sinkT = 0; p2.sinkH = null; p2.facing = 1;
    }
  }
  genReset();                                  // новый уровень — новый многослойный мир
  ensureWorld(game.camX + VW + 1200);
  game.banner = { text: 'УРОВЕНЬ ' + (i + 1), sub: LEVELS[i].name.toUpperCase(), t: 0, dur: 2.4 };
}

function startRun(keepLevels) {
  resetPlayer();
  if (!keepLevels) genLevels();                // новый забег — новая последовательность миров (клиент сети берёт биомы хоста)
  game.state = 'play';
  game.runTime = 0; game.endT = 0; game.totalKills = 0; game.damageTaken = 0;
  game.particles = [];
  game.projectiles = [];
  game.tongues = [];
  game.camX = player.x + DINO_W / 2 - VW / 2;   // дино всегда в центре экрана
  startLevel(0);
  if (net.coop) netRunInit();                  // кооператив: второй герой и команда 'go' клиенту (только хост)
}

function spawnEnemy(typeId) {
  const def = ENEMY_TYPES[typeId];
  const lv = LEVELS[game.level];
  const dm = diffMuls();
  const ds = dpsScale();                       // рост ДПС: монстров больше, лечение за убийство меньше
  const spr = enemySprite(def);                // случайная расцветка монстра (в пределах палитры типа)
  const flying = def.ai === 'fly';
  // место выхода — подсказка генератора (настил, островок, берег, ярус) за правым краем экрана
  let hx = null, hy = null;
  const from = game.camX + VW + 40, to = game.camX + VW + 560;
  for (let i = 0; i < game.hints.length; i++) {
    const hn = game.hints[i];
    if (hn.used) continue;
    if (hn.x < from) { hn.used = true; continue; }
    if (hn.x > to) break;
    const y = yOfTier(hn.tier);
    const s = supportAt(hn.x, y);
    if (s && Math.abs(s.y - y) < 2 && !(s.kind === 'ground' && hn.tier === 0 && hazardBlocked(hn.x, spr.w / 2, y))) {
      hn.used = true; hx = hn.x; hy = y; break;
    }
  }
  if (hx == null) {                            // подсказок нет — берём ближайшую поверхность у края экрана
    const bx = game.camX + VW + 40 + rnd(0, 60);
    const s = surfUnder(bx, -1000);
    if (!s || s.kind === 'pad') return null;
    hx = bx; hy = s.y;
  }
  const e = {
    type: typeId, def: def, spr: spr, color: def.color,
    x: hx - spr.w / 2,
    y: hy - spr.h - (flying ? 80 : 0),
    hp: Math.max(1, Math.round(def.hp * lv.hpMul * dm.hp * netCoopHp())),   // в кооперативе +75% за 2-го игрока
    dmg: Math.max(2, Math.round(def.dmg * lv.dmgMul * dm.dmg)),
    speed: def.speed * rnd(0.92, 1.1),
    heal: Math.max(1, Math.round(def.heal / ds)),
    ai: def.ai, flying: flying, spiky: !!def.spiky,
    dir: -1, t: rnd(0, 6), hopT: rnd(0, 3),
    flash: 0, biteId: -1, dead: false,
    knockVx: 0, stun: 0,                 // отбрасывание и оглушение
    tele: 0, dashT: 0, dashDir: -1,      // телеграфируемый рывок
    lunge: false,                        // выпад ближнего боя (урон базовый, не x2 как у charge)
    atkCd: rnd(0.7, 1.8), nextShot: false,
    mode: 'hover', diveCd: rnd(0.5, 1.6), life: 0,
    dvx: 0, dvy: 0, atkKind: 'vert',     // пике: вектор и тип (вертикальное/угловое)
    aggro: false, patrolL: 0, patrolR: 0, patrolDir: -1   // патруль (как в Марио) и агр
  };
  e.maxHp = e.hp;
  e.netId = ++net.uid;                         // id врага для снапшотов сетевой игры
  const ec = e.x + spr.w / 2;
  const fr = freeRange(ec, spr.w / 2 + 8, hy);  // свой участок патруля (в пределах своей поверхности)
  e.patrolL = fr.l; e.patrolR = fr.r;
  e.patrolDir = Math.random() < 0.5 ? -1 : 1;
  e.dir = e.patrolDir;
  game.enemies.push(e);
  return e;
}

function spawnBoss() {
  const lv = LEVELS[game.level];
  const def = BOSSES[lv.boss];
  const dm = diffMuls();
  const spr = def.spr;
  const hp = Math.max(1, Math.round(def.hp * lv.hpMul * dm.hp * netCoopHp()));   // +75% за 2-го игрока
  const dmg = Math.max(2, Math.round(def.dmg * lv.dmgMul * dm.dmg));
  const b = {
    boss: true, def: def, spr: spr, color: def.color,
    x: game.camX + VW + 20, y: (surfUnder(game.camX + VW + 20 + spr.w / 2, -1000) || { y: GROUND_Y }).y - spr.h,
    hp: hp, maxHp: hp, dmg: dmg,
    speed: def.speed, dashSpeed: def.dashSpeed,
    state: 'walk', timer: 1.2, t: 0, dir: -1, dashDir: -1,
    next: 'dash', alt: false, flash: 0, heal: 0,
    dead: false, dying: false, dyingT: 0, biteId: -1,
    shotsLeft: 0, shotT: 0, phase: 1,
    fly: !!def.fly, vuln: 0, dvx: 0, dvy: 0,   // летающий босс, таймер уязвимости (можно топтать), вектор пике
    superNext: 0, superDone: {}          // супер-атаки: очередь на фазу и отметка «отыграна»
  };
  b.netId = ++net.uid;
  game.enemies.push(b);
  game.boss = b;
}

function updatePlayer(dt) {
  const p = player;
  if (p.down) return;                           // пал в кооперативе — ждёт возрождения у напарника
  if (p.iframes > 0) p.iframes -= dt;
  if (p.stompGrace > 0) p.stompGrace -= dt;
  if (p.hurtFlash > 0) p.hurtFlash -= dt;
  if (p.biteCd > 0) p.biteCd -= dt;
  if (p.biteT > 0) { p.biteT -= dt; biteCheck(); }
  if (p.upT > 0) p.upT -= dt;           // кадр поднятой головы (укус вверх)
  if (p.comboT > 0) { p.comboT -= dt; if (p.comboT <= 0) p.combo = 0; }
  if (keys['KeyA']) tryBite();          // удержание A — автоукус по перезарядке
  if (keys['KeyE']) tryBiteUp();        // удержание ⬆ (E) — прыжок с укусом вверх (дино)
  if (p.dashCharges < DASH_CHARGES) {   // восстановление зарядов дэша
    p.dashRe -= dt;
    if (p.dashRe <= 0) { p.dashCharges++; p.dashRe = DASH_RECHARGE; }
  }
  // Зыбучий песок: дино уже тонет — не управляется, погружается и гибнет
  if (p.sinkT > 0) {
    p.sinkT += dt;
    p.vx *= Math.pow(0.01, dt); p.knockVx = 0;
    p.y += SINK_SPEED * dt;
    const sy = (p.sinkH ? p.sinkH.y : GROUND_Y) + SINK_SURF;
    if (Math.random() < 0.35) spawnParticles(p.x + 20 + Math.random() * 24, sy, 1, (p.sinkH && p.sinkH.surf) || '#e6b877');
    if (p.sinkT >= SINK_TIME) pitDeath(true);
    return;
  }

  let ax = 0;
  if (keys['ArrowLeft']) ax -= 1;
  if (keys['ArrowRight']) ax += 1;
  if (ax !== 0 && p.dashT <= 0) p.facing = ax;

  const ch = p.char || CHARS[0];
  const xPrev = p.x;
  if (p.dashT > 0) {                     // рывок/отскок: движение по вектору дэша
    p.dashT -= dt;
    p.x += p.dashVx * dt;
    p.vx *= Math.pow(0.02, dt);
    if (Math.random() < 0.6) spawnParticles(p.x + 32, p.y + 40, 1, '#7dfbff');
  } else {
    p.vx += (ax * p.moveSpeed - p.vx) * Math.min(1, dt * 15);
    p.x += (p.vx + p.knockVx) * dt;
  }
  p.knockVx *= Math.pow(0.0025, dt);
  // Крутой уступ земли — стена: в обрыв не войти, только запрыгнуть сверху (ноги выше кромки)
  if (wallBlocked(p.x, p.y + DINO_H)) { p.x = xPrev; p.vx = 0; if (p.dashT > 0) p.dashT = 0; }
  if (p.x < WORLD_LEFT + 16) { p.x = WORLD_LEFT + 16; if (p.vx < 0) p.vx = 0; if (p.dashT > 0) p.dashT = 0; }

  const cx = p.x + DINO_W / 2;
  const downNow = !!(keys['ArrowDown'] || keys['KeyS']);
  const downEdge = downNow && !p.downHeld;      // свежее нажатие ▼ — спрыгнуть с настила/кувшинки
  p.downHeld = downNow;
  // Опора под ногами: сошли с края земли/настила/кувшинки — падаем
  if (p.onGround) {
    const sup = supportAt(cx, p.y + DINO_H);
    if (sup) { p.surf = sup; p.y = sup.y - DINO_H; p.hopAir = false; }
    else { p.onGround = false; p.vy = 0; }
  }
  // ▼ (или ▼+прыжок) на настиле/кувшинке — провалиться вниз, если под ним есть куда приземлиться
  // (жабе ▼ доступно и в мелком прыжочке: прыжочек — это её «бег»)
  const onPlat = p.surf && p.surf.kind !== 'ground';
  const wantDrop = onPlat && canDrop(cx, p.surf.y) && (p.onGround || (ch.hop && p.hopAir));
  if ((downEdge || (p.jumpBuf > 0 && downNow)) && wantDrop) {
    p.onGround = false; p.vy = 90; p.jumpBuf = 0; p.hopAir = false;
    p.dropT = DROP_T; p.dropFrom = p.surf.y;
    spawnParticles(cx, p.y + DINO_H, 5, '#dfe9f2');
    sfx.jump();
  } else if (p.jumpBuf > 0) {
    p.jumpBuf -= dt;
    // жаба прыгает и из мелкого прыжочка — это её длинный прыжок (высота ×1.3)
    if (p.onGround || (ch.hop && p.hopAir)) { p.vy = p.jumpV || JUMP_V; p.onGround = false; p.hopAir = false; p.jumpBuf = 0; p.biteUp = false; sfx.jump(); }
  }
  // Жаба не бегает: пока зажато направление — мелкие прыжочки, «прыжок» — длинный
  if (ch.hop && p.onGround && ax !== 0 && p.jumpBuf <= 0 && p.dashT <= 0) {
    p.vy = FROG_HOP_V; p.onGround = false; p.hopAir = true;
    spawnParticles(cx, p.y + DINO_H, 2, '#d6a8ff');
  }
  if (p.dropT > 0) { p.dropT -= dt; if (p.dropT <= 0) p.dropFrom = null; }
  if (p.dropFrom != null && p.y + DINO_H > p.dropFrom + 12) p.dropFrom = null;   // уже ниже покинутой площадки
  if (!p.onGround) {
    p.vy += GRAVITY * dt;
    const f0 = p.y + DINO_H;
    p.y += p.vy * dt;
    const f1 = p.y + DINO_H;
    // «падение в опасность» — только когда ноги уже на линии опасности (ярус 0); на верхних ярусах
    // над низиной (настил/терраса/кувшинки над озером) топтание работает как обычно
    const overPit = f1 >= GROUND_Y - 2 && !!hazardAt(cx);
    if (p.vy > 0 && !overPit) stompCheck(dt);   // падаем сверху — пробуем приземлиться на врага
    const lp = p.vy >= 0 ? landAt(cx, f0, f1, p.dropFrom) : null;
    if (lp) {                                   // приземлились на землю/настил/кувшинку
      p.y = lp.y - DINO_H; p.vy = 0; p.onGround = true; p.surf = lp; p.dropFrom = null; p.hopAir = false;
    } else if (f1 >= GROUND_Y - 2) {            // ниже земли — только опасность (ярус 0)
      const hz = hazardAt(cx);
      if (hz && hz.kind === 'sand') {           // зыбучий песок: не провал, а медленное погружение
        p.y = hz.y - DINO_H; p.vy = 0; p.onGround = true; p.surf = null;
        p.sinkT = 0.001; p.sinkH = hz; p.vx = 0; sfx.warn();
      } else if (hz) pitDeath();                // провалились в лужу/пропасть/кислоту — проигрыш
      else { p.y = GROUND_Y - DINO_H; p.vy = 0; p.onGround = true; p.surf = supportAt(cx, GROUND_Y); }
    }
  }
  if (p.onGround && Math.abs(p.vx) > 20) p.animT += dt; else p.animT = 0;

  // Дино не входит в монстра: касание — как о стену (отталкивает). Пройти сквозь можно,
  // когда дино неуязвим (мигает после урона / дэш), а также когда враг в рывке (charge/дэш).
  if (p.iframes <= 0) {
    const pb = playerBox();
    const feet = p.y + DINO_H;
    for (let i = 0; i < game.enemies.length; i++) {
      const e = game.enemies[i];
      if (e.dead || e.dying || e.flying) continue;                  // летуны ходу не мешают
      if (e.dashT > 0 || (e.boss && e.state === 'dash') || bossRamming(e)) continue;  // рывок/таран проходит сквозь дино
      if (e.boss && e.state === 'crash') continue;                  // упавший орёл лежит безвредно
      if (feet <= e.y + e.spr.h * 0.62) continue;                   // дино сверху (топтание) — не отталкиваем
      const eb = enemyBox(e);
      if (pb.x + pb.w <= eb.x || pb.x >= eb.x + eb.w) continue;
      if (pb.y + pb.h <= eb.y || pb.y >= eb.y + eb.h) continue;
      // выталкиваем плавно (за кадр не быстрее 450 px/с) — иначе камера дёргается от рывка дино
      const push = 450 * dt;
      if (p.x + DINO_W / 2 < e.x + e.spr.w / 2) p.x = Math.max(eb.x - PLAYER_HB.ox - PLAYER_HB.w, p.x - push);
      else p.x = Math.min(eb.x + eb.w - PLAYER_HB.ox, p.x + push);
      pb.x = p.x + PLAYER_HB.ox;
    }
  }

  if (p.regen > 0 && p.hp > 0 && p.hp < p.maxHp) p.hp = Math.min(p.maxHp, p.hp + p.regen * dt);
}

// Дэш: dirAbs = -1 назад / +1 вперёд (относительно взгляда). Назад — отскок без разворота.
function tryDash(dirAbs) {
  const p = player;
  if (game.state !== 'play' || p.dashT > 0 || p.dashCharges <= 0 || p.sinkT > 0) return false;
  const back = dirAbs !== p.facing;
  const cfg = back ? DASH_BACK : DASH_FWD;
  p.dashCharges--;
  if (p.dashRe <= 0) p.dashRe = DASH_RECHARGE;
  p.dashT = cfg.dur;
  p.dashVx = dirAbs * cfg.speed;
  p.iframes = Math.max(p.iframes, DASH_IFRAMES);
  p.combo = 0; p.comboT = 0;
  sfx.dash();
  spawnParticles(p.x + 32, p.y + 34, 8, '#7dfbff');
  return true;
}

// Падение в опасную зону (лужа/пропасть/лава) = мгновенный проигрыш; sand=true — утонул в зыбучем песке
function pitDeath(sand) {
  const p = player;
  if (game.state !== 'play') return;
  if (!net.sim) {                              // клиент сети: гибель подтвердит хост (снапшот)
    if (net.coop && !p.down) { p.down = true; p.downT = RESPAWN_T; p.hp = 0; sfx.die(); game.shake = 0.7; }
    return;
  }
  p.hp = 0;
  game.deathByPit = true;
  game.deathBySand = !!sand;
  if (net.coop) { netDown(p); return; }        // кооператив: павший встаёт у напарника, оба пали — проигрыш
  game.state = 'dead';
  game.endT = 0;
  game.shake = 0.8;
  sfx.die();
}

// Топтание (как в Марио): падение на врага сверху = урон укуса + отскок.
// Шипастых (spiky) топтать нельзя — они ранят игрока.
function stompCheck(dt) {
  const p = player;
  const pb = playerBox();
  const feet = p.y + DINO_H;
  for (let i = 0; i < game.enemies.length; i++) {
    const e = game.enemies[i];
    if (e.dead || e.dying) continue;
    if (!aabb(pb, enemyBox(e))) continue;
    if (feet > e.y + e.spr.h * 0.62) continue;   // касание сбоку/снизу — не топтание
    if (e.boss) {
      // «терпение» босса: если дино долго скачет/топчет по нему (дольше BOSS_STOMP_T), босс
      // сбрасывает его в сторону и наносит урон — бесконечно прыгать и топтать босса нельзя
      if (e.stompLast != null && game.t - e.stompLast < BOSS_STOMP_GAP) e.stompT = (e.stompT || 0) + (game.t - e.stompLast);
      else e.stompT = 0;
      e.stompLast = game.t;
      if (e.stompT >= BOSS_STOMP_T) {
        e.stompT = 0; e.stompLast = null;
        const dir = (p.x + DINO_W / 2) < (e.x + e.spr.w / 2) ? -1 : 1;
        p.iframes = 0;                             // сброс бьёт всегда (даже после дэша)
        hurtPlayer(e.dmg, e.x + e.spr.w / 2);
        p.knockVx = dir * 330; p.vy = Math.min(p.vy, -420);
        p.onGround = false; p.surf = null; p.dropFrom = null; p.dropT = 0;
        game.shake = Math.max(game.shake, 0.45);
        spawnParticles(p.x + 32, p.y + DINO_H, 12, '#ffe66a');
        sfx.warn();
        return;
      }
    }
    if (e.boss && !(e.vuln > 0)) {
      // босса нельзя топтать вне уязвимости (отдых / упавший орёл): без урона, лёгкий отскок
      p.vy = STOMP_BOUNCE * 0.6; p.onGround = false; p.stompGrace = 0.22;
      game.shake = Math.max(game.shake, 0.12);
      return;
    }
    if (e.spiky) {
      // шипы: урон игроку и лёгкий подскок, чтобы не застрять в монстре
      game.shake = Math.max(game.shake, 0.3);
      spawnParticles(p.x + 32, feet - 6, 8, '#ffd85a');
      if (p.iframes <= 0) hurtPlayer(e.dmg, e.x + e.spr.w / 2);
      p.vy = STOMP_BOUNCE * 0.55;
      return;
    }
    const dmg = p.biteDmg * comboMult(Math.max(1, p.combo));
    damageEnemy(e, dmg, { knock: 0, stun: STOMP_STUN });
    p.vy = STOMP_BOUNCE;
    p.onGround = false;
    p.stompGrace = 0.22;                          // отскок: касание монстра в этот миг не ранит
    game.shake = Math.max(game.shake, 0.22);
    sfx.stomp();
    return;
  }
}

// Есть ли живой монстр ближе range от точки cx (по горизонтали) — жаба вплотную бьёт вдвое медленнее
function enemyNear(cx, range) {
  const cy = player.y + DINO_H / 2;
  for (let i = 0; i < game.enemies.length; i++) {
    const e = game.enemies[i];
    if (e.dead || e.dying) continue;
    if (Math.abs(e.x + e.spr.w / 2 - cx) > range + e.spr.w / 2) continue;
    if (Math.abs(e.y + e.spr.h / 2 - cy) > (e.spr.h + DINO_H) / 2 + 24) continue;
    return true;
  }
  return false;
}

// Укус вверх (кнопка ⬆ рядом с кнопками ходьбы, клавиша E): дино подпрыгивает и кусает вверх —
// так достаёт летунов (шершни, осы, летучки, орлы). У жабы язык сам наводится вверх — ей не нужно.
function tryBiteUp() {
  const p = player;
  if (game.state !== 'play' || p.sinkT > 0 || p.down) return;
  const ch = p.char || CHARS[0];
  if (ch.tongue) return;
  if (p.onGround) {                               // прыжок вверх (укус — по перезарядке)
    p.vy = p.jumpV || JUMP_V; p.onGround = false; p.hopAir = false; p.jumpBuf = 0; sfx.jump();
  }
  if (p.biteCd > 0) return;
  if (p.comboT <= 0) p.combo = 0;
  p.combo = (p.combo % COMBO_MAX) + 1;
  const fin = p.combo === COMBO_MAX;
  p.biteCd = p.biteCdMax * (fin ? COMBO_FIN_CD : 1);
  p.biteT = BITE_DUR; p.upT = UP_BITE_T; p.biteUp = true;
  p.comboT = COMBO_WINDOW;
  p.biteId++;
  sfx.bite(p.combo);
}

function tryBite() {
  const p = player;
  if (p.biteCd > 0 || game.state !== 'play' || p.sinkT > 0) return;
  const ch = p.char || CHARS[0];
  p.biteUp = false;                               // обычный укус — вперёд по взгляду
  if (p.comboT <= 0) p.combo = 0;
  p.combo = (p.combo % COMBO_MAX) + 1;            // 1 -> 2 -> 3 (добивающий / сквозной) -> 1
  const fin = p.combo === COMBO_MAX;
  // жаба уступает в скорости, если враг вплотную: разорви дистанцию — и ДПС вернётся
  const near = ch.tongue && enemyNear(p.x + DINO_W / 2, TONGUE_NEAR);
  p.biteCd = p.biteCdMax * (fin ? COMBO_FIN_CD : 1) * (near ? 2 : 1);
  p.biteT = BITE_DUR;
  p.comboT = COMBO_WINDOW;
  p.biteId++;
  if (ch.tongue) spawnTongue(p, p.combo);         // жаба бьёт языком, а не кусает
  sfx.bite(p.combo);
}

// Автонаводка языка: ближайший живой монстр в радиусе TONGUE_LEN от рта → точка прицела (центр монстра) или null
function tongueTarget(mx, my) {
  let best = null, bestD = TONGUE_LEN;
  for (let i = 0; i < game.enemies.length; i++) {
    const e = game.enemies[i];
    if (e.dead || e.dying) continue;
    const cx = e.x + e.spr.w / 2, cy = e.y + e.spr.h / 2;
    const d = Math.hypot(cx - mx, cy - my);
    if (d < bestD) { bestD = d; best = { x: cx, y: cy }; }
  }
  return best;
}

// Отрезок (язык) против прямоугольника (хитбокс монстра) с зазором pad — тест Лианга–Барски
function segHitsBox(x0, y0, x1, y1, b, pad) {
  const dx = x1 - x0, dy = y1 - y0;
  const bx0 = b.x - pad, bx1 = b.x + b.w + pad, by0 = b.y - pad, by1 = b.y + b.h + pad;
  let t0 = 0, t1 = 1;
  const p = [-dx, dx, -dy, dy], q = [x0 - bx0, bx1 - x0, y0 - by0, by1 - y0];
  for (let i = 0; i < 4; i++) {
    if (p[i] === 0) { if (q[i] < 0) return false; continue; }
    const r = q[i] / p[i];
    if (p[i] < 0) { if (r > t1) return false; if (r > t0) t0 = r; }
    else { if (r < t0) return false; if (r < t1) t1 = r; }
  }
  return true;
}

// Язык жабы: растёт от рта до TONGUE_LEN, летит в ближайшего монстра (автонаводка, можно под углом).
// 1-я и 2-я атаки гаснут на первом препятствии (монстр или уступ), 3-я (сквозная) пробивает всех монстров насквозь.
function spawnTongue(p, step) {
  const mx = p.facing > 0 ? p.x + 34 : p.x + DINO_W - 34, my = p.y + 28;
  const tgt = tongueTarget(mx, my);
  let dx = tgt ? tgt.x - mx : p.facing, dy = tgt ? tgt.y - my : 0;
  const d = Math.hypot(dx, dy) || 1;
  game.tongues.push({
    x: mx, y: my, dx: dx / d, dy: dy / d, reach: 0, max: TONGUE_LEN, t: 0, dur: TONGUE_DUR,
    step: step, pierce: step >= COMBO_MAX, stuck: false, hit: [], owner: p
  });
}

// owner (необязательно): обновлять языки только этого героя (в кооперативе у каждого свой вызов)
function updateTongues(dt, owner) {
  const arr = game.tongues;
  for (let i = 0; i < arr.length; i++) {
    const tg = arr[i];
    if (owner && tg.owner !== owner) continue;
    tg.t += dt;
    if (!tg.stuck) {
      tg.reach = Math.min(tg.max, tg.reach + TONGUE_SPEED * dt);
      const tx = tg.x + tg.dx * tg.reach, ty = tg.y + tg.dy * tg.reach;   // уступ/стена на пути — упор
      const gy = groundTopAny(tx);
      if (gy != null && gy < ty - 4) tg.stuck = true;
    }
    if (tg.reach > 4) {
      const tipX = tg.x + tg.dx * tg.reach, tipY = tg.y + tg.dy * tg.reach;
      for (let k = 0; k < game.enemies.length; k++) {
        const e = game.enemies[k];
        if (e.dead || e.dying || tg.hit.indexOf(e) >= 0) continue;
        if (!segHitsBox(tg.x, tg.y, tipX, tipY, enemyBox(e), TONGUE_H)) continue;
        tg.hit.push(e);
        const step = clamp(tg.step, 1, COMBO_MAX);
        damageEnemy(e, player.biteDmg * comboMult(step), {
          knock: COMBO_KNOCK[step - 1] * (step >= COMBO_MAX ? 0.5 : 1),
          stun: COMBO_STUN[step - 1], fin: step >= COMBO_MAX
        });
        if (!tg.pierce) { tg.stuck = true; break; }     // первые две атаки гаснут о первого монстра
      }
    }
    if (tg.t >= tg.dur) tg.done = true;
  }
  game.tongues = game.tongues.filter(function (tg) { return !tg.done; });
}

function biteCheck() {
  const p = player;
  if (p.char && p.char.tongue) return;            // жаба бьёт языком (см. updateTongues)
  const step = Math.max(1, p.combo);              // шаг комбо текущего укуса
  const fin = step >= COMBO_MAX;
  const box = biteBox(fin);
  const mult = comboMult(step);
  for (let i = 0; i < game.enemies.length; i++) {
    const e = game.enemies[i];
    if (e.biteId === p.biteId || e.dead || e.dying) continue;
    if (aabb(box, enemyBox(e))) {
      e.biteId = p.biteId;
      damageEnemy(e, p.biteDmg * mult, { knock: COMBO_KNOCK[step - 1], stun: COMBO_STUN[step - 1], fin: fin });
    }
  }
  for (let i = 0; i < game.projectiles.length; i++) {
    const pr = game.projectiles[i];
    if (pr.dead) continue;
    if (LASER_SHOTS[pr.type]) continue;        // лазер укусом не разрушить — только уклоняться
    if (aabb(box, { x: pr.x + 4, y: pr.y + 2, w: pr.w - 8, h: pr.h - 4 })) {
      pr.dead = true;
      spawnParticles(pr.x + pr.w / 2, pr.y + pr.h / 2, 12, '#ffffff');
      game.shake = Math.max(game.shake, 0.2);
      sfx.hit();
    }
  }
}

// opts: { knock, stun, fin } — отбрасывание/оглушение от укуса или топтания
function damageEnemy(e, dmg, opts) {
  if (e.dead || e.dying) return;
  if (!net.sim) return;                        // клиент сети: урон врагам считает хост (зеркало по снапшоту)
  opts = opts || {};
  if (e.boss && e.invuln && e.state === 'super') {   // босс неуязвим во время своей супер-атаки (сгустки жабы)
    spawnParticles(e.x + e.spr.w / 2, e.y + e.spr.h * 0.4, 4, '#9fd4ff');
    return;
  }
  let real = dmg;
  const weak = !!e.boss && (e.vuln > 0 || e.state === 'rest');   // уязвимость босса (отдых / орёл упал)
  if (weak) { real *= WEAK_MULT; sfx.weak(); }
  e.hp -= real;
  e.flash = 0.12;
  if (!e.boss) {
    if (opts.knock) e.knockVx = player.facing * opts.knock * (e.flying ? 0.6 : 1);
    if (opts.stun) e.stun = Math.max(e.stun || 0, opts.stun);
  }
  const sh = e.boss ? 0.18 : (opts.fin ? 0.26 : 0.1);
  game.shake = Math.max(game.shake, sh);
  const cx = e.x + e.spr.w / 2, cy = e.y + e.spr.h / 2;
  spawnParticles(cx, cy, e.boss ? (opts.fin ? 14 : 8) : (opts.fin ? 10 : 6), weak ? '#ffe66a' : '#ffffff');
  if (settings.dmgNumbers) addFloater(cx, e.y + 4, Math.round(real), weak ? '#ffe66a' : '#ffffff');
  if (!opts.noHit) sfx.hit();
  if (e.hp <= 0) killEnemy(e);
}

function killEnemy(e) {
  if (e.boss) {
    e.hp = 0;
    e.dying = true;
    e.dyingT = 1.3;
    game.superAtk = null;                // победа обрывает незаконченную супер-атаку
    game.shake = 0.75;
    sfx.die();
    spawnParticles(e.x + e.spr.w / 2, e.y + e.spr.h / 2, 50, e.def.color);
    return;
  }
  e.dead = true;
  game.kills++;
  game.totalKills++;
  const heal = Math.min(e.heal, player.maxHp - player.hp);
  if (heal > 0) {
    player.hp += heal;
    spawnParticles(player.x + 32, player.y + 24, 5, '#7dfb8a');
  }
  spawnParticles(e.x + e.spr.w / 2, e.y + e.spr.h / 2, 14, e.color);
  game.shake = Math.max(game.shake, 0.14);
  sfx.kill();
  if (game.kills >= killsNeeded() && !game.bossSpawned) beginBossPhase();
}

function beginBossPhase() {
  game.bossSpawned = true;
  game.bossPending = 1.9;
  // арена босса: ровная земля яруса, где стоит дино (±1400 px — есть где уклоняться от супер-атак);
  // настилы и опасности в ней не действуют
  const pcx = (net.coop && net.p2) ? (player.x + net.p2.x) / 2 + DINO_W / 2 : player.x + DINO_W / 2;
  let tier = player.surf ? player.surf.tier : tierOfY(game.floorY);
  // Герой (или напарник) может в этот момент быть уже НИЖЕ выбранного яруса — прыгнул/упал с настила
  // (surf и floorY к этому миг устарели). Тогда земля арены оказалась бы выше ног и он провалился бы
  // сквозь неё внутрь грунта — арену опускаем до уровня того, кто ниже.
  const fitTier = function (pp) {
    if (!pp || pp.down) return;
    while (tier > 0 && pp.y + DINO_H > yOfTier(tier) + 2) tier--;
  };
  fitTier(player);
  if (net.coop && net.p2) fitTier(net.p2);
  const fl = { x0: r8(pcx - 1400), x1: r8(pcx + 1400), tier: tier };
  game.flat = fl;
  const hz2 = [];
  for (let i = 0; i < game.hazards.length; i++) {
    const h = game.hazards[i], hx1 = h.x + h.w;
    if (hx1 <= fl.x0 || h.x >= fl.x1) { hz2.push(h); continue; }
    // остатки опасности за ареной сохраняют свои кувшинки/льдины/камни (иначе они «пустые»)
    const keepPads = function (lo, hi) {
      return h.pads ? h.pads.filter(function (pd) { return pd.x + pd.w >= lo && pd.x <= hi; }) : undefined;
    };
    if (h.x < fl.x0 - 8) hz2.push({ x: h.x, w: fl.x0 - h.x, kind: h.kind, y: h.y, pad: h.pad, pads: keepPads(h.x, fl.x0) });
    if (hx1 > fl.x1 + 8) hz2.push({ x: fl.x1, w: hx1 - fl.x1, kind: h.kind, y: h.y, pad: h.pad, pads: keepPads(fl.x1, hx1) });
  }
  game.hazards = hz2;
  const def = BOSSES[LEVELS[game.level].boss];
  game.banner = { text: 'БОСС!', sub: def.name, t: 0, dur: 1.9, boss: true };
  for (let i = 0; i < game.enemies.length; i++) {
    const e = game.enemies[i];
    if (!e.boss) {
      e.dead = true;
      spawnParticles(e.x + e.spr.w / 2, e.y + e.spr.h / 2, 8, e.color);
    }
  }
  player.hp = Math.min(player.maxHp, player.hp + Math.round(player.maxHp * 0.3));
  sfx.boss();
}

function hurtPlayer(dmg, fromX) {
  const p = player;
  if (p.iframes > 0 || game.state !== 'play' || p.down) return;
  if (!net.sim) return;                        // клиент сети: урон приходит от хоста (netApplySelf)
  const real = Math.max(1, Math.round(dmg * p.dmgMult));
  p.hp -= real;
  game.damageTaken += real;
  if (settings.dmgNumbers) addFloater(p.x + 32, p.y + 2, '-' + real, '#ff6a5a');
  p.iframes = 1.0;
  p.hurtFlash = 0.2;
  p.combo = 0; p.comboT = 0;            // удар сбивает комбо
  game.shake = Math.max(game.shake, 0.35);
  const dir = (p.x + 32) < fromX ? -1 : 1;
  p.knockVx = dir * 140;                 // отбрасывание мягкое: у края ямы/озера не сбрасывает вниз
  p.vy = Math.min(p.vy, -190);
  p.onGround = false; p.surf = null; p.dropFrom = null; p.dropT = 0;
  spawnParticles(p.x + 32, p.y + 26, 10, '#ff5a4a');
  sfx.hurt();
  if (p.hp <= 0) {
    p.hp = 0;
    game.deathByPit = false; game.deathBySand = false;
    if (net.coop) { netDown(p); return; }      // кооператив: павший встаёт у напарника, оба пали — проигрыш
    game.state = 'dead';
    game.endT = 0;
    game.shake = 0.7;
    sfx.die();
  }
}

function spawnParticles(x, y, n, color) {
  if (game.particles.length > 240) return;
  for (let i = 0; i < n; i++) {
    const a = rnd(0, Math.PI * 2), s = rnd(40, 230);
    game.particles.push({
      x: x, y: y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 70,
      life: rnd(0.25, 0.65), max: 0.65, color: color, size: rndInt(3, 6)
    });
  }
}

// Всплывающие цифры урона (включаются ползунком в настройках)
function addFloater(x, y, val, color) {
  if (game.floaters.length > 40) return;
  game.floaters.push({ x: x, y: y, vy: -46, life: 0.7, max: 0.7, val: String(val), color: color });
}
function updateFloaters(dt) {
  const arr = game.floaters;
  for (let i = 0; i < arr.length; i++) {
    const f = arr[i];
    f.life -= dt;
    f.y += f.vy * dt;
    f.vy *= Math.pow(0.2, dt);
  }
  game.floaters = arr.filter(function (f) { return f.life > 0; });
}

function updateParticles(dt) {
  const arr = game.particles;
  for (let i = 0; i < arr.length; i++) {
    const p = arr[i];
    p.life -= dt;
    p.vy += 620 * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    const py = (surfUnder(p.x, p.y) || { y: GROUND_Y }).y + 20;
    if (p.y > py) { p.y = py; p.vy *= -0.3; p.vx *= 0.6; }
  }
  game.particles = arr.filter(function (p) { return p.life > 0; });
}

function bossShoot(b) {
  const def = b.def;
  const spr = SPR[def.proj];
  const dir = b.dir;
  let sx = b.x + (dir < 0 ? -spr.w + 12 : b.spr.w - 12), sy = game.floorY - spr.h - 4;
  let vx = dir * def.projSpeed, vy = 0;
  if (def.fly) {                               // летающий босс стреляет с высоты прицельно в дино
    sy = b.y + b.spr.h * 0.5;
    const dx = (player.x + 32) - (sx + spr.w / 2), dy = (player.y + 30) - (sy + spr.h / 2);
    const len = Math.max(1, Math.sqrt(dx * dx + dy * dy));
    vx = (dx / len) * def.projSpeed; vy = (dy / len) * def.projSpeed;
  }
  game.projectiles.push({
    type: def.proj, spr: spr, x: sx, y: sy, w: spr.w, h: spr.h,
    vx: vx, vy: vy,
    dmg: Math.max(2, Math.round(b.dmg * ATK.bossShot)),
    dead: false, t: 0
  });
  sfx.shot();
}

/* ---------- СУПЕР-АТАКИ БОССОВ (фазы 2 и 3) ---------- */
// Пока идёт супер-атака, босс стоит (state='super') и не бьёт — работает только супер.
// Виды атак описаны у таблицы BOSSES. Урон = dmg босса * ATK[kind] либо * mult (новые виды — x4).
function startSuper(b, ph) {
  const sup = b.def.super && b.def.super[ph - 2];
  if (!sup) return false;
  const dmg = Math.max(3, Math.round(b.dmg * (ATK[sup.kind] || sup.mult || SUPER_MULT)));
  const S = {
    kind: sup.kind, def: sup, boss: b, ph: ph, t: 0, dmg: dmg, done: false,
    cols: [], waves: [], bolts: [], bursts: [], tele: 1.2,
    wavePairs: 0, waveNeed: ph >= 3 ? 2 : 1, waveT: 0,
    boltsNeed: sup.count || (ph >= 3 ? 7 : 5), nextBolt: 0, gapX: 0, gapW: 0, rad: sup.radius || 30,
    blobs: [], blobNeed: sup.count || (ph >= 3 ? 9 : 6), blobT: 0.1, blobN: 0,      // дуговые сгустки
    walls: [], wallNeed: sup.count || (ph >= 3 ? 2 : 1), wallT: 0.1, wallN: 0,      // стены с проёмом
    jets: [], jetNeed: sup.count || (ph >= 3 ? 3 : 2), jetT: 0.1, jetN: 0,          // струя по земле
    founts: [], fountWaves: 0, fountNeed: sup.count || (ph >= 3 ? 3 : 2), fountT: 0, // столбы по арене
    zones: [], zoneNeed: sup.count || (ph >= 3 ? 5 : 4), zoneT: 0.1, zoneN: 0,      // зоны под дино
    shots: [], volleyNeed: sup.count || (ph >= 3 ? 6 : 4), volleyT: 0.25, volleyN: 0, // серпы
    ramNeed: sup.count || (ph >= 3 ? 4 : 3), ramDir: 1, ramT: 0.45, ramRun: false, ramN: 0 // таран
  };
  if (sup.kind === 'meteor') {
    const gapW = 132;
    const gapX = clamp(player.x + 32 + rnd(-190, 190), game.camX + 80 + gapW / 2, game.camX + VW - 80 - gapW / 2);
    S.gapX = gapX; S.gapW = gapW;
    for (let x = Math.round(game.camX - 24); x <= game.camX + VW + 24; x += 44) {
      if (Math.abs(x - gapX) < gapW / 2 + 18) continue;
      S.cols.push({ x: x, delay: rnd(0, 1.0), y: -rnd(60, 260), vy: rnd(620, 780), done: false });
    }
    S.tele = 1.3;
  } else if (sup.kind === 'wave') {
    S.tele = 0.95;
  } else if (sup.kind === 'blobs') {
    S.tele = 0.7;
  } else if (sup.kind === 'wall') {
    S.tele = 0.85;
  } else if (sup.kind === 'beam') {
    S.tele = 0.75;
  } else if (sup.kind === 'fountains') {
    S.tele = 0.95;
  } else if (sup.kind === 'zones') {
    S.tele = 0.55;
  } else if (sup.kind === 'volley') {
    S.tele = 0.7;
  } else if (sup.kind === 'ram') {
    S.tele = 0.85;
  } else {
    S.tele = 0.55;                                     // 'bolts'
  }
  b.state = 'super';
  b.timer = 9;
  b.vuln = 0;
  b.invuln = !!sup.invuln;                             // неуязвимость на время атаки (сгустки жабы)
  game.superAtk = S;
  game.shake = Math.max(game.shake, 0.45);
  game.banner = { text: sup.name, sub: 'СУПЕР-АТАКА!', t: 0, dur: 1.7, boss: false };
  sfx.boss(); sfx.roar();
  return true;
}

// ---- Формы и отрисовка новых супер-атак ----
const WALL_H = 210;                            // высота стены с проёмом (выше прыжка дино)
// Клякса-сгусток: рваная продолговатая форма из блоков 4 px вдоль оси полёта
function makeBlobCells(len, thick) {
  const cells = [];
  const n = Math.max(3, Math.round(len / PIX));
  const wob = rnd(-1, 1);
  for (let i = 0; i < n; i++) {
    const tt = n > 1 ? i / (n - 1) - 0.5 : 0;
    const prof = Math.sqrt(Math.max(0.08, 0.6 - tt * tt * 2.0));
    const half = Math.max(1, Math.round(thick * prof / PIX));
    const shift = Math.round(wob * (0.4 + Math.abs(tt) * 1.6)) * PIX;
    for (let k = -half; k <= half; k++) {
      if (Math.abs(k) === half && Math.random() < 0.4) continue;   // рваные края кляксы
      cells.push({ u: i * PIX - (n - 1) * PIX * 0.5, v: k * PIX + shift, edge: Math.abs(k) === half });
    }
  }
  return cells;
}
function drawBlobCells(bl, col, core) {
  const sp = Math.sqrt(bl.vx * bl.vx + bl.vy * bl.vy) || 1;
  const ca = bl.vx / sp, sa = bl.vy / sp;
  for (let i = 0; i < bl.cells.length; i++) {
    const c = bl.cells[i];
    const wx = bl.x + c.u * ca - c.v * sa, wy = bl.y + c.u * sa + c.v * ca;
    px(wx - PIX / 2, wy - PIX / 2, PIX, PIX, c.edge ? col : core);
  }
}
// Дуга серпа (тьмы/луны) для залпа по арене
function makeCrescentCells() {
  const cells = [];
  for (let i = 0; i < 9; i++) {
    const a = -1.05 + i * 0.26;
    const u = Math.round(Math.cos(a) * 18 / PIX) * PIX, v = Math.round(Math.sin(a) * 18 / PIX) * PIX;
    cells.push({ u: u, v: v });
    cells.push({ u: u - 4, v: v + 4 });
  }
  return cells;
}
// Стена с проёмом: сплошные участки от земли до gy0 и от gy1 вверх (проём — окно для прохода)
function drawWallSegs(wl, col, look) {
  const x = Math.round(wl.x);
  const segs = [];
  if (wl.gy0 > 0) segs.push([0, wl.gy0]);
  segs.push([wl.gy1, WALL_H]);
  for (let s = 0; s < segs.length; s++) {
    const y0 = segs[s][0], y1 = segs[s][1];
    ctx.globalAlpha = 0.35;
    px(x - 12, game.floorY - y1, 24, y1 - y0, col);
    ctx.globalAlpha = 1;
    if (look === 'laser') {                       // лазерная решётка: тонкие яркие лучи
      px(x - 8, game.floorY - y1, 4, y1 - y0, '#ffffff');
      px(x + 4, game.floorY - y1, 4, y1 - y0, '#ffffff');
      px(x - 2, game.floorY - y1, 4, y1 - y0, col);
    } else {                                      // костяная стена: блоки с прожилками
      for (let yy = y0; yy < y1; yy += 20) {
        const hh = Math.min(14, y1 - yy);
        px(x - 12, game.floorY - yy - hh, 24, hh, col);
        px(x - 4, game.floorY - yy - hh + 3, 8, Math.max(2, hh - 6), '#fff6c0');
      }
    }
  }
}

function updateSuper(dt) {
  const S = game.superAtk;
  if (!S || S.done) return;
  S.t += dt;
  const sb = S.boss;
  if (!sb || sb.dead || sb.dying) { S.done = true; if (sb) sb.invuln = false; return; }
  sb.invuln = !!S.def.invuln;                  // неуязвимость держится, пока идёт атака (сгустки жабы)
  const col = S.def.color || '#ff7a5a';
  const pcx = player.x + 32, pfoot = player.y + DINO_H;
  if (S.kind === 'meteor') {
    if (S.t >= S.tele) {
      let alive = false;
      for (let i = 0; i < S.cols.length; i++) {
        const c = S.cols[i];
        if (c.done) continue;
        if (S.t < S.tele + c.delay) { alive = true; continue; }
        c.y += c.vy * dt;
        const gy = game.floorY - 16;
        if (c.y >= gy) {
          c.y = gy; c.done = true;
          S.bursts.push({ x: c.x, t: 0 });
          game.shake = Math.max(game.shake, 0.1);
          sfx.hit();
          if (Math.abs(pcx - c.x) < 26 && pfoot > game.floorY - 46) hurtPlayer(S.dmg, c.x);
        } else alive = true;
      }
      if (!alive && S.t > S.tele + 0.6) S.done = true;
    }
  } else if (S.kind === 'wave') {
    S.waveT -= dt;
    if (S.t >= S.tele && S.wavePairs < S.waveNeed && S.waveT <= 0) {
      const bx = sb.x + sb.spr.w / 2;
      S.waves.push({ x: bx, dir: -1, hit: false, dist: 0 }, { x: bx, dir: 1, hit: false, dist: 0 });
      S.wavePairs++; S.waveT = 0.85;
      game.shake = Math.max(game.shake, 0.35);
      sfx.stomp();
    }
    let alive = false;
    for (let i = 0; i < S.waves.length; i++) {
      const wv = S.waves[i];
      if (wv.dead) continue;
      wv.x += wv.dir * 300 * dt; wv.dist += 300 * dt;
      if (wv.dist > 680) { wv.dead = true; continue; }
      alive = true;
      if (!wv.hit && Math.abs(pcx - wv.x) < 22 && pfoot > game.floorY - 28) { wv.hit = true; hurtPlayer(S.dmg, wv.x); }
    }
    if (S.wavePairs >= S.waveNeed && !alive) S.done = true;
  } else if (S.kind === 'bolts') {
    S.nextBolt -= dt;
    if (S.boltsNeed > 0 && S.t >= S.tele && S.nextBolt <= 0) {
      S.bolts.push({ x: clamp(pcx + rnd(-18, 18), game.camX + 24, game.camX + VW - 24), t: 0, struck: false, dead: false });
      S.boltsNeed--; S.nextBolt = 0.52;
      sfx.warn();
    }
    let alive = false;
    for (let i = 0; i < S.bolts.length; i++) {
      const bl = S.bolts[i];
      if (bl.dead) continue;
      bl.t += dt; alive = true;
      if (!bl.struck && bl.t >= 0.5) {
        bl.struck = true;
        S.bursts.push({ x: bl.x, t: 0 });
        game.shake = Math.max(game.shake, 0.3);
        spawnParticles(bl.x, game.floorY - 8, 12, col);
        sfx.hit();
        if (Math.abs(pcx - bl.x) < S.rad && pfoot > game.floorY - 50) hurtPlayer(S.dmg, bl.x);
      }
      if (bl.t >= 0.85) bl.dead = true;
    }
    if (S.boltsNeed <= 0 && !alive) S.done = true;
  } else if (S.kind === 'blobs') {
    // Сгустки слизи по дуге: летят туда, где дино стоит; каждый третий — в сторону уклонения
    if (S.t >= S.tele) {
      S.blobT -= dt;
      if (S.blobN < S.blobNeed && S.blobT <= 0) {
        const bcx = sb.x + sb.spr.w / 2;
        let tx;
        if (S.blobN % 3 === 2) {
          const side = player.vx > 20 ? 1 : player.vx < -20 ? -1 : (Math.random() < 0.5 ? -1 : 1);
          tx = pcx + side * rnd(95, 155);
        } else tx = pcx + rnd(-6, 6);
        tx = clamp(tx, game.camX + 48, game.camX + VW - 48);
        const dir = tx < bcx ? -1 : 1;
        const sx = bcx + dir * sb.spr.w * 0.22, sy = sb.y + sb.spr.h * 0.3;
        const T = clamp(Math.abs(tx - sx) / 430, 0.62, 1.0);       // время полёта (скорость сгустка)
        const g = 1500, ty = game.floorY - 12;
        const thick = rnd(12, 27), len = rnd(22, 48);              // размеры сгустков разные
        S.blobs.push({
          x: sx, y: sy, vx: (tx - sx) / T, vy: (ty - sy) / T - 0.5 * g * T, g: g,
          len: len, thick: thick, cells: makeBlobCells(len, thick), landX: tx,
          r: 14 + thick * 0.45, dead: false, t: 0
        });
        S.blobN++; S.blobT = 0.62;
        sfx.shot();
      }
    }
    let alive = false;
    const pcy = player.y + 34;
    for (let i = 0; i < S.blobs.length; i++) {
      const bl = S.blobs[i];
      if (bl.dead) continue;
      bl.t += dt;
      bl.vy += bl.g * dt;
      bl.x += bl.vx * dt; bl.y += bl.vy * dt;
      if (player.iframes <= 0 && Math.abs(pcx - bl.x) < bl.r + 12 && Math.abs(pcy - bl.y) < bl.r + 12) {
        bl.dead = true;
        hurtPlayer(S.dmg, bl.x);
        spawnParticles(bl.x, bl.y, 12, col);
        continue;
      }
      if (bl.y >= game.floorY - 8) {                                // шлёпнулся о землю
        bl.dead = true;
        S.bursts.push({ x: bl.x, t: 0 });
        spawnParticles(bl.x, game.floorY - 10, 10, col);
        game.shake = Math.max(game.shake, 0.12);
        sfx.hit();
        if (pfoot > game.floorY - 44 && Math.abs(pcx - bl.x) < bl.r + 16) hurtPlayer(S.dmg, bl.x);
        continue;
      }
      alive = true;
    }
    if (S.t >= S.tele && S.blobN >= S.blobNeed && !alive) S.done = true;
  } else if (S.kind === 'wall') {
    // Стена с проёмом летит от босса через арену: в проём надо пройти (прыжок/стой на земле) или дэшем сквозь
    if (S.t >= S.tele) {
      S.wallT -= dt;
      if (S.wallN < S.wallNeed && S.wallT <= 0) {
        const bcx = sb.x + sb.spr.w / 2;
        const dir = pcx < bcx ? -1 : 1;
        const high = S.walls.length ? !S.walls[S.walls.length - 1].high : true;   // проём: то сверху, то снизу
        const gy0 = high ? 70 : 0;
        S.walls.push({ x: bcx, dir: dir, high: high, gy0: gy0, gy1: gy0 + 78, hit: false, t: 0, dead: false });
        S.wallN++; S.wallT = 1.35;
        sfx.dash(); game.shake = Math.max(game.shake, 0.22);
      }
    }
    let alive = false;
    const feetAbove = game.floorY - pfoot;
    for (let i = 0; i < S.walls.length; i++) {
      const wl = S.walls[i];
      if (wl.dead) continue;
      wl.t += dt;
      wl.x += wl.dir * 330 * dt;
      if (wl.x < game.camX - 260 || wl.x > game.camX + VW + 260) { wl.dead = true; continue; }
      alive = true;
      const inGap = feetAbove >= wl.gy0 - 6 && feetAbove <= wl.gy1 + 6;
      if (!wl.hit && !inGap && Math.abs(pcx - wl.x) < 28) {
        wl.hit = true;
        hurtPlayer(S.dmg, wl.x);
      }
    }
    if (S.t >= S.tele && S.wallN >= S.wallNeed && !alive) S.done = true;
  } else if (S.kind === 'beam') {
    // Струя по земле от босса в сторону дино: перепрыгнуть или зайти за спину
    S.jetT -= dt;
    if (S.t >= S.tele && S.jetN < S.jetNeed && S.jetT <= 0) {
      const bcx = sb.x + sb.spr.w / 2;
      S.jets.push({ dir: pcx < bcx ? -1 : 1, t: 0, life: 0.9, dead: false });
      S.jetN++; S.jetT = 1.5;
      sfx.roar(); game.shake = Math.max(game.shake, 0.3);
    }
    let alive = false;
    const feetAbove = game.floorY - pfoot;
    for (let i = 0; i < S.jets.length; i++) {
      const jt = S.jets[i];
      if (jt.dead) continue;
      jt.t += dt;
      if (jt.t >= jt.life) { jt.dead = true; continue; }
      alive = true;
      const mouth = sb.x + sb.spr.w / 2 + jt.dir * (sb.spr.w * 0.45);
      const d = (pcx - mouth) * jt.dir;
      if (d > -24 && d < 520 && feetAbove < 38) hurtPlayer(S.dmg, mouth);
    }
    if (S.t >= S.tele && S.jetN >= S.jetNeed && !alive) S.done = true;
  } else if (S.kind === 'fountains') {
    // Столбы бьют по всей арене: спасает промежуток между ними
    if (S.t >= S.tele && S.fountWaves < S.fountNeed) {
      S.fountT -= dt;
      if (S.fountT <= 0) {
        const step = 136, shift = (S.fountWaves % 2) * step * 0.5;
        for (let x = game.camX - 50 + shift; x < game.camX + VW + 50; x += step) {
          S.founts.push({ x: Math.round(x + rnd(-14, 14)), delay: rnd(0, 0.55), t: 0, life: 0.9, done: false });
        }
        S.fountWaves++;
        S.fountT = S.fountWaves >= S.fountNeed ? 99 : 1.2;
        sfx.warn(); game.shake = Math.max(game.shake, 0.3);
      }
    }
    let alive = false;
    for (let i = 0; i < S.founts.length; i++) {
      const f = S.founts[i];
      if (f.done) continue;
      f.t += dt;
      if (f.t >= f.delay + f.life) { f.done = true; continue; }
      alive = true;
      if (f.t >= f.delay && Math.abs(pcx - f.x) < 36) hurtPlayer(S.dmg, f.x);   // столб бьёт на всю высоту
    }
    if (S.t >= S.tele && S.fountWaves >= S.fountNeed && !alive) S.done = true;
  } else if (S.kind === 'zones') {
    // Зоны-метки под дино: успей выйти из круга; с linger — лужа/кислота остаётся на земле
    S.zoneT -= dt;
    if (S.t >= S.tele && S.zoneN < S.zoneNeed && S.zoneT <= 0) {
      const zx = clamp(pcx + rnd(-10, 10), game.camX + 60, game.camX + VW - 60);
      S.zones.push({ x: zx, t: 0, delay: S.def.delay || 0.8, life: S.def.linger || 0, erupted: false, done: false });
      S.zoneN++; S.zoneT = S.def.interval || 0.62;
      sfx.warn();
    }
    let alive = false;
    const rad = S.def.radius || 52;
    const feetAbove = game.floorY - pfoot;
    for (let i = 0; i < S.zones.length; i++) {
      const z = S.zones[i];
      if (z.done) continue;
      z.t += dt;
      if (!z.erupted && z.t >= z.delay) {
        z.erupted = true;
        S.bursts.push({ x: z.x, t: 0 });
        spawnParticles(z.x, game.floorY - 10, 14, col);
        game.shake = Math.max(game.shake, 0.22);
        sfx.hit();
        if (Math.abs(pcx - z.x) < rad && feetAbove < (z.life > 0 ? 24 : 42)) hurtPlayer(S.dmg, z.x);
        if (z.life <= 0) { z.done = true; continue; }             // корни бьют один раз
      }
      if (z.erupted && z.life > 0) {                              // лужа остаётся: в ней стоять нельзя
        if (Math.abs(pcx - z.x) < rad - 4 && feetAbove < 24) hurtPlayer(S.dmg, z.x);
        if (z.t >= z.delay + z.life) { z.done = true; continue; }
      }
      alive = true;
    }
    if (S.t >= S.tele && S.zoneN >= S.zoneNeed && !alive) S.done = true;
  } else if (S.kind === 'volley') {
    // Серпы летят по арене на разной высоте: низкий — прыжок, высокий — стой на земле
    S.volleyT -= dt;
    if (S.t >= S.tele && S.volleyN < S.volleyNeed && S.volleyT <= 0) {
      const bcx = sb.x + sb.spr.w / 2;
      const dir = pcx < bcx ? -1 : 1;
      const high = S.volleyN % 2 === 1;
      S.shots.push({
        x: bcx + dir * sb.spr.w * 0.35, y: high ? game.floorY - 108 : game.floorY - 22,
        vx: dir * 430, high: high, t: 0, dead: false, cells: makeCrescentCells()
      });
      S.volleyN++; S.volleyT = 0.68;
      sfx.shot();
    }
    let alive = false;
    for (let i = 0; i < S.shots.length; i++) {
      const sh = S.shots[i];
      if (sh.dead) continue;
      sh.t += dt;
      sh.x += sh.vx * dt;
      if (sh.x < game.camX - 180 || sh.x > game.camX + VW + 180) { sh.dead = true; continue; }
      alive = true;
      if (player.iframes <= 0 && aabb(playerBox(), { x: sh.x - 20, y: sh.y - 20, w: 40, h: 40 })) {
        sh.dead = true;
        hurtPlayer(S.dmg, sh.x);
        spawnParticles(sh.x, sh.y, 10, col);
      }
    }
    if (S.t >= S.tele && S.volleyN >= S.volleyNeed && !alive) S.done = true;
  } else {                                                  // 'ram' — таран из края в край
    const bcx = sb.x + sb.spr.w / 2;
    if (S.t >= S.tele) {
      if (!S.ramRun) {                                      // короткий замах перед рывком
        S.ramT -= dt;
        if (S.ramT <= 0) {
          S.ramRun = true;
          S.ramDir = pcx < bcx ? -1 : 1;
          sfx.dash(); sfx.roar();
          game.shake = Math.max(game.shake, 0.32);
        }
      } else {
        sb.x += S.ramDir * 560 * dt;
        const lo = game.camX + 10, hi = game.camX + VW - sb.spr.w - 10;
        if ((S.ramDir > 0 && sb.x >= hi) || (S.ramDir < 0 && sb.x <= lo)) {
          sb.x = clamp(sb.x, lo, hi);
          S.ramRun = false;
          S.ramN++;
          S.ramT = 0.45;
          game.shake = Math.max(game.shake, 0.35);
          spawnParticles(sb.x + sb.spr.w / 2, game.floorY - 18, 12, col);
          if (S.ramN >= S.ramNeed) S.done = true;
        }
      }
    }
    if (!S.done && player.iframes <= 0 && aabb(playerBox(), enemyBox(sb))) {
      hurtPlayer(S.dmg, sb.x + sb.spr.w / 2);
    }
  }
  for (let i = S.bursts.length - 1; i >= 0; i--) {
    S.bursts[i].t += dt;
    if (S.bursts[i].t > 0.35) S.bursts.splice(i, 1);
  }
  if (S.t > 9) S.done = true;                  // предохранитель
  if (S.done) sb.invuln = false;
}

// Разметка супер-атаки на земле (под монстрами): метки падения, проход, телеграф ударов
function drawSuperMarks() {
  const S = game.superAtk;
  if (!S || S.done) return;
  const col = S.def.color || '#ff7a5a';
  const sb = S.boss;
  ctx.globalAlpha = 0.35 + 0.4 * (Math.floor(game.t * 10) % 2);
  if (S.kind === 'meteor') {
    for (let i = 0; i < S.cols.length; i++) {
      const c = S.cols[i];
      if (c.done) continue;
      px(c.x - 20, game.floorY - 6, 40, 8, col);
      px(c.x - 12, game.floorY - 12, 24, 6, col);
      if (S.t < S.tele + c.delay) { px(c.x - 2, game.floorY - 22, 4, 10, col); px(c.x - 6, game.floorY - 28, 12, 4, col); }
    }
    // безопасный проход: только зелёные метки по краям (сам проход пустой, без отметок падения)
    ctx.globalAlpha = 0.35 + 0.25 * Math.sin(game.t * 8);
    px(S.gapX - S.gapW / 2, game.floorY - 4, 4, 8, '#7dfb8a');
    px(S.gapX + S.gapW / 2 - 4, game.floorY - 4, 4, 8, '#7dfb8a');
  } else if (S.kind === 'bolts') {
    const mr = Math.round(S.rad * 0.7);
    for (let i = 0; i < S.bolts.length; i++) {
      const bl = S.bolts[i];
      if (bl.dead || bl.struck) continue;
      px(bl.x - mr, game.floorY - 6, mr * 2, 8, col);
      px(bl.x - mr - 8, game.floorY - 2, 8, 6, col);
      px(bl.x + mr, game.floorY - 2, 8, 6, col);
    }
  } else if (S.kind === 'blobs') {                       // метки падения сгустков
    for (let i = 0; i < S.blobs.length; i++) {
      const bl = S.blobs[i];
      if (bl.dead) continue;
      ctx.globalAlpha = 0.3 + 0.35 * (Math.floor(game.t * 12) % 2);
      px(bl.landX - 16, game.floorY - 5, 32, 7, col);
      px(bl.landX - 8, game.floorY - 11, 16, 5, col);
    }
  } else if (S.kind === 'beam') {                        // куда ударит струя
    if (sb && S.jetN < S.jetNeed && S.jetT <= 0.45) {
      const bcx = sb.x + sb.spr.w / 2;
      const dir = (player.x + 32) < bcx ? -1 : 1;
      px(dir > 0 ? bcx : bcx - 520, game.floorY - 6, 520, 8, col);
    }
  } else if (S.kind === 'fountains') {                   // метки столбов: стой в промежутке
    for (let i = 0; i < S.founts.length; i++) {
      const f = S.founts[i];
      if (f.done || f.t >= f.delay) continue;
      ctx.globalAlpha = 0.3 + 0.4 * (Math.floor(game.t * 12) % 2);
      px(f.x - 30, game.floorY - 6, 60, 8, col);
      px(f.x - 22, game.floorY - 12, 44, 6, col);
    }
  } else if (S.kind === 'zones') {                       // круг-метка под дино; лужа остаётся
    const rad = S.def.radius || 52;
    for (let i = 0; i < S.zones.length; i++) {
      const z = S.zones[i];
      if (z.done) continue;
      if (!z.erupted) {
        ctx.globalAlpha = 0.35 + 0.4 * (Math.floor(game.t * 12) % 2);
        px(z.x - rad, game.floorY - 5, rad * 2, 7, col);
        px(z.x - rad, game.floorY - 11, 10, 6, col);
        px(z.x + rad - 10, game.floorY - 11, 10, 6, col);
      } else if (z.life > 0) {
        ctx.globalAlpha = clamp(1 - (z.t - z.delay - z.life) / 0.35, 0, 1);
        const rr = rad - 4;
        px(z.x - rr, game.floorY - 8, rr * 2, 10, col);
        px(z.x - rr * 0.6, game.floorY - 14, rr * 1.2, 8, col);
        px(z.x - 12, game.floorY - 16, 8, 4, '#f2ffb0');
        px(z.x + 10, game.floorY - 12, 6, 4, '#f2ffb0');
      }
    }
  }
  ctx.globalAlpha = 1;
}

// Падающие метеоры, лучи, волны и вспышки супер-атаки (поверх мира)
function drawSuperFx() {
  const S = game.superAtk;
  if (!S) return;
  const col = S.def.color || '#ff7a5a';
  const sb = S.boss;
  if (S.kind === 'meteor' && !S.done) {
    for (let i = 0; i < S.cols.length; i++) {
      const c = S.cols[i];
      if (c.done || S.t < S.tele + c.delay) continue;
      ctx.globalAlpha = 0.45;
      px(c.x - 6, c.y - 44, 12, 34, col);
      ctx.globalAlpha = 1;
      px(c.x - 12, c.y - 12, 24, 24, col);
      px(c.x - 6, c.y - 6, 12, 12, '#ffffff');
    }
  }
  if (S.kind === 'bolts' && !S.done) {
    for (let i = 0; i < S.bolts.length; i++) {
      const bl = S.bolts[i];
      if (bl.dead) continue;
      if (S.def.look === 'dive') {                     // пикирование орла: падающий клин в метку
        if (bl.struck) {
          ctx.globalAlpha = clamp(1 - (bl.t - 0.5) / 0.2, 0, 1);
          px(bl.x - 22, game.floorY - 16, 44, 12, col);
          px(bl.x - 10, game.floorY - 24, 20, 10, '#fff6c0');
        } else {
          const k = clamp(bl.t / 0.5, 0, 1);
          const yy = -50 + (game.floorY - 70) * k;
          ctx.globalAlpha = 0.5;
          px(bl.x - 4, yy - 46, 8, 46, col);
          ctx.globalAlpha = 1;
          px(bl.x - 6, yy, 12, 30, col);
          px(bl.x - 22, yy + 10, 16, 8, col);
          px(bl.x + 6, yy + 10, 16, 8, col);
          px(bl.x - 4, yy + 6, 8, 8, '#fff6c0');
        }
        continue;
      }
      if (bl.struck) {
        ctx.globalAlpha = clamp(1 - (bl.t - 0.5) / 0.2, 0, 1);
        px(bl.x - 16, 0, 32, game.floorY, col);
        px(bl.x - 8, 0, 16, game.floorY, '#ffffff');
      } else {
        ctx.globalAlpha = 0.18 + 0.2 * Math.sin(game.t * 20);
        px(bl.x - 10, 0, 20, game.floorY, col);
      }
    }
  }
  if (S.kind === 'wave' && !S.done) {
    for (let i = 0; i < S.waves.length; i++) {
      const wv = S.waves[i];
      if (wv.dead) continue;
      const h = 26 + Math.sin(wv.dist * 0.09) * 6;
      const wx = Math.round(wv.x);
      px(wx - 14, game.floorY - h * 0.5, 28, h * 0.5 + 4, col);
      px(wx - 8, game.floorY - h, 16, h * 0.6, col);
      px(wx - 4, game.floorY - h - 6, 8, 8, '#ffffff');
    }
  }
  if (S.kind === 'blobs' && !S.done) {                 // летящие сгустки-кляксы
    for (let i = 0; i < S.blobs.length; i++) {
      const bl = S.blobs[i];
      if (!bl.dead) drawBlobCells(bl, col, S.def.core || '#ffffff');
    }
  }
  if (S.kind === 'wall') {                             // стены с проёмом
    if (sb && S.t < S.tele && !S.done) {
      ctx.globalAlpha = 0.15 + 0.2 * (Math.floor(game.t * 12) % 2);
      px(sb.x + sb.spr.w / 2 - 12, game.floorY - WALL_H, 24, WALL_H, col);
      ctx.globalAlpha = 1;
    }
    for (let i = 0; i < S.walls.length; i++) {
      if (!S.walls[i].dead) drawWallSegs(S.walls[i], col, S.def.look);
    }
  }
  if (S.kind === 'beam' && !S.done) {                  // струя по земле от босса
    for (let i = 0; i < S.jets.length; i++) {
      const jt = S.jets[i];
      if (jt.dead || !sb) continue;
      const mouth = sb.x + sb.spr.w / 2 + jt.dir * (sb.spr.w * 0.45);
      const len = Math.min(520, Math.max(0, jt.t / 0.12 * 520));
      const x0 = jt.dir > 0 ? mouth : mouth - len;
      ctx.globalAlpha = 0.65 + 0.3 * Math.sin(game.t * 40 + i);
      px(x0, game.floorY - 34, len, 34, col);
      ctx.globalAlpha = 1;
      px(x0 + 8, game.floorY - 22, Math.max(0, len - 16), 14, '#ffffff');
      px(jt.dir > 0 ? x0 : x0 + len - 8, game.floorY - 38, 8, 12, col);
    }
  }
  if (S.kind === 'fountains' && !S.done) {             // лавовые/иные столбы
    for (let i = 0; i < S.founts.length; i++) {
      const f = S.founts[i];
      if (f.done || f.t < f.delay) continue;
      const k = clamp((f.t - f.delay) / 0.12, 0, 1);
      const hgt = 150 * k;
      const wv = 16 + Math.sin(game.t * 30 + f.x) * 4;
      ctx.globalAlpha = 0.9;
      px(f.x - wv, game.floorY - hgt, wv * 2, hgt, col);
      ctx.globalAlpha = 1;
      px(f.x - wv * 0.45, game.floorY - hgt, wv * 0.9, hgt, '#fff0a0');
      px(f.x - wv - 8, game.floorY - hgt - 8, wv * 2 + 16, 12, col);
      px(f.x - 6, game.floorY - hgt - 22, 12, 14, '#fff0a0');
    }
  }
  if (S.kind === 'zones' && !S.done) {                 // корни-шипы / всплеск кислоты
    const rad = S.def.radius || 52;
    for (let i = 0; i < S.zones.length; i++) {
      const z = S.zones[i];
      if (!z.erupted || z.t > z.delay + 0.3) continue;
      if (z.life > 0) {
        ctx.globalAlpha = clamp(1 - (z.t - z.delay) / 0.3, 0, 1);
        px(z.x - rad * 0.6, game.floorY - 46, 16, 46, col);
        px(z.x - 8, game.floorY - 62, 16, 20, col);
        px(z.x + 14, game.floorY - 38, 14, 38, col);
        ctx.globalAlpha = 1;
      } else {
        for (let k = -2; k <= 2; k++) {
          const sx = z.x + k * 18, hh = k === 0 ? 58 : 36 - Math.abs(k) * 4;
          px(sx - 6, game.floorY - hh, 12, hh, col);
          px(sx - 3, game.floorY - hh - 8, 6, 10, col);
        }
      }
    }
  }
  if (S.kind === 'volley' && !S.done) {                // летящие серпы
    for (let i = 0; i < S.shots.length; i++) {
      const sh = S.shots[i];
      if (sh.dead) continue;
      const ds = sh.vx > 0 ? 1 : -1;
      ctx.globalAlpha = 0.35;
      px(sh.x - ds * 34, sh.y - 4, 30, 8, col);
      ctx.globalAlpha = 1;
      for (let k = 0; k < sh.cells.length; k++) {
        const c = sh.cells[k];
        px(sh.x + c.u * ds - 3, sh.y + c.v - 3, 6, 6, col);
      }
      px(sh.x - 4, sh.y - 4, 8, 8, '#ffffff');
    }
  }
  if (S.kind === 'ram' && !S.done && sb && S.t >= S.tele && S.ramRun) {   // линии скорости тарана
    const bx = sb.x + sb.spr.w / 2, by = sb.y;
    ctx.globalAlpha = 0.5;
    for (let i = 1; i <= 3; i++) {
      px(bx - S.ramDir * (sb.spr.w * 0.5 + i * 28), by + 24 + i * 20, 32, 6, col);
    }
    ctx.globalAlpha = 1;
  }
  for (let i = 0; i < S.bursts.length; i++) {
    const bu = S.bursts[i];
    const k = clamp(bu.t / 0.35, 0, 1);
    ctx.globalAlpha = 1 - k;
    const r = 14 + k * 26;
    px(bu.x - r, game.floorY - 10 - r * 0.4, r * 2, 10, col);
    px(bu.x - 8, game.floorY - 24 - k * 20, 16, 16, '#fff6c0');
  }
  ctx.globalAlpha = 1;
}

// Фаза босса по остатку HP: >60% -> 1, >30% -> 2, иначе 3
function bossPhase(b) {
  const r = b.hp / b.maxHp;
  return r > 0.6 ? 1 : r > 0.3 ? 2 : 3;
}

function bossAI(b, dt) {
  if (b.dying) {
    b.dyingT -= dt;
    if (Math.random() < 0.35) spawnParticles(b.x + rnd(0, b.spr.w), b.y + rnd(0, b.spr.h), 2, b.def.color);
    if (b.dyingT <= 0) { b.dead = true; finishBoss(); }
    return;
  }
  // смена фазы: тряска, вспышка частиц, баннер
  const ph = bossPhase(b);
  if (ph !== b.phase) {
    b.phase = ph;
    b.timer = Math.min(b.timer, 0.4);
    game.shake = Math.max(game.shake, 0.4);
    game.banner = { text: 'ФАЗА ' + ph, sub: b.def.name, t: 0, dur: 1.1, boss: false };
    spawnParticles(b.x + b.spr.w / 2, b.y + b.spr.h / 2, 26, b.def.color);
    sfx.boss();
    if (ph >= 2 && b.def.super) b.superNext = ph;   // на 2-й и 3-й фазе — супер-атака
  }
  const pidx = ph - 1;
  const spd = b.speed * BOSS_PHASE_SPEED[pidx];
  const teleT = BOSS_PHASE_TELE[pidx];
  const restT = BOSS_PHASE_REST[pidx];
  const pcx = player.x + 32;
  if (b.vuln > 0) b.vuln -= dt;
  if (b.def.fly) { flyBossAI(b, dt, ph, pidx, pcx, spd, teleT); return; }   // летающий босс (орёл)
  const bcx = b.x + b.spr.w / 2;
  const dx = pcx - bcx;
  b.dir = dx < 0 ? -1 : 1;
  b.timer -= dt;
  let wobble = 0;
  switch (b.state) {
    case 'walk':
      if (b.superNext) {                       // начинаем супер-атаку вместо обычного шага
        const sn = b.superNext; b.superNext = 0;
        if (startSuper(b, sn)) break;
      }
      b.x += standOffDx(b, b.dir * spd * dt);
      if (b.timer <= 0 && Math.abs(dx) < 420) {
        b.state = 'tele';
        b.timer = teleT;
        b.next = (b.def.ranged && b.alt) ? 'shoot' : 'dash';
        b.alt = !b.alt;
        sfx.roar();
      }
      break;
    case 'tele':
      wobble = Math.sin(b.t * 70) * 4;
      if (b.timer <= 0) {
        if (b.next === 'shoot') {
          b.state = 'shoot'; b.shotsLeft = b.def.shots + (ph >= 3 ? 1 : 0); b.shotT = 0; b.timer = 1.6;
        } else {
          b.state = 'dash'; b.timer = 0.6 + pidx * 0.1; b.dashDir = b.dir;
        }
      }
      break;
    case 'dash':
      b.x += b.dashDir * b.dashSpeed * (1 + pidx * 0.06) * dt;
      if (b.timer <= 0 || Math.abs(dx) > 560) { b.state = 'rest'; b.timer = restT; b.vuln = restT; }
      break;
    case 'shoot':
      b.shotT -= dt;
      if (b.shotsLeft > 0 && b.shotT <= 0) { bossShoot(b); b.shotsLeft--; b.shotT = 0.38; }
      if (b.shotsLeft <= 0 && b.shotT <= 0) { b.state = 'rest'; b.timer = restT; b.vuln = restT; }
      break;
    case 'rest':
      // «отдых» — слабое место: урон x1.6 (см. WEAK_MULT в damageEnemy)
      if (b.timer <= 0) { b.state = 'walk'; b.timer = rnd(2.0, 3.0) / (1 + pidx * 0.25); }
      break;
    case 'super':
      // пока идёт супер-атака, босс бездействует: не ходит, не бьёт, не «слабое место»
      wobble = Math.sin(b.t * 36) * 2;
      if (!game.superAtk || game.superAtk.done) { b.state = 'rest'; b.timer = restT * 1.15; b.vuln = b.timer; }
      break;
  }
  b.y = game.floorY - b.spr.h + wobble;
}

// Летающий босс (орёл «ЯРОСТЬ ВЕРШИН»): парит, стреляет с воздуха и пикирует на дино.
// Не увернулся — урон, орёл взмывает; увернулся — врезается в землю: 2.4 с лежит оглушённый
// и уязвимый (b.vuln > 0: только тогда его можно топтать; урон по нему x1.6 как по слабому месту).
function flyBossAI(b, dt, ph, pidx, pcx, spd, teleT) {
  const hoverY = game.floorY - b.spr.h - 110;
  const floorY = game.floorY - b.spr.h;
  b.dir = pcx < b.x + b.spr.w / 2 ? -1 : 1;
  const dx = pcx - (b.x + b.spr.w / 2);
  b.timer -= dt;
  let wobble = 0;
  switch (b.state) {
    case 'walk':                               // парение и сближение по горизонтали
      if (b.superNext) {
        const sn = b.superNext; b.superNext = 0;
        if (startSuper(b, sn)) break;
      }
      b.x += b.dir * spd * 0.9 * dt;
      b.y += (hoverY + Math.sin(b.t * 3) * 12 - b.y) * Math.min(1, dt * 4);
      if (b.timer <= 0 && Math.abs(dx) < 430) {
        b.next = (b.def.ranged && b.alt) ? 'shoot' : 'dive';
        b.alt = !b.alt;
        b.state = 'tele'; b.timer = teleT + 0.2;
        sfx.roar();
      }
      break;
    case 'tele':                               // замах: взмывает и мигает «!»
      b.y += (hoverY - 26 - b.y) * Math.min(1, dt * 6);
      if (b.timer <= 0) {
        if (b.next === 'shoot') {
          b.state = 'shoot'; b.shotsLeft = b.def.shots + (ph >= 3 ? 1 : 0); b.shotT = 0; b.timer = 1.8;
        } else {
          b.state = 'dash'; b.timer = 1.1;
          const tx = player.x + 32, ty = player.y + 34;
          const ddx = tx - (b.x + b.spr.w / 2), ddy = ty - (b.y + b.spr.h / 2);
          const len = Math.max(1, Math.sqrt(ddx * ddx + ddy * ddy));
          b.dvx = ddx / len * b.def.diveSpeed; b.dvy = ddy / len * b.def.diveSpeed;
          sfx.dash();
        }
      }
      break;
    case 'dash':                               // пикирование на дино
      b.x += b.dvx * dt; b.y += b.dvy * dt;
      if (player.iframes <= 0 && game.state === 'play' && aabb(playerBox(), enemyBox(b))) {
        hurtPlayer(b.dmg * ATK.dive, b.x + b.spr.w / 2);   // попал: урон, орёл взмывает
        b.state = 'rise'; b.timer = 0.7;
      } else if (b.y >= floorY || b.timer <= 0) {          // промах: врезался в землю
        b.y = Math.min(b.y, floorY);
        b.x = clamp(b.x, game.camX + 10, game.camX + VW - b.spr.w - 10);
        b.state = 'crash'; b.timer = 2.4; b.vuln = 2.4;
        game.shake = Math.max(game.shake, 0.55);
        spawnParticles(b.x + b.spr.w / 2, game.floorY - 12, 22, b.def.color);
        sfx.stomp(); sfx.roar();
      }
      break;
    case 'shoot':                              // обстрел с воздуха
      b.y += (hoverY + Math.sin(b.t * 3) * 8 - b.y) * Math.min(1, dt * 4);
      b.shotT -= dt;
      if (b.shotsLeft > 0 && b.shotT <= 0) { bossShoot(b); b.shotsLeft--; b.shotT = 0.34; }
      if (b.shotsLeft <= 0 && b.shotT <= 0) { b.state = 'rise'; b.timer = 0.5; }
      break;
    case 'crash':                              // лежит на земле: оглушён и уязвим
      b.y = floorY;
      wobble = Math.sin(b.t * 42) * 2;
      if (b.timer <= 0) { b.state = 'rise'; b.timer = 0.9; b.vuln = 0; }
      break;
    case 'rise':                               // взлетает обратно
      b.x += b.dir * spd * 0.4 * dt;
      b.y += (hoverY - b.y) * Math.min(1, dt * 3.2);
      if (b.timer <= 0) { b.state = 'walk'; b.timer = rnd(1.4, 2.2) / (1 + pidx * 0.2); }
      break;
    case 'super':                              // супер-атака: висит на месте и не бьёт
      b.y += (hoverY + Math.sin(b.t * 3) * 8 - b.y) * Math.min(1, dt * 4);
      if (!game.superAtk || game.superAtk.done) { b.state = 'walk'; b.timer = rnd(1.2, 2.0); }
      break;
  }
  b.y += wobble;
}

function finishBoss() {
  game.boss = null;
  game.banner = null;
  game.superAtk = null;
  game.perkChoices = PERKS.slice();        // выбор всегда из полного пула перков (6 шт.)
  game.perkSel = 0;
  // выбор локации дальше: 3 случайных биома (кроме текущего); не выбрал вручную — сработает случайный
  game.nextWorlds = [];
  const cur = LEVELS[game.level].world;
  for (let guard = 0; game.nextWorlds.length < 3 && guard < 60; guard++) {
    const wi = rndInt(0, WORLDS.length - 1);
    if (wi === cur || game.nextWorlds.indexOf(wi) >= 0) continue;
    game.nextWorlds.push(wi);
  }
  game.nextWorldSel = 0;                   // 0 — «СЛУЧАЙНО», 1..3 — биом из списка
  game.state = 'perk';
  game.endT = 0;
  sfx.perk();
}

// Выстрел монстра-стрелка: снаряд летит в центр игрока (вниз/вверх по dy) — уходим прыжком
function enemyShoot(e) {
  const sh = e.def.shoot;
  const spr = SPR[sh.proj];
  const dir = e.dir;
  const sx = e.x + (dir < 0 ? 8 - spr.w : e.spr.w - 8);
  const sy = e.y + e.spr.h * 0.35;
  const dx = (player.x + 32) - (sx + spr.w / 2);
  const dy = (player.y + 30) - (sy + spr.h / 2);
  const len = Math.max(1, Math.sqrt(dx * dx + dy * dy));
  game.projectiles.push({
    type: sh.proj, spr: spr, x: sx, y: sy, w: spr.w, h: spr.h,
    vx: (dx / len) * sh.speed, vy: (dy / len) * sh.speed,
    dmg: Math.max(2, Math.round(e.dmg * ATK.shoot)),
    dead: false, t: 0
  });
  sfx.shot();
}

function updateProjectiles(dt) {
  const pbox = playerBox();
  for (let i = 0; i < game.projectiles.length; i++) {
    const pr = game.projectiles[i];
    if (pr.dead) continue;
    pr.x += pr.vx * dt;
    pr.y += (pr.vy || 0) * dt;
    pr.t += dt;
    const pf = surfUnder(pr.x + pr.w / 2, pr.y + pr.h);
    if (pr.y > (pf ? pf.y : GROUND_Y) - 2 || pr.y < game.floorY - 700) { pr.dead = true; continue; }
    if (player.iframes <= 0 && game.state === 'play' &&
        aabb(pbox, { x: pr.x + 4, y: pr.y + 2, w: pr.w - 8, h: pr.h - 4 })) {
      hurtPlayer(pr.dmg, pr.x + pr.w / 2);
      pr.dead = true;
      spawnParticles(pr.x + pr.w / 2, pr.y + pr.h / 2, 10, '#ffffff');
    }
    if (pr.x < game.camX - 320 || pr.x > game.camX + VW + 420) pr.dead = true;
  }
  game.projectiles = game.projectiles.filter(function (pr) { return !pr.dead; });
}

// Летающие монстры атакуют двумя способами: вертикально (дино ровно под ними)
// или по угловой траектории с прицелом на дино. После пике — сразу вверх, без «приземлений».
function updateFlyer(e, dt, px) {
  const ecx = e.x + e.spr.w / 2;
  const gy = (surfUnder(ecx, e.y + e.spr.h) || { y: GROUND_Y }).y;
  const hoverY = gy - e.spr.h - 96;
  const floorY = gy - e.spr.h - 4;
  if (e.mode === 'hover') {
    e.x += e.dir * e.speed * 0.7 * dt;
    e.y += (hoverY + Math.sin(e.t * 3) * 8 - e.y) * Math.min(1, dt * 5);
    e.diveCd -= dt;
    const adx = Math.abs(px - ecx);
    if (adx < 130 && e.diveCd <= 0) {
      // выбор атаки: вертикальная — если дино стоит прямо под монстром,
      // иначе угловая (сбоку шанс попасть выше)
      e.atkKind = (adx < 64 && player.onGround) ? 'vert' : 'ang';
      e.mode = 'tele';
      e.life = e.atkKind === 'vert' ? 0.42 : 0.5;
      sfx.warn(); sfx.snarl();
    }
  } else if (e.mode === 'tele') {
    e.life -= dt;
    e.y -= 18 * dt;
    // доводка: вертикальная — замирает прямо над дино, угловая — отходит в сторону для разгона
    const tx = e.atkKind === 'vert' ? px - e.spr.w / 2 : px - e.spr.w / 2 - e.dir * 74;
    e.x += (tx - e.x) * Math.min(1, dt * 4);
    if (e.life <= 0) {
      e.mode = 'dive'; e.life = 0.9;
      if (e.atkKind === 'vert') {
        e.dvx = 0; e.dvy = 340;              // строго вниз
      } else {
        // угловой бросок с опережением по скорости дино
        const tx2 = px + (player.vx || 0) * 0.1;
        const ty2 = player.y + DINO_H / 2;
        const dx = tx2 - (e.x + e.spr.w / 2), dy = ty2 - (e.y + e.spr.h / 2);
        const len = Math.max(1, Math.sqrt(dx * dx + dy * dy));
        const sp = 330;
        e.dvx = dx / len * sp; e.dvy = dy / len * sp;
        e.dir = dx < 0 ? -1 : 1;
      }
      sfx.dash();
    }
  } else if (e.mode === 'dive') {
    e.life -= dt;
    e.x += e.dvx * dt;
    e.y += e.dvy * dt;
    if (e.y >= floorY) { e.y = floorY; e.mode = 'rise'; e.life = 0.6; }
    else if (e.life <= 0) { e.mode = 'rise'; e.life = 0.6; }
  } else {                                   // 'rise' — взмывает обратно вверх
    e.life -= dt;
    e.x += e.dir * e.speed * 0.35 * dt;
    e.y += (hoverY - e.y) * Math.min(1, dt * 4);
    if (e.life <= 0) { e.mode = 'hover'; e.diveCd = rnd(1.5, 2.5); }
  }
}

// Наземные монстры не заходят в лужи/пропасти и держатся от края на расстоянии
// (иначе бьют игрока в прыжке и сбрасывают его вниз)
const HAZ_EDGE = 90;
function avoidHazard(e) {
  const c = e.x + e.spr.w / 2;
  for (let i = 0; i < game.hazards.length; i++) {
    const h = game.hazards[i];
    if (c > h.x - HAZ_EDGE && c < h.x + h.w + HAZ_EDGE) {
      if (c < h.x + h.w / 2) e.x = h.x - HAZ_EDGE - e.spr.w / 2;
      else e.x = h.x + h.w + HAZ_EDGE + e.spr.w / 2;
      return;
    }
  }
}
// Занята ли точка x (центр монстра, полуширина half) опасной зоной на нижнем ярусе?
// Запас 68 px: монстры не подходят к самому краю ямы/озера и не сталкивают туда дино.
// Монстрам на настилах выше (feetY < GROUND_Y - 24) опасность внизу не мешает.
function hazardBlocked(cx, half, feetY) {
  if (feetY != null && feetY < GROUND_Y - 24) return false;
  for (let i = 0; i < game.hazards.length; i++) {
    const h = game.hazards[i];
    if (cx + half > h.x - 68 && cx - half < h.x + h.w + 68) return true;
  }
  return false;
}
// Свободный участок вокруг cx для патруля: [l, r] по центру монстра —
// в пределах поверхности, на которой он стоит (край настила/обрыва = разворот)
function freeRange(cx, half, feetY) {
  let l = cx - 150, r = cx + 150;
  const s = surfUnder(cx, feetY != null ? feetY : GROUND_Y + 40);
  if (s && s.ref && s.kind !== 'pad') {
    l = Math.max(l, s.ref.x0 + half + 6);
    r = Math.min(r, s.ref.x1 - half - 6);
  } else if (s && s.kind === 'pad' && s.ref) {
    l = Math.max(l, s.ref.x + 2); r = Math.min(r, s.ref.x + s.ref.w - 2);
  }
  if (game.flat) {
    l = Math.max(l, game.flat.x0 + half + 6);
    r = Math.min(r, game.flat.x1 - half - 6);
  }
  if (l > r) { const m = Math.round((l + r) / 2); l = m; r = m; }
  return { l: l, r: r };
}
// Уровень пола монстра — поверхность под ним (земля/настил/кувшинка) или null (пустота)
function enemyFloor(e) {
  const s = surfUnder(e.x + e.spr.w / 2, e.y + e.spr.h);
  return s ? s.y : null;
}
// Наземный монстр идёт по поверхности; сошёл с края (или сброшен укусом) — падает вниз, как в Марио.
// Упал в разрыв без поверхности (вода/пропасть) — гибнет. Возвращает true, пока падает.
function fallEnemy(e, dt) {
  const f = enemyFloor(e);
  if (f == null) {
    e.fallV = (e.fallV || 0) + GRAVITY * dt;
    e.y += e.fallV * dt;
    if (e.y + e.spr.h > GROUND_Y + 6) {
      e.dead = true;
      spawnParticles(e.x + e.spr.w / 2, GROUND_Y + 2, 10, hazDef().surf || '#cfe6ff');
    }
    return true;
  }
  if (e.y + e.spr.h < f - 1) {
    e.fallV = (e.fallV || 0) + GRAVITY * dt;
    e.y += e.fallV * dt;
    if (e.y + e.spr.h >= f) {                    // приземлился на нижнюю поверхность
      e.y = f - e.spr.h; e.fallV = 0;
      const fr = freeRange(e.x + e.spr.w / 2, e.spr.w / 2 + 8, f);
      e.patrolL = fr.l; e.patrolR = fr.r;
    }
    return true;
  }
  e.fallV = 0;
  e.y = f - e.spr.h;
  return false;
}
// Шаг наземного монстра: в опасность (ярус 0) и в уступ вверх не заходит (на краю участка разворачивается),
// в патруле не выходит за свою поверхность. Никаких телепортов и дёрганья у края.
function moveEnemy(e, dx) {
  const half = e.spr.w / 2 - 6;
  let nx = e.x + dx;
  let nc = nx + e.spr.w / 2;
  const feet = e.y + e.spr.h;
  const dir = dx > 0 ? 1 : dx < 0 ? -1 : 0;
  if (hazardBlocked(nc, half, feet) || enemyWall(nc + dir * half, feet)) {
    if (!e.aggro) { e.dir = -e.dir; e.patrolDir = e.dir; }
    return;
  }
  if (!e.aggro) {
    if (nc < e.patrolL) { e.dir = 1; e.patrolDir = 1; nx = e.patrolL - e.spr.w / 2; }
    else if (nc > e.patrolR) { e.dir = -1; e.patrolDir = -1; nx = e.patrolR - e.spr.w / 2; }
  }
  e.x = nx;
}

// Дино и антагонист не занимают одно место: наземный враг/босс подходит на зазор
// (спрайты не налезают друг на друга) и встаёт; если оказался ближе зазора (после
// выпада или прохода сквозь неуязвимого дино) — сам отступает на зазор. Пройти сквозь
// дино можно, только когда он неуязвим (мигает после урона / дэш), а также во время
// рывка (charge / дэш босса) — рывки этот шаг не режут.
function standOffDx(e, dx) {
  const p = player;
  if (!dx || p.iframes > 0) return dx;
  const eb = enemyBox(e), pb = playerBox();
  if (eb.y + eb.h <= pb.y || eb.y >= pb.y + pb.h) return dx;   // по вертикали не пересекаются
  const ecx = e.x + e.spr.w / 2, pcx = p.x + DINO_W / 2;
  const toP = pcx < ecx ? -1 : 1;                  // направление на дино
  if (dx * toP <= 0) return dx;                    // шагает в сторону от дино — свободно
  let need = e.spr.w / 2 + 40;                     // зазор между спрайтами ~8 px (не встаёт вплотную, укус достаёт)
  const sh = e.def && e.def.shoot;
  if (sh && !e.def.charge) need = Math.max(need, 140);   // стрелки держат дистанцию, чтобы стрелять
  const gap = (pcx - ecx) * toP - need;
  if (gap <= 0) return -toP * Math.min(Math.abs(dx), -gap);   // ближе зазора (после выпада) — отходим на зазор
  const step = dx * toP;
  return step <= gap ? dx : toP * gap;             // подойти на зазор и встать
}

function updateEnemies(dt) {
  const p = player;
  const px = p.x + 32;
  for (let i = 0; i < game.enemies.length; i++) {
    const e = game.enemies[i];
    if (e.dead) continue;
    e.t += dt;
    if (e.flash > 0) e.flash -= dt;
    if (e.boss) {
      bossAI(e, dt);
      if (!e.fly && e.state !== 'dash' && e.state !== 'tele') avoidHazard(e);
      continue;
    }
    const ecx = e.x + e.spr.w / 2;
    const distP = px - ecx;
    // отбрасывание от укуса (гаснет за ~0.3 c); в лужу/обрыв и в уступ вверх монстра не уносит
    if (e.knockVx) {
      const halfK = e.spr.w / 2 - 6;
      let nx = e.x + e.knockVx * dt;
      const kdir = e.knockVx > 0 ? 1 : -1;
      // отбрасывание может сбросить монстра с настила/уступа (упадёт вниз), но не сквозь землю-стену
      if (e.flying || !enemyWall(nx + e.spr.w / 2 + kdir * halfK, e.y + e.spr.h)) e.x = nx;
      e.knockVx *= Math.pow(0.002, dt);
      if (Math.abs(e.knockVx) < 8) e.knockVx = 0;
    }
    if (e.stun > 0) {
      e.stun -= dt;                          // оглушён: стоит, не атакует
      if (!e.flying) fallEnemy(e, dt);
      continue;
    }
    if (e.flying) {
      e.dir = distP < 0 ? -1 : 1;
      updateFlyer(e, dt, px);
    } else {
      // Как в Марио: монстр патрулирует свой участок, а увидев дино — бросается за ним
      const adx = Math.abs(distP);
      if (!e.aggro && adx < AGGRO_R && Math.abs((p.y + DINO_H) - (e.y + e.spr.h)) < 170) e.aggro = true;
      else if (e.aggro && adx > AGGRO_R * 1.5) e.aggro = false;
      if (e.aggro) {
        e.dir = distP < 0 ? -1 : 1;
        e.patrolDir = e.dir;
      } else {
        if ((ecx <= e.patrolL + 2 && e.dir < 0) || (ecx >= e.patrolR - 2 && e.dir > 0)) {
          e.dir = -e.dir; e.patrolDir = e.dir;   // разворот на границе участка
        } else e.dir = e.patrolDir;
      }
      const ch = e.def.charge, sh = e.def.shoot;
      const ml = (!ch && !sh) ? MELEE : null;   // простые монстры: короткий выпад с места
      if (e.tele > 0) {
        e.tele -= dt;                        // замах: стоит и мигает «!»
        if (e.tele <= 0) {
          if (e.nextShot) { e.nextShot = false; enemyShoot(e); }
          else { const c = ch || MELEE; e.dashT = c.dur; e.dashDir = e.dir; e.lunge = !ch; sfx.dash(); }
        }
      } else if (e.dashT > 0) {
        e.dashT -= dt;
        moveEnemy(e, e.dashDir * (ch || MELEE).speed * dt);   // рывок/выпад в сторону игрока (не в лужу)
        if (e.lunge && aabb(playerBox(), enemyBox(e))) e.dashT = 0;   // выпад не пролетает сквозь дино
        if (Math.random() < 0.35) spawnParticles(e.x + e.spr.w / 2, e.y + e.spr.h - 4, 1, e.color);
      } else {
        moveEnemy(e, standOffDx(e, e.dir * e.speed * dt));   // подходит на дистанцию зазора
        if ((ch || sh || ml) && e.ai !== 'fly') {
          e.atkCd -= dt;
          const ad = Math.abs(distP);
          if (e.atkCd <= 0) {                // абилки доступны и вплотную: близость не блокирует атаку
            if (ch && ad < ch.range) {
              e.tele = ch.tele; e.dashDir = e.dir; e.nextShot = false; e.lunge = false;
              e.atkCd = ch.cd * rnd(0.9, 1.25); sfx.warn(); sfx.snarl();
            } else if (sh && ad < sh.range) {
              e.tele = sh.tele; e.nextShot = true;       // замах перед выстрелом (в т.ч. в упор)
              e.atkCd = sh.cd * rnd(0.9, 1.25); sfx.warn(); sfx.snarl();
            } else if (ml && ad < ml.range) {
              e.tele = ml.tele; e.dashDir = e.dir; e.nextShot = false; e.lunge = true;
              e.atkCd = ml.cd * rnd(0.9, 1.25); sfx.warn(); sfx.snarl();
            }
          }
        }
      }
      if (e.ai === 'hop') {
        e.hopT += dt;
        if (!fallEnemy(e, dt)) e.y -= Math.abs(Math.sin(e.hopT * 3.4)) * 16;
      } else {
        fallEnemy(e, dt);
      }
    }
  }
  // расталкивание наземных врагов (в опасные зоны не выталкиваем)
  for (let i = 0; i < game.enemies.length; i++) {
    const a = game.enemies[i];
    if (a.dead || a.flying || a.boss) continue;
    for (let j = i + 1; j < game.enemies.length; j++) {
      const b = game.enemies[j];
      if (b.dead || b.flying || b.boss) continue;
      const d = (a.x + a.spr.w / 2) - (b.x + b.spr.w / 2);
      const min = (a.spr.w + b.spr.w) * 0.36;
      if (Math.abs(d) < min && Math.abs(a.y - b.y) < 44) {
        const push = (min - Math.abs(d)) * (d < 0 ? -1 : 1) * dt * 6;
        const pdir = push > 0 ? 1 : -1;
        const aFeet = a.y + a.spr.h, bFeet = b.y + b.spr.h;
        if (!hazardBlocked(a.x + a.spr.w / 2 + push, a.spr.w / 2 - 6, aFeet) &&
            !enemyWall(a.x + a.spr.w / 2 + push + pdir * (a.spr.w / 2 - 6), aFeet)) a.x += push;
        if (!hazardBlocked(b.x + b.spr.w / 2 - push, b.spr.w / 2 - 6, bFeet) &&
            !enemyWall(b.x + b.spr.w / 2 - push - pdir * (b.spr.w / 2 - 6), bFeet)) b.x -= push;
      }
    }
  }
  // касание игрока
  if (p.iframes <= 0 && p.stompGrace <= 0 && game.state === 'play') {
    const pb = playerBox();
    for (let i = 0; i < game.enemies.length; i++) {
      const e = game.enemies[i];
      if (e.dead || e.dying) continue;
      if (e.boss && e.state === 'crash') continue;   // орёл врезался в землю — лежит безвредно (уязвим)
      if (bossRamming(e)) continue;                  // таран бьёт уроном супер-атаки (см. updateSuper)
      // падаем сверху на монстра — это топтание (его обрабатывает stompCheck), а не удар
      if (p.vy > 0 && p.y + DINO_H <= e.y + e.spr.h * 0.72) continue;
      if (aabb(pb, enemyBox(e))) {
        // рывок (атака) бьёт сильнее обычного касания — телеграфы важно читать
        let dm = e.dmg;
        if (e.boss && e.state === 'dash') dm *= ATK.bossDash;
        else if (e.dashT > 0 && !e.lunge) dm *= ATK.charge;
        hurtPlayer(dm, e.x + e.spr.w / 2);
        break;
      }
    }
  }
}

function updatePlay(dt) {
  game.runTime += dt;
  if (!net.sim) { netClientPlay(dt); return; } // клиент сети: свой герой + зеркала по снапшотам хоста
  const pcx0 = player.x + DINO_W / 2;
  const sup0 = player.surf || surfUnder(pcx0, player.y + DINO_H);
  game.floorY = sup0 ? sup0.y : GROUND_Y;      // пол под дино (арена босса ровная)
  const abKeys = keys;                         // «БОТ»: управление героем переходит автопилоту
  if (autoBot.on) { autoBotDrive(player, net.coop ? net.p2 : null, dt); keys = autoBot.keys; }
  updatePlayer(dt);
  keys = abKeys;
  if (net.coop) netStepP2(dt);                 // второй герой: тот же updatePlayer, ввод клиента
  updateTongues(dt, net.coop ? player : null);
  updateEnemies(dt);
  if (net.coop) netPass2(updateEnemies, dt);   // столкновения с врагами — для второго героя (мир откатывается)
  updateSuper(dt);
  if (net.coop) netPass2(updateSuper, dt);     // супер-атаки босса — для второго героя
  updateProjectiles(dt);
  if (net.coop) netPass2(updateProjectiles, dt);
  updateParticles(dt);
  updateFloaters(dt);
  updateWorld();                               // догенерация мира вправо и чистка позади
  if (net.coop && net.p2) netCoopTick(dt);     // респавн павших и общая камера на двоих

  if (game.bossPending > 0) {
    game.bossPending -= dt;
    if (game.bossPending <= 0) spawnBoss();
  } else if (!game.bossSpawned && game.kills < killsNeeded()) {
    const lv = LEVELS[game.level];
    const dsc = dpsScale();                 // ДПС вырос — монстры чаще и толпой
    game.spawnT -= dt;
    let alive = 0;
    for (let i = 0; i < game.enemies.length; i++) {
      if (!game.enemies[i].dead && !game.enemies[i].boss) alive++;
    }
    if (game.spawnT <= 0 && alive < Math.min(24, Math.max(1, Math.round(lv.maxAlive * dsc)))) {
      if (spawnEnemy(pick(lv.pool))) game.spawnT = lv.spawnEvery * diffMuls().spawn * rnd(0.85, 1.3) / dsc;
      else game.spawnT = 0.2;                  // у края экрана сейчас разрыв — попробуем чуть позже
    }
  }

  if (game.banner) { game.banner.t += dt; if (game.banner.t > game.banner.dur) game.banner = null; }
  if (!(net.coop && net.p2)) game.camX = player.x + DINO_W / 2 - VW / 2;   // дино всегда в центре экрана (в коопе камера ведёт netCoopTick)
  // камера едет по высоте плавно: цель — ярус поверхности, на которой стоит дино
  // (настил/уступ/земля: параллельные маршруты остаются в кадре)
  const wantYo = (player.surf ? player.surf.tier : tierOfY(game.floorY)) * TIER_STEP;
  game.camYo += (wantYo - game.camYo) * Math.min(1, dt * 3.4);
  if (Math.abs(wantYo - game.camYo) < 0.5) game.camYo = wantYo;
  // первый дэш-разрыв на уровне: подсказка, что пропасть берётся прыжком с рывком
  if (game.gen && game.gen.dashX != null && !game.gen.dashTip && player.x + DINO_W / 2 > game.gen.dashX - 520) {
    game.gen.dashTip = true;
    game.banner = { text: 'ДЭШ!', sub: 'ПРЫЖОК + SHIFT + → ЧЕРЕЗ ПРОПАСТЬ', t: 0, dur: 2.4 };
  }
  if (game.shake > 0) game.shake = Math.max(0, game.shake - dt * 1.7);
  game.enemies = game.enemies.filter(function (e) { return !e.dead; });
}

function choosePerk() {
  const perk = game.perkChoices[game.perkSel];
  if (!perk) return;
  if (!net.sim) return;                     // клиент сети перк не выбирает — ждёт хоста
  netApplyPerk(perk.id, player);            // счётчик + пересчёт статов от базы героя (recalcStats)
  if (net.coop && net.p2) netApplyPerk(perk.id, net.p2);   // в кооперативе перк получают оба героя
  if (net.coop) net.perkIds.push(perk.id);
  sfx.perk();
  game.banner = null;
  // Уровни бесконечные: после босса всегда идём дальше, пока игрок жив
  const next = game.level + 1;
  ensureLevel(next);
  // локация следующего уровня: выбрана вручную на экране перка — берём её, иначе уже готовый случайный биом
  const wi = game.nextWorldSel > 0 ? game.nextWorlds[game.nextWorldSel - 1] : -1;
  if (wi >= 0) LEVELS[next] = makeLevel(next, LEVELS[game.level].world, wi);
  game.nextWorlds = []; game.nextWorldSel = 0;
  player.maxHp += 10;                       // равномерное усиление игрока вместе с монстрами
  player.hp = Math.min(player.maxHp, player.hp + 50);
  if (net.coop && net.p2) { net.p2.maxHp += 10; net.p2.hp = Math.min(net.p2.maxHp, net.p2.hp + 50); }
  game.state = 'play';
  startLevel(next);                         // внутри — recalcStats: +5% урона за уровень от базы
}

// ---- Пауза и смена сложности на лету ----
function pauseGame() {
  if (game.state !== 'play') return;
  game.state = 'pause';
  pauseHelp = 0; fsWarn = false;
  biomesOpen = false; biomesWorld = -1;
  clearTouch();
  sfx.bite(1);
}

function resumeGame() {
  if (game.state !== 'pause') return;
  game.state = 'play';
  pauseHelp = 0;
  biomesOpen = false; biomesWorld = -1;
  for (const k in keys) keys[k] = false;
}

// Выход в начальное меню из паузы (кнопка «ВЫХОД В МЕНЮ»): забег бросается, управление — игроку
function exitToTitle() {
  if (game.state !== 'pause') return;
  pauseHelp = 0; biomesOpen = false; biomesWorld = -1; balOpen = false; balMsg = ''; fsWarn = false;
  exitFullscreenNow();                       // выход в меню выводит из полного экрана
  for (const k in keys) keys[k] = false;
  clearTouch();
  const wasNet = net.on;
  if (wasNet) netAbort('ИГРА ОСТАНОВЛЕНА');   // кооператив: выходим из игры (напарник получит 'bye')
  if (autoBot.on) autoBotToggle();            // автопилот выключаем — в меню снова ручное управление
  game.state = 'title';
  game.netMsg = null;
  game.endT = 0;
  if (!wasNet) sfx.bite(1);
}

// Смена сложности: уже существующим врагам и снарядам HP/урон пересчитываются
function setDiff(i) {
  i = clamp(i, 0, DIFFS.length - 1);
  if (i === game.diff) return;
  const a = DIFFS[game.diff], b = DIFFS[i];
  const rh = b.hp / a.hp, rd = b.dmg / a.dmg;
  game.diff = i;
  for (let k = 0; k < game.enemies.length; k++) {
    const e = game.enemies[k];
    if (e.dead) continue;
    e.maxHp = Math.max(1, Math.round(e.maxHp * rh));
    e.hp = clamp(Math.round(e.hp * rh), 1, e.maxHp);
    e.dmg = Math.max(2, Math.round(e.dmg * rd));
  }
  for (let k = 0; k < game.projectiles.length; k++) {
    game.projectiles[k].dmg = Math.max(2, Math.round(game.projectiles[k].dmg * rd));
  }
  sfx.perk();
}

function step(dt) {
  game.t += dt;
  if (net.pc) netDiagPoll();          // автодиагностика: статистика пар ICE (раз в 0.7 с, если открыт канал-кандидат)
  if (game.state !== 'play' && touch.ptrs.size) clearTouch();   // не держим кнопки в меню
  switch (game.state) {
    case 'title':
      game.camX += dt * 70;
      game.camYo = 0;
      updateParticles(dt);
      break;
    case 'net':                        // экран сетевой игры: лобби/подключение (фон — как на титуле)
      game.camX += dt * 70;
      game.camYo = 0;
      updateParticles(dt);
      netTick(dt);
      break;
    case 'play':
      updatePlay(dt);
      break;
    case 'pause':
      break;                       // мир заморожен: ни врагов, ни таймеров, ни урона
    case 'perk':
      game.endT += dt;
      if (autoBot.on && net.sim && game.endT > 0.9) choosePerk();   // «БОТ»: перк выбирает бот (напарник не ждёт)
      break;
    case 'dead':
    case 'victory':
      game.endT += dt;
      updateParticles(dt);
      game.enemies = game.enemies.filter(function (e) { return !e.dead; });
      if (game.shake > 0) game.shake = Math.max(0, game.shake - dt * 1.7);
      if (autoBot.on && net.sim && game.endT > 1.8) startRun();      // «БОТ»: новый забег без игрока
      break;
  }
  if (game.banner && game.state !== 'play') {
    game.banner.t += dt;
    if (game.banner.t > game.banner.dur) game.banner = null;
  }
  if (net.role === 'host' && net.coop) netHostTick(dt);   // снапшоты мира и пинг (в любом состоянии игры)
  // фоновая музыка текущего биома (в паузе молчит)
  const track = (game.state === 'title' || game.state === 'net') ? LEVELS[0].music :
    (game.state === 'pause' ? null : LEVELS[Math.min(game.level, LEVELS.length - 1)].music);
  sfx.musicTick(dt, track);
}

