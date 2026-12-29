/* ===================== «РОЛЕВАЯ»: ЭКРАНЫ И ПАНЕЛИ ===================== */
// Кнопки рисуются в экранных 800x450 и складываются в rg.btns (очищается в начале render);
// клик ищет кнопку и вызывает uiAct({act, data}) — единая точка обработки нажатий.
function uiBtn(x, y, w, h, label, act, data, opts) {
  opts = opts || {};
  const m = rg.mouse;
  const hov = !opts.dis && m.x >= x && m.x <= x + w && m.y >= y && m.y <= y + h;
  ctx.fillStyle = opts.dis ? 'rgba(18,24,32,0.9)' : (hov ? '#2a3d52' : (opts.sel ? '#31465e' : '#16222f'));
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = opts.dis ? '#2a3038' : (hov ? '#ffe66a' : (opts.sel ? '#ffd24a' : '#3a4e63'));
  ctx.lineWidth = 2;
  ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);
  text(label, x + w / 2, y + Math.round((h - (opts.size || 11)) / 2) - 1, opts.size || 11,
    opts.dis ? '#55606c' : (hov ? '#ffe66a' : '#dfe9f2'), 'center', false);
  rg.btns.push({ x: x, y: y, w: w, h: h, act: act, data: data });
  return hov;
}
function panelBox(x, y, w, h, title) {
  ctx.fillStyle = 'rgba(8,12,18,0.94)';
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = '#3a4e63';
  ctx.lineWidth = 3;
  ctx.strokeRect(x + 1.5, y + 1.5, w - 3, h - 3);
  if (title) {
    ctx.fillStyle = 'rgba(35,48,63,0.92)';
    ctx.fillRect(x + 3, y + 3, w - 6, 22);
    text(title, x + w / 2, y + 7, 12, '#ffe66a', 'center', false);
  }
}
function drawBackdrop(a) {
  ctx.fillStyle = 'rgba(4,7,10,' + (a === undefined ? 0.72 : a) + ')';
  ctx.fillRect(0, 0, RW, RH);
}
function drawEmbers() {
  for (let i = 0; i < 70; i++) {
    const x = Math.floor(rpgHash(i, 1, 5) * RW), y = Math.floor((rpgHash(i, 2, 6) * RH + rg.t * (10 + (i % 5) * 6)) % RH);
    ctx.fillStyle = i % 4 ? '#131e29' : '#2a1a16';
    ctx.fillRect(x, y, 2, 2);
  }
}

// ---- Титульный экран «Ролевой» ----
function drawTitle() {
  ctx.fillStyle = '#070a0d';
  ctx.fillRect(0, 0, RW, RH);
  drawEmbers();
  text('РОЛЕВАЯ', RW / 2, 44, 42, '#ffe66a', 'center');
  text('ПРОКЛЯТИЕ БЕЗУМНОГО КОРОЛЯ', RW / 2, 98, 16, '#d8a07f', 'center');
  text('изометрия как в Diablo 3 · отряд 1–3 героя · 11 монстров (некромант!) и босс · квесты · крафт · редакторы',
    RW / 2, 122, 9, '#8fa2b6', 'center');
  uiBtn(RW / 2 - 150, 138, 300, 36, '▶ ИГРАТЬ', 'goParty', null, { size: 14 });
  uiBtn(RW / 2 - 150, 180, 300, 28, 'СЕТЕВАЯ ИГРА (КООП 2–3)', 'goNet', null, { size: 11 });
  uiBtn(RW / 2 - 150, 212, 300, 28, 'РЕДАКТОР УРОВНЕЙ', 'goEditor', null, { size: 11 });
  uiBtn(RW / 2 - 150, 244, 300, 28, 'РЕДАКТОР ЗДАНИЙ', 'goBuilder', null, { size: 11 });
  uiBtn(RW / 2 - 150, 276, 300, 28, 'РЕДАКТОР ПЕРСОНАЖЕЙ', 'goCharEdit', null, { size: 11 });
  uiBtn(RW / 2 - 150, 308, 300, 28, 'НАСТРОЙКИ (ПОЛНЫЙ ЭКРАН / ЗВУК)', 'openSettings', null, { size: 11 });
  if (rg.menu === 'settings') { drawPanelSettings(); return; }   // окно настроек поверх титула
  const help = [
    'КЛАВИАТУРА: WASD/стрелки — идти · ПРОБЕЛ — атака · Q/E/R — умения · ЛКМ/ПКМ назначаются в паузе («МЫШЬ»)',
    'СЕНСОР (телефон/планшет): левый джойстик — бег · 8 кнопок по кругу (Q/E/R, УД, F, СМ, УМ, II) · правый — прицел/атака',
    'F — костёр/кузница/сундук · Tab — сменить ведомого · C — герой · V — крафт · J — квесты · Esc — пауза',
    'СЕТЬ (N): кооп 2–3 игрока — WebRTC/LAN/релей как в «ДИНО» · D — диагностика'
  ];
  for (let i = 0; i < help.length; i++) text(help[i], RW / 2, 342 + i * 13, 8, '#9fb3c8', 'center');
  if (rg.netMsg) text(rg.netMsg.text, RW / 2, 392, 12, '#ff7a6a', 'center');
  uiBtn(8, RH - 28, 190, 22, '← ВЫБОР РЕЖИМА', 'goRoot', null, { size: 9 });
  text('v' + RPG_VERSION, RW - 10, RH - 18, 10, '#46586c', 'right');
}

