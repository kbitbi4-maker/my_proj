/* ===================== «РОЛЕВАЯ»: СОСТОЯНИЕ, ВВОД, ЦИКЛ ===================== */
// Состояния: 'title' (меню) → 'party' (выбор отряда) → 'play' (бой; панели — rg.menu) →
// 'dead' / 'victory'; плюс 'editor' (редактор уровней) и 'charedit' (редактор персонажей).
const rg = {
  state: 'title', t: 0,
  map: null,
  heroes: [], leader: 0,
  monsters: [], proj: [], fx: [], floats: [],
  boss: null, bossFight: false, bossDead: false, victoryT: 0,
  exit: null, portalT: 0, bossPos: null,      // переход на следующую карту (лодка/скальный проход)
  cam: { x: 0, y: 0, init: false },
  keys: Object.create(null),
  mouse: { x: 400, y: 225, down: false, attack: false, held: { lmb: '', rmb: '' } },   // held — зажатые ЛКМ/ПКМ, если на них назначено умение
  mouseLive: false,                        // мышь сдвигали — прицел берётся от курсора (см. aimDir)
  netAim: null,                            // прицел героя-напарника из сети (netHeroUpdate)
  loot: { gold: 0, mats: {} },
  opened: {},
  killsTotal: 0, questIdx: 0,
  msg: '', msgT: 0, shake: 0, endT: 0,
  btns: [],
  partySel: [true, true, false, false],
  startSkill: {},                          // стартовое умение [Q] по классу (выбирается на экране отряда)
  mouseBind: { lmb: 'basic', rmb: 'q' },   // что делают ЛКМ/ПКМ в бою: 'basic' (автоатака) или 'q'|'e'|'r'
  levelSel: 0,                             // выбранная карта (RPG_LEVELS: встроенные уровни с боссами)
  menu: '', panelHero: 0,
  // сенсорное управление (touch.js): mv/aim — векторы джойстиков (экран), atk — удержание прицела-атаки,
  // atkBtn — кнопка УД (удар), q/e/r — кнопки умений (удержание)
  touch: { on: false, mv: { x: 0, y: 0 }, aim: { x: 0, y: 0 }, aimActive: false, atk: false, atkBtn: false,
           q: false, e: false, r: false, ptrs: {} }
};

// Запуск забега: отряд из выбранных классов на карте (из редактора / localStorage / встроенной).
// keep = true — ПЕРЕХОД НА НОВУЮ КАРТУ: отряд, уровни, умения, экипировка, добыча и квесты переносятся.
// В сетевой игре (хост) отряд собирается из подключённых игроков (net.roster): каждый ведёт своего героя.
function runStart(map, keep) {
  rg.map = map || levelMap(rg.levelSel || 0);
  rg.map && mapResetProps(rg.map);
  rg.map && mapRebuild(rg.map);
  const isNetHost = typeof net !== 'undefined' && net.on && net.role === 'host';
  const prev = (keep && rg.heroes && rg.heroes.length) ? rg.heroes : null;
  const keepLoot = rg.loot, keepKills = rg.killsTotal, keepQuest = rg.questIdx;
  const sel = [];
  if (isNetHost && net.roster.length) {
    for (let i = 0; i < net.roster.length; i++) sel.push(HERO_ORDER[clamp(net.roster[i].cls | 0, 0, HERO_ORDER.length - 1)]);
  } else if (prev) {
    for (let i = 0; i < prev.length; i++) sel.push(prev[i].cls);
  } else {
    for (let i = 0; i < HERO_ORDER.length; i++) if (rg.partySel[i]) sel.push(HERO_ORDER[i]);
    if (!sel.length) sel.push('warrior');
  }
  const sp = nearestFree(rg.map, rg.map.start.x, rg.map.start.y, 8);
  rg.heroes = [];
  for (let i = 0; i < sel.length; i++) {
    let h;
    if (prev && prev[i]) {                                            // тот же герой: уровень, умения, экипировка
      h = prev[i];
      h.dead = false; h.downT = 0; h.anim = 'idle'; h.atkSlot = ''; h.atkT = 0; h.atkTarget = null;
      h.target = null; h.hitFlash = 0; h.iframes = 0; h.buffs = []; h.shield = 0; h.shieldT = 0;
      for (const s in h.cd) h.cd[s] = 0;
      heroRecalc(h, true);                                            // полное здоровье и мана на новой карте
    } else {
      h = heroNew(sel[i], !isNetHost && i > 0, (rg.startSkill && rg.startSkill[sel[i]]) || '');
      h.faceX = 0.707; h.faceY = 0.707; h.flip = false;
    }
    const p = nearestFree(rg.map, sp.x + (i === 0 ? 0 : (i === 1 ? 0.9 : -0.9)), sp.y + (i > 1 ? 0.9 : 0), 5);
    h.x = p.x; h.y = p.y;
    h.netIdx = i;
    rg.heroes.push(h);
  }
  rg.leader = 0;
  // в сетевом коопе у каждого игрока свой герой: очки он тратит сам (auto — только у напарников-ИИ одиночной игры)
  const isNetCoop = isNetHost || (typeof net !== 'undefined' && net.on);
  for (let i = 0; i < rg.heroes.length; i++) {
    rg.heroes[i].isPlayer = i === 0;
    rg.heroes[i].auto = i > 0 && !isNetCoop;
  }
  rg.monsters = []; rg.proj = []; rg.fx = []; rg.floats = [];
  rg.boss = null; rg.bossFight = false; rg.bossDead = false; rg.victoryT = 0;
  rg.portalT = 0; rg.exit = null; rg.bossPos = null;
  if (prev) { rg.loot = keepLoot; rg.killsTotal = keepKills; rg.questIdx = keepQuest; }
  else { rg.loot = { gold: 0, mats: {} }; rg.killsTotal = 0; rg.questIdx = 0; }
  rg.opened = {};
  rg.nidSeq = 0;
  rg.msg = ''; rg.msgT = 0; rg.shake = 0; rg.endT = 0;
  rg.cam = { x: 0, y: 0, init: false };
  rg.menu = '';
  rg.mouse.attack = false; rg.mouse.down = false; mouseHeldClear();
  rg.state = 'play';
  spawnAll(rg.map);
  rg.msg = prev ? ('НОВАЯ ЗЕМЛЯ: ' + (rg.map.name || '') + ' — ВПЕРЁД!')
                : ('ВПЕРЁД! КВЕСТ: ' + (QUESTS[0] ? QUESTS[0].title : ''));
  rg.msgT = 3.6;
  if (isNetHost && typeof netHostAfterStart === 'function') netHostAfterStart();
}

