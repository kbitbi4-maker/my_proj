/* МОДЕЛЬ ЛАНДШАФТА: «БРУСЧАТКА» — площадь лагеря (проходимо).
   Кладка привязана к МИРУ (решётка камней 16x8 px в изометрии), а не к тайлу: камни и швы идут через стык
   тайлов без разрыва, поэтому сетки тайлов на брусчатке не видно (рисование — по клипу ромба тайла). */
RPGTile('cobble', {
  name: 'БРУСЧАТКА', walk: true, col: '#464650',
  draw: function (g, cx, cy, tx, ty) {
    g.save();
    isoDiamond(g, cx, cy, 1.06); g.clip();               // ромб с запасом — шов с соседним тайлом перекрыт
    g.fillStyle = '#2b2b33';                             // швы между камнями
    g.fillRect(cx - TW / 2, cy - TH / 2, TW, TH);
    const ix = 2 * (tx - ty), jy = 2 * (tx + ty) + 2;    // номер узла решётки в МИРЕ (тон камня одинаков в любом чанке)
    for (let j = -2; j <= 2; j++) {
      const J = jy + j, dy = j * 8, par = J & 1;         // нечётные ряды сдвинуты на полкамня (кладка)
      for (let i = -2; i <= 2; i++) {
        const dx = (i + par * 0.5) * 16;
        if (Math.abs(dx) / 32 + Math.abs(dy) / 16 > 1.45) continue;  // камень целиком вне ромба тайла
        const x = cx + dx, y = cy + dy, hs = rpgHash(ix + i, J, 3);
        g.fillStyle = hs > 0.5 ? '#4a4a55' : '#43434d';
        g.beginPath(); g.moveTo(x, y - 3.5); g.lineTo(x + 7, y); g.lineTo(x, y + 3.5); g.lineTo(x - 7, y);
        g.closePath(); g.fill();
        g.fillStyle = '#5a5a67';                         // светлая верхняя грань камня
        g.fillRect(Math.round(x - 4), Math.round(y - 3), 9, 2);
        if (hs > 0.93) { g.fillStyle = '#3b5a34'; g.fillRect(Math.round(x - 1), Math.round(y + 1), 4, 3); }   // трава в шве
      }
    }
    g.restore();
  }
});