// Клик-зона без отрисовки (карточки, строки списков)
function uiHot(x, y, w, h, act, data) { rg.btns.push({ x: x, y: y, w: w, h: h, act: act, data: data }); }

// ---- Выбор отряда: 4 класса, можно взять 1–3 героев (соло тоже играбельно) ----
function drawPartySel() {
  ctx.fillStyle = '#070a0d';
  ctx.fillRect(0, 0, RW, RH);
  drawEmbers();
  text('СОБЕРИТЕ ОТРЯД: 1–3 ГЕРОЯ', RW / 2, 8, 15, '#ffe66a', 'center');
  let count = 0;
  for (let i = 0; i < HERO_ORDER.length; i++) {
    const id = HERO_ORDER[i], c = HERO_CLASSES[id];
    const x = 22 + i * 192, y = 30, w = 180, h = 308;
    const on = !!rg.partySel[i];
    if (on) count++;
    ctx.fillStyle = on ? 'rgba(35,48,63,0.96)' : 'rgba(13,20,30,0.92)';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = on ? '#ffe66a' : '#2a3a4a';
    ctx.lineWidth = 3;
    ctx.strokeRect(x + 1.5, y + 1.5, w - 3, h - 3);
    const md = rpgModelOf(c);
    const anims = ['idle', 'walk', 'attack'];
    const anim = anims[Math.floor((rg.t * 1.1 + i * 0.37) % 3)];
    if (md) {
      const f = rpgFrame(md, anim, rg.t + i);
      const k = md.size || 1, fw = f.w * k, fh = f.h * k;
      const sc = Math.min(1, (w - 20) / fw, 72 / fh);       // вписываем в рамку карточки (модель любой сетки)
      ctx.drawImage(f.normal, Math.round(x + w / 2 - fw * sc / 2), Math.round(y + 10 + (72 - fh * sc)), Math.round(fw * sc), Math.round(fh * sc));
    }
    text(c.name, x + w / 2, y + 86, 13, on ? '#ffe66a' : '#c8d4e2', 'center');
    text(c.role, x + w / 2, y + 102, 8, '#8fa2b6', 'center');
    wrapText(c.desc, x + w / 2, y + 116, w - 18, 11, 8, '#9fb3c8');
    const tmp = heroNew(id, false);
    const st = tmp.stats;
    text('СИЛА ' + c.base.str + ' · ЛОВ ' + c.base.dex + ' · ИНТ ' + c.base.int + ' · ЖИВ ' + c.base.vit,
      x + w / 2, y + 196, 8, '#c8d4e2', 'center');
    text('ЗДОРОВЬЕ ' + st.maxHp + ' · МАНА ' + st.maxMp, x + w / 2, y + 210, 8, '#c8d4e2', 'center');
    text('ФИЗ. УРОН ' + st.phys.toFixed(0) + ' · МАГИЯ ' + st.mag.toFixed(0), x + w / 2, y + 224, 8, '#c8d4e2', 'center');
    // стартовый скилл: герой начинает с выбранного умения в слоте Q (циклический выбор ◀ ▶)
    const a0 = startSkillOf(id), pool = (c.abilities || []).length;
    text('СТАРТОВЫЙ СКИЛЛ [Q]' + (pool > 1 ? ' ◀ ▶' : ' · пул ' + pool), x + w / 2, y + 236, 7, '#8fa2b6', 'center');
    text((a0 ? a0.name : '—').slice(0, 13), x + w / 2, y + 250, 9, '#7fd4ff', 'center');
    wrapText(a0 ? a0.desc : '', x + w / 2, y + 268, w - 18, 9, 7, '#7f95ae');
    text(on ? '✓ В ОТРЯДЕ' : 'НАНЯТЬ', x + w / 2, y + h - 12, 10, on ? '#8fe6a0' : '#9fb3c8', 'center');
    uiHot(x, y, w, h, 'toggleHero', i);                 // фон карточки — нанять/убрать героя
    uiBtn(x + 6, y + 246, 22, 20, '◀', 'skillSel', { i: i, d: -1 }, { size: 9, dis: pool < 2 });
    uiBtn(x + w - 28, y + 246, 22, 20, '▶', 'skillSel', { i: i, d: 1 }, { size: 9, dis: pool < 2 });
  }
  // выбор карты (у каждого встроенного уровня свой босс)
  const lv = clamp(rg.levelSel | 0, 0, RPG_LEVELS.length - 1);
  uiBtn(RW / 2 - 250, 344, 30, 26, '◀', 'levelSel', -1, { size: 11 });
  text('КАРТА: ' + RPG_LEVELS[lv].name + ' (' + (lv + 1) + '/' + RPG_LEVELS.length + ')', RW / 2, 350, 11, '#ffe66a', 'center');
  uiBtn(RW / 2 + 220, 344, 30, 26, '▶', 'levelSel', 1, { size: 11 });
  text('В отряде: ' + count + ' из 3 · ведомого можно менять в бою (Tab) · напарники сражаются сами',
    RW / 2, 374, 9, '#9fb3c8', 'center');
  uiBtn(RW / 2 - 210, 396, 190, 34, '▶ В ПУТЬ!', 'startRun', null, { dis: count < 1, size: 13 });
  uiBtn(RW / 2 + 20, 396, 190, 34, 'НАЗАД', 'backTitle');
}