// ---- ПЕРЕХОД МЕЖДУ КАРТАМИ: после победы над боссом открывается ЛОДКА у берега или СКАЛЬНЫЙ ПРОХОД ----
// Место ищем рядом с ареной босса: лодка — на песке у отмели/воды, проход — у скальной кромки.
function findExitSpot(map, kind) {
  const bx = (rg.bossPos && rg.bossPos.x != null) ? rg.bossPos.x : (map.boss ? map.boss.x : map.start.x);
  const by = (rg.bossPos && rg.bossPos.y != null) ? rg.bossPos.y : (map.boss ? map.boss.y : map.start.y);
  const nb = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  let best = null, bd = 1e9;
  for (let r = 1; r <= 44; r++) {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
      const x = Math.round(bx + dx), y = Math.round(by + dy);
      if (!mapIn(map, x, y) || !posFree(map, x, y)) continue;
      const tid = mapTileAt(map, x, y);
      if (tid === 'rock' || tid === 'water') continue;
      let ok = false;
      for (let q = 0; q < 4; q++) {
        const nx = x + nb[q][0], ny = y + nb[q][1];
        if (!mapIn(map, nx, ny)) continue;
        const nt = mapTileAt(map, nx, ny);
        if (kind === 'boat' ? ((tid === 'sand' || tid === 'shallow') && (nt === 'shallow' || nt === 'water'))
                             : (nt === 'rock' && tid !== 'sand')) ok = true;
      }
      if (!ok) continue;
      const d = Math.hypot(dx, dy);
      if (d < bd) { bd = d; best = { x: x, y: y }; }
    }
    if (best) break;
  }
  if (!best && kind === 'boat') {                       // берега рядом нет — ищем ближайшие песок/отмель (для v3 — по чанкам)
    let bd2 = 1e9;
    if (map.chunked) {
      const N = MAP_DCHUNK, cw = Math.ceil(map.w / N), chh = Math.ceil(map.h / N);
      const b0x = Math.floor(bx / N), b0y = Math.floor(by / N);
      for (let r = 0; r <= 12 && bd2 > r * N; r++) {          // кольца чанков от босса: дальше найденного не ищем
        for (let cy = b0y - r; cy <= b0y + r; cy++) for (let cx = b0x - r; cx <= b0x + r; cx++) {
          if (cx < 0 || cy < 0 || cx >= cw || cy >= chh) continue;
          if (Math.max(Math.abs(cx - b0x), Math.abs(cy - b0y)) !== r) continue;
          const rec = mapEnsureChunk(map, cx, cy);
          if (!rec) continue;
          for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
            const t = rec.tiles[j][i];
            if (t !== 'sand' && t !== 'shallow') continue;
            const x = cx * N + i, y = cy * N + j;
            if (!mapIn(map, x, y) || !posFree(map, x, y)) continue;
            const d = Math.hypot(x - bx, y - by);
            if (d < bd2) { bd2 = d; best = { x: x, y: y }; }
          }
        }
      }
    } else {
      for (let y = 1; y < map.h - 1; y++) for (let x = 1; x < map.w - 1; x++) {
        const t = mapTileAt(map, x, y);
        if (t !== 'sand' && t !== 'shallow') continue;
        if (!posFree(map, x, y)) continue;
        const d = Math.hypot(x - bx, y - by);
        if (d < bd2) { bd2 = d; best = { x: x, y: y }; }
      }
    }
  }
  if (!best) best = nearestFree(map, bx, by, 12);
  return best;
}
function openExit() {
  if (!rg.map) return;
  const next = (rg.levelSel | 0) + 1;
  if (next >= RPG_LEVELS.length) { rg.state = 'victory'; rg.endT = 0; return; }
  const kind = rg.map.exitKind === 'boat' ? 'boat' : 'cliffPass';
  const p = findExitSpot(rg.map, kind === 'boat' ? 'boat' : 'cliff');
  const o = { k: kind, x: p.x, y: p.y };
  mapPropAdd(rg.map, o);                            // сам встанет в map.objects + дельта чанка (без мигания земли)
  rg.exit = o;
  rg.msg = (kind === 'boat' ? 'ЛОДКА У БЕРЕГА' : 'СКАЛЬНЫЙ ПРОХОД') + ' → ' + RPG_LEVELS[next].name + ' (F)';
  rg.msgT = 6;
  rsfx.quest();
}
function nextArea() {
  const next = (rg.levelSel | 0) + 1;
  if (next >= RPG_LEVELS.length) { rg.state = 'victory'; rg.endT = 0; return false; }
  rg.levelSel = next;
  runStart(levelMap(next), true);                       // отряд, добыча и квесты идут дальше
  return true;
}
// Сменить ведомого героя (Tab): остальные переходят на ИИ и сами тратят очки характеристик.
// В сетевой игре у каждого игрока свой герой — ведомого не переключаем.
function switchLeader() {
  if (typeof net !== 'undefined' && net.on) return;
  if (rg.heroes.length < 2) return;
  rg.leader = (rg.leader + 1) % rg.heroes.length;
  for (let i = 0; i < rg.heroes.length; i++) {
    rg.heroes[i].isPlayer = i === rg.leader;
    rg.heroes[i].auto = i !== rg.leader;
  }
  rsfx.ui();
  rg.msg = 'ВЕДОМЫЙ: ' + rg.heroes[rg.leader].name; rg.msgT = 1.6;
}

