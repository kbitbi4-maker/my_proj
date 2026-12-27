/* ===================== ИНТЕРФЕЙС ===================== */

/* ===================== ИНТЕРФЕЙС ===================== */
function hpColor(r) { return r > 0.5 ? '#4fd457' : r > 0.25 ? '#e8c341' : '#e05252'; }

function drawHud() {
  if (game.state === 'title' || game.state === 'net') return;
  const p = player;
  const ratio = clamp(p.hp / p.maxHp, 0, 1);
  ctx.drawImage(SPR.heart.normal, 16, 12);
  drawBar(52, 16, 164, 16, ratio, hpColor(ratio));
  text(Math.ceil(p.hp) + '/' + p.maxHp, 226, 17, 13, '#e6eef8');
  // напарник (полоса HP внизу) и пинг — в сетевой игре
  if (net.coop) {
    const pm = netPartner();
    if (pm) {
      const r2 = clamp(pm.hp / (pm.maxHp || 1), 0, 1);
      drawBar(W / 2 - 100, H - 22, 150, 8, r2, '#6fd3ff');
      if (pm.down) text('ВОЗРОЖДЕНИЕ ' + Math.max(0, Math.ceil(pm.downT || 0)) + ' С', W / 2 + 58, H - 23, 10, '#ffb3a8', 'left');
      else text('НАПАРНИК', W / 2 + 58, H - 22, 10, '#9fd4ff', 'left');
    }
    if (p.down) text('ВЫ ПАЛИ · ВОЗРОЖДЕНИЕ ' + Math.max(0, Math.ceil(p.downT || 0)) + ' С — ПРОДЕРЖИТЕСЬ С НАПАРНИКОМ',
      W / 2, 96, 13, '#ffd85a', 'center');
    text(net.bot ? 'БОТ' : 'PING ' + net.rtt + ' МС', W - 12, H - 14, 11, '#7f95ae', 'right');
  }

  // пипсы комбо укусов (1-2-3): заполняются по мере серии
  const comboCols = ['#7dfb8a', '#ffd85a', '#ff7a5a'];
  for (let i = 0; i < COMBO_MAX; i++) {
    const on = i < p.combo;
    const cxp = 226 + i * 18, cyp = 40;
    ctx.fillStyle = '#08101a';
    ctx.fillRect(cxp - 2, cyp - 2, 14, 14);
    ctx.fillStyle = on ? comboCols[i] : '#22303f';
    ctx.fillRect(cxp, cyp, 10, 10);
    if (on) { ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fillRect(cxp, cyp, 10, 2); }
  }
  // заряды дэша (3 шт.)
  for (let i = 0; i < DASH_CHARGES; i++) {
    const on = i < p.dashCharges;
    const dxp = 226 + i * 18, dyp = 58;
    ctx.fillStyle = '#08101a';
    ctx.fillRect(dxp - 2, dyp - 2, 14, 14);
    ctx.fillStyle = on ? '#7dfbff' : '#22303f';
    ctx.fillRect(dxp, dyp, 10, 10);
    if (on) { ctx.fillStyle = 'rgba(255,255,255,0.4)'; ctx.fillRect(dxp, dyp, 10, 2); }
  }

  const lv = LEVELS[game.level];
  text('УР. ' + (game.level + 1) + ' — ' + lv.name.toUpperCase(), W / 2, 15, 13, '#eaf3ff', 'center');

  // собранные перки (маленькие иконки под полосой HP)
  let pi = 0;
  for (let i = 0; i < PERKS.length; i++) {
    const cnt = player.perkCounts[PERKS[i].id] || 0;
    if (!cnt) continue;
    const mini = SPR.mini[PERKS[i].id];
    const mx = 52 + pi * 30, my = 42;
    ctx.drawImage(mini.normal, mx, my);
    if (cnt > 1) text('x' + cnt, mx + 21, my + 3, 12, '#e6eef8', 'left');
    pi++;
  }

  const need = killsNeeded();                  // растёт вместе с ДПС игрока (см. dpsScale)
  const px0 = W - 22 - Math.min(need, 12) * 14;
  text('МОНСТРЫ ' + game.kills + '/' + need, px0 - 8, 17, 12, '#b9cadd', 'right');
  if (need <= 12) {
    for (let i = 0; i < need; i++) {
      const on = i < game.kills;
      ctx.fillStyle = on ? '#ffd85a' : '#2b3a4d';
      ctx.fillRect(px0 + i * 14, 15, 10, 13);
      if (on) { ctx.fillStyle = '#fff3b0'; ctx.fillRect(px0 + i * 14, 15, 10, 2); }
    }
  } else {
    drawBar(px0, 15, 160, 13, game.kills / need, '#ffd85a');   // убийств много — полоса вместо пипсов
  }

  const b = game.boss;
  if (b && !b.dying) {
    text(b.def.name, W / 2, 44, 16, '#ffd7d7', 'center');
    drawBar(W / 2 - 180, 66, 360, 16, clamp(b.hp / b.maxHp, 0, 1), '#e04a4a');
    // засечки фаз (60% и 30%): между ними босс меняет поведение
    for (let i = 0; i < 2; i++) {
      const fx = Math.round(W / 2 - 180 + 360 * (i === 0 ? 0.6 : 0.3));
      ctx.fillStyle = '#08101a';
      ctx.fillRect(fx - 3, 62, 6, 24);
      ctx.fillStyle = '#ffd85a';
      ctx.fillRect(fx - 1, 66, 2, 16);
    }
    text('ФАЗА ' + b.phase, W / 2 - 194, 68, 12, '#ffb3b3', 'right');
    if (b.invuln && b.state === 'super') text('НЕУЯЗВИМ!', W / 2 + 194, 68, 12, '#9fd4ff', 'left');
    else if ((b.state === 'rest' || b.state === 'crash' || b.vuln > 0) && Math.floor(game.t * 6) % 2 === 0) text('СЛАБОЕ МЕСТО!', W / 2 + 194, 68, 12, '#ffe66a', 'left');
    else if (b.state === 'super' && game.superAtk && !game.superAtk.done) text('СУПЕР!', W / 2 + 194, 68, 12, '#ff9a6a', 'left');
  }

  if (game.banner) {
    const bn = game.banner;
    const k = bn.t / bn.dur;
    const a = k < 0.15 ? k / 0.15 : k > 0.8 ? (1 - k) / 0.2 : 1;
    ctx.globalAlpha = clamp(a, 0, 1);
    text(bn.text, W / 2, bn.boss ? 126 : 130, bn.boss ? 48 : 34, bn.boss ? '#ff7a5a' : '#ffe66a', 'center');
    text(bn.sub, W / 2, bn.boss ? 188 : 174, 17, '#e8f1fb', 'center');
    ctx.globalAlpha = 1;
  }

  // шестерёнка справа сверху — пауза и смена сложности
  if (game.state === 'play' || game.state === 'pause') {
    ctx.fillStyle = '#08101a';
    ctx.fillRect(GEAR.x - 4, GEAR.y - 4, GEAR.w + 8, GEAR.h + 8);
    ctx.fillStyle = '#22303f';
    ctx.fillRect(GEAR.x, GEAR.y, GEAR.w, GEAR.h);
    ctx.fillStyle = '#e6eef8';
    ctx.fillRect(GEAR.x + 12, GEAR.y + 6, 8, 20);
    ctx.fillRect(GEAR.x + 6, GEAR.y + 12, 20, 8);
    ctx.fillStyle = '#08101a';
    ctx.fillRect(GEAR.x + 13, GEAR.y + 13, 6, 6);
    text(DIFFS[game.diff].name, GEAR.x - 8, GEAR.y + 10, 12, '#9fb4cd', 'right');
  }
  drawBotBtn();
}

