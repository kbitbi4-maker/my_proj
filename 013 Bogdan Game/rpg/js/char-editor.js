/* ===================== «РОЛЕВАЯ»: РЕДАКТОР ПЕРСОНАЖЕЙ ===================== */
// Правит те же таблицы, что использует игра (HERO_CLASSES / MONSTERS / BOSSES): базовые статы,
// урон, скорость, здоровье, награду. Показывает модель с анимацией (idle/walk/attack).
// «СОХРАНИТЬ» — снимок в localStorage (применяется при следующем запуске), «СБРОС» — к базовым.
const CE_ITEMS = (function () {
  const list = [];
  HERO_ORDER.forEach(function (id) { list.push({ kind: 'hero', id: id, name: HERO_CLASSES[id].name }); });
  MON_ORDER.forEach(function (id) { list.push({ kind: 'mon', id: id, name: MONSTERS[id].name }); });
  Object.keys(BOSSES).forEach(function (id) { list.push({ kind: 'boss', id: id, name: BOSSES[id].name }); });
  return list;
})();
const ce = { sel: 0, msg: '', msgT: 0 };

function charEditEnter() {
  rg.state = 'charedit';
  rg.menu = '';
  ce.msg = '';
  ce.msgT = 0;
  rsfx.ui();
}
function ceAct(b) {
  const a = b.act, d = b.data;
  if (a === 'cePick') { ce.sel = d; rsfx.ui(); return; }
  if (a === 'ceInc' || a === 'ceDec') {
    const it = CE_ITEMS[ce.sel];
    const fields = it.kind === 'hero' ? TUNE_FIELDS.hero : TUNE_FIELDS.mon;
    const fl = fields[d];
    if (!it || !fl) return;
    const cur = tuneGetVal(it.kind, it.id, fl.k);
    let v = cur + (a === 'ceInc' ? fl.step : -fl.step);
    if (v < fl.min) v = fl.min;
    v = Math.round(v * 100) / 100;
    tuneSetVal(it.kind, it.id, fl.k, v);
    rsfx.ui();
    return;
  }
  if (a === 'ceSave') { tuneSave(); ce.msg = 'СОХРАНЕНО: НОВЫЕ ЧИСЛА ДЕЙСТВУЮТ В ИГРЕ'; ce.msgT = 3; rsfx.craft(); return; }
  if (a === 'ceReset') { tuneReset(); ce.msg = 'СБРОШЕНО К БАЗОВЫМ ЗНАЧЕНИЯМ'; ce.msgT = 3; rsfx.craft(); return; }
  if (a === 'ceCopy') { copyText(JSON.stringify(tuneSnapshot())); ce.msg = 'JSON НАСТРОЕК СКОПИРОВАН В БУФЕР'; ce.msgT = 3; return; }
  if (a === 'ceExit') { rg.state = 'title'; rsfx.ui(); return; }
}
function charEditClick(pt) {
  for (let i = rg.btns.length - 1; i >= 0; i--) {
    const b = rg.btns[i];
    if (pt.x >= b.x && pt.x <= b.x + b.w && pt.y >= b.y && pt.y <= b.y + b.h) { ceAct(b); return; }
  }
}

