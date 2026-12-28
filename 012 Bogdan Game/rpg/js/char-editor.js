/* ===================== «РОЛЕВАЯ»: РЕДАКТОР ПЕРСОНАЖЕЙ ===================== */
// Правит те же таблицы, что использует игра (HERO_CLASSES / MONSTERS / BOSSES): базовые статы,
// урон, скорость, здоровье, награду; ВЫБОР МОДЕЛИ из вариантов (hero_warrior2.js -> 'warrior2') и её
// РАЗМЕР (×, size — рост спрайта от эталона «герой 72 px») + ТЕЛО (×, body — хитбокс и радиус).
// Показывает модель с анимацией (idle/walk/attack). «СОХРАНИТЬ» — снимок в localStorage,
// «СБРОС» — к базовым, «ФАЙЛ ↓ / КОПИР. ФАЙЛ / ЗАГРУЗИТЬ ФАЙЛ» — пресет rpg/js/preset.js (только ПК).
const CE_ITEMS = (function () {
  const list = [];
  HERO_ORDER.forEach(function (id) { list.push({ kind: 'hero', id: id, name: HERO_CLASSES[id].name }); });
  MON_ORDER.forEach(function (id) { list.push({ kind: 'mon', id: id, name: MONSTERS[id].name }); });
  Object.keys(BOSSES).forEach(function (id) { list.push({ kind: 'boss', id: id, name: BOSSES[id].name }); });
  return list;
})();
const ce = { sel: 0, msg: '', msgT: 0, cmp: false };   // cmp — экран «СРАВНЕНИЕ РОСТОВ»

function charEditEnter() {
  rg.state = 'charedit';
  rg.menu = '';
  ce.msg = '';
  ce.msgT = 0;
  ce.cmp = false;
  rsfx.ui();
}
function ceAct(b) {
  const a = b.act, d = b.data;
  if (a === 'cePick') { ce.sel = d; ce.cmp = false; rsfx.ui(); return; }
  if (a === 'ceCmp') { ce.cmp = !ce.cmp; rsfx.ui(); return; }
  if (a === 'ceModelPrev' || a === 'ceModelNext') {         // перебор вариантов модели (warrior / warrior2 / ...)
    const it = CE_ITEMS[ce.sel];
    if (!it) return;
    const def = tuneTable(it.kind, it.id);
    const list = rpgModelVariants(def.model, it.kind);
    if (list.length < 2) return;
    let i = list.indexOf(def.model);
    if (i < 0) i = 0;
    i = (i + (a === 'ceModelNext' ? 1 : list.length - 1)) % list.length;
    tuneSetVal(it.kind, it.id, 'model', list[i]);
    rsfx.ui();
    return;
  }
  if (a === 'ceInc' || a === 'ceDec') {
    const it = CE_ITEMS[ce.sel];
    const fields = it.kind === 'hero' ? TUNE_FIELDS.hero : TUNE_FIELDS.mon;
    const fl = fields[d];
    if (!it || !fl) return;
    const cur = tuneGetVal(it.kind, it.id, fl.k);
    let v = cur + (a === 'ceInc' ? fl.step : -fl.step);
    if (v < fl.min) v = fl.min;
    if (fl.max != null && v > fl.max) v = fl.max;
    v = Math.round(v * 100) / 100;
    tuneSetVal(it.kind, it.id, fl.k, v);
    rsfx.ui();
    return;
  }
  if (a === 'ceSave') { tuneSave(); ce.msg = 'СОХРАНЕНО: НОВЫЕ ЧИСЛА ДЕЙСТВУЮТ В ИГРЕ'; ce.msgT = 3; rsfx.craft(); return; }
  if (a === 'ceReset') { tuneReset(); ce.msg = 'СБРОШЕНО К БАЗОВЫМ ЗНАЧЕНИЯМ (ЧИСЛА, МОДЕЛИ, РАЗМЕРЫ)'; ce.msgT = 3; rsfx.craft(); return; }
  if (a === 'ceCopy') { copyText(JSON.stringify(tuneSnapshot())); ce.msg = 'JSON НАСТРОЕК СКОПИРОВАН В БУФЕР'; ce.msgT = 3; return; }
  if (a === 'ceExport') { ceExport(); return; }
  if (a === 'ceCopyFile') { ceCopyFile(); return; }
  if (a === 'ceImport') { ceImport(); return; }
  if (a === 'ceExit') { rg.state = 'title'; rsfx.ui(); return; }
}
function charEditClick(pt) {
  for (let i = rg.btns.length - 1; i >= 0; i--) {
    const b = rg.btns[i];
    if (pt.x >= b.x && pt.x <= b.x + b.w && pt.y >= b.y && pt.y <= b.y + b.h) { ceAct(b); return; }
  }
}