// Кнопка «БОТ» (справа под шестерёнкой, клавиша B в бою): включает/выключает автопилот героя
function drawBotBtn() {
  if (game.state !== 'play') return;
  const b = BOT_BTN, on = autoBot.on;
  ctx.fillStyle = '#08101a';
  ctx.fillRect(b.x - 4, b.y - 4, b.w + 8, b.h + 8);
  ctx.fillStyle = on ? '#1f4a2a' : '#22303f';
  ctx.fillRect(b.x, b.y, b.w, b.h);
  ctx.fillStyle = on ? '#7dfb8a' : '#7f95ae';
  ctx.fillRect(b.x, b.y, b.w, 4);
  ctx.fillRect(b.x, b.y + b.h - 4, b.w, 4);
  ctx.fillRect(b.x, b.y, 4, b.h);
  ctx.fillRect(b.x + b.w - 4, b.y, 4, b.h);
  text(on ? 'БОТ: ВКЛ' : 'БОТ', b.x + b.w / 2, b.y + 6, 12, on ? '#7dfb8a' : '#cfe0f0', 'center');
}

let screenRects = [], dmgRects = [], helpRects = [], touchRects = [], balOpenRects = [], balRects = [], balBtnRects = [];
let biomeOpenRects = [], biomeRects = [], pauseActRects = [];
let fsWarn = false;                    // true — в этом браузере нет полноэкранного API (подсказка в паузе)
let balOpen = false, balSel = 0, balTop = 0, balMsg = '';
let biomesOpen = false, biomesSel = 0, biomesWorld = -1;   // меню БИОМЫ: -1 — список локаций, >=0 — монстры локации
const SCREEN_MODES = ['СВОБОДНО', 'ГОРИЗОНТ', 'ВЕРТИКАЛЬ'];
const TOUCH_MODES = ['АВТО', 'ВКЛ', 'ВЫКЛ'];
function drawSlider(x, y, w, h, label, parts, val, rects) {
  text(label, x - 12, y + 5, 12, '#9fb4cd', 'right');
  const n = parts.length, sw = Math.round((w - (n - 1) * 6) / n);
  for (let i = 0; i < n; i++) {
    const bx = x + i * (sw + 6);
    rects.push({ x: bx, y: y, w: sw, h: h, i: i });
    const sel = i === val;
    ctx.fillStyle = sel ? '#22364c' : '#111a24';
    ctx.fillRect(bx, y, sw, h);
    ctx.fillStyle = sel ? '#ffe66a' : '#2f4761';
    ctx.fillRect(bx, y, sw, 3); ctx.fillRect(bx, y + h - 3, sw, 3);
    ctx.fillRect(bx, y, 3, h); ctx.fillRect(bx + sw - 3, y, 3, h);
    text(parts[i], bx + sw / 2, y + 7, 12, sel ? '#ffffff' : '#9fb4cd', 'center');
  }
}
// Список боссов для справки паузы (в порядке биомов)
function bossHelpList() {
  const list = [];
  for (let i = 0; i < WORLDS.length; i++) {
    const bd = BOSSES[WORLDS[i].boss];
    if (bd && bd.super && list.indexOf(bd) < 0) list.push(bd);
  }
  return list;
}
function helpNav(act) {
  const pages = Math.max(1, Math.ceil(bossHelpList().length / 5));
  if (act === 'prev') pauseHelp = Math.max(1, pauseHelp - 1);
  else if (act === 'next') pauseHelp = Math.min(pages, pauseHelp + 1);
  else if (act === 'back') pauseHelp = 0;
  else pauseHelp = 1;
  sfx.bite(1);
}
// Справка «БОССЫ»: у каждого босса — супер-атаки 2-й и 3-й фаз и как от них уклоняться
function drawBossHelp() {
  ctx.fillStyle = 'rgba(6,12,20,0.93)';
  ctx.fillRect(0, 0, W, H);
  text('БОССЫ: СУПЕР-АТАКИ', W / 2, 8, 24, '#ffe66a', 'center');
  text('Ф2 и Ф3 — супер-атаки: босс стоит и не бьёт; у ЖАБЫ в Ф2 он ещё и неуязвим.', W / 2, 40, 12, '#b8cbe0', 'center');
  text('Метеоры бьют на x6 от касания (спасает проход), волны/лучи/сгустки и прочее — на x4.', W / 2, 56, 12, '#b8cbe0', 'center');
  const list = bossHelpList();
  const per = 5, pages = Math.max(1, Math.ceil(list.length / per));
  const page = clamp(pauseHelp, 1, pages);
  const start = (page - 1) * per;
  for (let i = 0; i < per && start + i < list.length; i++) {
    const bd = list[start + i];
    const y = 82 + i * 58;
    text(bd.name, W / 2, y, 14, '#ffd85a', 'center');
    text('Ф2 ' + bd.super[0].name + ': ' + bd.super[0].tip, W / 2, y + 19, 11, '#cfdcea', 'center');
    text('Ф3 ' + bd.super[1].name + ': ' + bd.super[1].tip, W / 2, y + 33, 11, '#9fb4cd', 'center');
    ctx.fillStyle = '#22364c';
    ctx.fillRect(W / 2 - 340, y + 48, 680, 1);
  }
  helpRects = [];
  const nav = function (x, w, label, act, on) {
    helpRects.push({ x: x, y: 402, w: w, h: 36, act: act });
    ctx.fillStyle = on ? '#22364c' : '#111a24';
    ctx.fillRect(x, 402, w, 36);
    ctx.fillStyle = on ? '#ffe66a' : '#2f4761';
    ctx.fillRect(x, 402, w, 3); ctx.fillRect(x, 435, w, 3);
    ctx.fillRect(x, 402, 3, 36); ctx.fillRect(x + w - 3, 402, 3, 36);
    text(label, x + w / 2, 411, 14, on ? '#ffffff' : '#5f7590', 'center');
  };
  nav(150, 110, '←', 'prev', page > 1);
  nav(540, 110, '→', 'next', page < pages);
  nav(300, 200, 'НАЗАД', 'back', true);
  text('СТР. ' + page + ' / ' + pages, W / 2, 381, 12, '#7f95ae', 'center');
}
// Меню «БИОМЫ»: список всех локаций → монстры выбранной локации с краткими описаниями
function drawBiomes() {
  ctx.fillStyle = 'rgba(6,12,20,0.95)';
  ctx.fillRect(0, 0, W, H);
  biomeRects = [];
  const nav = function (x, w, label, act) {
    biomeRects.push({ x: x, y: 402, w: w, h: 36, act: act });
    ctx.fillStyle = '#14202e';
    ctx.fillRect(x, 402, w, 36);
    ctx.fillStyle = '#ffd85a';
    ctx.fillRect(x, 402, w, 3); ctx.fillRect(x, 435, w, 3);
    ctx.fillRect(x, 402, 3, 36); ctx.fillRect(x + w - 3, 402, 3, 36);
    text(label, x + w / 2, 411, 14, '#ffffff', 'center');
  };
  if (biomesWorld < 0) {                              // список локаций (2 колонки)
    text('БИОМЫ', W / 2, 10, 26, '#ffe66a', 'center');
    text('Выбери локацию — покажу её монстров и босса', W / 2, 44, 12, '#9fb4cd', 'center');
    for (let i = 0; i < WORLDS.length; i++) {
      const col = i % 2, row = Math.floor(i / 2);
      const x = 30 + col * 372, y = 64 + row * 58;
      const sel = i === biomesSel;
      const wd = WORLDS[i], bd = BOSSES[wd.boss];
      ctx.fillStyle = sel ? '#22364c' : '#111a24';
      ctx.fillRect(x, y, 362, 50);
      ctx.fillStyle = sel ? '#ffe66a' : '#2f4761';
      ctx.fillRect(x, y, 4, 50); ctx.fillRect(x + 358, y, 4, 50);
      text(wd.name, x + 14, y + 8, 14, sel ? '#ffffff' : '#cfdcea', 'left');
      text('БОСС: ' + (bd ? bd.name : '—'), x + 14, y + 28, 11, '#9fb4cd', 'left');
      biomeRects.push({ x: x, y: y, w: 362, h: 50, act: 'world', i: i });
    }
    text('↑↓ выбор · Пробел/клик — открыть · Esc — назад', W / 2, 381, 11, '#7f95ae', 'center');
    nav(300, 200, 'НАЗАД', 'close');
  } else {                                            // монстры выбранной локации
    const wd = WORLDS[biomesWorld] || WORLDS[0];
    const bd = BOSSES[wd.boss];
    text(wd.name.toUpperCase(), W / 2, 10, 24, '#ffe66a', 'center');
    text('БОСС ЛОКАЦИИ: ' + (bd ? bd.name : '—'), W / 2, 44, 12, '#ffb3b3', 'center');
    const ids = wd.pool.filter(function (v, k, a) { return a.indexOf(v) === k; });
    for (let i = 0; i < ids.length; i++) {
      const t = ENEMY_TYPES[ids[i]];
      const y = 72 + i * 82;
      ctx.fillStyle = '#111a24';
      ctx.fillRect(60, y, 680, 70);
      ctx.fillStyle = '#2f4761';
      ctx.fillRect(60, y, 4, 70); ctx.fillRect(736, y, 4, 70);
      text(t.name, 80, y + 10, 16, '#ffd85a', 'left');
      text(t.desc || '', 80, y + 38, 12, '#cfdcea', 'left');
    }
    text('Опасность локации: ' + (wd.hazard ? wd.hazard.name : '—'), W / 2, 330, 12, '#9fb4cd', 'center');
    text('Esc — к списку локаций', W / 2, 381, 11, '#7f95ae', 'center');
    nav(300, 200, 'К СПИСКУ', 'back');
  }
}
// Меню БАЛАНС: правка характеристик монстров/боссов и коэффициентов атак.
// В буфер копируются ТОЛЬКО изменённые (относительно базы) параметры — их и правим в исходнике.
function balAdjust(dir) {
  const r = BAL_ROWS[balSel];
  if (!r) return;
  balSet(r.key, Math.max(r.min, balGet(r.key) + dir * r.step));
  balMsg = '';
  sfx.bite(1);
}
function balCopy() {
  const n = balChanged().length;
  copyText(balClipText());
  balMsg = 'СКОПИРОВАНО В БУФЕР · ИЗМЕНЁННЫХ ПАРАМЕТРОВ: ' + n;
  sfx.perk();
}
function drawBalance() {
  ctx.fillStyle = 'rgba(6,12,20,0.95)';
  ctx.fillRect(0, 0, W, H);
  text('БАЛАНС', W / 2, 10, 26, '#ffe66a', 'center');
  const df = DIFFS[game.diff];
  text('СЛОЖНОСТЬ ' + df.name + ': HP врагов x' + df.hp.toFixed(2) + ' · урон x' + df.dmg.toFixed(2) + ' · спавн x' + df.spawn.toFixed(2), W / 2, 44, 12, '#9fb4cd', 'center');
  const per = 10, total = BAL_ROWS.length;
  if (balSel < 0) balSel = 0;
  if (balSel >= total) balSel = total - 1;
  if (balSel < balTop) balTop = balSel;
  if (balSel >= balTop + per) balTop = balSel - per + 1;
  balRects = [];
  for (let i = 0; i < per; i++) {
    const idx = balTop + i;
    if (idx >= total) break;
    const r = BAL_ROWS[idx];
    const y = 66 + i * 30;
    const sel = idx === balSel;
    const val = balGet(r.key), base = balBase(r.key), chg = val !== base;
    ctx.fillStyle = sel ? '#22364c' : '#111a24';
    ctx.fillRect(24, y, 516, 26);
    ctx.fillStyle = sel ? '#ffe66a' : '#2f4761';
    ctx.fillRect(24, y, 4, 26); ctx.fillRect(536, y, 4, 26);
    text(r.label, 36, y + 6, 13, chg ? '#ffe66a' : (sel ? '#ffffff' : '#cfdcea'), 'left');
    text(String(val) + (chg ? ' (база ' + base + ')' : ''), 528, y + 6, 13, chg ? '#ffe66a' : '#9fb4cd', 'right');
    const pb = function (bx, glyph) {
      ctx.fillStyle = sel ? '#1b2c3e' : '#14202e';
      ctx.fillRect(bx, y, 52, 26);
      ctx.fillStyle = '#2f4761';
      ctx.fillRect(bx, y, 52, 3); ctx.fillRect(bx, y + 23, 52, 3);
      text(glyph, bx + 26, y + 6, 16, '#ffffff', 'center');
    };
    pb(548, '-'); pb(606, '+');
    balRects.push({ x: 548, y: y, w: 52, h: 26, act: 'dec', i: idx });
    balRects.push({ x: 606, y: y, w: 52, h: 26, act: 'inc', i: idx });
    balRects.push({ x: 24, y: y, w: 516, h: 26, act: 'sel', i: idx });
  }
  text((balTop + 1) + '–' + Math.min(total, balTop + per) + ' из ' + total + '   ·   ↑↓ выбор, ← → изменить (- / +), C — копировать, Esc — назад', W / 2, 376, 11, '#7f95ae', 'center');
  balBtnRects = [];
  const bb = function (bx, bw, label, act, sel) {
    balBtnRects.push({ x: bx, y: 396, w: bw, h: 34, act: act });
    ctx.fillStyle = sel ? '#22364c' : '#14202e';
    ctx.fillRect(bx, 396, bw, 34);
    ctx.fillStyle = sel ? '#ffe66a' : '#2f4761';
    ctx.fillRect(bx, 396, bw, 4); ctx.fillRect(bx, 426, bw, 4);
    ctx.fillRect(bx, 396, 4, 34); ctx.fillRect(bx + bw - 4, 396, 4, 34);
    text(label, bx + bw / 2, 406, 13, sel ? '#ffffff' : '#cfdcea', 'center');
  };
  bb(24, 240, 'КОПИРОВАТЬ ИЗМЕНЁННЫЕ', 'copy', true);
  bb(276, 170, 'СБРОСИТЬ ВСЁ', 'reset', false);
  bb(458, 130, 'НАЗАД', 'back', false);
  if (balMsg) text(balMsg, W / 2, 436, 12, '#7dfb8a', 'center');
  else text('Изменено: ' + balChanged().length + '   ·   правки применяются сразу (и к новым, и к живым врагам)', W / 2, 436, 11, '#5f7590', 'center');
}
function drawPause() {
  ctx.fillStyle = 'rgba(6,12,20,0.82)';
  ctx.fillRect(0, 0, W, H);
  if (pauseHelp > 0) { drawBossHelp(); return; }
  if (balOpen) { drawBalance(); return; }
  if (biomesOpen) { drawBiomes(); return; }
  helpRects = [];
  text('ПАУЗА', W / 2, 18, 30, '#ffe66a', 'center');
  text('СЛОЖНОСТЬ', W / 2, 60, 13, '#b8cbe0', 'center');
  const bw = 190, bh = 62, gap = 16;
  const total = DIFFS.length * bw + (DIFFS.length - 1) * gap;
  const x0 = (W - total) / 2, y0 = 80;
  diffRects = [];
  for (let i = 0; i < DIFFS.length; i++) {
    const x = Math.round(x0 + i * (bw + gap));
    const sel = i === game.diff;
    diffRects.push({ x: x, y: y0, w: bw, h: bh, i: i });
    ctx.fillStyle = sel ? '#22364c' : '#111a24';
    ctx.fillRect(x, y0, bw, bh);
    ctx.fillStyle = sel ? '#ffe66a' : '#2f4761';
    ctx.fillRect(x, y0, bw, 4); ctx.fillRect(x, y0 + bh - 4, bw, 4);
    ctx.fillRect(x, y0, 4, bh); ctx.fillRect(x + bw - 4, y0, 4, bh);
    text(DIFFS[i].name, x + bw / 2, y0 + 8, 16, sel ? '#ffffff' : '#cfdcea', 'center');
    text(DIFFS[i].desc, x + bw / 2, y0 + 32, 11, '#9fb4cd', 'center');
  }
  text('НАСТРОЙКИ', W / 2, 154, 13, '#b8cbe0', 'center');
  screenRects = [];
  drawSlider(238, 176, 380, 26, 'ЭКРАН', SCREEN_MODES, settings.screen, screenRects);
  dmgRects = [];
  drawSlider(238, 212, 380, 26, 'ЦИФРЫ УРОНА', ['ВЫКЛ', 'ВКЛ'], settings.dmgNumbers, dmgRects);
  touchRects = [];
  drawSlider(238, 248, 380, 26, 'КНОПКИ', TOUCH_MODES, settings.touchMode, touchRects);
  const rw = 122, rh = 44, bgap = 8, ry = 286, fsOn = !!fullscreenEl();
  const rx = Math.round((W - (rw * 6 + bgap * 5)) / 2);
  pauseRects = [{ x: rx, y: ry, w: rw, h: rh }];
  helpRects = [{ x: rx + rw + bgap, y: ry, w: rw, h: rh, act: 'open' }];
  biomeOpenRects = [{ x: rx + (rw + bgap) * 2, y: ry, w: rw, h: rh }];
  balOpenRects = [{ x: rx + (rw + bgap) * 3, y: ry, w: rw, h: rh }];
  pauseActRects = [
    { x: rx + (rw + bgap) * 4, y: ry, w: rw, h: rh, act: 'fs' },
    { x: rx + (rw + bgap) * 5, y: ry, w: rw, h: rh, act: 'exit' }
  ];
  const pbtn = function (bx, label, sel, bd, fg) {
    ctx.fillStyle = sel ? '#1b2c3e' : '#14202e';
    ctx.fillRect(bx, ry, rw, rh);
    ctx.fillStyle = sel ? '#ffe66a' : (bd || '#2f4761');
    ctx.fillRect(bx, ry, rw, 4); ctx.fillRect(bx, ry + rh - 4, rw, 4);
    ctx.fillRect(bx, ry, 4, rh); ctx.fillRect(bx + rw - 4, ry, 4, rh);
    text(label, bx + rw / 2, ry + 13, 13, sel ? '#ffffff' : (fg || '#cfdcea'), 'center');
  };
  pbtn(rx, 'ПРОДОЛЖИТЬ', true);
  pbtn(rx + rw + bgap, 'БОССЫ', false);
  pbtn(rx + (rw + bgap) * 2, 'БИОМЫ', false);
  pbtn(rx + (rw + bgap) * 3, 'БАЛАНС', false);
  pbtn(rx + (rw + bgap) * 4, fsOn ? 'ОКОННЫЙ ВИД' : 'ПОЛНЫЙ ЭКРАН', false, fsOn ? '#7dfb8a' : null, fsOn ? '#bfffc8' : null);
  pbtn(rx + (rw + bgap) * 5, 'ВЫХОД В МЕНЮ', false, '#a34a44', '#ffd6ce');
  text('Esc / P / ПРОБЕЛ — продолжить   ·   ← → — сложность   ·   БОССЫ — супер-атаки, БИОМЫ — монстры локаций, БАЛАНС — правка', W / 2, 346, 11, '#7f95ae', 'center');
  text('Дэш: Shift + ← / → (назад — отскок, вперёд — рывок), 3 заряда', W / 2, 366, 12, '#7f95ae', 'center');
  if (fsWarn) text('ПОЛНЫЙ ЭКРАН НЕДОСТУПЕН В ЭТОМ БРАУЗЕРЕ', W / 2, 386, 12, '#ffb3a8', 'center');
  else text('Сложность применяется сразу: и к новым, и к живым врагам', W / 2, 386, 12, '#5f7590', 'center');
}