// ===================== ПАНЕЛИ В БОЮ =====================
// В сетевом коопе клиент качает только своего героя (вкладка своего имени): индекс своего героя, иначе -1
function netOwnHero() {
  return (typeof net !== 'undefined' && net.on && net.role === 'client') ? (net.myIdx | 0) : -1;
}
// Герой, чью панель показываем: у клиента сети — всегда СВОЙ (чужие вкладки неактивны),
// иначе — выбранная вкладка (rg.panelHero)
function panelHeroIdx() {
  const o = netOwnHero();
  if (o >= 0) return Math.max(0, Math.min(o, rg.heroes.length - 1));
  return Math.max(0, Math.min(rg.panelHero, rg.heroes.length - 1));
}
function heroTabs(y) {
  const own = netOwnHero();
  for (let i = 0; i < rg.heroes.length; i++) {
    const h = rg.heroes[i], x = 110 + i * 132;
    uiBtn(x, y, 128, 24, h.name.slice(0, 8) + ' ' + h.level, 'pickHero', i,
      { sel: i === panelHeroIdx(), dis: own >= 0 && i !== own, size: 9 });
  }
}
// Панель героя (C): характеристики с кнопками «+», производные, экипировка, умения
function drawPanelChar() {
  drawBackdrop(0.6);
  const x = 56, y = 22, pw = 688, ph = 406;
  panelBox(x, y, pw, ph, 'ГЕРОЙ: ХАРАКТЕРИСТИКИ И ЭКИПИРОВКА');
  heroTabs(y + 30);
  const hi = panelHeroIdx();
  const h = rg.heroes[hi];
  if (!h) return;
  const st = h.stats;
  const md = rpgModelOf(h.def);
  ctx.fillStyle = 'rgba(13,20,30,0.9)';
  ctx.fillRect(x + 18, y + 62, 130, 132);
  if (md) {
    const f = rpgFrame(md, 'idle', rg.t);
    const k = md.size || 1, fw = f.w * k, fh = f.h * k;
    const sc = Math.min(1, 118 / fw, 122 / fh);            // портрет вписан в рамку (любой размер модели)
    ctx.drawImage(f.normal, Math.round(x + 18 + 65 - fw * sc / 2), Math.round(y + 66 + (122 - fh * sc)), Math.round(fw * sc), Math.round(fh * sc));
  }
  text(h.def.name, x + 83, y + 198, 12, '#ffe66a', 'center');
  text('УРОВЕНЬ ' + h.level, x + 83, y + 214, 10, '#dfe9f2', 'center');
  text('ОПЫТ ' + Math.floor(h.xp) + ' / ' + h.xpNext, x + 83, y + 230, 8, '#9fb3c8', 'center');
  drawBar(x + 28, y + 250, 110, 8, h.xp / h.xpNext, '#7fd4ff');
  text('ОЧКИ ХАРАКТЕРИСТИК: ' + h.points, x + 18, y + 274, 10, h.points ? '#8fe6a0' : '#55606c');
  text('(клик по «+» вложить очко)', x + 18, y + 290, 8, '#7f95ae');
  const ownHi = netOwnHero();
  for (let i = 0; i < RPG_STATS.length; i++) {
    const s = RPG_STATS[i], sy = y + 68 + i * 44;
    text(s.name, x + 176, sy, 11, '#dfe9f2');
    text(String(h[s.id]), x + 292, sy, 13, '#ffe66a');
    text(s.desc, x + 176, sy + 16, 8, '#8fa2b6');
    if (h.points > 0 && (ownHi < 0 || hi === ownHi)) uiBtn(x + 336, sy - 4, 28, 24, '+', 'spend', { hero: hi, stat: s.id }, { size: 13 });
  }
  const px = x + 392, py = y + 68;
  const mit = Math.round((1 - 100 / (100 + st.armor * 3)) * 100);
  const lines = [
    'ФИЗ. УРОН: ' + st.phys.toFixed(1),
    'СИЛА МАГИИ: ' + st.mag.toFixed(1),
    'ЗДОРОВЬЕ: ' + Math.ceil(h.hp) + ' / ' + st.maxHp,
    'МАНА: ' + Math.floor(h.mp) + ' / ' + st.maxMp,
    'КРИТ: ' + Math.round(st.crit * 100) + '%',
    'СКОРОСТЬ АТАКИ: ' + Math.round(st.aspd * 100) + '%',
    'БРОНЯ: ' + st.armor + ' (урон −' + mit + '%)',
    'СКОРОСТЬ БЕГА: ' + st.speed.toFixed(2)
  ];
  for (let i = 0; i < lines.length; i++) text(lines[i], px, py + i * 19, 10, '#c8d4e2');
  const wIt = h.gear.weapon && ITEMS[h.gear.weapon];
  const aIt = h.gear.armor && ITEMS[h.gear.armor];
  text('ОРУЖИЕ: ' + (wIt ? wIt.name : '—'), px, py + 164, 9, wIt ? '#ffd24a' : '#55606c');
  text('БРОНЯ: ' + (aIt ? aIt.name : '—'), px, py + 180, 9, aIt ? '#ffd24a' : '#55606c');
  for (let i = 0; i < ABIL_SLOTS.length; i++) {
    const sk = heroSkill(h, ABIL_SLOTS[i]);
    const own = h.skills[i];
    const nm = sk ? ('[' + ABIL_KEYS[ABIL_SLOTS[i]] + '] ' + sk.name + (own && own.rank > 1 ? ' ' + own.rank + ' ур.' : '')) : ('[' + ABIL_KEYS[ABIL_SLOTS[i]] + '] —');
    text(nm + (sk ? ' — ' + (sk.desc || '') : ''), x + 18, y + 316 + i * 14, 8, sk ? '#7fd4ff' : '#55606c');
  }
  text('СИЛА → физ. урон · ЛОВКОСТЬ → крит и скорость атаки · ИНТЕЛЛЕКТ → магия и мана · ЖИВУЧЕСТЬ → здоровье и броня',
    x + 18, y + ph - 52, 8, '#8fa2b6');
  uiBtn(x + pw - 140, y + ph - 34, 126, 26, 'ЗАКРЫТЬ (C)', 'closeMenu', null, { size: 10 });
}


