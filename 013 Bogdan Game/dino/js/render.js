/* ===================== ОТРИСОВКА ===================== */

/* ===================== ОТРИСОВКА ===================== */
// Язык жабы: розовая лента из пиксельных «бусин» от рта до кончика (может идти под углом — автонаводка);
// у сквозной атаки — золотое свечение
function drawTongues() {
  for (let i = 0; i < game.tongues.length; i++) {
    const tg = game.tongues[i];
    const len = Math.round(tg.reach);
    if (len < 4) continue;
    const fade = tg.t > tg.dur - 0.07 ? 0.45 : 1;
    const tx = Math.round(tg.x + tg.dx * len), ty = Math.round(tg.y + tg.dy * len);
    const n = Math.max(1, Math.ceil(len / 6));
    for (let k = 0; k <= n; k++) {
      const f = k / n;
      const cx = Math.round(tg.x + (tx - tg.x) * f), cy = Math.round(tg.y + (ty - tg.y) * f);
      if (tg.pierce) { ctx.globalAlpha = fade * 0.22; px(cx - 7, cy - 7, 14, 14, '#ffd24a'); }
      ctx.globalAlpha = fade;
      px(cx - 3, cy - 3, 6, 6, '#e8558f');
      px(cx - 3, cy - 3, 6, 2, '#ffa6c4');
    }
    ctx.globalAlpha = fade;
    px(tx - 4, ty - 5, 8, 10, '#ff9bb5');            // кончик языка
    ctx.globalAlpha = 1;
  }
}

function drawPlayer(pp) {
  const p = pp || player;                        // pp — второй герой в сетевой игре
  if (p.down) return;                            // павший в кооперативе не рисуется (встанет у напарника)
  const ch = p.char || CHARS[0];
  let spr;
  if (ch.hop) spr = !p.onGround ? SPR[ch.sprAir] : SPR[ch.sprStand];   // жаба: в прыжке/прыжочке — «растянутый» кадр
  else if (p.upT > 0 || (p.biteUp && !p.onGround)) spr = p.onGround ? SPR.dinoUpBite : SPR.dinoUpJump;   // укус вверх: голова поднята
  else if (p.biteT > 0) spr = p.onGround ? SPR.dinoBite : SPR.dinoBiteJump;
  else if (!p.onGround) spr = SPR.dinoJump;
  else if (p.animT > 0 && Math.floor(p.animT / 0.1) % 2 === 0) spr = SPR.dinoWalkB;
  else spr = SPR.dinoStand;

  const flip = p.facing < 0;
  // кадр укуса шире (шея подаётся вперёд): лишняя ширина уходит за спину,
  // а сам укус чуть выдвигает дино вперёд — «бросок мордой»
  const extra = spr.w - DINO_W;
  const lunge = p.biteT > 0 && !ch.hop && !p.biteUp ? Math.round((p.biteT / BITE_DUR) * 8) : 0;
  const x = Math.round(p.x) + p.facing * lunge - (flip ? extra : 0);
  const y = Math.round(p.y) + DINO_H - spr.h;    // кадр выше 64 px (укус вверх) — выравниваем по ногам
  const blink = p.iframes > 0 && Math.floor(p.iframes * 18) % 2 === 0;
  // тонет в зыбучем песке — видна только часть над поверхностью песка (clip по линии лунки)
  const sinkClip = p.sinkT > 0;
  if (sinkClip) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(x - 200, -300, 600, (p.sinkH ? p.sinkH.y : GROUND_Y) + SINK_SURF + 300);
    ctx.clip();
  }
  if (blink) ctx.globalAlpha = 0.45;
  ctx.drawImage(flip ? spr.flipped : spr.normal, x, y);
  if (p.hurtFlash > 0) {
    ctx.globalAlpha = clamp(p.hurtFlash / 0.2, 0, 1);
    ctx.drawImage(spr.flash, x, y);
  }
  // добивающий укус комбо — золотая вспышка
  if ((p.biteT > 0 || p.upT > 0) && p.combo >= COMBO_MAX) {
    ctx.globalAlpha = 0.5 * clamp((p.biteT > 0 ? p.biteT / BITE_DUR : p.upT / UP_BITE_T), 0, 1);
    ctx.drawImage(spr.flash, x, y);
  }
  ctx.globalAlpha = 1;
  if (sinkClip) ctx.restore();
}