// ---- Взаимодействие (F): костёр — отдых, кузница — крафт, сундук — добыча ----
function nearProp(map, x, y, act) {
  let best = null, bd = 1.8;
  const tx = Math.round(x), ty = Math.round(y);
  for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) {      // клетки вокруг героя (через фасад чанков)
    const cell = mapCellObjs(map, tx + i, ty + j);
    if (!cell) continue;
    for (let k = 0; k < cell.length; k++) {
      const o = cell[k], def = RPG_PROPS[o.k];
      if (!def || def.act !== act || o.dead) continue;
      const d = Math.hypot(o.x - x, o.y - y);
      if (d < bd) { bd = d; best = o; }
    }
  }
  return best;
}
function doInteract(hh) {
  const lead = hh || rg.heroes[rg.leader];
  if (!lead || !rg.map) return;
  const exit = nearProp(rg.map, lead.x, lead.y, 'next');            // лодка / скальный проход на следующую карту
  if (exit) {
    if (nextArea()) { rg.msg = 'В ПУТЬ!'; rg.msgT = 1.6; }
    return;
  }
  const fire = nearProp(rg.map, lead.x, lead.y, 'rest');
  if (fire) {
    rg.heroes.forEach(function (h) { if (!h.dead) { h.hp = h.maxHp; h.mp = h.maxMp; } });
    addFx({ kind: 'heal', x: fire.x, y: fire.y, r: 2.6, dur: 0.6, col: '#ffd24a' });
    rg.msg = 'ОТДЫХ У КОСТРА: ОТРЯД ИСЦЕЛЁН'; rg.msgT = 2.4;
    rsfx.heal();
    return;
  }
  const forge = nearProp(rg.map, lead.x, lead.y, 'craft');
  if (forge) { rg.menu = 'craft'; rsfx.ui(); return; }
  const chest = nearProp(rg.map, lead.x, lead.y, 'chest');
  if (chest) {
    const key = Math.round(chest.x) + ',' + Math.round(chest.y);
    if (rg.opened[key]) { rg.msg = 'СУНДУК ПУСТ'; rg.msgT = 1.4; return; }
    rg.opened[key] = true;
    const gold = 25 + Math.floor(Math.random() * 35);
    const pool = ['iron', 'hide', 'bone', 'essence', 'crystal'];
    const m1 = pool[Math.floor(Math.random() * pool.length)];
    const mats = {};
    mats[m1] = 1 + Math.floor(Math.random() * 2);
    lootAdd(gold, mats);
    rg.msg = 'СУНДУК: +' + gold + ' золота, ' + MATERIALS[m1].name + ' ' + mats[m1]; rg.msgT = 2.6;
    rsfx.coin();
    addFx({ kind: 'ring', x: chest.x, y: chest.y, r: 1, dur: 0.4, col: '#ffd24a' });
    return;
  }
  rg.msg = 'РЯДОМ НЕЧЕГО ВЗАИМОДЕЙСТВОВАТЬ (F)'; rg.msgT = 1.2;
}

// ---- Шаг мира и отрисовка ----
function stepPlay(dt) {
  // клиент сети живёт по снапшотам хоста: мир идёт и при открытой панели (панели — поверх боя, как у хоста)
  if (typeof net !== 'undefined' && net.on && net.role === 'client') { netClientPlay(dt); return; }
  if (rg.menu) return;                       // панель/пауза — мир стоит
  updateHeroes(dt);
  updateMonsters(dt);
  updateProjectiles(dt);
  updateFx(dt);
  if (rg.victoryT > 0) {
    rg.victoryT -= dt;
    if (rg.victoryT <= 0) { rg.state = 'victory'; rg.endT = 0; }
  }
  if (rg.portalT > 0) {                          // после победы над боссом открываем переход на новую карту
    rg.portalT -= dt;
    if (rg.portalT <= 0) openExit();
  }
  // если ведомый пал, а напарники живы — передаём управление живому (в сетевой игре у каждого свой герой)
  const lead = rg.heroes[rg.leader];
  if (lead && lead.dead && rg.heroes.length > 1 && !(typeof net !== 'undefined' && net.on)) {
    for (let i = 0; i < rg.heroes.length; i++) {
      if (!rg.heroes[i].dead) {
        rg.leader = i;
        for (let j = 0; j < rg.heroes.length; j++) { rg.heroes[j].isPlayer = j === i; rg.heroes[j].auto = j !== i; }
        break;
      }
    }
  }
}
function step(dt) {
  rg.t += dt;
  if (rg.msgT > 0) rg.msgT -= dt;
  if (rg.shake > 0) rg.shake = Math.max(0, rg.shake - dt);
  if (rg.netMsg) { rg.netMsg.t += dt; if (rg.netMsg.t > 6) rg.netMsg = null; }
  if (rg.state === 'play') stepPlay(dt);
  else if (rg.state === 'editor') editorStep(dt);
  else if (rg.state === 'build') builderStep(dt);
  else if (rg.state === 'dead' || rg.state === 'victory') rg.endT += dt;
  if (typeof netTick === 'function' && (rg.state === 'net' || (typeof net !== 'undefined' && net.on))) netTick(dt);
  rpgLastDt = dt;
}
let rpgLastDt = 0.016;
function render() {
  rg.btns.length = 0;
  const st = rg.state;
  if (st === 'title') drawTitle();
  else if (st === 'party') drawPartySel();
  else if (st === 'net') drawNet();
  else if (st === 'editor') drawEditor();
  else if (st === 'build') drawBuild();
  else if (st === 'charedit') drawCharEdit(rpgLastDt);
  else {
    renderPlay(rpgLastDt);
    if (rg.menu) drawMenus();
    if (typeof net !== 'undefined' && net.diag.open) drawNetDiag();
    if (st === 'dead' && rg.endT > 0.4) drawDead();
    if (st === 'victory' && rg.endT > 0.4) drawVictory();
    if (typeof drawTouchUI === 'function') drawTouchUI();
  }
}

