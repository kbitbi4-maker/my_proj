/* МОДЕЛЬ МОНСТРА: «ТЁМНЫЙ КУЛЬТИСТ» — бьёт тёмной магией (дальний бой).
   Кадры: idle (1), walk (2), attack (1 — шар поднят). Размер кадра 14x16, scale 2 -> 28x32 px.
   Символы: D — балахон, d — тень, P — фиолетовая оторочка, O — шар,
   S — лицо, E — глаза, T — посох. */
RPGModel('cultist', {
  name: 'ТЁМНЫЙ КУЛЬТИСТ', kind: 'mon', scale: 2,
  pal: { D: '#2a2438', d: '#1a1626', P: '#6a3a8a', O: '#b07aff', S: '#c8b8a8', E: '#ff5a4a', T: '#5a4a3a' },
  fps: { idle: 2, walk: 7, attack: 9 },
  frames: {
    idle: [[
      '.....DDDD.....',
      '....DDDDDD....',
      '....DSSSSD....',
      '....DSESED....',
      '....DSSSSD....',
      '...DDDDDDDD..O',
      '..DDDPPPPDD.T.',
      '..DDDPPPPDD.T.',
      '..DDDPPPPDD.T.',
      '..DDDDPPPPD.T.',
      '..DDDDPPPPD.T.',
      '...DDDPPPD..T.',
      '...DDDPPPD..T.',
      '...DDDDDD..T..',
      '...dddddd..T..',
      '...DDDDDD.....'
    ]],
    walk: [
      [
        '.....DDDD.....',
        '....DDDDDD....',
        '....DSSSSD....',
        '....DSESED....',
        '....DSSSSD....',
        '...DDDDDDDD..O',
        '..DDDPPPPDD.T.',
        '..DDDPPPPDD.T.',
        '..DDDPPPPDD.T.',
        '..DDDDPPPPD.T.',
        '..DDDDPPPPD.T.',
        '...DDDPPPD..T.',
        '...DDDPPPD..T.',
        '...DDDDDD..T..',
        '...dddddd..T..',
        '...DDDDDD.....'
      ],
      [
        '.....DDDD.....',
        '....DDDDDD....',
        '....DSSSSD....',
        '....DSESED....',
        '....DSSSSD....',
        '...DDDDDDDD..O',
        '..DDDPPPPDD.T.',
        '..DDDPPPPDD.T.',
        '..DDDPPPPDD.T.',
        '..DDDDPPPPD.T.',
        '..DDDDPPPPD.T.',
        '...DDDPPPD..T.',
        '...DDDPPPD..T.',
        '..DDDDDD...T..',
        '..dddddd...T..',
        '..DDDDDD......'
      ]
    ],
    attack: [[
      '.....DDDD...O.',
      '....DDDDDD..O.',
      '....DSSSSD..T.',
      '....DSESED..T.',
      '....DSSSSD..T.',
      '...DDDDDDDD.T.',
      '..DDDPPPPDD.T.',
      '..DDDPPPPDD.T.',
      '..DDDPPPPDD.T.',
      '..DDDDPPPPD.T.',
      '..DDDDPPPPD.T.',
      '...DDDPPPD..T.',
      '...DDDPPPD..T.',
      '...DDDDDD..T..',
      '...dddddd..T..',
      '...DDDDDD.....'
    ]]
  }
});
