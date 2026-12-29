/* ===================== ВВОД И ЗАПУСК ===================== */

/* ===================== ВВОД И ЗАПУСК ===================== */
// Раскладка: A — укус, Пробел / ↑ / W — прыжок, ← / → — ходьба.
function onKeyDown(code) {
  const st = game.state;
  if (st === 'title') {
    if (code === 'ArrowLeft') { charSel = (charSel + CHARS.length - 1) % CHARS.length; sfx.bite(1); return; }
    if (code === 'ArrowRight') { charSel = (charSel + 1) % CHARS.length; sfx.bite(1); return; }
    if (code === 'KeyN') { netEnter(); return; }
    if (code === 'Space' || code === 'Enter') { game.netMsg = null; startRun(); return; }
  }
  if (st === 'net') { netKey(code); return; }   // лобби/подключение/выбор героя
  if (st === 'play') {
    if (code === 'KeyB') { autoBotToggle(); return; }        // «БОТ»: вкл/выкл автопилот героя
    if (code === 'KeyD' && net.on) { netDiagToggle(); return; }   // диагностика соединения (кооп)
    if (code === 'KeyC' && net.on && net.diag.open) { netDiagCopy(); return; }   // отчёт диагностики в буфер
    if (autoBot.on && code !== 'Escape' && code !== 'KeyP' && code !== 'KeyM' && code !== 'KeyD' && code !== 'KeyC') return;   // управление у бота
    if (code === 'KeyA') { tryBite(); return; }
    if (code === 'KeyE') { tryBiteUp(); return; }           // укус вверх (у дино — с подскоком)
    if (code === 'Space' || code === 'ArrowUp' || code === 'KeyW') { player.jumpBuf = 0.14; return; }
    if (code === 'Escape' || code === 'KeyP') {
      if (net.coop && !net.sim) { netSend({ t: 'pause' }); return; }   // клиент сети: паузу включает хост
      pauseGame();
      return;
    }
    if ((code === 'ArrowLeft' || code === 'ArrowRight') && (keys['ShiftLeft'] || keys['ShiftRight'])) {
      tryDash(code === 'ArrowLeft' ? -1 : 1);   // Shift + направление = дэш
      return;
    }
    if (code === 'ShiftLeft' || code === 'ShiftRight') {   // Shift при уже зажатом направлении = дэш (в т.ч. в прыжке)
      const l = !!keys['ArrowLeft'], r = !!keys['ArrowRight'];
      if (l !== r) tryDash(l ? -1 : 1);
      return;
    }
  }
  if (st === 'pause') {
    if (code === 'KeyD' && net.on) { netDiagToggle(); return; }   // диагностика соединения (кооп)
    if (code === 'KeyC' && net.on && net.diag.open) { netDiagCopy(); return; }   // отчёт диагностики в буфер
    if (net.coop && !net.sim) {              // клиент сети: только снять паузу (её держит хост)
      if (code === 'Escape' || code === 'KeyP' || code === 'Space' || code === 'Enter') netSend({ t: 'pause' });
      return;
    }
    if (balOpen) {                           // открыто меню БАЛАНС (правка характеристик)
      if (code === 'Escape' || code === 'KeyP' || code === 'Backspace') { balOpen = false; balMsg = ''; return; }
      if (code === 'ArrowUp') { balSel = Math.max(0, balSel - 1); sfx.bite(1); return; }
      if (code === 'ArrowDown') { balSel = Math.min(BAL_ROWS.length - 1, balSel + 1); sfx.bite(1); return; }
      if (code === 'ArrowLeft') { balAdjust(-1); return; }
      if (code === 'ArrowRight') { balAdjust(1); return; }
      if (code === 'KeyC' || code === 'Space' || code === 'Enter') { balCopy(); return; }
      if (code === 'KeyR') { balReset(); balMsg = 'СБРОШЕНО К БАЗОВЫМ ЗНАЧЕНИЯМ'; sfx.perk(); return; }
      return;
    }
    if (biomesOpen) {                        // меню БИОМЫ: список локаций и монстры
      if (code === 'Escape' || code === 'KeyP' || code === 'Backspace') {
        if (biomesWorld >= 0) { biomesWorld = -1; } else { biomesOpen = false; }
        sfx.bite(1); return;
      }
      if (code === 'ArrowUp') { biomesSel = Math.max(0, biomesSel - 1); sfx.bite(1); return; }
      if (code === 'ArrowDown') { biomesSel = Math.min(WORLDS.length - 1, biomesSel + 1); sfx.bite(1); return; }
      if (biomesWorld >= 0) {
        if (code === 'Space' || code === 'Enter') { biomesWorld = -1; sfx.bite(1); }
        return;
      }
      if (code === 'Space' || code === 'Enter') { biomesWorld = biomesSel; sfx.perk(); return; }
      return;
    }
    if (pauseHelp > 0) {                     // открыта справка «БОССЫ»
      if (code === 'Escape' || code === 'KeyP' || code === 'Space' || code === 'Enter') { helpNav('back'); return; }
      if (code === 'ArrowLeft') { helpNav('prev'); return; }
      if (code === 'ArrowRight') { helpNav('next'); return; }
      return;
    }
    if (code === 'KeyB') { balOpen = true; balSel = 0; balTop = 0; balMsg = ''; sfx.perk(); return; }
    if (code === 'Escape' || code === 'KeyP' || code === 'Space' || code === 'Enter') { resumeGame(); return; }
    if (code === 'ArrowLeft') { setDiff(game.diff > 0 ? game.diff - 1 : DIFFS.length - 1); return; }
    if (code === 'ArrowRight') { setDiff((game.diff + 1) % DIFFS.length); return; }
    if (code === 'Digit1') { setDiff(0); return; }
    if (code === 'Digit2') { setDiff(1); return; }
    if (code === 'Digit3') { setDiff(2); return; }
  }
  if (st === 'perk') {
    if (code === 'KeyB') { autoBotToggle(); return; }
    if (net.coop && !net.sim) return;        // перк выбирает хост (клиент ждёт)
    const n = game.perkChoices.length || 1;
    if (code === 'ArrowLeft') { game.perkSel = (game.perkSel + n - 1) % n; sfx.bite(); return; }
    if (code === 'ArrowRight') { game.perkSel = (game.perkSel + 1) % n; sfx.bite(); return; }
    const nw = game.nextWorlds.length + 1;            // 0 — «СЛУЧАЙНО», 1..3 — биомы
    if (code === 'ArrowUp') { game.nextWorldSel = (game.nextWorldSel + nw - 1) % nw; sfx.bite(); return; }
    if (code === 'ArrowDown') { game.nextWorldSel = (game.nextWorldSel + 1) % nw; sfx.bite(); return; }
    if ((code === 'Space' || code === 'Enter') && game.endT > 0.25) { choosePerk(); return; }
  }
  if ((st === 'dead' || st === 'victory') && code === 'KeyB') { autoBotToggle(); return; }
  if ((st === 'dead' || st === 'victory') && (code === 'Space' || code === 'Enter') && game.endT > 0.5) {
    if (net.coop && !net.sim) netSend({ t: 'restart' });   // клиент сети: перезапуск делает хост
    else startRun();
    return;
  }
  if (code === 'KeyM') sfx.toggle();
}

