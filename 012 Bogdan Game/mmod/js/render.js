/* ===================== MMO-КЛИЕНТ: ОТРИСОВКА МИРА И HUD (mmod/js/render.js) ===================== */
// Рисует тем же движком, что «Ролевая»: земля — drawTerrain (канвы чанков 16×16 по принятым чанкам 0x15),
// объекты — из пространственного индекса (mapQueryObjs) с их геометрией (propGeom/drawPropGeom), сущности
// шарда (герои и монстры) — спрайтами «Ролевой» (drawSpriteEnt) в общем списке глубины (слой, Y, z).
// Свой герой — с кольцом ведомого; крыша здания, внутри которого герой, скрывается (как в renderPlay).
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
  text('MMO: ПРОКЛЯТИЕ БЕЗУМНОГО КОРОЛЯ', RW / 2, 26, 16, '#ffe66a', 'center');
  text('онлайн-мир на шарде Node.js · v' + MMO_VERSION, RW / 2, 50, 10, '#7f95ae', 'center');
}

// ---- кадр мира: земля + объекты + сущности в одном списке глубины (как renderPlay «Ролевой») ----
function mmoRender(dt) {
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
      drawSpriteEnt(def, e.anim, e.animT, it.sx, it.sy, e.flip, false, MMO_DIRS[e.dir | 0] || 'down');
      if (!it.self && e.hp < 100) mmoHpBar(it.sx, it.sy, def, e.hp);
    }
  }
  ctx.restore();
  drawVignette();
  mmoDrawHud();
}

// ---- HUD: герой и HP, координаты и карта, счётчики игроков/монстров, задержка и трафик ----
function mmoDrawHud() {
  const s = mmo.self, info = mmoSelfDef();
  ctx.fillStyle = 'rgba(8,14,22,0.72)';
  ctx.fillRect(8, 8, 300, 64);
  ctx.fillRect(RW - 160, 8, 152, 86);
  text((mmo.name || 'ГЕРОЙ') + ' · ' + ((info && info.name) || mmo.cls), 16, 14, 11, '#ffe66a');
  drawBar(16, 34, 160, 9, s.hp / 100, '#4fd457');
  text('HP ' + (s.hp | 0), 184, 32, 10, '#cfe0ee');
  const md = MMO_MAPS[mmo.mapName] || {};
  text('тайл ' + Math.round(s.x) + ':' + Math.round(s.y) + ' · ' + (md.name || '') + ' ' + md.w + '×' + md.h, 16, 52, 10, '#9fb3c8');
  let heroes = 1, mons = 0;
  for (const e of mmo.ents.values()) { if (e.hero) heroes++; else mons++; }
  const rx = RW - 152;
  text('игроков: ' + heroes, rx, 14, 10, '#cfe0ee');
  text('монстров: ' + mons, rx, 28, 10, '#cfe0ee');
  text('задержка: ' + (mmo.rttN ? Math.round(mmo.rttMin) + ' мс' : '—'), rx, 42, 10, '#cfe0ee');
  text('трафик: ' + Math.round(mmo.bps) + ' Б/с', rx, 56, 10, '#cfe0ee');
  text('кадры: ' + Math.round(mmo.fps), rx, 70, 10, '#cfe0ee');
  text('WASD / стрелки — ходьба · Esc — к выбору шарда', RW / 2, RH - 18, 10, '#7f95ae', 'center');
}