// Кузница (V): 18 рецептов (3 тира × 6: оружие 4 классов + тяжёлые/лёгкие доспехи), тратит золото и материалы
function drawPanelCraft() {
  drawBackdrop(0.6);
  const x = 70, y = 18, w = 660, h = 414;
  panelBox(x, y, w, h, 'КУЗНИЦА: ДОСПЕХИ И ОРУЖИЕ (3 ТИРА)');
  text('ЗОЛОТО: ' + rg.loot.gold, x + 18, y + 32, 11, '#ffd24a');
  let mx = x + 150;
  for (const k in MATERIALS) {
    text(MATERIALS[k].name + ': ' + (rg.loot.mats[k] || 0), mx, y + 34, 9, MATERIALS[k].col);
    mx += 100;
  }
  const bw = 204, bh = 45;
  for (let i = 0; i < RECIPES.length; i++) {
    const r = RECIPES[i], it = ITEMS[r.item];
    const col = i % 3, row = Math.floor(i / 3);
    const bx = x + 12 + col * (bw + 8), by = y + 54 + row * 51;
    const hh = recipeHero(r);
    const ready = recipeReady(r);
    const owned = hh && hh.gear[it.type] === r.item;
    ctx.fillStyle = ready ? 'rgba(30,44,58,0.9)' : 'rgba(14,20,28,0.9)';
    ctx.fillRect(bx, by, bw, bh);
    ctx.strokeStyle = owned ? '#8fe6a0' : (ready ? '#5a7a9a' : '#243140');
    ctx.lineWidth = 2;
    ctx.strokeRect(bx + 1, by + 1, bw - 2, bh - 2);
    text('[' + (r.tier || 1) + '] ' + it.name.slice(0, 18), bx + 6, by + 3, 8, ready ? '#ffe66a' : '#9fb3c8');
    let bs = '';
    for (const k in it.bonus) {
      bs += (k === 'dmg' ? 'УР+' : k === 'mag' ? 'МАГ+' : k === 'hp' ? 'ХП+' : k === 'mp' ? 'МП+' : k === 'armor' ? 'БР+' :
        k === 'str' ? 'СИЛ+' : k === 'dex' ? 'ЛОВ+' : k === 'int' ? 'ИНТ+' : k === 'vit' ? 'ЖИВ+' : k + '+') + it.bonus[k] + ' ';
    }
    text(bs, bx + 6, by + 15, 8, '#c8d4e2');
    let cost = r.gold + 'з';
    for (const k in r.mats) cost += ' ' + MATERIALS[k].name.slice(0, 3) + r.mats[k] + '(' + (rg.loot.mats[k] || 0) + ')';
    text(cost, bx + 6, by + 27, 7, ready ? '#8fe6a0' : '#7f95ae');
    if (owned) text('НАДЕТО', bx + 146, by + 12, 8, '#8fe6a0');
    else if (!hh) text('НЕТ ГЕРОЯ', bx + 140, by + 12, 7, '#ff8a6a');
    else uiBtn(bx + 140, by + 8, 60, 20, 'СОЗДАТЬ', 'craft', i, { dis: !ready, size: 8 });
  }
  uiBtn(x + w - 140, y + h - 32, 126, 24, 'ЗАКРЫТЬ (V)', 'closeMenu', null, { size: 10 });
}

