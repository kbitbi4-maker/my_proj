/* МОДЕЛЬ ЛАНДШАФТА: «ТРАВА» — луга и опушка леса (проходимо) */
RPGTile('grass', {
  name: 'ТРАВА', walk: true, col: '#2c4728',
  draw: function (g, cx, cy, tx, ty) {
    const h = rpgHash(tx, ty, 1);
    isoFill(g, cx, cy, '#2c4728');                       // ровный тон — без «квадратиков» на стыках тайлов
    for (let i = 0; i < 4; i++) {
      const u = rpgHash(tx, ty, 2 + i) * 2.4 - 1.2, v = rpgHash(tx, ty, 9 + i) * 2.0 - 1.0;
      isoBlob(g, cx, cy, u, v, 5, 2, i % 2 ? '#3c6034' : '#365732');
    }
    if (h > 0.84) { isoBlob(g, cx, cy, 0.3, -0.2, 3, 6, '#4c7d3f'); isoBlob(g, cx, cy, 0.5, 0.1, 3, 5, '#447237'); }
    if (h < 0.07) isoBlob(g, cx, cy, -0.4, 0.3, 5, 3, '#5b5342');
  }
});