function drawTitle() {
  ctx.fillStyle = 'rgba(6,12,20,0.42)';
  ctx.fillRect(0, 0, W, H);
  text('ДИНО: ТРИ МИРА', W / 2, 30, 40, '#ffe66a', 'center');
  text('ВЫБЕРИ ГЕРОЯ:   ← →   или тап по карточке', W / 2, 80, 14, '#cfe0f0', 'center');
  // карточки героев (дино / фиолетовая жаба)
  charRects = [];
  const cw = 244, chh = 146, gap = 24, n = CHARS.length;
  const x0 = Math.round((W - (n * cw + (n - 1) * gap)) / 2), y0 = 104;
  for (let i = 0; i < n; i++) {
    const ch = CHARS[i], sel = i === charSel;
    const x = x0 + i * (cw + gap);
    charRects.push({ x: x, y: y0, w: cw, h: chh, i: i });
    ctx.fillStyle = sel ? '#22364c' : '#111a24';
    ctx.fillRect(x, y0, cw, chh);
    ctx.fillStyle = sel ? '#ffe66a' : '#2f4761';
    ctx.fillRect(x, y0, cw, 4);
    ctx.fillRect(x, y0 + chh - 4, cw, 4);
    ctx.fillRect(x, y0, 4, chh);
    ctx.fillRect(x + cw - 4, y0, 4, chh);
    ctx.drawImage(SPR[ch.sprStand].normal, x + 14, y0 + 40);
    text(ch.name, x + 88, y0 + 14, 14, sel ? '#ffffff' : '#cfdcea', 'left');
    wrapText(ch.desc, x + 160, y0 + 40, 140, 13, 10, '#9fb4cd');
    if (sel) text('ВЫБРАН', x + 88, y0 + chh - 24, 11, '#ffe66a', 'left');
  }
  text('← → — идти   ·   Пробел — прыжок   ·   A — атака   ·   E — укус вверх (дино)   ·   Shift + ←/→ — дэш', W / 2, 262, 12, '#e6f0fb', 'center');
  text('Комбо из 3 атак!   Прыжок на монстра сверху — топтание.   ↓ + прыжок — спрыгнуть с настила.', W / 2, 280, 12, '#b8cbe0', 'center');
  text('Лужи, лаву, пропасти и зыбучие пески перепрыгивай — упал = проигрыш!', W / 2, 298, 12, '#ffb3a8', 'center');
  text('Убей 10 монстров — придёт босс. Победи и выбери перк (пул из 6).', W / 2, 316, 12, '#b8cbe0', 'center');
  if (Math.floor(game.t * 2) % 2 === 0) text('НАЖМИ ПРОБЕЛ / КОСНИСЬ ЭКРАНА — В БОЙ', W / 2, 340, 20, '#ffffff', 'center');
  text('10 биомов, уровни бесконечны. Выше ДПС — чаще монстры и больше убийств до босса', W / 2, 372, 12, '#8fd0ea', 'center');
  text('Шестерёнка справа сверху (или Esc) — пауза, сложность, настройки.', W / 2, 390, 12, '#8fd0ea', 'center');
  if (touchUI()) text('На телефоне: кнопки ◀ ▶ ▼ ⬆ (у дино — прыжок с укусом вверх), дэш и «атака» — внизу', W / 2, 408, 12, '#7f95ae', 'center');
  text('M — звук вкл/выкл', W / 2, touchUI() ? 424 : 408, 12, '#7f95ae', 'center');
  // кнопка сетевой игры (2 игрока по сети) — справа сверху, клавиша N
  net.titleRect = { x: W - 190, y: 12, w: 174, h: 28 };
  ctx.fillStyle = '#111a24'; ctx.fillRect(net.titleRect.x, net.titleRect.y, net.titleRect.w, net.titleRect.h);
  ctx.fillStyle = '#7dfb8a';
  ctx.fillRect(net.titleRect.x, net.titleRect.y, net.titleRect.w, 2);
  ctx.fillRect(net.titleRect.x, net.titleRect.y + net.titleRect.h - 2, net.titleRect.w, 2);
  text('СЕТЕВАЯ ИГРА · N', net.titleRect.x + net.titleRect.w / 2, net.titleRect.y + 7, 12, '#7dfb8a', 'center');
  if (game.netMsg) text(game.netMsg.text, W / 2, 60, 14, '#ff7a6a', 'center');
  text('ВЕРСИЯ ' + VERSION, W / 2, 436, 12, '#5f7590', 'center');
}

