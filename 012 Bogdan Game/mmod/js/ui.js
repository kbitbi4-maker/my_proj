/* ===================== MMO-КЛИЕНТ: HUD, ПАНЕЛИ, КНОПКИ (mmod/js/ui.js) ===================== */
// HUD: карточка героя (имя, класс, уровень, HP/мана/опыт), умения (ПРОБЕЛ/Q/E/R с перезарядкой), кошелёк,
// квест, миникарта, подсказка F, счётчики мира (игроки/монстры/задержка/трафик/кадры), сообщения.
// Панели (как в «Ролевой»): ГЕРОЙ (C), УМЕНИЯ (T), КУЗНИЦА (V), КВЕСТЫ (J), ПАУЗА (Esc; в ней — звук и полный экран),
// МЫШЬ (ЛКМ/ПКМ). Кнопки рисуются в логическом экране RW×RH (подгоняется под окно, см. mmoFitScreen) и
// складываются в mmo.btns — клик/тап ищет кнопку и вызывает mmoUiAct({act, data}).
function mmoBtn(x, y, w, h, label, act, data, opts) {
  opts = opts || {};
  const m = mmo.mouse;
  const hov = !opts.dis && m.x >= x && m.x <= x + w && m.y >= y && m.y <= y + h;
  ctx.fillStyle = opts.dis ? 'rgba(18,24,32,0.9)' : (hov ? '#2a3d52' : (opts.sel ? '#31465e' : '#16222f'));
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = opts.dis ? '#2a3038' : (hov ? '#ffe66a' : (opts.sel ? '#ffd24a' : '#3a4e63'));
  ctx.lineWidth = 2;
  ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);
  text(label, x + w / 2, y + Math.round((h - (opts.size || 11)) / 2) - 1, opts.size || 11,
    opts.dis ? '#55606c' : (hov ? '#ffe66a' : '#dfe9f2'), 'center', false);
  mmo.btns.push({ x: x, y: y, w: w, h: h, act: act, data: data });
  return hov;
}
function mmoUiHot(x, y, w, h, act, data) { mmo.btns.push({ x: x, y: y, w: w, h: h, act: act, data: data, hot: 1 }); }
function mmoPanelBox(x, y, w, h, title) {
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
function mmoBackdrop(a) {
  ctx.fillStyle = 'rgba(4,7,10,' + (a === undefined ? 0.72 : a) + ')';
  ctx.fillRect(0, 0, RW, RH);
}
// Панель по центру логического экрана (RW×RH меняется под окно — панели всегда по центру, герой под ними)
function mmoPanelX(w) { return Math.round((RW - w) / 2); }
function mmoPanelY(h) { return Math.round((RH - h) / 2); }
function mmoHpColor(r) { return r > 0.5 ? '#4fd457' : r > 0.25 ? '#e8c341' : '#e05252'; }

// ---- HUD в бою: карточка героя, квест, мир, умения, кошелёк, миникарта ----
function mmoDrawHud() {
  const s = mmo.self, h = mmo.hero, info = mmoSelfDef();
  ctx.fillStyle = 'rgba(8,14,22,0.78)';
  ctx.fillRect(8, 8, 318, 88);
  const nm = (mmo.name || 'ГЕРОЙ') + ' · ' + ((info && info.name) || mmo.cls) + (h ? ' ' + h.level : '');
  text(nm, 16, 12, 11, '#ffe66a');
  const hp = h ? h.hp / (h.maxHp || 1) : s.hp / 100;
  drawBar(16, 30, 168, 9, hp, mmoHpColor(hp));
  text('HP ' + (h ? Math.ceil(h.hp) + '/' + h.maxHp : (s.hp | 0)), 192, 28, 10, '#cfe0ee');
  if (h) {
    drawBar(16, 43, 168, 7, h.mp / (h.maxMp || 1), '#5a9ae0');
    text('МП ' + Math.floor(h.mp) + '/' + h.maxMp, 192, 40, 9, '#9fc4e8');
    drawBar(16, 54, 294, 5, h.xp / (h.xpNext || 1), '#7fd4ff');
    text('ОПЫТ ' + Math.floor(h.xp) + ' / ' + h.xpNext, 16, 62, 8, '#9fb3c8');
    if (h.dead) text('ПАЛ · ВЕРНЁТСЯ ЧЕРЕЗ ' + Math.ceil(h.downT || 0) + ' С', 16, 76, 9, '#ff6a5a');
    else if (h.points > 0) text('+' + h.points + ' ОЧКОВ (C)', 16, 76, 9, '#8fe6a0');
  }
  text('тайл ' + Math.round(s.x) + ':' + Math.round(s.y) + ' · ' + ((MMO_MAPS[mmo.mapName] || {}).name || ''),
    232, 76, 8, '#7f95ae');
  ctx.fillStyle = 'rgba(8,14,22,0.72)';
  ctx.fillRect(8, 100, 318, 40);
  const q = QUESTS[mmo.quest.idx];
  if (q) {
    text('КВЕСТ: ' + q.title, 16, 104, 9, '#ffe66a');
    text(q.desc.slice(0, 46), 16, 116, 8, '#c8d4e2');
    const cur = q.kind === 'kill' ? Math.min(mmo.quest.kills, q.n) : 0;
    text('ПРОГРЕСС: ' + cur + ' / ' + q.n + '   (J — журнал)', 16, 127, 8, '#8fe6a0');
  } else text('ВСЕ КВЕСТЫ ВЫПОЛНЕНЫ', 16, 116, 9, '#8fe6a0');
  ctx.fillStyle = 'rgba(8,14,22,0.72)';
  ctx.fillRect(RW - 160, 8, 152, 100);
  let heroes = 1, mons = 0;
  for (const e of mmo.ents.values()) { if (e.hero) heroes++; else mons++; }
  const rx = RW - 152;
  text('игроков: ' + heroes, rx, 14, 10, '#cfe0ee');
  text('монстров: ' + mons, rx, 28, 10, '#cfe0ee');
  text('задержка: ' + (mmo.rttN ? Math.round(mmo.rttMin) + ' мс' : '—'), rx, 42, 10, '#cfe0ee');
  text('трафик: ' + Math.round(mmo.bps) + ' Б/с', rx, 56, 10, '#cfe0ee');
  text('кадры: ' + Math.round(mmo.fps), rx, 70, 10, '#cfe0ee');
  text('шард: ' + (mmo.srvVer || '—') + ((typeof mmoUrlLocal === 'function' && mmoUrlLocal(mmo.url)) ? ' · ПРЯМО' : ''),
    rx, 84, 10,
    !mmo.srvVer ? '#7f95ae' : (mmo.srvVer === MMOD_VER ? '#8fe6a0' : '#ff9a8a'));
  if (mmo.msgT > 0 && mmo.msg) {
    ctx.fillStyle = 'rgba(8,14,22,0.7)';
    const tw = Math.min(RW - 80, mmo.msg.length * 7 + 24);
    ctx.fillRect(RW / 2 - tw / 2, 100, tw, 20);
    text(mmo.msg, RW / 2, 104, 11, '#ffe66a', 'center');
  }
  const warn = mmo.stale ? 'ШАРД СТАРОГО КОДА — ПЕРЕЗАПУСТИТЕ node server/pub.js'
    : (mmo.hello && mmo.srvVer !== MMOD_VER ? 'ШАРД ' + mmo.srvVer + ' ≠ КЛИЕНТ ' + MMOD_VER + ' — CTRL+F5' : '');
  if (warn) {
    ctx.fillStyle = 'rgba(64,12,12,0.84)';
    ctx.fillRect(RW / 2 - 164, 124, 328, 18);
    text(warn, RW / 2, 128, 9, '#ff9a8a', 'center');
  }
  if (mmo.near && !mmo.menu) text('[F] ' + mmo.near, RW / 2, RH - 104, 11, '#8fe6a0', 'center');
  if (h) {
    const slots = [{ k: 'basic', key: 'ПРОБЕЛ' }];
    for (let i = 0; i < ABIL_SLOTS.length; i++) slots.push({ k: ABIL_SLOTS[i], key: ABIL_KEYS[ABIL_SLOTS[i]] });
    const sw = 104, gap = 6, totalW = slots.length * sw + (slots.length - 1) * gap;
    for (let i = 0; i < slots.length; i++) {
      const s0 = slots[i], sk = mmoSkill(h, s0.k);
      const bx = RW / 2 - totalW / 2 + i * (sw + gap), by = RH - 54;
      ctx.fillStyle = 'rgba(13,20,30,0.88)';
      ctx.fillRect(bx, by, sw, 42);
      const cd = (h.cd && h.cd[s0.k]) || 0;
      ctx.strokeStyle = !sk ? '#2a3440' : (cd > 0 ? '#3a4a5c' : (sk.mp && h.mp < sk.mp ? '#6a3a3a' : '#7fa8d8'));
      ctx.lineWidth = 2;
      ctx.strokeRect(bx + 1, by + 1, sw - 2, 40);
      text('[' + s0.key + '] ' + (sk ? (sk.name || 'АТАКА').slice(0, 10) : '—'), bx + 5, by + 5, 8, sk ? '#e6eef8' : '#55606c');
      text(sk ? (sk.mp ? 'МАНА ' + sk.mp : 'ГОТОВО') : 'ПУСТО', bx + 5, by + 27, 8,
        sk ? (sk.mp ? '#7fb0e0' : '#8fe6a0') : '#55606c');
      if (cd > 0) {
        ctx.fillStyle = 'rgba(6,10,14,0.66)';
        ctx.fillRect(bx + 2, by + 2, sw - 4, Math.round(38 * Math.min(1, cd / ((sk && sk.cd) || 1))));
        text(cd.toFixed(1), bx + sw - 26, by + 14, 10, '#ffe66a');
      }
    }
    if (h.abilPts > 0) mmoBtn(RW / 2 - 118, RH - 80, 236, 22, 'ВЫБРАТЬ УМЕНИЕ (+' + h.abilPts + ') [T]', 'openAbil', null, { size: 9 });
  }
  text('ЗОЛОТО ' + mmo.loot.gold, 12, RH - 20, 10, '#ffd24a');
  let mx = 104;
  for (const k in MATERIALS) {
    const n = mmo.loot.mats[k] || 0;
    if (!n) continue;
    text(MATERIALS[k].name.slice(0, 5) + ' ' + n, mx, RH - 20, 9, MATERIALS[k].col);
    mx += 66;
  }
  if (mmo.touch.on) {
    text('ЛЕВЫЙ ДЖОЙСТИК — БЕГ · КРУГ: Q/E/R — УМЕНИЯ, УД — УДАР, F — ДЕЙСТВИЕ, ГЕ — ГЕРОЙ, УМ — УМЕНИЯ, II — МЕНЮ · ПРАВЫЙ — ПРИЦЕЛ/АТАКА',
      12, RH - 36, 8, '#7f95ae');
  } else {
    text('WASD — идти · ПРОБЕЛ — атака · Q/E/R — умения · ЛКМ/ПКМ — мышь · F — действие · C — герой · T — умения · V — кузница · J — квесты · Esc — пауза',
      12, RH - 36, 8, '#7f95ae');
  }
  const mini = mmoMiniInit();
  const bx = RW - 104, by = mmo.touch.on ? 70 : RH - 104;
  ctx.fillStyle = 'rgba(6,10,14,0.9)';
  ctx.fillRect(bx - 4, by - 4, 96, 96);
  ctx.drawImage(mini, bx, by, 88, 88);
  ctx.strokeStyle = '#22303f'; ctx.lineWidth = 2; ctx.strokeRect(bx - 4, by - 4, 96, 96);
  const d = MMO_MAPS[mmo.mapName] || MMO_MAPS[MMO_MAP_DEF];
  const sxk = 88 / d.w, syk = 88 / d.h;
  let mcol = '';
  for (const e of mmo.ents.values()) {
    const col = e.hero ? '#8fe6a0' : '#e06050';
    if (col !== mcol) { ctx.fillStyle = col; mcol = col; }
    ctx.fillRect(bx + e.x * sxk - 1.5, by + e.y * syk - 1.5, 3, 3);
  }
  ctx.fillStyle = '#ffd24a';
  ctx.fillRect(bx + mmo.self.x * sxk - 2, by + mmo.self.y * syk - 2, 4, 4);
}

// ---- Панель героя (C): характеристики с «+», производные, экипировка, умения ----
function mmoDrawPanelChar() {
  mmoBackdrop(0.6);
  const pw = 688, ph = 406, x = mmoPanelX(pw), y = mmoPanelY(ph);
  mmoPanelBox(x, y, pw, ph, 'ГЕРОЙ: ХАРАКТЕРИСТИКИ И ЭКИПИРОВКА');
  const h = mmo.hero;
  if (!h) return;
  const st = h.stats || heroStats(h);
  const md = rpgModelOf(h.def);
  ctx.fillStyle = 'rgba(13,20,30,0.9)';
  ctx.fillRect(x + 18, y + 36, 130, 132);
  if (md) {
    const f = rpgFrame(md, 'idle', mmo.t);
    const k = md.size || 1, fw = f.w * k, fh = f.h * k;
    const sc = Math.min(1, 118 / fw, 122 / fh);
    ctx.drawImage(f.normal, Math.round(x + 18 + 65 - fw * sc / 2), Math.round(y + 40 + (122 - fh * sc)),
      Math.round(fw * sc), Math.round(fh * sc));
  }
  text(h.def.name, x + 83, y + 172, 12, '#ffe66a', 'center');
  text('УРОВЕНЬ ' + h.level, x + 83, y + 188, 10, '#dfe9f2', 'center');
  text('ОПЫТ ' + Math.floor(h.xp) + ' / ' + h.xpNext, x + 83, y + 204, 8, '#9fb3c8', 'center');
  drawBar(x + 28, y + 222, 110, 8, h.xp / (h.xpNext || 1), '#7fd4ff');
  text('ОЧКИ ХАРАКТЕРИСТИК: ' + h.points, x + 18, y + 244, 10, h.points ? '#8fe6a0' : '#55606c');
  text('(клик по «+» вложить очко)', x + 18, y + 260, 8, '#7f95ae');
  for (let i = 0; i < RPG_STATS.length; i++) {
    const s = RPG_STATS[i], sy = y + 42 + i * 44;
    text(s.name, x + 176, sy, 11, '#dfe9f2');
    text(String(h[s.id]), x + 292, sy, 13, '#ffe66a');
    text(s.desc, x + 176, sy + 16, 8, '#8fa2b6');
    if (h.points > 0) mmoBtn(x + 336, sy - 4, 28, 24, '+', 'spend', s.id, { size: 13 });
  }
  const px = x + 392, py = y + 42;
  const mit = Math.round((1 - 100 / (100 + st.armor * 3)) * 100);
  const lines = [
    'ФИЗ. УРОН: ' + st.phys.toFixed(1),
    'СИЛА МАГИИ: ' + st.mag.toFixed(1),
    'ЗДОРОВЬЕ: ' + Math.ceil(h.hp) + ' / ' + h.maxHp,
    'МАНА: ' + Math.floor(h.mp) + ' / ' + h.maxMp,
    'КРИТ: ' + Math.round(st.crit * 100) + '%',
    'СКОРОСТЬ АТАКИ: ' + Math.round(st.aspd * 100) + '%',
    'БРОНЯ: ' + st.armor + ' (урон −' + mit + '%)',
    'СКОРОСТЬ БЕГА: ' + st.speed.toFixed(2),
    'УБИТО МОНСТРОВ: ' + mmo.quest.kills
  ];
  for (let i = 0; i < lines.length; i++) text(lines[i], px, py + i * 19, 10, '#c8d4e2');
  const wIt = h.gear.weapon && ITEMS[h.gear.weapon];
  const aIt = h.gear.armor && ITEMS[h.gear.armor];
  text('ОРУЖИЕ: ' + (wIt ? wIt.name : '—'), px, py + 182, 9, wIt ? '#ffd24a' : '#55606c');
  text('БРОНЯ: ' + (aIt ? aIt.name : '—'), px, py + 198, 9, aIt ? '#ffd24a' : '#55606c');
  for (let i = 0; i < ABIL_SLOTS.length; i++) {
    const sk = mmoSkill(h, ABIL_SLOTS[i]);
    const own = h.skills[i];
    const nm = sk ? ('[' + ABIL_KEYS[ABIL_SLOTS[i]] + '] ' + sk.name + (own && own.rank > 1 ? ' ' + own.rank + ' ур.' : ''))
      : ('[' + ABIL_KEYS[ABIL_SLOTS[i]] + '] —');
    text(nm + (sk ? ' — ' + (sk.desc || '') : ''), x + 18, y + ph - 110 + i * 14, 8, sk ? '#7fd4ff' : '#55606c');
  }
  text('СИЛА → физ. урон · ЛОВКОСТЬ → крит и скорость атаки · ИНТЕЛЛЕКТ → магия и мана · ЖИВУЧЕСТЬ → здоровье и броня',
    x + 18, y + ph - 56, 8, '#8fa2b6');
  mmoBtn(x + pw - 140, y + ph - 34, 126, 26, 'ЗАКРЫТЬ (C)', 'closeMenu', null, { size: 10 });
}

// ---- Панель выбора умений (T): усилить изученное или выучить новое (каждые 3 уровня) ----
function mmoDrawPanelAbil() {
  mmoBackdrop(0.66);
  const w = 660, ph = 390, x = mmoPanelX(w), y = mmoPanelY(ph);
  mmoPanelBox(x, y, w, ph, 'УМЕНИЯ: ВЫБЕРИТЕ НОВОЕ ИЛИ УСИЛЬТЕ ИЗУЧЕННОЕ');
  const h = mmo.hero;
  if (!h) return;
  text('ВЫБОРОВ УМЕНИЙ: ' + h.abilPts + ' · каждые ' + (RPG_PROGRESS.abilEvery || 3) + ' уровня — новый выбор',
    x + 18, y + 34, 9, '#8fe6a0');
  const ch = abilChoices(h);
  if (!ch.length) text('ВСЕ УМЕНИЯ ИЗУЧЕНЫ И УСИЛЕНЫ ДО МАКСИМУМА', x + w / 2, y + 190, 12, '#9fb3c8', 'center');
  for (let i = 0; i < ch.length; i++) {
    const c = ch[i];
    const bx = x + 16 + (i % 2) * 322, by = y + 54 + Math.floor(i / 2) * 124;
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
    if (h.abilPts > 0) mmoUiHot(bx, by, bw, bh, 'pickAbil', { id: c.id, up: c.kind === 'up' });
    mmoBtn(bx + bw - 98, by + bh - 28, 90, 22, 'ВЫБРАТЬ', 'pickAbil', { id: c.id, up: c.kind === 'up' },
      { dis: !(h.abilPts > 0), size: 8 });
  }
  text('Тап по карточке, «ВЫБРАТЬ» или клавиши 1–4 · T — закрыть', x + 18, y + ph - 26, 8, '#7f95ae');
  mmoBtn(x + w - 140, y + ph - 32, 126, 24, 'ЗАКРЫТЬ (T)', 'closeMenu', null, { size: 10 });
}

// ---- Кузница (V): 18 рецептов (3 тира × 6) — тратит золото и материалы кошелька, крафт считает шард ----
function mmoLootCan(rec) {
  if (mmo.loot.gold < rec.gold) return false;
  for (const k in rec.mats) if ((mmo.loot.mats[k] || 0) < rec.mats[k]) return false;
  return true;
}
function mmoDrawPanelCraft() {
  mmoBackdrop(0.6);
  const w = 660, h = 414, x = mmoPanelX(w), y = mmoPanelY(h);
  mmoPanelBox(x, y, w, h, 'КУЗНИЦА: ДОСПЕХИ И ОРУЖИЕ (3 ТИРА)');
  const hh = mmo.hero;
  text('ЗОЛОТО: ' + mmo.loot.gold, x + 18, y + 32, 11, '#ffd24a');
  let mx = x + 150;
  for (const k in MATERIALS) {
    text(MATERIALS[k].name + ': ' + (mmo.loot.mats[k] || 0), mx, y + 34, 9, MATERIALS[k].col);
    mx += 100;
  }
  const bw = 204, bh = 45;
  for (let i = 0; i < RECIPES.length; i++) {
    const r = RECIPES[i], it = ITEMS[r.item];
    const col = i % 3, row = Math.floor(i / 3);
    const bx = x + 12 + col * (bw + 8), by = y + 54 + row * 51;
    const mine = !it.cls || (hh && it.cls === hh.cls);
    const ready = mine && mmoLootCan(r);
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
    for (const k in r.mats) cost += ' ' + MATERIALS[k].name.slice(0, 3) + r.mats[k] + '(' + (mmo.loot.mats[k] || 0) + ')';
    text(cost, bx + 6, by + 27, 7, ready ? '#8fe6a0' : '#7f95ae');
    if (owned) text('НАДЕТО', bx + 146, by + 12, 8, '#8fe6a0');
    else if (!mine) text('НЕ ВАШ КЛАСС', bx + 130, by + 12, 7, '#ff8a6a');
    else mmoBtn(bx + 140, by + 8, 60, 20, 'СОЗДАТЬ', 'craft', i, { dis: !ready, size: 8 });
  }
  mmoBtn(x + w - 140, y + h - 32, 126, 24, 'ЗАКРЫТЬ (V)', 'closeMenu', null, { size: 10 });
}

// ---- Журнал квестов (J) ----
function mmoDrawPanelQuests() {
  mmoBackdrop(0.6);
  const w = 540, h = 336, x = mmoPanelX(w), y = mmoPanelY(h);
  mmoPanelBox(x, y, w, h, 'ЖУРНАЛ КВЕСТОВ');
  for (let i = 0; i < QUESTS.length; i++) {
    const q = QUESTS[i], done = i < mmo.quest.idx, cur = i === mmo.quest.idx;
    const yy = y + 32 + i * 64;
    ctx.fillStyle = cur ? 'rgba(30,44,58,0.9)' : 'rgba(14,20,28,0.9)';
    ctx.fillRect(x + 16, yy, w - 32, 58);
    ctx.strokeStyle = done ? '#4a7a5a' : (cur ? '#ffd24a' : '#243140');
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 17, yy + 1, w - 34, 56);
    text((done ? '✓ ' : cur ? '▶ ' : '· ') + q.title, x + 26, yy + 5, 10, done ? '#8fe6a0' : (cur ? '#ffe66a' : '#7f95ae'));
    text(q.desc, x + 26, yy + 19, 8, '#c8d4e2');
    const cur2 = done ? q.n : (cur ? Math.min(mmo.quest.kills, q.n) : 0);
    text('ПРОГРЕСС: ' + cur2 + ' / ' + q.n + '   НАГРАДА: опыт ' + q.reward.xp + ' · золото ' + q.reward.gold,
      x + 26, yy + 36, 8, done ? '#8fe6a0' : '#9fb3c8');
  }
  mmoBtn(x + w - 140, y + h - 32, 126, 24, 'ЗАКРЫТЬ (J)', 'closeMenu', null, { size: 10 });
}

