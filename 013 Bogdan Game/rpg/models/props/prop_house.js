/* МОДЕЛЬ ОБЪЕКТА: «ДОМ» — хижина с дверью и окнами (непроходимо, ~3x2 тайла).
   Scale 4 (4 px на символ): 28x26 арт = 112x104 px — дом выше героя (72 px). В новых частях карты
   дома собираются из стен/крыш (PCottage: стены ×3 = 144 px, крыша наверху) — «дом» остаётся для редактора. */
RPGProp('house', { name: 'ДОМ', model: 'house', block: { w: 2.6, h: 2.2 }, tall: true, anim: 'idle', fps: 1 });
RPGModel('house', {
  name: 'ДОМ', kind: 'prop', scale: 4,
  pal: { R: '#5b3a2a', r: '#432a1e', W: '#6e5539', B: '#3b2a1c', Y: '#e8c341', X: '#2a1e16', S: '#6a6f78', D: '#241a14' },
  frames: { idle: [[
    '........DDDDDDDDDDDD........',
    '......DDRRRRRRRRRRRRDD......',
    '....DRRRRRRrrrrrrRRRRRRD....',
    '...DRRRRRRRrrrrrrRRRRRRRD...',
    '...DRRRRRRRRRRRRRRRRRRRRD...',
    '...DRRRRRRRRRRRRRRRRRRRRD...',
    '..DRRRRRRRRRRRRRRRRRRRRRRD..',
    '..DRRRRRRRRRRRRRRRRRRRRRRD..',
    '.DRRRRRRRRRRRRRRRRRRRRRRRRD.',
    'DRRRRRRRRRRRRRRRRRRRRRRRRRRD',
    'DrrrrrrrrrrrrrrrrrrrrrrrrrrD',
    '.DWWWWWWWWWWWWWWWWWWWWWWWWD.',
    '.DWWWWWWWWWWWWWWWWWWWWWWWWD.',
    '.DWWWYYYYWWWBBBBWWWYYYYWWWD.',
    '.DWWWYYYYWWWBBBBWWWYYYYWWWD.',
    '.DWWWXXXXWWWBBBBWWWXXXXWWWD.',
    '.DWWWYYYYWWWBBBBWWWYYYYWWWD.',
    '.DWWWYYYYWWWBBBBWWWYYYYWWWD.',
    '.DWWWXXXXWWWBBBBWWWXXXXWWWD.',
    '.DWWWWWWWWWWBBBBWWWWWWWWWWD.',
    '.DWWWWWWWWWWXXXXWWWWWWWWWWD.',
    '.DWWWWWWWWWWWWWWWWWWWWWWWWD.',
    '.DSSSSSSSSSSSSSSSSSSSSSSSSD.',
    '.DSSSSSSSSSSSSSSSSSSSSSSSSD.',
    '..DSSSSSSSSSSSSSSSSSSSSSSD..',
    '...DDDDDDDDDDDDDDDDDDDDDD...'
  ]] }
});
