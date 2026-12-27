/* МОДЕЛЬ ЛАНДШАФТА: «ВОДА» — река/озеро (непроходимо, только берег; снаряды летят поверх — shot) */
RPGTile('water', {
  name: 'ВОДА', walk: false, shot: true, col: '#16324a',
  draw: function (g, cx, cy, tx, ty) {
    const h = rpgHash(tx, ty, 1);
    isoFill(g, cx, cy, '#153147');                       // ровный тон — без «квадратиков» на стыках тайлов
    for (let i = 0; i < 3; i++) {
      const u = rpgHash(tx, ty, 2 + i) * 2.0 - 1.0, v = rpgHash(tx, ty, 6 + i) * 1.6 - 0.8;
      isoBlob(g, cx, cy, u, v, 10 + i * 2, 2, i % 2 ? '#1e4560' : '#255577');
    }
    if (h > 0.86) isoBlob(g, cx, cy, 0.2, -0.3, 6, 2, '#4a86ad');   // блик
  }
});