function onKeyDownEvent(e) {
  const c = e.code;
  if (c === 'Space' || c === 'ArrowUp' || c === 'ArrowDown' || c === 'ArrowLeft' || c === 'ArrowRight' || c === 'Enter') {
    if (e.preventDefault) e.preventDefault();
  }
  fsReenter();                             // браузер вышел из полного экрана (Esc) — вернёмся по клавише
  // вернулись за клавиатуру — прячем экранные кнопки (только в авто-режиме)
  if (settings.touchMode === 0 && touch.on && (c === 'Space' || c === 'KeyA' || c === 'KeyW' || (c && c.indexOf('Arrow') === 0))) {
    touch.on = false; clearTouch();
  }
  keys[c] = true;
  if (e.repeat) return;
  onKeyDown(c);
}

// Фиксация ориентации экрана из настроек: 0 свободно / 1 горизонтально / 2 вертикально.
// Сначала пробуем нативный screen.orientation.lock, иначе поворачиваем канвас на 90°.
function applyScreen() {
  const portrait = window.innerHeight > window.innerWidth;
  const lock = settings.screen === 1 ? 'landscape' : settings.screen === 2 ? 'portrait' : null;
  try {
    if (lock && screen.orientation && screen.orientation.lock) {
      const pr = screen.orientation.lock(lock);
      if (pr && pr.catch) pr.catch(function () {});
    } else if (!lock && screen.orientation && screen.orientation.unlock) {
      screen.orientation.unlock();
    }
  } catch (err) { /* не критично */ }
  const rot = (settings.screen === 1 && portrait) || (settings.screen === 2 && !portrait);
  rot90 = rot;
  const st = document.getElementById('stage');
  if (st && st.classList) st.classList.toggle('rot90', rot);
  if (document.body && document.body.classList) document.body.classList.toggle('lock', settings.screen !== 0);
}
function setScreen(i) {
  settings.screen = clamp(i, 0, 2);
  applyScreen();
  sfx.perk();
}
// ---- Полноэкранный режим (ПК и Android): кнопка «ПОЛНЫЙ ЭКРАН» в настройках паузы ----
// ПК: Esc в полном экране НЕ выводит из него (Keyboard Lock забирает Esc себе; Chrome подскажет
// «удерживайте Esc»), а выход в главное меню (exitFullscreenNow из exitToTitle) — выводит.
let fsWant = false;                          // игрок хочет полный экран
let fsRe = false;                            // браузер вышел сам (Esc) — вернёмся при следующем вводе
function fullscreenEl() {
  return document.fullscreenElement || document.webkitFullscreenElement || document.msFullscreenElement || null;
}
function fsActive() { return !!fullscreenEl() || fsRe; }
// Захват Esc в полном экране (Chrome/Edge, Keyboard Lock): keydown приходит игре, браузер не выходит
function fsLockEsc(on) {
  try {
    const kb = navigator.keyboard;
    if (!kb) return;
    if (on) { if (kb.lock) { const pr = kb.lock(['Escape']); if (pr && pr.catch) pr.catch(function () {}); } }
    else if (kb.unlock) kb.unlock();
  } catch (err) { /* браузер без Keyboard Lock */ }
}
function fsEnter() {                         // корень документа (Android прячет панели браузера)
  const root = document.documentElement || document.body;
  const rq = root && (root.requestFullscreen || root.webkitRequestFullscreen || root.msRequestFullscreen);
  if (!rq) return false;
  const pr = rq.call(root);
  if (pr && pr.then) pr.then(function () { fsLockEsc(true); }, function () {});
  if (pr && pr.catch) pr.catch(function () {});
  return true;
}
function exitFullscreenNow() {               // явный выход: кнопка «ОКОННЫЙ ВИД» и выход в меню
  fsWant = false; fsRe = false;
  fsLockEsc(false);
  if (!fullscreenEl()) return;
  try {
    const ex = document.exitFullscreen || document.webkitExitFullscreen || document.msExitFullscreen;
    if (ex) { const pr = ex.call(document); if (pr && pr.catch) pr.catch(function () {}); }
  } catch (err) { /* не критично */ }
}
function toggleFullscreen() {
  let ok = false;
  if (fsActive()) { exitFullscreenNow(); fsWarn = false; sfx.perk(); applyScreen(); return; }
  try { ok = fsEnter(); } catch (err) { ok = false; }
  fsWant = ok; fsRe = false;
  fsWarn = !ok;                              // API нет (например, iPhone Safari) — подскажем в паузе
  sfx.perk();
  applyScreen();                             // размер экрана сменился — пересчёт ориентации/поворота
}
// Браузер вышел из полного экрана сам (Esc без Keyboard Lock / жест браузера): захват снимаем,
// но помним желание — по следующей клавише/тапу вернёмся в полный экран.
function fsChange() {
  if (fullscreenEl()) { fsRe = false; fsLockEsc(true); return; }
  fsLockEsc(false);
  fsRe = fsWant;
}
function fsReenter() {
  if (!fsRe) return;
  fsRe = false;
  if (!fsWant || fullscreenEl()) return;
  try { fsEnter(); } catch (err) { /* не критично */ }
}
function fsScreenChange() { applyScreen(); fsChange(); }

