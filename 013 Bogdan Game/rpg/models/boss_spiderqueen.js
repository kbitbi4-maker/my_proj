/* МОДЕЛЬ БОССА: «ПАУЧЬЯ МАТКА» (логово «Лесного кольца») — огромный паук: тёмно-лиловое брюхо,
   восемь лап-дуг, гроздь красных глаз, белые жвала. Кадр 20x16, scale 3 → 120x96 px (шире героя, низкая).
   Символы: B — брюхо, b — тень брюха, L — лапы, E — глаза, K — жвала. */
const SPIDERQ_A = [
  '..LL...LL..LL...LL..',
  '.LL.....LLLL.....LL.',
  '.L.......BB.......L.',
  'LL......BBBB......LL',
  'L......BBBBBB......L',
  '.L....BBEBBEBB....L.',
  '..L...BBEBBEBB...L..',
  '..L..BBBBBBBBBB..L..',
  '...L.BBBbbbbBBB.L...',
  '...L.BBBBbbBBBB.L...',
  '...LL.BBBBBBBB.LL...',
  '....L.BBBBBBBB.L....',
  '....LL.BKBBBBKB.LL..',
  '.....L..BKKKKB..L...',
  '.....LL..BBBB..LL...',
  '......LL......LL....'
];
const SPIDERQ_B = SPIDERQ_A.slice();
bossStamp(SPIDERQ_B, 0, 4, [
  'L......BBBBBB......L',
  '.L....BBEBBEBB....L.',
  '..L...BBEBBEBB...L..',
  '..L..BBBBBBBBBB..L..',
  '...L.BBBbbbbBBB.L...'
]);
bossStamp(SPIDERQ_B, 5, 12, ['L..BKKKKB..L']);
RPGModel('spiderQueen', {
  name: 'ПАУЧЬЯ МАТКА', kind: 'boss', scale: 3,
  pal: { B: '#4a3a5a', b: '#2e2438', L: '#6a5a7a', E: '#ff3324', K: '#e8e2d0' },
  fps: { idle: 2.5, walk: 8, attack: 6 },
  frames: {
    idle: [SPIDERQ_A, bossShift(SPIDERQ_A, 0, 1)],
    walk: [bossShift(SPIDERQ_A, -1, 0), bossShift(SPIDERQ_A, 1, 0)],
    attack: [SPIDERQ_B, bossShift(SPIDERQ_A, 0, -1)]
  }
});
