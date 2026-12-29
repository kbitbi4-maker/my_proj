/* ВОЙСКА ТОРГАРДА (вражеское королевство): те же кадры, что у героев (воин/лучник),
   но в СИНЕЙ расцветке — синие плюмаж и капюшон, холодная сталь, тёмно-синие плащи.
   Кадры, fps и масштаб берутся у базовых моделей (hero_warrior.js / hero_archer.js). */
(function () {
  const W = RPG_MODELS.warrior, A = RPG_MODELS.archer;
  if (W) RPGModel('blueSword', {
    name: 'МЕЧНИК ТОРГАРДА', kind: 'mon', scale: W.scale, fps: W.fps,
    pal: Object.assign({}, W.pal, { R: '#2a55b8', C: '#8fb4f0', A: '#8f9bb4', B: '#3c4a6e' }),
    frames: W.frames
  });
  if (A) RPGModel('blueArcher', {
    name: 'ЛУЧНИК ТОРГАРДА', kind: 'mon', scale: A.scale, fps: A.fps,
    pal: Object.assign({}, A.pal, { G: '#2c4aa0', g: '#1d2f63', L: '#4a5a8a', l: '#33406a', B: '#2b3550' }),
    frames: A.frames
  });
})();