// ---- Экран редактора персонажей: список слева, превью модели, выбор модели/роста и поля с «−/+» справа ----
function drawCharEdit(dt) {
  if (ce.msgT > 0) ce.msgT -= dt;
  if (ce.cmp) { drawCharCompare(); return; }
  ctx.fillStyle = '#070a0d';
  ctx.fillRect(0, 0, RW, RH);
  drawEmbers();
  panelBox(8, 36, 196, 408, 'ПЕРСОНАЖИ');
  const ROW = 20;                                     // компактные строки: 19 персонажей влезают в панель
  for (let i = 0; i < CE_ITEMS.length; i++) {
    const it = CE_ITEMS[i], y = 62 + i * ROW;
    const hov = rg.mouse.x >= 14 && rg.mouse.x <= 198 && rg.mouse.y >= y && rg.mouse.y <= y + ROW - 2;
    const sel = i === ce.sel;
    ctx.fillStyle = sel ? 'rgba(49,70,94,0.95)' : (hov ? 'rgba(42,61,82,0.9)' : 'rgba(13,20,30,0.85)');
    ctx.fillRect(14, y, 184, ROW - 2);
    ctx.strokeStyle = sel ? '#ffd24a' : '#22303f';
    ctx.lineWidth = 1;
    ctx.strokeRect(14.5, y + 0.5, 183, ROW - 3);
    const col = it.kind === 'hero' ? '#ffe66a' : (it.kind === 'boss' ? '#ff8a7a' : '#c8d4e2');
    text((it.kind === 'hero' ? '* ' : it.kind === 'boss' ? '! ' : '- ') + it.name.slice(0, 17), 20, y + 4, 8, col);
    uiHot(14, y, 184, ROW - 2, 'cePick', i);
  }
  const px = 212, py = 36, pw = 580, ph = 408;
  panelBox(px, py, pw, ph, 'РЕДАКТОР ПЕРСОНАЖЕЙ');
  const it = CE_ITEMS[ce.sel];
  if (!it) return;
  const def = tuneTable(it.kind, it.id);
  const md = rpgModelOf(def);
  ctx.fillStyle = 'rgba(13,20,30,0.92)';
  ctx.fillRect(px + 14, py + 34, 216, 150);
  ctx.strokeStyle = '#22303f';
  ctx.lineWidth = 2;
  ctx.strokeRect(px + 15, py + 35, 214, 148);
  if (md) {
    const anims = ['idle', 'walk', 'attack'];
    const anim = anims[Math.floor((rg.t * 0.9) % 3)];
    // модель с ракурсами (warrior_hd): вместе с анимацией крутим 4 направления
    const dirs = ['down', 'right', 'up', 'left'];
    const dir = rpgModelHasDirs(md) ? dirs[Math.floor(rg.t * 0.6) % 4] : null;
    const f = rpgFrame(md, anim, rg.t, dir);
    const k = md.size || 1, w = f.w * k, h = f.h * k;          // спрайт × «РАЗМЕР»
    const sc = Math.min(1, 196 / w, 130 / h);                  // вписываем в рамку (модель любой сетки)
    ctx.drawImage(f.normal, Math.round(px + 122 - w * sc / 2), Math.round(py + 176 - h * sc), Math.round(w * sc), Math.round(h * sc));
    text('АНИМАЦИЯ: ' + anim.toUpperCase() + (dir ? ' · ' + { down: 'К ЗРИТЕЛЮ', up: 'СПИНА', left: 'ЛЕВЫЙ БОК', right: 'ПРАВЫЙ БОК' }[dir] : ''),
      px + 122, py + 178, 8, '#8fa2b6', 'center');
  }
  text(def.name, px + 122, py + 198, 13, '#ffe66a', 'center');
  const kindTxt = it.kind === 'hero' ? (def.role || 'ГЕРОЙ') : (it.kind === 'boss' ? 'БОСС' : 'МОНСТР');
  text(kindTxt, px + 122, py + 214, 9, '#9fb3c8', 'center');
  const note = it.kind === 'hero' ? def.desc :
    (def.kind === 'boss' ? 'Босс: 2 фазы, удар по площади, рывок, призыв скелетов' :
      (def.kind === 'ranged' ? 'Дальний бой: держит дистанцию, стреляет' :
        (def.kind === 'brute' ? 'Тяжёлый удар с долгим замахом' : 'Ближний бой')));
  wrapText(note, px + 122, py + 228, 196, 10, 8, '#8fa2b6');
  if (it.kind !== 'hero') wrapText(def.undead ? 'Нежить: святой урон по ней +50%' : '', px + 122, py + 262, 196, 10, 8, '#b07aff');
  // ВЫБОР МОДЕЛИ: варианты одного семейства (warrior / warrior2 / warrior_hd из hero_warrior2.js ...)
  const variants = md ? rpgModelVariants(def.model, it.kind) : [];
  const vi = Math.max(0, variants.indexOf(def.model));
  text('МОДЕЛЬ:', px + 14, py + 284, 8, '#9fb3c8');
  uiBtn(px + 62, py + 279, 22, 20, '‹', 'ceModelPrev', null, { size: 12 });
  uiBtn(px + 202, py + 279, 22, 20, '›', 'ceModelNext', null, { size: 12 });
  text(def.model + ' (' + (vi + 1) + '/' + Math.max(1, variants.length) + ')', px + 143, py + 284, 9,
    variants.length > 1 ? '#ffe66a' : '#8fa2b6', 'center');
  const bx = rpgSprBox(def);                                   // фактический рост с учётом «РАЗМЕР»
  text('РОСТ ' + Math.round(bx.h) + ' px (' + (bx.h / 72).toFixed(2) + ' героя) · ХИТБОКС ' + rpgHitR(def).toFixed(2) + ' · ТЕЛО ' + rpgBodyR(def).toFixed(2),
    px + 14, py + 303, 8, '#8fe6a0');
  const inf = md ? rpgModelInfo(md.id) : null;
  text(inf ? ('АРТ ' + inf.gridW + 'x' + inf.gridH + ' · ' + inf.w + 'x' + inf.h + ' px · ' + inf.anims.join('/')) : 'МОДЕЛЬ НЕ НАЙДЕНА',
    px + 14, py + 316, 8, '#8fa2b6');
  if (it.kind === 'hero') {
    const tmp = heroNew(it.id, false);
    const st = tmp.stats;
    text('ПРИ 1 УР.: ФИЗ. УРОН ' + st.phys.toFixed(1) + ' · МАГИЯ ' + st.mag.toFixed(1), px + 14, py + 332, 8, '#8fe6a0');
    text('HP ' + st.maxHp + ' · МАНА ' + st.maxMp + ' · БЕГ ' + def.speed + ' тайл/с', px + 14, py + 344, 8, '#8fe6a0');
  } else {
    text('XP ' + def.xp + ' · ЗОЛОТО ' + def.gold + ' · ЗАМАХ ' + def.windup + ' с · ДАЛЬНОСТЬ ' + def.range, px + 14, py + 332, 8, '#9fb3c8');
  }
  // Поля с «−/+»: одна колонка (11 полей героя, шаг 28 px)
  const fields = it.kind === 'hero' ? TUNE_FIELDS.hero : TUNE_FIELDS.mon;
  for (let i = 0; i < fields.length; i++) {
    const fl = fields[i], fy = py + 36 + i * 28;
    const v = tuneGetVal(it.kind, it.id, fl.k);
    text(fl.label, px + 244, fy + 6, 9, '#dfe9f2');
    text(String(Math.round(v * 100) / 100), px + 448, fy + 5, 12, '#ffe66a', 'right');
    uiBtn(px + 462, fy, 24, 22, '−', 'ceDec', i, { size: 12 });
    uiBtn(px + 492, fy, 24, 22, '+', 'ceInc', i, { size: 12 });
  }
  uiBtn(px + 14, py + ph - 60, 110, 22, 'СОХРАНИТЬ', 'ceSave', null, { size: 9 });
  uiBtn(px + 130, py + ph - 60, 70, 22, 'СБРОС', 'ceReset', null, { size: 9 });
  uiBtn(px + 206, py + ph - 60, 170, 22, 'СРАВНЕНИЕ РОСТОВ', 'ceCmp', null, { size: 8 });
  uiBtn(px + pw - 90, py + ph - 60, 80, 22, 'ЗАКРЫТЬ', 'ceExit', null, { size: 9 });
  uiBtn(px + 14, py + ph - 30, 130, 22, 'КОПИРОВАТЬ JSON', 'ceCopy', null, { size: 8 });
  uiBtn(px + 150, py + ph - 30, 96, 22, 'ФАЙЛ ↓', 'ceExport', null, { size: 8 });
  uiBtn(px + 252, py + ph - 30, 110, 22, 'КОПИР. ФАЙЛ', 'ceCopyFile', null, { size: 8 });
  uiBtn(px + 368, py + ph - 30, 124, 22, 'ЗАГРУЗИТЬ ФАЙЛ', 'ceImport', null, { size: 8 });
  if (ce.msgT > 0 && ce.msg) text(ce.msg, RW / 2, 15, 12, '#ffe66a', 'center');
}

