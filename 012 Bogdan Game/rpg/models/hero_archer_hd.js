/* МОДЕЛЬ ГЕРОЯ: «ЛУЧНИК HD» — 2-й вид лучника: 4 ракурса × 3 анимации (idle 1, walk 2, attack 2 кадра) = 20 кадров.
   Кадры не нарисованы ASCII-строками: их ГЕНЕРИРУЮТ примитивы (poly/rect/ellipse/line) в буфер 56x64,
   модель отдаёт движку ФУНКЦИИ-кадры () => строки (RPGModel/rpgNormFrames в core.js вызывают их один раз).
   Ракурсы: down (лицом к зрителю), up (спина), left / right (профиль); 'left' — зеркало кадра 'right'.
   В бою ракурс берётся из взгляда героя (rpgDirOfVec по faceX/faceY), кадр — rpgFrame(def, anim, t, dir).
   Арт 56x64, scale 0.5 (×2 множитель героев) -> спрайт 56x64 px, size 1.125 -> 63x72 px (рост героя).
   Тень под ногами рисует движок (drawSpriteEnt), поэтому встроенная в арт «тень» убрана. */

(function () {
  'use strict';
  const W = 56, H = 64;

  const PAL = {
    K: '#151923', D: '#30394a', B: '#53647b', A: '#899bb4', C: '#c4d2e5', H: '#f3f7ff',   // контур и металл
    G: '#76501b', T: '#d6a13a', Y: '#ffe28a',                                              // золото
    r: '#31532d', R: '#527d3d', P: '#a4c76b',                                              // плащ и капюшон
    l: '#291e1b', L: '#60402d', s: '#a66d48', S: '#d9a066',                                // кожа
    E: '#10131b', m: '#8295ad', M: '#d5e2f2', W: '#ffffff'                                 // глаз, стрела, блики
  };

  // ---- Растеризатор кадра: примитивы пишут символы палитры в буфер G (строки W×H) ----
  let G = null;
  const put = function (x, y, c) {
    x = Math.round(x); y = Math.round(y);
    if (x >= 0 && x < W && y >= 0 && y < H) G[y][x] = c;
  };
  const rect = function (x1, y1, x2, y2, c) {
    x1 = Math.round(x1); x2 = Math.round(x2); y1 = Math.round(y1); y2 = Math.round(y2);
    if (x1 > x2 || y1 > y2 || x2 < 0 || y2 < 0 || x1 >= W || y1 >= H) return;
    if (x1 < 0) x1 = 0;
    if (y1 < 0) y1 = 0;
    if (x2 >= W) x2 = W - 1;
    if (y2 >= H) y2 = H - 1;
    for (let y = y1; y <= y2; y++) { const row = G[y]; for (let x = x1; x <= x2; x++) row[x] = c; }
  };
  // Эллипс: границы по X считаются от Y (без перебора площади)
  const ellipse = function (cx, cy, rx, ry, c) {
    const yA = Math.max(0, Math.floor(cy - ry)), yB = Math.min(H - 1, Math.ceil(cy + ry));
    for (let y = yA; y <= yB; y++) {
      const dy = (y - cy) / ry, k = 1 - dy * dy;
      if (k < 0) continue;
      const lim = rx * Math.sqrt(k);
      let xa = Math.ceil(cx - lim), xb = Math.floor(cx + lim);
      if (xa < 0) xa = 0;
      if (xb >= W) xb = W - 1;
      const row = G[y];
      for (let x = xa; x <= xb; x++) row[x] = c;
    }
  };
  const XSC = new Float64Array(24);                // пересечения рёбер полигона со строкой (переиспользуется)
  const poly = function (pts, c) {
    const n = pts.length;
    let lo = pts[0][1], hi = pts[0][1];
    for (let i = 1; i < n; i++) { const y = pts[i][1]; if (y < lo) lo = y; if (y > hi) hi = y; }
    const yA = Math.max(0, Math.floor(lo)), yB = Math.min(H - 1, Math.ceil(hi));
    for (let y = yA; y <= yB; y++) {
      let m = 0;
      for (let i = 0; i < n; i++) {
        const a = pts[i], b = pts[(i + 1) % n];
        if ((a[1] <= y && b[1] > y) || (b[1] <= y && a[1] > y)) {
          XSC[m++] = a[0] + (y - a[1]) * (b[0] - a[0]) / (b[1] - a[1]);
        }
      }
      for (let i = 1; i < m; i++) {                // сортировка вставками: пересечений мало (≤ числа сторон)
        const v = XSC[i]; let j = i - 1;
        while (j >= 0 && XSC[j] > v) { XSC[j + 1] = XSC[j]; j--; }
        XSC[j + 1] = v;
      }
      const row = G[y];
      for (let i = 0; i + 1 < m; i += 2) {
        let xa = Math.ceil(XSC[i]), xb = Math.floor(XSC[i + 1]);
        if (xa < 0) xa = 0;
        if (xb >= W) xb = W - 1;
        for (let x = xa; x <= xb; x++) row[x] = c;
      }
    }
  };
  // Линия Брезенхема; thickness 1 -> 1 px, 2 -> 3 px, 3 -> 5 px. Концы округляются до целых пикселей,
  // иначе при дробных координатах цикл не сходится.
  const line = function (x1, y1, x2, y2, c, t) {
    x1 = Math.round(x1); y1 = Math.round(y1); x2 = Math.round(x2); y2 = Math.round(y2);
    const dx = Math.abs(x2 - x1), dy = Math.abs(y2 - y1);
    const sx = x1 < x2 ? 1 : -1, sy = y1 < y2 ? 1 : -1;
    const r = (t || 1) - 1;
    let err = dx - dy;
    for (;;) {
      if (r <= 0) put(x1, y1, c);
      else for (let oy = -r; oy <= r; oy++) for (let ox = -r; ox <= r; ox++) put(x1 + ox, y1 + oy, c);
      if (x1 === x2 && y1 === y2) break;
      const e2 = 2 * err;
      if (e2 > -dy) { err -= dy; x1 += sx; }
      if (e2 < dx) { err += dx; y1 += sy; }
    }
  };
  // ---- Кадр: dir — ракурс ('down'|'up'|'left'|'right'), action — 'idle'|'walk'|'attack', phase — номер кадра ----
  function afFrame(dir, action, phase) {
    const mirror = dir === 'left';                 // 'left' не рисуем заново: это зеркало кадра 'right'
    const d = mirror ? 'right' : dir;
    const down = d === 'down', up = d === 'up', frontal = down || up, side = !frontal;

    G = new Array(H);
    for (let y = 0; y < H; y++) G[y] = new Array(W).fill('.');

    const walking = action === 'walk', attacking = action === 'attack';
    const step = walking ? (phase % 2 === 0 ? 2 : -2) : 0;
    const bob = walking ? (phase % 2 === 0 ? -1 : 1) : 0;

    // ПЛАЩ — рисуется за телом, с объёмом и складками
    if (down) {
      poly([[19, 20], [36, 20], [42, 28], [43, 42], [40, 54], [34, 60], [28, 56], [21, 60], [15, 54], [12, 41], [14, 28]], 'K');
      poly([[20, 22], [35, 22], [39, 29], [40, 42], [37, 53], [33, 57], [28, 53], [22, 57], [17, 52], [15, 41], [17, 29]], 'R');
      poly([[20, 25], [25, 28], [23, 50], [18, 53], [16, 41]], 'r');
      poly([[35, 25], [38, 31], [38, 44], [34, 54], [32, 54]], 'r');
      line(24, 28, 22, 51, 'P');
      line(32, 28, 35, 51, 'P');
      line(28, 31, 28, 52, 'r');
      line(29, 31, 30, 52, 'P');
      poly([[22, 54], [28, 51], [29, 56], [23, 60]], 'r');
      poly([[29, 56], [34, 52], [37, 56], [34, 60]], 'r');
    } else if (up) {
      poly([[18, 19], [37, 19], [43, 28], [44, 43], [40, 56], [34, 60], [28, 57], [21, 60], [15, 55], [12, 40], [14, 27]], 'K');
      poly([[19, 21], [36, 21], [41, 29], [42, 42], [38, 54], [33, 57], [28, 54], [22, 57], [17, 53], [15, 40], [16, 28]], 'R');
      poly([[19, 24], [24, 28], [22, 51], [18, 54], [16, 39]], 'r');
      poly([[36, 24], [40, 30], [40, 44], [35, 54], [33, 54]], 'r');
      line(24, 28, 22, 51, 'P');
      line(31, 28, 32, 52, 'r');
      line(35, 29, 36, 51, 'P');
    } else {
      poly([[22, 19], [34, 20], [40, 28], [43, 42], [40, 55], [33, 60], [23, 56], [15, 48], [17, 34], [17, 25]], 'K');
      poly([[23, 21], [33, 22], [38, 29], [40, 42], [37, 53], [32, 56], [23, 53], [18, 47], [19, 34], [19, 26]], 'R');
      poly([[23, 25], [28, 28], [24, 49], [19, 47], [19, 34]], 'r');
      poly([[34, 26], [38, 32], [37, 47], [32, 54], [31, 53]], 'r');
      line(25, 29, 23, 50, 'P');
      line(33, 30, 35, 49, 'P');
      line(29, 32, 29, 52, 'r');
    }

    // НОГИ И САПОГИ
    if (frontal) {
      const leftLeg = 21 + step, rightLeg = 33 - step;
      rect(leftLeg - 4, 43 + bob, leftLeg + 3, 55 + bob, 'K');
      rect(leftLeg - 3, 44 + bob, leftLeg + 2, 53 + bob, 'L');
      rect(leftLeg - 2, 46 + bob, leftLeg + 1, 51 + bob, 's');
      line(leftLeg - 2, 46 + bob, leftLeg - 2, 51 + bob, 'S');
      rect(rightLeg - 3, 43 - bob, rightLeg + 4, 55 - bob, 'K');
      rect(rightLeg - 2, 44 - bob, rightLeg + 3, 53 - bob, 'L');
      rect(rightLeg - 1, 46 - bob, rightLeg + 2, 51 - bob, 's');
      line(rightLeg + 1, 46 - bob, rightLeg + 1, 51 - bob, 'S');
      poly([[leftLeg - 5, 53 + bob], [leftLeg + 3, 53 + bob], [leftLeg + 5, 59 + bob], [leftLeg - 6, 60 + bob]], 'K');
      poly([[rightLeg - 3, 53 - bob], [rightLeg + 5, 53 - bob], [rightLeg + 7, 59 - bob], [rightLeg - 4, 60 - bob]], 'K');
      rect(leftLeg - 3, 54 + bob, leftLeg + 2, 57 + bob, 'D');
      rect(rightLeg - 1, 54 - bob, rightLeg + 4, 57 - bob, 'D');
      line(leftLeg - 3, 55 + bob, leftLeg + 2, 55 + bob, 'A');
      line(rightLeg - 1, 55 - bob, rightLeg + 4, 55 - bob, 'A');
      line(leftLeg - 3, 59 + bob, leftLeg + 4, 59 + bob, 'T');
      line(rightLeg - 2, 59 - bob, rightLeg + 6, 59 - bob, 'T');
    } else {
      const rear = 25 + step, front = 34 - step;
      rect(rear - 3, 42 + bob, rear + 3, 55 + bob, 'K');
      rect(rear - 2, 44 + bob, rear + 2, 53 + bob, 'L');
      line(rear, 45 + bob, rear, 52 + bob, 'S');
      rect(front - 3, 42 - bob, front + 3, 55 - bob, 'K');
      rect(front - 2, 44 - bob, front + 2, 53 - bob, 'L');
      line(front - 1, 45 - bob, front - 1, 52 - bob, 'S');
      poly([[rear - 4, 53 + bob], [rear + 3, 53 + bob], [rear + 6, 59 + bob], [rear - 5, 60 + bob]], 'K');
      poly([[front - 3, 53 - bob], [front + 4, 53 - bob], [front + 7, 59 - bob], [front - 4, 60 - bob]], 'K');
      line(rear - 3, 57 + bob, rear + 4, 57 + bob, 'T');
      line(front - 2, 57 - bob, front + 5, 57 - bob, 'T');
    }
    // ТОРС — кожаная броня лучника
    if (down) {
      poly([[19, 19], [36, 19], [42, 24], [40, 42], [35, 48], [20, 48], [15, 42], [14, 25]], 'K');
      poly([[20, 21], [35, 21], [39, 25], [37, 41], [34, 45], [21, 45], [18, 41], [17, 26]], 'L');
      poly([[20, 23], [27, 25], [27, 42], [21, 43], [18, 39]], 'l');
      poly([[29, 25], [35, 23], [38, 27], [36, 40], [33, 43]], 's');

      // Нагрудная кожаная пластина
      poly([[22, 25], [34, 25], [35, 38], [28, 42], [21, 38]], 'K');
      poly([[23, 26], [33, 26], [34, 37], [28, 40], [22, 37]], 'D');
      poly([[24, 27], [28, 29], [28, 38], [23, 36]], 'B');
      poly([[29, 29], [33, 27], [32, 37], [29, 38]], 'A');
      line(24, 28, 27, 30, 'C');
      line(31, 29, 33, 28, 'C');

      // Кожаные ремни
      line(21, 25, 31, 41, 'G', 2);
      line(35, 25, 25, 41, 'G', 2);

      // Застёжка и пояс
      rect(26, 39, 30, 43, 'K');
      rect(27, 40, 29, 42, 'T');
      put(28, 41, 'Y');
      rect(19, 43, 36, 45, 'K');
      rect(20, 43, 35, 44, 'G');
      rect(26, 42, 30, 45, 'T');
    } else if (up) {
      poly([[19, 19], [36, 19], [42, 24], [40, 42], [35, 48], [20, 48], [15, 42], [14, 25]], 'K');
      poly([[20, 21], [35, 21], [39, 25], [37, 41], [34, 45], [21, 45], [18, 41], [17, 26]], 'L');

      // Задняя часть куртки
      rect(22, 24, 34, 39, 'K');
      rect(23, 25, 33, 38, 'D');
      rect(24, 27, 32, 36, 'B');
      line(27, 26, 27, 37, 'A');
      line(28, 26, 28, 37, 'C');
      line(29, 26, 29, 37, 'A');

      // Перекрещенные ремни колчана
      line(21, 23, 34, 40, 'G', 2);
      line(35, 23, 22, 40, 'G', 2);
      rect(25, 38, 31, 41, 'K');
      rect(26, 39, 30, 40, 'T');
    } else {
      poly([[23, 19], [34, 20], [39, 25], [40, 40], [35, 47], [22, 46], [18, 39], [19, 25]], 'K');
      poly([[24, 21], [33, 22], [37, 26], [37, 39], [33, 44], [23, 43], [21, 38], [21, 26]], 'L');
      poly([[24, 23], [32, 23], [34, 39], [25, 42], [22, 36]], 'l');
      poly([[33, 24], [36, 27], [35, 38], [32, 41]], 's');
      poly([[25, 26], [34, 25], [35, 36], [28, 40], [24, 35]], 'K');
      poly([[26, 27], [33, 27], [33, 35], [28, 38], [25, 34]], 'D');
      line(25, 27, 32, 36, 'G', 2);
      line(33, 26, 26, 38, 'T');
      rect(24, 41, 36, 44, 'K');
      rect(25, 42, 35, 43, 'G');
      rect(28, 41, 31, 44, 'T');
    }
    // ПЛЕЧИ И РУКИ
    if (frontal) {
      // Левый наплечник
      poly([[13, 22], [19, 19], [24, 23], [23, 29], [17, 31], [12, 27]], 'K');
      poly([[14, 23], [19, 21], [22, 24], [21, 28], [17, 29], [14, 26]], 'D');
      poly([[15, 24], [19, 22], [20, 25], [17, 27]], 'A');

      // Правый наплечник
      poly([[32, 23], [37, 19], [43, 22], [44, 28], [39, 31], [33, 29]], 'K');
      poly([[34, 24], [38, 22], [42, 24], [41, 28], [37, 29]], 'D');
      poly([[36, 24], [39, 23], [41, 25], [39, 27]], 'A');

      // Левая и правая рука
      poly([[14, 28], [19, 29], [18, 40], [14, 43], [11, 40], [12, 31]], 'K');
      poly([[15, 30], [18, 31], [17, 39], [14, 41], [13, 38]], 'L');
      line(14, 31, 15, 38, 'S');
      poly([[38, 29], [43, 28], [45, 37], [43, 42], [39, 41], [37, 34]], 'K');
      poly([[39, 31], [42, 30], [43, 37], [41, 40], [39, 38]], 'L');
      line(40, 31, 41, 37, 'S');
    } else {
      poly([[20, 22], [27, 19], [33, 23], [33, 29], [26, 31], [20, 28]], 'K');
      poly([[22, 23], [27, 21], [31, 24], [30, 28], [25, 29], [22, 27]], 'D');
      poly([[34, 23], [40, 20], [44, 24], [43, 30], [37, 31], [33, 28]], 'K');
      poly([[36, 24], [40, 22], [42, 25], [41, 28], [37, 29]], 'D');
      poly([[20, 28], [25, 29], [25, 40], [21, 43], [18, 39]], 'K');
      poly([[21, 30], [24, 31], [23, 39], [20, 40]], 'L');
      poly([[39, 28], [44, 28], [45, 39], [42, 43], [38, 39]], 'K');
      poly([[40, 30], [43, 30], [43, 39], [40, 40]], 'L');
    }
    // ГОЛОВА И КАПЮШОН
    if (down) {
      ellipse(28, 13 + bob, 10, 11, 'K');
      poly([[18, 15 + bob], [18, 9 + bob], [21, 4 + bob], [28, 1 + bob], [35, 4 + bob], [39, 10 + bob], [38, 16 + bob], [34, 22 + bob], [22, 22 + bob]], 'K');
      poly([[20, 14 + bob], [20, 9 + bob], [23, 5 + bob], [28, 3 + bob], [33, 5 + bob], [36, 10 + bob], [35, 15 + bob], [32, 20 + bob], [24, 20 + bob]], 'R');
      poly([[22, 8 + bob], [27, 4 + bob], [31, 5 + bob], [26, 12 + bob]], 'P');
      poly([[33, 7 + bob], [36, 11 + bob], [34, 17 + bob], [31, 19 + bob]], 'r');

      // Лицо в тени капюшона, глаза
      poly([[22, 11 + bob], [25, 9 + bob], [31, 9 + bob], [34, 12 + bob], [33, 18 + bob], [28, 21 + bob], [23, 18 + bob]], 'l');
      poly([[24, 13 + bob], [28, 12 + bob], [32, 13 + bob], [31, 18 + bob], [28, 19 + bob], [24, 17 + bob]], 'L');
      put(25, 14 + bob, 'E');
      put(31, 14 + bob, 'E');
      put(26, 14 + bob, 'S');
      put(30, 14 + bob, 'S');
      line(24, 19 + bob, 32, 19 + bob, 'K');

      // Край капюшона
      line(20, 13 + bob, 23, 19 + bob, 'P');
      line(35, 12 + bob, 33, 19 + bob, 'r');
    } else if (up) {
      poly([[18, 15 + bob], [18, 9 + bob], [21, 4 + bob], [28, 1 + bob], [35, 4 + bob], [39, 10 + bob], [38, 16 + bob], [34, 22 + bob], [22, 22 + bob]], 'K');
      poly([[20, 14 + bob], [20, 9 + bob], [23, 5 + bob], [28, 3 + bob], [33, 5 + bob], [36, 10 + bob], [35, 15 + bob], [32, 20 + bob], [24, 20 + bob]], 'R');

      // Задняя часть капюшона
      poly([[22, 9 + bob], [28, 5 + bob], [34, 9 + bob], [34, 17 + bob], [28, 21 + bob], [22, 17 + bob]], 'r');
      line(28, 6 + bob, 28, 19 + bob, 'P');
      line(23, 11 + bob, 25, 17 + bob, 'R');
      line(33, 11 + bob, 31, 17 + bob, 'R');
      line(28, 20 + bob, 28, 23 + bob, 'K');
    } else {
      poly([[20, 7 + bob], [24, 3 + bob], [31, 2 + bob], [38, 6 + bob], [41, 12 + bob], [40, 18 + bob], [35, 22 + bob], [25, 21 + bob], [20, 16 + bob]], 'K');
      poly([[22, 8 + bob], [25, 5 + bob], [31, 4 + bob], [36, 7 + bob], [39, 12 + bob], [38, 17 + bob], [34, 20 + bob], [26, 19 + bob], [22, 15 + bob]], 'R');
      poly([[24, 7 + bob], [30, 5 + bob], [35, 8 + bob], [37, 12 + bob], [30, 12 + bob]], 'P');

      // Лицо в профиль
      poly([[30, 10 + bob], [39, 11 + bob], [40, 15 + bob], [35, 19 + bob], [29, 18 + bob]], 'l');
      poly([[32, 12 + bob], [38, 13 + bob], [37, 16 + bob], [33, 17 + bob]], 'L');
      put(35, 13 + bob, 'E');
      put(36, 13 + bob, 'S');
      line(30, 19 + bob, 38, 18 + bob, 'K');
      line(23, 10 + bob, 25, 17 + bob, 'P');
    }
    // КОЛЧАН И СТРЕЛЫ — видны со спины и сбоку
    if (up) {
      poly([[34, 21], [42, 23], [44, 40], [40, 45], [34, 42], [32, 27]], 'K');
      poly([[35, 23], [40, 25], [42, 39], [39, 42], [35, 40], [34, 28]], 'L');
      poly([[36, 25], [39, 27], [40, 37], [37, 39]], 's');
      for (let i = 0; i < 3; i++) {                // перья стрел
        line(35 + i * 2, 23, 34 + i * 2, 12, 'K', 2);
        line(35 + i * 2, 21, 34 + i * 2, 13, 'A');
        line(34 + i * 2, 13, 33 + i * 2, 11, 'H');
      }
      line(34, 25, 33, 20, 'G');
      line(38, 26, 37, 20, 'G');
      line(42, 27, 41, 20, 'G');
    } else if (side) {
      poly([[17, 23], [25, 22], [28, 39], [24, 44], [17, 40]], 'K');
      poly([[18, 25], [24, 24], [26, 38], [23, 41], [19, 39]], 'L');
      line(20, 26, 23, 38, 's');
      for (let i = 0; i < 3; i++) {
        line(19 + i * 2, 23, 17 + i * 2, 12, 'K', 2);
        line(19 + i * 2, 22, 17 + i * 2, 13, 'A');
        line(17 + i * 2, 13, 16 + i * 2, 11, 'H');
      }
    }

    // ЛУК — изогнутый, деревянный, с металлическими деталями
    const pull = attacking && phase === 0 ? 4 : 0;  // натяжение тетивы (кадр 0 атаки)
    if (frontal) {
      const cur = down ? 8 : 7;
      line(46, 20, 46 + cur, 27, 'K', 3);
      line(46 + cur, 27, 46 + cur, 40, 'K', 3);
      line(46 + cur, 40, 46, 49, 'K', 3);
      line(46, 20, 46 + cur, 27, 'G', 2);
      line(46 + cur, 27, 46 + cur, 40, 'T', 2);
      line(46 + cur, 40, 46, 49, 'G', 2);
      line(46, 20, 46, 49, 'C');
    } else {
      line(43, 17, 51, 24, 'K', 3);
      line(51, 24, 53, 34, 'K', 3);
      line(53, 34, 51, 44, 'K', 3);
      line(51, 44, 43, 49, 'K', 3);
      line(43, 17, 51, 24, 'G', 2);
      line(51, 24, 53, 34, 'T', 2);
      line(53, 34, 51, 44, 'G', 2);
      line(51, 44, 43, 49, 'G', 2);
    }

    // ТЕТИВА — натянутая при атаке
    if (frontal) {
      const sx = 40 - pull;
      line(46, 20, sx, 34, 'K');
      line(sx, 34, 46, 49, 'A');
      if (attacking && phase === 0) line(sx, 34, 31, 31, 'H');
    } else {
      const sx = 38 - pull;
      line(43, 17, sx, 34, 'K');
      line(sx, 34, 43, 49, 'A');
      if (attacking && phase === 0) line(sx, 34, 29, 31, 'H');
    }
    // СТРЕЛА — на луке, либо выпущена на кадре 1 атаки
    if (attacking && phase === 1) {
      if (frontal) {
        line(15, 17, 48, 12, 'K', 2);
        line(16, 16, 47, 11, 'M');
        line(47, 11, 52, 10, 'W');
        line(15, 17, 11, 13, 'K', 2);
        line(15, 17, 11, 21, 'K', 2);
      } else {
        line(32, 31, 53, 18, 'K', 2);
        line(33, 30, 52, 17, 'M');
        line(52, 17, 55, 15, 'W');
        line(32, 31, 28, 27, 'K', 2);
        line(32, 31, 29, 36, 'K', 2);
      }
    } else if (frontal) {
      line(29, 33, 47, 34, 'K', 2);
      line(30, 33, 46, 34, 'M');
      line(46, 34, 50, 34, 'W');
      line(29, 33, 25, 30, 'K');
      line(29, 33, 25, 36, 'K');
    } else {
      line(29, 32, 50, 31, 'K', 2);
      line(30, 32, 49, 31, 'M');
      line(49, 31, 53, 30, 'W');
      line(29, 32, 25, 29, 'K');
      line(29, 32, 25, 35, 'K');
    }

    // РУКИ, ПЕРЧАТКИ И КИСТИ
    if (frontal) {
      ellipse(14, 42, 3, 3, 'K');
      ellipse(14, 41, 2, 2, 'L');
      ellipse(42, 42, 3, 3, 'K');
      ellipse(42, 41, 2, 2, 'L');
      line(12, 41, 16, 41, 'S');
      line(40, 41, 44, 41, 'S');
      if (attacking && phase === 0) {              // рука тянет тетиву к лицу
        line(42, 39, 35, 31, 'K', 3);
        line(41, 38, 35, 32, 'L', 2);
        ellipse(35, 31, 3, 3, 'K');
        ellipse(35, 31, 2, 2, 'L');
      }
    } else {
      ellipse(21, 41, 3, 3, 'K');
      ellipse(21, 40, 2, 2, 'L');
      ellipse(42, 41, 3, 3, 'K');
      ellipse(42, 40, 2, 2, 'L');
      if (attacking && phase === 0) {
        line(42, 39, 34, 31, 'K', 3);
        line(41, 38, 35, 32, 'L', 2);
        ellipse(34, 31, 3, 3, 'K');
        ellipse(34, 31, 2, 2, 'L');
      }
    }

    // ДЕКОРАТИВНЫЕ ДЕТАЛИ: пряжки, заклёпки, наручи, вставки
    put(19, 27, 'Y');
    put(37, 27, 'Y');
    put(22, 43, 'T');
    put(34, 43, 'T');
    line(13, 35, 17, 36, 'G');
    line(39, 35, 43, 36, 'G');
    line(15, 37, 17, 38, 'A');
    line(40, 37, 42, 38, 'A');

    // буфер -> строки спрайта; 'left' — зеркало 'right' (разворот готовых строк)
    if (mirror) for (let y = 0; y < H; y++) G[y].reverse();
    const rows = new Array(H);
    for (let y = 0; y < H; y++) rows[y] = G[y].join('');
    G = null;
    return rows;
  }
  // ---- 20 кадров: 4 ракурса × (idle 1 + walk 2 + attack 2). Кадры — функции: движок вызовет их один раз ----
  const DIRS = ['down', 'up', 'left', 'right'];
  const ACTS = { idle: 1, walk: 2, attack: 2 };
  const frames = {};
  for (let di = 0; di < DIRS.length; di++) {
    for (const act in ACTS) {
      const list = [];
      for (let ph = 0; ph < ACTS[act]; ph++) {
        list.push((function (dd, aa, pp) { return function () { return afFrame(dd, aa, pp); }; })(DIRS[di], act, ph));
      }
      frames[act + '_' + DIRS[di]] = list;
    }
  }

  RPGModel('archer_hd', {
    name: 'ЛУЧНИК HD',
    kind: 'hero',
    scale: 0.5,                                // арт-пиксель ×0.5, ×2 множитель героев -> спрайт 56x64 px
    size: 1.125,                               // рост как у остальных героев: 56x64 -> 63x72 px
    frameWidth: W, frameHeight: H,             // сетка арта (для паспорта модели в редакторе)

    pal: PAL,
    fps: { idle: 2, walk: 7, attack: 9 },

    frames: frames
  });
})();







