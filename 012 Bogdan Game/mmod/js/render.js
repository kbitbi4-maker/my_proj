/* ===================== MMO-КЛИЕНТ: ОТРИСОВКА МИРА (mmod/js/render.js) ===================== */
// Рисует тем же движком, что «Ролевая»: земля — drawTerrain (канвы чанков 16×16 по принятым чанкам 0x15),
// объекты — из пространственного индекса (mapQueryObjs) с их геометрией (propGeom/drawPropGeom), сущности
// шарда (герои и монстры) — спрайтами «Ролевой» (drawSpriteEnt) в общем списке глубины (слой, Y, z):
// вспышка при попадании, кадр удара, кольцо под своей целью, полосы HP, кольцо ведомого. Эффекты и цифры
// урона — из событий 0x14 (mmo.fx/mmo.floats). Крыша здания, внутри которого герой, скрывается (как renderPlay).
// После мира — HUD и панели (mmod/js/ui.js) и сенсорные контролы (mmod/js/touch.js).
const MMO_CAM_LIFT = 26;               // камера смотрит чуть выше ног героя (виден рост)

function mmoCamUpdate(dt) {
  const s = mmo.self;
  if (!s.ready) return;
  const tx = entSX(s), ty = entSY(s) - MMO_CAM_LIFT;
  if (!mmo.camSet) { mmo.camX = tx; mmo.camY = ty; mmo.camSet = true; return; }
  const k = 1 - Math.exp(-dt * 9);
  mmo.camX += (tx - mmo.camX) * k; mmo.camY += (ty - mmo.camY) * k;
}
// Кольцо под своим героем (как drawLeadRing в rpg/js/render.js)
function mmoLeadRing(sx, sy, def) {
  const b = rpgSprBox(def);
  ctx.strokeStyle = '#ffd24a';
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.ellipse(sx, sy + 3, Math.max(14, b.h * 0.55), Math.max(7, b.h * 0.25), 0, 0, Math.PI * 2); ctx.stroke();
}
// Кольцо под целью (клик по врагу) — куда бьём
function mmoTargetRing(sx, sy, def) {
  const b = rpgSprBox(def);
  ctx.strokeStyle = '#ff6a5a';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.ellipse(sx, sy + 3, Math.max(14, b.h * 0.55), Math.max(7, b.h * 0.25), 0, 0, Math.PI * 2); ctx.stroke();
}
// Полоса HP над чужой сущностью (hp — проценты 0..100 из пакетов шарда)
function mmoHpBar(sx, sy, def, hp) {
  const b = rpgSprBox(def);
  const w = Math.min(80, 36 + b.h * 0.4), h = 6;
  const y = sy - (b.h + 22), k = Math.max(0, Math.min(1, hp / 100));
  ctx.fillStyle = 'rgba(6,10,14,0.85)';
  ctx.fillRect(sx - w / 2 - 2, y - 2, w + 4, h + 4);
  ctx.fillStyle = '#3a2530';
  ctx.fillRect(sx - w / 2, y, w, h);
  ctx.fillStyle = k > 0.5 ? '#c8483a' : '#e8a03a';
  ctx.fillRect(sx - w / 2, y, w * k, h);
}
// Экран ожидания (подключение / первый спавн и чанки)
function mmoDrawWait() {
  text('ПОДКЛЮЧЕНИЕ К ШАРДУ…', RW / 2, RH / 2 - 34, 14, '#9fb3c8', 'center');
  text(mmo.url || '—', RW / 2, RH / 2 - 10, 10, '#5f7890', 'center');
  text('ждём своего героя и первые чанки мира', RW / 2, RH / 2 + 10, 10, '#5f7890', 'center');
  text('шард поднимается: node server/server.js (карта войны собирается ~1 с)', RW / 2, RH / 2 + 30, 10, '#46586c', 'center');
}
// Задник лобби (панель выбора шарда — HTML поверх канвы)
function mmoDrawTitle() {
  const live = mmo.srvVer || (typeof mmoStoreGet === 'function' ? mmoStoreGet('mmo_srv', '') : '');
  text('MMO: ПРОКЛЯТИЕ БЕЗУМНОГО КОРОЛЯ', RW / 2, 26, 16, '#ffe66a', 'center');
  text('онлайн-мир на шарде Node.js · клиент v' + MMO_VERSION + ' · шард ' + (live || '— (нужен ' + MMOD_VER + ')') +
    (mmo.cls && HERO_CLASSES[mmo.cls] ? ' · ' + HERO_CLASSES[mmo.cls].name : ''), RW / 2, 50, 10, '#7f95ae', 'center');
}
// Эффекты (кольца) и цифры урона — в мировых координатах (transform камеры уже применён)
function mmoDrawFx() {
  for (let i = 0; i < mmo.fx.length; i++) {
    const f = mmo.fx[i], k = Math.min(1, f.t / f.dur), sx = entSX(f), sy = entSY(f);
    ctx.globalAlpha = 1 - k;
    ctx.strokeStyle = f.col || '#ffffff';
    ctx.lineWidth = 8;
    ctx.beginPath(); ctx.ellipse(sx, sy, isoRx(f.r) * (0.35 + 0.65 * k), isoRy(f.r) * (0.35 + 0.65 * k), 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  for (let i = 0; i < mmo.floats.length; i++) {
    const f = mmo.floats[i];
    const sx = entSX(f), sy = entSY(f) - (f.head || 56) - f.t * 60;
    ctx.globalAlpha = Math.max(0, 1 - (f.t / f.dur) * (f.t / f.dur));
    text(f.txt, sx, sy, 24, f.col, 'center');
    ctx.globalAlpha = 1;
  }
}

// Снаряды: шард бьёт мгновенно и снаряды не моделирует — полёт рисует КЛИЕНТ (mmo.shots, см. client.js).
// Вид снаряда — как PROJ_DEF «Ролевой» (стрела/кость — луч с хвостом, шар — свечение с хвостом-дымкой).
const MMO_PROJ = {
  arrow:    { col: '#e8d9a0', trail: '#8a7a4a', len: 0.5, size: 3 },
  bone:     { col: '#e8e8d8', trail: '#9a9c8c', len: 0.36, size: 3 },
  fire:     { col: '#ffb04a', trail: '#e0562a', len: 0, size: 7 },
  fireball: { col: '#ffdd66', trail: '#e0562a', len: 0, size: 10 },
  holy:     { col: '#fff2a8', trail: '#ffd24a', len: 0, size: 7 },
  venom:    { col: '#8ae05a', trail: '#4a8a2a', len: 0, size: 5 },
  dark:     { col: '#b07aff', trail: '#5a2a8a', len: 0, size: 6 }
};
function mmoDrawShots() {
  for (let i = 0; i < mmo.shots.length; i++) {
    const p = mmo.shots[i], def = MMO_PROJ[p.kind] || MMO_PROJ.arrow;
    const k = p.dur > 0 ? Math.min(1, p.t / p.dur) : 1;
    const x = p.x0 + (p.x1 - p.x0) * k, y = p.y0 + (p.y1 - p.y0) * k;
    const dx = p.x1 - p.x0, dy = p.y1 - p.y0, l = Math.hypot(dx, dy) || 1;
    const tail = def.len > 0 ? def.len : 0.55;
    const bx = x - dx / l * tail, by = y - dy / l * tail;
    const sx = (x - y) * 32, sy = (x + y) * 16 + 16 - 26;      // entSX/entSY минус подъём (снаряд на высоте груди)
    const ex = (bx - by) * 32, ey = (bx + by) * 16 + 16 - 26;
    const sz = def.size * 2;
    ctx.strokeStyle = def.trail; ctx.lineWidth = sz + (def.len > 0 ? 2 : 1);
    ctx.beginPath(); ctx.moveTo(ex, ey); ctx.lineTo(sx, sy); ctx.stroke();
    if (def.len > 0) {
      ctx.strokeStyle = def.col; ctx.lineWidth = sz - 1;
      ctx.beginPath(); ctx.moveTo(ex, ey); ctx.lineTo(sx, sy); ctx.stroke();
    } else {
      ctx.fillStyle = def.col;
      ctx.beginPath(); ctx.arc(sx, sy, sz, 0, Math.PI * 2); ctx.fill();
    }
  }
}

// ---- кадр мира: земля + объекты + сущности в одном списке глубины (как renderPlay «Ролевой») ----
function mmoRender(dt) {
  mmo.btns.length = 0;
  ctx.fillStyle = '#070a0d';
  ctx.fillRect(0, 0, RW, RH);
  if (mmo.phase === 'lobby') { mmoDrawTitle(); return; }
  const map = mmo.map, s = mmo.self;
  if (!map || !s.ready) { mmoDrawWait(); return; }
  mmoCamUpdate(dt);
  const ct = isoToTile(mmo.camX, mmo.camY);
  mapEnsureAround(map, ct.x, ct.y);              // окно 3×3 чанка данных + поле крыш
  const Z = RPG_ZOOM, cx = mmo.camX, cy = mmo.camY;
  ctx.save();
  ctx.translate(RW / 2, RH / 2);
  ctx.scale(Z, Z);
  ctx.translate(-cx, -cy);
  drawTerrain(map, cx, cy);
  const hvw = RW / (2 * Z), hvh = RH / (2 * Z);
  const vx0 = cx - hvw - 220, vx1 = cx + hvw + 220, vy0 = cy - hvh - 260, vy1 = cy + hvh + 380;
  const vx0v = cx - hvw, vx1v = cx + hvw, vy0v = cy - hvh, vy1v = cy + hvh;
  const list = rpgDrawBuf;
  let n = mapQueryObjs(map, cx, cy, 220, 260, 380, list);
  rpgPoolN = 0;
  for (const e of mmo.ents.values()) {
    const sx = entSX(e), sy = entSY(e);
    if (sx < vx0 - 140 || sx > vx1 + 140 || sy < vy0 - 140 || sy > vy1 + 140) continue;
    const it = rpgPoolItem();
    it.type = 'ent'; it.e = e; it.self = 0; it.o = null; it.def = null; it.h = null; it.m = null;
    it.sx = sx; it.sy = sy; it.y = sy; it.lay = 2; it.z = 0;
    list[n++] = it;
  }
  {                                              // свой герой
    const sx = entSX(s), sy = entSY(s);
    if (!(sx < vx0 - 140 || sx > vx1 + 140 || sy < vy0 - 140 || sy > vy1 + 140)) {
      const it = rpgPoolItem();
      it.type = 'ent'; it.e = s; it.self = 1; it.o = null; it.def = null; it.h = null; it.m = null;
      it.sx = sx; it.sy = sy; it.y = sy; it.lay = 2; it.z = 0;
      list[n++] = it;
    }
  }
  list.length = n;
  list.sort(rpgObjCmp);                          // слой (1..3) → глубина по Y → стена/декор/крыша
  const selfDef = mmoSelfDef();
  const leadSX = entSX(s), leadSY = entSY(s);
  const leadMidY = selfDef ? Math.round(rpgSprBox(selfDef).h * 0.5) : 36;
  let hidRoofG = 0;                              // герой внутри здания — крыша этого здания не рисуется
  const ltx = Math.round(s.x), lty = Math.round(s.y);
  if (mapIn(map, ltx, lty)) hidRoofG = mapRoofGroupAt(map, ltx, lty) || 0;
  const tgtId = mmo.target;
  for (let i = 0; i < list.length; i++) {
    const it = list[i];
    if (it.type === 'prop') {
      const mid = propModelId(map, it.o) || it.def.model;
      const md = RPG_MODELS[mid];
      if (!md) continue;
      if (it.def.roof && hidRoofG) {
        if (mapRoofGroupAt(map, Math.round(it.o.x), Math.round(it.o.y)) === hidRoofG) continue;
      }
      const f = rpgFrame(md, it.def.anim || 'idle', mmo.t);
      const g = propGeom(it.o, it.def, md, f, it.sx, it.sy, map);
      if (g.rect.r < vx0v || g.rect.l > vx1v || g.rect.b < vy0v || g.rect.t > vy1v) continue;
      let alpha = 1;
      if (it.def.tall && it.sy > leadSY - 6) {   // высокое впереди героя — полупрозрачно
        alpha = occAlphaRect(g.rect, leadSX, leadSY - leadMidY);
        if (hidRoofG && alpha > 0.1) {
          const hx = clamp(leadSX, g.rect.l, g.rect.r), hy = clamp(leadSY - leadMidY, g.rect.t, g.rect.b);
          if (Math.hypot(leadSX - hx, leadSY - leadMidY - hy) < OCCL_R_IN) alpha = Math.min(alpha, 0.12);
        }
      }
      if (alpha < 1) ctx.globalAlpha = alpha;
      if (it.def.wall) drawPropShadow(g);
      drawPropGeom(g);
      if (alpha < 1) ctx.globalAlpha = 1;
    } else if (it.type === 'ent') {
      const e = it.e, def = it.self ? selfDef : mmoEntDef(e);
      if (!def) continue;
      if (it.self) mmoLeadRing(it.sx, it.sy, def);
      else if (tgtId && e.id === tgtId) mmoTargetRing(it.sx, it.sy, def);
      const flash = it.self ? s.flash > 0 : e.flash > 0;
      drawSpriteEnt(def, e.anim, e.animT, it.sx, it.sy, e.flip, flash, MMO_DIRS[e.dir | 0] || 'down');
      if (!it.self && e.hp < 100) mmoHpBar(it.sx, it.sy, def, e.hp);
    }
  }
  mmoDrawShots();
  mmoDrawFx();
  ctx.restore();
  drawVignette();
  if (mmo.hurtT > 0) {                           // вспышка урона по своему герою (по краям экрана)
    ctx.fillStyle = 'rgba(200,40,30,' + (0.28 * Math.min(1, mmo.hurtT / 0.34)).toFixed(3) + ')';
    ctx.fillRect(0, 0, RW, 46);
    ctx.fillRect(0, RH - 46, RW, 46);
    ctx.fillRect(0, 46, 34, RH - 92);
    ctx.fillRect(RW - 34, 46, 34, RH - 92);
  }
  mmoDrawHud();
  if (mmo.menu) mmoDrawMenus();
  if (typeof mmoDrawTouchUI === 'function') mmoDrawTouchUI();
}