function drawEnemy(e) {
  const flip = e.dir > 0; // спрайты монстров нарисованы лицом влево
  const x = Math.round(e.x), y = Math.round(e.y);
  const w = e.spr.w, h = e.spr.h;
  // замах (телеграф): рывок наземного врага, пикирование мухи или атака босса
  const tele = e.tele > 0 || e.mode === 'tele' || (e.boss && e.state === 'tele') || bossRamming(e);
  if (e.dying) ctx.globalAlpha = clamp(e.dyingT / 1.3 + 0.15, 0, 1);
  ctx.drawImage(flip ? e.spr.flipped : e.spr.normal, x, y);
  if (tele) {
    ctx.globalAlpha = 0.2 + 0.32 * (Math.floor(game.t * 16) % 2);
    ctx.drawImage(e.spr.flash, x, y);
  }
  if (e.flash > 0) {
    ctx.globalAlpha = clamp(e.flash / 0.12, 0, 1);
    ctx.drawImage(e.spr.flash, x, y);
  }
  if (e.boss && e.invuln && e.state === 'super') {   // босс неуязвим (супер-атака): мерцающая броня
    ctx.globalAlpha = 0.18 + 0.16 * Math.sin(game.t * 16);
    ctx.drawImage(e.spr.flash, x, y);
  }
  ctx.globalAlpha = 1;

  // шипы-подсказки над головой не рисуем: колючесть показывают сами спрайты (ёжик, оса, скорпион…)
  // оглушение: звёздочки над головой
  if (e.stun > 0 && !e.dying) {
    ctx.fillStyle = '#ffe66a';
    for (let i = 0; i < 3; i++) {
      const a = game.t * 9 + i * 2.1;
      ctx.fillRect(Math.round(x + w / 2 + Math.cos(a) * 13) - 2, Math.round(y - 16 + Math.sin(a) * 5), 4, 4);
    }
  }
  if (tele) text('!', Math.round(x + w / 2), Math.round(y - 36), 22, '#ff6a4a', 'center');

  // слабое место босса (уязвимость: «отдых» или упавший орёл): прицел-уголки и стрелка
  if (e.boss && (e.vuln > 0 || e.state === 'rest') && !e.dying) {
    ctx.globalAlpha = (Math.floor(game.t * 10) % 2 === 0) ? 1 : 0.4;
    ctx.fillStyle = '#ffe66a';
    const L = 14, T = 4;
    ctx.fillRect(x - 6, y - 6, L, T); ctx.fillRect(x - 6, y - 6, T, L);
    ctx.fillRect(x + w + 6 - L, y - 6, L, T); ctx.fillRect(x + w + 6 - T, y - 6, T, L);
    ctx.fillRect(x - 6, y + h + 6 - T, L, T); ctx.fillRect(x - 6, y + h + 6 - L, T, L);
    ctx.fillRect(x + w + 6 - L, y + h + 6 - T, L, T); ctx.fillRect(x + w + 6 - T, y + h + 6 - L, T, L);
    ctx.fillRect(x + w / 2 - 10, y - 26, 20, 4);
    ctx.fillRect(x + w / 2 - 6, y - 22, 12, 4);
    ctx.fillRect(x + w / 2 - 2, y - 18, 4, 4);
    ctx.globalAlpha = 1;
  }

  if (!e.boss && e.hp < e.maxHp && !e.dying) {
    const bw = w - 8, bx = x + 4, by = y - 12;
    ctx.fillStyle = '#08101a';
    ctx.fillRect(bx - 2, by - 2, bw + 4, 8);
    ctx.fillStyle = '#22303f';
    ctx.fillRect(bx, by, bw, 4);
    ctx.fillStyle = '#e05252';
    ctx.fillRect(bx, by, Math.max(0, Math.round(bw * clamp(e.hp / e.maxHp, 0, 1))), 4);
  }
}

function drawProjectile(pr) {
  ctx.drawImage(pr.vx < 0 ? pr.spr.normal : pr.spr.flipped, Math.round(pr.x), Math.round(pr.y));
}

function drawParticles() {
  const arr = game.particles;
  for (let i = 0; i < arr.length; i++) {
    const p = arr[i];
    ctx.globalAlpha = clamp(p.life / p.max, 0, 1);
    ctx.fillStyle = p.color;
    ctx.fillRect(Math.round(p.x), Math.round(p.y), p.size, p.size);
  }
  ctx.globalAlpha = 1;
}

