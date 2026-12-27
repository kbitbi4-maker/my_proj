/* МОДЕЛЬ МОНСТРА: «УПЫРЬ» — быстрый сгорбленный хищник с когтями.
   Кадры: idle (1), walk (2), attack (1 — когти вперёд). Размер кадра 14x16, scale 2 -> 28x32 px.
   Символы: S — кожа, s — тень, R — когти, E — глаз, W — клыки. */
RPGModel('ghoul', {
  name: 'УПЫРЬ', kind: 'mon', scale: 2,
  pal: { S: '#7a6a8a', s: '#584c66', R: '#c04a4a', E: '#ffdd55', W: '#e8e8e8' },
  fps: { idle: 2, walk: 9, attack: 9 },
  frames: {
    idle: [[
      '....SSSS......',
      '...SSSSSS.....',
      '...SESSSS.....',
      '...SSWSSS.....',
      '....SSSS......',
      '...sSSSSs.....',
      '..sSSSSSSs....',
      '..sSSSSSSs....',
      '...SSSSSS.....',
      '...SSSSSS.....',
      '...sSSSSs.....',
      '...SS..SS.....',
      '...SS..SS.....',
      '..sSS..SS.....',
      '..RRR..RRR....',
      '..RRR..RRR....'
    ]],
    walk: [
      [
        '....SSSS......',
        '...SSSSSS.....',
        '...SESSSS.....',
        '...SSWSSS.....',
        '....SSSS......',
        '...sSSSSs.....',
        '..sSSSSSSs....',
        '..sSSSSSSs....',
        '...SSSSSS.....',
        '...SSSSSS.....',
        '...sSSSSs.....',
        '...SS..SS.....',
        '...SS..SS.....',
        '..sSS..SS.....',
        '..RRR..RRR....',
        '..RRR..RRR....'
      ],
      [
        '....SSSS......',
        '...SSSSSS.....',
        '...SESSSS.....',
        '...SSWSSS.....',
        '....SSSS......',
        '...sSSSSs.....',
        '..sSSSSSSs....',
        '..sSSSSSSs....',
        '...SSSSSS.....',
        '...SSSSSS.....',
        '...sSSSSs.....',
        '..SS....SS....',
        '..SS....SS....',
        '..SS....SS....',
        '.RRR....RRR...',
        '.RRR....RRR...'
      ]
    ],
    attack: [[
      '....SSSS......',
      '...SSSSSS.....',
      '...SESSSS.....',
      '...SSWSSS.....',
      '....SSSS......',
      '...sSSSSs..RR.',
      '..sSSSSSSs.RR.',
      '..sSSSSSSs....',
      '...SSSSSS.....',
      '...SSSSSS.....',
      '...sSSSSs.....',
      '...SS..SS.....',
      '...SS..SS.....',
      '..sSS..SS.....',
      '..RRR..RRR....',
      '..RRR..RRR....'
    ]]
  }
});
