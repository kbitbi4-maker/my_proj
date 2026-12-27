/* МОДЕЛЬ МОНСТРА: «ДЕМОН» — тяжёлый боец, рога, когтистые лапы.
   Кадры: idle (1), walk (2), attack (1 — лапы вперёд с огнём). Размер кадра 16x18, scale 2 -> 32x36 px.
   Символы: R — кожа, r — тень, Y — рога/когти, E — глаза, W — клыки, F — пламя. */
RPGModel('demon', {
  name: 'ДЕМОН', kind: 'mon', scale: 2,
  pal: { R: '#8a2a2a', r: '#5e1c1c', Y: '#d8c070', E: '#ffdd55', W: '#e8e8e8', F: '#ff9a2e' },
  fps: { idle: 2, walk: 7, attack: 8 },
  frames: {
    idle: [[
      '..YY........YY..',
      '...YY......YY...',
      '....RRRRRRRR....',
      '...RRRRRRRRRR...',
      '...RERRRRRRER...',
      '...RRWWWWWWRR...',
      '..rRRRRRRRRRRr..',
      '.rrRRRRRRRRRRrr.',
      '.rrRRRRRRRRRRrr.',
      '..rRRRRRRRRRRr..',
      '..rRRRRRRRRRRr..',
      '...rRRRRRRRRr...',
      '...RRR....RRR...',
      '...RRR....RRR...',
      '...RRR....RRR...',
      '..rrrr....rrrr..',
      '..rrrr....rrrr..',
      '..rYYr....rYYr..'
    ]],
    walk: [
      [
        '..YY........YY..',
        '...YY......YY...',
        '....RRRRRRRR....',
        '...RRRRRRRRRR...',
        '...RERRRRRRER...',
        '...RRWWWWWWRR...',
        '..rRRRRRRRRRRr..',
        '.rrRRRRRRRRRRrr.',
        '.rrRRRRRRRRRRrr.',
        '..rRRRRRRRRRRr..',
        '..rRRRRRRRRRRr..',
        '...rRRRRRRRRr...',
        '...RRR....RRR...',
        '...RRR....RRR...',
        '...RRR....RRR...',
        '..rrrr....rrrr..',
        '..rrrr....rrrr..',
        '..rYYr....rYYr..'
      ],
      [
        '..YY........YY..',
        '...YY......YY...',
        '....RRRRRRRR....',
        '...RRRRRRRRRR...',
        '...RERRRRRRER...',
        '...RRWWWWWWRR...',
        '..rRRRRRRRRRRr..',
        '.rrRRRRRRRRRRrr.',
        '.rrRRRRRRRRRRrr.',
        '..rRRRRRRRRRRr..',
        '..rRRRRRRRRRRr..',
        '...rRRRRRRRRr...',
        '..RRR......RRR..',
        '..RRR......RRR..',
        '..RRR......RRR..',
        '.rrrr......rrrr.',
        '.rrrr......rrrr.',
        '.rYYr......rYYr.'
      ]
    ],
    attack: [[
      '..YY........YY..',
      '...YY......YY...',
      '....RRRRRRRR....',
      '...RRRRRRRRRR...',
      '...RERRRRRRER...',
      '...RRWWWWWWRR...',
      '..rRRRRRRRRRRr..',
      '.rrRRRRRRRRRRrFF',
      '.rrRRRRRRRRRRrFF',
      '..rRRRRRRRRRRr..',
      '..rRRRRRRRRRRr..',
      '...rRRRRRRRRr...',
      '...RRR....RRR...',
      '...RRR....RRR...',
      '...RRR....RRR...',
      '..rrrr....rrrr..',
      '..rrrr....rrrr..',
      '..rYYr....rYYr..'
    ]]
  }
});
