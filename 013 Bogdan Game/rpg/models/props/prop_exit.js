/* МОДЕЛИ ОБЪЕКТОВ: ПЕРЕХОДЫ МЕЖДУ КАРТАМИ (появляются после победы над боссом).
   boat — ЛОДКА у берега (клик/F → отплыть на следующую карту); cliffPass — СКАЛЬНЫЙ ПРОХОД (арка в скале).
   Оба объекта проходимы (block: 0) и помечены act: 'next' — взаимодействие по F (nearProp). */
const EXIT_PAL = {
  D: '#2a2118', W: '#5a4228', w: '#7a5a36', L: '#9a7448', s: '#a89a78', S: '#d8c8a8',
  A: '#14181e', C: '#0c1014', N: '#2c343f', M: '#55606e', K: '#e8c341', Y: '#ffd24a', G: '#2f5a33'
};
// ЛОДКА: корпус-полумесяц с обшивкой, мачта с реем и свёрнутым парусом, весло, фонарь на носу
function rpgBoatArt() {
  const W = 26, H = 16, rows = [];
  for (let y = 0; y < H; y++) {
    const r = [];
    for (let x = 0; x < W; x++) {
      let ch = '.';
      const u = x - 12.5;
      if (y >= 8 && y <= 14) {                        // корпус
        const k = (y - 8) / 6;
        const half = 12 - k * k * 11;
        if (Math.abs(u) <= half) {
          if (y === 8) ch = 'D';
          else if (Math.abs(u) > half - 1.2) ch = 'D';
          else ch = (y < 10) ? ((x + y) % 3 === 0 ? 'L' : 'W') : ((x + y * 2) % 4 === 0 ? 'w' : 'W');
          if (y >= 13) ch = 'D';
        }
      }
      if (x === 11 && y >= 1 && y <= 9) ch = 'W';     // мачта (светлая грань)
      if (x === 12 && y >= 1 && y <= 9) ch = 'D';     // ... и тёмная
      if (y === 4 && x >= 8 && x <= 17) ch = 'D';     // рей
      if (y === 5 && x >= 9 && x <= 16) ch = (x % 2 ? 's' : 'S');   // свёрнутый парус
      if (y === 6 && x >= 9 && x <= 16) ch = (x % 2 ? 'S' : 's');
      if (y === 7 && x >= 10 && x <= 15) ch = 's';
      if (y === 7 && x === 20) ch = 'K';              // фонарь на носу
      if (y === 8 && x === 20) ch = 'Y';
      if (y >= 6 && y <= 11 && x === 8 + (y - 6)) ch = 'L';          // весло
      if (y === 12 && x >= 13 && x <= 16) ch = 'L';
      r.push(ch);
    }
    rows.push(r.join(''));
  }
  return rows;
}
// СКАЛЬНЫЙ ПРОХОД: арка-тоннель в скале (тёмный зев, огоньки-указатели, каменная кладка)
function rpgPassArt() {
  const W = 32, H = 24, rows = [];
  for (let y = 0; y < H; y++) {
    const r = [];
    for (let x = 0; x < W; x++) {
      let ch = '.';
      const u = Math.abs(x - 15.5);
      const n = rpgHash(x, y, 3);
      const archTop = 3 + u * 0.5 + n * 1.6;
      const hole = u < 6.2 - y * 0.04;
      if (y >= archTop && y < H && Math.abs(x - 15.5) < 15 - (H - y) * 0.42) {
        if (hole && y > archTop + 2) ch = (y > H - 5) ? (n > 0.5 ? 'A' : 'C') : (n > 0.72 ? 'C' : 'A');
        else ch = n > 0.82 ? 'L' : (n > 0.6 ? 'M' : (n > 0.38 ? 'S' : 'N'));
        if (y === H - 1) ch = 'D';
        if (!hole && u > 6.4 && u < 8.4 && n > 0.86) ch = 'G';        // мох на камне
      }
      if (hole && y >= archTop + 2 && y <= H - 4 && n > 0.93) ch = 'Y';   // огоньки в проёме
      r.push(ch);
    }
    rows.push(r.join(''));
  }
  return rows;
}
RPGProp('boat', { name: 'ЛОДКА (ПЕРЕПРАВА)', model: 'boat', block: 0, tall: true, act: 'next', anim: 'idle', fps: 1 });
RPGModel('boat', { name: 'ЛОДКА', kind: 'prop', scale: 4, pal: EXIT_PAL, frames: { idle: [rpgBoatArt()] } });
RPGProp('cliffPass', { name: 'СКАЛЬНЫЙ ПРОХОД', model: 'cliffPass', block: 0, tall: true, act: 'next', anim: 'idle', fps: 1 });
RPGModel('cliffPass', { name: 'СКАЛЬНЫЙ ПРОХОД', kind: 'prop', scale: 4, pal: EXIT_PAL, frames: { idle: [rpgPassArt()] } });