function drawPerk() {
  ctx.fillStyle = 'rgba(6,12,20,0.82)';
  ctx.fillRect(0, 0, W, H);
  text('ВЫБЕРИ ПЕРК', W / 2, 40, 30, '#ffe66a', 'center');
  const n = game.perkChoices.length || 1;
  const many = n > 4;                       // 6 перков — карточки уже, шрифт мельче
  const gap = many ? 10 : 14, ch = 212;
  const cw = Math.min(174, Math.floor((W - 60 - (n - 1) * gap) / n));
  const total = n * cw + (n - 1) * gap;
  const x0 = (W - total) / 2, y0 = 98;
  perkRects = [];
  for (let i = 0; i < game.perkChoices.length; i++) {
    const perk = game.perkChoices[i];
    const x = Math.round(x0 + i * (cw + gap));
    const sel = i === game.perkSel;
    perkRects.push({ x: x, y: y0, w: cw, h: ch, i: i });
    ctx.fillStyle = sel ? '#22364c' : '#111a24';
    ctx.fillRect(x, y0, cw, ch);
    ctx.fillStyle = sel ? '#ffe66a' : '#2f4761';
    ctx.fillRect(x, y0, cw, 4);
    ctx.fillRect(x, y0 + ch - 4, cw, 4);
    ctx.fillRect(x, y0, 4, ch);
    ctx.fillRect(x + cw - 4, y0, 4, ch);
    const ic = perk.icon;
    ctx.drawImage(ic.normal, Math.round(x + cw / 2 - ic.w / 2), y0 + (many ? 18 : 24));
    wrapText(perk.name, x + cw / 2, y0 + (many ? 66 : 78), cw - 14, many ? 15 : 18, many ? 12 : 15, sel ? '#ffffff' : '#cfdcea');
    wrapText(perk.desc, x + cw / 2, y0 + (many ? 104 : 110), cw - 14, many ? 15 : 16, many ? 11 : 13, '#9fb4cd');
    const cnt = player.perkCounts[perk.id] || 0;
    if (cnt > 0) text('ВЗЯТО ×' + cnt, x + cw / 2, y0 + ch - 26, 11, '#7f96ae', 'center');
  }
  text('← → — перк  ·  ↑ ↓ или клик — локация дальше  ·  ПРОБЕЛ / клик по перку — вперёд', W / 2, 320, 13, '#cfe0f0', 'center');
  perkWorldRects = [];
  if (!game.nextWorlds.length) return;
  // локация следующего уровня: «СЛУЧАЙНО» + 3 биома (не выбрал вручную — сработает случайная)
  text('КУДА ДАЛЬШЕ ПОСЛЕ БОССА:', W / 2, 340, 12, '#9fb4cd', 'center');
  const chips = [{ label: 'СЛУЧАЙНО' }];
  for (let i = 0; i < game.nextWorlds.length; i++) chips.push({ label: WORLDS[game.nextWorlds[i]].name });
  const cgap = 8, chh = 46, cy = 360;
  const cwid = Math.floor((W - 60 - (chips.length - 1) * cgap) / chips.length);
  const cx0 = (W - (chips.length * cwid + (chips.length - 1) * cgap)) / 2;
  for (let i = 0; i < chips.length; i++) {
    const x = Math.round(cx0 + i * (cwid + cgap)), sel = i === game.nextWorldSel;
    perkWorldRects.push({ x: x, y: cy, w: cwid, h: chh, i: i });
    ctx.fillStyle = sel ? '#22364c' : '#111a24';
    ctx.fillRect(x, cy, cwid, chh);
    ctx.fillStyle = sel ? '#ffe66a' : '#2f4761';
    ctx.fillRect(x, cy, cwid, 3); ctx.fillRect(x, cy + chh - 3, cwid, 3);
    ctx.fillRect(x, cy, 3, chh); ctx.fillRect(x + cwid - 3, cy, 3, chh);
    wrapText(chips[i].label, x + cwid / 2, cy + (i === 0 ? 15 : 8), cwid - 12, 14, 12, sel ? '#ffffff' : '#cfdcea');
  }
  text('локация не выбрана — сработает случайная', W / 2, 416, 11, '#6f859e', 'center');
}

