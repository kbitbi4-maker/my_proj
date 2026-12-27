/* МОДЕЛЬ ОБЪЕКТА: «КОЛОННА» — каменная колонна руин (непроходимо, РАЗРУШАЕМОЕ: hp, добыча).
   Scale 4, 8x16 = 32x64 px (почти рост героя); вариант с трещинами и мхом (auto: pillar / pillarB). */
const PILLAR_PAL = { S: '#6a6f78', L: '#8a9098', M: '#4c5158', D: '#2f333a', G: '#3a6a3c', g: '#274a2c' };
RPGProp('pillar', { name: 'КОЛОННА', model: 'pillar', block: { w: 0.6, h: 0.6 }, anim: 'idle', fps: 1,
  hp: 30, fxCol: '#b8b8c0', loot: { gold: 5, iron: 1 }, auto: ['pillar', 'pillarB'] });
RPGModel('pillar', {
  name: 'КОЛОННА', kind: 'prop', scale: 4, pal: PILLAR_PAL,
  frames: { idle: [[
    '..DDDD..',
    '.DSSSSD.',
    '.DSLLSD.',
    '.DSSSSD.',
    '.DSLLSD.',
    '.DSSSSD.',
    '.DSLLSD.',
    '.DSSSSD.',
    '.DSLLSD.',
    '.DSSSSD.',
    '.DSLLSD.',
    '.DSSSSD.',
    '.DSLLSD.',
    'DSSSSSSD',
    'DLLLLLLD',
    'DDDDDDDD'
  ]] }
});
RPGModel('pillarB', {
  name: 'КОЛОННА', kind: 'prop', scale: 4, pal: PILLAR_PAL,
  frames: { idle: [[
    '..DDDD..',
    '.DSSSSD.',
    '.DSLLSD.',
    '.DSSgSD.',
    '.DSSSSD.',
    '.DSSGGD.',
    '.DSLLSD.',
    '.DSSSSD.',
    '.DSSgSD.',
    '.DSLLSD.',
    '.DSSSSD.',
    '.DSSGGD.',
    '.DSLLSD.',
    'DSSSSSSD',
    'DLLLLLLD',
    'DDDDDDDD'
  ]] }
});