// Клиентские координаты (мышь/тач) -> логические 800x450
function canvasPos(e) {
  const r = canvas.getBoundingClientRect();
  if (rot90) {                     // канвас повёрнут на 90°: оси меняются местами
    return {
      x: clamp((e.clientY - r.top) * (W / (r.height || W)), 0, W),
      y: clamp((r.right - e.clientX) * (H / (r.width || H)), 0, H)
    };
  }
  return {
    x: clamp((e.clientX - r.left) * (W / (r.width || W)), 0, W),
    y: clamp((e.clientY - r.top) * (H / (r.height || H)), 0, H)
  };
}

function onMouseDown(e) {
  const pt = canvasPos(e);
  if (net.diag.open && (game.state === 'net' || net.on) && netDiagClick(pt)) return;   // кнопка «КОПИРОВАТЬ» в панели диагностики
  if (game.state === 'title') {
    const tr = net.titleRect;                       // кнопка «СЕТЕВАЯ ИГРА»
    if (tr && pt.x >= tr.x && pt.x <= tr.x + tr.w && pt.y >= tr.y && pt.y <= tr.y + tr.h) { netEnter(); return; }
    for (let i = 0; i < charRects.length; i++) {
      const r = charRects[i];
      if (pt.x >= r.x && pt.x <= r.x + r.w && pt.y >= r.y && pt.y <= r.y + r.h) {
        if (charSel === r.i) { game.netMsg = null; startRun(); return; }   // тап по выбранной карточке — в бой
        charSel = r.i; sfx.bite(1); return;
      }
    }
    game.netMsg = null; startRun(); return;
  }
  if (game.state === 'net') { netClick(pt); return; }
  if (game.state === 'perk') {
    if (net.coop && !net.sim) return;
    for (let i = 0; i < perkWorldRects.length; i++) {   // плашка «локация дальше» — выбрать биом
      const r = perkWorldRects[i];
      if (pt.x >= r.x && pt.x <= r.x + r.w && pt.y >= r.y && pt.y <= r.y + r.h) {
        game.nextWorldSel = r.i; sfx.bite(1); return;
      }
    }
    for (let i = 0; i < perkRects.length; i++) {
      const r = perkRects[i];
      if (pt.x >= r.x && pt.x <= r.x + r.w && pt.y >= r.y && pt.y <= r.y + r.h) {
        game.perkSel = r.i;
        if (game.endT > 0.25) choosePerk();
        return;
      }
    }
    return;
  }
  if ((game.state === 'dead' || game.state === 'victory') && game.endT > 0.5) {
    if (net.coop && !net.sim) netSend({ t: 'restart' }); else startRun();
    return;
  }
  if (game.state === 'pause') {
    if (net.coop && !net.sim) { netSend({ t: 'pause' }); return; }   // клиент сети снимает паузу через хоста
    if (biomesOpen) {                        // меню БИОМЫ: строки локаций и кнопки
      for (let i = 0; i < biomeRects.length; i++) {
        const r = biomeRects[i];
        if (pt.x >= r.x && pt.x <= r.x + r.w && pt.y >= r.y && pt.y <= r.y + r.h) {
          if (r.act === 'world') { biomesWorld = r.i; biomesSel = r.i; sfx.perk(); }
          else if (r.act === 'back') { biomesWorld = -1; sfx.bite(1); }
          else { biomesOpen = false; }
          return;
        }
      }
      return;
    }
    if (pauseHelp > 0) {                     // справка «БОССЫ»: кнопки навигации
      for (let i = 0; i < helpRects.length; i++) {
        const r = helpRects[i];
        if (pt.x >= r.x && pt.x <= r.x + r.w && pt.y >= r.y && pt.y <= r.y + r.h) { helpNav(r.act); return; }
      }
      return;
    }
    if (balOpen) {                           // меню БАЛАНС: строки (- / + / выбор) и кнопки
      const inR = function (r) { return pt.x >= r.x && pt.x <= r.x + r.w && pt.y >= r.y && pt.y <= r.y + r.h; };
      for (let i = 0; i < balRects.length; i++) {
        const r = balRects[i];
        if (!inR(r)) continue;
        balSel = r.i;
        if (r.act === 'inc') balAdjust(1);
        else if (r.act === 'dec') balAdjust(-1);
        else sfx.bite(1);
        return;
      }
      for (let i = 0; i < balBtnRects.length; i++) {
        const r = balBtnRects[i];
        if (!inR(r)) continue;
        if (r.act === 'copy') balCopy();
        else if (r.act === 'reset') { balReset(); balMsg = 'СБРОШЕНО К БАЗОВЫМ ЗНАЧЕНИЯМ'; sfx.perk(); }
        else { balOpen = false; balMsg = ''; }
        return;
      }
      return;
    }
    for (let i = 0; i < pauseActRects.length; i++) {
      const r = pauseActRects[i];
      if (pt.x >= r.x && pt.x <= r.x + r.w && pt.y >= r.y && pt.y <= r.y + r.h) {
        if (r.act === 'exit') exitToTitle(); else toggleFullscreen();
        return;
      }
    }
    for (let i = 0; i < biomeOpenRects.length; i++) {
      const r = biomeOpenRects[i];
      if (pt.x >= r.x && pt.x <= r.x + r.w && pt.y >= r.y && pt.y <= r.y + r.h) { biomesOpen = true; biomesWorld = -1; biomesSel = 0; sfx.perk(); return; }
    }
    for (let i = 0; i < balOpenRects.length; i++) {
      const r = balOpenRects[i];
      if (pt.x >= r.x && pt.x <= r.x + r.w && pt.y >= r.y && pt.y <= r.y + r.h) { balOpen = true; balSel = 0; balTop = 0; balMsg = ''; sfx.perk(); return; }
    }
    for (let i = 0; i < helpRects.length; i++) {
      const r = helpRects[i];
      if (r.act === 'open' && pt.x >= r.x && pt.x <= r.x + r.w && pt.y >= r.y && pt.y <= r.y + r.h) { helpNav('open'); return; }
    }
    for (let i = 0; i < diffRects.length; i++) {
      const r = diffRects[i];
      if (pt.x >= r.x && pt.x <= r.x + r.w && pt.y >= r.y && pt.y <= r.y + r.h) { setDiff(r.i); return; }
    }
    for (let i = 0; i < screenRects.length; i++) {
      const r = screenRects[i];
      if (pt.x >= r.x && pt.x <= r.x + r.w && pt.y >= r.y && pt.y <= r.y + r.h) { setScreen(r.i); return; }
    }
    for (let i = 0; i < dmgRects.length; i++) {
      const r = dmgRects[i];
      if (pt.x >= r.x && pt.x <= r.x + r.w && pt.y >= r.y && pt.y <= r.y + r.h) {
        settings.dmgNumbers = r.i; sfx.perk(); return;
      }
    }
    for (let i = 0; i < touchRects.length; i++) {
      const r = touchRects[i];
      if (pt.x >= r.x && pt.x <= r.x + r.w && pt.y >= r.y && pt.y <= r.y + r.h) {
        settings.touchMode = r.i; if (r.i === 2) clearTouch(); sfx.perk(); return;
      }
    }
    for (let i = 0; i < pauseRects.length; i++) {
      const r = pauseRects[i];
      if (pt.x >= r.x && pt.x <= r.x + r.w && pt.y >= r.y && pt.y <= r.y + r.h) { resumeGame(); return; }
    }
    return;
  }
  if (game.state === 'play') {
    const bb = BOT_BTN;                       // кнопка «БОТ» справа под шестерёнкой — вкл/выкл автопилот
    if (pt.x >= bb.x - 6 && pt.x <= bb.x + bb.w + 6 && pt.y >= bb.y - 6 && pt.y <= bb.y + bb.h + 6) {
      autoBotToggle();
      return;
    }
    if (pt.x >= GEAR.x - 6 && pt.x <= GEAR.x + GEAR.w + 6 && pt.y >= GEAR.y - 6 && pt.y <= GEAR.y + GEAR.h + 6) {
      pauseGame();
      return;
    }
    if (!autoBot.on) tryBite();
  }
}