// ---- Клавиатура ----
function onKeyDownRpg(code) {
  const st = rg.state;
  if (st === 'title') {
    if (rg.menu === 'settings') { if (code === 'Escape') { rg.menu = ''; rsfx.ui(); } return; }
    if (code === 'Enter' || code === 'Space') { rg.state = 'party'; rsfx.ui(); }
    else if (code === 'KeyN') netEnter();
    else if (code === 'KeyE') editorEnter();
    else if (code === 'KeyB') builderEnter();
    else if (code === 'KeyC') charEditEnter();
    return;
  }
  if (st === 'net') { netKey(code); return; }
  if (st === 'party') {
    if (code === 'Enter' || code === 'Space') {
      if (rg.partySel.filter(Boolean).length) runStart();
      return;
    }
    if (code === 'Escape') { rpgExitFullscreen(); rg.state = 'title'; rsfx.ui(); return; }
    if (code === 'Digit1' || code === 'Digit2' || code === 'Digit3' || code === 'Digit4') {
      uiAct({ act: 'toggleHero', data: +code.slice(5) - 1 });
    }
    return;
  }
  if (st === 'editor') { editorKey(code); return; }
  if (st === 'build') { builderKey(code); return; }
  if (st === 'charedit') {
    if (code === 'Escape') {
      if (ce.fr) { ce.fr = false; rsfx.ui(); }                   // экран «КАДРЫ» -> карточка персонажа
      else if (ce.cmp) { ce.cmp = false; rsfx.ui(); }
      else { rpgExitFullscreen(); rg.state = 'title'; rsfx.ui(); }
    }
    else if (code === 'ArrowUp') { ce.sel = Math.max(0, ce.sel - 1); rsfx.ui(); }
    else if (code === 'ArrowDown') { ce.sel = Math.min(CE_ITEMS.length - 1, ce.sel + 1); rsfx.ui(); }
    else if (code === 'ArrowLeft') ceAct({ act: 'ceAnimPrev' });   // листание анимации превью
    else if (code === 'ArrowRight') ceAct({ act: 'ceAnimNext' });
    else if (code === 'Space') ceAct({ act: 'cePause' });          // пауза/пуск анимации
    return;
  }
  if (st === 'dead' || st === 'victory') {
    if ((code === 'Space' || code === 'Enter') && rg.endT > 0.5) {
      if (typeof net !== 'undefined' && net.on) {
        if (net.role === 'client') netSend({ t: 'restart' }, net.hostCid);
        else runStart();
      } else runStart();
      return;
    }
    if (code === 'Escape') {
      if (typeof net !== 'undefined' && net.on) { netLeave(); return; }
      rpgExitFullscreen(); rg.state = 'title'; rsfx.ui(); return;
    }
    if (code === 'KeyM') AudioCore.toggle();
    return;
  }
  if (st === 'play') {
    if (typeof net !== 'undefined' && net.on) {
      if (code === 'F9') { netDiagToggle(); return; }             // диагностика сети (KeyD/«В» — ходьба!)
      if (code === 'F8' && net.diag.open) { netDiagCopy(); return; }
    }
    if (code === 'Escape') {
      if (rg.menu) rpgMenuClose(); else { rg.menu = 'pause'; rsfx.ui(); }
      return;
    }
    if (rg.menu) {
      if (rg.menu === 'abil' && (code === 'Digit1' || code === 'Digit2' || code === 'Digit3' || code === 'Digit4')) {
        const pIdx = typeof panelHeroIdx === 'function' ? panelHeroIdx() : rg.panelHero;
        const h = rg.heroes[pIdx] || rg.heroes[rg.leader];
        const ch = h ? abilChoices(h) : [];
        const c = ch[+code.slice(5) - 1];
        if (c) uiAct({ act: 'pickAbil', data: { hero: pIdx, id: c.id, up: c.kind === 'up' } });
        return;
      }
      if (code === 'KeyT') { rg.menu = rg.menu === 'abil' ? '' : 'abil'; rg.panelHero = rg.panelHero || rg.leader; rsfx.ui(); }
      else if (code === 'KeyC') { rg.menu = rg.menu === 'char' ? '' : 'char'; rsfx.ui(); }
      else if (code === 'KeyV') { rg.menu = rg.menu === 'craft' ? '' : 'craft'; rsfx.ui(); }
      else if (code === 'KeyJ') { rg.menu = rg.menu === 'quests' ? '' : 'quests'; rsfx.ui(); }
      return;
    }
    if (code === 'KeyC') { rg.menu = 'char'; rg.panelHero = rg.leader; rsfx.ui(); return; }
    if (code === 'KeyT') { rg.menu = 'abil'; rg.panelHero = rg.leader; rsfx.ui(); return; }
    if (code === 'KeyV') { rg.menu = 'craft'; rsfx.ui(); return; }
    if (code === 'KeyJ') { rg.menu = 'quests'; rsfx.ui(); return; }
    if (code === 'KeyF') {
      if (typeof net !== 'undefined' && net.on && net.role === 'client') { netSend({ t: 'f' }, net.hostCid); return; }
      doInteract(); return;
    }
    if (code === 'Tab') { switchLeader(); return; }
  }
  if (code === 'KeyM') AudioCore.toggle();
}
function rpgKeyDown(e) {
  const c = e.code;
  if (c === 'Space' || c === 'Tab' || (c && c.indexOf('Arrow') === 0)) {
    if (e.preventDefault) e.preventDefault();
  }
  rg.keys[c] = true;
  rpgFsReenter();                              // браузер вышел из полного экрана (Esc) — вернёмся по клавише
  if (e.repeat) return;
  onKeyDownRpg(c);
}
// Клиентские координаты -> логические 800x450
function rpgCanvasPos(e) {
  const r = canvas && canvas.getBoundingClientRect ? canvas.getBoundingClientRect() : { left: 0, top: 0, width: RW, height: RH };
  return {
    x: clamp((e.clientX - r.left) * (RW / (r.width || RW)), 0, RW),
    y: clamp((e.clientY - r.top) * (RH / (r.height || RH)), 0, RH)
  };
}
// Курсор -> тайл мира (с учётом камеры боя и отдаления RPG_ZOOM)
function mouseTile() {
  const w = rpgScreenToWorld(rg.mouse.x, rg.mouse.y, rg.cam.x, rg.cam.y);
  const t = isoToTile(w.x, w.y);
  return { x: t.x, y: t.y };
}
// Монстр под курсором (клик по врагу = атака): зона наводки — по фактическому размеру спрайта
function monsterAtScreen(mx, my) {
  let best = null, bd = 1e9;
  for (let i = 0; i < rg.monsters.length; i++) {
    const m = rg.monsters[i];
    if (!m.alive) continue;
    const b = rpgSprBox(m.def);
    const hw = Math.max(14, b.w * RPG_ZOOM * 0.62), hh = Math.max(18, b.h * RPG_ZOOM * 0.8);
    const sx = (entSX(m) - rg.cam.x) * RPG_ZOOM + RW / 2;
    const sy = (entSY(m) - rg.cam.y) * RPG_ZOOM + RH / 2 - b.h * RPG_ZOOM * 0.45;
    const dx = Math.abs(mx - sx), dy = Math.abs(my - sy);
    if (dx < hw && dy < hh && dx + dy < bd) { bd = dx + dy; best = m; }
  }
  return best;
}


