/* МОДЕЛИ ОБЪЕКТОВ: «ВАЛУН» — невысокий камень (непроходим, но ПРОСТРЕЛИВАЕТСЯ: снаряды летят поверх).
   Scale 4 (4 px на символ — как у героев), 12x10 = 48x40 px (полроста героя 72 px) — валун читается
   как реальный камень, а не как мелкая галька. Варианты отрисовки (auto): округлый валун, пара камней,
   плоский замшелый — на карте не «копипаст». */
const ROCK_PAL = { D: '#262b33', S: '#59616e', M: '#434a56', L: '#7b8593', K: '#9aa4b2', G: '#3a6a3c', g: '#274a2c', C: '#1a1f26' };
RPGProp('rock', { name: 'ВАЛУН', model: 'rock', block: { w: 0.9, h: 0.6 }, shot: true, anim: 'idle', fps: 1,
  auto: ['rock', 'rockB', 'rockC'] });
RPGModel('rock', {
  name: 'ВАЛУН', kind: 'prop', scale: 4, pal: ROCK_PAL,
  frames: { idle: [[
    '....DDDD....',
    '..DDLLLLDD..',
    '.DLLKLLLLSD.',
    'DLKKLLSSSSSD',
    'DLLLLSSSSSSD',
    'DLLSSSSSMSSD',
    'DSSSMSSSMSSD',
    'DSSSMMSSSSSD',
    '.DSSSSSSSSD.',
    '..DDDDDDDD..'
  ]] }
});
RPGModel('rockB', {
  name: 'ВАЛУН', kind: 'prop', scale: 4, pal: ROCK_PAL,
  frames: { idle: [[
    '..DDD...DDD.',
    '.DLLLD.DLLSD',
    '.DLLLD.DLSSD',
    'DLLSSDDLSSSD',
    'DLLSSSSSSSSD',
    'DSSSSSMSSSSD',
    'DSSMMMSSSSSD',
    '.DSSSSSSSSD.',
    '..DDDDDDDD..',
    '............'
  ]] }
});
RPGModel('rockC', {
  name: 'ВАЛУН', kind: 'prop', scale: 4, pal: ROCK_PAL,
  frames: { idle: [[
    '...DDDDDD...',
    '..DLLLLLLD..',
    '.DLLKLLSSSD.',
    'DLLSSSSSSSSD',
    'DLSGGSGGSSSD',
    'DSSGggSSSSSD',
    '.DSSSSSSSSD.',
    '..DDDDDDDD..',
    '............'
  ]] }
});
