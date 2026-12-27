/* МОДЕЛЬ ОБЪЕКТА: «КОСТЁР» — отдых/лечение отряда, анимация огня (2 кадра, проходимо) */
RPGProp('campfire', { name: 'КОСТЁР', model: 'campfire', block: 0, shot: true, anim: 'idle', fps: 7, act: 'rest' });
RPGModel('campfire', {
  name: 'КОСТЁР', kind: 'prop', scale: 4,
  pal: { L: '#ffdd66', F: '#ff9a2e', R: '#e0562a', T: '#5a3f28', D: '#3a2a1c', S: '#6a6f78' },
  frames: { idle: [
    [
      '.....L......',
      '....LFL.....',
      '...LFFFL....',
      '...RFFFR....',
      '..RFFRFFR...',
      '.DTTTTTTTTD.',
      '..DTTTTTTD..',
      '...SSSSSS...',
      '....SSSS....'
    ],
    [
      '......L.....',
      '.....LFL....',
      '....LFFFL...',
      '....RFFFR...',
      '...RFFRFFR..',
      '.DTTTTTTTTD.',
      '..DTTTTTTD..',
      '...SSSSSS...',
      '....SSSS....'
    ]
  ] }
});