// ---- Панель выбора умений (клавиша T или кнопка на HUD): усилить изученное или выучить новое ----
// Открывается каждые 3 уровня (RPG_PROGRESS.abilEvery): у героя копится h.abilPts.
function drawPanelAbil() {
  drawBackdrop(0.66);
  const x = 70, y = 40, w = 660, ph = 380;
  panelBox(x, y, w, ph, 'УМЕНИЯ: ВЫБЕРИТЕ НОВОЕ ИЛИ УСИЛЬТЕ ИЗУЧЕННОЕ');
  heroTabs(y + 30);
  const hi = panelHeroIdx();
  const h = rg.heroes[hi];
  if (!h) return;
  text('ВЫБОРОВ УМЕНИЙ: ' + h.abilPts + ' · каждые ' + (RPG_PROGRESS.abilEvery || 3) + ' уровня — новый выбор',
    x + 18, y + 60, 9, '#8fe6a0');
  const ch = abilChoices(h);
  if (!ch.length) text('ВСЕ УМЕНИЯ ИЗУЧЕНЫ И УСИЛЕНЫ ДО МАКСИМУМА', x + w / 2, y + 190, 12, '#9fb3c8', 'center');
  for (let i = 0; i < ch.length; i++) {
    const c = ch[i];
    const bx = x + 16 + (i % 2) * 322, by = y + 80 + Math.floor(i / 2) * 124;
    const bw = 306, bh = 114;
    ctx.fillStyle = 'rgba(16,24,34,0.92)';
    ctx.fillRect(bx, by, bw, bh);
    ctx.strokeStyle = c.kind === 'new' ? '#7fa8d8' : '#ffd24a';
    ctx.lineWidth = 2;
    ctx.strokeRect(bx + 1, by + 1, bw - 2, bh - 2);
    text((c.kind === 'new' ? 'НОВОЕ · ' : 'УСИЛИТЬ · ') + '[' + ABIL_KEYS[c.slot] + '] ' + c.sk.name,
      bx + 8, by + 6, 10, c.kind === 'new' ? '#7fd4ff' : '#ffe66a');
    text(c.kind === 'new' ? 'ранг 1' : ('ранг ' + c.rank + ' → ' + (c.rank + 1) + ' (сила +25%, КД −8%)'),
      bx + 8, by + 22, 8, '#9fb3c8');
    wrapText(c.sk.desc || '', bx + 8, by + 38, bw - 16, 10, 8, '#c8d4e2');
    text('МАНА ' + (c.sk.mp || 0) + ' · КД ' + (c.sk.cd || 0).toFixed(1) + ' с', bx + 8, by + bh - 18, 8, '#7f95ae');
    // тап/клик по всей карточке (сенсор) — то же действие, что и кнопка «ВЫБРАТЬ» (она в приоритете: добавлена позже)
    if (h.abilPts > 0 && (netOwnHero() < 0 || hi === netOwnHero()))
      uiHot(bx, by, bw, bh, 'pickAbil', { hero: hi, id: c.id, up: c.kind === 'up' });
    uiBtn(bx + bw - 98, by + bh - 28, 90, 22, 'ВЫБРАТЬ', 'pickAbil', { hero: hi, id: c.id, up: c.kind === 'up' },
      { dis: !(h.abilPts > 0) || (netOwnHero() >= 0 && hi !== netOwnHero()), size: 8 });
  }
  text('Тап по карточке, «ВЫБРАТЬ» или клавиши 1–4 · T — закрыть', x + 18, y + ph - 26, 8, '#7f95ae');
  uiBtn(x + w - 140, y + ph - 32, 126, 24, 'ЗАКРЫТЬ (T)', 'closeMenu', null, { size: 10 });
}

