/* ===================== «РОЛЕВАЯ»: ОТРИСОВКА МИРА И HUD ===================== */
// Изометрия как в Diablo 3: камера под фиксированным углом (не вращается), плавно едет за ведомым
// героем; глубина — сортировка по экранной Y (дальние рисуются раньше). Земля — кэш карты
// (offscreen-canvas), поверх — объекты, герои, монстры, снаряды, эффекты, телеграфы, цифры урона.
// Интерфейс — в экранных 800x450 (после ctx.restore()).
let RW = 800, RH = 450;                        // логический экран: ММО-клиент подгоняет его под окно (rpgSetScreen)
// Размер логического экрана (ММО-клиент зовёт при старте, resize окна и входе/выходе из полного экрана):
// камера смотрит в центр (RW/2, RH/2), поэтому герой всегда в центре, а мира видно больше по бокам
// (широкий экран) или сверху/снизу (узкий). Виньетка пересобирается под новый размер.
function rpgSetScreen(w, h) {
  w = Math.max(320, Math.round(w || 800)); h = Math.max(180, Math.round(h || 450));
  if (RW === w && RH === h) return false;
  RW = w; RH = h;
  rpgVig = null;
  return true;
}

// Мир рисуется с отдалением RPG_ZOOM (герои/монстры в 2 раза крупнее — стены выглядят тоньше).
// Экранные координаты интерфейса (800x450) <-> мировые пиксели (с учётом камеры):
function rpgScreenToWorld(mx, my, camX, camY) {
  return { x: (mx - RW / 2) / RPG_ZOOM + camX, y: (my - RH / 2) / RPG_ZOOM + camY };
}
function rpgWorldToScreen(wx, wy, camX, camY) {
  return { x: (wx - camX) * RPG_ZOOM + RW / 2, y: (wy - camY) * RPG_ZOOM + RH / 2 };
}

function isoRx(r) { return r * Math.SQRT2 * (TW / 2); }    // радиус круга r тайлов по экрану X
function isoRy(r) { return r * Math.SQRT2 * (TH / 2); }    // ... и по экрану Y (эллипс 2:1)

// ---- Список отрисовки на кадр: переиспользуемые буферы (ноль аллокаций на объекты каждый кадр) ----
// Элементы объектов — ссылки из пространственного индекса (mapObjGrid), герои/монстры — из пула.
const rpgDrawBuf = [];
const rpgPoolArr = [];
let rpgPoolN = 0;
function rpgPoolItem() {
  let it = rpgPoolArr[rpgPoolN];
  if (!it) it = rpgPoolArr[rpgPoolN] = { type: '', y: 0, lay: 2, z: 0, o: null, def: null, h: null, m: null, sx: 0, sy: 0 };
  rpgPoolN++;
  return it;
}
// ---- Тени: кэшированные эллипс-текстуры (drawImage вместо path+ellipse+fill каждый кадр) ----
const rpgShadowCache = {};
function rpgShadowImg(alpha) {
  let c = rpgShadowCache[alpha];
  if (!c) {
    c = rpgShadowCache[alpha] = document.createElement('canvas');
    c.width = 128; c.height = 64;
    const g = c.getContext('2d');
    g.fillStyle = 'rgba(0,0,0,' + alpha + ')';
    g.beginPath(); g.ellipse(64, 32, 64, 32, 0, 0, Math.PI * 2); g.fill();
  }
  return c;
}
// ---- Спрайт сущности с тенью: кадр анимации, отражение, «вспышка» при попадании.
// Размер кадра — спрайт модели × «РАЗМЕР» (size): модель любой сетки растёт/уменьшается целиком,
// а тень, низ спрайта и все полосы/кольца вокруг считаются от фактической высоты.
// dir — ракурс модели ('down'|'up'|'left'|'right'): у моделей с 4 ракурсами (warrior_hd) берётся кадр
// этого направления и не отражается, если нужный бок у модели есть (см. rpgFrame/rpgDirFlip в core.js).
function drawSpriteEnt(def, anim, t, sx, sy, flip, flash, dir) {
  const m = rpgModelOf(def) || def;
  const f = rpgFrame(m, anim, t, dir);
  const k = m.size || 1;
  const w = f.w * k, h = f.h * k;
  const sw = Math.max(9, w * 0.3), sh = Math.max(4, w * 0.13);
  ctx.drawImage(rpgShadowImg(0.38), Math.round(sx - sw), Math.round(sy + 2 - sh), Math.round(sw * 2), Math.round(sh * 2));
  const img = flash ? f.flash : (rpgDirFlip(m, anim, dir, flip) ? f.flipped : f.normal);
  const off = Math.max(1, Math.round(6 * h / 72));   // низ спрайта чуть ниже опорной точки (эталон 72 px -> 6)
  ctx.drawImage(img, Math.round(sx - w / 2), Math.round(sy - h + off), Math.round(w), Math.round(h));
}