function onMouseMove(e) {
  if (game.state !== 'perk') return;
  const pt = canvasPos(e);
  for (let i = 0; i < perkRects.length; i++) {
    const r = perkRects[i];
    if (pt.x >= r.x && pt.x <= r.x + r.w && pt.y >= r.y && pt.y <= r.y + r.h) game.perkSel = r.i;
  }
  for (let i = 0; i < perkWorldRects.length; i++) {
    const r = perkWorldRects[i];
    if (pt.x >= r.x && pt.x <= r.x + r.w && pt.y >= r.y && pt.y <= r.y + r.h) game.nextWorldSel = r.i;
  }
}

/* ---------- экранные тач-кнопки (Android/iOS) ---------- */
// Консольный (тач) режим: 0 авто (по касанию), 1 принудительно вкл, 2 принудительно выкл
function touchUI() { return settings.touchMode === 1 || (settings.touchMode === 0 && touch.on); }

// ◀ ▶ ▼ — слева (большой палец левой руки): ▼ спрыгнуть с настила/кувшинки на ярус ниже.
// Правый кластер как на геймпаде: атака (зубы) — внизу справа, прыжок — левее, дэш — сверху.
function touchButtons() {
  const bw = 88, bh = 84, by = H - 12 - bh;
  touch.btns = [
    { id: 'left',  x: 18,                y: by, w: bw, h: bh, spr: SPR.touch.left },
    { id: 'right', x: 18 + bw + 8,       y: by, w: bw, h: bh, spr: SPR.touch.right },
    { id: 'down',  x: 18 + 2 * (bw + 8), y: by, w: 84, h: bh, spr: SPR.touch.down },
    { id: 'jump',  x: W - 18 - 96 - 8 - 92, y: by, w: 92, h: bh, spr: SPR.touch.jump },
    { id: 'bite',  x: W - 18 - 96,          y: by, w: 96, h: bh, spr: SPR.touch.bite },
    { id: 'dash',  x: W - 18 - 96 - 50,     y: by - 82, w: 96, h: 66, spr: SPR.touch.dash }
  ];
  // дино: ⬆ рядом с кнопками ходьбы — прыжок с укусом вверх (по летунам); жабе не нужна (язык с автонаводкой)
  if (!charDef().hop) touch.btns.push({ id: 'up', x: 18 + 3 * (bw + 8), y: by, w: 84, h: bh, spr: SPR.touch.up });
  return touch.btns;
}

