/* МОДЕЛИ ОБЪЕКТОВ: ДЕКОР НА СТЕНАХ (картина, витраж-окно, голова чучела, доспех, оружие).
   Декор не занимает тайл (block: 0) и живёт ВМЕСТЕ со стеной: рисуется на её передней грани
   плоским спрайтом, наклонённым по изометрии (propGeom/drawPropGeom в render.js), на высоте
   up пикселей над полом. Ставится в «Редакторе зданий» (инструменты КАРТИНА/ВИТРАЖ/ЧУЧЕЛО/…). */
function decorDef(id, name, model, up, face, pal, rows) {
  RPGProp(id, { name: name, model: model, block: 0, decor: true, up: up, face: face || 0, tall: true, anim: 'idle', fps: 1 });
  RPGModel(model, { name: name, kind: 'prop', scale: 2, pal: pal, frames: { idle: [rows] } });
}
decorDef('decorPicture', 'КАРТИНА', 'decorPicture', 22, 0,
  { F: '#3a2416', G: '#b8862a', D: '#241a12', B: '#4a5a6a', C: '#6a8098', K: '#d8c08a' },
  [
    '..FFFFFFFFFF..',
    '.FGGGGGGGGGGF.',
    '.FGDDDDDDDDGF.',
    '.FGDBBBBBBDGF.',
    '.FGDBCCCBBDGF.',
    '.FGDBCCBCBDGF.',
    '.FGDBCCCBBDGF.',
    '.FGDBBBBBBDGF.',
    '.FGDDDDDDDDGF.',
    '.FGGGGGGGGGGF.',
    '..FFFFFFFFFF..',
    '....KGGGGK....'
  ]);
decorDef('decorWindow', 'ОКНО-ВИТРАЖ', 'decorWindow', 16, 0,
  { D: '#1e242b', S: '#6a7280', Z: '#2a4a66', z: '#3a6a8c', Y: '#e8c341', B: '#7a9ac0' },
  [
    '..DDDDDDDD..',
    '.DSSSSSSSSD.',
    '.DSZZZZZZSD.',
    '.DSZzzzzZSD.',
    '.DSZzYYzZSD.',
    '.DSZzYYzZSD.',
    '.DSZzzzzZSD.',
    '.DSZZZZZZSD.',
    '.DSZzzzzZSD.',
    '.DSZzYYzZSD.',
    '.DSZzzzzZSD.',
    '.DSZZZZZZSD.',
    '.DSSSSSSSSD.',
    '..DDDDDDDD..'
  ]);
decorDef('decorTrophy', 'ГОЛОВА ЧУЧЕЛА', 'decorTrophy', 30, 0,
  { A: '#c8bda0', B: '#6a4a30', b: '#4a3220', W: '#e8e8e0', M: '#8a6a4a', D: '#2a1e16' },
  [
    '.A........A.',
    '..A......A..',
    '.AA......AA.',
    '..A.BBBB.A..',
    '...BBBBBB...',
    '..BBBWWBBB..',
    '..BBBBBBBB..',
    '..bBMMMMBb..',
    '...BMMMMB...',
    '....BMMB....',
    '.....bb.....',
    '....DDDD....'
  ]);
decorDef('decorArmor', 'ДОСПЕХ НА СТЕНЕ', 'decorArmor', 20, 0,
  { A: '#5c6270', C: '#7c8694', D: '#2a2e36', G: '#b8862a', Y: '#e8c341' },
  [
    '..DD....DD..',
    '.DCCD..DCCD.',
    '.DCAADDCCAD.',
    '..DCAAAACD..',
    '..DCAGGACD..',
    '..DCAYYACD..',
    '..DCAAAACD..',
    '..DAAADAAD..',
    '..DCAAAACD..',
    '..DAAADAAD..',
    '..DDAAAAAD..',
    '...DDAADD...',
    '....DDDD....'
  ]);
decorDef('decorWeapons', 'ОРУЖИЕ НА СТЕНЕ', 'decorWeapons', 20, 0,
  { M: '#8a94a8', C: '#c8d0dc', G: '#b8862a', T: '#6a4f33', D: '#2a2e36' },
  [
    'M............M',
    '..M........M..',
    '...M......M...',
    '....M....M....',
    '.....M..M.....',
    '......MM......',
    '.....GMMG.....',
    '....G.MM.G....',
    '.....T..T.....',
    '.....T..T.....',
    '....DD..DD....',
    '....DD..DD....'
  ]);
