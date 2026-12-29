/* ===================== «РОЛЕВАЯ»: ГЕНЕРАТОР УРОВНЯ-ТРОПЫ ===================== */
// Уровень — 1–2 «туннеля» по карте. Осевая тропа строится вариативно (стили):
//   • 'sine'  — подобие синусоиды (проходы-волны слева направо и обратно);
//   • 'zigzag'— зигзаг (ломаная с острыми углами);
//   • 'snake' — змейка (ровные проходы, разворот-полукруг у края карты).
// По середине тропы друг за другом ставятся ГАНДМЕЙД-части (лагерь → луга/поля/деревни → руины/крепости → арена босса),
// вокруг части коридор расширяется «залом». РЕДКАЯ РАЗВИЛКА — петля, которая уходит в сторону и возвращается
// в тот же туннель (cfg.branches).
// Вне тропы — скальные кряжи: гряда у кромки, МАССИВНЫЕ СКАЛЫ-МЕСЫ (у части — с травяным плато), лес и утёсы.
// У берега — песок, ПРОХОДИМОЕ МЕЛКОВОДЬЕ (тайл shallow) и глубина (вода): в тропу врезаются заливы-озёра.
// Всё детерминировано (rpgHash): одинаковые cfg → одинаковая карта.
const ARC_NATURE = {
  grass:     ['grass', 'grass', 'grassTall', 'flower', 'flower', 'flowerB', 'clover', 'pebble', 'pebbleBig',
              'bush', 'bushTall', 'bushBerry', 'puddle', 'fern'],
  darkgrass: ['grassDry', 'moss', 'fern', 'bush', 'bushDry', 'bushTall', 'twigs', 'mushroom', 'leaves', 'pebble',
              'grass', 'puddle', 'mud'],
  dirt:      ['pebble', 'grass', 'mud', 'mud', 'leaves', 'twigs', 'grassDry', 'clover', 'puddle'],
  stone:     ['pebble', 'pebbleBig', 'moss', 'grassDry', 'twigs', 'leaves', 'clover'],
  cobble:    ['pebble', 'moss', 'grass', 'pebbleBig', 'clover'],
  sand:      ['pebble', 'pebbleBig', 'grassDry', 'twigs', 'reed'],
  shallow:   ['lily', 'reed'],
  water:     ['lily']
};

// ---- 1) Осевая линия тропы (полилиния из узлов) ----
function arcPathPts(cfg) {
  const W = cfg.w, H = cfg.h, style = cfg.style || 'sine';
  const mg = cfg.margin || 14;
  const passes = Math.max(2, cfg.passes || 4);
  const pts = [];
  const add = function (x, y) { pts.push({ x: x, y: y }); };
  const y0 = mg + 4, y1 = H - mg - 4;
  const stepY = (y1 - y0) / Math.max(1, passes - 1);
  const amp = cfg.amp == null ? 0.26 : cfg.amp;
  for (let p = 0; p < passes; p++) {
    const dir = p % 2 === 0 ? 1 : -1;
    const xa = dir > 0 ? mg : W - mg, xb = dir > 0 ? W - mg : mg;
    const baseY = y0 + p * stepY;
    const N = Math.max(8, Math.round(Math.abs(xb - xa) / 6));
    for (let i = 0; i <= N; i++) {
      const t = i / N, x = xa + (xb - xa) * t;
      let y = baseY;
      if (style === 'sine') {                                  // волны-синусоида
        y += Math.sin(t * Math.PI * (cfg.waves || 2) + p * 1.9) * stepY * amp;
      } else if (style === 'zigzag') {                         // зигзаг: треугольная волна (острые углы)
        const k = (cfg.zig || 4) * 2;
        const ph = (t * k) % 1;
        y += (Math.floor(t * k) % 2 === 0 ? 1 : -1) * stepY * amp * (ph * 2 - 1);
      }
      add(x, y);
    }
    if (p < passes - 1) {                                      // разворот-полукруг у края карты
      const cx2 = xb - dir * (stepY / 2), cy2 = baseY + stepY / 2, R = stepY / 2;
      for (let q = 1; q <= 4; q++) {
        const a = -Math.PI / 4 + (Math.PI / 2) * (q / 5);
        add(cx2 + dir * R * Math.cos(a), cy2 + R * Math.sin(a));
      }
    }
  }
  return pts;
}
// Разбивка полилинии на отрезки (~равной длины step) — по ним считаются расстояния до тропы
function arcPathSampler(pts, step) {
  const segs = [];
  let s0 = 0, px = pts[0].x, py = pts[0].y;
  for (let i = 1; i < pts.length; i++) {
    const tx = pts[i].x, ty = pts[i].y;
    let d = Math.hypot(tx - px, ty - py);
    if (d < 1e-6) continue;
    let ux = (tx - px) / d, uy = (ty - py) / d;
    while (d >= step - 1e-6) {
      const nx = px + ux * step, ny = py + uy * step;
      segs.push({ x0: px, y0: py, x1: nx, y1: ny, len: step, s0: s0 });
      s0 += step; px = nx; py = ny; d -= step;
    }
  }
  const last = pts[pts.length - 1];
  const rd = Math.hypot(last.x - px, last.y - py);
  if (rd > 0.05) {
    segs.push({ x0: px, y0: py, x1: last.x, y1: last.y, len: rd, s0: s0 });
    s0 += rd;
  }
  return { segs: segs, s0: s0 };
}
// Точка и направление на тропе по дуговой координате s
function arcPointAt(path, s) {
  const segs = path.segs;
  if (!segs.length) return { x: 0, y: 0, dx: 1, dy: 0 };
  let lo = 0, hi = segs.length - 1;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (segs[mid].s0 + segs[mid].len < s) lo = mid + 1; else hi = mid; }
  const sg = segs[lo], L = sg.len || 1;
  const t = clamp((s - sg.s0) / L, 0, 1);
  return { x: sg.x0 + (sg.x1 - sg.x0) * t, y: sg.y0 + (sg.y1 - sg.y0) * t,
           dx: (sg.x1 - sg.x0) / L, dy: (sg.y1 - sg.y0) / L };
}

