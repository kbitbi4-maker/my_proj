/* МОДЕЛЬ МОНСТРА: «СКЕЛЕТ-МЕЧНИК HD» — 4 ракурса × 3 анимации (idle 1, walk 2, attack 2 кадра) = 20 кадров.
   Кадры не нарисованы ASCII-строками: их ГЕНЕРИРУЮТ примитивы (rect/ellipse/line) в буфер 56x64.
   Ракурсы: down (лицом к зрителю), up (спина), left / right (профиль).
   В бою ракурс берётся из взгляда монстра (rpgDirOfVec по faceX/faceY), кадр — rpgFrame(def, anim, t, dir).
   Арт 56x64, scale 0.5 (×2 множитель монстров) -> спрайт 56x64 px (как у остальных монстров).
   Тень под ногами рисует движок (drawSpriteEnt), поэтому встроенная в арт «тень» убрана.
   Атака: кадр 0 — замах, кадр 1 — удар. */

(function () {
  'use strict';
  const W = 56, H = 64;

  const PAL = {
    N: '#e5e3d2', n: '#aaa997', B: '#77796e', W: '#f5f2e5',                  // кости
    E: '#e04435', e: '#751f24',                                              // глазницы
    M: '#aeb8c3', m: '#687786', G: '#806044', g: '#4b3023', T: '#bd8b4b',    // ржавый меч и металл
    K: '#252a30'                                                             // тёмные провалы
  };

  // ---- Растеризатор кадра: примитивы пишут символы палитры в буфер-кадр (строки W×H) ----
  const newFrame = function () {
    const g = new Array(H);
    for (let y = 0; y < H; y++) {
      const r = new Array(W);
      for (let x = 0; x < W; x++) r[x] = '.';
      g[y] = r;
    }
    return g;
  };
  const px = function (c, x, y, color) {
    x = Math.round(x); y = Math.round(y);
    if (x >= 0 && x < W && y >= 0 && y < H) c[y][x] = color;
  };
  const rect = function (c, x, y, w, h, color) {
    let x1 = Math.round(x), y1 = Math.round(y), x2 = x1 + w - 1, y2 = y1 + h - 1;
    if (x1 < 0) x1 = 0;
    if (y1 < 0) y1 = 0;
    if (x2 >= W) x2 = W - 1;
    if (y2 >= H) y2 = H - 1;
    for (let yy = y1; yy <= y2; yy++) { const row = c[yy]; for (let xx = x1; xx <= x2; xx++) row[xx] = color; }
  };
  // Линия Брезенхема (концы округляются до целых — иначе шаг по дробным координатам не сходится)
  const line = function (c, x1, y1, x2, y2, color, thickness) {
    x1 = Math.round(x1); y1 = Math.round(y1); x2 = Math.round(x2); y2 = Math.round(y2);
    const dx = Math.abs(x2 - x1), dy = Math.abs(y2 - y1);
    const sx = x1 < x2 ? 1 : -1, sy = y1 < y2 ? 1 : -1;
    const half = thickness ? Math.floor(thickness / 2) : 0;
    let err = dx - dy;
    for (;;) {
      for (let yy = -half; yy <= half; yy++) {
        for (let xx = -half; xx <= half; xx++) px(c, x1 + xx, y1 + yy, color);
      }
      if (x1 === x2 && y1 === y2) break;
      const e2 = err * 2;
      if (e2 > -dy) { err -= dy; x1 += sx; }
      if (e2 < dx) { err += dx; y1 += sy; }
    }
  };
  // Эллипс в прямоугольнике (x,y,w,h): границы по X считаются от Y (без перебора площади)
  const ellipse = function (c, x, y, w, h, color) {
    const rx = w / 2, ry = h / 2, cx = x + rx, cy = y + ry;
    const yA = Math.max(0, Math.round(y)), yB = Math.min(H - 1, Math.round(y) + h - 1);
    for (let yy = yA; yy <= yB; yy++) {
      const dy = (yy - cy) / ry, k = 1 - dy * dy;
      if (k < 0) continue;
      const lim = rx * Math.sqrt(k);
      let xa = Math.ceil(cx - lim), xb = Math.floor(cx + lim);
      if (xa < 0) xa = 0;
      if (xb >= W) xb = W - 1;
      const row = c[yy];
      for (let xx = xa; xx <= xb; xx++) row[xx] = color;
    }
  };

  // --------------------------------------------------
  // ЧЕРЕП — ВИД СПЕРЕДИ
  // --------------------------------------------------
  const headFront = function (c, shift) {
    const x = 19 + (shift || 0);
    const y = 5;

    // Контур черепа
    rect(c, x + 5, y, 8, 2, 'n');
    rect(c, x + 3, y + 2, 12, 2, 'N');
    rect(c, x + 1, y + 4, 16, 8, 'N');
    rect(c, x + 3, y + 12, 12, 4, 'N');

    // Тени по краям
    rect(c, x + 1, y + 4, 2, 7, 'n');
    rect(c, x + 15, y + 4, 2, 7, 'n');
    rect(c, x + 4, y + 14, 3, 2, 'n');
    rect(c, x + 11, y + 14, 3, 2, 'n');

    // Верхняя светлая часть
    rect(c, x + 5, y + 2, 7, 2, 'W');
    rect(c, x + 4, y + 4, 10, 2, 'W');

    // Глазницы
    rect(c, x + 3, y + 7, 5, 4, 'K');
    rect(c, x + 10, y + 7, 5, 4, 'K');

    px(c, x + 4, y + 8, 'E');
    px(c, x + 11, y + 8, 'E');
    px(c, x + 6, y + 9, 'e');
    px(c, x + 13, y + 9, 'e');

    // Носовая полость
    px(c, x + 8, y + 11, 'K');
    px(c, x + 7, y + 12, 'K');
    px(c, x + 9, y + 12, 'K');

    // Скулы
    rect(c, x + 2, y + 11, 3, 2, 'n');
    rect(c, x + 13, y + 11, 3, 2, 'n');

    // Челюсть
    rect(c, x + 4, y + 13, 10, 3, 'N');
    rect(c, x + 5, y + 14, 8, 2, 'W');

    // Отдельные зубы
    for (let i = 0; i < 5; i++) rect(c, x + 5 + i * 2, y + 13, 1, 2, 'n');

    // Трещина на лбу
    px(c, x + 12, y + 3, 'B');
    px(c, x + 11, y + 4, 'B');
    px(c, x + 12, y + 5, 'n');
  };

  // --------------------------------------------------
  // ЧЕРЕП — ВИД СЗАДИ
  // --------------------------------------------------
  const headBack = function (c, shift) {
    const x = 19 + (shift || 0);
    const y = 5;

    rect(c, x + 5, y, 8, 2, 'n');
    rect(c, x + 3, y + 2, 12, 2, 'N');
    rect(c, x + 1, y + 4, 16, 8, 'N');
    rect(c, x + 3, y + 12, 12, 4, 'N');

    // Затылок
    rect(c, x + 4, y + 3, 10, 7, 'W');
    rect(c, x + 2, y + 5, 2, 5, 'n');
    rect(c, x + 14, y + 5, 2, 5, 'n');

    // Костные швы
    line(c, x + 9, y + 2, x + 9, y + 12, 'n', 1);
    line(c, x + 5, y + 5, x + 7, y + 9, 'n', 1);
    line(c, x + 13, y + 5, x + 11, y + 9, 'n', 1);

    // Нижняя челюсть сзади
    rect(c, x + 5, y + 13, 8, 2, 'n');
    rect(c, x + 6, y + 14, 6, 2, 'N');
  };

  // --------------------------------------------------
  // ЧЕРЕП — ПРОФИЛЬ
  // --------------------------------------------------
  const headSide = function (c, direction, shift) {
    const x = direction === 'right' ? 22 : 15;
    const y = 5;
    const s = shift || 0;

    rect(c, x + 3 + s, y, 8, 2, 'n');
    rect(c, x + 1 + s, y + 2, 12, 3, 'N');
    rect(c, x + s, y + 5, 14, 6, 'N');
    rect(c, x + 2 + s, y + 11, 10, 4, 'N');

    if (direction === 'right') {
      rect(c, x + 9 + s, y + 5, 5, 4, 'n');
      rect(c, x + 11 + s, y + 7, 4, 3, 'N');

      px(c, x + 7 + s, y + 7, 'K');
      px(c, x + 8 + s, y + 7, 'E');

      px(c, x + 13 + s, y + 10, 'K');
      rect(c, x + 5 + s, y + 12, 7, 2, 'W');
    } else {
      rect(c, x + s, y + 5, 5, 4, 'n');
      rect(c, x - 2 + s, y + 7, 4, 3, 'N');

      px(c, x + 5 + s, y + 7, 'K');
      px(c, x + 4 + s, y + 7, 'E');

      px(c, x - 1 + s, y + 10, 'K');
      rect(c, x + 2 + s, y + 12, 7, 2, 'W');
    }

    rect(c, x + 4 + s, y + 14, 6, 2, 'n');
  };

  // --------------------------------------------------
  // ТОРС СПЕРЕДИ: ПОЗВОНОЧНИК И РЁБРА
  // --------------------------------------------------
  const torsoFront = function (c, shift) {
    const x = 17 + (shift || 0);
    const y = 23;

    // Плечевые кости
    rect(c, x + 2, y, 5, 3, 'N');
    rect(c, x + 12, y, 5, 3, 'N');
    rect(c, x + 3, y + 2, 12, 2, 'n');

    // Позвоночник
    rect(c, x + 8, y + 1, 3, 17, 'N');
    rect(c, x + 9, y + 3, 1, 12, 'n');

    // Рёбра
    for (let i = 0; i < 4; i++) {
      const yy = y + 4 + i * 3;

      line(c, x + 8, yy, x + 3, yy - 1, 'N', 2);
      line(c, x + 3, yy - 1, x + 2, yy + 1, 'n', 2);

      line(c, x + 10, yy, x + 15, yy - 1, 'N', 2);
      line(c, x + 15, yy - 1, x + 16, yy + 1, 'n', 2);
    }

    // Центральная грудина
    rect(c, x + 8, y + 5, 3, 10, 'W');
    rect(c, x + 9, y + 8, 2, 5, 'n');

    // Нижние рёбра
    line(c, x + 4, y + 15, x + 8, y + 18, 'n', 2);
    line(c, x + 12, y + 18, x + 15, y + 15, 'n', 2);

    // Таз
    rect(c, x + 4, y + 19, 9, 3, 'N');
    rect(c, x + 2, y + 21, 13, 3, 'n');
    rect(c, x + 5, y + 21, 7, 2, 'N');

    // Тазовые выступы
    rect(c, x + 1, y + 19, 4, 3, 'N');
    rect(c, x + 13, y + 19, 4, 3, 'N');
  };

  // --------------------------------------------------
  // ТОРС СЗАДИ
  // --------------------------------------------------
  const torsoBack = function (c, shift) {
    const x = 17 + (shift || 0);
    const y = 23;

    rect(c, x + 2, y, 5, 3, 'n');
    rect(c, x + 12, y, 5, 3, 'n');

    // Позвоночник
    rect(c, x + 8, y + 1, 3, 19, 'N');

    for (let i = 0; i < 6; i++) rect(c, x + 7, y + 3 + i * 2, 5, 1, 'n');

    // Лопатки
    rect(c, x + 3, y + 4, 5, 7, 'N');
    rect(c, x + 11, y + 4, 5, 7, 'N');

    line(c, x + 4, y + 5, x + 7, y + 9, 'n', 2);
    line(c, x + 15, y + 5, x + 12, y + 9, 'n', 2);

    // Задние рёбра
    for (let i = 0; i < 4; i++) {
      const yy = y + 7 + i * 3;
      line(c, x + 7, yy, x + 4, yy + 2, 'n', 1);
      line(c, x + 11, yy, x + 14, yy + 2, 'n', 1);
    }

    // Таз
    rect(c, x + 3, y + 20, 13, 4, 'n');
    rect(c, x + 5, y + 20, 9, 2, 'N');
    px(c, x + 9, y + 22, 'B');
  };

  // --------------------------------------------------
  // ТОРС СБОКУ
  // --------------------------------------------------
  const torsoSide = function (c, direction) {
    const x = direction === 'right' ? 22 : 15;
    const y = 24;

    rect(c, x + 2, y, 8, 3, 'N');
    rect(c, x + 1, y + 3, 10, 12, 'N');
    rect(c, x + 3, y + 4, 6, 10, 'n');

    // Рёбра сбоку
    for (let i = 0; i < 4; i++) line(c, x + 3, y + 5 + i * 3, x + 10, y + 6 + i * 3, 'W', 2);

    rect(c, x + 3, y + 15, 8, 4, 'n');
    rect(c, x + 2, y + 19, 10, 4, 'N');
    rect(c, x + 4, y + 20, 6, 3, 'n');
  };

  // --------------------------------------------------
  // РУКИ
  // --------------------------------------------------
  const armFront = function (c, side, pose, shift) {
    const left = side === 'left';
    const p = pose || 0;
    const s = shift || 0;

    let sx = left ? 18 : 34;
    const sy = 25;
    let ex = left ? 13 : 39;
    let ey = 35;

    if (p === 1) { ex = left ? 11 : 43; ey = 31; }
    if (p === 2) { ex = left ? 13 : 42; ey = 23; }

    sx += s;
    ex += s;

    // Плечо
    ellipse(c, sx - 3, sy - 2, 7, 7, 'n');
    ellipse(c, sx - 2, sy - 1, 5, 5, 'N');

    // Предплечье
    line(c, sx, sy + 3, ex, ey, 'N', 4);
    line(c, sx + 1, sy + 3, ex + 1, ey, 'n', 2);

    // Локоть
    ellipse(c, ex - 2, ey - 2, 5, 5, 'N');
    px(c, ex, ey, 'n');

    // Кисть
    ellipse(c, ex - 2, ey + 1, 5, 5, 'N');

    for (let i = 0; i < 3; i++) line(c, ex - 1 + i * 2, ey + 4, ex - 2 + i * 2, ey + 7, 'n', 1);
  };

  const armSide = function (c, direction, pose) {
    const right = direction === 'right';
    const p = pose || 0;

    const sx = right ? 29 : 23;
    const sy = 27;
    const ex = right ? (p === 2 ? 40 : 35) : (p === 2 ? 16 : 21);
    const ey = p === 2 ? 26 : 38;

    ellipse(c, sx - 3, sy - 2, 7, 7, 'n');
    ellipse(c, sx - 2, sy - 1, 5, 5, 'N');

    line(c, sx, sy + 3, ex, ey, 'N', 4);
    line(c, sx + 1, sy + 3, ex + 1, ey, 'n', 2);

    ellipse(c, ex - 2, ey - 2, 5, 5, 'N');
    ellipse(c, ex - 2, ey + 1, 5, 5, 'n');

    line(c, ex, ey + 3, ex, ey + 7, 'N', 1);
  };

  // --------------------------------------------------
  // НОГИ
  // --------------------------------------------------
  const legsFront = function (c, step, shift) {
    const s = shift || 0;

    // Бёдра
    ellipse(c, 19 + s, 45, 8, 8, 'N');
    rect(c, 20 + s, 49, 5, 5, 'n');
    ellipse(c, 29 + s, 45, 8, 8, 'N');
    rect(c, 30 + s, 49, 5, 5, 'n');

    if (step === 0) {
      // Голени
      line(c, 22 + s, 52, 21 + s, 59, 'N', 4);
      line(c, 33 + s, 52, 34 + s, 59, 'N', 4);

      line(c, 23 + s, 54, 22 + s, 59, 'n', 2);
      line(c, 34 + s, 54, 35 + s, 59, 'n', 2);

      // Ступни
      rect(c, 17 + s, 59, 8, 3, 'n');
      rect(c, 30 + s, 59, 8, 3, 'n');
      rect(c, 18 + s, 59, 5, 1, 'N');
      rect(c, 31 + s, 59, 5, 1, 'N');
    } else {
      line(c, 22 + s, 52, 17 + s, 58, 'N', 4);
      line(c, 33 + s, 52, 38 + s, 57, 'N', 4);

      line(c, 21 + s, 55, 17 + s, 58, 'n', 2);
      line(c, 34 + s, 55, 38 + s, 57, 'n', 2);

      rect(c, 13 + s, 57, 8, 4, 'n');
      rect(c, 36 + s, 56, 8, 4, 'n');
    }

    // Коленные суставы
    ellipse(c, 19 + s, 51, 6, 5, 'W');
    ellipse(c, 30 + s, 51, 6, 5, 'W');
    px(c, 21 + s, 53, 'n');
    px(c, 32 + s, 53, 'n');
  };

  const legsBack = function (c, step) {
    ellipse(c, 19, 45, 8, 8, 'n');
    ellipse(c, 29, 45, 8, 8, 'n');

    rect(c, 21, 48, 4, 6, 'N');
    rect(c, 31, 48, 4, 6, 'N');

    if (step === 0) {
      line(c, 23, 52, 22, 59, 'n', 4);
      line(c, 33, 52, 34, 59, 'n', 4);

      rect(c, 17, 59, 8, 3, 'N');
      rect(c, 30, 59, 8, 3, 'N');
    } else {
      line(c, 23, 52, 17, 58, 'n', 4);
      line(c, 33, 52, 39, 57, 'n', 4);

      rect(c, 13, 57, 8, 4, 'N');
      rect(c, 37, 56, 8, 4, 'N');
    }

    ellipse(c, 20, 51, 5, 4, 'N');
    ellipse(c, 31, 51, 5, 4, 'N');
  };

  const legsSide = function (c, direction, step) {
    const right = direction === 'right';
    const x = right ? 24 : 18;

    ellipse(c, x, 45, 9, 9, 'N');
    rect(c, x + 2, 48, 5, 5, 'n');

    if (step === 0) {
      line(c, x + 4, 52, x + 5, 59, 'N', 4);
      line(c, x + 5, 54, x + 6, 59, 'n', 2);
      rect(c, x + 1, 59, 10, 3, 'n');
    } else {
      line(c, x + 4, 52, x + (right ? 11 : -2), 58, 'N', 4);
      rect(c, x + (right ? 7 : -5), 57, 9, 4, 'n');
    }

    ellipse(c, x + 2, 51, 5, 4, 'W');
  };

  // --------------------------------------------------
  // МЕЧ: РЖАВЫЙ КЛИНОК, ГАРДА, РУКОЯТЬ
  // --------------------------------------------------
  const sword = function (c, x1, y1, x2, y2, thickness) {
    const th = thickness || 3;

    // Металлическое лезвие
    line(c, x1, y1, x2, y2, 'M', th);
    // Тёмная сторона клинка
    line(c, x1 + 1, y1, x2 + 1, y2, 'm', 1);
    // Светлая кромка
    line(c, x1 - 1, y1, x2 - 1, y2, 'W', 1);

    // Ржавые пятна
    px(c, x1, y1 + 5, 'G');
    px(c, x1 - 1, y1 + 9, 'T');
    px(c, x1, y1 + 13, 'G');

    // Гарда
    line(c, x1 - 5, y1 + 2, x1 + 5, y1 + 2, 'G', 3);
    line(c, x1 - 4, y1 + 1, x1 + 4, y1 + 1, 'T', 1);

    // Рукоять
    line(c, x1, y1 + 3, x1, y1 + 9, 'g', 3);
    line(c, x1 - 1, y1 + 4, x1 - 1, y1 + 8, 'T', 1);

    // Навершие
    ellipse(c, x1 - 2, y1 + 8, 5, 4, 'G');
    px(c, x1, y1 + 9, 'T');
  };

  // Меч в профиль: phase 0 — замах, 1 — удар
  const swordSide = function (c, direction, phase) {
    if (direction === 'right') {
      if (phase === 0) sword(c, 36, 34, 47, 17, 3);
      else sword(c, 39, 34, 52, 42, 3);
    } else {
      if (phase === 0) sword(c, 20, 34, 9, 17, 3);
      else sword(c, 17, 34, 4, 42, 3);
    }
  };

  // Оружейная рука спереди/сзади: phase 0 — замах, 1 — удар
  const swordArmFront = function (c, phase) {
    if (phase === 0) {
      armFront(c, 'right', 2);
      sword(c, 42, 24, 51, 5, 3);
    } else {
      armFront(c, 'right', 1);
      sword(c, 43, 35, 54, 48, 3);
    }
  };

  // --------------------------------------------------
  // КАДР: ракурс × действие × фаза (тень рисует движок)
  // --------------------------------------------------
  const skeletonFrame = function (direction, action, phase) {
    const c = newFrame();

    const walking = action === 'walk';
    const attacking = action === 'attack';
    const step = walking ? (phase % 2) : 0;         // ходьба: 2 кадра — чередование ног

    // ---------------- К ЗРИТЕЛЮ (down) ----------------
    if (direction === 'down') {
      legsFront(c, step, 0);
      torsoFront(c, 0);
      armFront(c, 'left', 0);

      if (attacking) {
        swordArmFront(c, phase);
      } else {
        armFront(c, 'right', 0);
        sword(c, 39, 39, 45, 22, 3);
      }

      headFront(c, 0);

      // Шейные позвонки
      rect(c, 25, 20, 6, 4, 'n');
      rect(c, 26, 20, 4, 3, 'N');
    }

    // ---------------- СПИНОЙ (up) ----------------
    if (direction === 'up') {
      legsBack(c, step);
      torsoBack(c, 0);
      armFront(c, 'left', 0);

      if (attacking) swordArmFront(c, phase);
      else {
        armFront(c, 'right', 0);
        sword(c, 39, 39, 45, 22, 3);
      }

      headBack(c, 0);

      rect(c, 25, 20, 6, 4, 'n');
      rect(c, 26, 20, 4, 3, 'N');
    }

    // ---------------- ПРОФИЛЬ (right / left) ----------------
    if (direction === 'right' || direction === 'left') {
      const right = direction === 'right';
      legsSide(c, direction, step);
      torsoSide(c, direction);
      armSide(c, direction, attacking ? (phase === 0 ? 2 : 1) : 0);

      if (attacking) swordSide(c, direction, phase);
      else if (right) sword(c, 36, 39, 47, 25, 3);
      else sword(c, 20, 39, 9, 25, 3);

      headSide(c, direction);

      // Шея
      if (right) { rect(c, 27, 20, 5, 4, 'n'); rect(c, 28, 20, 3, 3, 'N'); }
      else { rect(c, 24, 20, 5, 4, 'n'); rect(c, 25, 20, 3, 3, 'N'); }
    }

    // Тазовые суставы (спереди/сзади)
    if (direction === 'down' || direction === 'up') {
      ellipse(c, 19, 44, 7, 6, 'n');
      ellipse(c, 30, 44, 7, 6, 'n');
      px(c, 21, 46, 'W');
      px(c, 32, 46, 'W');
    }

    // Трещины и потёртости на костях
    px(c, 22, 28, 'B');
    px(c, 34, 31, 'B');
    px(c, 25, 39, 'n');
    px(c, 31, 40, 'n');

    // Металлическая бляха на поясе
    rect(c, 25, 46, 6, 2, 'G');
    px(c, 27, 46, 'T');

    return c.map(function (row) { return row.join(''); });
  };

  // --------------------------------------------------
  // КАДРЫ: 4 ракурса × (idle 1 + walk 2 + attack 2) = 20
  // --------------------------------------------------
  const F = function (dir, act, phase) { return skeletonFrame(dir, act, phase); };
  const frames = {
    idle_down:  [F('down', 'idle', 0)],
    idle_up:    [F('up', 'idle', 0)],
    idle_left:  [F('left', 'idle', 0)],
    idle_right: [F('right', 'idle', 0)],

    walk_down:  [F('down', 'walk', 0), F('down', 'walk', 1)],
    walk_up:    [F('up', 'walk', 0), F('up', 'walk', 1)],
    walk_left:  [F('left', 'walk', 0), F('left', 'walk', 1)],
    walk_right: [F('right', 'walk', 0), F('right', 'walk', 1)],

    // атака: кадр 0 — замах, кадр 1 — удар
    attack_down:  [F('down', 'attack', 0), F('down', 'attack', 1)],
    attack_up:    [F('up', 'attack', 0), F('up', 'attack', 1)],
    attack_left:  [F('left', 'attack', 0), F('left', 'attack', 1)],
    attack_right: [F('right', 'attack', 0), F('right', 'attack', 1)]
  };

  // --------------------------------------------------
  // РЕГИСТРАЦИЯ МОДЕЛИ (вариант семейства 'skeleton', kind 'mon')
  // --------------------------------------------------
  RPGModel('skeleton_hd', {
    name: 'СКЕЛЕТ-МЕЧНИК HD',
    kind: 'mon',
    scale: 0.5,                                // арт-пиксель ×0.5, ×2 множитель монстров -> спрайт 56x64 px
    frameWidth: W, frameHeight: H,             // сетка арта (для паспорта модели в редакторе)

    pal: PAL,
    fps: { idle: 2, walk: 6, attack: 9 },

    frames: frames
  });
})();
