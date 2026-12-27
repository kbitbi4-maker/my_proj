/* МОДЕЛЬ МОНСТРА: «ЯДОВИТЫЙ ПАУК» — плюётся ядом (дальний бой).
   Кадры: idle (1), walk (2), attack (1 — раскрытые жвала). Размер кадра 16x12, scale 2 -> 32x24 px.
   Символы: B — брюхо, b — тень, L — лапы, E — глаза, V — яд/жвала. */
RPGModel('spider', {
  name: 'ЯДОВИТЫЙ ПАУК', kind: 'mon', scale: 2,
  pal: { B: '#3a2c44', b: '#241a2c', L: '#5a4a66', E: '#ff5a4a', V: '#8ae05a' },
  fps: { idle: 2, walk: 12, attack: 10 },
  frames: {
    idle: [[
      '....BBBBBBBB....',
      '...BBBBBBBBBB...',
      '..EBBBBBBBBBBE..',
      '..BEBBBBBBBBEB..',
      '..BBBBBBBBBBBB..',
      '.LBBBBBBBBBBBBL.',
      '.LLBBBBBBBBBBLL.',
      '..LL.bBBBBb.LL..',
      '..L..bBBBBb..L..',
      '.L...bBBBBb...L.',
      '.LL..bBBBBb..LL.',
      'L....bBBBBb....L'
    ]],
    walk: [
      [
        '....BBBBBBBB....',
        '...BBBBBBBBBB...',
        '..EBBBBBBBBBBE..',
        '..BEBBBBBBBBEB..',
        '..BBBBBBBBBBBB..',
        '.LBBBBBBBBBBBBL.',
        '.LLBBBBBBBBBBLL.',
        '..LL.bBBBBb.LL..',
        '..L..bBBBBb..L..',
        '.L...bBBBBb...L.',
        '.LL..bBBBBb..LL.',
        'L....bBBBBb....L'
      ],
      [
        '....BBBBBBBB....',
        '...BBBBBBBBBB...',
        '..EBBBBBBBBBBE..',
        '..BEBBBBBBBBEB..',
        '..BBBBBBBBBBBB..',
        '.LBBBBBBBBBBBBL.',
        '.LLBBBBBBBBBBLL.',
        '..LL.bBBBBb.LL..',
        '...L.bBBBBb.L...',
        '.L...bBBBBb...L.',
        '..LL.bBBBBb.LL..',
        '....LbBBBBbL....'
      ]
    ],
    attack: [[
      '....BBBBBBBB....',
      '...BBBBBBBBBB...',
      '..EBBBBBBBBBBEVV',
      '..BEBBBBBBBBEB..',
      '..BBBBBBBBBBBB..',
      '.LBBBBBBBBBBBBL.',
      '.LLBBBBBBBBBBLL.',
      '..LL.bBBBBb.LL..',
      '..L..bBBBBb..L..',
      '.L...bBBBBb...L.',
      '.LL..bBBBBb..LL.',
      'L....bBBBBb....L'
    ]]
  }
});
