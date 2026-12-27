/* МОДЕЛЬ МОНСТРА: «СКЕЛЕТ-МЕЧНИК» — костяк с ржавым мечом.
   Кадры: idle (1), walk (2), attack (1). Размер кадра 14x16, scale 2 -> 28x32 px.
   Символы: N — кость, n — тень кости, E — глазницы, M — клинок, R — рукоять. */
RPGModel('skeleton', {
  name: 'СКЕЛЕТ-МЕЧНИК', kind: 'mon', scale: 2,
  pal: { N: '#dfe0d0', n: '#9a9c8c', E: '#e04a3a', M: '#a8b0bc', R: '#8a4a2a' },
  fps: { idle: 2, walk: 7, attack: 9 },
  frames: {
    idle: [[
      '....NNNN......',
      '...NNNNNN.....',
      '...NENNEN.....',
      '...NNNNNN.....',
      '....NNNN......',
      '....nnnn......',
      '...NNNNNN..M..',
      '..NNNNNNNN.M..',
      '..NnNNNNnN.M..',
      '...NNNNNN..M..',
      '...NnNNnN..R..',
      '...NN..NN.....',
      '...NN..NN.....',
      '...NN..NN.....',
      '..nnn..nnn....',
      '..nnn..nnn....'
    ]],
    walk: [
      [
        '....NNNN......',
        '...NNNNNN.....',
        '...NENNEN.....',
        '...NNNNNN.....',
        '....NNNN......',
        '....nnnn......',
        '...NNNNNN..M..',
        '..NNNNNNNN.M..',
        '..NnNNNNnN.M..',
        '...NNNNNN..M..',
        '...NnNNnN..R..',
        '...NN..NN.....',
        '...NN..NN.....',
        '...NN..NN.....',
        '..nnn..nnn....',
        '..nnn..nnn....'
      ],
      [
        '....NNNN......',
        '...NNNNNN.....',
        '...NENNEN.....',
        '...NNNNNN.....',
        '....NNNN......',
        '....nnnn......',
        '...NNNNNN..M..',
        '..NNNNNNNN.M..',
        '..NnNNNNnN.M..',
        '...NNNNNN..M..',
        '...NnNNnN..R..',
        '..NN....NN....',
        '..NN....NN....',
        '..NN....NN....',
        '.nnn....nnn...',
        '.nnn....nnn...'
      ]
    ],
    attack: [[
      '....NNNN......',
      '...NNNNNN.....',
      '...NENNEN.....',
      '...NNNNNN.....',
      '....NNNN......',
      '....nnnn......',
      '...NNNNNN.....',
      '..NNNNNNNN....',
      '..NnNNNNnN....',
      '...NNNNNN..MMM',
      '...NnNNnN..R..',
      '...NN..NN.....',
      '...NN..NN.....',
      '...NN..NN.....',
      '..nnn..nnn....',
      '..nnn..nnn....'
    ]]
  }
});
