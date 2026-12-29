/* ===================== «РОЛЕВАЯ»: СЕНСОРНОЕ УПРАВЛЕНИЕ (телефоны, планшеты) ===================== */
// Экранные контролы в логических 800x450 (поверх боя, в панелях скрыты):
//   слева — джойстик БЕГА (направление -> playerMoveVec; скорость ВСЕГДА максимальная),
//   вокруг него по кругу — 8 круглых кнопок: Q/E/R (умения, удержание), УД (удар = автоатака),
//     F (действие), СМ (сменить ведомого), УМ (панель умений), II (меню: пауза/кузница/герой/квесты),
//   справа — джойстик ПРИЦЕЛА/АТАКИ (направление -> aimDir; удержание = автоатака в эту сторону).
// Касания обрабатываются по pointerId (мультитач): см. rpgPointerDown/Move/Up в game.js.
const RTOUCH = {
  mv:  { x: 124, y: 322, r: 56 },       // джойстик бега (слева)
  aim: { x: 694, y: 322, r: 58 },       // джойстик прицела и атаки (справа)
  ring: 92,                             // радиус круга кнопок вокруг джойстика бега
  br: 18,                               // радиус круглой кнопки
  btns: []                              // 8 кнопок по кругу (заполняется ниже)
};
// Кнопки вокруг джойстика бега: угол в градусах (0 — вправо, 90 — вниз, -90 — вверх)
(function () {
  const defs = [
    { id: 'q', label: 'Q', ang: -90 },
    { id: 'e', label: 'E', ang: -45 },
    { id: 'r', label: 'R', ang: 0 },
    { id: 'atk', label: 'УД', ang: 45 },
    { id: 'f', label: 'F', ang: 90 },
    { id: 'tab', label: 'СМ', ang: 135 },
    { id: 't', label: 'УМ', ang: 180 },
    { id: 'pause', label: 'II', ang: 225 }
  ];
  for (let i = 0; i < defs.length; i++) {
    const d = defs[i], a = d.ang * Math.PI / 180;
    RTOUCH.btns.push({ id: d.id, label: d.label,
      x: Math.round(RTOUCH.mv.x + Math.cos(a) * RTOUCH.ring),
      y: Math.round(RTOUCH.mv.y + Math.sin(a) * RTOUCH.ring), r: RTOUCH.br });
  }
})();

function rpgTouchReset() {
  const t = rg.touch;
  t.ptrs = {};
  t.mv.x = 0; t.mv.y = 0;
  t.aim.x = 0; t.aim.y = 0;
  t.aimActive = false; t.atk = false; t.atkBtn = false; t.q = false; t.e = false; t.r = false;
}
// Вектор джойстика из точки касания (pt) относительно базы; мёртвая зона 14%
function touchVec(base, pt, out) {
  const dx = pt.x - base.x, dy = pt.y - base.y;
  const l = Math.hypot(dx, dy) || 1;
  const m = Math.min(1, l / base.r);
  if (m < 0.14) { out.x = 0; out.y = 0; return 0; }
  out.x = dx / l * m; out.y = dy / l * m;
  return m;
}
function touchStickUpdate(ctrl, pt) {
  const t = rg.touch;
  if (ctrl === 'mv') { touchVec(RTOUCH.mv, pt, t.mv); return; }
  const m = touchVec(RTOUCH.aim, pt, t.aim);
  t.aimActive = m > 0.22;          // направление прицела задано
  t.atk = true;                    // удержание джойстика прицела = атака (без направления — по ближайшему)
}
function touchBtnState(id) {
  const t = rg.touch;
  if (id === 'q') return t.q;
  if (id === 'e') return t.e;
  if (id === 'r') return t.r;
  if (id === 'atk') return t.atkBtn;
  for (const pid in t.ptrs) { const r = t.ptrs[pid]; if (r.ctrl === 'btn' && r.id === id) return true; }
  return false;
}
function touchBtnAct(id, down) {
  const t = rg.touch;
  if (id === 'q') { t.q = down; return; }
  if (id === 'e') { t.e = down; return; }
  if (id === 'r') { t.r = down; return; }
  if (id === 'atk') { t.atkBtn = down; return; }
  if (!down) return;
  if (id === 'pause') { rg.menu = 'pause'; rsfx.ui(); }
  else if (id === 'f') onKeyDownRpg('KeyF');
  else if (id === 'tab') onKeyDownRpg('Tab');
  else if (id === 't') onKeyDownRpg('KeyT');
}
// Нажатие пальцем в бою: попали в контрол — забираем указатель (true), иначе — обычный тап по миру
function rpgTouchDown(id, pt) {
  if (rg.state !== 'play' || rg.menu) return false;
  const t = rg.touch;
  for (let i = 0; i < RTOUCH.btns.length; i++) {
    const b = RTOUCH.btns[i];
    if (Math.hypot(pt.x - b.x, pt.y - b.y) <= b.r + 7) {
      t.ptrs[id] = { ctrl: 'btn', id: b.id };
      touchBtnAct(b.id, true);
      return true;
    }
  }
  if (Math.hypot(pt.x - RTOUCH.mv.x, pt.y - RTOUCH.mv.y) <= RTOUCH.mv.r + 14) {
    t.ptrs[id] = { ctrl: 'mv' };
    touchStickUpdate('mv', pt);
    return true;
  }
  if (Math.hypot(pt.x - RTOUCH.aim.x, pt.y - RTOUCH.aim.y) <= RTOUCH.aim.r + 28) {
    t.ptrs[id] = { ctrl: 'aim' };
    touchStickUpdate('aim', pt);
    return true;
  }
  return false;
}
function rpgTouchMove(id, pt) {
  const r = rg.touch.ptrs[id];
  if (!r) return false;
  if (r.ctrl === 'mv') touchStickUpdate('mv', pt);
  else if (r.ctrl === 'aim') touchStickUpdate('aim', pt);
  return true;
}
function rpgTouchUp(id) {
  const r = rg.touch.ptrs[id];
  if (!r) return false;
  delete rg.touch.ptrs[id];
  const t = rg.touch;
  if (r.ctrl === 'mv') { t.mv.x = 0; t.mv.y = 0; }
  else if (r.ctrl === 'aim') { t.aim.x = 0; t.aim.y = 0; t.aimActive = false; t.atk = false; }
  else if (r.ctrl === 'btn') touchBtnAct(r.id, false);
  return true;
}