// ---- Земля: кэш карты ЧАНКАМИ (рисуются только видимые куски; карта может быть большой) ----
function drawTerrain(map, vx, vy) {
  if (typeof vx !== 'number') {           // совместимость: без центра вида рисуем чанками вокруг (0,0)
    vx = 0; vy = 0;
  }
  drawTerrainChunks(map, vx, vy);
}

// ---- Объекты: геометрия и отрисовка (общая для боя, редактора уровней и редактора зданий) ----
// Стена/колонна стоит на ромбе тайла (низ спрайта — нижний угол ромба, artOx/artOy — сдвиг в px арта);
// КРЫША — двускатная (как у хижины): плита-скат на высоте стен по o.h (1..4 → 44/88/132/176 px);
// свес (самый нижний ряд ската) ложится на верх стен, а ряд, отстоящий от конька на d рядов, поднимается
// на (peak - d) * roofSlope (mapRoofSlope / mapRoofPeak) — скаты спускаются от конька к свесу;
// у варианта «свес» (eave) фартук свисает ниже плоскости ската на лишнюю высоту арта (hang);
// ДЕКОР — на передней грани стены: плоский спрайт наклоняется по изометрии грани (shear 2:1).
// Ковёр/кувшинки (def.oy) — привязка низа спрайта к нижнему углу ромба тайла.
const ROOF_SLOPE = 14;                         // px на ряд спуска от конька (по умолчанию; у материала свой — def.roofSlope)
function propGeom(o, def, md, f, sx, sy, map) {
  const sc = (md.scale || RPG_PIX) * rpgKindMul(md);
  const ax = (def.artOx || 0) * sc, ay = (def.artOy || 0) * sc;
  if (def.decor) {
    // декор висит на стене: чем выше стена в этой клетке (o.h стены 1..4), тем выше поднят (уровень 1 → up)
    let lvl = propLvl(o);
    const mp = map || (typeof rg !== 'undefined' && rg ? rg.map : null);
    if (mp) {
      const cell = mapCellObjs(mp, o.x, o.y) || [];
      for (let i = 0; i < cell.length; i++) {
        const q = cell[i], qd = RPG_PROPS[q.k];
        if (q !== o && qd && qd.wall) { lvl = Math.max(lvl, propLvl(q)); break; }
      }
    }
    const up = (def.up || 0) + (lvl - 1) * 26;
    const by = sy + TH / 2 - up - f.h, face = (def.face === 1 || o.f === 1) ? 1 : -1;
    return { x: sx, y: by, shear: face, f: f,
      rect: { l: sx - f.w, t: by - f.w * 0.5, r: sx + f.w, b: sy + TH / 2 - up } };
  }
  if (def.wall || def.roof) {
    let lift = def.roof ? (propWallH(o) - (def.roofThk || 0)) * 2 : 0;
    let hang = 0;                                // у свеса (eave) фартук свисает ниже плоскости ската
    if (def.roof) {
      const mp = map || (typeof rg !== 'undefined' && rg ? rg.map : null);
      const tj = Math.round(o.y), ti = Math.round(o.x);
      if (mp && ti >= 0 && tj >= 0 && ti < mp.w && tj < mp.h) {
        const dd = mapRoofSlopeAt(mp, ti, tj);                 // скат клетки (0 — конёк, -1 — не крыша)
        const pk = mapRoofPeakAt(mp, ti, tj) || dd;            // макс. скат группы: свес на верху стен, конёк выше
        if (dd >= 0 && pk > dd) lift += (pk - dd) * (def.roofSlope || ROOF_SLOPE);
      }
      const baseH = (23 + (def.roofThk || 0)) * sc;            // высота арта без фартука свеса
      if (f.h > baseH) hang = f.h - baseH;
    }
    const x = Math.round(sx - f.w / 2 + ax), y = Math.round(sy + TH / 2 - f.h + ay - lift + hang);
    return { x: x, y: y, f: f, rect: { l: x, t: y, r: x + f.w, b: y + f.h } };
  }
  const off = def.oy != null ? def.oy : 6 * rpgKindMul(def);
  const x = Math.round(sx - f.w / 2 + ax), y = Math.round(sy - f.h + off + ay);
  return { x: x, y: y, f: f, rect: { l: x, t: y, r: x + f.w, b: y + f.h } };
}
function drawPropGeom(g) {
  if (!g.shear) { ctx.drawImage(g.f.normal, g.x, g.y); return; }
  ctx.save();
  ctx.transform(g.shear === 1 ? -1 : 1, -0.5, 0, 1, g.x, g.y);      // наклон по грани стены (изометрия 2:1)
  ctx.drawImage(g.shear === 1 ? g.f.flipped : g.f.normal, 0, 0);
  ctx.restore();
}
// Тень под блоком-стеной (мягкое пятно на ромбе тайла) — кэш-текстура, один блит
function drawPropShadow(g) {
  const rx = g.f.w * 0.42, ry = 10;
  ctx.drawImage(rpgShadowImg(0.26), Math.round(g.x + g.f.w / 2 - rx), Math.round(g.y + g.f.h - TH / 2 + 2 - ry),
    Math.round(rx * 2), Math.round(ry * 2));
}
// Область вокруг героя: высокие объекты ВПЕРЕДИ (стены, дома, деревья) становятся полупрозрачными,
// чтобы герой не терялся за ними (как в Diablo/CRPG: «cutout» вокруг персонажа).
// Радиус расширен в 1.5 раза (было 164 → 246): в здании видно больше помещения.
const OCCL_R = 246;
const OCCL_R_IN = 150;                         // «внутри здания»: стены рядом становятся ещё прозрачнее (видно, что внутри)
function occAlphaRect(rc, hx, hy) {
  const cx = clamp(hx, rc.l, rc.r), cy = clamp(hy, rc.t, rc.b);
  const d = Math.hypot(hx - cx, hy - cy);
  if (d >= OCCL_R) return 1;
  return 0.22 + 0.78 * (d / OCCL_R);
}
// Все объекты карты в мировых координатах (редакторы уровней и зданий рисуют так же, как бой).
// vx,vy — центр вида: объекты берутся из пространственного индекса (вне кадра не считаются и не рисуются).
function drawMapObjects(map, t, vx, vy) {
  const list = rpgDrawBuf;
  let n = 0;
  if (typeof vx === 'number') {
    n = mapQueryObjs(map, vx, vy, 260, 320, 460, list);
  } else if (map.chunked) {                                 // v3-карта: объекты — по чанкам вокруг центра (0,0)
    n = mapQueryObjs(map, 0, 0, 260, 320, 460, list);
  } else {
    const g = mapObjGrid(map);
    if (g) for (let i = 0; i < g.cells.length; i++) {
      const cell = g.cells[i];
      if (!cell) continue;
      for (let k = 0; k < cell.length; k++) if (!cell[k].o.dead) list[n++] = cell[k];
    }
  }
  list.length = n;
  list.sort(rpgObjCmp);
  const hvw = RW / (2 * RPG_ZOOM), hvh = RH / (2 * RPG_ZOOM);
  const inView = typeof vx === 'number';
  for (let i = 0; i < n; i++) {
    const it = list[i], o = it.o, def = it.def;
    const md = RPG_MODELS[propModelId(map, o) || def.model];
    if (!md) continue;
    const f = rpgFrame(md, def.anim || 'idle', t);
    const g = propGeom(o, def, md, f, it.sx, it.sy, map);
    if (inView && (g.rect.r < vx - hvw || g.rect.l > vx + hvw || g.rect.b < vy - hvh || g.rect.t > vy + hvh)) continue;
    if (def.wall) drawPropShadow(g);
    drawPropGeom(g);
  }
}

