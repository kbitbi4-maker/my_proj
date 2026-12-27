/* ===================== ФОН И ЛОКАЦИИ ===================== */

let GY = GROUND_Y;                     // экранная линия земли для фона/погоды (едет за камерой по высоте)
/* ===================== ФОН И ЛОКАЦИИ ===================== */
function px(x, y, w, h, col) {
  ctx.fillStyle = col;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

function pxCircle(cx, cy, r, col) {
  ctx.fillStyle = col;
  for (let dy = -r; dy < r; dy += 4) {
    const hw = Math.sqrt(Math.max(0, r * r - dy * dy));
    ctx.fillRect(Math.round(cx - hw), Math.round(cy + dy), Math.round(hw * 2), 4);
  }
}

// Ступенчатый холм
function pxHill(cx, baseY, rw, rh, col) {
  ctx.fillStyle = col;
  const steps = 8, sh = rh / steps;
  for (let i = 0; i < steps; i++) {
    const t = (i + 0.5) / steps;
    const hw = rw * Math.sqrt(1 - t * t);
    ctx.fillRect(Math.round(cx - hw), Math.round(baseY - (i + 1) * sh), Math.round(hw * 2), Math.ceil(sh) + 1);
  }
}

// Бархан: дюна-треугольник с острым гребнем и ступенчатыми склонами
// (левый склон светлее — солнце в песчаном биоме слева)
function pxDune(cx, baseY, rw, rh, lit, shade) {
  const steps = Math.max(4, Math.round(rh / 8)), sh = rh / steps;
  for (let i = 0; i < steps; i++) {
    const hw = rw * (1 - i / steps);
    const y = Math.round(baseY - (i + 1) * sh);
    const w = Math.round(hw * 2), h = Math.ceil(sh) + 1;
    const wl = Math.round(w * 0.62);
    ctx.fillStyle = lit;
    ctx.fillRect(Math.round(cx - hw), y, wl, h);
    ctx.fillStyle = shade;
    ctx.fillRect(Math.round(cx - hw + wl), y, w - wl, h);
  }
}

// Ступенчатая пирамида (пик)
function pxPeak(cx, baseY, rw, rh, col) {
  ctx.fillStyle = col;
  const steps = Math.max(3, Math.round(rh / 9)), sh = rh / steps;
  for (let i = 0; i < steps; i++) {
    const hw = rw * (1 - i / steps);
    ctx.fillRect(Math.round(cx - hw), Math.round(baseY - (i + 1) * sh), Math.round(hw * 2), Math.ceil(sh) + 1);
  }
}

function pxMesa(x, baseY, w, h, col) {
  px(x, baseY - h, w, h, col);
  px(x - 8, baseY - h, w + 16, 10, col);
  px(x + 12, baseY - h * 0.62, w - 24, 8, col);
  px(x - 4, baseY - h * 0.3, w + 8, 8, col);
}

function pxPalm(x, baseY, h) {
  const trunk = '#14493b', leaf = '#1d6b52', leaf2 = '#2a8a67';
  const ty = baseY - h;                 // верхушка ствола
  px(x - 6, ty, 12, h, trunk);
  px(x - 46, ty + 22, 46, 8, leaf);     // нижние «перья»
  px(x, ty + 22, 46, 8, leaf);
  px(x - 58, ty + 10, 58, 10, leaf);
  px(x, ty + 10, 58, 10, leaf);
  px(x - 34, ty - 4, 34, 12, leaf2);
  px(x, ty - 4, 34, 12, leaf2);
  px(x - 12, ty - 16, 24, 16, leaf2);   // макушка
}

function pxCactus(x, baseY, h, col) {
  px(x, baseY - h, 14, h, col);
  px(x - 16, baseY - h * 0.62, 16, 10, col);
  px(x - 16, baseY - h * 0.62 - 22, 10, 30, col);
  px(x + 14, baseY - h * 0.44, 18, 10, col);
  px(x + 22, baseY - h * 0.44 - 18, 10, 26, col);
}

function bgJungle(cam, t) {
  px(0, 0, VW, 128, '#3ea98a');
  px(0, 128, VW, 122, '#7ed1a0');
  px(0, 250, VW, GY - 250, '#bfe9c2');
  const sx = wrap(660 - cam * 0.03, 1500) - 200;
  pxCircle(sx, 86, 38, '#f7f2a4');
  pxCircle(sx, 86, 26, '#fffcd2');
  let off = wrap(cam * 0.14, 460);
  for (let x = -off - 460; x < VW + 460; x += 460) pxHill(x + 240, GY - 8, 280, 150, '#2f8b6f');
  off = wrap(cam * 0.26, 340);
  for (let x = -off - 340; x < VW + 340; x += 340) pxHill(x + 170, GY - 4, 210, 95, '#226b5a');
  off = wrap(cam * 0.48, 420);
  for (let x = -off - 420; x < VW + 420; x += 420) {
    pxPalm(x + 110, GY, 150);
    pxPalm(x + 290, GY, 112);
    pxPalm(x + 380, GY, 88);
  }
}

function groundJungle(cam, t) {
  px(0, GY, VW, VH - GY, '#2e7a3f');
  px(0, GY, VW, 12, '#55b65c');
  px(0, GY + 12, VW, 4, '#3c9148');
  const p = 108, off = wrap(cam, p);
  for (let x = -off - p; x < VW + p; x += p) {
    px(x + 6, GY - 8, 4, 8, '#55b65c');
    px(x + 14, GY - 14, 4, 14, '#6bcc70');
    px(x + 62, GY - 10, 4, 10, '#55b65c');
    px(x + 16, GY + 30, 24, 4, '#24622f');
    px(x + 58, GY + 50, 18, 4, '#24622f');
    px(x + 30, GY + 70, 30, 4, '#1f5528');
    px(x + 80, GY + 40, 10, 4, '#1f5528');
  }
}

function bgDesert(cam, t) {
  px(0, 0, VW, 118, '#6b3a72');
  px(0, 118, VW, 112, '#c85f45');
  px(0, 230, VW, GY - 230, '#eda85f');
  const sx = wrap(200 - cam * 0.03, 1600) - 200;
  pxCircle(sx, 242, 52, '#ffd98a');
  pxCircle(sx, 242, 38, '#ffeeb8');
  let off = wrap(cam * 0.13, 560);
  for (let x = -off - 560; x < VW + 560; x += 560) {
    pxMesa(x + 150, GY - 6, 170, 140, '#8f4a5a');
    pxMesa(x + 420, GY - 6, 100, 86, '#8f4a5a');
  }
  off = wrap(cam * 0.27, 440);
  for (let x = -off - 440; x < VW + 440; x += 440) {
    pxMesa(x + 90, GY - 2, 120, 74, '#5e2f40');
    pxMesa(x + 300, GY - 2, 74, 46, '#5e2f40');
    pxCactus(x + 226, GY, 56, '#3f2238');
  }
}

function groundDesert(cam, t) {
  px(0, GY, VW, VH - GY, '#b8763f');
  px(0, GY, VW, 12, '#e6b877');
  px(0, GY + 12, VW, 4, '#c98a4b');
  const p = 120, off = wrap(cam, p);
  for (let x = -off - p; x < VW + p; x += p) {
    px(x + 10, GY + 32, 26, 4, '#8f5527');
    px(x + 64, GY + 54, 18, 4, '#8f5527');
    px(x + 40, GY + 74, 32, 4, '#7a4520');
    px(x + 86, GY - 8, 16, 4, '#e9e3cf');
    px(x + 88, GY - 12, 4, 8, '#e9e3cf');
  }
}

function bgIce(cam, t) {
  px(0, 0, VW, 112, '#0b1730');
  px(0, 112, VW, 110, '#16274d');
  px(0, 222, VW, GY - 222, '#2c4a7d');
  for (let i = 0; i < 70; i++) {
    const sx = wrap(i * 149.7 - cam * 0.04, VW + 80) - 40;
    const sy = (i * 67) % 190;
    const tw = 0.55 + 0.45 * Math.sin(t * 2.2 + i * 1.7);
    ctx.globalAlpha = 0.25 + 0.55 * Math.max(0, tw);
    px(sx, sy, 4, 4, '#dff0ff');
  }
  ctx.globalAlpha = 1;
  const mx = wrap(660 - cam * 0.03, 1700) - 100;
  pxCircle(mx, 84, 36, '#e9f3ff');
  pxCircle(mx - 14, 76, 30, '#0b1730');
  let off = wrap(cam * 0.12, 420);
  for (let x = -off - 420; x < VW + 420; x += 420) {
    pxPeak(x + 130, GY - 6, 190, 235, '#1d3863');
    pxPeak(x + 330, GY - 6, 140, 170, '#1d3863');
    pxPeak(x + 330, GY - 6 - 170 + 26, 140 * 26 / 170, 26, '#3a5f96');
  }
  off = wrap(cam * 0.26, 340);
  for (let x = -off - 340; x < VW + 340; x += 340) {
    pxPeak(x + 90, GY - 2, 130, 150, '#2b4f86');
    pxPeak(x + 90, GY - 2 - 150 + 34, 130 * 34 / 150, 34, '#cfe6ff');
    pxPeak(x + 240, GY - 2, 92, 100, '#2b4f86');
    pxPeak(x + 240, GY - 2 - 100 + 24, 92 * 24 / 100, 24, '#cfe6ff');
  }
}

function groundIce(cam, t) {
  px(0, GY, VW, VH - GY, '#8fb6dc');
  px(0, GY, VW, 12, '#e6f4ff');
  px(0, GY + 12, VW, 4, '#b6d5ef');
  const p = 132, off = wrap(cam, p);
  for (let x = -off - p; x < VW + p; x += p) {
    px(x + 12, GY + 34, 30, 4, '#7aa3cc');
    px(x + 70, GY + 56, 20, 4, '#7aa3cc');
    px(x + 44, GY + 76, 34, 4, '#6d93bb');
    px(x + 90, GY - 10, 8, 10, '#e6f4ff');
    px(x + 100, GY - 18, 8, 18, '#f4fbff');
  }
}

/* ---- Фоны и земля 7 новых биомов ---- */
function bgVolcano(cam, t) {
  px(0, 0, VW, 120, '#2a0d16');
  px(0, 120, VW, 110, '#5c1a1e');
  px(0, 230, VW, GY - 230, '#a3332a');
  const sx = wrap(620 - cam * 0.03, 1600) - 200;
  pxCircle(sx, 90, 34, '#ff7a3a'); pxCircle(sx, 90, 22, '#ffd98a');
  let off = wrap(cam * 0.12, 520);
  for (let x = -off - 520; x < VW + 520; x += 520) {
    pxPeak(x + 180, GY - 6, 230, 230, '#4a1418');
    px(x + 164, GY - 242, 32, 10, '#ff6a2a');
    px(x + 196, GY - 186, 8, 64, '#ff6a2a');
    pxPeak(x + 400, GY - 6, 150, 140, '#3a1014');
  }
  off = wrap(cam * 0.26, 360);
  for (let x = -off - 360; x < VW + 360; x += 360) {
    pxPeak(x + 120, GY - 2, 130, 110, '#2a0a0e');
    px(x + 112, GY - 116, 16, 14, '#ff8a3a');
  }
}
function groundVolcano(cam, t) {
  px(0, GY, VW, VH - GY, '#2e1a1a');
  px(0, GY, VW, 12, '#5a3030');
  px(0, GY + 12, VW, 4, '#3e2222');
  const p = 120, off = wrap(cam, p);
  for (let x = -off - p; x < VW + p; x += p) {
    px(x + 14, GY + 34, 28, 4, '#ff6a2a');
    px(x + 52, GY + 58, 16, 4, '#c94a1a');
    px(x + 82, GY + 78, 22, 4, '#7a2a18');
    px(x + 30, GY - 6, 10, 6, '#4a2424');
  }
}

function bgBarhan(cam, t) {
  px(0, 0, VW, 130, '#e88a4a');
  px(0, 130, VW, 110, '#f2b06a');
  px(0, 240, VW, GY - 240, '#f7d79a');
  const sx = wrap(180 - cam * 0.02, 1700) - 200;
  pxCircle(sx, 96, 60, '#fff0b0'); pxCircle(sx, 96, 44, '#fffbe0');
  // барханы: треугольные дюны с острым гребнем (дальний и ближний планы)
  let off = wrap(cam * 0.1, 600);
  for (let x = -off - 600; x < VW + 600; x += 600) {
    pxDune(x + 200, GY - 4, 420, 132, '#d99a4a', '#c98a3f');
    pxDune(x + 520, GY - 4, 300, 88, '#d99a4a', '#c98a3f');
  }
  off = wrap(cam * 0.24, 480);
  for (let x = -off - 480; x < VW + 480; x += 480) {
    pxDune(x + 140, GY - 2, 300, 104, '#c47f36', '#b07030');
    pxDune(x + 400, GY - 2, 210, 66, '#c47f36', '#b07030');
    pxCactus(x + 300, GY, 46, '#8a5a2a');
  }
}
function groundBarhan(cam, t) {
  px(0, GY, VW, VH - GY, '#c98a44');
  px(0, GY, VW, 12, '#f2c97a');
  px(0, GY + 12, VW, 4, '#b07a38');
  const p = 96, off = wrap(cam, p);
  for (let x = -off - p; x < VW + p; x += p) {
    px(x + 10, GY + 34, 46, 4, '#a86e30');
    px(x + 54, GY + 56, 26, 4, '#93602a');
    px(x + 26, GY + 76, 34, 4, '#8a5826');
  }
}

function bgForest(cam, t) {
  px(0, 0, VW, 120, '#12301e');
  px(0, 120, VW, 120, '#1e4a2a');
  px(0, 240, VW, GY - 240, '#2f6a3a');
  let off = wrap(cam * 0.08, 480);
  for (let x = -off - 480; x < VW + 480; x += 480) pxHill(x + 200, GY - 4, 360, 210, '#1c3f28');
  off = wrap(cam * 0.2, 300);
  for (let x = -off - 300; x < VW + 300; x += 300) {
    px(x + 60, GY - 190, 16, 190, '#2a1c12');
    pxHill(x + 68, GY - 170, 74, 96, '#23582f');
    px(x + 200, GY - 140, 12, 140, '#241810');
    pxHill(x + 206, GY - 126, 56, 74, '#1c4a28');
  }
  off = wrap(cam * 0.42, 260);
  for (let x = -off - 260; x < VW + 260; x += 260) {
    px(x + 40, GY - 110, 10, 110, '#1a120c');
    pxHill(x + 45, GY - 96, 40, 60, '#2f6a3a');
  }
}
function groundForest(cam, t) {
  px(0, GY, VW, VH - GY, '#2a4a24');
  px(0, GY, VW, 12, '#4a7a34');
  px(0, GY + 12, VW, 4, '#35592a');
  const p = 104, off = wrap(cam, p);
  for (let x = -off - p; x < VW + p; x += p) {
    px(x + 6, GY - 8, 4, 8, '#4a7a34');
    px(x + 12, GY - 14, 4, 14, '#5f9442');
    px(x + 58, GY - 10, 4, 10, '#4a7a34');
    px(x + 20, GY + 34, 30, 4, '#1e3a1c');
    px(x + 64, GY + 58, 20, 4, '#1e3a1c');
  }
}

function bgMountain(cam, t) {
  px(0, 0, VW, 116, '#3a5a86');
  px(0, 116, VW, 110, '#6d90b8');
  px(0, 226, VW, GY - 226, '#a9c1d8');
  let off = wrap(cam * 0.06, 700);
  for (let x = -off - 700; x < VW + 700; x += 700) {
    pxPeak(x + 220, GY - 4, 300, 280, '#4c5f78');
    pxPeak(x + 220, GY - 224, 300 * 60 / 280, 60, '#dfeaf5');
    pxPeak(x + 560, GY - 4, 220, 200, '#556b86');
  }
  off = wrap(cam * 0.18, 420);
  for (let x = -off - 420; x < VW + 420; x += 420) {
    pxPeak(x + 120, GY - 2, 210, 170, '#3d4d63');
    pxPeak(x + 120, GY - 136, 210 * 36 / 170, 36, '#c9d8e8');
    pxPeak(x + 330, GY - 2, 150, 110, '#35455a');
  }
  off = wrap(cam * 0.1 + t * 8, 900);
  for (let x = -off - 900; x < VW + 900; x += 900) {
    px(x + 100, 70, 90, 12, '#dbe8f4'); px(x + 130, 58, 50, 14, '#eef5fc');
    px(x + 520, 110, 70, 10, '#dbe8f4');
  }
}
function groundMountain(cam, t) {
  px(0, GY, VW, VH - GY, '#4a5568');
  px(0, GY, VW, 12, '#8a98ab');
  px(0, GY + 12, VW, 4, '#66748a');
  const p = 116, off = wrap(cam, p);
  for (let x = -off - p; x < VW + p; x += p) {
    px(x + 16, GY + 34, 26, 4, '#39445a');
    px(x + 60, GY + 56, 20, 4, '#39445a');
    px(x + 40, GY + 78, 34, 4, '#2f3a4c');
    px(x + 86, GY - 8, 12, 8, '#8a98ab');
  }
}

function bgAcid(cam, t) {
  px(0, 0, VW, 124, '#1a2a14');
  px(0, 124, VW, 112, '#31481c');
  px(0, 236, VW, GY - 236, '#5e7a26');
  const sx = wrap(520 - cam * 0.03, 1600) - 200;
  pxCircle(sx, 96, 46, '#b6e04a'); pxCircle(sx, 96, 32, '#e6ff8a');
  let off = wrap(cam * 0.12, 460);
  for (let x = -off - 460; x < VW + 460; x += 460) {
    pxHill(x + 160, GY - 4, 260, 150, '#3a5220');
    px(x + 130, GY - 90, 60, 12, '#7ad43a');
    pxHill(x + 380, GY - 4, 180, 100, '#2f441a');
  }
  off = wrap(cam * 0.28, 320);
  for (let x = -off - 320; x < VW + 320; x += 320) {
    px(x + 60, GY - 120, 14, 120, '#22300f');
    px(x + 60, GY - 132, 54, 14, '#22300f');
    px(x + 100, GY - 118, 8, 40, '#7ad43a');
    px(x + 220, GY - 80, 10, 80, '#1c2810');
  }
}
function groundAcid(cam, t) {
  px(0, GY, VW, VH - GY, '#3c4a1c');
  px(0, GY, VW, 12, '#7a9a34');
  px(0, GY + 12, VW, 4, '#55692a');
  const p = 112, off = wrap(cam, p);
  for (let x = -off - p; x < VW + p; x += p) {
    px(x + 12, GY + 34, 30, 4, '#2a3514');
    px(x + 58, GY + 56, 18, 4, '#8ad43a');
    px(x + 36, GY + 76, 28, 4, '#2a3514');
    px(x + 88, GY - 8, 10, 8, '#7a9a34');
  }
}

function bgMoon(cam, t) {
  px(0, 0, VW, 140, '#05060f');
  px(0, 140, VW, 100, '#0d1124');
  px(0, 240, VW, GY - 240, '#1e2340');
  for (let i = 0; i < 80; i++) {
    const sx = wrap(i * 137.3 - cam * 0.02, VW + 60) - 30;
    const sy = (i * 53) % 230;
    ctx.globalAlpha = 0.35 + 0.55 * Math.abs(Math.sin(t * 1.6 + i));
    px(sx, sy, 2, 2, '#e8f0ff');
  }
  ctx.globalAlpha = 1;
  const ex = wrap(640 - cam * 0.025, 1800) - 200;
  pxCircle(ex, 120, 66, '#3a7ad4'); pxCircle(ex + 14, 112, 54, '#4f9ae8');
  pxCircle(ex - 20, 106, 16, '#3f8a3a'); pxCircle(ex + 22, 138, 12, '#e8e8d0');
  let off = wrap(cam * 0.1, 520);
  for (let x = -off - 520; x < VW + 520; x += 520) {
    pxHill(x + 180, GY - 4, 300, 120, '#2c3358');
    pxHill(x + 430, GY - 4, 220, 78, '#2c3358');
    pxCircle(x + 200, GY - 60, 16, '#232a4a');
  }
  off = wrap(cam * 0.24, 380);
  for (let x = -off - 380; x < VW + 380; x += 380) {
    pxHill(x + 110, GY - 2, 200, 76, '#363e66');
    pxHill(x + 300, GY - 2, 130, 46, '#363e66');
  }
}
function groundMoon(cam, t) {
  px(0, GY, VW, VH - GY, '#6a6f8a');
  px(0, GY, VW, 12, '#9a9fb8');
  px(0, GY + 12, VW, 4, '#7e83a0');
  const p = 128, off = wrap(cam, p);
  for (let x = -off - p; x < VW + p; x += p) {
    px(x + 14, GY + 34, 28, 4, '#565b74');
    px(x + 66, GY + 58, 20, 4, '#565b74');
    px(x + 40, GY + 78, 34, 4, '#4e536a');
    pxCircle(x + 100, GY + 40, 10, '#5e6480');
  }
}

function bgShip(cam, t) {
  px(0, 0, VW, 150, '#0c1220');
  px(0, 150, VW, 120, '#18243a');
  px(0, 270, VW, GY - 270, '#243450');
  let off = wrap(cam * 0.1, 260);
  for (let x = -off - 260; x < VW + 260; x += 260) {
    px(x + 30, 40, 150, 70, '#060a14');
    for (let i = 0; i < 12; i++) {
      ctx.globalAlpha = 0.4 + 0.6 * Math.abs(Math.sin(t * 1.3 + i + x * 0.01));
      px(x + 40 + ((i * 37) % 130), 48 + ((i * 23) % 54), 2, 2, '#dff0ff');
    }
    ctx.globalAlpha = 1;
    px(x + 20, 34, 170, 8, '#3a4c6a');
    px(x + 20, 110, 170, 8, '#3a4c6a');
  }
  off = wrap(cam * 0.22, 200);
  for (let x = -off - 200; x < VW + 200; x += 200) {
    px(x + 20, 170, 140, 110, '#1e2c44');
    px(x + 34, 190, 40, 60, '#2f4464');
    px(x + 100, 190, 40, 60, '#2f4464');
    px(x + 78, 168, 16, 12, '#ff4a3a');
  }
  off = wrap(cam * 0.42, 240);
  for (let x = -off - 240; x < VW + 240; x += 240) {
    px(x + 30, 286, 150, 62, '#182640');
    px(x + 50, 296, 30, 42, '#0a1018');
    px(x + 130, 296, 30, 42, '#0a1018');
  }
}
function groundShip(cam, t) {
  px(0, GY, VW, VH - GY, '#2a3a56');
  px(0, GY, VW, 12, '#6a80a4');
  px(0, GY + 12, VW, 4, '#44597c');
  const p = 64, off = wrap(cam, p);
  for (let x = -off - p; x < VW + p; x += p) {
    px(x + 2, GY + 26, 2, 4, '#1c2a42');
    px(x + 30, GY + 60, 4, 4, '#ffd85a');
    px(x + 10, GY + 60, 8, 4, '#3f5478');
    px(x, GY + 20, p - 4, 4, '#33486a');
  }
}

// ---- Миры: последовательность уровней генерируется процедурно ----
// 10 биомов: 3 базовых + 7 новых. У каждого свой пул монстров, босс,
// погода, музыка и опасный ландшафт (лужи/пропасти, которые надо перепрыгивать).
// terrain — палитра рельефа (ярусов и обрывов) биома (kind: grass/sand/rock/ice/lava/moon/ship);
// hazard.pad — чем засыпаны широкие озёра: 'lily' кувшинки, 'floe' льдины, 'stone' камни над лавой.
const WORLDS = [
  { name: 'Изумрудные джунгли', pool: ['slime', 'slime', 'hedgehog', 'mushroom', 'mushroom', 'hornet', 'bogWolf'],
    boss: 'toad', weather: 'pollen', bg: bgJungle, ground: groundJungle, sky: '#3ea98a', weatherColor: '#f2f7a8', music: 'jungle',
    terrain: { kind: 'grass', top: '#55b65c', top2: '#6bcc70', edge: '#3c9148', body: '#6b4a2a', body2: '#52381e', dark: '#3a2814' },
    hazard: { name: 'БОЛОТО', kind: 'liquid', pad: 'lily', deep: '#0f2a18', body: '#2f8a4c', surf: '#7ed1a0', bubb: '#c8f5d0', edge: '#2a1c12', pebbles: true } },
  { name: 'Костяная пустошь', pool: ['scorpion', 'skeleton', 'vulture', 'scorpion', 'skeleton', 'hyena'],
    boss: 'titan', weather: 'dust', bg: bgDesert, ground: groundDesert, sky: '#6b3a72', weatherColor: '#ffd9a0', music: 'desert',
    terrain: { kind: 'sand', top: '#e6b877', top2: '#f7dca8', edge: '#d9a860', body: '#7a5228', body2: '#9a6a3a', dark: '#5a3a1c' },
    hazard: { name: 'ЗЫБУЧИЕ ПЕСКИ', kind: 'sand', deep: '#7a4f1e', body: '#c08a44', surf: '#f2d08a', bubb: '#ffe8b8', edge: '#a8743a' } },
  { name: 'Ледяные пики', pool: ['wolf', 'golem', 'wasp', 'wolf', 'golem', 'penguin'],
    boss: 'wyrm', weather: 'snow', bg: bgIce, ground: groundIce, sky: '#0b1730', weatherColor: '#ffffff', music: 'ice',
    terrain: { kind: 'ice', top: '#e6f4ff', top2: '#ffffff', edge: '#bfe8ff', body: '#8fb6dc', body2: '#6d93bb', dark: '#4a6f9c' },
    hazard: { name: 'ЛЕДЯНАЯ ПОЛЫНЬЯ', kind: 'liquid', pad: 'floe', deep: '#08182e', body: '#2c5a8c', surf: '#bfe8ff', bubb: '#eaf8ff', edge: '#cfe6ff' } },
  { name: 'Лавовое жерло', pool: ['lavaImp', 'lavaImp', 'magmaBat', 'lavaImp', 'salamander'],
    boss: 'ifrit', weather: 'embers', bg: bgVolcano, ground: groundVolcano, sky: '#2a0d16', weatherColor: '#ffb347', music: 'volcano',
    terrain: { kind: 'lava', top: '#5a3030', top2: '#7a4038', edge: '#ff6a2a', body: '#2e1a1a', body2: '#241414', dark: '#160c0c' },
    hazard: { name: 'ЛАВОВАЯ ЛУЖА', kind: 'liquid', pad: 'stone', deep: '#1a0806', body: '#ff5a1a', surf: '#ffd24a', bubb: '#fff0a0', edge: '#4a2c22' } },
  { name: 'Барханы', pool: ['sandWorm', 'scorpion', 'sandWorm', 'duneHawk'],
    boss: 'colossus', weather: 'sand', bg: bgBarhan, ground: groundBarhan, sky: '#e88a4a', weatherColor: '#ffe0a0', music: 'barhan',
    terrain: { kind: 'sand', top: '#f2c878', top2: '#ffe4a8', edge: '#f0c070', body: '#966a2e', body2: '#b8843c', dark: '#6e4c20' },
    hazard: { name: 'ЗЫБУЧИЕ ПЕСКИ', kind: 'sand', deep: '#805420', body: '#cc964c', surf: '#f6d896', bubb: '#fff0c0', edge: '#b07c3a' } },
  { name: 'Гиблый лес', pool: ['fspider', 'treant', 'fspider', 'treant', 'firefly'],
    boss: 'elder', weather: 'leaves', bg: bgForest, ground: groundForest, sky: '#12301e', weatherColor: '#a8e08a', music: 'forest',
    terrain: { kind: 'grass', top: '#4a7a34', top2: '#5f9442', edge: '#35592a', body: '#4a3a24', body2: '#35291a', dark: '#241b10' },
    hazard: { name: 'ЛЕСНОЕ ОЗЕРО', kind: 'liquid', pad: 'lily', deep: '#0e2418', body: '#1e5a4a', surf: '#63c0a0', bubb: '#b6f0e0', edge: '#2a3a22', pebbles: true } },
  { name: 'Каменные кряжи', pool: ['troll', 'eagle', 'troll', 'rockling'],
    boss: 'skyrage', weather: 'rocks', bg: bgMountain, ground: groundMountain, sky: '#3a5a86', weatherColor: '#dbe8f4', music: 'mountain',
    terrain: { kind: 'rock', top: '#8a98ab', top2: '#b6c4d4', edge: '#a8b6c8', body: '#5b6678', body2: '#48536a', dark: '#333c4e' },
    hazard: { name: 'ГОРНАЯ ПРОПАСТЬ', kind: 'chasm', bgc: '#a9c1d8', deep: '#5b7496', edge: '#7a8698' } },
  { name: 'Кислотные топи', pool: ['acidSlug', 'toxicFly', 'acidSlug', 'toxicFly', 'acidBeetle'],
    boss: 'hydra', weather: 'acid', bg: bgAcid, ground: groundAcid, sky: '#1a2a14', weatherColor: '#c8ff6a', music: 'acid',
    terrain: { kind: 'grass', top: '#7a9a34', top2: '#9abd4a', edge: '#55692a', body: '#3c4a1c', body2: '#2c3814', dark: '#1c240c' },
    hazard: { name: 'КИСЛОТНОЕ ОЗЕРО', kind: 'liquid', pad: 'lily', deep: '#14200a', body: '#7ac42a', surf: '#d9ff7a', bubb: '#f2ffb0', edge: '#37481a' } },
  { name: 'Лунные пустоши', pool: ['moonAlien', 'ghost', 'moonAlien', 'moonBoulder'],
    boss: 'reaper', weather: 'stars', bg: bgMoon, ground: groundMoon, sky: '#05060f', weatherColor: '#e8f0ff', music: 'moon',
    terrain: { kind: 'moon', top: '#9a9fb8', top2: '#b6bbd0', edge: '#7e83a0', body: '#6a6f8a', body2: '#565b74', dark: '#3a3e56' },
    hazard: { name: 'ЛУННЫЙ КРАТЕР', kind: 'chasm', bgc: '#1e2340', deep: '#0d1124', edge: '#8a90a8', stars: true } },
  { name: 'Космический корабль', pool: ['android', 'drone', 'moonAlien', 'android', 'drone', 'loaderBot'],
    boss: 'shipai', weather: 'stars', bg: bgShip, ground: groundShip, sky: '#0c1220', weatherColor: '#7dfbff', music: 'ship',
    terrain: { kind: 'ship', top: '#6a80a4', top2: '#8fa8cc', edge: '#7dfbff', body: '#33486a', body2: '#243450', dark: '#141d30' },
    hazard: { name: 'ПРОБОИНА В КОРПУСЕ', kind: 'chasm', bgc: '#243450', deep: '#141d30', edge: '#6a80a4', stars: true } }
];
const RUN_LEVELS = 24;                 // буфер процедурных уровней (забег бесконечный, генерируется дальше по ходу)

// ---- Музыка биомов (процедурные чиптюн-треки, WebAudio) ----
const MUSIC = {
  jungle:   { root: 196.00, bpm: 104, wave: 'triangle', sc: [0, 3, 5, 7, 10], mel: [0, 2, 4, 3, 0, 2, 5, 4, 0, 2, 4, 3, 2, 0, -1, -1], bass: [0, 0, 3, 2] },
  desert:   { root: 164.81, bpm: 92,  wave: 'square',   sc: [0, 1, 4, 5, 7, 8, 10], mel: [0, 1, 3, 4, 3, 1, 0, -1, 2, 3, 4, 6, 4, 3, 1, -1], bass: [0, 0, 1, 3] },
  ice:      { root: 220.00, bpm: 100, wave: 'sine',     sc: [0, 2, 3, 7, 8, 12], mel: [0, 2, 3, 5, 4, 3, 2, 0, 1, 2, 3, 5, 4, 2, 1, -1], bass: [0, 0, 2, 1] },
  volcano:  { root: 130.81, bpm: 118, wave: 'sawtooth', sc: [0, 1, 3, 5, 7, 8, 10], mel: [0, -1, 2, 3, 4, 3, 2, 1, 0, -1, 2, 4, 5, 4, 2, 0], bass: [0, 0, 1, 0] },
  barhan:   { root: 155.56, bpm: 98,  wave: 'triangle', sc: [0, 2, 3, 5, 7, 9, 10], mel: [0, 2, 4, 5, 4, 2, 0, -1, 1, 3, 4, 6, 4, 3, 1, -1], bass: [0, 2, 0, 1] },
  forest:   { root: 174.61, bpm: 108, wave: 'triangle', sc: [0, 2, 4, 7, 9, 12], mel: [0, 1, 2, 4, 3, 2, 1, 0, 2, 3, 4, 5, 4, 2, 1, -1], bass: [0, 0, 3, 2] },
  mountain: { root: 138.59, bpm: 90,  wave: 'square',   sc: [0, 2, 3, 5, 7, 10], mel: [0, -1, 2, 4, 3, 2, 0, -1, 1, 2, 4, 5, 4, 2, 0, -1], bass: [0, 0, 1, 2] },
  acid:     { root: 185.00, bpm: 122, wave: 'sawtooth', sc: [0, 1, 4, 6, 7, 8, 11], mel: [0, 2, 1, 3, 2, 4, 3, 5, 4, 3, 2, 1, 0, -1, 1, -1], bass: [0, 1, 0, 2] },
  moon:     { root: 207.65, bpm: 84,  wave: 'sine',     sc: [0, 2, 3, 7, 8, 10], mel: [0, -1, 3, 2, -1, 4, 3, -1, 2, -1, 4, 5, 4, -1, 2, -1], bass: [0, 0, 2, 1] },
  ship:     { root: 110.00, bpm: 126, wave: 'square',   sc: [0, 3, 5, 7, 10], mel: [0, 0, 2, 2, 4, 4, 3, 3, 0, 0, 2, 2, 4, 3, 2, -1], bass: [0, 0, 3, 2] }
};

// ---- Сложность: переключается на паузе в любой момент боя ----
const DIFFS = [
  { name: 'ЛЕГКО',  hp: 0.8, dmg: 0.75, spawn: 1.2,  desc: 'враги слабее' },
  { name: 'НОРМА',  hp: 1.0, dmg: 1.0,  spawn: 1.0,  desc: 'как задумано' },
  { name: 'СЛОЖНО', hp: 1.3, dmg: 1.4,  spawn: 0.82, desc: 'враги злее и чаще' }
];
function diffMuls() { return DIFFS[game.diff]; }

// Бесконечная процедурная генерация: миры идут случайно (иногда два одинаковых подряд),
// HP/урон/темп монстров и боссов растут от уровня к уровню, игрок растёт вместе с ними.
const LEVELS = [];
function makeLevel(i, prevWi, forceWi) {
  let wi;
  if (forceWi != null) wi = forceWi;                       // биом задан хостом (клиент сетевой игры)
  else if (i === 0) wi = 0;                                // старт — джунгли
  else do { wi = rndInt(0, WORLDS.length - 1); } while (wi === prevWi && Math.random() < 0.6);
  const w = WORLDS[wi];
  return {
    name: w.name, world: wi, pool: w.pool.slice(), boss: w.boss, weather: w.weather,
    bg: w.bg, ground: w.ground, sky: w.sky, weatherColor: w.weatherColor, music: w.music, hazard: w.hazard, terrain: w.terrain,
    hpMul: Math.round((1 + 0.16 * i) * 100) / 100,
    dmgMul: Math.round((1 + 0.09 * i) * 100) / 100,
    maxAlive: Math.min(5, 2 + Math.floor(i / 2)),
    spawnEvery: Math.max(0.6, 1.55 - 0.07 * i)
  };
}
function ensureLevel(i) {
  while (LEVELS.length <= i) LEVELS.push(makeLevel(LEVELS.length, LEVELS.length ? LEVELS[LEVELS.length - 1].world : -1));
  return LEVELS[i];
}
function genLevels() {
  LEVELS.length = 0;
  for (let i = 0; i < RUN_LEVELS; i++) ensureLevel(i);
}
genLevels();

function drawWeather(lv, cam, t) {
  const col = lv.weatherColor, w = lv.weather;
  const n = w === 'snow' ? 90 : w === 'dust' ? 34 : w === 'embers' ? 46 : w === 'stars' ? 60 :
    w === 'acid' ? 30 : w === 'leaves' ? 30 : w === 'rocks' ? 18 : w === 'sand' ? 40 : 40;
  const up = (w === 'embers' || w === 'acid');
  const fall = (w === 'sand' || w === 'leaves' || w === 'rocks' || w === 'snow');
  for (let i = 0; i < n; i++) {
    const sp = w === 'snow' ? 0.55 : 0.4;
    const x = wrap(i * 97.3 - cam * (sp + (i % 5) * 0.13) + Math.sin(t * (fall ? 1.1 : 1.5) + i) * (fall ? 24 : 12), VW + 40) - 20;
    let y;
    if (up) y = VH - ((i * 53.7 + t * (50 + (i % 7) * 14)) % (VH + 20));
    else if (w === 'stars') y = (i * 47.3) % (GY - 30);
    else y = (i * 61.7 + t * (w === 'sand' ? 120 : 55 + (i % 7) * 12)) % (VH + 20) - 10;
    ctx.globalAlpha = w === 'stars' ? (0.3 + 0.5 * Math.abs(Math.sin(t * 1.5 + i))) : (0.35 + 0.35 * Math.sin(t * 2 + i));
    const s = w === 'rocks' ? 6 : w === 'leaves' ? 5 : w === 'stars' ? 2 : (i % 3) + 2;
    px(x, y, s, s, col);
  }
  ctx.globalAlpha = 1;
}

