/* ===================== «РОЛЕВАЯ»: РЕДАКТОР УРОВНЕЙ ===================== */
// Подход как в Tiled (тайловые слои + объектный слой + штампы-префабы) и как сборка уровней
// в Diablo 3: карта = рельеф (кисть по тайлам) + объекты + спавны монстров + босс + старт,
// плюс готовые ЧАСТИ-префабы, которые ставятся одним кликом и правятся дальше кистью.
// ЛКМ — поставить (или штамп части), ПКМ — стереть, WASD/стрелки — сдвиг камеры,
// колесо — размер кисти, G — сетка, Ctrl+Z — отмена, Esc — выход в меню. Сохранение — localStorage/IndexedDB и файлом .json.
const ed = {
  tool: 'tile', tile: 'grass', prop: 'tree', mon: 'zombie', part: 'camp', boss: 'madKing',
  showGrid: true, brush: 1, camX: 0, camY: 0, camInit: false, layer: 2,
  hover: null, msg: '', msgT: 0, down: false, palPage: 0, pc: true, undo: []
};
const ED_TOOLS = [
  ['tile', 'ТЕРРЕЙН'], ['prop', 'ОБЪЕКТЫ'], ['mon', 'МОНСТРЫ'],
  ['part', 'ЧАСТИ'], ['boss', 'БОСС'], ['start', 'СТАРТ']
];
const ED_PAL_N = 11;                         // строк палитры на страницу (арсенал вырос — есть листание)

// Файловые операции с картой (скачать/загрузить файл для GitHub) — только на ПК:
// на телефонах и планшетах кнопки не показываются и не работают.
function edIsPc() {
  try {
    if (typeof navigator === 'undefined') return true;
    const ua = navigator.userAgent || '';
    if (/Android|iPhone|iPad|iPod|Mobile|Tablet|Silk|Kindle|PlayBook|Windows Phone/i.test(ua)) return false;
    let fine = false, coarse = false;
    if (typeof window !== 'undefined' && window.matchMedia) {
      try { fine = window.matchMedia('(pointer: fine)').matches; coarse = window.matchMedia('(pointer: coarse)').matches; } catch (e) { /* нет */ }
    }
    if (coarse && !fine) return false;
    if ((navigator.maxTouchPoints || 0) > 1 && !fine) return false;
    return true;
  } catch (e) { return true; }
}

function editorEnter() {
  if (!rg.map) rg.map = defaultMap();
  rg.state = 'editor';
  rg.menu = '';
  ed.camInit = false;
  ed.pc = edIsPc();
  ed.palPage = 0;
  ed.undo = [];
  ed.msg = 'ЛКМ — поставить · ПКМ — стереть · WASD/стрелки — камера · колесо — кисть';
  ed.msgT = 4.5;
  mapRebuild(rg.map);
}

// Экранные координаты мыши -> тайл под курсором (с учётом камеры редактора и отдаления RPG_ZOOM)
function editorTileAt(mx, my) {
  const w = rpgScreenToWorld(mx, my, ed.camX, ed.camY);
  const t = isoToTile(w.x, w.y);
  return { x: Math.round(t.x), y: Math.round(t.y) };
}
function editorStep(dt) {
  const k = rg.keys, sp = 1100 * dt;
  let dx = 0, dy = 0;
  if (k['KeyA'] || k['ArrowLeft']) dx -= 1;
  if (k['KeyD'] || k['ArrowRight']) dx += 1;
  if (k['KeyW'] || k['ArrowUp']) dy -= 1;
  if (k['KeyS'] || k['ArrowDown']) dy += 1;
  if (dx || dy) { ed.camX += dx * sp; ed.camY += dy * sp; }
  const map = rg.map;
  if (map) {                                  // не уезжаем далеко за пределы карты
    const lim = (map.w + map.h) * (TW / 2);
    ed.camX = clamp(ed.camX, -lim, lim);
    ed.camY = clamp(ed.camY, -lim / 2, lim);
    const ct = isoToTile(ed.camX, ed.camY);   // v3-карта: поток чанков вокруг камеры (окно 3x3 + LRU)
    mapEnsureAround(map, ct.x, ct.y);
  }
  if (!ed.camInit && map) {
    ed.camX = entSX(map.start); ed.camY = entSY(map.start) - 40; ed.camInit = true;
  }
  ed.hover = editorTileAt(rg.mouse.x, rg.mouse.y);
  if (ed.msgT > 0) ed.msgT -= dt;
}

