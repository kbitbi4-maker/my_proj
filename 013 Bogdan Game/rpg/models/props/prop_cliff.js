/* МОДЕЛИ ОБЪЕКТОВ: «СКАЛА» / «КАМЕННЫЙ УСТУП» — природный камень, НЕ кладка.
   Рисуются процедурно (rpgCliffArt): пологий купол-силуэт (склоны плавно сходят к краям тайла),
   ступени-уступы (волнистые полки: подсветка сверху, тень снизу), трещины, мох на пологих вершинах.
   Варианты отрисовки — auto: cliff / cliffB / cliffC (разная высота, уступы, посев).
   cliff — непроходимая глыба (граница карты, берег озера); cliffLow — невысокий уступ: не пройти, но снаряд летит поверх. */
const CLIFF_PAL = {
  C: '#141a20', D: '#222a33', N: '#2c343f', S: '#414a56', M: '#55606e', L: '#6b7887', K: '#8f9caa',
  G: '#2f5a33', g: '#21402a', m: '#3a6a3c', W: '#0c0e13',
  I: '#dbe4ee', i: '#aebccd',                                     // снежная шапка высоких скал
  F: '#e8c341', f: '#c87a2a'                                      // цветы и сухая трава на плато месы
};
// h — высота арта в строках (scale 4 → ×4 px), w — ширина; ledge/ledgePad — шаг и сдвиг полок-уступов
function rpgCliffArt(opt) {
  opt = opt || {};
  const W = opt.w || 34, H = opt.h || 42, seed = opt.seed || 1, rows = [];
  const top = [];
  for (let x = 0; x < W; x++) {
    const u = Math.min(1, Math.abs(x - (W - 1) / 2 + (opt.skew || 0) * W * 0.5) / ((W - 1) / 2));   // 0 — центр, 1 — край (skew — скос силуэта)
    const dome = Math.cos(Math.min(1, u) * Math.PI * 0.5);        // пологий купол: у краёв склон сходит на нет
    const n1 = rpgHash(x, 3, seed) - 0.5, n2 = rpgHash(Math.floor(x / 5), 7, seed + 5) - 0.5;
    const hh = (0.18 + dome * 0.82) * (H - 10) + n1 * 4 + n2 * 7;
    top[x] = Math.round(clamp(H - hh, 2, H - 6));
  }
  for (let k = 0; k < 2; k++) for (let x = 1; x < W - 1; x++) top[x] = Math.round((top[x - 1] + top[x] * 2 + top[x + 1]) / 4);
  for (let y = 0; y < H; y++) {
    const row = [];
    for (let x = 0; x < W; x++) {
      let ch = '.';
      if (y >= top[x]) {
        const u = (x + 0.5 - W / 2) / (W / 2);                    // -1..1 (лево..право)
        const v = y - top[x];                                     // глубина от кромки столбца
        const n = rpgHash(x, y, seed + 13), n2 = rpgHash(Math.floor(x / 2), Math.floor(y / 3), seed + 17);
        // скаты: левая сторона освещена, правая в тени; к подошве темнее
        const tone = 0.56 - u * 0.3 + (0.5 - y / H) * 0.24 + (n - 0.5) * 0.46;
        ch = tone > 0.72 ? 'L' : (tone > 0.58 ? 'M' : (tone > 0.42 ? 'S' : (tone > 0.28 ? 'N' : 'D')));
        if (n > 0.94) ch = 'C';                                   // мелкая трещина
        // уступы-террасы: волнистые полки (светлая кромка сверху, тень под ней)
        const band = (y + Math.round(Math.sin(x * 0.32 + seed) * 2.2) + (opt.ledge || 0)) % (opt.ledgePad || 11);
        if (band === 0) ch = 'K';
        else if (band === 1) ch = 'D';
        else if (band === 2 && n2 > 0.5) ch = 'L';
        if (v === 0) ch = n > 0.42 ? 'K' : 'L';                   // светлая кромка силуэта
        else if (v === 1 && n > 0.55) ch = x < W / 2 ? 'L' : 'M';
        if (y >= H - 2) ch = y === H - 1 ? 'D' : 'N';             // тень-осыпь у подошвы
        if (v < 2 && top[x] > 2 && rpgHash(x, 5, seed + 29) > 0.55) ch = rpgHash(x, y, seed + 31) > 0.5 ? 'G' : 'm';   // мох на вершине
        if (v >= 2 && v < 6 && y < H * 0.5 && rpgHash(x, y, seed + 37) > 0.86) ch = 'g';    // трава на полке
        if (opt.snow) {                                          // высокие скалы — со снежной шапкой у вершины
          const cap = 3 + Math.round(n2 * 6) + Math.round((1 - Math.abs(u)) * 5);
          if (v < cap) ch = (v === 0 || n > 0.5) ? 'I' : 'i';
          else if (v < cap + 2 && n > 0.55) ch = 'i';
        }
      }
      row.push(ch);
    }
    rows.push(row.join(''));
  }
  return rows;
}
function cliffDef(id, name, model, opts) {
  const O = opts || {}, D = O.def || {};
  const def = { name: name, model: model, block: { w: 1, h: 1 }, tall: true, anim: 'idle', fps: 1 };
  for (const k in D) def[k] = D[k];
  RPGProp(id, def);
  RPGModel(model, { name: name, kind: 'prop', scale: 4, pal: CLIFF_PAL, frames: { idle: [rpgCliffArt(O.art || {})] } });
}
// Высоты (scale 4 → ×4 px): дуб 264 px, ель 304 px — скалы идут от низких (112 px) до горных утёсов (640 px):
// cliffS — промежуточная низкая; cliff/cliffB/cliffC — как деревья и выше (184–296 px);
// cliffTall — в 1.5–1.9 раза выше ели (384–448 px); cliffHuge — горный утёс в разы выше деревьев (544–640 px).
cliffDef('cliffS', 'НИЗКАЯ СКАЛА',       'cliffS', { def: { auto: ['cliffS', 'cliffSB'] }, art: { seed: 23, w: 30, h: 28, ledgePad: 9 } });
cliffDef('cliffSB','НИЗКАЯ СКАЛА',       'cliffSB',{ art: { seed: 29, w: 28, h: 22, ledge: 3, ledgePad: 8 } });
cliffDef('cliff',  'СКАЛА',              'cliff',  { def: { auto: ['cliff', 'cliffB', 'cliffC'] }, art: { seed: 31, w: 34, h: 58 } });
cliffDef('cliffB', 'СКАЛА (ГРЯДА)',      'cliffB', { art: { seed: 47, w: 34, h: 46, ledge: 4, ledgePad: 13, skew: 0.14 } });
cliffDef('cliffC', 'СКАЛА (УТЁС)',       'cliffC', { art: { seed: 59, w: 34, h: 74, ledge: 7, ledgePad: 15, skew: -0.12 } });
cliffDef('cliffTall',  'ВЫСОКАЯ СКАЛА',  'cliffTall',  { def: { auto: ['cliffTall', 'cliffTallB'] }, art: { seed: 97, w: 36, h: 112, ledgePad: 19, snow: true } });
cliffDef('cliffTallB', 'ВЫСОКАЯ СКАЛА',  'cliffTallB', { art: { seed: 103, w: 34, h: 96, ledge: 5, ledgePad: 21, snow: true, skew: 0.1 } });
cliffDef('cliffHuge',  'ГОРНЫЙ УТЁС',    'cliffHuge',  { def: { auto: ['cliffHuge', 'cliffHugeB'] }, art: { seed: 113, w: 38, h: 160, ledgePad: 26, snow: true, skew: -0.07 } });
cliffDef('cliffHugeB', 'ГОРНЫЙ УТЁС',    'cliffHugeB', { art: { seed: 127, w: 36, h: 136, ledge: 9, ledgePad: 24, snow: true, skew: 0.08 } });
// Каменный уступ: низкий (64–72 px) — не пройти, но снаряды летят поверх (shot: true), как у валуна
cliffDef('cliffLow',  'КАМЕННЫЙ УСТУП',  'cliffLow',  { def: { block: { w: 0.9, h: 0.6 }, shot: true, tall: false, auto: ['cliffLow', 'cliffLowB'] },
  art: { seed: 71, w: 30, h: 16, ledgePad: 9 } });
