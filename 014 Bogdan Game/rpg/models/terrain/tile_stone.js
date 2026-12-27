/* МОДЕЛЬ ЛАНДШАФТА: «КАМЕННЫЙ ПОЛ» — руины, двор замка (проходимо) */
RPGTile('stone', {
  name: 'КАМЕННЫЙ ПОЛ', walk: true, col: '#3d434d',
  draw: function (g, cx, cy, tx, ty) {
    const h = rpgHash(tx, ty, 1);
    isoFill(g, cx, cy, '#3d434c');
    isoBlob(g, cx, cy, 0, 0, 40, 18, '#414750');                         // плита (тон ровный — без «квадратиков»)
    isoBlob(g, cx, cy, 0, -0.72, 44, 3, '#343a42');                      // шов
    isoBlob(g, cx, cy, -0.9, 0, 3, 18, '#343a42');
    isoBlob(g, cx, cy, 0, 0.95, 44, 2, '#343a42');
    if (h > 0.8) { isoBlob(g, cx, cy, 0.3, 0.2, 10, 2, '#2e343c'); isoBlob(g, cx, cy, 0.5, 0.1, 6, 2, '#2e343c'); } // трещина
    if (h < 0.12) isoBlob(g, cx, cy, -0.4, -0.2, 6, 3, '#465c3a');       // мох
  }
});