// Снимок для отмены (Ctrl+Z): v3 — дельта-слой + объекты/спавны (без JSON всей карты)
function editorSnap() {
  if (!rg.map) return;
  if (!ed.undo) ed.undo = [];
  ed.undo.push(mapEditSnap(rg.map));
  if (ed.undo.length > 24) ed.undo.shift();
}
// Поставить/стереть в тайле (erase — ПКМ)
function editorApply(tx, ty, erase) {
  const map = rg.map;
  if (!map || !mapIn(map, tx, ty)) return;
  editorSnap();
  if (erase) {
    if (ed.tool === 'tile') { mapSet(map, tx, ty, 'void'); mapRebuild(map); return; }
    let hit = false;
    for (let i = map.objects.length - 1; i >= 0; i--) {
      const o = map.objects[i];
      if (Math.round(o.x) === tx && Math.round(o.y) === ty) { map.objects.splice(i, 1); hit = true; }
    }
    for (let i = map.spawns.length - 1; i >= 0; i--) {
      const s = map.spawns[i];
      if (Math.round(s.x) === tx && Math.round(s.y) === ty) { map.spawns.splice(i, 1); hit = true; }
    }
    if (map.boss && Math.round(map.boss.x) === tx && Math.round(map.boss.y) === ty) { map.boss = null; hit = true; }
    if (hit) mapRebuild(map);
    return;
  }
  if (ed.tool === 'tile') {
    const r = Math.floor((ed.brush - 1) / 2);
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) mapSet(map, tx + dx, ty + dy, ed.tile);
    }
    if (!map.chunked) mapRebuild(map);            // v3: mapTileSet сам гасит только задетые канвы чанков
  } else if (ed.tool === 'prop') {
    const def = RPG_PROPS[ed.prop];
    const dl = (def && def.layer) || 2;
    const o = { k: ed.prop, x: tx, y: ty };
    if (clamp(ed.layer | 0, 1, 3) !== dl) o.lay = clamp(ed.layer | 0, 1, 3);   // слой 1/2/3 (по умолчанию из описания)
    if (map.chunked) mapPropAdd(map, o);          // v3: объект в дельту чанка (без пересборки всей карты)
    else { map.objects.push(o); mapRebuild(map); }
  } else if (ed.tool === 'mon') {
    map.spawns.push({ t: ed.mon, x: tx, y: ty, n: 1 });
  } else if (ed.tool === 'boss') {
    map.boss = { t: ed.boss || 'madKing', x: tx, y: ty };
  } else if (ed.tool === 'start') {
    map.start = { x: tx, y: ty };
  } else if (ed.tool === 'part') {
    const p = RPG_PARTS[ed.part];
    if (p) mapStamp(map, ed.part, tx - Math.floor(p.w / 2), ty - Math.floor(p.h / 2));
  }
}