// ---- Назначение кнопок мыши (ПК): автоатака или умение героя Q/E/R (панель «МЫШЬ» в паузе) ----
const MOUSE_BINDS = [
  { id: 'basic', name: 'АВТОАТАКА' },
  { id: 'q', name: 'УМЕНИЕ Q' },
  { id: 'e', name: 'УМЕНИЕ E' },
  { id: 'r', name: 'УМЕНИЕ R' }
];
function mouseBindNorm(v) {
  for (let i = 0; i < MOUSE_BINDS.length; i++) if (MOUSE_BINDS[i].id === v) return v;
  return 'basic';
}
function mouseBindOf(btn) { return mouseBindNorm(rg.mouseBind && rg.mouseBind[btn]); }
function mouseBindName(id) {
  for (let i = 0; i < MOUSE_BINDS.length; i++) if (MOUSE_BINDS[i].id === id) return MOUSE_BINDS[i].name;
  return MOUSE_BINDS[0].name;
}
function mouseBindCycle(btn, d) {
  const cur = mouseBindOf(btn);
  let i = 0;
  for (let k = 0; k < MOUSE_BINDS.length; k++) if (MOUSE_BINDS[k].id === cur) i = k;
  i = (i + (d | 0) + MOUSE_BINDS.length) % MOUSE_BINDS.length;
  rg.mouseBind[btn] = MOUSE_BINDS[i].id;
  try { localStorage.setItem('rpg3_mousebind', JSON.stringify(rg.mouseBind)); } catch (e) { /* нет хранилища */ }
}
function mouseBindLoad() {
  try {
    const s = JSON.parse(localStorage.getItem('rpg3_mousebind') || 'null');
    if (s) rg.mouseBind = { lmb: mouseBindNorm(s.lmb), rmb: mouseBindNorm(s.rmb) };
  } catch (e) { /* нет хранилища */ }
}
function mouseHeldClear() { rg.mouse.held = { lmb: '', rmb: '' }; }
// Закрыть панель боя: в сетевом коопе при паузе хоста возвращаемся к экрану «ХОСТ НА ПАУЗЕ»
function rpgMenuClose() {
  rg.menu = (typeof net !== 'undefined' && net.on && net.role === 'client' && net.paused) ? 'netwait' : '';
  rsfx.ui();
}