function drawDead() {
  ctx.fillStyle = 'rgba(20,4,8,0.66)';
  ctx.fillRect(0, 0, W, H);
  text(game.deathBySand ? 'УТОНУЛ В ПЕСКАХ...' : game.deathByPit ? 'ПРОВАЛИЛСЯ...' : 'ТЫ ПАЛ...', W / 2, 118, 40, '#ff6a5a', 'center');
  if (game.deathBySand) text('Зыбучие пески затягивают — перепрыгивай лунку!', W / 2, 240, 13, '#ffb3a8', 'center');
  else if (game.deathByPit) text('Опасный ландшафт нужно перепрыгивать!', W / 2, 240, 13, '#ffb3a8', 'center');
  text('Уровень ' + (game.level + 1) + ' · ' + LEVELS[game.level].name, W / 2, 180, 16, '#e6f0fb', 'center');
  text('Монстров побеждено: ' + game.totalKills + '   ·   Получено урона: ' + Math.round(game.damageTaken), W / 2, 210, 14, '#b8cbe0', 'center');
  if (game.endT > 0.5 && Math.floor(game.t * 2) % 2 === 0) text('ПРОБЕЛ / КАСАНИЕ — ПОПРОБОВАТЬ СНОВА', W / 2, 282, 18, '#ffffff', 'center');
}