// Журнал квестов (J)
function drawPanelQuests() {
  drawBackdrop(0.6);
  const x = 130, y = 70, w = 540, h = 310;
  panelBox(x, y, w, h, 'ЖУРНАЛ КВЕСТОВ');
  for (let i = 0; i < QUESTS.length; i++) {
    const q = QUESTS[i], done = i < rg.questIdx, cur = i === rg.questIdx;
    const yy = y + 44 + i * 78;
    ctx.fillStyle = cur ? 'rgba(30,44,58,0.9)' : 'rgba(14,20,28,0.9)';
    ctx.fillRect(x + 16, yy, w - 32, 68);
    ctx.strokeStyle = done ? '#4a7a5a' : (cur ? '#ffd24a' : '#243140');
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 17, yy + 1, w - 34, 66);
    text((done ? '✓ ' : cur ? '▶ ' : '· ') + q.title, x + 26, yy + 6, 11, done ? '#8fe6a0' : (cur ? '#ffe66a' : '#7f95ae'));
    text(q.desc, x + 26, yy + 24, 9, '#c8d4e2');
    const cur2 = done ? q.n : (cur ? Math.min(rg.killsTotal, q.n) : 0);
    text('ПРОГРЕСС: ' + cur2 + ' / ' + q.n, x + 26, yy + 40, 9, done ? '#8fe6a0' : '#9fb3c8');
    text('НАГРАДА: опыт ' + q.reward.xp + ' · золото ' + q.reward.gold, x + 26, yy + 54, 8, '#ffd24a');
  }
  uiBtn(x + w - 140, y + h - 32, 126, 24, 'ЗАКРЫТЬ (J)', 'closeMenu', null, { size: 10 });
}

// Пауза (Esc)
function drawPanelPause() {
  drawBackdrop(0.66);
  const x = 250, y = 60, w = 300, h = 330;
  panelBox(x, y, w, h, 'ПАУЗА');
  uiBtn(x + 36, y + 40, w - 72, 34, 'ПРОДОЛЖИТЬ', 'closeMenu');
  uiBtn(x + 36, y + 78, w - 72, 26, 'ХАРАКТЕРИСТИКИ (C)', 'openChar', null, { size: 9 });
  uiBtn(x + 36, y + 108, w - 72, 26, 'УМЕНИЯ (T)', 'openAbil', null, { size: 9 });
  uiBtn(x + 36, y + 138, w - 72, 26, 'КУЗНИЦА (V)', 'openCraft', null, { size: 9 });
  uiBtn(x + 36, y + 168, w - 72, 26, 'КВЕСТЫ (J)', 'openQuests', null, { size: 9 });
  uiBtn(x + 36, y + 198, w - 72, 26, 'МЫШЬ: ЛКМ / ПКМ', 'openMouse', null, { size: 9 });
  uiBtn(x + 36, y + 228, w - 72, 26, 'НАСТРОЙКИ', 'openSettings', null, { size: 9 });
  uiBtn(x + 36, y + 262, w - 72, 28, 'В МЕНЮ (прогресс пропадёт)', 'backTitle', null, { size: 9 });
  text('Карта: ' + (rg.map ? rg.map.name : '—'), x + w / 2, y + h - 26, 8, '#7f95ae', 'center');
}

// Что делают кнопки мыши в бою (ПК): ЛКМ и ПКМ назначаются на автоатаку или умение героя (Q/E/R)
function drawPanelMouse() {
  drawBackdrop(0.66);
  const x = 180, y = 84, w = 440, h = 284;
  panelBox(x, y, w, h, 'МЫШЬ: ЛКМ И ПКМ В БОЮ');
  text('Кнопке можно назначить автоатаку или умение героя (Q/E/R).', x + w / 2, y + 32, 8, '#9fb3c8', 'center');
  text('Ходьба — WASD/стрелки или джойстик; клик по врагу — бить его.', x + w / 2, y + 46, 8, '#9fb3c8', 'center');
  const lead = rg.heroes[rg.leader];
  const rows = [['lmb', 'ЛКМ'], ['rmb', 'ПКМ']];
  for (let i = 0; i < rows.length; i++) {
    const key = rows[i][0], yy = y + 76 + i * 60;
    const id = mouseBindOf(key);
    text(rows[i][1], x + 54, yy + 8, 14, '#ffe66a', 'center');
    uiBtn(x + 92, yy, 30, 28, '◀', 'bindCycle', { key: key, d: -1 }, { size: 11 });
    text(mouseBindName(id), x + 235, yy + 7, 13, '#dfe9f2', 'center');
    uiBtn(x + 318, yy, 30, 28, '▶', 'bindCycle', { key: key, d: 1 }, { size: 11 });
    let sub = 'клик по врагу', col = '#7f95ae';
    if (id !== 'basic') {
      const sk = lead && typeof heroSkill === 'function' ? heroSkill(lead, id) : null;
      if (sk) sub = sk.name + ' — каст в сторону курсора, по КД';
      else { sub = 'умение не изучено (слот ' + id.toUpperCase() + ' пуст)'; col = '#c07060'; }
    }
    text(sub, x + 235, yy + 34, 8, col, 'center');
  }
  uiBtn(x + w - 150, y + h - 36, 136, 26, 'ЗАКРЫТЬ', 'closeMenu', null, { size: 10 });
}