cliffDef('cliffLowB', 'КАМЕННЫЙ УСТУП',  'cliffLowB', { def: { block: { w: 0.9, h: 0.6 }, shot: true, tall: false },
  art: { seed: 83, w: 28, h: 14, ledge: 3, ledgePad: 9 } });

/* ===================== МАССИВНЫЕ СКАЛЫ-МЕСЫ (6–15 тайлов) ===================== */
// Широкое плато-стол: плоская вершина (у части — с ТРАВЯНЫМ ПОКРЫТИЕМ: кочки, цветы), крутые ступенчатые
// склоны с уступами-полками, трещины, осыпь у подошвы. Ширина арта 124..190 симв. = 496..760 px = 7.7..12 тайлов
// (в связке из 2–3 мес — до 15 тайлов). Это и есть «массивные скалы» вместо узких гребней.
function rpgMesaArt(opt) {
  opt = opt || {};
  const W = opt.w || 150, H = opt.h || 74, seed = opt.seed || 1, rows = [];
  const top = new Array(W);
  const top0 = Math.round(H * (opt.top == null ? 0.3 : opt.top));   // высота кромки плато
  for (let x = 0; x < W; x++) {
    const u = Math.abs(x - (W - 1) / 2) / ((W - 1) / 2);            // 0 — центр, 1 — край
    const edge = Math.pow(clamp(u * 1.06, 0, 1), 2.4);              // крутые бока, пологая вершина
    const n1 = (rpgHash(x, 3, seed) - 0.5) * 3;
    const n2 = (rpgHash(Math.floor(x / 9), 5, seed + 11) - 0.5) * 6 * edge;
    top[x] = Math.round(clamp(top0 + edge * H * 0.52 + n1 + n2, 2, H - 6));
  }
  for (let k = 0; k < 2; k++) for (let x = 1; x < W - 1; x++) top[x] = Math.round((top[x - 1] + top[x] * 2 + top[x + 1]) / 4);
  const grassTop = !!opt.plateau;
  for (let y = 0; y < H; y++) {
    const row = [];
    for (let x = 0; x < W; x++) {
      let ch = '.';
      if (y >= top[x]) {
        const u = (x + 0.5 - W / 2) / (W / 2);
        const v = y - top[x];
        const n = rpgHash(x, y, seed + 13), n2 = rpgHash(Math.floor(x / 3), Math.floor(y / 4), seed + 17);
        const plateauH = grassTop ? 4 + Math.round(rpgHash(Math.floor(x / 11), 2, seed + 3) * 3) : 0;
        if (grassTop && Math.abs(u) < 0.9 && v < plateauH) {         // ТРАВЯНОЕ ПЛАТО на вершине
          ch = n > 0.8 ? 'L' : (n > 0.58 ? 'm' : (n > 0.3 ? 'G' : 'g'));
          if (n > 0.965) ch = 'F';                                    // цветок
          else if (n > 0.93) ch = 'W';                                // кочка-камень
          if (v === plateauH - 1) ch = n > 0.5 ? 'g' : 'G';           // кромка травы
        } else {
          const tone = 0.58 - u * 0.32 + (0.5 - y / H) * 0.26 + (n - 0.5) * 0.46;
          ch = tone > 0.73 ? 'L' : (tone > 0.58 ? 'M' : (tone > 0.42 ? 'S' : (tone > 0.28 ? 'N' : 'D')));
          if (n > 0.94) ch = 'C';                                     // трещина
          const band = (y + Math.round(Math.sin(x * 0.18 + seed) * 3) + (opt.ledge || 0)) % (opt.ledgePad || 14);
          if (band === 0) ch = 'K';                                   // полка-уступ
          else if (band === 1) ch = 'D';
          else if (band === 2 && n2 > 0.5) ch = 'L';
          if (v === 0) ch = n > 0.45 ? 'K' : 'L';                     // светлая кромка силуэта
          else if (v === 1 && n > 0.5) ch = x < W / 2 ? 'L' : 'M';
          else if (grassTop && v >= plateauH && v < plateauH + 3) ch = 'D';   // тень под травяным обрывом
          if (y >= H - 2) ch = y === H - 1 ? 'D' : 'N';               // осыпь у подошвы
          if (!grassTop && v < 2 && top[x] > 2 && n > 0.5) ch = n > 0.75 ? 'G' : 'm';   // мох на голой вершине
          if (v >= 2 && v < 7 && y < H * 0.55 && n > 0.88) ch = 'g';  // трава на полке
        }
      }
      row.push(ch);
    }
    rows.push(row.join(''));
  }
  return rows;
}
function cliffMesaDef(id, name, model, opts) {
  const O = opts || {}, D = O.def || {};
  const def = { name: name, model: model, block: { w: 5, h: 3 }, tall: true, anim: 'idle', fps: 1 };
  for (const k in D) def[k] = D[k];
  RPGProp(id, def);
  RPGModel(model, { name: name, kind: 'prop', scale: 4, pal: CLIFF_PAL, frames: { idle: [rpgMesaArt(O.art || {})] } });
}
// cliffMesa — голая каменная вершина (3 варианта ширины); cliffMesaTop — с ТРАВЯНЫМ ПЛАТО (кочки, цветы)
cliffMesaDef('cliffMesa',  'СКАЛА-МЕСА',      'cliffMesa',  { def: { auto: ['cliffMesa', 'cliffMesaB', 'cliffMesaC'], block: { w: 5, h: 3 } },
  art: { seed: 211, w: 150, h: 74, top: 0.3, ledgePad: 14 } });
cliffMesaDef('cliffMesaB', 'СКАЛА-МЕСА',      'cliffMesaB', { def: { block: { w: 7, h: 4 } },
  art: { seed: 227, w: 190, h: 92, top: 0.26, ledge: 5, ledgePad: 17 } });
cliffMesaDef('cliffMesaC', 'СКАЛА-МЕСА (УСТУП)', 'cliffMesaC', { def: { block: { w: 4, h: 2.6 } },
  art: { seed: 239, w: 124, h: 58, top: 0.34, ledge: 3, ledgePad: 11 } });
cliffMesaDef('cliffMesaTop',  'СКАЛА-СТОЛ С ТРАВОЙ', 'cliffMesaTop',  { def: { auto: ['cliffMesaTop', 'cliffMesaTopB'], block: { w: 5, h: 3 } },
  art: { seed: 251, w: 150, h: 78, top: 0.26, ledgePad: 13, plateau: true } });
cliffMesaDef('cliffMesaTopB', 'СКАЛА-СТОЛ С ТРАВОЙ', 'cliffMesaTopB', { def: { block: { w: 7, h: 4 } },
  art: { seed: 263, w: 184, h: 94, top: 0.24, ledge: 6, ledgePad: 16, plateau: true } });
