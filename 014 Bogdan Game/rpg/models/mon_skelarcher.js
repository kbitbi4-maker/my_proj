/* МОДЕЛЬ МОНСТРА: «СКЕЛЕТ-ЛУЧНИК» — стреляет костью (дальний бой).
   Кадры: idle (1), walk (2), attack (1 — лук натянут). Размер кадра 14x16, scale 2 -> 28x32 px.
   Символы: N — кость, n — тень кости, H — капюшон, E — глазницы, T — лук, W — тетива. */
RPGModel('skelArcher', {
  name: 'СКЕЛЕТ-ЛУЧНИК', kind: 'mon', scale: 2,
  pal: { N: '#dfe0d0', n: '#9a9c8c', H: '#2f4a3a', E: '#e04a3a', T: '#8a6a3a', W: '#dfe8f2' },
  fps: { idle: 2, walk: 7, attack: 9 },
  frames: {
    idle: [[
      '....HHHH......',
      '...HHHHHH.....',
      '...HNNNNH.....',
      '...HNENNH.....',
      '....NNNN......',
      '....HHHH......',
      '...NNNNNN..T..',
      '..NNNNNNNN.TW.',
      '..NnNNNNnN.TW.',
      '...NNNNNN..TW.',
      '...NnNNnN..T..',
      '...NN..NN.....',
      '...NN..NN.....',
      '...NN..NN.....',
      '..nnn..nnn....',
      '..nnn..nnn....'
    ]],
    walk: [
      [
        '....HHHH......',
        '...HHHHHH.....',
        '...HNNNNH.....',
        '...HNENNH.....',
        '....NNNN......',
        '....HHHH......',
        '...NNNNNN..T..',
        '..NNNNNNNN.TW.',
        '..NnNNNNnN.TW.',
        '...NNNNNN..TW.',
        '...NnNNnN..T..',
        '...NN..NN.....',
        '...NN..NN.....',
        '...NN..NN.....',
        '..nnn..nnn....',
        '..nnn..nnn....'
      ],
      [
        '....HHHH......',
        '...HHHHHH.....',
        '...HNNNNH.....',
        '...HNENNH.....',
        '....NNNN......',
        '....HHHH......',
        '...NNNNNN..T..',
        '..NNNNNNNN.TW.',
        '..NnNNNNnN.TW.',
        '...NNNNNN..TW.',
        '...NnNNnN..T..',
        '..NN....NN....',
        '..NN....NN....',
        '..NN....NN....',
        '.nnn....nnn...',
        '.nnn....nnn...'
      ]
    ],
    attack: [[
      '....HHHH......',
      '...HHHHHH.....',
      '...HNNNNH.....',
      '...HNENNH.....',
      '....NNNN......',
      '....HHHH......',
      '...NNNNNN.T...',
      '..NNNNNNNNTW..',
      '..NnNNNNnNTW..',
      '...NNNNNN.TW..',
      '...NnNNnN.T...',
      '...NN..NN.....',
      '...NN..NN.....',
      '...NN..NN.....',
      '..nnn..nnn....',
      '..nnn..nnn....'
    ]]
  }
});