function touchHit(pt) {
  const btns = touchButtons();
  for (let i = 0; i < btns.length; i++) {
    const b = btns[i];
    if (pt.x >= b.x - 8 && pt.x <= b.x + b.w + 8 && pt.y >= b.y - 8 && pt.y <= b.y + b.h + 8) return b.id;
  }
  return null;
}

// Дэш на тач-кнопке: нужна зажатая стрелка ◀/▶ — рывок в её сторону (порядок нажатия не важен)
function touchDash() {
  const l = !!keys['ArrowLeft'], r = !!keys['ArrowRight'];
  if (l === r) return false;                 // направление ещё не выбрано — ждём стрелку
  return tryDash(l ? -1 : 1);
}

// Кнопка -> те же keys[...], что и клавиатура: логика игры не дублируется
function touchKey(id, down) {
  if (id === 'left') keys['ArrowLeft'] = down;
  else if (id === 'right') keys['ArrowRight'] = down;
  else if (id === 'jump') keys['ArrowUp'] = down;
  else if (id === 'down') keys['ArrowDown'] = down;
  else if (id === 'bite') keys['KeyA'] = down;
  else if (id === 'up') keys['KeyE'] = down;       // прыжок с укусом вверх (дино)
  else if (id === 'dash') {
    keys['ShiftLeft'] = down;
    if (down) touchDash();                   // дэш, если направление уже зажато (иначе — по нажатию стрелки)
  }
}

