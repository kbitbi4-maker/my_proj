/* МОДЕЛИ ОБЪЕКТОВ: ДЕРЕВЕНСКОЕ ХОЗЯЙСТВО — забор, пугало, ЯБЛОНЯ (плодовый сад), куры и свиньи
   (живые и мёртвые), павшие крестьяне (тела в захваченных деревнях).
   Живые куры/свиньи и забор — проходимые/невысокие (block: 0 / shot: true); мёртвые лежат слоем 1
   (под героями). Яблоня — дерево с плодами (block: 0.7, tall), варианты отрисовки — auto. */
const FARM_PAL = {
  T: '#6a4f33', t: '#8a6a44', D: '#3a2a1c', d: '#2a1f14',
  R: '#c8382a', r: '#ff6a54',
  G: '#2f6a33', S: '#1f4a28', M: '#3a8a3f', L: '#57a04e', K: '#8ad070',
  W: '#f0ead8', w: '#d8d0b8', Y: '#f2c02a', O: '#d08a20',
  P: '#e8a8a8', p: '#c07a7a', E: '#2a2a2a',
  A: '#a83028', B: '#6a5a48', b: '#3a2e22', C: '#d8c8b0', c: '#a89a82'
};

// ---- ЗАБОР (2 варианта: целый и покосившийся с проломом) ----
RPGProp('fence', { name: 'ЗАБОР', model: 'fence', block: { w: 0.95, h: 0.4 }, shot: true, anim: 'idle', fps: 1,
  auto: ['fence', 'fenceB'] });
RPGModel('fence', {
  name: 'ЗАБОР', kind: 'prop', scale: 4, pal: FARM_PAL,
  frames: { idle: [[
    '..t..........t..',
    '..T..........T..',
    '..T..........T..',
    'TTTTTTTTTTTTTTTT',
    '..T..........T..',
    '..t..........t..',
    'TTTTTTTTTTTTTTTT',
    '..T..........T..',
    '..T..........T..',
    '..D..........D..'
  ]] }
});
RPGModel('fenceB', {
  name: 'ЗАБОР', kind: 'prop', scale: 4, pal: FARM_PAL,
  frames: { idle: [[
    '..t..........t..',
    '..T..........T..',
    '..T.......t..T..',
    'TTTTTTTTTT...T..',
    '..T..........T..',
    '..t..........T..',
    '..T..........T..',
    '..T.....TTTTTTTT',
    '..T..........T..',
    '..D..........D..'
  ]] }
});

// ---- ПУГАЛО (на шесте, соломенная шляпа, раскинутые руки) ----
RPGProp('scarecrow', { name: 'ПУГАЛО', model: 'scarecrow', block: { w: 0.4, h: 0.3 }, shot: true, anim: 'idle', fps: 1 });
RPGModel('scarecrow', {
  name: 'ПУГАЛО', kind: 'prop', scale: 4, pal: FARM_PAL,
  frames: { idle: [[
    '....TT....',
    '....TT....',
    '..ttTTtt..',
    '...tTTt...',
    '...YYWW...',
    '...WEEW...',
    '...WWWW...',
    'BBBBttBBBB',
    '..BBtTBB..',
    '...BtTB...',
    '....TT....',
    '....TT....',
    '....TT....',
    '....TT....',
    '...TTTT...',
    '...DDDD...'
  ]] }
});

// ---- ЯБЛОНЯ (плодовое дерево): крона из шапок листвы, ствол с корнями, красные яблоки ----
function rpgAppleArt(seed) {
  const W = 38, H = 46, cx = 19, rows = [];
  const blobs = [[cx, 20, 13 + rpgHash(seed, 1, 11) * 2]];
  for (let i = 0; i < 5; i++) {
    const a = Math.PI * (1.05 + i * 0.225);
    const r = 8 + rpgHash(i, seed, 3) * 3;
    const d = 11 + rpgHash(i, seed, 4) * 4;
    blobs.push([cx + Math.cos(a) * d, 20 + Math.sin(a) * d * 0.85, r]);
  }
  blobs.push([cx - 11, 25, 8]); blobs.push([cx + 11, 24, 8]);
  const blobAt = function (x, y) {
    for (let i = blobs.length - 1; i >= 0; i--) {
      const b = blobs[i], dx = x - b[0], dy = y - b[1];
      if (dx * dx + dy * dy <= b[2] * b[2]) return b;
    }
    return null;
  };
  const trunkTop = 24;
  for (let y = 0; y < H; y++) {
    const row = [];
    for (let x = 0; x < W; x++) {
      const px = x + 0.5, py = y + 0.5;
      let ch = '.';
      if (y >= trunkTop) {
        const t = (y - trunkTop) / (H - 1 - trunkTop);
        const half = 2.2 + t * 1.6 + (t > 0.86 ? (t - 0.86) * 14 : 0);
        const dx = px - cx;
        if (Math.abs(dx) <= half) {
          const h = rpgHash(x, y >> 1, seed + 7);
          ch = dx < -half * 0.3 ? (h > 0.5 ? 't' : 'T') : (dx > half * 0.3 ? (h > 0.5 ? 'D' : 'T') : (h > 0.6 ? 'T' : 'D'));
        }
      }
      const b = blobAt(px, py);
      if (b) {
        const nx = (px - b[0]) / b[2], ny = (py - b[1]) / b[2];
        const h = rpgHash(x, y, seed + 3);
        const sh = -nx * 0.42 - ny * 0.8;
        if (sh > 0.34) ch = h > 0.55 ? 'L' : 'M';
        else if (sh > -0.28) ch = h > 0.7 ? 'L' : (h > 0.38 ? 'M' : 'G');
        else ch = h > 0.5 ? 'G' : 'S';
        if (h > 0.93) ch = 'K';
        if (h > 0.975) ch = 'R';                       // яблоко
        else if (h > 0.955) ch = 'r';
        if (!blobAt(px - 1, py) || !blobAt(px + 1, py) || !blobAt(px, py - 1) || !blobAt(px, py + 1)) ch = 'S';
      }
      row.push(ch);
    }
    rows.push(row.join(''));
  }
  return rows;
}
RPGProp('appleTree', { name: 'ЯБЛОНЯ', model: 'appleTree', block: { w: 0.7, h: 0.7 }, tall: true, anim: 'idle', fps: 1,
  auto: ['appleTree', 'appleTreeB', 'appleTreeC'] });