// Готовый файл rpg/maps/level1.js из текущей карты: его можно положить в проект и залить на GitHub
// (сайт открывается с GitHub Pages, а карту из редактора туда иначе не отправить).
function editorMapJS() {
  const json = JSON.stringify(mapToJSON(rg.map));
  return '/* ===================== «РОЛЕВАЯ»: КАРТА ИЗ РЕДАКТОРА ===================== */\n' +
    '// Файл сгенерирован редактором уровней «Ролевой». Замените им rpg/maps/level1.js и залейте на GitHub.\n' +
    'function buildLevel1() {\n' +
    '  const m = mapFromJSON(' + json + ');\n' +
    '  if (m) { mapRebuild(m); return m; }\n' +
    '  return mapNew(88, 88);\n' +
    '}\n';
}
// Разбор файла карты: JSON или .js с buildLevel1() { mapFromJSON({...}) }
function editorParseMapText(txt) {
  try { const m = mapFromJSON(JSON.parse(txt)); if (m) return m; } catch (e) { /* не чистый JSON */ }
  const i = String(txt).indexOf('mapFromJSON(');
  if (i >= 0) {
    const j = String(txt).indexOf(');', i);
    if (j > i) {
      try { const m = mapFromJSON(JSON.parse(String(txt).slice(i + 12, j))); if (m) return m; } catch (e) { /* не наш файл */ }
    }
  }
  return null;
}
// СКАЧАТЬ ФАЙЛ (ПК): level1.js с картой — положить в rpg/maps и залить на GitHub; копия ещё и в буфер
function editorExport() {
  if (!edIsPc()) { ed.msg = 'ФАЙЛЫ КАРТЫ — ТОЛЬКО С ПК'; ed.msgT = 2.5; return; }
  const txt = editorMapJS();
  copyText(txt);
  try {
    if (typeof Blob !== 'undefined' && typeof URL !== 'undefined' && URL.createObjectURL && document.body) {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([txt], { type: 'text/javascript' }));
      a.download = 'level1.js';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    }
  } catch (e) { /* файл не критичен: остаётся буфер */ }
  ed.msg = 'LEVEL1.JS СКАЧАН И СКОПИРОВАН — ЗАМЕНИТЕ rpg/maps/level1.js И ЗАЛЕЙТЕ НА GITHUB';
  ed.msgT = 4;
}
// КОПИРОВАТЬ ФАЙЛ (ПК): только в буфер — вставить в rpg/maps/level1.js на GitHub
function editorCopyFile() {
  if (!edIsPc()) { ed.msg = 'ФАЙЛЫ КАРТЫ — ТОЛЬКО С ПК'; ed.msgT = 2.5; return; }
  copyText(editorMapJS());
  ed.msg = 'ФАЙЛ КАРТЫ СКОПИРОВАН В БУФЕР — ВСТАВЬТЕ В rpg/maps/level1.js';
  ed.msgT = 3.6;
}
// ИМПОРТ (ПК): выбор файла .js/.json (<input id="rpgImport"> в rpg/index.html)
function editorImport() {
  if (!edIsPc()) { ed.msg = 'ФАЙЛЫ КАРТЫ — ТОЛЬКО С ПК'; ed.msgT = 2.5; return; }
  let inp = null;
  try { inp = document.getElementById('rpgImport'); } catch (e) { inp = null; }
  if (!inp) { ed.msg = 'ИМПОРТ НЕДОСТУПЕН В ЭТОМ ОКРУЖЕНИИ'; ed.msgT = 2.5; return; }
  inp.value = '';
  inp.onchange = function () {
    const f = inp.files && inp.files[0];
    if (!f) return;
    const rd = new FileReader();
    rd.onload = function () {
      const m = editorParseMapText(String(rd.result));
      if (m) { rg.map = m; mapRebuild(m); ed.palPage = 0; ed.undo = []; ed.msg = 'КАРТА ЗАГРУЖЕНА: ' + m.name; ed.msgT = 3; }
      else { ed.msg = 'ЭТО НЕ ФАЙЛ КАРТЫ (НУЖЕН level1.js ИЛИ .json)'; ed.msgT = 3; }
    };
    rd.readAsText(f);
  };
  inp.click();
}

// ---- Палитра текущего инструмента (тайлы / объекты / монстры / части) ----
function edPaletteList() {
  if (ed.tool === 'tile') return Object.keys(RPG_TILES).map(function (k) { return { k: k, label: RPG_TILES[k].name, sel: ed.tile === k }; });
  if (ed.tool === 'prop') return Object.keys(RPG_PROPS).map(function (k) { return { k: k, label: RPG_PROPS[k].name, sel: ed.prop === k }; });
  if (ed.tool === 'mon') return MON_ORDER.map(function (k) { return { k: k, label: MONSTERS[k].name, sel: ed.mon === k }; });
  if (ed.tool === 'part') {
    return Object.keys(RPG_PARTS).map(function (k) {
      return { k: k, label: RPG_PARTS[k].name.slice(0, 16) + ' ' + RPG_PARTS[k].w + 'x' + RPG_PARTS[k].h, sel: ed.part === k };
    });
  }
  if (ed.tool === 'boss') return Object.keys(BOSSES).map(function (k) {
    return { k: k, label: BOSSES[k].name, sel: (ed.boss || 'madKing') === k };
  });
  return [{ k: 'start', label: 'КЛИК ПО КАРТЕ = СТАРТ', sel: true }];
}
// Видимый прямоугольник карты (для отсечения сетки)
function editorViewTiles() {
  const pts = [[0, 34], [RW, 34], [0, RH], [RW, RH], [RW - 196, 40]];
  let x0 = 999, x1 = -999, y0 = 999, y1 = -999;
  for (let i = 0; i < pts.length; i++) {
    const wx = pts[i][0] - RW / 2 + ed.camX, wy = pts[i][1] - RH / 2 + ed.camY;
    const t = isoToTile(wx, wy);
    x0 = Math.min(x0, Math.floor(t.x) - 2); x1 = Math.max(x1, Math.ceil(t.x) + 2);
    y0 = Math.min(y0, Math.floor(t.y) - 2); y1 = Math.max(y1, Math.ceil(t.y) + 2);
  }
  return { x0: x0, x1: x1, y0: y0, y1: y1 };
}