// ---- Светящаяся точка/след снаряда ----
function drawProjectiles() {
  for (let i = 0; i < rg.proj.length; i++) {
    const p = rg.proj[i];
    const def = PROJ_DEF[p.kind] || PROJ_DEF.arrow;
    const sx = entSX(p), sy = entSY(p) - 26;
    const sz = def.size * 2;                         // снаряды крупнее вместе с героями
    if (def.len > 0) {
      const l = Math.hypot(p.vx, p.vy) || 1;
      const ex = entSX({ x: p.x - p.vx / l * def.len, y: p.y - p.vy / l * def.len });
      const ey = entSY({ x: p.x - p.vx / l * def.len, y: p.y - p.vy / l * def.len }) - 26;
      ctx.strokeStyle = def.trail;
      ctx.lineWidth = sz + 2;
      ctx.beginPath(); ctx.moveTo(ex, ey); ctx.lineTo(sx, sy); ctx.stroke();
      ctx.strokeStyle = def.col;
      ctx.lineWidth = sz - 1;
      ctx.beginPath(); ctx.moveTo(ex, ey); ctx.lineTo(sx, sy); ctx.stroke();
    } else {
      ctx.fillStyle = def.trail;
      ctx.globalAlpha = 0.5;
      ctx.beginPath(); ctx.arc(sx, sy, sz * 0.9, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
      ctx.fillStyle = def.col;
      ctx.beginPath(); ctx.arc(sx, sy, sz * 0.55, 0, Math.PI * 2); ctx.fill();
    }
  }
}

// ---- Эффекты: телеграфы, круги, взрывы, дуги, лечение ----
function drawFx() {
  for (let i = 0; i < rg.fx.length; i++) {
    const f = rg.fx[i];
    const k = Math.min(1, f.t / f.dur);
    const sx = entSX(f), sy = entSY(f);
    if (f.kind === 'tele') {
      ctx.globalAlpha = 0.25 + 0.25 * k;
      ctx.fillStyle = f.col;
      ctx.beginPath(); ctx.ellipse(sx, sy, isoRx(f.r), isoRy(f.r), 0, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 0.9;
      ctx.strokeStyle = f.col; ctx.lineWidth = 6;
      ctx.beginPath(); ctx.ellipse(sx, sy, isoRx(f.r) * (0.4 + 0.6 * k), isoRy(f.r) * (0.4 + 0.6 * k), 0, 0, Math.PI * 2); ctx.stroke();
      ctx.globalAlpha = 1;
    } else if (f.kind === 'ring' || f.kind === 'heal') {
      ctx.globalAlpha = 1 - k;
      ctx.strokeStyle = f.col; ctx.lineWidth = 8;
      ctx.beginPath(); ctx.ellipse(sx, sy, isoRx(f.r) * (0.35 + 0.65 * k), isoRy(f.r) * (0.35 + 0.65 * k), 0, 0, Math.PI * 2); ctx.stroke();
      ctx.globalAlpha = 1;
    } else if (f.kind === 'boom') {
      ctx.globalAlpha = (1 - k) * 0.8;
      ctx.fillStyle = f.col;
      ctx.beginPath(); ctx.ellipse(sx, sy, isoRx(f.r) * (0.35 + 0.75 * k), isoRy(f.r) * (0.35 + 0.75 * k), 0, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
    } else if (f.kind === 'arc') {
      // дуга удара в направлении взгляда героя (ang — угол в осях тайлов, span — ширина сектора)
      ctx.globalAlpha = (1 - k) * 0.85;
      ctx.strokeStyle = f.col; ctx.lineWidth = 10;
      ctx.lineCap = 'round';
      if (typeof f.ang === 'number') {
        const span = f.span || 1.15;
        ctx.beginPath();
        for (let i = 0; i <= 12; i++) {
          const a = f.ang - span / 2 + span * i / 12;
          const tx = f.x + Math.cos(a) * f.r, ty = f.y + Math.sin(a) * f.r;
          const px = (tx - ty) * (TW / 2), py = (tx + ty) * (TH / 2) + TH / 2;
          if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.stroke();
      } else {
        ctx.beginPath(); ctx.ellipse(sx, sy, isoRx(f.r), isoRy(f.r), 0, -0.9, 0.9); ctx.stroke();
      }
      ctx.lineCap = 'butt';
      ctx.globalAlpha = 1;
    }
  }
}

// ---- Всплывающие числа (урон, золото, лечение) ----
function drawFloats() {
  for (let i = 0; i < rg.floats.length; i++) {
    const f = rg.floats[i];
    const sx = entSX(f) + f.ox * 2, sy = entSY(f) - (f.head || 52) - f.t * 68;
    ctx.globalAlpha = Math.max(0, 1 - (f.t / f.dur) * (f.t / f.dur));
    text(f.txt, sx, sy, 24, f.col, 'center');
    ctx.globalAlpha = 1;
  }
}

// ---- Полосы HP над монстрами/героями ----
function drawHpBar(m) {
  if (m.hp >= m.maxHp && !m.aggro) return;
  const sx = entSX(m), sy = entSY(m), w = m.boss ? 152 : Math.min(92, 40 + m.maxHp * 0.24), h = m.boss ? 12 : 8;
  const b = rpgSprBox(m.def);                              // полоса — над фактической макушкой спрайта
  const y = sy - (b.h + (m.boss ? 40 : 24));
  const k = Math.max(0, Math.min(1, m.hp / m.maxHp));
  ctx.fillStyle = 'rgba(6,10,14,0.85)';
  ctx.fillRect(sx - w / 2 - 2, y - 2, w + 4, h + 4);
  ctx.fillStyle = '#3a2530';
  ctx.fillRect(sx - w / 2, y, w, h);
  ctx.fillStyle = m.boss ? '#e0483a' : (k > 0.5 ? '#c8483a' : '#e8a03a');
  ctx.fillRect(sx - w / 2, y, w * k, h);
}

// ---- Тень/кольцо под ведомым героем ----
function drawLeadRing(h) {
  const sx = entSX(h), sy = entSY(h);
  const b = rpgSprBox(h.def);                              // кольцо — по фактическому росту героя
  ctx.strokeStyle = h.dead ? '#7a3030' : '#ffd24a';
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.ellipse(sx, sy + 3, Math.max(14, b.h * 0.55), Math.max(7, b.h * 0.25), 0, 0, Math.PI * 2); ctx.stroke();
}

// ---- Виньетка (тёмные края — настроение Diablo): считается один раз в offscreen-canvas, в кадре один блит ----
let rpgVig = null;
function drawVignette() {
  if (!rpgVig || rpgVig.width !== RW || rpgVig.height !== RH) {
    const c = document.createElement('canvas');
    c.width = RW; c.height = RH;
    const g = c.getContext('2d');
    const cr = Math.hypot(RW, RH) / 2;             // радиус до угла кадра — на любом экране края темнеют ровно
    const grad = g.createRadialGradient(RW / 2, RH / 2, cr * 0.36, RW / 2, RH / 2, cr * 0.98);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, 'rgba(0,0,0,0.62)');
    g.fillStyle = grad;
    g.fillRect(0, 0, RW, RH);
    rpgVig = c;
  }
  ctx.drawImage(rpgVig, 0, 0);
}
function rpgHpColor(r) { return r > 0.5 ? '#4fd457' : r > 0.25 ? '#e8c341' : '#e05252'; }

// ---- Камера: плавно едет за ведомым героем (изометрия, без вращения) ----
function camUpdate(dt) {
  const lead = rg.heroes[rg.leader] || rg.heroes[0];
  if (!lead) return;
  const tx = entSX(lead), ty = entSY(lead) - Math.round(rpgSprBox(lead.def).h * 0.44);   // центр роста героя
  if (!rg.cam.init) { rg.cam.x = tx; rg.cam.y = ty; rg.cam.init = true; return; }
  const k = Math.min(1, dt * 6.5);
  rg.cam.x += (tx - rg.cam.x) * k;
  rg.cam.y += (ty - rg.cam.y) * k;
}

// ---- Индикатор прицела: куда смотрит ведомый герой (курсор мыши / джойстик прицела) ----
function drawAimIndicator(lead) {
  if (!lead || lead.dead || rg.menu) return;
  if (typeof aimDir !== 'function') return;
  const aim = aimDir(lead);
  if (!aim) return;
  const c = lead.def, basic = c.basic;
  if (!basic) return;
  const range = basic.range || c.range;
  const ang = Math.atan2(aim.y, aim.x);
  const toS = function (tx, ty) { return { x: (tx - ty) * (TW / 2), y: (tx + ty) * (TH / 2) + TH / 2 }; };
  if (basic.kind === 'melee' || basic.kind === 'cleave') {
    const span = basic.arc || 1.15;
    ctx.beginPath();
    const p0 = toS(lead.x, lead.y);
    ctx.moveTo(p0.x, p0.y);
    for (let i = 0; i <= 12; i++) {
      const a = ang - span / 2 + span * i / 12;
      const p = toS(lead.x + Math.cos(a) * range, lead.y + Math.sin(a) * range);
      ctx.lineTo(p.x, p.y);
    }
    ctx.closePath();
    ctx.fillStyle = 'rgba(255,230,106,0.12)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,230,106,0.46)';
    ctx.lineWidth = 4;
    ctx.stroke();
  } else {
    const p0 = toS(lead.x, lead.y), p1 = toS(lead.x + aim.x * range, lead.y + aim.y * range);
    ctx.strokeStyle = 'rgba(255,230,106,0.40)';
    ctx.lineWidth = 4;
    if (ctx.setLineDash) ctx.setLineDash([14, 12]);
    ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.stroke();
    if (ctx.setLineDash) ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(255,230,106,0.5)';
    ctx.beginPath(); ctx.arc(p1.x, p1.y, 9, 0, Math.PI * 2); ctx.fill();
  }
}

// ---- Переход на следующую карту (лодка / скальный проход): пульсирующее кольцо-указатель и подсказка F ----
function drawExitMarker(lead) {
  const o = rg.exit;
  if (!o) return;
  const sx = entSX(o), sy = entSY(o);
  const k = 0.5 + 0.5 * Math.sin(rg.t * 4);
  ctx.strokeStyle = 'rgba(255,220,106,' + (0.3 + 0.45 * k) + ')';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.ellipse(sx, sy + 4, 58 + k * 12, 26 + k * 6, 0, 0, Math.PI * 2);
  ctx.stroke();
  if (lead && Math.hypot(lead.x - o.x, lead.y - o.y) < 3.4) {
    text('F — ПЕРЕЙТИ ДАЛЬШЕ', sx, sy - 118, 22, '#ffe66a', 'center');
  }
}

// ---- Кадр боя: земля → объекты и сущности по глубине и слою → снаряды → эффекты → цифры → HUD ----
// Мир рисуется с отдалением RPG_ZOOM (в половину пикселя): герои/монстры крупные, стены и тайлы «тоньше».
function renderPlay(dt) {
  const map = rg.map;
  ctx.fillStyle = '#070a0d';
  ctx.fillRect(0, 0, RW, RH);
  if (!map) return;
  { const ct = isoToTile(rg.cam.x, rg.cam.y); mapEnsureAround(map, ct.x, ct.y); }   // v3: окно 3x3 чанка + LRU
  camUpdate(dt);
  let shx = 0, shy = 0;
  if (rg.shake > 0) { shx = (Math.random() - 0.5) * 14 * rg.shake; shy = (Math.random() - 0.5) * 14 * rg.shake; }
  const Z = RPG_ZOOM;
  ctx.save();
  ctx.translate(Math.round(RW / 2 + shx), Math.round(RH / 2 + shy));
  ctx.scale(Z, Z);
  ctx.translate(-rg.cam.x, -rg.cam.y);
  drawTerrain(map, rg.cam.x, rg.cam.y);
  const hvw = RW / (2 * Z), hvh = RH / (2 * Z);
  const vx0 = rg.cam.x - hvw - 220, vx1 = rg.cam.x + hvw + 220;
  const vy0 = rg.cam.y - hvh - 260, vy1 = rg.cam.y + hvh + 380;   // высокие деревья/стены видны и снизу
  const vx0v = rg.cam.x - hvw, vx1v = rg.cam.x + hvw, vy0v = rg.cam.y - hvh, vy1v = rg.cam.y + hvh;   // сам кадр (без полей)
  // объекты — выборка из пространственного индекса (только видимые клетки) в переиспользуемый буфер:
  // без обхода всей карты и без создания объектов на кадр (ноль мусора для сборщика)
  const list = rpgDrawBuf;
  let n = mapQueryObjs(map, rg.cam.x, rg.cam.y, 220, 260, 380, list);
  rpgPoolN = 0;
  for (let i = 0; i < rg.heroes.length; i++) {
    const h = rg.heroes[i];
    const it = rpgPoolItem();
    it.type = 'hero'; it.h = h; it.m = null; it.o = null; it.def = null; it.lay = 2; it.z = 0;
    it.sy = entSY(h); it.y = it.sy; it.sx = entSX(h);
    list[n++] = it;
  }
  for (let i = 0; i < rg.monsters.length; i++) {
    const m = rg.monsters[i];
    if (!m.alive) continue;
    const sx = entSX(m), sy = entSY(m);
    if (sx < vx0 - 140 || sx > vx1 + 140 || sy < vy0 - 140 || sy > vy1 + 140) continue;
    const it = rpgPoolItem();
    it.type = 'mon'; it.h = null; it.m = m; it.o = null; it.def = null; it.lay = 2; it.z = 0;
    it.sx = sx; it.sy = sy; it.y = sy;
    list[n++] = it;
  }
  // слой объекта (1 — задний план, 2 — обычный, 3 — передний) + глубина по Y, затем стена/декор/крыша
  list.length = n;
  list.sort(rpgObjCmp);
  const lead = rg.heroes[rg.leader] || rg.heroes[0];
  let leadSX = 0, leadSY = 0, hidRoofG = 0;
  const leadMidY = lead ? Math.round(rpgSprBox(lead.def).h * 0.5) : 36;   // середина роста ведомого (окклюзия)
  if (lead) { leadSX = entSX(lead); leadSY = entSY(lead); }
  if (lead) {
    // герой ВНУТРИ здания (стоит на клетке под крышей) → крыша всего этого здания исчезает, видно помещение
    const ltx = Math.round(lead.x), lty = Math.round(lead.y);
    if (mapIn(map, ltx, lty)) hidRoofG = mapRoofGroupAt(map, ltx, lty) || 0;
  }
  for (let i = 0; i < list.length; i++) {
    const it = list[i];
    if (it.type === 'prop') {
      const mid = propModelId(map, it.o) || it.def.model;
      const md = RPG_MODELS[mid];
      if (!md) continue;
      if (it.def.roof && hidRoofG) {                              // крыша здания, внутри которого герой, не рисуется
        if (mapRoofGroupAt(map, Math.round(it.o.x), Math.round(it.o.y)) === hidRoofG) continue;
      }
      const f = rpgFrame(md, it.def.anim || 'idle', rg.t);
      const g = propGeom(it.o, it.def, md, f, it.sx, it.sy, map);
      // спрайт целиком за пределами кадра — не рисуем (меньше блитов для GPU)
      if (g.rect.r < vx0v || g.rect.l > vx1v || g.rect.b < vy0v || g.rect.t > vy1v) continue;
      let alpha = 1;
      if (lead && it.def.tall && it.sy > leadSY - 6) {
        alpha = occAlphaRect(g.rect, leadSX, leadSY - leadMidY);
        if (hidRoofG && alpha > 0.1) {                            // внутри здания стены-перекрытия почти прозрачны
          const hx = clamp(leadSX, g.rect.l, g.rect.r), hy = clamp(leadSY - leadMidY, g.rect.t, g.rect.b);
          if (Math.hypot(leadSX - hx, leadSY - leadMidY - hy) < OCCL_R_IN) alpha = Math.min(alpha, 0.12);
        }
      }
      if (alpha < 1) ctx.globalAlpha = alpha;
      if (it.def.wall) drawPropShadow(g);
      drawPropGeom(g);
      if (alpha < 1) ctx.globalAlpha = 1;
    } else if (it.type === 'hero') {
      const h = it.h;
      const hd = rpgDirOfVec(h.faceX, h.faceY);               // ракурс: вниз — лицом к нам, вверх — спиной, вбок — профиль
      if (h === lead) drawLeadRing(h);
      if (h.dead) {
        ctx.globalAlpha = 0.45;
        drawSpriteEnt(h.def, 'idle', 0, it.sx, it.sy, h.flip, true, hd);
        ctx.globalAlpha = 1;
      } else {
        drawSpriteEnt(h.def, h.anim || 'idle', h.animT, it.sx, it.sy, h.flip, h.hitFlash > 0, hd);
      }
    } else {
      const m = it.m;
      const md = RPG_MODELS[m.def.model];
      if (md) drawSpriteEnt(md, m.anim || 'idle', m.animT, it.sx, it.sy, m.flip, m.hitFlash > 0, rpgDirOfVec(m.faceX, m.faceY));
      if (m.boss && m.phase === 2) {
        const bb = rpgSprBox(m.def);
        ctx.strokeStyle = 'rgba(255,64,48,0.7)';
        ctx.lineWidth = 6;
        ctx.beginPath(); ctx.ellipse(it.sx, it.sy + 3, bb.h * 0.42, bb.h * 0.18, 0, 0, Math.PI * 2); ctx.stroke();
      }
      drawHpBar(m);
    }
  }
  drawAimIndicator(lead);
  drawProjectiles();
  drawFx();
  drawFloats();
  drawExitMarker(lead);
  ctx.restore();
  drawVignette();
  drawHud();
}


// ---- HUD: отряд, полоса босса, квест, умения, ресурсы, подсказки, миникарта ----
function drawHud() {
  const lead = rg.heroes[rg.leader] || rg.heroes[0];
  if (!lead) return;
  for (let i = 0; i < rg.heroes.length; i++) {         // отряд (слева сверху)
    const h = rg.heroes[i];
    const x = 12, y = 10 + i * 54, sel = i === rg.leader;
    ctx.fillStyle = sel ? 'rgba(35,48,63,0.92)' : 'rgba(13,20,30,0.86)';
    ctx.fillRect(x, y, 236, 48);
    ctx.strokeStyle = sel ? '#ffd24a' : '#22303f';
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 1, y + 1, 234, 46);
    const f = rpgFrame(h.def, 'idle', rg.t);
    const fk = rpgSizeK(h.def), fw = f.w * fk, fh = f.h * fk;
    const fs = Math.min(26 / fw, 36 / fh);                  // портрет отряда: пропорции спрайта с учётом размера
    ctx.drawImage(f.normal, Math.round(x + 6 + (26 - fw * fs) / 2), Math.round(y + 5 + (36 - fh * fs)), Math.round(fw * fs), Math.round(fh * fs));
    text(h.name.slice(0, 7) + ' ' + h.level, x + 38, y + 4, 10, sel ? '#ffe66a' : '#c8d4e2');
    drawBar(x + 44, y + 22, 128, 8, h.hp / h.maxHp, rpgHpColor(h.hp / h.maxHp));
    drawBar(x + 44, y + 38, 128, 5, h.mp / h.maxMp, '#5a9ae0');
    if (h.points > 0) text('+' + h.points + ' ОЧК', x + 176, y + 6, 9, '#8fe6a0');
    if (h.dead) text('ПАЛ ' + Math.ceil(h.downT) + 'с', x + 176, y + 6, 9, '#ff6a5a');
  }
  const b = rg.boss;                                   // полоса босса (сверху по центру)
  if (b && b.alive) {
    text(b.def.name, RW / 2, 10, 13, '#ffd8c8', 'center');
    drawBar(RW / 2 - 160, 30, 320, 12, b.hp / b.maxHp, b.phase === 2 ? '#ff5030' : '#c8483a');
    ctx.fillStyle = '#ffe66a';
    ctx.fillRect(RW / 2 - 1, 30, 2, 12);               // засечка фазы (50%)
  }
  ctx.fillStyle = 'rgba(13,20,30,0.86)';               // квест (справа сверху)
  ctx.fillRect(RW - 236, 10, 226, 52);
  const qp = questProgress();
  if (qp) {
    text('КВЕСТ: ' + qp.q.title, RW - 230, 15, 9, '#ffe66a');
    text(qp.q.desc.slice(0, 36), RW - 230, 29, 9, '#c8d4e2');
    text(qp.cur + ' / ' + qp.need, RW - 230, 43, 10, '#8fe6a0');
  } else {
    text('ВСЕ КВЕСТЫ ВЫПОЛНЕНЫ', RW - 230, 26, 10, '#8fe6a0');
  }
  if (rg.msgT > 0 && rg.msg) text(rg.msg, RW / 2, 62, 14, '#ffe66a', 'center');
  if (typeof net !== 'undefined' && net.on) {          // сетевая игра: транспорт и пинг
    const nt = 'СЕТЬ: ' + (net.relay ? 'РЕЛЕЙ' : 'P2P') + ' · PING ' + net.rtt + ' МС · ' +
      (net.role === 'host' ? 'ХОСТ (' + net.roster.length + ' ИГР.)' : 'КЛИЕНТ');
    text(nt, RW - 230, 66, 8, '#7fd4ff');
  }
  // умения (снизу по центру): ИЗУЧЕННЫЕ абилки героя (Q/E/R) с рангами и перезарядкой
  const slots = [];
  for (let i = 0; i < ABIL_SLOTS.length; i++) {
    const sk = heroSkill(lead, ABIL_SLOTS[i]);
    if (sk) slots.push({ k: ABIL_SLOTS[i], sk: sk, key: ABIL_KEYS[ABIL_SLOTS[i]], rank: (lead.skills[i] || {}).rank || 1 });
  }
  const sw = 114, gap = 8, totalW = slots.length * sw + Math.max(0, slots.length - 1) * gap;
  for (let i = 0; i < slots.length; i++) {
    const s = slots[i], sk = s.sk;
    const bx = RW / 2 - totalW / 2 + i * (sw + gap), by = RH - 52;
    ctx.fillStyle = 'rgba(13,20,30,0.88)';
    ctx.fillRect(bx, by, sw, 42);
    ctx.strokeStyle = lead.cd[s.k] > 0 ? '#3a4a5c' : (lead.mp < (sk.mp || 0) ? '#6a3a3a' : '#7fa8d8');
    ctx.lineWidth = 2;
    ctx.strokeRect(bx + 1, by + 1, sw - 2, 40);
    text('[' + s.key + '] ' + sk.name.slice(0, 11) + (s.rank > 1 ? ' ' + s.rank : ''), bx + 6, by + 5, 9, '#e6eef8');
    text(sk.mp ? ('МАНА ' + sk.mp) : 'ГОТОВО', bx + 6, by + 26, 9, sk.mp ? '#7fb0e0' : '#8fe6a0');
    if (lead.cd[s.k] > 0) {
      const ratio = Math.max(0, Math.min(1, lead.cd[s.k] / (sk.cd || 1)));
      ctx.fillStyle = 'rgba(6,10,14,0.7)';
      ctx.fillRect(bx + 2, by + 2, sw - 4, Math.round(38 * ratio));
      text(lead.cd[s.k].toFixed(1), bx + sw - 28, by + 14, 11, '#ffe66a');
    }
  }
  if (lead.abilPts > 0) {                              // есть неиспользованный выбор умения (каждые 3 уровня)
    uiBtn(RW / 2 - 118, RH - 78, 236, 22, 'ВЫБРАТЬ УМЕНИЕ (+' + lead.abilPts + ') [T]', 'openAbil', null, { size: 9 });
  }
  text('ЗОЛОТО ' + rg.loot.gold, 14, RH - 22, 11, '#ffd24a');
  let mx = 112;
  for (const k in MATERIALS) {
    const n = rg.loot.mats[k] || 0;
    if (!n) continue;
    text(MATERIALS[k].name.slice(0, 5) + ' ' + n, mx, RH - 22, 10, MATERIALS[k].col);
    mx += 74;
  }
  if (rg.touch.on) {
    text('ЛЕВЫЙ ДЖОЙСТИК — БЕГ · КРУГ ВОКРУГ: Q/E/R — УМЕНИЯ, УД — УДАР, F — ДЕЙСТВИЕ, СМ — СМЕНА, УМ — УМЕНИЯ-ПАНЕЛЬ, II — МЕНЮ · ПРАВЫЙ — ПРИЦЕЛ/АТАКА',
      14, RH - 38, 8, '#7f95ae');
  } else {
    text('WASD — идти · ПРОБЕЛ — атака · Q/E/R — умения · ЛКМ/ПКМ — в паузе («МЫШЬ») · F — действие · C — герой · V — кузница · Esc — пауза',
      14, RH - 38, 8, '#7f95ae');
  }
  if (rg.map) {                                        // миникарта (снизу справа; на сенсоре — выше, чтобы не мешать джойстику)
    const mm = mapMiniCanvas(rg.map);
    const bx = RW - 104, by = rg.touch.on ? 70 : RH - 104;
    ctx.fillStyle = 'rgba(6,10,14,0.9)';
    ctx.fillRect(bx - 4, by - 4, 96, 96);
    ctx.drawImage(mm, bx, by, 88, 88);
    ctx.strokeStyle = '#22303f'; ctx.lineWidth = 2; ctx.strokeRect(bx - 4, by - 4, 96, 96);
    const sxk = 88 / rg.map.w, syk = 88 / rg.map.h;
    let mcol = '';                                       // цвет точек монстров меняем только при смене (а не 176 раз за кадр)
    for (let i = 0; i < rg.monsters.length; i++) {
      const m = rg.monsters[i];
      if (!m.alive) continue;
      const col = m.boss ? '#ff4030' : '#e06050';
      if (col !== mcol) { ctx.fillStyle = col; mcol = col; }
      const s = m.boss ? 4 : 2;
      ctx.fillRect(bx + m.x * sxk - s / 2, by + m.y * syk - s / 2, s, s);
    }
    for (let i = 0; i < rg.heroes.length; i++) {
      const h = rg.heroes[i];
      if (h.dead) continue;
      ctx.fillStyle = i === rg.leader ? '#ffd24a' : '#8fe6a0';
      ctx.fillRect(bx + h.x * sxk - 1.5, by + h.y * syk - 1.5, 3, 3);
    }
  }
}