function appleDef(id, seed) {
  RPGModel(id, { name: 'ЯБЛОНЯ', kind: 'prop', scale: 4, pal: FARM_PAL, frames: { idle: [rpgAppleArt(seed)] } });
}
appleDef('appleTree', 1);
appleDef('appleTreeB', 2);
appleDef('appleTreeC', 3);

// ---- КУРЫ (живые: 2 варианта) и ПАВШАЯ КУРИЦА ----
const CHICKEN_ROWS = [
  '...RR.....',
  '..WWWW....',
  '..WEWWY...',
  '..WWWW....',
  '.wWWWWWW..',
  '.wWWWWWW..',
  '..wWWWW...',
  '...Y..Y...',
  '...Y..Y...'
];
RPGProp('chicken', { name: 'КУРИЦА', model: 'chicken', block: 0, shot: true, anim: 'idle', fps: 1,
  auto: ['chicken', 'chickenB'] });
RPGModel('chicken', { name: 'КУРИЦА', kind: 'prop', scale: 4, pal: FARM_PAL, frames: { idle: [CHICKEN_ROWS] } });
RPGModel('chickenB', { name: 'КУРИЦА', kind: 'prop', scale: 4, pal: FARM_PAL,
  frames: { idle: [CHICKEN_ROWS.map(function (r) { return r.split('').reverse().join(''); })] } });
RPGProp('chickenDead', { name: 'ПАВШАЯ КУРИЦА', model: 'chickenDead', block: 0, layer: 1, shot: true, anim: 'idle', fps: 1 });
RPGModel('chickenDead', {
  name: 'ПАВШАЯ КУРИЦА', kind: 'prop', scale: 4, pal: FARM_PAL,
  frames: { idle: [[
    '............',
    '..RRWW......',
    '.WWWWWWYY...',
    '..wwWW..AA..',
    '............'
  ]] }
});

// ---- СВИНЬЯ (живая) и ПАВШАЯ СВИНЬЯ ----
RPGProp('pig', { name: 'СВИНЬЯ', model: 'pig', block: 0, shot: true, anim: 'idle', fps: 1 });
RPGModel('pig', {
  name: 'СВИНЬЯ', kind: 'prop', scale: 4, pal: FARM_PAL,
  frames: { idle: [[
    '...pppppppp...',
    '..pPPPPPPPPp..',
    '.pPPPPPPPPPPp.',
    '.pPPEPPPPPPp..',
    '.pPPPPPPPPpp..',
    'pPPPPPPPPPPp..',
    'pPPPPPPPPPPPp.',
    'pPPPPPPPPPPPPp',
    '.ppPp....pPpp.',
    '..pp......pp..'
  ]] }
});
RPGProp('pigDead', { name: 'ПАВШАЯ СВИНЬЯ', model: 'pigDead', block: 0, layer: 1, shot: true, anim: 'idle', fps: 1 });
RPGModel('pigDead', {
  name: 'ПАВШАЯ СВИНЬЯ', kind: 'prop', scale: 4, pal: FARM_PAL,
  frames: { idle: [[
    '................',
    '....AAA.........',
    '..pPPPPPPPPp....',
    '.pPPEPPPPPPPp...',
    '..ppPPPPPPpp....',
    '...pp....pp.....'
  ]] }
});

// ---- ПАВШИЕ КРЕСТЬЯНЕ (тела в захваченных деревнях; 2 варианта) ----
RPGProp('peasantDead', { name: 'ТЕЛО КРЕСТЬЯНИНА', model: 'peasantDead', block: 0, layer: 1, shot: true, anim: 'idle', fps: 1,
  auto: ['peasantDead', 'peasantDeadB'] });
RPGModel('peasantDead', {
  name: 'ТЕЛО КРЕСТЬЯНИНА', kind: 'prop', scale: 4, pal: FARM_PAL,
  frames: { idle: [[
    '................',
    '....bbbb........',
    '...cCCCCb.......',
    '..cCCCCCCBBBBB..',
    '..cCCCCCBBBBBBb.',
    '...cCCCb.b..b...',
    '..AA............'
  ]] }
});
RPGModel('peasantDeadB', {
  name: 'ТЕЛО КРЕСТЬЯНИНА', kind: 'prop', scale: 4, pal: FARM_PAL,
  frames: { idle: [[
    '................',
    '...CCCC.........',
    '..cCCCCBbBBBB...',
    '..cCCCCbBBBBBb..',
    '..cCCCCBbBBBB...',
    '...cCCCb........',
    '.AA.............'
  ]] }
});