// ---- Кадр редактора: карта + сетка + маркеры + панель палитры ----
function drawEditor() {
  ctx.fillStyle = '#070a0d';
  ctx.fillRect(0, 0, RW, RH);
  const map = rg.map;
  if (!map) { text('КАРТА НЕ ЗАГРУЖЕНА', RW / 2, 200, 14, '#e05252', 'center'); return; }
  ctx.save();
  ctx.translate(RW / 2, RH / 2);
  ctx.scale(RPG_ZOOM, RPG_ZOOM);                 // тот же масштаб, что в бою: карта и объекты как в игре
  ctx.translate(-ed.camX, -ed.camY);
  drawTerrain(map, ed.camX, ed.camY);
  drawMapObjects(map, rg.t, ed.camX, ed.camY);    // объекты — как в бою (слои 1/2/3, стена→декор→крыша), только видимые
  // сетка тайлов
  if (ed.showGrid) {
    const v = editorViewTiles();
    ctx.strokeStyle = 'rgba(200,220,255,0.10)';
    ctx.lineWidth = 1;
    for (let ty = v.y0; ty <= v.y1; ty++) {
      for (let tx = v.x0; tx <= v.x1; tx++) {
        if (!mapIn(map, tx, ty)) continue;
        isoDiamond(ctx, (tx - ty) * (TW / 2), (tx + ty) * (TH / 2) + TH / 2, 1);
        ctx.stroke();
      }
    }
  }
  // маркеры спавнов
  for (let i = 0; i < map.spawns.length; i++) {
    const s = map.spawns[i];
    const sx = entSX(s), sy = entSY(s);
    ctx.strokeStyle = '#ff8a5a';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(sx, sy, 12, 6, 0, 0, Math.PI * 2); ctx.stroke();
    text(s.t.slice(0, 9) + (s.n > 1 ? ' x' + s.n : ''), sx, sy - 44, 16, '#ffb89a', 'center');
  }
  if (map.boss) {
    const sx = entSX(map.boss), sy = entSY(map.boss);
    ctx.strokeStyle = '#ff4030';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(sx, sy + 2, 26, 12, 0, 0, Math.PI * 2); ctx.stroke();
    text('БОСС: ' + BOSSES[map.boss.t].name, sx, sy - 156, 18, '#ff9a8a', 'center');
  }
  if (map.start) {
    const sx = entSX(map.start), sy = entSY(map.start);
    ctx.strokeStyle = '#8fe6a0';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(sx, sy, 16, 8, 0, 0, Math.PI * 2); ctx.stroke();
    text('СТАРТ', sx, sy - 52, 18, '#b8f0c0', 'center');
  }
  // курсор/кисть
  if (ed.hover && mapIn(map, ed.hover.x, ed.hover.y)) {
    const r = ed.tool === 'tile' ? Math.floor((ed.brush - 1) / 2) : 0;
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        const tx = ed.hover.x + dx, ty = ed.hover.y + dy;
        isoDiamond(ctx, (tx - ty) * (TW / 2), (tx + ty) * (TH / 2) + TH / 2, 1);
        ctx.fillStyle = 'rgba(255,230,106,0.14)';
        ctx.fill();
        ctx.strokeStyle = '#ffe66a';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }
  }
  ctx.restore();
  drawEditorUI();
}

