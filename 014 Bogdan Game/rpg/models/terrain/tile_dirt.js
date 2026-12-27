/* МОДЕЛЬ ЛАНДШАФТА: «ТРОПА» — утоптанная земля/грунтовая дорога (проходимо) */
RPGTile('dirt', {
  name: 'ТРОПА', walk: true, col: '#463726',
  draw: function (g, cx, cy, tx, ty) {
    const h = rpgHash(tx, ty, 1);
    isoFill(g, cx, cy, '#463726');                       // ровный тон — без «квадратиков» на стыках тайлов
    for (let i = 0; i < 4; i++) {
      const u = rpgHash(tx, ty, 3 + i) * 2.4 - 1.2, v = rpgHash(tx, ty, 11 + i) * 2.0 - 1.0;
      isoBlob(g, cx, cy, u, v, 5, 2, i % 2 ? '#54422e' : '#3a2d20');
    }
    if (h > 0.85) isoBlob(g, cx, cy, 0.2, 0.2, 4, 3, '#6a6250');   // камешек
  }
});