// ---- Меню (Esc): пауза, мышь (ЛКМ/ПКМ), звук и полный экран — двумя кнопками в ряд ----
function mmoDrawPanelPause() {
  mmoBackdrop(0.66);
  const host = (typeof mmoHostOn === 'function') && mmoHostOn();   // ПК, где развёрнут шард: пульт, команда запуска, редактор
  const w = 300, h = host ? 444 : 414, x = mmoPanelX(w), y = mmoPanelY(h);
  mmoPanelBox(x, y, w, h, 'МЕНЮ');
  mmoBtn(x + 36, y + 34, w - 72, 32, 'ПРОДОЛЖИТЬ', 'closeMenu');
  mmoBtn(x + 36, y + 70, w - 72, 26, 'ХАРАКТЕРИСТИКИ (C)', 'openChar', null, { size: 9 });
  mmoBtn(x + 36, y + 100, w - 72, 26, 'УМЕНИЯ (T)', 'openAbil', null, { size: 9 });
  mmoBtn(x + 36, y + 130, w - 72, 26, 'КУЗНИЦА (V)', 'openCraft', null, { size: 9 });
  mmoBtn(x + 36, y + 160, w - 72, 26, 'КВЕСТЫ (J)', 'openQuests', null, { size: 9 });
  mmoBtn(x + 36, y + 190, w - 72, 26, 'МЫШЬ: ЛКМ / ПКМ', 'openMouse', null, { size: 9 });
  const muted = AudioCore.isMuted(), fsOn = mmoFullscreenOn();
  mmoBtn(x + 36, y + 220, 108, 26, muted ? 'ЗВУК: ВЫКЛ' : 'ЗВУК: ВКЛ', 'sndToggle', null, { size: 8, sel: !muted });
  mmoBtn(x + 156, y + 220, 108, 26, fsOn ? 'ОБЫЧНЫЙ ЭКРАН' : 'НА ВЕСЬ ЭКРАН', 'fsToggle', null, { size: 8, sel: fsOn });
  // Серверные кнопки — ТОЛЬКО на ПК-хосте: «СЕРВЕР» (серверное окно-пульт, server/agent.js), «КОПИРОВАТЬ КОМАНДУ ЗАПУСКА»
  // (node server/server.js в буфер), «ОКНО С ШАРДА» (прямое окно без пинга, когда игра не в нём), «РЕДАКТОР» (при живом dev-API)
  let by = 251;
  if (host) {
    mmoBtn(x + 36, y + by, w - 72, 26, '🖥 СЕРВЕР (ПУЛЬТ)', 'srvWin', null, { size: 9 });
    by += 30;
    mmoBtn(x + 36, y + by, w - 72, 26, '⧉ КОПИРОВАТЬ КОМАНДУ ЗАПУСКА', 'copyStart', null, { size: 8 });
    by += 30;
    if (!(typeof mmoDirectOn === 'function' && mmoDirectOn())) {
      mmoBtn(x + 36, y + by, w - 72, 26, '⚡ ОКНО С ШАРДА (БЕЗ ПИНГА)', 'directWin', null, { size: 9 });
      by += 30;
    }
  }
  const devOk = host && (typeof mmodev !== 'undefined') && mmodev.avail && mmodev.tokenOk;
  if (devOk) { mmoBtn(x + 36, y + by, w - 72, 26, '⚒ РЕДАКТОР (DEV)', 'devEditor', null, { size: 9 }); by += 30; }
  mmoBtn(x + 36, y + by, w - 72, 26, 'К ВЫБОРУ ГЕРОЯ (выход)', 'backLobby', null, { size: 9 });
  text('Онлайн-мир не встаёт на паузу — стоит только ваш герой', x + w / 2, y + h - 40, 7, '#7f95ae', 'center');
  text('Карта: ' + ((MMO_MAPS[mmo.mapName] || {}).name || '—') + ' · шард ' + (mmo.srvVer || '—'), x + w / 2, y + h - 24, 8, '#7f95ae', 'center');
}
// Что делают кнопки мыши в бою (как в «Ролевой»): ЛКМ и ПКМ назначаются на автоатаку или умение (Q/E/R)
function mmoDrawPanelMouse() {
  mmoBackdrop(0.66);
  const w = 440, h = 284, x = mmoPanelX(w), y = mmoPanelY(h);
  mmoPanelBox(x, y, w, h, 'МЫШЬ: ЛКМ И ПКМ В БОЮ');
  text('Кнопке можно назначить автоатаку или умение героя (Q/E/R).', x + w / 2, y + 32, 8, '#9fb3c8', 'center');
  text('Ходьба — WASD/стрелки или джойстик; клик по врагу — взять целью и бить его.', x + w / 2, y + 46, 8, '#9fb3c8', 'center');
  const hero = mmo.hero;
  const rows = [['lmb', 'ЛКМ'], ['rmb', 'ПКМ']];
  for (let i = 0; i < rows.length; i++) {
    const key = rows[i][0], yy = y + 76 + i * 60;
    const id = mmo.mouseBind[key] || 'basic';
    text(rows[i][1], x + 54, yy + 8, 14, '#ffe66a', 'center');
    mmoBtn(x + 92, yy, 30, 28, '◀', 'bindCycle', { key: key, d: -1 }, { size: 11 });
    text(MMO_BIND_NAME[id] || id, x + 235, yy + 7, 13, '#dfe9f2', 'center');
    mmoBtn(x + 318, yy, 30, 28, '▶', 'bindCycle', { key: key, d: 1 }, { size: 11 });
    let sub = 'клик по врагу', col = '#7f95ae';
    if (id !== 'basic') {
      const sk = hero ? mmoSkill(hero, id) : null;
      if (sk) sub = sk.name + ' — каст в сторону курсора, по КД';
      else { sub = 'умение не изучено (слот ' + id.toUpperCase() + ' пуст)'; col = '#c07060'; }
    }
    text(sub, x + 235, yy + 34, 8, col, 'center');
  }
  mmoBtn(x + w - 150, y + h - 36, 136, 26, 'ЗАКРЫТЬ', 'closeMenu', null, { size: 10 });
}
// Отрисовка открытой панели поверх боя
function mmoDrawMenus() {
  if (mmo.menu === 'char') mmoDrawPanelChar();
  else if (mmo.menu === 'abil') mmoDrawPanelAbil();
  else if (mmo.menu === 'craft') mmoDrawPanelCraft();
  else if (mmo.menu === 'quests') mmoDrawPanelQuests();
  else if (mmo.menu === 'pause') mmoDrawPanelPause();
  else if (mmo.menu === 'mouse') mmoDrawPanelMouse();
  if (mmo.msgT > 0 && mmo.msg) {                 // сообщение поверх панели (например «команда скопирована»)
    ctx.fillStyle = 'rgba(8,14,22,0.82)';
    const tw = Math.min(RW - 80, mmo.msg.length * 7 + 24);
    ctx.fillRect(RW / 2 - tw / 2, 4, tw, 18);
    text(mmo.msg, RW / 2, 7, 10, '#ffe66a', 'center');
  }
}
// Действия кнопок и горячих клавиш панелей (единая точка)
function mmoUiAct(b) {
  if (!b) return;
  const a = b.act, d = b.data;
  rsfx.ui();
  if (a === 'closeMenu') { mmo.menu = ''; return; }
  if (a === 'openChar') { mmo.menu = 'char'; return; }
  if (a === 'openAbil') { mmo.menu = 'abil'; return; }
  if (a === 'openCraft') { mmo.menu = 'craft'; return; }
  if (a === 'openQuests') { mmo.menu = 'quests'; return; }
  if (a === 'openMouse') { mmo.menu = 'mouse'; return; }
  if (a === 'backLobby') { mmoLobbyOpen(''); return; }
  if (a === 'devEditor') { mmo.menu = ''; if (typeof mmoDevEnter === 'function') mmoDevEnter(); return; }   // только ПК-хост (гейт в mmoDevEnter)
  if (a === 'srvWin') { if (typeof mmoHostOn === 'function' && !mmoHostOn()) return; if (typeof mmoSrvOpen === 'function') mmoSrvOpen(); return; }   // серверное окно-пульт шарда
  if (a === 'copyStart') {                              // команда запуска шарда в буфер обмена (только ПК-хост)
    if (typeof mmoSrvCopy === 'function' && mmoSrvCopy() && typeof mmoSay === 'function') mmoSay('команда скопирована: ' + MMO_START_CMD, 2.4);
    return;
  }
  if (a === 'directWin') { if (typeof mmoHostOn === 'function' && !mmoHostOn()) return; mmo.menu = ''; if (typeof mmoDirectGo === 'function') mmoDirectGo(); return; }   // окно игры прямо с шарда (0 мс)
  if (a === 'spend') {                                   // очко характеристики (номер в RPG_STATS)
    let ix = -1;
    for (let i = 0; i < RPG_STATS.length; i++) if (RPG_STATS[i].id === d) ix = i;
    if (ix >= 0) mmoSpend(ix);
    return;
  }
  if (a === 'craft') { mmoCraft(d | 0); return; }
  if (a === 'pickAbil') { mmoPickAbil(d.id, d.up); return; }
  if (a === 'bindCycle') { mmoBindCycle(d.key, d.d); return; }
  if (a === 'fsToggle') { mmoFsToggle(); return; }
  if (a === 'sndToggle') { AudioCore.toggle(); return; }
}

