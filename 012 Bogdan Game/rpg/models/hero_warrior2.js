/* МОДЕЛЬ ГЕРОЯ: «ВОИН» — тяжёлый рыцарский доспех, щит слева,
   длинный меч справа, закрытый шлем с красным плюмажем.
   Кадры: idle (2), walk (4), attack (2).
   Размер кадра 16x18, scale 2 -> 32x36 px.
   Символы палитры: A — сталь, B — тёмная сталь, C — блик стали,
   R — красный плюмаж, S — кожа, E — глаз, M — клинок,
   T — рукоять, L — сапоги. */

RPGModel('warrior2', {
  name: 'ВОИН 2',
  kind: 'hero',
  scale: 2,

  pal: {
    A: '#9aa7bd',
    B: '#465267',
    C: '#e0e8f4',
    R: '#c83232',
    S: '#d9a066',
    E: '#171923',
    M: '#e5edf7',
    T: '#d8a43a',
    L: '#60452f'
  },

  fps: {
    idle: 2.5,
    walk: 8,
    attack: 9
  },

  frames: {

    idle: [
      [
        '......RRR.......',
        '.....RRRRR......',
        '......CCC.......',
        '.....CCAAA......',
        '....CCABBAA.....',
        '....BAAEEAAB....',
        '...CCBAAAABCC...',
        '..CCAAAAAAAACC..',
        '.CCBAAAAAAAABC..',
        'CCBBAAAAAAABBC.M',
        'CCBBAAAAAAABBC.M',
        '.CCBAAAAAAAAB.M.',
        '..BBBAAABBBB.M..',
        '..CCBBAABBBCC...',
        '..CBBBAABBBBC...',
        '...BB..A..BB....',
        '...LL..A..LL....',
        '..LLL.....LLL...'
      ],

      [
        '.......RRR......',
        '......RRRRR.....',
        '......CCC.......',
        '.....CCAAA......',
        '....CCABBAA.....',
        '....BAAEEAAB....',
        '...CCBAAAABCC...',
        '..CCAAAAAAAACC..',
        '.CCBAAAAAAAABC..',
        'CCBBAAAAAAABBC.M',
        'CCBBAAAAAAABBC.M',
        '.CCBAAAAAAAAB.M.',
        '..BBBAAABBBB.M..',
        '..CCBBAABBBCC...',
        '..CBBBAABBBBC...',
        '...BB..A..BB....',
        '...LL..A..LL....',
        '..LLL.....LLL...'
      ]
    ],

    walk: [
      [
        '......RRR.......',
        '.....RRRRR......',
        '......CCC.......',
        '.....CCAAA......',
        '....CCABBAA.....',
        '....BAAEEAAB....',
        '...CCBAAAABCC...',
        '..CCAAAAAAAACC..',
        '.CCBAAAAAAAABC..',
        'CCBBAAAAAAABBC.M',
        'CCBBAAAAAAABBC.M',
        '.CCBAAAAAAAAB.M.',
        '..BBBAAABBBB.M..',
        '..CCBBAABBBCC...',
        '..CBBBAABBBBC...',
        '...BB..A..BB....',
        '..LLL...LL......',
        '..LLL...LL......'
      ],

      [
        '......RRR.......',
        '.....RRRRR......',
        '......CCC.......',
        '.....CCAAA......',
        '....CCABBAA.....',
        '....BAAEEAAB....',
        '...CCBAAAABCC...',
        '..CCAAAAAAAACC..',
        '.CCBAAAAAAAABC..',
        'CCBBAAAAAAABBC.M',
        'CCBBAAAAAAABBC.M',
        '.CCBAAAAAAAAB.M.',
        '..BBBAAABBBB.M..',
        '..CCBBAABBBCC...',
        '..CBBBAABBBBC...',
        '...BB..A..BB....',
        '....LL...LLL....',
        '....LL...LLL....'
      ],

      [
        '......RRR.......',
        '.....RRRRR......',
        '......CCC.......',
        '.....CCAAA......',
        '....CCABBAA.....',
        '....BAAEEAAB....',
        '...CCBAAAABCC...',
        '..CCAAAAAAAACC..',
        '.CCBAAAAAAAABC..',
        'CCBBAAAAAAABBC.M',
        'CCBBAAAAAAABBC.M',
        '.CCBAAAAAAAAB.M.',
        '..BBBAAABBBB.M..',
        '..CCBBAABBBCC...',
        '..CBBBAABBBBC...',
        '...BB..A..BB....',
        '...LLL..LL......',
        '...LLL..LL......'
      ],

      [
        '......RRR.......',
        '.....RRRRR......',
        '......CCC.......',
        '.....CCAAA......',
        '....CCABBAA.....',
        '....BAAEEAAB....',
        '...CCBAAAABCC...',
        '..CCAAAAAAAACC..',
        '.CCBAAAAAAAABC..',
        'CCBBAAAAAAABBC.M',
        'CCBBAAAAAAABBC.M',
        '.CCBAAAAAAAAB.M.',
        '..BBBAAABBBB.M..',
        '..CCBBAABBBCC...',
        '..CBBBAABBBBC...',
        '...BB..A..BB....',
        '....LL...LLL....',
        '....LL...LLL....'
      ]
    ],

    attack: [
      [
        '......RRR....M..',
        '.....RRRRR..MM..',
        '......CCC...M...',
        '.....CCAAA..M...',
        '....CCABBAA.M...',
        '....BAAEEAABM...',
        '...CCBAAAABCC...',
        '..CCAAAAAAAACC..',
        '.CCBAAAAAAAABC..',
        'CCBBAAAAAAABBC..',
        'CCBBAAAAAAABBC..',
        '.CCBAAAAAAAAB...',
        '..BBBAAABBBB....',
        '..CCBBAABBBCC...',
        '..CBBBAABBBBC...',
        '...BB..A..BB....',
        '...LL..A..LL....',
        '..LLL.....LLL...'
      ],

      [
        '......RRR....MMM',
        '.....RRRRR...MMM',
        '......CCC.....MM',
        '.....CCAAA.....M',
        '....CCABBAA.....',
        '....BAAEEAAB....',
        '...CCBAAAABCC...',
        '..CCAAAAAAAACC..',
        '.CCBAAAAAAAABC..',
        'CCBBAAAAAAABBC..',
        'CCBBAAAAAAABBC..',
        '.CCBAAAAAAAAB...',
        '..BBBAAABBBB....',
        '..CCBBAABBBCC...',
        '..CBBBAABBBBC...',
        '...BB..A..BB....',
        '...LL..A..LL....',
        '..LLL.....LLL...'
      ]
    ]

  }
});