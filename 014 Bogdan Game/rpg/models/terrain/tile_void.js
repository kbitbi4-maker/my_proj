/* МОДЕЛЬ ЛАНДШАФТА: «ПУСТОТА» — неигровой край карты (тёмный обрыв, непроходимо) */
RPGTile('void', {
  name: 'ПУСТОТА', walk: false, col: '#0a0d11',
  draw: function (g, cx, cy, tx, ty) {
    isoFill(g, cx, cy, '#0a0d11');
    if (rpgHash(tx, ty, 5) > 0.7) isoBlob(g, cx, cy, 0.4, 0.1, 8, 3, '#11161d');
  }
});
