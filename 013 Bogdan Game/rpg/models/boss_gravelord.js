/* МОДЕЛИ БОССОВ: «ВЛАДЫКА МОГИЛ» (склеп «Дуги могил») + общие помощники кадров боссов
   (bossStamp — вписать узор в кадр, bossShift — сдвиг/покачивание кадра).
   Владыка Могил — лич в рваном плаще, корона из костей, красные глаза, коса (B — кость, b — тень кости,
   K — корона, R — глаза, C/c — плащ, S — сталь косы, T — рукоять). Кадр 18x22, scale 3 → 108x132 px. */
function bossStamp(rows, x, y, pat) {
  for (let i = 0; i < pat.length; i++) {
    const r = y + i;
    if (r < 0 || r >= rows.length) continue;
    for (let j = 0; j < pat[i].length; j++) {
      const ch = pat[i][j], c = x + j;
      if (ch !== '.' && c >= 0 && c < rows[r].length) rows[r] = rows[r].slice(0, c) + ch + rows[r].slice(c + 1);
    }
  }
}
function bossShift(rows, dx, dy) {
  const W = rows[0].length, out = [], dots = new Array(W + 1).join('.');
  for (let y = 0; y < rows.length; y++) {
    const src = y - dy;
    if (src < 0 || src >= rows.length) { out.push(dots); continue; }
    const r = rows[src];
    if (!dx) { out.push(r); continue; }
    if (dx > 0) out.push(new Array(dx + 1).join('.') + r.slice(0, W - dx));
    else out.push(r.slice(-dx) + new Array(-dx + 1).join('.'));
  }
  return out;
}
const GRAVELORD_A = [
  '.....K..K..K......',
  '.....KKKKKKK......',
  '....bBBBBBBBb.....',
  '....bBBBBBBBb.....',
  '....bBRRBRRBBb....',
  '....bBBBBBBBb.....',
  '....cbBBBBBBbc....',
  '...cCcbBBBBbccC...',
  '..cCCcbBBBBbccCc..',
  '..cCCCbbbbbBBCCc..',
  '.cCCCCcBBBBBcCCCc.',
  '.cCCCCcBBBBBcCCCc.',
  '.cCCCCcBBBBBcCCCc.',
  '..cCCCcBBBBBcCCc..',
  '..cCCc.cBBBc.cCc..',
  '...cc..cBBBc..cc..',
  '....c..cBBBc..c...',
  '...cc..bbbbb..cc..',
  '..ccc..bbbbb..ccc.',
  '..ccc..bbbbb..ccc.',
  '.ccccc.bbbbb.ccccc',
  '.ccccc.bbbbb.ccccc'
];
const GRAVELORD_B = GRAVELORD_A.slice();
bossStamp(GRAVELORD_B, 0, 3, [
  '....bBRRBRRBBb....',
  '....bBBBBBBBb....',
  '....bBbbbbbBb.....',
  '...ccbBBBBBbcc....',
  '.cCCccbBBBBbccCCc.',
  '.cCCccbBBBBbccCCS.',
  'cCCCccbbbbbccCCCS.',
  'cCCCCcBBBBBcCCCCS.',
  'cCCCCcBBBBBcCCCTS.',
  '.cCCCcBBBBBcCCcTS.',
  '.cCCCcBBBBBcCTSS..',
  '..cCCc.cBBBc.cT...'
]);
bossStamp(GRAVELORD_B, 14, 8, ['S', 'S', 'S', 'S', 'T', 'T', 'T']);
RPGModel('graveLord', {
  name: 'ВЛАДЫКА МОГИЛ', kind: 'boss', scale: 3,
  pal: { K: '#c8c2a0', B: '#b8b6a4', b: '#6e6c62', R: '#ff4030', C: '#1e2030', c: '#15161f', S: '#b8c4d0', T: '#6a4a2a' },
  fps: { idle: 2.2, walk: 5, attack: 6 },
  frames: {
    idle: [GRAVELORD_A, bossShift(GRAVELORD_A, 0, 1)],
    walk: [bossShift(GRAVELORD_A, -1, 0), bossShift(GRAVELORD_A, 1, 0)],
    attack: [GRAVELORD_B, bossShift(GRAVELORD_B, 1, 0)]
  }
});
