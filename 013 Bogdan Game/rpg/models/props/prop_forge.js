/* МОДЕЛЬ ОБЪЕКТА: «КУЗНИЦА» — горн с наковальней, открывает крафт (непроходимо) */
RPGProp('forge', { name: 'КУЗНИЦА', model: 'forge', block: { w: 1.2, h: 0.9 }, anim: 'idle', fps: 7, act: 'craft' });
RPGModel('forge', {
  name: 'КУЗНИЦА', kind: 'prop', scale: 4,
  pal: { D: '#2a2e36', S: '#5a5f68', L: '#8a8f98', F: '#ff9a2e', Y: '#ffdd66', R: '#e0562a', T: '#5a3f28' },
  frames: { idle: [
    [
      '......F.........',
      '.....FYF........',
      '....FFYFF.......',
      '....RFYFR.......',
      '...RRFYFRR......',
      '..DSSSSSSSSD....',
      '.DSSLLLLLLSSD...',
      '.DSSSSSSSSSSD...',
      '..DSSSSSSSSD....',
      '...DDSSSSDD.....',
      '....DSSSSD......',
      '....DSSSSD......',
      '...DDSSSSDD.....',
      '..DDDDDDDDDD....'
    ],
    [
      '.......F........',
      '......FYF.......',
      '.....FFYFF......',
      '.....RFYFR......',
      '....RRFYFRR.....',
      '..DSSSSSSSSD....',
      '.DSSLLLLLLSSD...',
      '.DSSSSSSSSSSD...',
      '..DSSSSSSSSD....',
      '...DDSSSSDD.....',
      '....DSSSSD......',
      '....DSSSSD......',
      '...DDSSSSDD.....',
      '..DDDDDDDDDD....'
    ]
  ] }
});