function drawEditorUI() {
  const map = rg.map;
  ctx.fillStyle = 'rgba(8,12,18,0.94)';
  ctx.fillRect(0, 0, RW, 34);
  let x = 6;
  for (let i = 0; i < ED_TOOLS.length; i++) {
    uiBtn(x, 5, 88, 24, ED_TOOLS[i][1], 'edTool', ED_TOOLS[i][0], { sel: ed.tool === ED_TOOLS[i][0], size: 9 });
    x += 92;
  }
  uiBtn(x, 5, 62, 24, ed.showGrid ? 'СЕТКА ✓' : 'СЕТКА', 'edGrid', null, { sel: ed.showGrid, size: 7 });
  uiBtn(x + 66, 5, 66, 24, 'СЛОЙ ' + (ed.layer || 2), 'edLayer', null, { sel: (ed.layer || 2) !== 2, size: 8 });
  uiBtn(x + 136, 5, 84, 24, 'ЗДАНИЯ', 'goBuild', null, { size: 9 });
  const px = RW - 196, py = 36, pw = 188, ph = 408;
  panelBox(px, py, pw, ph, 'ПАЛИТРА');
  const list = edPaletteList();
  const pages = Math.max(1, Math.ceil(list.length / ED_PAL_N));
  ed.palPage = clamp(ed.palPage | 0, 0, pages - 1);
  const start = ed.palPage * ED_PAL_N;
  for (let i = 0; i < ED_PAL_N && start + i < list.length; i++) {
    const it = list[start + i];
    uiBtn(px + 8, py + 28 + i * 20, pw - 16, 18, it.label, 'edPick', it.k, { sel: it.sel, size: 8 });
  }
  uiBtn(px + 8, py + 252, 26, 18, '◀', 'edPage', -1, { size: 9 });
  text((ed.palPage + 1) + '/' + pages + ' (' + list.length + ')', px + pw / 2, py + 255, 8, '#9fb3c8', 'center');
  uiBtn(px + pw - 34, py + 252, 26, 18, '▶', 'edPage', 1, { size: 9 });
  uiBtn(px + 8, py + 274, 84, 22, 'СОХРАНИТЬ', 'edSave', null, { size: 8 });
  uiBtn(px + 96, py + 274, 84, 22, 'КИСТЬ ' + ed.brush, 'edBrush', null, { size: 8 });
  if (ed.pc) {                                  // файлы карты для GitHub — только на ПК
    uiBtn(px + 8, py + 298, 84, 22, 'ФАЙЛ ↓', 'edExport', null, { size: 8 });
    uiBtn(px + 96, py + 298, 84, 22, 'КОПИР. ФАЙЛ', 'edCopyFile', null, { size: 8 });
    uiBtn(px + 8, py + 322, pw - 16, 22, 'ЗАГРУЗИТЬ ФАЙЛ (level1.js)', 'edImport', null, { size: 8 });
    wrapText('файл замените в rpg/maps/level1.js и залейте на GitHub', px + pw / 2, py + 348, pw - 16, 10, 7, '#7f95ae');
  } else {
    text('ФАЙЛЫ КАРТЫ — ТОЛЬКО С ПК', px + pw / 2, py + 304, 8, '#7f95ae', 'center');
    text('(сохранение — в память браузера)', px + pw / 2, py + 318, 7, '#55606c', 'center');
  }
  uiBtn(px + 8, py + 372, pw - 16, 24, '▶ ИГРАТЬ ЭТОЙ КАРТОЙ', 'edPlay', null, { size: 9 });
  uiBtn(px + 8, py + 398, pw - 16, 20, 'ВЫХОД (Esc)', 'edExit', null, { size: 8 });
  text(map.name + '  ' + map.w + 'x' + map.h + ' · объектов ' + map.objects.length + ' · спавнов ' + map.spawns.length +
    ' · кисть ' + ed.brush + ' · сетка ' + (ed.showGrid ? 'вкл' : 'выкл'), 8, 40, 8, '#9fb3c8');
  text('ЛКМ — поставить · ПКМ — стереть · WASD — камера · G — сетка · B — кисть · Ctrl+Z — отмена · СЛОЙ 1/3 — псевдо-глубина (1 задний, 3 передний)', 8, RH - 14, 8, '#7f95ae');
  if (ed.msgT > 0 && ed.msg) text(ed.msg, RW / 2, 60, 12, '#ffe66a', 'center');
}