// ---- Отрисовка контролов (экранные 800x450, поверх HUD) ----
function touchRound(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}
function drawTouchStick(base, vec, col, label, active, labelBelow) {
  ctx.globalAlpha = 0.8;
  ctx.fillStyle = 'rgba(10,16,24,0.34)';
  ctx.beginPath(); ctx.arc(base.x, base.y, base.r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = col; ctx.globalAlpha = active ? 0.85 : 0.45;
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(base.x, base.y, base.r, 0, Math.PI * 2); ctx.stroke();
  ctx.globalAlpha = 0.35;                                // насечки по краю
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2;
    ctx.beginPath();
    ctx.moveTo(base.x + Math.cos(a) * (base.r - 10), base.y + Math.sin(a) * (base.r - 10));
    ctx.lineTo(base.x + Math.cos(a) * (base.r - 1), base.y + Math.sin(a) * (base.r - 1));
    ctx.stroke();
  }
  const kx = base.x + vec.x * base.r * 0.55, ky = base.y + vec.y * base.r * 0.55;
  ctx.globalAlpha = active ? 0.85 : 0.55;                // ручка джойстика
  ctx.fillStyle = col;
  ctx.beginPath(); ctx.arc(kx, ky, base.r * 0.38, 0, Math.PI * 2); ctx.fill();
  ctx.globalAlpha = 0.9;
  ctx.fillStyle = 'rgba(10,16,24,0.6)';
  ctx.beginPath(); ctx.arc(kx, ky, base.r * 0.16, 0, Math.PI * 2); ctx.fill();
  ctx.globalAlpha = 1;
  text(label, base.x, labelBelow ? base.y + base.r + 4 : base.y - base.r - 15, 9, '#9fb3c8', 'center');
}
function drawTouchUI() {
  if (!rg.touch.on || rg.state !== 'play' || rg.menu) return;
  const t = rg.touch, lead = rg.heroes[rg.leader];
  drawTouchStick(RTOUCH.mv, t.mv, '#8fb8e8', 'БЕГ', t.mv.x !== 0 || t.mv.y !== 0, true);
  drawTouchStick(RTOUCH.aim, t.aim, '#ffd24a', 'ПРИЦЕЛ / АТАКА', t.aimActive || t.atk);
  for (let i = 0; i < RTOUCH.btns.length; i++) {
    const b = RTOUCH.btns[i], down = touchBtnState(b.id);
    const isAb = b.id === 'q' || b.id === 'e' || b.id === 'r';
    ctx.fillStyle = down ? 'rgba(64,92,124,0.88)' : 'rgba(13,20,30,0.68)';
    ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fill();
    let sc = '#3a4e63';
    if (isAb) {
      const s = lead && typeof heroSkill === 'function' ? heroSkill(lead, b.id) : null;
      const cd = lead ? (lead.cd[b.id] || 0) : 0;
      sc = !s ? '#2a3440' : (cd > 0 ? '#3a4a5c' : (s.mp && lead.mp < s.mp ? '#6a3a3a' : '#7fa8d8'));
    } else if (down) sc = '#ffe66a';
    ctx.strokeStyle = sc;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.stroke();
    if (isAb && lead && lead.cd[b.id] > 0) {                  // перезарядка умения: затемнение и секунды
      ctx.fillStyle = 'rgba(6,10,14,0.55)';
      ctx.beginPath(); ctx.arc(b.x, b.y, b.r - 2, 0, Math.PI * 2); ctx.fill();
      text(lead.cd[b.id].toFixed(1), b.x, b.y - 6, 10, '#ffe66a', 'center');
    } else {
      text(b.label, b.x, b.y - 6, b.label.length > 1 ? 10 : 12, down ? '#ffe66a' : '#dfe9f2', 'center');
    }
  }
}