// ---- Экран «СРАВНЕНИЕ РОСТОВ»: все персонажи в одном масштабе + линейка (px мира) ----
// Опоры: плитка 32 · герой 72 · стена ×3 = 144 · дверь 152. Клик по фигурке — выбрать персонажа.
function drawCharCompare() {
  drawBackdrop(0.92);
  const px = 20, py = 16, pw = 760, ph = 418;
  panelBox(px, py, pw, ph, 'СРАВНЕНИЕ РОСТОВ (px мира, эталон — герой 72)');
  const SC = 0.5;                                    // 1 мир. px = 0.5 экранного (как RPG_ZOOM)
  const rows = [[], [], []];                          // герои / монстры / боссы — три полосы с общей линейкой
  for (let i = 0; i < CE_ITEMS.length; i++) {
    const k = CE_ITEMS[i].kind;
    rows[k === 'hero' ? 0 : (k === 'boss' ? 2 : 1)].push(i);
  }
  const baseY = [py + 118, py + 222, py + 356];       // низ фигур в полосах
  const marks = [[32, 'ПЛИТКА 32', '#4a6a8a'], [72, 'ГЕРОЙ 72', '#ffd24a'], [144, 'СТЕНА x3 144', '#c8a070'], [152, 'ДВЕРЬ 152', '#7fd4ff']];
  for (let r = 0; r < 3; r++) {
    const list = rows[r];
    if (!list.length) continue;
    const by = baseY[r], slot = (pw - 24) / list.length;
    for (let m = 0; m < marks.length; m++) {          // опорные линии роста
      const y = Math.round(by - marks[m][0] * SC);
      ctx.strokeStyle = marks[m][2];
      ctx.globalAlpha = 0.35;
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(px + 8, y + 0.5); ctx.lineTo(px + pw - 8, y + 0.5); ctx.stroke();
      ctx.globalAlpha = 1;
      text(marks[m][1], px + pw - 10, y - 9, 7, marks[m][2], 'right', false);
    }
    for (let j = 0; j < list.length; j++) {
      const i = list[j], e = CE_ITEMS[i], d = tuneTable(e.kind, e.id);
      const m = rpgModelOf(d);
      if (!m) continue;
      const f = rpgFrame(m, 'idle', rg.t + j * 0.2);
      const k = m.size || 1, w = f.w * k * SC, h = f.h * k * SC;
      const cx = px + 12 + slot * (j + 0.5), sel = i === ce.sel;
      const wx = Math.round(cx - w / 2), wy = Math.round(by - h);
      ctx.drawImage(f.normal, wx, wy, Math.round(w), Math.round(h));
      if (sel) { ctx.strokeStyle = '#ffd24a'; ctx.lineWidth = 2; ctx.strokeRect(wx - 2, wy - 2, Math.round(w) + 4, Math.round(h) + 4); }
      text(e.name.slice(0, 10), cx, by + 3, 7, sel ? '#ffe66a' : '#9fb3c8', 'center', false);
      text(Math.round(h / SC) + ' px ' + (h / SC / 72).toFixed(2) + 'x', cx, by + 13, 7, '#8fe6a0', 'center', false);
      uiHot(Math.round(cx - slot / 2), Math.round(by - 90), Math.round(slot), 108, 'cePick', i);
    }
  }
  text('крупнее спрайт — больше хитбокс и дальше достаёт (поля РАЗМЕР и ТЕЛО в карточке)', px + pw / 2 - 40, py + ph - 24, 8, '#9fb3c8', 'center');
  uiBtn(px + pw - 130, py + ph - 30, 120, 22, '← НАЗАД', 'ceCmp', null, { size: 9 });
  if (ce.msgT > 0 && ce.msg) text(ce.msg, RW / 2, 8, 11, '#ffe66a', 'center');
}

