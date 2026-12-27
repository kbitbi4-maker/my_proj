/* МОДЕЛЬ ЛАНДШАФТА: «БРУСЧАТКА» — площадь лагеря (проходимо) */
RPGTile('cobble', {
  name: 'БРУСЧАТКА', walk: true, col: '#464650',
  draw: function (g, cx, cy, tx, ty) {
    isoFill(g, cx, cy, '#26262e');                       // швы между камнями
    for (let i = 0; i < 4; i++) {
      const u = (i % 2 ? 0.55 : -0.55) + (rpgHash(tx, ty, i) - 0.5) * 0.2;
      const v = (i < 2 ? -0.45 : 0.45) + (rpgHash(tx, ty, i + 4) - 0.5) * 0.2;
      isoBlob(g, cx, cy, u, v, 14, 7, rpgHash(tx, ty, i + 8) > 0.5 ? '#4a4a55' : '#43434d');
      isoBlob(g, cx, cy, u, v - 0.08, 10, 2, '#5a5a67');
    }
    if (rpgHash(tx, ty, 15) > 0.8) isoBlob(g, cx, cy, 0.1, 0.05, 6, 3, '#3b5a34');   // трава в швах
  }
});
