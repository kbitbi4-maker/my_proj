/* МОДЕЛЬ МОНСТРА: «БЕС» — мелкий быстрый красный чертёнок с рожками и крыльями.
   Кадры: idle (1), walk (2), attack (1). Размер кадра 14x14, scale 2 -> 28x28 px.
   Символы: R — кожа, r — тень, Y — рога, E — глаза, W — крылья, T — хвост. */
RPGModel('imp', {
  name: 'БЕС', kind: 'mon', scale: 2,
  pal: { R: '#b03a2e', r: '#7e2820', Y: '#e8d078', E: '#ffe066', W: '#5a2a3a', T: '#7e2820' },
  fps: { idle: 2, walk: 10, attack: 10 },
  frames: {
    idle: [[
      '..Y......Y....',
      '...RRRRRR.....',
      '..RRRRRRRR....',
      '..RERREERR....',
      '..RRRRRRRR....',
      '...RRRRRR.....',
      '..rRRRRRRr....',
      '.WWrRRRRrWW...',
      '.WWrRRRRrWW...',
      '...rRRRRr.....',
      '...RR..RR.....',
      '...RR..RR.....',
      '..rrr..rrr....',
      '..rrr..rrr....'
    ]],
    walk: [
      [
        '..Y......Y....',
        '...RRRRRR.....',
        '..RRRRRRRR....',
        '..RERREERR....',
        '..RRRRRRRR....',
        '...RRRRRR.....',
        '..rRRRRRRr....',
        '.WWrRRRRrWW...',
        '.WWrRRRRrWW...',
        '...rRRRRr.....',
        '...RR..RR.....',
        '...RR..RR.....',
        '..rrr..rrr....',
        '..rrr..rrr....'
      ],
      [
        '..Y......Y....',
        '...RRRRRR.....',
        '..RRRRRRRR....',
        '..RERREERR....',
        '..RRRRRRRR....',
        '...RRRRRR.....',
        '..rRRRRRRr....',
        '..WrRRRRrW....',
        '.WWrRRRRrWW...',
        '...rRRRRr.....',
        '..RR....RR....',
        '..RR....RR....',
        '.rrr....rrr...',
        '.rrr....rrr...'
      ]
    ],
    attack: [[
      '..Y......Y....',
      '...RRRRRR.....',
      '..RRRRRRRR....',
      '..RERREERR....',
      '..RRRRRRRR....',
      '...RRRRRR..R..',
      '..rRRRRRRr.R..',
      'WWWrRRRRrWWW..',
      'WWWrRRRRrWWW..',
      '...rRRRRr.....',
      '...RR..RR.....',
      '...RR..RR.....',
      '..rrr..rrr....',
      '..rrr..rrr....'
    ]]
  }
});