// ---- Действия кнопок редактора ----
function editorAct(b) {
  const a = b.act, d = b.data;
  if (a === 'edTool') { ed.tool = d; ed.palPage = 0; rsfx.ui(); return; }
  if (a === 'edGrid') { ed.showGrid = !ed.showGrid; rsfx.ui(); return; }
  if (a === 'edLayer') { ed.layer = ((ed.layer | 0) % 3) + 1; rsfx.ui(); return; }
  if (a === 'goBuild') { builderEnter(); return; }
  if (a === 'edPick') {
    if (ed.tool === 'tile') ed.tile = d;
    else if (ed.tool === 'prop') { ed.prop = d; ed.layer = (RPG_PROPS[d] && RPG_PROPS[d].layer) || 2; }
    else if (ed.tool === 'mon') ed.mon = d;
    else if (ed.tool === 'boss') ed.boss = d;
    else if (ed.tool === 'part') ed.part = d;
    rsfx.ui();
    return;
  }
  if (a === 'edPage') { ed.palPage += (d | 0); rsfx.ui(); return; }
  if (a === 'edBrush') { ed.brush = ed.brush === 1 ? 3 : (ed.brush === 3 ? 5 : 1); rsfx.ui(); return; }
  if (a === 'edSave') { ed.msg = mapSaveMsg(mapSave(rg.map)); ed.msgT = 3; rsfx.craft(); return; }
  if (a === 'edExport') { editorExport(); return; }
  if (a === 'edCopyFile') { editorCopyFile(); return; }
  if (a === 'edImport') { editorImport(); return; }
  if (a === 'edPlay') {
    const s = rg.map.start;
    if (!s || cellBlocked(rg.map, s.x, s.y)) {
      ed.msg = 'СТАРТ В НЕПРОХОДИМОМ МЕСТЕ — ПЕРЕСТАВЬТЕ (СТАРТ)';
      ed.msgT = 3;
      rsfx.alert();
      return;
    }
    mapSave(rg.map);
    runStart(rg.map);
    return;
  }
  if (a === 'edExit') { rg.state = 'title'; rg.menu = ''; rsfx.ui(); return; }
}

// Клик в редакторе: сначала кнопки палитры/панели, затем карта (ЛКМ — поставить, ПКМ — стереть)
function editorClick(pt, right) {
  for (let i = rg.btns.length - 1; i >= 0; i--) {
    const b = rg.btns[i];
    if (pt.x >= b.x && pt.x <= b.x + b.w && pt.y >= b.y && pt.y <= b.y + b.h) { editorAct(b); return; }
  }
  if (pt.y <= 34 || pt.x >= RW - 200) return;
  const t = editorTileAt(pt.x, pt.y);
  if (t) { editorApply(t.x, t.y, !!right); ed.hover = t; rsfx.ui(); }
}
// Клавиши редактора (WASD/стрелки — камера, обрабатываются в editorStep)
function editorKey(code) {
  if (code === 'Escape') { editorAct({ act: 'edExit' }); return; }
  if (code === 'KeyG') { ed.showGrid = !ed.showGrid; rsfx.ui(); return; }
  if (code === 'KeyB') { editorAct({ act: 'edBrush' }); return; }
  if ((code === 'Delete' || code === 'Backspace') && ed.hover) { editorApply(ed.hover.x, ed.hover.y, true); rsfx.ui(); return; }
  if (code === 'KeyZ' && (rg.keys['ControlLeft'] || rg.keys['ControlRight'])) {
    const s = ed.undo && ed.undo.pop();
    if (s && mapEditUndo(rg.map, s)) { ed.msg = 'ОТМЕНЕНО'; ed.msgT = 1.4; rsfx.ui(); }
    else { ed.msg = 'ОТМЕНЯТЬ НЕЧЕГО'; ed.msgT = 1.4; }
    return;
  }
  if (code === 'KeyS' && (rg.keys['ControlLeft'] || rg.keys['ControlRight'])) {
    ed.msg = mapSaveMsg(mapSave(rg.map)); ed.msgT = 3; rsfx.craft();
  }
}