// ---- Файл-пресет редактора: rpg/js/preset.js (положить в проект и залить на GitHub) ----
function cePresetJS() {
  const json = JSON.stringify(tuneSnapshot());
  return '/* ===================== «РОЛЕВАЯ»: ПРЕСЕТ РЕДАКТОРА ПЕРСОНАЖЕЙ ===================== */\n' +
    '// Файл сгенерирован редактором персонажей «Ролевой»: замените им rpg/js/preset.js и залейте на GitHub.\n' +
    '// Новые модели (hero_warrior2.js и т.п.) подключаются в rpg/index.html: <script src="models/hero_warrior2.js">.\n' +
    '// В снимке: числа персонажей, выбранная модель (model), размер (size) и тело (body).\n' +
    'tuneApply(' + json + ');\n';
}
// Разбор файла пресета: 'tuneApply({...});' или чистый JSON снимка
function ceParsePresetText(txt) {
  const s = String(txt);
  try { const j = JSON.parse(s); if (j && (j.hero || j.mon || j.boss)) return j; } catch (e) { /* не чистый JSON */ }
  const i = s.indexOf('tuneApply(');
  if (i >= 0) {
    const j = s.indexOf(');', i);
    if (j > i) {
      try { const o = JSON.parse(s.slice(i + 10, j)); if (o) return o; } catch (e) { /* не наш файл */ }
    }
  }
  return null;
}
// СКАЧАТЬ ФАЙЛ (ПК): preset.js с настройками редактора (копия ещё и в буфер)
function ceExport() {
  if (!edIsPc()) { ce.msg = 'ФАЙЛЫ ПРЕСЕТА — ТОЛЬКО С ПК'; ce.msgT = 2.5; return; }
  const txt = cePresetJS();
  copyText(txt);
  try {
    if (typeof Blob !== 'undefined' && typeof URL !== 'undefined' && URL.createObjectURL && document.body) {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([txt], { type: 'text/javascript' }));
      a.download = 'preset.js';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    }
  } catch (e) { /* файл не критичен: остаётся буфер */ }
  ce.msg = 'PRESET.JS СКАЧАН И СКОПИРОВАН — ЗАМЕНИТЕ rpg/js/preset.js И ЗАЛЕЙТЕ НА GITHUB';
  ce.msgT = 4;
}
// КОПИРОВАТЬ ФАЙЛ (ПК): только в буфер — вставить в rpg/js/preset.js
function ceCopyFile() {
  if (!edIsPc()) { ce.msg = 'ФАЙЛЫ ПРЕСЕТА — ТОЛЬКО С ПК'; ce.msgT = 2.5; return; }
  copyText(cePresetJS());
  ce.msg = 'ФАЙЛ ПРЕСЕТА СКОПИРОВАН — ВСТАВЬТЕ В rpg/js/preset.js';
  ce.msgT = 3.6;
}
// ИМПОРТ (ПК): выбор файла пресета .js/.json (<input id="rpgImport"> в rpg/index.html)
function ceImport() {
  if (!edIsPc()) { ce.msg = 'ФАЙЛЫ ПРЕСЕТА — ТОЛЬКО С ПК'; ce.msgT = 2.5; return; }
  let inp = null;
  try { inp = document.getElementById('rpgImport'); } catch (e) { inp = null; }
  if (!inp) { ce.msg = 'ИМПОРТ НЕДОСТУПЕН В ЭТОМ ОКРУЖЕНИИ'; ce.msgT = 2.5; return; }
  inp.value = '';
  inp.onchange = function () {
    const f = inp.files && inp.files[0];
    if (!f) return;
    const rd = new FileReader();
    rd.onload = function () {
      const snap = ceParsePresetText(String(rd.result));
      if (snap) { tuneApply(snap); ce.msg = 'ПРЕСЕТ ЗАГРУЖЕН: ЧИСЛА, МОДЕЛИ И РАЗМЕРЫ ПРИМЕНЕНЫ'; ce.msgT = 3.4; rsfx.craft(); }
      else { ce.msg = 'ЭТО НЕ ФАЙЛ ПРЕСЕТА (НУЖЕН preset.js ИЛИ .json)'; ce.msgT = 3; }
    };
    rd.readAsText(f);
  };
  inp.click();
}

