/* МОДЕЛЬ ОБЪЕКТА: «КУВШИН» — глиняная посуда (непроходимо, РАЗРУШАЕМОЕ: hp, добыча).
   Scale 4, 10x10..11 = 40–44 px (полроста героя): амфора с ручками, кувшин с узором, разбитый кувшин (auto). */
const POT_PAL = { D: '#4a2a16', T: '#b06a3a', M: '#8a4e28', L: '#d08a52', Y: '#ffd24a', C: '#2a1a12' };
RPGProp('pot', { name: 'КУВШИН', model: 'pot', block: { w: 0.5, h: 0.5 }, anim: 'idle', fps: 1,
  hp: 8, fxCol: '#c8a070', loot: { gold: 4, essence: 1 }, auto: ['pot', 'potB', 'potC'] });
RPGModel('pot', {
  name: 'КУВШИН', kind: 'prop', scale: 4, pal: POT_PAL,
  frames: { idle: [[
    '...DDDD...',
    '..DLLLLD..',
    '.DDTTTTDD.',
    '.D.TTTT.D.',
    'DDTTTTTTDD',
    'DTTMMMMTTD',
    'DTMMMMMMTD',
    'DTTMMMMTTD',
    '.DTTTTTTD.',
    '.DDTTTTDD.',
    '..DDDDDD..'
  ]] }
});
RPGModel('potB', {
  name: 'КУВШИН', kind: 'prop', scale: 4, pal: POT_PAL,
  frames: { idle: [[
    '..DDDDDD..',
    '.DTTTTTTD.',
    '.DYYYYYYD.',
    '.DTTTTTTD.',
    'DTTMMMMTTD',
    'DTMYYYYMTD',
    'DTTMMMMTTD',
    '.DTTTTTTD.',
    '.DTTTTTTD.',
    '..DDDDDD..'
  ]] }
});
RPGModel('potC', {
  name: 'КУВШИН', kind: 'prop', scale: 4, pal: POT_PAL,
  frames: { idle: [[
    '..DDDD....',
    '.DTTTTD...',
    '.DTTTTTD..',
    'DTTMMTTTD.',
    'DTMMMMTTD.',
    '.DTTTTTTD.',
    '..DDTTDD..',
    '.D.DD.DD..',
    '..........'
  ]] }
});