function touchDown(pid, id) {
  touch.ptrs.set(pid, id);
  touchKey(id, true);
  if (id === 'jump') onKeyDown('ArrowUp');       // прыжок = player.jumpBuf
  else if (id === 'bite') onKeyDown('KeyA');     // укус = tryBite (удержание бьёт по КД)
  else if (id === 'up') onKeyDown('KeyE');       // прыжок с укусом вверх = tryBiteUp
  else if (id === 'left') onKeyDown('ArrowLeft');   // с зажатым дэшем — отскок/рывок
  else if (id === 'right') onKeyDown('ArrowRight');
}

function touchUp(pid) {
  const id = touch.ptrs.get(pid);
  if (id === undefined) return false;
  touch.ptrs.delete(pid);
  let still = false;                            // тот же id может держать другой палец
  touch.ptrs.forEach(function (v) { if (v === id) still = true; });
  if (!still) touchKey(id, false);
  return true;
}

function clearTouch() {
  touch.ptrs.clear();
  keys['ArrowLeft'] = false; keys['ArrowRight'] = false;
  keys['ArrowUp'] = false; keys['ArrowDown'] = false; keys['KeyA'] = false; keys['KeyE'] = false; keys['ShiftLeft'] = false;
}

function onPointerDown(e) {
  fsReenter();                             // браузер вышел из полного экрана (Esc) — вернёмся по тапу/клику
  if (e.pointerType && e.pointerType !== 'mouse' && settings.touchMode !== 2) touch.on = true;
  if (game.state === 'play' && touchUI()) {
    const id = touchHit(canvasPos(e));
    if (id) {
      if (e.preventDefault) e.preventDefault();
      if (canvas.setPointerCapture && e.pointerId !== undefined) {
        try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* не критично */ }
      }
      touchDown(e.pointerId, id);
      return;
    }
  }
  onMouseDown(e);          // меню/перки/рестарт или укус мышью (тапом по полю)
}