// Кувшинки / льдины / камни-островки на озёрах
const PAD_PAL = {
  lily:  { top: '#4fae4a', light: '#7fd96a', dark: '#2e7a3a', deco: '#ffd6e8' },
  floe:  { top: '#dcefff', light: '#ffffff', dark: '#a8d4f0', deco: '#6fa8d8' },
  stone: { top: '#55617a', light: '#8a98ab', dark: '#2f3a4c', deco: '#ff6a2a' }
};
function drawPad(pd, kind, t) {
  const x = Math.round(pd.x), w = Math.round(pd.w), y = Math.round(pd.y);
  const pal = PAD_PAL[kind] || PAD_PAL.lily;
  const bob = Math.round(Math.sin(t * 2.2 + x * 0.03) * 2);      // покачивание на волне
  px(x - 6, y + 8 + bob, w + 12, 4, pal.dark);                   // тень на воде
  px(x - 2, y + 2 + bob, w + 4, 8, pal.top);
  px(x + 4, y + bob, w - 8, 4, pal.light);
  px(x + 4, y + 10 + bob, w - 8, 4, pal.dark);
  if (kind === 'lily') {
    px(x + w - 20, y + 4 + bob, 8, 4, pal.dark);                 // вырез листа
    px(x + 10, y - 4 + bob, 4, 4, pal.deco);                     // цветок
    px(x + 14, y - 8 + bob, 4, 8, pal.deco);
    px(x + w - 26, y + 2 + bob, 4, 4, pal.light);
  } else if (kind === 'floe') {
    px(x + 8, y + 4 + bob, 10, 4, pal.deco);                     // грань льдины
    px(x + w - 22, y + 8 + bob, 12, 4, pal.deco);
  } else {
    px(x + 8, y + 10 + bob, w - 16, 8, pal.dark);                // тело камня
    px(x + 14, y + 2 + bob, 4, 4, pal.deco);                     // тлеющие угольки
    px(x + w - 18, y + 6 + bob, 4, 4, pal.deco);
  }
}

