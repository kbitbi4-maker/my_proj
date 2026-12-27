/* МОДЕЛЬ ОБЪЕКТА: «СУНДУК» — награда за зачистку места (непроходимо, открывается по F).
   Scale 4, 14x9 = 56x36 px: светлый дубовый с железными полосами и замком, тёмный с золотыми
   накладками (auto: chest / chestB) — варианты не «копипастом». */
const CHEST_PAL = { T: '#7a5a2e', C: '#3a2c1c', D: '#2a1e14', Y: '#ffd24a', M: '#3a2c1c', L: '#a07a44' };
RPGProp('chest', { name: 'СУНДУК', model: 'chest', block: { w: 0.6, h: 0.5 }, anim: 'idle', fps: 1, act: 'chest',
  auto: ['chest', 'chestB'] });
RPGModel('chest', {
  name: 'СУНДУК', kind: 'prop', scale: 4, pal: CHEST_PAL,
  frames: { idle: [[
    '..DDDDDDDDDD..',
    '.DTTTTTTTTTTD.',
    'DTLLTTTTTTLLTD',
    'DTMMTTTTTTMMTD',
    'DTTTTTYYTTTTTD',
    'DTTTTTYYTTTTTD',
    'DTMMMMMMMMMMTD',
    '.DTTTTTTTTTTD.',
    '..DDDDDDDDDD..'
  ]] }
});
RPGModel('chestB', {
  name: 'СУНДУК', kind: 'prop', scale: 4, pal: CHEST_PAL,
  frames: { idle: [[
    '..DDDDDDDDDD..',
    '.DCCCCCCCCCCD.',
    'DCTTTTTTTTTTCD',
    'DCTYYYYYYYYTCD',
    'DCTTTTTYYTTTCD',
    'DCTTTTTYYTTTCD',
    'DCTYYYYYYYYTCD',
    '.DCCCCCCCCCCD.',
    '..DDDDDDDDDD..'
  ]] }
});
