/* МОДЕЛЬ ЛАНДШАФТА: «КАМЕННЫЙ ПОЛ» — руины, двор замка, каменные месы (проходимо).
   Плиты лежат в МИРОВЫХ координатах (сетка 40x18 px со сдвигом рядов), а не по тайлу: швы плит идут через
   стык тайлов без разрыва, сетки тайлов не видно (рисование — по клипу ромба тайла). */
RPGTile('stone', {
  name: 'КАМЕННЫЙ ПОЛ', walk: true, col: '#3d434d',
  draw: function (g, cx, cy, tx, ty) {
    const wx = (tx - ty) * (TW / 2), wy = (tx + ty) * (TH / 2) + TH / 2;   // центр тайла в мировых пикселях
    const SW = 40, SH = 18;
    g.save();
    isoDiamond(g, cx, cy, 1.06); g.clip();               // ромб с запасом — шов с соседним тайлом перекрыт
    g.fillStyle = '#343a42';                             // швы между плитами
    g.fillRect(cx - TW / 2, cy - TH / 2, TW, TH);
    const j0 = Math.floor((wy - TH / 2) / SH) - 1, j1 = Math.floor((wy + TH / 2) / SH) + 1;
    const i0 = Math.floor((wx - TW / 2) / SW) - 1, i1 = Math.floor((wx + TW / 2) / SW) + 1;
    for (let j = j0; j <= j1; j++) {
      const par = j & 1;
      for (let i = i0; i <= i1; i++) {
        const h = rpgHash(i, j, 1);                      // тон/трещины/мох — по номеру плиты в мире
        const lx = Math.round(cx + (i * SW + (par ? SW / 2 : 0) - wx));
        const ly = Math.round(cy + (j * SH - wy));
        g.fillStyle = h > 0.5 ? '#414750' : '#3f454e';   // плита (тон чуть разный — без «обоев»)
        g.fillRect(lx, ly, SW - 2, SH - 2);
        g.fillStyle = '#4a515b';                         // светлая верхняя кромка плиты
        g.fillRect(lx, ly, SW - 2, 2);
        if (h > 0.82) { g.fillStyle = '#2e343c'; g.fillRect(lx + 8, ly + 8, 12, 2); }    // трещина
        if (h < 0.1) { g.fillStyle = '#465c3a'; g.fillRect(lx + 22, ly + 5, 6, 3); }     // мох
      }
    }
    g.restore();
  }
});