// Опасный ландшафт по-биомному: жидкость — открытая гладь (озеро с кувшинками),
// зыбучий песок — песчаная чаша-лунка (дино тонет), обрыв — просто разрыв земли с фоном биома.
function drawHazards(lv) {
  const hv = lv.hazard, t = game.t;
  for (let i = 0; i < game.hazards.length; i++) {
    const h = game.hazards[i];
    const x = Math.round(h.x), w = Math.round(h.w), gy = h.y;
    if (x + w < game.camX - 40 || x > game.camX + VW + 40) continue;
    const kind = h.kind || hv.kind || 'liquid';
    if (kind === 'chasm') {
      // обрыв: в проёме виден задний фон этого биома, ниже ступени уходят в тьму
      px(x, gy, w, PIT_DEPTH, hv.bgc || '#101724');
      px(x, gy + 38, w, PIT_DEPTH - 38, hv.deep || '#0a0d16');
      px(x, gy + 76, w, PIT_DEPTH - 76, '#05070c');
      // рваные края обрыва: выступы породы по бортам
      px(x - 10, gy - 4, 12, 10, hv.edge);
      px(x + w - 2, gy - 4, 12, 10, hv.edge);
      px(x - 4, gy + 6, 8, 18, hv.edge);
      px(x + w - 4, gy + 6, 8, 18, hv.edge);
      px(x - 4, gy + 30, 4, 28, hv.deep || '#101724');
      px(x + w, gy + 30, 4, 28, hv.deep || '#101724');
      if (hv.stars) {
        for (let j = 0; j < 5; j++) {
          const sx = x + 8 + ((j * 23 + 11) % Math.max(12, w - 16));
          const sy = gy + 8 + ((j * 17) % 30);
          ctx.globalAlpha = 0.4 + 0.5 * Math.abs(Math.sin(t * 1.6 + j * 1.9 + i));
          px(sx, sy, 2, 2, '#e8f0ff');
        }
        ctx.globalAlpha = 1;
      }
      continue;
    }
    if (kind === 'sand') {
      // зыбучий песок: песчаная чаша-лунка в грунте — поверхность песка ниже земли,
      // склоны-скаты уводят к воронке; «крышки» и бортика над землёй нет
      const cx = x + w / 2, hw = w / 2, lip = SINK_SURF;
      px(x, gy, w, PIT_DEPTH, hv.deep);             // открытая чаша: тень над песком
      for (let dx = 0; dx < w; dx += 4) {                    // песок лежит чашей: в центре ниже
        const u = 1 - Math.pow((dx + 2 - hw) / hw, 2);       // 1 в центре, 0 у краёв
        const wave = Math.sin(t * 3 + (x + dx) * 0.08) * 2 * u;
        const yy = Math.round(gy + lip * u + wave);
        px(x + dx, yy, 4, 6, hv.surf);                       // светлый песок на поверхности
        px(x + dx, yy + 6, 4, gy + PIT_DEPTH - yy - 6, hv.body);          // толща песка
        const dy2 = Math.round(yy + 22 + (1 - u) * 8);
        if (dy2 < gy + PIT_DEPTH) px(x + dx, dy2, 4, 4, hv.edge);         // прослойка
        const dy3 = Math.round(yy + 48);
        if (dy3 < gy + PIT_DEPTH) px(x + dx, dy3, 4, gy + PIT_DEPTH - dy3, hv.deep);   // глубже — темнее
      }
      // воронка в центре: песок кружится и уходит вниз (радиус ограничен — на длинных зыбучих
      // полосах она не раздувается в огромный круг поверх фона)
      const vy = gy + lip + 12, rr = clamp(Math.round(w * 0.13), 8, 40);
      pxCircle(cx, vy, rr + 4, hv.edge);
      pxCircle(cx, vy, rr, hv.body);
      pxCircle(cx, vy + 2, Math.max(4, Math.round(rr * 0.5)), hv.deep);
      for (let j = 0; j < 5; j++) {                          // кружащиеся песчинки
        const a = t * (1.8 + (j % 2) * 0.5) + j * 1.7 + i;
        const rx = Math.cos(a) * (rr + 10 - j * 2);
        const gy2 = vy - 6 + Math.sin(a) * 3 + j * 2;
        px(cx + rx, gy2, 4, 4, j % 2 ? hv.bubb : hv.surf);
      }
      continue;
    }
    // жидкость: открытая гладь, берега — только по краям
    px(x - 6, gy - 2, 8, 12, hv.edge);
    px(x + w - 2, gy - 2, 8, 12, hv.edge);
    px(x, gy, w, PIT_DEPTH, hv.deep);
    const lvl = gy + 10;
    for (let dx = 0; dx < w; dx += 4) {
      const dy = Math.round(Math.sin((x + dx) * 0.09 + t * 3.4) * 3);
      px(x + dx, lvl + dy, 4, gy + PIT_DEPTH - lvl, hv.body);
      px(x + dx, lvl + dy, 4, 4, hv.surf);
    }
    for (let j = 0; j < 3; j++) {
      const bx = x + 10 + Math.floor(Math.abs(Math.sin(t * 1.7 + j * 2.1 + i)) * Math.max(1, w - 20));
      px(bx, lvl - 6, 4, 4, hv.bubb);
    }
    if (hv.pebbles) { px(x + 6, gy - 8, 10, 8, hv.edge); px(x + w - 20, gy - 10, 8, 10, hv.edge); }
    if (h.pads) for (let j = 0; j < h.pads.length; j++) drawPad(h.pads[j], h.pad || 'lily', t);
  }
}

// ---- Рельеф: блоки земли-ярусов (грунт биома) + односторонние настилы + маркеры дэш-разрывов ----
// Верхний слой (трава/песок/снег/порода/лава/луна/палуба) и толщу грунта рисует родная
// земля биома (lv.ground), обрезанная по блоку; на стыках ярусов и у краёв — отвесные обрывы.
function drawGroundPiece(lv, wx0, wx1, tier, camX, camYo) {
  const x0 = Math.max(-PIX, Math.round(wx0 - camX)), x1 = Math.min(VW + PIX, Math.round(wx1 - camX));
  if (x1 <= x0) return null;
  const sy = GROUND_Y - tier * TIER_STEP + camYo + CAM_DY;
  if (sy - 28 >= VH) return null;                // блок целиком под экраном
  const top = Math.max(0, sy - 28);
  ctx.save();
  ctx.beginPath();
  ctx.rect(x0, top, x1 - x0, VH - top + PIX);
  ctx.clip();
  GY = sy;                                       // земля биома рисуется от этой линии
  lv.ground(camX, game.t);
  ctx.restore();
  return sy;
}