// Поражение и победа
function drawDead() {
  drawBackdrop(0.72);
  text('ОТРЯД ПАЛ', RW / 2, 130, 32, '#e05252', 'center');
  text('Монстры одолели героев. Смените состав отряда или скрафтите снаряжение.', RW / 2, 178, 9, '#c8d4e2', 'center');
  text('Убито монстров: ' + rg.killsTotal, RW / 2, 200, 10, '#9fb3c8', 'center');
  uiBtn(RW / 2 - 150, 240, 300, 36, 'НОВЫЙ ЗАБЕГ', 'startRun', null, { size: 13 });
  uiBtn(RW / 2 - 150, 284, 300, 30, 'В МЕНЮ', 'backTitle', null, { size: 10 });
}
function drawVictory() {
  drawBackdrop(0.6);
  text('ПОБЕДА!', RW / 2, 84, 36, '#ffe66a', 'center');
  text((rg.bossName || 'БОСС') + ' ПОВЕРЖЕН — КРАЙ ОСВОБОЖДЁН', RW / 2, 136, 13, '#ffd8c8', 'center');
  let yl = 172;
  text('Убито монстров: ' + rg.killsTotal + '   ·   Золота: ' + rg.loot.gold, RW / 2, yl, 11, '#c8d4e2', 'center');
  yl += 22;
  for (let i = 0; i < rg.heroes.length; i++) {
    const h = rg.heroes[i];
    text(h.def.name + ' — уровень ' + h.level, RW / 2, yl, 11, '#8fe6a0', 'center');
    yl += 18;
  }
  uiBtn(RW / 2 - 150, 306, 300, 36, 'НОВЫЙ ЗАБЕГ', 'startRun', null, { size: 13 });
  uiBtn(RW / 2 - 150, 350, 300, 30, 'В МЕНЮ', 'backTitle', null, { size: 10 });
}


// ---- Настройки (из главного меню и из паузы): полный экран и звук ----
function drawPanelSettings() {
  drawBackdrop(0.72);
  const x = 180, y = 70, w = 440, h = 300;
  panelBox(x, y, w, h, 'НАСТРОЙКИ');
  const fsOn = rpgFullscreenOn();
  uiBtn(x + 40, y + 42, w - 80, 36, 'ПОЛНЫЙ ЭКРАН: ' + (fsOn ? 'ВКЛ' : 'ВЫКЛ'), 'fsToggle', null, { size: 12, sel: fsOn });
  text(fsOn ? 'Esc из полного экрана не выходит — нажмите кнопку, чтобы выйти.'
            : 'Нажмите, чтобы игра заняла весь экран (панели браузера скроются).',
    x + w / 2, y + 92, 8, '#9fb3c8', 'center');
  const muted = AudioCore.isMuted();
  uiBtn(x + 40, y + 112, w - 80, 32, 'ЗВУК: ' + (muted ? 'ВЫКЛ' : 'ВКЛ'), 'sndToggle', null, { size: 11, sel: !muted });
  text('Звук переключается и клавишей M.', x + w / 2, y + 156, 8, '#7f95ae', 'center');
  if (typeof rpgFsWarn !== 'undefined' && rpgFsWarn)
    text('Полный экран недоступен в этом браузере (например, iPhone Safari).', x + w / 2, y + 178, 8, '#c07060', 'center');
  uiBtn(x + w - 150, y + h - 40, 136, 28, 'ЗАКРЫТЬ', 'closeMenu', null, { size: 10 });
}

// ---- Отрисовка открытой панели поверх боя ----
function drawMenus() {
  if (rg.menu === 'char') drawPanelChar();
  else if (rg.menu === 'abil') drawPanelAbil();
  else if (rg.menu === 'craft') drawPanelCraft();
  else if (rg.menu === 'quests') drawPanelQuests();
  else if (rg.menu === 'pause') drawPanelPause();
  else if (rg.menu === 'mouse') drawPanelMouse();
  else if (rg.menu === 'settings') drawPanelSettings();
  else if (rg.menu === 'netwait') drawNetWait('ХОСТ НА ПАУЗЕ');
}