function onPointerMove(e) {
  if (touch.ptrs.has(e.pointerId)) {
    const id = touch.ptrs.get(e.pointerId);
    const hit = touchHit(canvasPos(e));
    // палец скользит между ◀ и ▶ — переключаем направление, не отпуская
    if ((id === 'left' || id === 'right') && (hit === 'left' || hit === 'right') && hit !== id) {
      touchKey(id, false);
      touch.ptrs.set(e.pointerId, hit);
      touchKey(hit, true);
    }
    if (e.preventDefault) e.preventDefault();
    return;
  }
  onMouseMove(e);
}

function onPointerUp(e) {
  if (touchUp(e.pointerId) && e.preventDefault) e.preventDefault();
}

// Отрисовка кнопок: полупрозрачные, пиксельная рамка 4 px, глиф из спрайта
function drawTouch() {
  if (!touchUI() || game.state !== 'play') return;
  const btns = touchButtons();
  const held = {};
  touch.ptrs.forEach(function (v) { held[v] = true; });
  for (let i = 0; i < btns.length; i++) {
    const b = btns[i];
    const down = !!held[b.id];
    ctx.globalAlpha = down ? 0.5 : 0.24;
    ctx.fillStyle = '#08101a';
    ctx.fillRect(b.x, b.y, b.w, b.h);
    ctx.globalAlpha = down ? 0.95 : 0.5;
    ctx.fillStyle = down ? '#ffe66a' : '#7f95ae';
    ctx.fillRect(b.x, b.y, b.w, 4);
    ctx.fillRect(b.x, b.y + b.h - 4, b.w, 4);
    ctx.fillRect(b.x, b.y, 4, b.h);
    ctx.fillRect(b.x + b.w - 4, b.y, 4, b.h);
    const sp = b.spr;
    ctx.globalAlpha = down ? 1 : 0.7;
    ctx.drawImage(sp.normal, Math.round(b.x + (b.w - sp.w) / 2), Math.round(b.y + (b.h - sp.h) / 2 - (down ? 2 : 0)));
    ctx.globalAlpha = 1;
  }
}

let lastT = 0, started = false;

function frame(ts) {
  if (!started) { started = true; lastT = ts; }
  let dt = (ts - lastT) / 1000;
  lastT = ts;
  if (!(dt > 0)) dt = 0.016;
  if (dt > 0.05) dt = 0.05;
  step(dt);
  render();
  window.requestAnimationFrame(frame);
}