function drawTerrain(lv, isTitle) {
  const camX = game.camX, camYo = Math.round(game.camYo) || 0;
  const tp = lv.terrain || {};
  if (isTitle) {                                 // титул: ровная земля на весь экран
    drawGroundPiece(lv, camX - 64, camX + VW + 64, 0, camX, 0);
    GY = GROUND_Y + CAM_DY;
    return;
  }
  const vis0 = camX - 32, vis1 = camX + VW + 32;
  const edges = [];
  for (let i = 0; i < game.grounds.length; i++) {
    const b = game.grounds[i];
    if (b.x1 < vis0) continue;
    if (b.x0 > vis1) break;
    if (game.flat && b.x1 > game.flat.x0 && b.x0 < game.flat.x1) continue;   // арена босса перекрывает
    const wsy = yOfTier(b.tier);
    const sy = wsy + camYo + CAM_DY;
    if (sy - 28 >= VH) continue;
    drawGroundPiece(lv, b.x0, b.x1, b.tier, camX, camYo);
    // стыки: сосед слева/справа другого яруса или его нет — отвесный обрыв
    // (соседа ищем за пределами «зацепа» края, иначе найдём сам блок)
    // отвес — только на стыке ярусов (сосед-земля другого яруса); у обрыва в опасность/разрыв
    // стены нет: край земли читается как берег, и дино видит, что дальше — падение в воду
    const ly = groundTopAny(b.x0 - PLAT_GRAB - 6), ry = groundTopAny(b.x1 + PLAT_GRAB + 6);
    if (ly != null && Math.abs(ly - wsy) > 1) edges.push({ x: Math.round(b.x0 - camX), y: Math.min(sy, ly + camYo + CAM_DY) });
    if (ry != null && Math.abs(ry - wsy) > 1) edges.push({ x: Math.round(b.x1 - camX), y: Math.min(sy, ry + camYo + CAM_DY) });
  }
  if (game.flat) {                               // арена босса: ровная земля своего яруса
    drawGroundPiece(lv, game.flat.x0, game.flat.x1, game.flat.tier, camX, camYo);
    const fy = yOfTier(game.flat.tier) + camYo + CAM_DY;
    edges.push({ x: Math.round(game.flat.x0 - camX), y: fy });
    edges.push({ x: Math.round(game.flat.x1 - camX), y: fy });
  }
  // отвесные обрывы на стыках: тёмный скос + кромка земли биома
  for (let i = 0; i < edges.length; i++) {
    const e = edges[i];
    if (e.x < -10 || e.x > VW + 10 || e.y >= VH) continue;
    px(e.x - 4, e.y, 12, VH - e.y + PIX, tp.dark || '#2a2a2a');
    px(e.x - 2, e.y, 8, 8, tp.edge || tp.top || '#4a4a4a');
  }
  GY = Math.min(VH, GROUND_Y + CAM_DY + Math.round(camYo * 0.8));
}

// Настилы/мостики: пиксельная полоса с опорами (цвета земли биома); рисуются в мировых координатах
function drawPlats(lv) {
  const tp = lv.terrain || {};
  const camX = game.camX;
  for (let i = 0; i < game.plats.length; i++) {
    const p = game.plats[i];
    if (p.x1 < camX - 40) continue;
    if (p.x0 > camX + VW + 40) break;
    if (inFlat((p.x0 + p.x1) / 2)) continue;
    const y = yOfTier(p.tier), x0 = Math.round(p.x0), x1 = Math.round(p.x1);
    px(x0, y, x1 - x0, PLAT_TH, tp.body || '#6b4a2a');
    px(x0, y, x1 - x0, 4, tp.top || '#8a6a3a');
    px(x0, y + 4, x1 - x0, 4, tp.top2 || tp.edge || '#7a5a30');
    px(x0, y + PLAT_TH - 4, x1 - x0, 4, tp.dark || '#2a1c10');
    px(x0 - 4, y - 4, 6, 6, tp.edge || tp.top || '#8a6a3a');
    px(x1 - 2, y - 4, 6, 6, tp.edge || tp.top || '#8a6a3a');
    for (let sx = x0 + 36; sx < x1 - 12; sx += 96) px(sx, y + PLAT_TH, 6, 22, tp.dark || '#2a1c10');
  }
}