// ---- Экран редактора персонажей: список слева, превью модели и поля с «−/+» справа ----
function drawCharEdit(dt) {
  if (ce.msgT > 0) ce.msgT -= dt;
  ctx.fillStyle = '#070a0d';
  ctx.fillRect(0, 0, RW, RH);
  drawEmbers();
  panelBox(8, 36, 196, 408, 'ПЕРСОНАЖИ');
  for (let i = 0; i < CE_ITEMS.length; i++) {
    const it = CE_ITEMS[i], y = 66 + i * 24;
    const hov = rg.mouse.x >= 14 && rg.mouse.x <= 198 && rg.mouse.y >= y && rg.mouse.y <= y + 22;
    const sel = i === ce.sel;
    ctx.fillStyle = sel ? 'rgba(49,70,94,0.95)' : (hov ? 'rgba(42,61,82,0.9)' : 'rgba(13,20,30,0.85)');
    ctx.fillRect(14, y, 184, 22);
    ctx.strokeStyle = sel ? '#ffd24a' : '#22303f';
    ctx.lineWidth = 1;
    ctx.strokeRect(14.5, y + 0.5, 183, 21);
    const col = it.kind === 'hero' ? '#ffe66a' : (it.kind === 'boss' ? '#ff8a7a' : '#c8d4e2');
    text((it.kind === 'hero' ? '* ' : it.kind === 'boss' ? '! ' : '- ') + it.name.slice(0, 16), 20, y + 5, 8, col);
    uiHot(14, y, 184, 22, 'cePick', i);
  }
  const px = 212, py = 36, pw = 580, ph = 408;
  panelBox(px, py, pw, ph, 'РЕДАКТОР ПЕРСОНАЖЕЙ');
  const it = CE_ITEMS[ce.sel];
  if (!it) return;
  const def = tuneTable(it.kind, it.id);
  const md = RPG_MODELS[def.model];
  ctx.fillStyle = 'rgba(13,20,30,0.92)';
  ctx.fillRect(px + 14, py + 34, 216, 196);
  ctx.strokeStyle = '#22303f';
  ctx.lineWidth = 2;
  ctx.strokeRect(px + 15, py + 35, 214, 194);
  if (md) {
    const anims = ['idle', 'walk', 'attack'];
    const anim = anims[Math.floor((rg.t * 0.9) % 3)];
    const f = rpgFrame(md, anim, rg.t);
    const sc = f.w > 70 ? 0.7 : 1;                  // спрайты героев/монстров уже в 2x (RPG_SPR_MUL)
    ctx.drawImage(f.normal, Math.round(px + 122 - f.w * sc / 2), Math.round(py + 210 - f.h * sc), Math.round(f.w * sc), Math.round(f.h * sc));
    text('АНИМАЦИЯ: ' + anim.toUpperCase(), px + 122, py + 214, 8, '#8fa2b6', 'center');
  }
  text(def.name, px + 122, py + 236, 13, '#ffe66a', 'center');
  const kindTxt = it.kind === 'hero' ? (def.role || 'ГЕРОЙ') : (it.kind === 'boss' ? 'БОСС' : 'МОНСТР');
  text(kindTxt, px + 122, py + 254, 9, '#9fb3c8', 'center');
  const note = it.kind === 'hero' ? def.desc :
    (def.kind === 'boss' ? 'Босс: 2 фазы, удар по площади, рывок, призыв скелетов' :
      (def.kind === 'ranged' ? 'Дальний бой: держит дистанцию, стреляет' :
        (def.kind === 'brute' ? 'Тяжёлый удар с долгим замахом' : 'Ближний бой')));
  wrapText(note, px + 122, py + 272, 196, 11, 8, '#8fa2b6');
  if (it.kind !== 'hero') wrapText(def.undead ? 'Нежить: святой урон по ней +50%' : '', px + 122, py + 300, 196, 11, 8, '#b07aff');
  const fields = it.kind === 'hero' ? TUNE_FIELDS.hero : TUNE_FIELDS.mon;
  for (let i = 0; i < fields.length; i++) {
    const fl = fields[i], fy = py + 40 + i * 33;
    const v = tuneGetVal(it.kind, it.id, fl.k);
    text(fl.label, px + 244, fy + 4, 10, '#dfe9f2');
    text(String(Math.round(v * 100) / 100), px + 424, fy + 3, 12, '#ffe66a');
    uiBtn(px + 468, fy - 2, 26, 24, '−', 'ceDec', i, { size: 13 });
    uiBtn(px + 498, fy - 2, 26, 24, '+', 'ceInc', i, { size: 13 });
  }
  if (it.kind === 'hero') {
    const tmp = heroNew(it.id, false);
    const st = tmp.stats;
    text('ПРИ 1 УР.: ФИЗ. УРОН ' + st.phys.toFixed(1) + ' · МАГИЯ ' + st.mag.toFixed(1) +
      ' · HP ' + st.maxHp + ' · МАНА ' + st.maxMp, px + 244, py + 40 + fields.length * 33 + 2, 9, '#8fe6a0');
  } else {
    text('XP ' + def.xp + ' · ЗОЛОТО ' + def.gold + ' · ЗАМАХ ' + def.windup + ' с',
      px + 244, py + 40 + fields.length * 33 + 2, 9, '#9fb3c8');
  }
  uiBtn(px + 14, py + ph - 32, 130, 24, 'КОПИРОВАТЬ JSON', 'ceCopy', null, { size: 8 });
  uiBtn(px + pw - 290, py + ph - 32, 130, 24, 'СОХРАНИТЬ', 'ceSave', null, { size: 9 });
  uiBtn(px + pw - 156, py + ph - 32, 70, 24, 'СБРОС', 'ceReset', null, { size: 9 });
  uiBtn(px + pw - 82, py + ph - 32, 76, 24, 'ЗАКРЫТЬ', 'ceExit', null, { size: 9 });
  if (ce.msgT > 0 && ce.msg) text(ce.msg, RW / 2, 15, 12, '#ffe66a', 'center');
}

