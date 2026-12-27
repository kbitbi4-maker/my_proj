/* МОДЕЛЬ ЛАНДШАФТА: «ПЕСОК» — берег реки (проходимо) */
RPGTile('sand', {
  name: 'ПЕСОК', walk: true, col: '#6b5c3e',
  draw: function (g, cx, cy, tx, ty) {
    const h = rpgHash(tx, ty, 1);
    isoFill(g, cx, cy, '#68593c');                       // ровный тон — без «квадратиков» на стыках тайлов
    for (let i = 0; i < 4; i++) {
      const u = rpgHash(tx, ty, 2 + i) * 2.4 - 1.2, v = rpgHash(tx, ty, 9 + i) * 2.0 - 1.0;
      isoBlob(g, cx, cy, u, v, 6, 2, i % 2 ? '#7a6a48' : '#5c4f35');
    }
    if (h > 0.88) isoBlob(g, cx, cy, -0.2, 0.1, 4, 3, '#8b8b7a');   // ракушка/камешек
  }
});
