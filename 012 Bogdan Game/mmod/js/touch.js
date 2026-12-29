/* ===================== MMO-КЛИЕНТ: СЕНСОРНОЕ УПРАВЛЕНИЕ (mmod/js/touch.js) ===================== */
// Экранные контролы в логических 800×450 (поверх боя, в панелях скрыты) — как в «Ролевой»:
//   слева — джойстик БЕГА (направление; скорость ВСЕГДА максимальная),
//   вокруг него 8 круглых кнопок: Q/E/R (умения, удержание), УД (удар = автоатака), F (действие),
//     ГЕ (панель героя), УМ (панель умений), II (меню-пауза);
//   справа — джойстик ПРИЦЕЛА/АТАКИ (направление -> прицел; удержание = автоатака в эту сторону).
// Касания обрабатываются по pointerId (мультитач): mmoPointerDown/Move/Up в mmod/js/main.js.
const MMO_TOUCH = {
  mv:  { x: 124, y: 322, r: 56 },
  aim: { x: 694, y: 322, r: 58 },
  ring: 92,
  br: 18,
  btns: []
};
(function () {
  const defs = [
    { id: 'q', label: 'Q', ang: -90 },
    { id: 'e', label: 'E', ang: -45 },
    { id: 'r', label: 'R', ang: 0 },
    { id: 'atk', label: 'УД', ang: 45 },
    { id: 'f', label: 'F', ang: 90 },
    { id: 'hero', label: 'ГЕ', ang: 135 },
    { id: 't', label: 'УМ', ang: 180 },
    { id: 'pause', label: 'II', ang: 225 }
  ];
  for (let i = 0; i < defs.length; i++) {
    const d = defs[i], a = d.ang * Math.PI / 180;
    MMO_TOUCH.btns.push({ id: d.id, label: d.label,
      x: Math.round(MMO_TOUCH.mv.x + Math.cos(a) * MMO_TOUCH.ring),
      y: Math.round(MMO_TOUCH.mv.y + Math.sin(a) * MMO_TOUCH.ring), r: MMO_TOUCH.br });
  }
})();

function mmoTouchReset() {
  const t = mmo.touch;
  t.ptrs = {};
  t.mv.x = 0; t.mv.y = 0;
  t.aim.x = 0; t.aim.y = 0;
  t.aimActive = false; t.atk = false; t.atkBtn = false; t.q = false; t.e = false; t.r = false;
}
// Вектор джойстика из точки касания (pt) относительно базы; мёртвая зона 14%
function mmoTouchVec(base, pt, out) {
  const dx = pt.x - base.x, dy = pt.y - base.y;
  const l = Math.hypot(dx, dy) || 1;
  const m = Math.min(1, l / base.r);
  if (m < 0.14) { out.x = 0; out.y = 0; return 0; }
  out.x = dx / l * m; out.y = dy / l * m;
  return m;
}
function mmoTouchStick(ctrl, pt) {
  const t = mmo.touch;
  if (ctrl === 'mv') { mmoTouchVec(MMO_TOUCH.mv, pt, t.mv); return; }
  const m = mmoTouchVec(MMO_TOUCH.aim, pt, t.aim);
  t.aimActive = m > 0.22;              // направление прицела задано
  t.atk = true;                        // удержание джойстика прицела = атака (без направления — по ближайшему)
}
function mmoTouchBtnState(id) {
  const t = mmo.touch;
  if (id === 'q') return t.q;
  if (id === 'e') return t.e;
  if (id === 'r') return t.r;
  if (id === 'atk') return t.atkBtn;
  for (const pid in t.ptrs) { const r = t.ptrs[pid]; if (r.ctrl === 'btn' && r.id === id) return true; }
  return false;
}
function mmoTouchBtnAct(id, down) {
  const t = mmo.touch;
  if (id === 'q') { t.q = down; return; }
  if (id === 'e') { t.e = down; return; }
  if (id === 'r') { t.r = down; return; }
  if (id === 'atk') { t.atkBtn = down; return; }
  if (!down) return;
  if (id === 'pause') mmoMenuToggle('pause');
  else if (id === 'f') mmoInteract();
  else if (id === 't') mmoMenuToggle('abil');
  else if (id === 'hero') mmoMenuToggle('char');
}
// Нажатие пальцем в бою: попали в контрол — забираем указатель (true), иначе — обычный тап по миру
function mmoTouchDown(id, pt) {
  if (mmo.phase !== 'play' || mmo.menu) return false;
  const t = mmo.touch;
  for (let i = 0; i < MMO_TOUCH.btns.length; i++) {
    const b = MMO_TOUCH.btns[i];
    if (Math.hypot(pt.x - b.x, pt.y - b.y) <= b.r + 7) {
      t.ptrs[id] = { ctrl: 'btn', id: b.id };
      mmoTouchBtnAct(b.id, true);
      return true;
    }
  }
  if (Math.hypot(pt.x - MMO_TOUCH.mv.x, pt.y - MMO_TOUCH.mv.y) <= MMO_TOUCH.mv.r + 14) {
    t.ptrs[id] = { ctrl: 'mv' };
    mmoTouchStick('mv', pt);
    return true;
  }
  if (Math.hypot(pt.x - MMO_TOUCH.aim.x, pt.y - MMO_TOUCH.aim.y) <= MMO_TOUCH.aim.r + 28) {
    t.ptrs[id] = { ctrl: 'aim' };
    mmoTouchStick('aim', pt);
    return true;
  }
  return false;
}
function mmoTouchMove(id, pt) {
  const r = mmo.touch.ptrs[id];
  if (!r) return false;
  if (r.ctrl === 'mv') mmoTouchStick('mv', pt);
  else if (r.ctrl === 'aim') mmoTouchStick('aim', pt);
  return true;
}
function mmoTouchUp(id) {
  const r = mmo.touch.ptrs[id];
  if (!r) return false;
  delete mmo.touch.ptrs[id];
  const t = mmo.touch;
  if (r.ctrl === 'mv') { t.mv.x = 0; t.mv.y = 0; }
  else if (r.ctrl === 'aim') { t.aim.x = 0; t.aim.y = 0; t.aimActive = false; t.atk = false; }
  else if (r.ctrl === 'btn') mmoTouchBtnAct(r.id, false);
  return true;
}
