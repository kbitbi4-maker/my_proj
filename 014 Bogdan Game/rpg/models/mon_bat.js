/* МОДЕЛЬ МОНСТРА: «ПЕЩЕРНАЯ МЫШЬ» — очень быстрая, летает над землёй.
   Кадры: idle (1), walk (2 — взмахи крыльев), attack (1). Размер кадра 14x12, scale 2 -> 28x24 px.
   Символы: B — тело, b — тень, W — крылья, E — глаза, F — клыки. */
RPGModel('bat', {
  name: 'ПЕЩЕРНАЯ МЫШЬ', kind: 'mon', scale: 2,
  pal: { B: '#4a3a52', b: '#2c2234', W: '#3a2c44', E: '#ff5a4a', F: '#e8e8e8' },
  fps: { idle: 6, walk: 12, attack: 10 },
  frames: {
    idle: [[
      '...B......B...',
      '...BBBBBBBB...',
      '...BEBEBBEB...',
      '...BBFFFFBB...',
      'W..bBBBBBBb..W',
      'WW.bBBBBBBb.WW',
      'WWWbBBBBBBbWWW',
      '.WWbBBBBBBbWW.',
      '..W.bBBBBb.W..',
      '....bBBBBb....',
      '.....bBBb.....',
      '.....B..B.....'
    ]],
    walk: [
      [
        '...B......B...',
        '...BBBBBBBB...',
        '...BEBEBBEB...',
        '...BBFFFFBB...',
        'W..bBBBBBBb..W',
        'WW.bBBBBBBb.WW',
        'WWWbBBBBBBbWWW',
        '.WWbBBBBBBbWW.',
        '..W.bBBBBb.W..',
        '....bBBBBb....',
        '.....bBBb.....',
        '.....B..B.....'
      ],
      [
        '...B......B...',
        '...BBBBBBBB...',
        '...BEBEBBEB...',
        '...BBFFFFBB...',
        '...bBBBBBBb...',
        'WW.bBBBBBBb.WW',
        'WWWbBBBBBBbWWW',
        'WWWbBBBBBBbWWW',
        '..WWbBBBBbWW..',
        '....bBBBBb....',
        '.....bBBb.....',
        '.....B..B.....'
      ]
    ],
    attack: [[
      '...B......B...',
      '...BBBBBBBB...',
      '...BEBEBBEB...',
      '...BBFFFFBB...',
      'WW.bBBBBBBb.WW',
      'WWWbBBBBBBbWWW',
      'WWWbBBBBBBbWWW',
      '.WWbBBBBBBbWW.',
      '..W.bBBBBb.W..',
      '....bBBBBb....',
      '.....bBBb.....',
      '.....B..B.....'
    ]]
  }
});
