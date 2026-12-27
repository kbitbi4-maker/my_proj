/* МОДЕЛЬ МОНСТРА: «НЕКРОМАНТ» — тёмный маг, поднимающий зомби и скелетов (дальний бой, поднимает свиту).
   Кадры: idle (1), walk (2), attack (1 — посох поднят, над ним зелёный огонёк).
   Размер кадра 14x16, scale 2 -> 28x32 px.
   Символы: D — балахон, d — тень, P — зелёная оторочка, S — череп-лицо, E — глаза, B — кости на поясе,
   T — посох, O — огонёк-душа, K — посох-навершие. */
RPGModel('necromancer', {
  name: 'НЕКРОМАНТ', kind: 'mon', scale: 2,
  pal: { D: '#231e2e', d: '#141018', P: '#3f7a4a', S: '#d8d2c0', E: '#7cff6a', B: '#bfb8a4', T: '#4a3a2a', O: '#8aff6a', K: '#6a8a52' },
  fps: { idle: 2, walk: 6, attack: 8 },
  frames: {
    idle: [[
      '.....DDDD..O..',
      '....DDDDDD.K..',
      '....DSSSSD.T..',
      '....DSESED.T..',
      '....DSSSSD.T..',
      '...DDDDDDD.T..',
      '..DDDPPPPDDT..',
      '..DDDPPPPDDT..',
      '..DDDPPPPDD...',
      '..DDDDPPPPD...',
      '.DDDDDPPPPD...',
      '.DDDDBBBBDD...',
      '.DDDDDPPPDD...',
      '.DDDDDPPDDD...',
      '..ddddddddd...',
      '..DDDDDDDD....'
    ]],
    walk: [
      [
        '.....DDDD..O..',
        '....DDDDDD.K..',
        '....DSSSSD.T..',
        '....DSESED.T..',
        '....DSSSSD.T..',
        '...DDDDDDD.T..',
        '..DDDPPPPDDT..',
        '..DDDPPPPDD...',
        '..DDDPPPPDD...',
        '..DDDDPPPPD...',
        '.DDDDDPPPPD...',
        '.DDDDBBBBDD...',
        '.DDDDDPPPDD...',
        '..DDDDPPDDD...',
        '..dddddddd....',
        '..DDDDDDD.....'
      ],
      [
        '.....DDDD..O..',
        '....DDDDDD.K..',
        '....DSSSSD.T..',
        '....DSESED.T..',
        '....DSSSSD.T..',
        '...DDDDDDD.T..',
        '..DDDPPPPDDT..',
        '..DDDPPPPDD...',
        '...DDDPPPPDD..',
        '...DDDDPPPPD..',
        '..DDDDDPPPPD..',
        '..DDDDBBBBDD..',
        '..DDDDDPPPDD..',
        '...DDDDPPDDD..',
        '...dddddddd...',
        '...DDDDDDD....'
      ]
    ],
    attack: [[
      '.....DDDD..OO.',
      '....DDDDDD.K..',
      '....DSSSSD.T..',
      '....DSESED.T..',
      '....DSSSSD.T..',
      '...DDDDDDD.T..',
      '..DDDPPPPDDT..',
      '..DDDPPPPDD...',
      '..DDDPPPPDD...',
      '..DDDDPPPPD...',
      '.DDDDDPPPPD...',
      '.DDDDBBBBDD...',
      '.DDDDDPPPDD...',
      '.DDDDDPPDDD...',
      '..ddddddddd...',
      '..DDDDDDDD....'
    ]]
  }
});