// ---- Полноэкранный режим (ПК и Android): кнопка в окне «НАСТРОЙКИ» (титул и пауза) ----
// ПК: Esc в полном экране НЕ выводит из него (Keyboard Lock забирает Esc себе; Chrome подскажет
// «удерживайте Esc»), а выход в главное меню (rpgExitFullscreen) — выводит.
let rpgFsWarn = false;                        // API нет (например, iPhone Safari) — подскажем в окне настроек
let rpgFsWant = false;                        // игрок хочет полный экран
let rpgFsRe = false;                          // браузер вышел сам (Esc) — вернёмся при следующем вводе
function rpgFullscreenEl() {
  return document.fullscreenElement || document.webkitFullscreenElement || document.msFullscreenElement || null;
}
function rpgFullscreenOn() { return !!rpgFullscreenEl() || rpgFsRe; }
// Захват Esc в полном экране (Chrome/Edge, Keyboard Lock): keydown приходит игре, браузер не выходит
function rpgFsLockEsc(on) {
  try {
    const kb = navigator.keyboard;
    if (!kb) return;
    if (on) { if (kb.lock) { const pr = kb.lock(['Escape']); if (pr && pr.catch) pr.catch(function () {}); } }
    else if (kb.unlock) kb.unlock();
  } catch (err) { /* браузер без Keyboard Lock */ }
}
function rpgFsEnter() {                       // корень документа (Android прячет панели браузера)
  const root = document.documentElement || document.body;
  const rq = root && (root.requestFullscreen || root.webkitRequestFullscreen || root.msRequestFullscreen);
  if (!rq) return false;
  const pr = rq.call(root);
  if (pr && pr.then) pr.then(function () { rpgFsLockEsc(true); }, function () {});
  if (pr && pr.catch) pr.catch(function () {});
  return true;
}
function rpgExitFullscreen() {                // явный выход: кнопка «ВЫКЛ» и возврат в главное меню
  rpgFsWant = false; rpgFsRe = false;
  rpgFsLockEsc(false);
  if (!rpgFullscreenEl()) return;
  try {
    const ex = document.exitFullscreen || document.webkitExitFullscreen || document.msExitFullscreen;
    if (ex) { const pr = ex.call(document); if (pr && pr.catch) pr.catch(function () {}); }
  } catch (err) { /* не критично */ }
}
function rpgToggleFullscreen() {
  if (rpgFullscreenOn()) { rpgExitFullscreen(); rpgFsWarn = false; rsfx.ui(); return; }
  let ok = false;
  try { ok = rpgFsEnter(); } catch (err) { ok = false; }
  rpgFsWant = ok; rpgFsRe = false;
  rpgFsWarn = !ok;
  rsfx.ui();
}
// Браузер вышел из полного экрана сам (Esc без Keyboard Lock / жест браузера): захват снимаем,
// но помним желание — по следующей клавише/клику (это жест пользователя) вернёмся в полный экран.
function rpgFsChange() {
  if (rpgFullscreenEl()) { rpgFsRe = false; rpgFsLockEsc(true); return; }
  rpgFsLockEsc(false);
  rpgFsRe = rpgFsWant;
}
function rpgFsReenter() {
  if (!rpgFsRe) return;
  rpgFsRe = false;
  if (!rpgFsWant || rpgFullscreenEl()) return;
  try { rpgFsEnter(); } catch (err) { /* не критично */ }
}

// ---- Мышь/тач: клик по врагу — атака/цель (ходьба только клавишами WASD/стрелками или джойстиком); кнопки панелей; сенсорные контролы (touch.js) ----
function rpgPointerDown(e) {
  const pt = rpgCanvasPos(e);
  rpgFsReenter();                              // браузер вышел из полного экрана (Esc) — вернёмся по клику
  const isTouch = e.pointerType && e.pointerType !== 'mouse';
  if (isTouch) rg.touch.on = true;
  else {
    rg.mouseLive = true;
    if (rg.touch.on) { rg.touch.on = false; if (typeof rpgTouchReset === 'function') rpgTouchReset(); }
  }
  rg.mouse.x = pt.x; rg.mouse.y = pt.y;
  const right = e.button === 2;
  const st = rg.state;
  if (typeof net !== 'undefined' && net.diag.open && netDiagClick(pt)) return;
  if (st === 'net') { netClick(pt); return; }
  if (st === 'editor') { editorClick(pt, right); return; }
  if (st === 'build') { builderClick(pt, right, e); return; }
  if (st === 'charedit') { if (!right) charEditClick(pt); return; }
  // сенсорные джойстики и кнопки боя (телефон/планшет) — раньше кнопок и мира
  if (st === 'play' && !rg.menu && isTouch && typeof rpgTouchDown === 'function' && rpgTouchDown(e.pointerId, pt)) return;
  if (rg.btns.length) {
    for (let i = rg.btns.length - 1; i >= 0; i--) {
      const b = rg.btns[i];
      if (pt.x >= b.x && pt.x <= b.x + b.w && pt.y >= b.y && pt.y <= b.y + b.h) { uiAct(b); return; }
    }
  }
  if (st !== 'play' || rg.menu) return;
  const lead = rg.heroes[rg.leader];
  if (!lead || lead.dead) return;
  const btn = right ? 'rmb' : 'lmb';
  const bind = mouseBindOf(btn);
  rg.mouse.down = true;
  const m = monsterAtScreen(pt.x, pt.y);
  if (bind !== 'basic') {                          // кнопке назначено умение: каст в сторону курсора/по врагу (удержание — по КД)
    rg.mouse.held[btn] = bind;
    if (m) {
      lead.target = m;
      if (typeof net !== 'undefined' && net.on && net.role === 'client') netSend({ t: 'tg', id: m.nid | 0 }, net.hostCid);
    }
    return;
  }
  if (m) {
    lead.target = m; rg.mouse.attack = true;
    if (typeof net !== 'undefined' && net.on && net.role === 'client') netSend({ t: 'tg', id: m.nid | 0 }, net.hostCid);
  } else {
    lead.target = null; rg.mouse.attack = false;   // клик по земле не ведёт героя: ходьба — WASD/стрелки или джойстик
  }
}
function rpgPointerMove(e) {
  const pt = rpgCanvasPos(e);
  if (typeof rpgTouchMove === 'function' && rpgTouchMove(e.pointerId, pt)) return;
  rg.mouse.x = pt.x; rg.mouse.y = pt.y;
  if (!e.pointerType || e.pointerType === 'mouse') {
    rg.mouseLive = true;
    if (rg.touch.on) { rg.touch.on = false; if (typeof rpgTouchReset === 'function') rpgTouchReset(); }
  }
  if (rg.state === 'build') builderMove(pt);
}
function rpgPointerUp(e) {
  if (typeof rpgTouchUp === 'function' && rpgTouchUp(e.pointerId)) return;
  if (rg.state === 'build') builderUp();
  rg.mouse.down = false;
  rg.mouse.attack = false;
  if (rg.mouse.held) rg.mouse.held[e.button === 2 ? 'rmb' : 'lmb'] = '';
}
function rpgWheel(e) {
  if (rg.state !== 'editor') return;
  if (e.preventDefault) e.preventDefault();
  const sizes = [1, 3, 5];
  const i = sizes.indexOf(ed.brush);
  const d = e.deltaY > 0 ? -1 : 1;
  ed.brush = sizes[(i + d + sizes.length) % sizes.length];
  rsfx.ui();
}

