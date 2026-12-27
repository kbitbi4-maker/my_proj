/* МОДЕЛЬ ОБЪЕКТА: «ЕЛЬ» — большое хвойное дерево (непроходимо).
   Процедурно (rpgPineArt): ярусы «лап» (книзу шире, с рваными краями) и ствол внизу.
   Арт 40x76 при scale 4 = 160x304 px в мире (≈4.2 роста героя) — хвойная стена леса. */
const PINE_PAL = {
  D: '#0f2c1c', G: '#143a24', S: '#1b4a2c', M: '#215a33', L: '#2c7040', K: '#3f8a4e',
  T: '#4a3322', B: '#5e4530', C: '#332316'
};
function rpgPineArt(opt) {
  opt = opt || {};
  const seed = opt.seed || 1, W = 40, H = 76, cx = 20, rows = [];
  const base = 62;                                            // низ кроны (ниже — ствол)
  for (let y = 0; y < H; y++) {
    const row = [];
    for (let x = 0; x < W; x++) {
      let ch = '.';
      if (y >= base - 6) {                                    // ствол
        const t = (y - (base - 6)) / (H - 1 - (base - 6));
        const half = 2 + t * 1.8;
        const dx = x - cx;
        if (Math.abs(dx) <= half) ch = dx < -0.6 ? 'B' : (dx > 0.8 ? 'C' : 'T');
      }
      if (y <= base) {                                        // крона ярусами
        const tier = Math.floor(y / 9), within = (y % 9) / 9;
        const halfStart = 2 + Math.min(1, tier / 7) * 15;
        const halfMax = halfStart + within * 5;
        const dx = x - cx;
        const jag = rpgHash(Math.floor(x / 2), tier, seed + 2) > 0.56;
        if (Math.abs(dx) <= halfMax - (jag ? 2.6 : 0)) {
          const h = rpgHash(x, y, seed + 3);
          ch = dx < -halfMax * 0.3 ? (h > 0.5 ? 'L' : 'M') : (dx > halfMax * 0.35 ? (h > 0.45 ? 'G' : 'S') : (h > 0.6 ? 'M' : 'S'));
          if (within < 0.16) ch = 'G';                        // тень под ярусом
          if (h > 0.93) ch = 'K';
          if (Math.abs(Math.abs(dx) - halfMax) < 1.1) ch = 'D';   // контур лапы
        }
      }
      row.push(ch);
    }
    rows.push(row.join(''));
  }
  return rows;
}
RPGProp('pine', { name: 'ЕЛЬ', model: 'pine', block: { w: 0.7, h: 0.7 }, tall: true, anim: 'idle', fps: 1,
  auto: ['pine', 'pineB'] });
function pineDef(id, name, seed) {
  RPGModel(id, { name: name, kind: 'prop', scale: 4, pal: PINE_PAL, frames: { idle: [rpgPineArt({ seed: seed })] } });
}
pineDef('pine',  'ЕЛЬ', 1);
pineDef('pineB', 'ЕЛЬ', 4);