function init() {
  canvas = document.getElementById('game');
  ctx = canvas.getContext('2d');
  if (ctx) ctx.imageSmoothingEnabled = false;
  window.addEventListener('keydown', onKeyDownEvent);
  window.addEventListener('keyup', function (e) { keys[e.code] = false; });
  window.addEventListener('blur', function () { for (const k in keys) keys[k] = false; clearTouch(); });
  window.addEventListener('resize', applyScreen);
  window.addEventListener('orientationchange', applyScreen);
  if (document.addEventListener) {                 // полный экран (кнопка в паузе / жест браузера)
    document.addEventListener('fullscreenchange', fsScreenChange);
    document.addEventListener('webkitfullscreenchange', fsScreenChange);
  }
  applyScreen();
  canvas.addEventListener('contextmenu', function (e) { if (e.preventDefault) e.preventDefault(); });

  if (window.PointerEvent) {
    // основной путь: мышь + тач + мультитач (Pointer Events)
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerUp);
  } else {
    // фолбэк для старых браузеров без Pointer Events
    canvas.addEventListener('mousedown', onMouseDown);
    canvas.addEventListener('mousemove', onMouseMove);
    canvas.addEventListener('touchstart', function (e) {
      if (e.preventDefault) e.preventDefault();
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        if (settings.touchMode !== 2) touch.on = true;
        const id = game.state === 'play' ? touchHit(canvasPos(t)) : null;
        if (id) touchDown(t.identifier, id); else onMouseDown(t);
      }
    }, { passive: false });
    canvas.addEventListener('touchmove', function (e) { if (e.preventDefault) e.preventDefault(); }, { passive: false });
    canvas.addEventListener('touchend', function (e) {
      for (let i = 0; i < e.changedTouches.length; i++) touchUp(e.changedTouches[i].identifier);
    });
    canvas.addEventListener('touchcancel', function (e) {
      for (let i = 0; i < e.changedTouches.length; i++) touchUp(e.changedTouches[i].identifier);
    });
  }

  // отладочный доступ (используется автотестом)
  window.DINO_DEBUG = {
    game: game, player: player, LEVELS: LEVELS, BOSSES: BOSSES, PERKS: PERKS, CHARS: CHARS, SPR: SPR,
    ENEMY_TYPES: ENEMY_TYPES,
    start: startRun, step: step, render: render, press: onKeyDown, takePerk: choosePerk,
    spawnBoss: spawnBoss, spawnEnemy: spawnEnemy, damageEnemy: damageEnemy,
    killsNeeded: killsNeeded, dpsScale: dpsScale,
    finishBoss: finishBoss, hurtPlayer: hurtPlayer, keys: keys,
    touch: touch, touchButtons: touchButtons, touchHit: touchHit,
    pointerDown: onPointerDown, pointerMove: onPointerMove, pointerUp: onPointerUp,
    bossPhase: bossPhase, bite: tryBite,
    DIFFS: DIFFS, WORLDS: WORLDS, RUN_LEVELS: RUN_LEVELS, GEAR: GEAR,
    setDiff: setDiff, pause: pauseGame, resume: resumeGame, genLevels: genLevels,
    enemyShoot: enemyShoot,
    settings: settings, setScreen: setScreen, applyScreen: applyScreen,
    tryDash: tryDash, pitDeath: pitDeath, hazardAt: hazardAt, ensureWorld: ensureWorld, updateWorld: updateWorld,
    supportAt: supportAt, surfUnder: surfUnder, landAt: landAt, groundTopAny: groundTopAny,
    yOfTier: yOfTier, tierOfY: tierOfY, genSection: genSection, genReset: genReset,
    hazardBlocked: hazardBlocked, startSuper: startSuper, updateSuper: updateSuper, helpNav: helpNav,
    ensureLevel: ensureLevel, MUSIC: MUSIC, sfx: sfx, addFloater: addFloater,
    VERSION: VERSION, ATK: ATK, ATK_BASE: ATK_BASE, BAL_ROWS: BAL_ROWS, balGet: balGet, balSet: balSet,
    TIER_MAX: TIER_MAX,
    balClipText: balClipText, balReset: balReset, touchUI: touchUI, touchDash: touchDash,
    // сетевой режим (проверяется test/net-check.js на «петле» из двух экземпляров игры)
    net: net, netOnMsg: netOnMsg, netOnMq: netOnMq, netHostStart: netHostStart, netClientRun: netClientRun,
    netBuildSnap: netBuildSnap, netApplySnap: netApplySnap, netKey: netKey, netTick: netTick,
    netStepP2: netStepP2, netCoopTick: netCoopTick, netDown: netDown, netApplyPerk: netApplyPerk, netClick: netClick,
    netEnter: netEnter, netLeave: netLeave, netPartner: netPartner, COOP_HP_MUL: COOP_HP_MUL,
    // автодиагностика соединения (клавиша D)
    netDiagToggle: netDiagToggle, netDiagReset: netDiagReset, netDiagRead: netDiagRead, netDiagCand: netDiagCand,
    netDiagText: netDiagText, netDiagCopy: netDiagCopy, netLanReset: netLanReset, netLanGet: netLanGet,
    netLanProbe: netLanProbe, netAutoIp: netAutoIp, netLanSetPeer: netLanSetPeer,
    netCandInfo: netCandInfo, netDiagVerdict: netDiagVerdict,
    // автопилот «БОТ»
    autoBot: autoBot, autoBotToggle: autoBotToggle, BOT_BTN: BOT_BTN
  };
  // метрики героя (ярусы/разрывы/кувшинки) пересчитываются при выборе персонажа — отдаём актуальные значения
  ['TIER_STEP', 'JUMP_H', 'JUMP_LEN', 'GAP_J', 'GAP_DASH_MIN', 'GAP_DASH_MAX', 'PAD_STEP'].forEach(function (k) {
    Object.defineProperty(window.DINO_DEBUG, k, { get: function () {
      return { TIER_STEP: TIER_STEP, JUMP_H: JUMP_H, JUMP_LEN: JUMP_LEN, GAP_J: GAP_J,
               GAP_DASH_MIN: GAP_DASH_MIN, GAP_DASH_MAX: GAP_DASH_MAX, PAD_STEP: PAD_STEP }[k];
    } });
  });

  window.requestAnimationFrame(frame);
}
init();
