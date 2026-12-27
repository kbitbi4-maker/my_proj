/* МОДЕЛЬ ЛАНДШАФТА: «ТЁМНЫЙ ДЁРН» — кладбище и проклятые земли (проходимо) */
RPGTile('darkgrass', {
  name: 'ТЁМНЫЙ ДЁРН', walk: true, col: '#263227',
  draw: function (g, cx, cy, tx, ty) {
    const h = rpgHash(tx, ty, 1);
    isoFill(g, cx, cy, '#243026');                       // ровный тон — без «квадратиков» на стыках тайлов
    for (let i = 0; i < 3; i++) {
      const u = rpgHash(tx, ty, 2 + i) * 2.2 - 1.1, v = rpgHash(tx, ty, 7 + i) * 1.8 - 0.9;
      isoBlob(g, cx, cy, u, v, 5, 2, i % 2 ? '#334235' : '#2d3a2f');
    }
    if (h > 0.78) isoBlob(g, cx, cy, -0.3, 0.2, 4, 3, '#5a4a2c');   // опавший лист
    if (h < 0.1) isoBlob(g, cx, cy, 0.4, -0.1, 4, 4, '#3b3f46');    // камешек
  }
});