// Маркеры дэш-разрывов: пульсирующие шевроны цвета дэша у кромок — «берётся только рывком»
function drawDashMarks() {
  const t = game.t, camX = game.camX;
  for (let i = 0; i < game.dashMarks.length; i++) {
    const m = game.dashMarks[i];
    if (m.x1 < camX - 60) continue;
    if (m.x0 > camX + VW + 60) break;
    const y = yOfTier(m.tier);
    ctx.globalAlpha = 0.55 + 0.45 * Math.abs(Math.sin(t * 3.2));
    for (let k = 0; k < 3; k++) {
      px(m.x0 - 14 - k * 10, y - 14 - k * 2, 4, 12, DASH_COL);
      px(m.x0 - 10 - k * 10, y - 10 - k * 2, 4, 4, DASH_COL);
      px(m.x1 + 10 + k * 10, y - 14 - k * 2, 4, 12, DASH_COL);
      px(m.x1 + 6 + k * 10, y - 10 - k * 2, 4, 4, DASH_COL);
    }
    ctx.globalAlpha = 1;
  }
}

function drawFloaters() {
  const arr = game.floaters;
  for (let i = 0; i < arr.length; i++) {
    const f = arr[i];
    ctx.globalAlpha = clamp(f.life / f.max, 0, 1);
    text(f.val, Math.round(f.x), Math.round(f.y), 14, f.color, 'center');
  }
  ctx.globalAlpha = 1;
}

function drawWorld() {
  const isTitle = game.state === 'title' || game.state === 'net';
  const lv = LEVELS[isTitle ? 0 : game.level];
  const camYo = isTitle ? 0 : Math.round(game.camYo) || 0;
  // Горизонт фона едет за камерой по высоте (0.8 подъёма) и не уходит за нижний край кадра.
  // При подъёме на ярусы 2/4 фон сдвигается вниз целиком (над ним — цвет верхней полосы неба
  // биома), а от горизонта до низа кадра идёт грунт биома: нижняя полоса экрана не пустует
  const hz0 = GROUND_Y + CAM_DY;                                  // горизонт фона при camYo = 0
  const hzY = Math.min(VH, hz0 + Math.round(camYo * 0.8));       // его линия на экране
  const bgDy = hzY - hz0;                                         // сдвиг всего фона вниз
  if (bgDy > 0) px(0, 0, VW, bgDy + 4, lv.sky || '#0a1220');
  GY = hz0;
  if (bgDy > 0) { ctx.save(); ctx.translate(0, bgDy); lv.bg(game.camX, game.t); ctx.restore(); }
  else lv.bg(game.camX, game.t);
  GY = hzY;
  lv.ground(game.camX, game.t);                                  // грунт биома от горизонта вниз (за рельефом)
  drawTerrain(lv, isTitle);

  if (isTitle) {
    const hc = charDef(), tY = GROUND_Y + CAM_DY;   // титул: герой и звери стоят на земле (вид отдалён)
    const spr = hc.hop ? ((Math.floor(game.t / 0.22) % 2 === 0) ? SPR[hc.sprAir] : SPR[hc.sprStand])
      : ((Math.floor(game.t / 0.1) % 2 === 0) ? SPR.dinoWalkB : SPR.dinoWalkA);
    ctx.drawImage(spr.normal, Math.round(120 * CAM_ZOOM), tY - DINO_H);
    ctx.drawImage(SPR.slime.normal, Math.round((500 + Math.sin(game.t * 0.7) * 24) * CAM_ZOOM),
      tY - SPR.slime.h - Math.abs(Math.sin(game.t * 4)) * 8);
    ctx.drawImage(SPR.hedgehog.normal, Math.round((590 + Math.cos(game.t * 0.5) * 18) * CAM_ZOOM), tY - SPR.hedgehog.h);
    drawParticles();
  } else {
    ctx.save();
    ctx.translate(-Math.round(game.camX), camYo + CAM_DY);   // камера: мир рисуется со сдвигом (и по высоте)
    drawHazards(lv);
    drawPlats(lv);
    drawDashMarks();
    drawSuperMarks();
    for (let i = 0; i < game.enemies.length; i++) {
      const e = game.enemies[i];
      if (!e.dead) drawEnemy(e);
    }
    for (let i = 0; i < game.projectiles.length; i++) drawProjectile(game.projectiles[i]);
    drawPlayer();
    if (net.coop) {                                // второй герой: на хосте — симуляция, на клиенте — зеркало
      if (net.p2) drawPlayer(net.p2);
      if (net.mate) drawPlayer(net.mate);
    }
    drawTongues();
    drawSuperFx();
    drawParticles();
    drawFloaters();
    ctx.restore();
  }
  GY = Math.min(VH, GROUND_Y + CAM_DY + Math.round(camYo * 0.8));
  drawWeather(lv, game.camX, game.t);
}