// ---- Действия кнопок (единая точка: клик по rg.btns и горячие клавиши) ----
function uiAct(b) {
  if (!b) return;
  const a = b.act, d = b.data;
  if (a === 'goParty') { rg.state = 'party'; rsfx.ui(); return; }
  if (a === 'goNet') { netEnter(); return; }
  if (a === 'goEditor') { editorEnter(); return; }
  if (a === 'goBuilder') { builderEnter(); return; }
  if (a === 'goCharEdit') { charEditEnter(); return; }
  if (a === 'goRoot') { try { window.location.href = '../index.html'; } catch (e) { /* нет окна */ } return; }
  if (a === 'backTitle') {
    rpgExitFullscreen();                             // выход в главное меню выводит из полного экрана
    if (typeof net !== 'undefined' && net.on) { netLeave(); return; }
    rg.state = 'title'; rg.menu = ''; rsfx.ui(); return;
  }
  if (a === 'levelSel') {
    rg.levelSel = (clamp(rg.levelSel | 0, 0, RPG_LEVELS.length - 1) + (d | 0) + RPG_LEVELS.length) % RPG_LEVELS.length;
    rsfx.ui();
    return;
  }
  if (a === 'toggleHero') {
    const on = rg.partySel.filter(Boolean).length;
    if (rg.partySel[d]) { if (on > 1) rg.partySel[d] = false; }
    else if (on < 3) rg.partySel[d] = true;
    rsfx.ui();
    return;
  }
  if (a === 'startRun') {
    if (typeof net !== 'undefined' && net.on) {
      if (net.role === 'client') netSend({ t: 'restart' }, net.hostCid);
      else runStart();
      return;
    }
    rg.state = 'party'; runStart(); return;
  }
  if (a === 'closeMenu') { rpgMenuClose(); return; }
  if (a === 'openAbil') { rg.menu = 'abil'; rg.panelHero = rg.leader; rsfx.ui(); return; }
  if (a === 'pickAbil') {
    const oHi = netOwnHero();                                        // клиент сети качает только своего героя (и панель показывает его же)
    const h = rg.heroes[oHi >= 0 ? oHi : d.hero];
    if (!h) return;
    if (typeof net !== 'undefined' && net.on && net.role === 'client') {
      netSend({ t: 'ab', h: net.myIdx, id: d.id, up: d.up ? 1 : 0 }, net.hostCid);
    }
    if (applyAbilityPick(h, d.id, d.up)) {
      rsfx.levelup();
      const nm = (abilityDef(h.cls, d.id) || {}).name || d.id;
      rg.msg = h.name + ': ' + (d.up ? 'УМЕНИЕ УСИЛЕНО — ' : 'НОВОЕ УМЕНИЕ — ') + nm;
      rg.msgT = 2.2;
      if (!h.abilPts) rpgMenuClose();
    } else rsfx.alert();
    return;
  }
  if (a === 'openChar') { rg.menu = 'char'; rg.panelHero = rg.leader; rsfx.ui(); return; }
  if (a === 'openCraft') { rg.menu = 'craft'; rsfx.ui(); return; }
  if (a === 'openQuests') { rg.menu = 'quests'; rsfx.ui(); return; }
  if (a === 'openMouse') { rg.menu = 'mouse'; rsfx.ui(); return; }
  if (a === 'openSettings') { rg.menu = 'settings'; rsfx.ui(); return; }
  if (a === 'fsToggle') { rpgToggleFullscreen(); return; }
  if (a === 'sndToggle') { AudioCore.toggle(); rsfx.ui(); return; }
  if (a === 'bindCycle') { mouseBindCycle(d.key, d.d); rsfx.ui(); return; }
  if (a === 'skillSel') {                             // стартовый скилл героя (экран отряда)
    const cls = HERO_ORDER[d.i | 0], c = HERO_CLASSES[cls];
    const pool = (c && c.abilities) || [];
    if (pool.length < 2) return;
    let at = 0;
    const cur = startSkillOf(cls);
    for (let i = 0; i < pool.length; i++) if (pool[i] === cur) at = i;
    at = (at + (d.d | 0) + pool.length) % pool.length;
    rg.startSkill = rg.startSkill || {};
    rg.startSkill[cls] = pool[at].id;
    rsfx.ui();
    return;
  }
  if (a === 'pickHero') { rg.panelHero = d; rsfx.ui(); return; }
  if (a === 'spend') {
    if (typeof net !== 'undefined' && net.on && net.role === 'client') {
      if (d.hero !== (net.myIdx | 0)) { rsfx.alert(); return; }       // клиент вкладывает очки только своему герою
      netSend({ t: 'sp', h: net.myIdx, st: d.stat }, net.hostCid);
      rg.msg = 'ЗАПРОС ХОСТУ: ' + d.stat.toUpperCase() + ' +1'; rg.msgT = 1.2;
      rsfx.ui();
      return;
    }
    const h = rg.heroes[d.hero];
    if (h && heroSpend(h, d.stat)) {
      rsfx.levelup();
      rg.msg = h.name + ': ' + d.stat.toUpperCase() + ' +1'; rg.msgT = 1.2;
    }
    return;
  }
  if (a === 'craft') {
    if (typeof net !== 'undefined' && net.on && net.role === 'client') {
      netSend({ t: 'cr', i: d | 0 }, net.hostCid);
      rg.msg = 'ЗАПРОС КРАФТА ХОСТУ...'; rg.msgT = 1.2;
      rsfx.ui();
      return;
    }
    const r = RECIPES[d];
    if (r && doCraft(r)) { rsfx.craft(); rg.msg = 'СОЗДАНО И НАДЕТО: ' + ITEMS[r.item].name; rg.msgT = 2.2; }
    else rsfx.alert();
    return;
  }
}