// ---- Сенсорные контролы (логический экран RW×RH, поверх HUD; только в бою и без панелей) — как в «Ролевой» ----
function mmoDrawTouchStick(base, vec, col, label, active, labelBelow) {
  ctx.globalAlpha = 0.8;
  ctx.fillStyle = 'rgba(10,16,24,0.34)';
  ctx.beginPath(); ctx.arc(base.x, base.y, base.r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = col; ctx.globalAlpha = active ? 0.85 : 0.45;
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(base.x, base.y, base.r, 0, Math.PI * 2); ctx.stroke();
  ctx.globalAlpha = 0.35;
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2;
    ctx.beginPath();
    ctx.moveTo(base.x + Math.cos(a) * (base.r - 10), base.y + Math.sin(a) * (base.r - 10));
    ctx.lineTo(base.x + Math.cos(a) * (base.r - 1), base.y + Math.sin(a) * (base.r - 1));
    ctx.stroke();
  }
  const kx = base.x + vec.x * base.r * 0.55, ky = base.y + vec.y * base.r * 0.55;
  ctx.globalAlpha = active ? 0.85 : 0.55;
  ctx.fillStyle = col;
  ctx.beginPath(); ctx.arc(kx, ky, base.r * 0.38, 0, Math.PI * 2); ctx.fill();
  ctx.globalAlpha = 0.9;
  ctx.fillStyle = 'rgba(10,16,24,0.6)';
  ctx.beginPath(); ctx.arc(kx, ky, base.r * 0.16, 0, Math.PI * 2); ctx.fill();
  ctx.globalAlpha = 1;
  text(label, base.x, labelBelow ? base.y + base.r + 4 : base.y - base.r - 15, 9, '#9fb3c8', 'center');
}
function mmoDrawTouchUI() {
  if (!mmo.touch.on || mmo.menu || mmo.phase !== 'play' || !mmo.self.ready) return;
  const t = mmo.touch, h = mmo.hero;
  mmoDrawTouchStick(MMO_TOUCH.mv, t.mv, '#8fb8e8', 'БЕГ', t.mv.x !== 0 || t.mv.y !== 0, true);
  mmoDrawTouchStick(MMO_TOUCH.aim, t.aim, '#ffd24a', 'ПРИЦЕЛ / АТАКА', t.aimActive || t.atk);
  for (let i = 0; i < MMO_TOUCH.btns.length; i++) {
    const b = MMO_TOUCH.btns[i], down = mmoTouchBtnState(b.id);
    const isAb = b.id === 'q' || b.id === 'e' || b.id === 'r';
    ctx.fillStyle = down ? 'rgba(64,92,124,0.88)' : 'rgba(13,20,30,0.68)';
    ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fill();
    let sc = '#3a4e63';
    if (isAb) {
      const s = h ? mmoSkill(h, b.id) : null;
      const cd = h && h.cd ? (h.cd[b.id] || 0) : 0;
      sc = !s ? '#2a3440' : (cd > 0 ? '#3a4a5c' : (s.mp && h.mp < s.mp ? '#6a3a3a' : '#7fa8d8'));
    } else if (down) sc = '#ffe66a';
    ctx.strokeStyle = sc; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.stroke();
    if (isAb && h && h.cd && h.cd[b.id] > 0) {
      ctx.fillStyle = 'rgba(6,10,14,0.55)';
      ctx.beginPath(); ctx.arc(b.x, b.y, b.r - 2, 0, Math.PI * 2); ctx.fill();
      text(h.cd[b.id].toFixed(1), b.x, b.y - 6, 10, '#ffe66a', 'center');
    } else {
      text(b.label, b.x, b.y - 6, b.label.length > 1 ? 10 : 12, down ? '#ffe66a' : '#dfe9f2', 'center');
    }
  }
}