function drawVictory() {
  ctx.fillStyle = 'rgba(4,12,20,0.74)';
  ctx.fillRect(0, 0, W, H);
  text('ПОБЕДА!', W / 2, 92, 46, '#ffe66a', 'center');
  text('Все три мира очищены от чудовищ!', W / 2, 156, 18, '#eaf3ff', 'center');
  text('Монстров побеждено: ' + game.totalKills + '   ·   Время: ' + Math.floor(game.runTime) + ' с', W / 2, 192, 14, '#b8cbe0', 'center');
  const parts = [];
  for (let i = 0; i < PERKS.length; i++) {
    const c = player.perkCounts[PERKS[i].id];
    if (c) parts.push(PERKS[i].name + ' ×' + c);
  }
  text('Перки: ' + (parts.length ? parts.join('  ·  ') : '—'), W / 2, 220, 13, '#9fb4cd', 'center');
  if (game.endT > 0.5 && Math.floor(game.t * 2) % 2 === 0) text('ПРОБЕЛ / КАСАНИЕ — СЫГРАТЬ ЕЩЁ РАЗ', W / 2, 292, 18, '#ffffff', 'center');
}

function render() {
  // мир рисуется в «видовом» поле VW x VH (камера отдалена на 30%) и сжимается в кадр W x H:
  // так видно больше мира; интерфейс/меню/кнопки дальше рисуются уже в экранных координатах 800x450
  ctx.save();
  ctx.scale(W / VW, H / VH);
  if (game.shake > 0) {
    const s = game.shake * 9;
    ctx.translate(Math.round(rnd(-s, s)), Math.round(rnd(-s, s)));
  }
  drawWorld();
  ctx.restore();
  drawHud();
  drawTouch();
  if (game.state === 'title') drawTitle();
  else if (game.state === 'net') drawNet();
  else if (game.state === 'perk') { if (net.coop && !net.sim) drawNetWait('ХОЗЯИН ВЫБИРАЕТ ПЕРК...'); else drawPerk(); }
  else if (game.state === 'pause') { if (net.coop && !net.sim) drawNetWait('ПАУЗА (ХОСТ)'); else drawPause(); }
  else if (game.state === 'dead') drawDead();
  else if (game.state === 'victory') drawVictory();
  if (net.diag.open && (game.state === 'net' || net.on)) drawNetDiag();   // панель диагностики (клавиша D)
}