// ---- 2) Сборка карты: части, коридор, рельеф, тропа, озёра, скалы, природа, спавны ----
function buildArcMap(cfg) {
  cfg = cfg || {};
  const W = cfg.w || 160, H = cfg.h || 160;
  const m = mapNew(W, H);
  m.name = cfg.name || 'ТРОПА';
  m.exitKind = cfg.exit || 'cliff';                        // переход после босса: boat / cliffPass
  const seed = cfg.seed || 7;
  const base = cfg.base || 'darkgrass', roadTile = cfg.road || 'dirt';
  const half0 = cfg.half || 12;
  const path = arcPathSampler(arcPathPts(cfg), 4);
  const total = path.s0, segN = path.segs.length;
  // --- части по тропе: штамп + запоминаем их клетки, станцию и радиус «зала» ---
  const parts = cfg.parts || [];
  const N = parts.length;
  const placed = [];
  for (let i = 0; i < N; i++) {
    const part = RPG_PARTS[parts[i]];
    if (!part) continue;
    const t = N > 1 ? i / (N - 1) : 0.5;
    const s = total * (0.03 + 0.94 * t);
    const p = arcPointAt(path, s);
    const ox = Math.round(p.x - part.w / 2), oy = Math.round(p.y - part.h / 2);
    placed.push({ part: part, ox: ox, oy: oy, s: s, R: Math.max(part.w, part.h) / 2 + 1.5 });
    mapStamp(m, parts[i], ox, oy);
  }
  const partTile = new Uint8Array(W * H);
  for (let i = 0; i < placed.length; i++) {
    const pl = placed[i];
    for (let y = pl.oy; y < pl.oy + pl.part.h; y++) for (let x = pl.ox; x < pl.ox + pl.part.w; x++) {
      if (x >= 0 && y >= 0 && x < W && y < H) partTile[y * W + x] = 1;
    }
  }
  // --- полуширина коридора по отрезкам: базовая + «зал» вокруг каждой части ---
  const halves = new Float32Array(segN);
  for (let j = 0; j < segN; j++) halves[j] = half0;
  for (let i = 0; i < placed.length; i++) {
    const pl = placed[i], R = pl.R;
    for (let j = 0; j < segN; j++) {
      if (Math.abs(path.segs[j].s0 + 2 - pl.s) <= R + 5) halves[j] = Math.max(halves[j], R);
    }
  }
  const halfAt = function (s) {
    for (let j = 0; j < segN; j++) {
      const sg = path.segs[j];
      if (s >= sg.s0 && s <= sg.s0 + sg.len) return halves[j];
    }
    return half0;
  };
  // --- поле расстояний: field = dist(до тропы) − полуширина (<= 0 — проходимо), cen = dist до середины ---
  const field = new Float32Array(W * H), cen = new Float32Array(W * H);
  field.fill(999); cen.fill(999);
  const applySegs = function (segs, hfFn, main) {
    for (let i = 0; i < segs.length; i++) {
      const sg = segs[i], hf = hfFn(i);
      const dx = sg.x1 - sg.x0, dy = sg.y1 - sg.y0, L2 = dx * dx + dy * dy || 1;
      const x0 = Math.max(0, Math.floor(Math.min(sg.x0, sg.x1) - hf - 1));
      const x1 = Math.min(W - 1, Math.ceil(Math.max(sg.x0, sg.x1) + hf + 1));
      const y0 = Math.max(0, Math.floor(Math.min(sg.y0, sg.y1) - hf - 1));
      const y1 = Math.min(H - 1, Math.ceil(Math.max(sg.y0, sg.y1) + hf + 1));
      for (let ty = y0; ty <= y1; ty++) {
        for (let tx = x0; tx <= x1; tx++) {
          const px = tx + 0.5 - sg.x0, py = ty + 0.5 - sg.y0;
          let t = (px * dx + py * dy) / L2; if (t < 0) t = 0; else if (t > 1) t = 1;
          const d = Math.hypot(px - dx * t, py - dy * t);
          const idx = ty * W + tx;
          if (d - hf < field[idx]) field[idx] = d - hf;
          if (main && d < cen[idx]) cen[idx] = d;
        }
      }
    }
  };
  applySegs(path.segs, function (i) { return halves[i]; }, true);
  // --- РЕДКИЕ РАЗВИЛКИ: петля в сторону, которая возвращается в тот же туннель ---
  const branches = cfg.branches == null ? 1 : cfg.branches;
  for (let b = 0; b < branches; b++) {
    const s1 = total * (0.24 + 0.28 * b), s2 = s1 + total * 0.15;
    if (s2 > total - 8) continue;
    const side = (b % 2 ? -1 : 1), off = half0 * 2.5, bpts = [];
    for (let k = 0; k <= 10; k++) {
      const u = k / 10, p = arcPointAt(path, s1 + (s2 - s1) * u);
      const bulge = Math.sin(Math.PI * u) * off;
      bpts.push({ x: p.x - p.dy * side * bulge, y: p.y + p.dx * side * bulge });
    }
    const br = arcPathSampler(bpts, 4);
    applySegs(br.segs, function () { return half0 * 0.62; }, false);
  }
  const playable = function (x, y) {
    if (x < 0 || y < 0 || x >= W || y >= H) return false;
    const i = y * W + x;
    return field[i] <= 0 || partTile[i] === 1;
  };
  // 1) рельеф: коридор — база биома, всё вне — скальная толща; клетки частей не трогаем
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (partTile[y * W + x]) continue;
    mapSet(m, x, y, playable(x, y) ? base : 'rock');
  }
  // 2) тропа вдоль середины коридора (только по свободным проходимым клеткам)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    if (partTile[i] || cen[i] > 1.35 + rpgHash(x, y, seed + 11) * 0.6) continue;
    if (mapRoofAt(m, x, y) || mapSolidAt(m, x, y)) continue;
    if (!tileWalk(mapTileAt(m, x, y))) continue;
    mapSet(m, x, y, roadTile);
  }
  // 3) ОЗЁРА-ЗАЛИВЫ: берег (песок), ПРОХОДИМОЕ МЕЛКОВОДЬЕ и глубина за кромкой коридора
  const lakes = cfg.lakes === undefined ? [{ t: 0.3, side: 1, r: 13 }, { t: 0.72, side: -1, r: 11 }] : cfg.lakes;
  for (let li = 0; li < lakes.length; li++) {
    const L = lakes[li];
    const s = total * L.t, p = arcPointAt(path, s), hf = halfAt(s);
    const off = hf + L.r * 0.55;                           // центр озера — за кромкой, берег заходит в коридор
    const lx = p.x - p.dy * (L.side || 1) * off, ly = p.y + p.dx * (L.side || 1) * off;
    const R = L.r * 1.14;
    for (let y = Math.floor(ly - R); y <= Math.ceil(ly + R); y++) {
      for (let x = Math.floor(lx - R); x <= Math.ceil(lx + R); x++) {
        if (x < 1 || y < 1 || x >= W - 1 || y >= H - 1) continue;
        if (partTile[y * W + x] || mapSolidAt(m, x, y)) continue;     // постройки не топим
        if (cen[y * W + x] < 2.2) continue;                     // саму тропу не перекрываем
        const d = Math.hypot(x + 0.5 - lx, y + 0.5 - ly);
        if (d > R) continue;
        mapSet(m, x, y, d < L.r * 0.5 ? 'water' : (d < L.r * 0.82 ? 'shallow' : 'sand'));
      }
    }
  }
  mapRebuild(m);
  // 4) СКАЛЬНЫЕ КРЯЖИ: гряда у кромки коридора, МАССИВНЫЕ МЕСЫ (часть — с травяным плато), лес и утёсы
  const tree = cfg.tree || 'pine';
  const mesaStep = cfg.mesaStep || 28;
  const mesas = [], mesaCell = new Uint8Array(W * H);
  for (let my = 12; my < H - 12; my += mesaStep) {
    for (let mx = 12; mx < W - 12; mx += mesaStep) {
      const hx = rpgHash(Math.floor(mx / mesaStep), Math.floor(my / mesaStep), seed + 61);
      if (hx < 0.3) continue;
      const qx = Math.round(mx + (rpgHash(mx, my, seed + 67) - 0.5) * mesaStep * 0.55);
      const qy = Math.round(my + (rpgHash(mx, my, seed + 71) - 0.5) * mesaStep * 0.55);
      if (qx < 10 || qy < 10 || qx > W - 10 || qy > H - 10) continue;
      let ok = true;                                        // меса не залезает на коридор и постройки
      for (let dy = -2; dy <= 2 && ok; dy++) for (let dx = -3; dx <= 3; dx++) {
        const x = qx + dx, y = qy + dy;
        if (x < 0 || y < 0 || x >= W || y >= H || playable(x, y) || partTile[y * W + x]) { ok = false; break; }
      }
      if (!ok) continue;
      mesas.push({ x: qx, y: qy, k: hx > 0.58 ? 'cliffMesaTop' : 'cliffMesa' });
      for (let dy = -3; dy <= 3; dy++) for (let dx = -6; dx <= 6; dx++) {   // под месой не ставим мелкие скалы
        const x = qx + dx, y = qy + dy;
        if (x >= 0 && y >= 0 && x < W && y < H) mesaCell[y * W + x] = 1;
      }
    }
  }
  for (let i = 0; i < mesas.length; i++) m.objects.push({ k: mesas[i].k, x: mesas[i].x, y: mesas[i].y });
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    if (playable(x, y) || partTile[y * W + x] || mesaCell[y * W + x]) continue;
    const h = rpgHash(x, y, seed + 21), cl = rpgHash(Math.floor(x / 4), Math.floor(y / 4), seed + 27);
    const tid = mapTileAt(m, x, y);
    if (tid === 'water') continue;
    if (tid === 'shallow') {                                 // на отмели — кувшинки и камыш
      if (cl > 0.5 && h > 0.6) m.objects.push({ k: h > 0.8 ? 'lily' : 'reed', x: x, y: y });
      continue;
    }
    if (tid === 'sand') {                                    // берег: камыш, галька, кусты
      if (cl > 0.44 && h > 0.55) m.objects.push({ k: h > 0.8 ? 'reed' : (h > 0.66 ? 'pebble' : 'grassDry'), x: x, y: y });
      else if (h > 0.95) m.objects.push({ k: 'bush', x: x, y: y });
      continue;
    }
    const edge = -field[y * W + x];                          // насколько клетка за кромкой коридора (тайлы)
    if (edge <= 2.2) {                                       // у самой кромки — гряда
      if (h > 0.28) m.objects.push({ k: h > 0.82 ? 'cliffTall' : (h > 0.58 ? 'cliff' : 'cliffS'), x: x, y: y });
    } else if (edge <= 6) {                                  // склон: глыбы и валуны
      if (h > 0.44) m.objects.push({ k: h > 0.88 ? 'cliffHuge' : (h > 0.7 ? 'cliffTall' : (h > 0.54 ? 'cliff' : 'cliffS')), x: x, y: y });
      else if (h > 0.36) m.objects.push({ k: 'bushDry', x: x, y: y });
    } else if (edge <= 12) {                                 // лес у подножия
      if (h > 0.6) m.objects.push({ k: tree, x: x, y: y });
      else if (h > 0.54) m.objects.push({ k: 'bush', x: x, y: y });
    } else {                                                 // дальние гребни и утёсы
      if (h > 0.95) m.objects.push({ k: h > 0.98 ? 'cliffHuge' : 'cliffTall', x: x, y: y });
      else if (h > 0.9 && edge < 20) m.objects.push({ k: tree, x: x, y: y });
    }
  }
  // 5) ПРОХОДИМАЯ ПРИРОДА внутри коридора (кроме клеток частей и самой тропы)
  mapRebuild(m);
  const dens = cfg.decor == null ? 0.34 : cfg.decor;
  const nat = cfg.nature || ARC_NATURE;
  const forest = cfg.base === 'grass' || cfg.tree === 'pine' || cfg.tree === 'tree';
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const ci = y * W + x;
    if (partTile[ci] || !playable(x, y)) continue;
    const tid = mapTileAt(m, x, y);
    if (!tileWalk(tid)) continue;
    if (mapRoofAt(m, x, y) || mapSolidAt(m, x, y) || cen[ci] < 1.9) continue;
    const cc = mapCellObjs(m, x, y);
    if (cc && cc.length) continue;
    let near = false;
    for (let dy = -1; dy <= 1 && !near; dy++) for (let dx = -1; dx <= 1; dx++) {
      const qx = x + dx, qy = y + dy;
      if (!mapIn(m, qx, qy)) continue;
      if (mapRoofAt(m, qx, qy) || mapSolidAt(m, qx, qy)) { near = true; break; }
    }
    if (near) continue;
    const h = rpgHash(x, y, seed + 31), spot = rpgHash(x, y, seed + 43);
    const cl = rpgHash(Math.floor(x / 5), Math.floor(y / 5), seed + 41);
    let k = null;
    if (tid === 'shallow') {                                 // отмель: кувшинки и камыш
      if (cl > 0.5 && spot > 0.55) k = spot > 0.72 ? 'lily' : 'reed';
    } else if (tid === 'sand') {                             // берег: камыш и галька куртинами, кусты на кромке
      if (cl > 0.46 && spot > 0.56) k = spot > 0.8 ? 'reed' : (spot > 0.68 ? 'grassDry' : 'pebble');
      else if (cl > 0.7 && spot > 0.86) k = 'bush';
    } else if (cl > 0.66) {                                  // поляны: цветы и высокая трава
      if (spot > 0.34) k = spot > 0.8 ? 'flowerB' : (spot > 0.64 ? 'flower' : (spot > 0.48 ? 'grassTall' : 'clover'));
    } else if (cl < (forest ? 0.36 : 0.2)) {                 // чаща/роща: деревья с подлеском
      if (spot > 0.94) k = h > 0.5 ? tree : 'tree';
      else if (spot > 0.86) k = spot > 0.9 ? 'bushTall' : 'fern';
      else if (spot > 0.68) k = h > 0.5 ? 'mushroom' : 'leaves';
      else if (spot > 0.58) k = 'grassTall';
      else if (spot > 0.52) k = 'twigs';
    } else if (h < dens * 0.72) {
      const list = nat[tid] || nat.grass;
      k = list[Math.floor(h / (dens * 0.72) * list.length) % list.length];
    }
    if (k) m.objects.push({ k: k, x: x, y: y });
  }
  // 6) спавны вдоль тропы (вне частей): группы по 1–2 монстра из пула биома
  const pool = cfg.pool || ['bat', 'zombie', 'spider', 'skeleton', 'ghoul', 'imp'];
  for (let s = 14; s < total - 8; s += (cfg.spawnStep || 40)) {
    const p = arcPointAt(path, s);
    const side = rpgHash(Math.round(s), 3, seed + 91) > 0.5 ? 1 : -1;
    const off = (rpgHash(Math.round(s), 5, seed + 93) * 0.62 + 0.2) * half0 * side;
    const sx = Math.round(p.x - p.dy * off), sy = Math.round(p.y + p.dx * off);
    if (sx < 1 || sy < 1 || sx >= W - 1 || sy >= H - 1) continue;
    if (partTile[sy * W + sx] || !playable(sx, sy)) continue;
    if (!tileWalk(mapTileAt(m, sx, sy)) || mapSolidAt(m, sx, sy) || mapRoofAt(m, sx, sy)) continue;
    const t = pool[Math.floor(rpgHash(Math.round(s), 7, seed + 97) * pool.length) % pool.length];
    const n = 1 + (rpgHash(Math.round(s), 9, seed + 99) > 0.62 ? 1 : 0);
    m.spawns.push({ t: t, x: sx, y: sy, n: n });
  }
  if (cfg.boss && m.boss) m.boss.t = cfg.boss;
  mapRebuild(m);
  return m;
}



