/* МОДЕЛЬ БОССА: «ПЛАМЕННЫЙ ГЕРЦОГ» (Пепельная арена) — рогатый демон-владыка с огненным клинком,
   рваный плащ, клыки, жёлтые глаза. Кадр 18x22, scale 3 → 108x132 px.
   Символы: R — кожа, r — тень кожи, H — рога, K — клыки, E — глаза, C/c — плащ, b — пояс,
   F/f — пламя клинка, M — клинок, T — рукоять. */
const FLAMEDUKE_A = [
  '..H............H..',
  '..HH..........HH..',
  '...HRRRRRRRRRRH...',
  '...RREEERRREERR...',
  '...RRRRRRRRRRRR...',
  '...RKKRRRRRRKKR...',
  '....RRRRRRRRRR....',
  '...cCRRRRRRRRCc...',
  '..cCCRRRRRRRRCCc..',
  '.cCCCRRbbbbRRCCCc.',
  '.cCCCRRRRRRRRCCCc.',
  '.cCCCRbRRRRbRCCCc.',
  '..cCCRRRRRRRRCCc..',
  '..ccR..RRRR..Rcc..',
  '...RR..RRRR..RR...',
  '...R...RRRR...R...',
  '...R...rrrr...R...',
  '..rR...rrrr...Rr..',
  '..rr..rrrrrr..rr..',
  '.rrr..rrrrrr..rrr.',
  '.rrr..RRRRRR..rrr.',
  '.rrr..RRRRRR..rrr.'
];
const FLAMEDUKE_B = FLAMEDUKE_A.slice();
bossStamp(FLAMEDUKE_B, 11, 0, [
  '..FF',
  '.FfF',
  '.FFF',
  '.fFF',
  '..FF',
  '..M.',
  '..M.',
  '..M.',
  '..M.',
  '..M.',
  '..M.',
  '..T.',
  '..T.',
  '..T.',
  '.TT.'
]);
RPGModel('flameDuke', {
  name: 'ПЛАМЕННЫЙ ГЕРЦОГ', kind: 'boss', scale: 3,
  pal: { R: '#c0483a', r: '#7a2a22', H: '#e8dcc0', K: '#f0e8d0', E: '#ffe066', C: '#2a1a20', c: '#1a1014',
         b: '#4a2a18', F: '#ff9a2e', f: '#ffdd66', M: '#b8c4d0', T: '#6a4a2a' },
  fps: { idle: 2.2, walk: 5, attack: 7 },
  frames: {
    idle: [FLAMEDUKE_A, bossShift(FLAMEDUKE_A, 0, 1)],
    walk: [bossShift(FLAMEDUKE_A, -1, 0), bossShift(FLAMEDUKE_A, 1, 0)],
    attack: [FLAMEDUKE_B, bossShift(FLAMEDUKE_B, 0, 1)]
  }
});
