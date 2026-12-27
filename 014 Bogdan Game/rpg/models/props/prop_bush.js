/* МОДЕЛИ РАСТИТЕЛЬНОСТИ: «КАМЫШ» (берега ручьёв и озёр), «КУВШИНКИ» (плоский ковёр на воде).
   Куст и вся проходимая природа (трава, цветы, галька, лужи, грязь...) — в prop_nature.js.
   Камыш и кувшинки проходимы (block: 0) и не мешают снарядам (shot: true).
   Камыш — scale 4 (12x15 = 48x60 px, высокие стебли с метёлками), кувшинки — плоский ромб в тайл (scale 2). */
RPGProp('reed', { name: 'КАМЫШ', model: 'reed', block: 0, shot: true, anim: 'idle', fps: 1 });
RPGModel('reed', {
  name: 'КАМЫШ', kind: 'prop', scale: 4,
  pal: { D: '#1c3a24', G: '#2a5a34', M: '#3a7040', L: '#57a04e', N: '#6a4424' },
  frames: { idle: [[
    '..D....D....',
    '..L....M....',
    '.DL....M..D.',
    '.LL...NM..L.',
    '.LM...NG..M.',
    '.LG...NG..G.',
    '.LG...NM..G.',
    '..L...LM..M.',
    '..M...LM..M.',
    '..M...L...M.',
    '..G...M...D.',
    '..G..DL..D..',
    '..L..LD..D..',
    '..L..L.D.D..',
    '..D..D.D.D..'
  ]] }
});
// Кувшинки: плоский ромб в тайл (слой 1, oy 16 — низ спрайта на нижнем углу ромба), цветок в центре
function rpgLilyArt(seed) {
  const W = 32, H = 16, rows = [];
  for (let y = 0; y < H; y++) {
    const row = [];
    for (let x = 0; x < W; x++) {
      const dt = Math.abs(x + 0.5 - 16) / 16 + Math.abs(y + 0.5 - 8) / 8;
      let ch = '.';
      if (dt <= 0.9) {
        const h = rpgHash(x, y, seed);
        const blob = rpgHash(Math.floor(x / 6), Math.floor(y / 3), seed + 3);
        if (blob > 0.45 && dt < 0.8) ch = h > 0.6 ? 'L' : (h > 0.3 ? 'M' : 'G');
        if (dt > 0.82) ch = 'D';
        if (Math.hypot(x - 16, (y - 8) * 2) < 2.2) ch = h > 0.5 ? 'Y' : 'W';   // цветок
      }
      row.push(ch);
    }
    rows.push(row.join(''));
  }
  return rows;
}
RPGProp('lily', { name: 'КУВШИНКИ', model: 'lily', block: 0, layer: 1, oy: 16, shot: true, anim: 'idle', fps: 1 });
RPGModel('lily', { name: 'КУВШИНКИ', kind: 'prop', scale: 2,
  pal: { D: '#1c3a24', G: '#2a5a34', M: '#3a7a44', L: '#57a04e', Y: '#ffd24a', W: '#fff2d0' },
  frames: { idle: [rpgLilyArt(1)] } });
