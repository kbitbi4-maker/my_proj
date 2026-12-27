/* МОДЕЛЬ ОБЪЕКТА: «БОЧКА» — припасы лагеря (непроходимо, РАЗРУШАЕМОЕ: hp, добыча).
   Scale 4, 10x11 = 40x44 px; два варианта обручей (auto: barrel / barrelB). */
const BARREL_PAL = { T: '#6a4f33', D: '#4a3522', M: '#3a4a5a', L: '#8a6a44' };
RPGProp('barrel', { name: 'БОЧКА', model: 'barrel', block: { w: 0.5, h: 0.5 }, anim: 'idle', fps: 1,
  hp: 12, fxCol: '#8a6a44', loot: { gold: 3, hide: 1 }, auto: ['barrel', 'barrelB'] });
RPGModel('barrel', {
  name: 'БОЧКА', kind: 'prop', scale: 4, pal: BARREL_PAL,
  frames: { idle: [[
    '..DDDDDD..',
    '.DTTTTTTD.',
    '.DLLLLLLD.',
    '.DTTTTTTD.',
    'DTTTTTTTTD',
    'DDMMMMMMDD',
    'DTTTTTTTTD',
    'DTTTTTTTTD',
    '.DTTTTTTD.',
    '.DDDDDDDD.',
    '..........'
  ]] }
});
RPGModel('barrelB', {
  name: 'БОЧКА', kind: 'prop', scale: 4, pal: BARREL_PAL,
  frames: { idle: [[
    '..DDDDDD..',
    '.DTTTTTTD.',
    'DDMMMMMMDD',
    '.DTTTTTTD.',
    'DTTTTTTTTD',
    'DTTTMMTTTD',
    'DTTTTTTTTD',
    '.DTTTTTTD.',
    'DDMMMMMMDD',
    '.DDDDDDDD.',
    '..........'
  ]] }
});
