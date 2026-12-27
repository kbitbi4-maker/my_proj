/* МОДЕЛИ ОБЪЕКТОВ: МЕБЕЛЬ ДЛЯ КОМНАТ (кровать, стол, стул, ковры).
   Мебель строится из ИЗОМЕТРИЧЕСКИХ КОРОБОК (как стены): «коробка» — прямоугольник в осях тайла × высота (px),
   грани наклонены 2:1 (как у тайла), вершина/грани заливаются символами палитры — поэтому кровать, стол и стул
   стоят на полу «в перспективе» (видны столешница, боковины и ножки), а не плоской картинкой.
   Ковёр проходим (block: 0), лежит на полу (слой 1) — ромб ровно в тайл. */
const FURN_PAL = {
  D: '#3a2a1c', W: '#6a4f33', w: '#8a6a44', L: '#9a7448', l: '#b08a58',
  P: '#d8d0c0', p: '#a89a82', B: '#8a3a34', b: '#6a2a26', K: '#e8c341', O: '#b8862a', G: '#4a6b3a'
};
// Мини-рендер изометрии: пиксель арта -> точка на «коробке».
// box: { x0, x1, y0, y1 (границы в долях тайла), z (высота в px), top, fx, fy } — цвета верха и двух видимых граней.
// ox/oy — где в арте (в px) лежит точка (0,0) пола (центр тайла): от неё считается привязка к полу.
function rpgFurnArt(opt) {
  const sc = opt.scale || 2, W = opt.w, H = opt.h, ox = opt.ox || 0, oy = opt.oy || 0;
  const grid = [];
  for (let y = 0; y < H; y++) { const r = []; for (let x = 0; x < W; x++) r.push('.'); grid.push(r); }
  (opt.boxes || []).forEach(function (b) {
    const zH = b.z || 0;
    for (let py = 0; py < H; py++) for (let px = 0; px < W; px++) {
      const X = (px + 0.5) * sc - ox, Y = (py + 0.5) * sc - oy;
      let ch = null;
      const tyf = b.x1 - X / 32, zf = (b.x1 + tyf) * 16 - Y;          // грань +X (правая, к зрителю)
      if (tyf >= b.y0 && tyf <= b.y1 && zf >= 0 && zf <= zH) ch = b.fx;
      if (!ch) {
        const txf = X / 32 + b.y1, zf2 = (txf + b.y1) * 16 - Y;       // грань +Y (левая, к зрителю)
        if (txf >= b.x0 && txf <= b.x1 && zf2 >= 0 && zf2 <= zH) ch = b.fy;
      }
      if (!ch) {                                                      // верхняя грань (плоскость z = zH)
        const t = (Y + zH) / 16, tx2 = (t + X / 32) / 2, ty2 = (t - X / 32) / 2;
        if (tx2 >= b.x0 && tx2 <= b.x1 && ty2 >= b.y0 && ty2 <= b.y1) ch = b.top;
      }
      if (ch) grid[py][px] = ch;
    }
  });
  return grid.map(function (r) { return r.join(''); });
}
function furnDef(id, name, model, opt) {
  const sc = opt.scale || 2;
  RPGProp(id, { name: name, model: model, block: opt.block, tall: false, oy: opt.art.h * sc - opt.art.oy, anim: 'idle', fps: 1 });
  RPGModel(model, { name: name, kind: 'prop', scale: sc, pal: FURN_PAL, frames: { idle: [rpgFurnArt(opt.art)] } });
}
// КРОВАТЬ: рама, матрас, подушка у изголовья, одеяло (свисает по дальней грани), резная спинка
furnDef('bed', 'КРОВАТЬ', 'bed', {
  block: { w: 1.15, h: 0.85 },
  art: { w: 46, h: 38, ox: 46, oy: 44, boxes: [
    { x0: -0.72, x1: 0.72, y0: -0.38, y1: 0.38, z: 8,  top: 'W', fx: 'D', fy: 'D' },     // рама-цоколь
    { x0: -0.68, x1: 0.68, y0: -0.35, y1: 0.35, z: 12, top: 'P', fx: 'p', fy: 'p' },    // матрас
    { x0: 0.04,  x1: 0.68, y0: -0.36, y1: 0.36, z: 15, top: 'B', fx: 'b', fy: 'b' },    // одеяло
    { x0: 0.34,  x1: 0.68, y0: -0.37, y1: 0.37, z: 17, top: 'b', fx: 'b', fy: 'b' },    // подвёрнутый край одеяла
    { x0: -0.66, x1: -0.36, y0: -0.3, y1: 0.3, z: 18,  top: 'P', fx: 'p', fy: 'p' },    // подушка
    { x0: -0.84, x1: -0.72, y0: -0.42, y1: 0.42, z: 25, top: 'D', fx: 'D', fy: 'w' }    // спинка-изголовье
  ] }
});
// СТОЛ: столешница с бортиком, ножки, кружка на столе
furnDef('table', 'СТОЛ', 'table', {
  block: { w: 1.05, h: 0.8 },
  art: { w: 42, h: 36, ox: 42, oy: 40, boxes: [
    { x0: 0.4,  x1: 0.56, y0: 0.2,  y1: 0.36, z: 15, top: 'W', fx: 'D', fy: 'D' },       // передняя ножка (+x,+y)
    { x0: 0.4,  x1: 0.56, y0: -0.36, y1: -0.2, z: 15, top: 'W', fx: 'D', fy: 'D' },     // передняя ножка (+x,-y)
    { x0: -0.56, x1: -0.4, y0: 0.2,  y1: 0.36, z: 15, top: 'W', fx: 'D', fy: 'D' },     // дальняя ножка
    { x0: -0.6,  x1: 0.6,  y0: -0.38, y1: 0.38, z: 18, top: 'W', fx: 'D', fy: 'D' },    // царга (подстолье)
    { x0: -0.66, x1: 0.66, y0: -0.42, y1: 0.42, z: 21, top: 'L', fx: 'w', fy: 'L' },    // столешница
    { x0: 0.16,  x1: 0.3,  y0: -0.12, y1: 0.04, z: 26, top: 'K', fx: 'O', fy: 'O' }     // кружка
  ] }
});
// СТУЛ: сиденье, высокая спинка, ножки
furnDef('chair', 'СТУЛ', 'chair', {
  block: { w: 0.5, h: 0.5 },
  art: { w: 26, h: 30, ox: 26, oy: 48, boxes: [
    { x0: 0.14,  x1: 0.26, y0: 0.14,  y1: 0.26, z: 13, top: 'W', fx: 'D', fy: 'D' },    // передняя ножка
    { x0: -0.26, x1: -0.14, y0: 0.14, y1: 0.26, z: 13, top: 'W', fx: 'D', fy: 'D' },    // задняя ножка
    { x0: -0.3,  x1: 0.3,  y0: -0.3,  y1: 0.3,  z: 16, top: 'L', fx: 'W', fy: 'W' },    // сиденье
    { x0: -0.34, x1: -0.22, y0: -0.32, y1: 0.32, z: 36, top: 'D', fx: 'D', fy: 'w' }    // спинка
  ] }
});
// Ковёр: ромб ровно в тайл (процедурный узор — кайма, поле, узор и светлая середина)
function rpgCarpetArt(opt) {
  opt = opt || {};
  const W = 32, H = 16, rows = [];
  for (let y = 0; y < H; y++) {
    const row = [];
    for (let x = 0; x < W; x++) {
      const dt = Math.abs(x + 0.5 - 16) / 16 + Math.abs(y + 0.5 - 8) / 8;
      let ch = '.';
      if (dt <= 0.94) {
        const edge = dt > 0.76;
        const h = rpgHash(x, y, opt.seed || 1);
        if (edge) ch = (dt > 0.88 || ((x + y) % 4 === 0)) ? 'D' : 'G';
        else if (Math.abs(dt - 0.58) < 0.05) ch = 'Y';
        else if ((Math.abs(x - 15.5) < 1.6) || (Math.abs(y - 7.5) < 1.2 && dt < 0.5)) ch = 'Y';
        else ch = h > 0.72 ? 'K' : (opt.alt ? 'B' : 'R');
      }
      row.push(ch);
    }
    rows.push(row.join(''));
  }
  return rows;
}
const CARPET_PAL = { D: '#3a1614', R: '#8a2a24', B: '#2a3a6a', G: '#b8862a', Y: '#e8c341', K: '#a83a30' };
// Ковёр лежит на полу: слой 1 (под героями), привязка — ромб тайла (oy: 16 — низ спрайта на нижнем углу ромба)
function carpetDef(id, name, model, alt, seed) {
  RPGProp(id, { name: name, model: model, block: 0, layer: 1, oy: 16, anim: 'idle', fps: 1 });
  RPGModel(model, { name: name, kind: 'prop', scale: 2, pal: CARPET_PAL, frames: { idle: [rpgCarpetArt({ alt: alt, seed: seed })] } });
}
carpetDef('carpet',  'КОВЁР (КРАСНЫЙ)', 'carpet',  false, 1);
carpetDef('carpetB', 'КОВЁР (СИНИЙ)',   'carpetB', true,  2);
