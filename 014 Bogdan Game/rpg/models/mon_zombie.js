/* МОДЕЛЬ МОНСТРА: «ЗОМБИ» — медленный, гнилая кожа, рваная одежда, тянет руки вперёд.
   Кадры: idle (1), walk (2), attack (1). Размер кадра 14x16, scale 2 -> 28x32 px.
   Символы: S — кожа, s — тень кожи, C — одежда, D — сапоги/тени, E — глаз. */
RPGModel('zombie', {
  name: 'ЗОМБИ', kind: 'mon', scale: 2,
  pal: { S: '#6a8a5a', s: '#4a6540', C: '#5a4a3a', D: '#3a2f26', E: '#e8e04a' },
  fps: { idle: 2, walk: 6, attack: 8 },
  frames: {
    idle: [[
      '....SSSS......',
      '...SSSSSS.....',
      '...SESSSS.....',
      '...SSSSSS.....',
      '....SSSS......',
      '....CCCC......',
      '...CCCCCC.....',
      '..sCCCCCCSs...',
      '..sCCCCCCSs...',
      '...CCCCCC.....',
      '...CCCCCC.....',
      '...CC..CC.....',
      '...CC..CC.....',
      '...CC..CC.....',
      '..DDD..DDD....',
      '..DDD..DDD....'
    ]],
    walk: [
      [
        '....SSSS......',
        '...SSSSSS.....',
        '...SESSSS.....',
        '...SSSSSS.....',
        '....SSSS......',
        '....CCCC......',
        '...CCCCCC.....',
        '..sCCCCCCSs...',
        '..sCCCCCCSs...',
        '...CCCCCC.....',
        '...CCCCCC.....',
        '...CC..CC.....',
        '...CC..CC.....',
        '...CC..CC.....',
        '..DDD..DDD....',
        '..DDD..DDD....'
      ],
      [
        '....SSSS......',
        '...SSSSSS.....',
        '...SESSSS.....',
        '...SSSSSS.....',
        '....SSSS......',
        '....CCCC......',
        '...CCCCCC.....',
        '..sCCCCCCSs...',
        '..sCCCCCCSs...',
        '...CCCCCC.....',
        '...CCCCCC.....',
        '..CC....CC....',
        '..CC....CC....',
        '..CC....CC....',
        '.DDD....DDD...',
        '.DDD....DDD...'
      ]
    ],
    attack: [[
      '....SSSS......',
      '...SSSSSS.....',
      '...SESSSS.....',
      '...SSSSSS.....',
      '....SSSS......',
      '....CCCC......',
      '...CCCCCC..SS.',
      '..sCCCCCC.SS..',
      '..sCCCCCC.....',
      '...CCCCCC.....',
      '...CCCCCC.....',
      '...CC..CC.....',
      '...CC..CC.....',
      '...CC..CC.....',
      '..DDD..DDD....',
      '..DDD..DDD....'
    ]]
  }
});
