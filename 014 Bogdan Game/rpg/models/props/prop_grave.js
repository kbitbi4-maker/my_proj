/* МОДЕЛЬ ОБЪЕКТА: «НАДГРОБИЕ» — кладбищенский памятник (непроходимо, РАЗРУШАЕМОЕ: hp, добыча).
   Scale 4, 12x12 = 48x48 px; варианты (auto): плита с крестом, крест на постаменте, покосившийся обелиск. */
const GRAVE_PAL = { S: '#6a6f78', L: '#8a9098', M: '#4c5158', D: '#2f333a', G: '#3a6a3c', g: '#274a2c' };
RPGProp('grave', { name: 'НАДГРОБИЕ', model: 'grave', block: { w: 0.6, h: 0.5 }, anim: 'idle', fps: 1,
  hp: 22, fxCol: '#b8b8c0', loot: { gold: 3, bone: 1 }, auto: ['grave', 'graveB', 'graveC'] });
RPGModel('grave', {
  name: 'НАДГРОБИЕ', kind: 'prop', scale: 4, pal: GRAVE_PAL,
  frames: { idle: [[
    '..DDDDDDDD..',
    '.DSSSSSSSSD.',
    '.DSLLLLLLSD.',
    'DSSSMMMMSSSD',
    'DSSLSSSSMSSD',
    'DSSLSMMSSSSD',
    'DSSLSSSSMSSD',
    'DSSSMMMMSSSD',
    'DSSSSSSSSSSD',
    'DMMSSSSSSMMD',
    '.DDDDDDDDDD.',
    '............'
  ]] }
});
RPGModel('graveB', {
  name: 'НАДГРОБИЕ', kind: 'prop', scale: 4, pal: GRAVE_PAL,
  frames: { idle: [[
    '....DDDD....',
    '...DSSSSD...',
    '...DSLLSD...',
    '..DDSSSSDD..',
    '.DSSSSSSSSD.',
    '.DSLLLLLLSD.',
    'DSSSSSSSSSSD',
    'DSSLSSSSLSSD',
    'DSSLSSSSLSSD',
    'DSSLSSSSLSSD',
    'DMMSSSSSSMMD',
    '.DDDDDDDDDD.'
  ]] }
});
RPGModel('graveC', {
  name: 'НАДГРОБИЕ', kind: 'prop', scale: 4, pal: GRAVE_PAL,
  frames: { idle: [[
    '....DD......',
    '...DSSD.....',
    '...DSSD.....',
    '..DDSSDD....',
    '.DSSSSSSD...',
    '.DSLLLSSD...',
    'DSSSSSSSSD..',
    'DSSGgSSSSD..',
    'DSSSSSSSSSD.',
    'DMMSSSSSSMMD',
    '.DDDDDDDDDD.',
    '............'
  ]] }
});