// ---- Цикл ----
let rpgLast = 0, rpgStarted = false;
function rpgLoop(ts) {
  if (!rpgStarted) { rpgStarted = true; rpgLast = ts; }
  let dt = (ts - rpgLast) / 1000;
  rpgLast = ts;
  if (!(dt > 0)) dt = 0.016;
  if (dt > 0.05) dt = 0.05;
  step(dt);
  render();
  if (typeof window !== 'undefined' && window.requestAnimationFrame) window.requestAnimationFrame(rpgLoop);
}

// ---- Запуск «Ролевой» ----
function rpgInit() {
  canvas = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('game') : null;
  if (canvas && canvas.getContext) {
    ctx = canvas.getContext('2d');
    if (ctx) ctx.imageSmoothingEnabled = false;
  }
  if (typeof window !== 'undefined' && window.addEventListener) {
    window.addEventListener('keydown', rpgKeyDown);
    window.addEventListener('keyup', function (e) { rg.keys[e.code] = false; });
    window.addEventListener('blur', function () {
      for (const k in rg.keys) rg.keys[k] = false;
      rg.mouse.down = false;
      rg.mouse.attack = false;
      if (typeof mouseHeldClear === 'function') mouseHeldClear();
      if (typeof rpgTouchReset === 'function') rpgTouchReset();
    });
  }
  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('fullscreenchange', rpgFsChange);       // выход из полного экрана (Esc/жест браузера)
    document.addEventListener('webkitfullscreenchange', rpgFsChange);
  }
  if (canvas && canvas.addEventListener) {
    canvas.addEventListener('pointerdown', rpgPointerDown);
    canvas.addEventListener('pointermove', rpgPointerMove);
    canvas.addEventListener('pointerup', rpgPointerUp);
    canvas.addEventListener('pointercancel', rpgPointerUp);
    canvas.addEventListener('contextmenu', function (e) { if (e.preventDefault) e.preventDefault(); });
    canvas.addEventListener('wheel', rpgWheel, { passive: false });
  }
  tuneLoad();                        // правки из «Редактора персонажей»
  mouseBindLoad();                   // назначения ЛКМ/ПКМ
  rg.map = defaultMap();             // карта из редактора (localStorage) или встроенный уровень
  if (mapIdbAvail()) mapLoadIdb(function (m) {         // большая карта из IndexedDB (асинхронно, на титуле)
    if (m && rg.state === 'title') { rg.map = m; mapRebuild(m); }
  });
  if (typeof window !== 'undefined') {
    window.RPG_DEBUG = {
      rg: rg, state: rg, RPG_VERSION: RPG_VERSION,
      RPG_MODELS: RPG_MODELS, RPG_TILES: RPG_TILES, RPG_PROPS: RPG_PROPS, RPG_PARTS: RPG_PARTS,
      HERO_CLASSES: HERO_CLASSES, HERO_ORDER: HERO_ORDER, MONSTERS: MONSTERS, MON_ORDER: MON_ORDER,
      BOSSES: BOSSES, QUESTS: QUESTS, RECIPES: RECIPES, ITEMS: ITEMS, MATERIALS: MATERIALS, TUNE_FIELDS: TUNE_FIELDS,
      // карта
      defaultMap: defaultMap, buildLevel1: buildLevel1, mapStamp: mapStamp, mapToJSON: mapToJSON, mapFromJSON: mapFromJSON,
      mapSave: mapSave, mapLoadSaved: mapLoadSaved, mapClearSaved: mapClearSaved, mapRebuild: mapRebuild,
      // хранилище и отмена правок (M3): localStorage/IndexedDB, снимок по дельте
      mapSaveMsg: mapSaveMsg, mapIdbAvail: mapIdbAvail, mapLoadIdb: mapLoadIdb, MAP_LS_MAX: MAP_LS_MAX,
      mapEditSnap: mapEditSnap, mapEditUndo: mapEditUndo,
      mapResetProps: mapResetProps, propModelId: propModelId, shotBlocked: shotBlocked, damageProp: damageProp,
      buildLevel2: typeof buildLevel2 === 'function' ? buildLevel2 : null,
      mapIn: mapIn, mapGet: mapGet, mapSet: mapSet, cellBlocked: cellBlocked, posFree: posFree, moveEnt: moveEnt,
      entSX: entSX, entSY: entSY, isoToTile: isoToTile, nearestFree: nearestFree,
      // фасад чанков v3 (M2): тайлы/твёрдость/объекты/крыши, окно 3x3, LRU, дельта
      mapTileAt: mapTileAt, mapTileSet: mapTileSet, mapSolidAt: mapSolidAt, mapCellObjs: mapCellObjs, mapRoofAt: mapRoofAt,
      mapEnsureChunk: mapEnsureChunk, mapDropChunk: mapDropChunk, mapEnsureAround: mapEnsureAround,
      mapQueryObjs: mapQueryObjs, mapPropAdd: mapPropAdd, mapPropGone: mapPropGone,
      mapRoofGroupAt: mapRoofGroupAt, mapRoofSlopeAt: mapRoofSlopeAt, mapRoofPeakAt: mapRoofPeakAt,
      mapChunkKey: mapChunkKey, MAP_DCHUNK: MAP_DCHUNK, MAP_CHUNK_KEEP: MAP_CHUNK_KEEP,
      drawTerrainChunks: drawTerrainChunks,
      // бой и отряд
      runStart: runStart, openExit: openExit, nextArea: nextArea, findExitSpot: findExitSpot,
      abilChoices: abilChoices, applyAbilityPick: applyAbilityPick, abilityDef: abilityDef, heroSkill: heroSkill,
      step: step, stepPlay: stepPlay, render: render, spawnAll: spawnAll,
      spawnMonster: spawnMonster, spawnBoss: spawnBoss, damageMonster: damageMonster, killMonster: killMonster,
      hurtHero: hurtHero, heroNew: heroNew, heroStats: heroStats, heroGainXp: heroGainXp, heroSpend: heroSpend,
      heroEquip: heroEquip, heroTryCast: heroTryCast, updateHeroes: updateHeroes, updateMonsters: updateMonsters,
      updateProjectiles: updateProjectiles, switchLeader: switchLeader, doInteract: doInteract,
      // крафт/квесты
      lootAdd: lootAdd, doCraft: doCraft, recipeReady: recipeReady, recipeHero: recipeHero,
      questCheck: questCheck, questProgress: questProgress, giveReward: giveReward,
      // ввод
      onKeyDownRpg: onKeyDownRpg, rpgKeyDown: rpgKeyDown, rpgPointerDown: rpgPointerDown,
      rpgPointerMove: rpgPointerMove, rpgPointerUp: rpgPointerUp, uiAct: uiAct, monsterAtScreen: monsterAtScreen, mouseTile: mouseTile,
      aimDir: aimDir, screenDirToTile: screenDirToTile, playerMoveVec: playerMoveVec, playerUpdate: playerUpdate,
      MOUSE_BINDS: MOUSE_BINDS, mouseBindOf: mouseBindOf, mouseBindName: mouseBindName, mouseBindCycle: mouseBindCycle,
      startSkillOf: startSkillOf,
      drawAimIndicator: drawAimIndicator, propLayer: propLayer,
      // сенсорное управление (touch.js)
      rpgTouchDown: typeof rpgTouchDown === 'function' ? rpgTouchDown : null,
      rpgTouchMove: typeof rpgTouchMove === 'function' ? rpgTouchMove : null,
      rpgTouchUp: typeof rpgTouchUp === 'function' ? rpgTouchUp : null,
      drawTouchUI: typeof drawTouchUI === 'function' ? drawTouchUI : null,
      RTOUCH: typeof RTOUCH !== 'undefined' ? RTOUCH : null,
      // редактор зданий (builder.js)
      builderEnter: typeof builderEnter === 'function' ? builderEnter : null,
      builderStep: typeof builderStep === 'function' ? builderStep : null,
      builderApply: typeof builderApply === 'function' ? builderApply : null,
      builderClick: typeof builderClick === 'function' ? builderClick : null,
      builderKey: typeof builderKey === 'function' ? builderKey : null,
      bd: typeof bd !== 'undefined' ? bd : null,
      // сеть
      net: typeof net !== 'undefined' ? net : null, netEnter: netEnter, netLeave: netLeave,
      netHostCreate: netHostCreate, netHostAccept: netHostAccept, netHostStart: netHostStart,
      netBuildSnap: netBuildSnap, netClientRun: netClientRun, netApplySnap: netApplySnap, netOnMsg: netOnMsg,
      netTick: netTick, netKey: netKey, netClick: netClick, netClientPlay: netClientPlay, netClientInput: netClientInput,
      netHeroUpdate: netHeroUpdate, netDiagText: netDiagText, netClassPick: netClassPick,
      // редакторы
      editorEnter: editorEnter, editorStep: editorStep, editorApply: editorApply, editorClick: editorClick,
      editorExport: editorExport, editorImport: editorImport, editorKey: editorKey, ed: ed,
      editorMapJS: editorMapJS, editorParseMapText: editorParseMapText, edIsPc: edIsPc,
      charEditEnter: charEditEnter, ce: ce, ceAct: ceAct, charEditClick: charEditClick, CE_ITEMS: CE_ITEMS,
      tuneGetVal: tuneGetVal, tuneSetVal: tuneSetVal, tuneSave: tuneSave, tuneLoad: tuneLoad, tuneReset: tuneReset,
      tuneSnapshot: tuneSnapshot, tuneApply: tuneApply, rsfx: rsfx,
      // модели: варианты, размеры, хитбокс (общие помощники core.js) и файл-пресет редактора
      rpgModelOf: rpgModelOf, rpgModelBase: rpgModelBase, rpgModelVariants: rpgModelVariants, rpgModelInfo: rpgModelInfo,
      rpgSprBox: rpgSprBox, rpgSizeK: rpgSizeK, rpgHeadPx: rpgHeadPx, rpgHitR: rpgHitR, rpgBodyR: rpgBodyR,
      cePresetJS: cePresetJS, ceParsePresetText: ceParsePresetText, drawCharCompare: drawCharCompare
    };
  }
  if (typeof window !== 'undefined' && window.requestAnimationFrame) window.requestAnimationFrame(rpgLoop);
}
rpgInit();

