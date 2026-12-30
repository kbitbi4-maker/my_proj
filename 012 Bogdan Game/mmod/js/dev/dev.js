/* ===================== MMO-КЛИЕНТ: DEV-РЕЖИМ — РЕДАКТОРЫ ЧЕРЕЗ HTTP-API ШАРДА (mmod/js/dev/dev.js) ===================== */
// Включается только на ПК, где поднят шард: GET /dev/info → dev:1 и принятый токен (server/data/dev_token,
// печатается шардом при старте; клиент хранит его в localStorage mmo_devtok). Через туннель dev выключен (KM_DEV=0).
// Правки идут В ЖИВОЙ ШАРД: POST /dev/map (карта v3 → 0x15/0x12/0x13 + файл maps/<карта>.json),
// POST /dev/tune (таблицы персонажей → 0x16/0x19 + tune.json), POST /dev/model (вариант модели → 0x19).
// Скрипты редакторов (js/dev/editor.js, builder.js, charedit.js) подгружаются ЛЕНИВО при первом входе —
// в обычной игре они не загружаются. Редакторы «Ролевой» работают по состоянию rg (map/keys/mouse/btns/t) —
// dev-режим держит свой rg-совместимый объект, им пользуются uiBtn/panelBox/карта/отмена правок.
const MMO_DEV_TOKEN_KEY = 'mmo_devtok';
const MMO_DEV_HTTP_DEF = 'http://localhost:8088';          // локальный шард (server/server.js)
const MMO_DEV_SCRIPTS = ['js/dev/editor.js', 'js/dev/builder.js', 'js/dev/charedit.js'];
const mmoDevLoaded = {};
let mmodev = mmoDevNew();
function mmoDevNew() {
  return { on: false, avail: false, tokenOk: false, base: '', token: '', mapName: '', ver: '', err: '',
           msg: '', msgT: 0, t: 0, loading: false, probed: false };
}
// rg «Ролевой» для редакторов dev-режима: кнопки (rg.btns), курсор (rg.mouse), клавиши (rg.keys), часы (rg.t), карта
var rg = {
  state: '', t: 0, map: null, keys: Object.create(null),
  mouse: { x: 400, y: 225, down: false, attack: false, held: { lmb: '', rmb: '' } },
  mouseLive: false, netAim: null, btns: [], menu: '', heroes: [], leader: 0, monsters: [], fx: [], floats: [],
  loot: { gold: 0, mats: {} }, opened: {}, killsTotal: 0, questIdx: 0, msg: '', msgT: 0, shake: 0,
  touch: { on: false, mv: { x: 0, y: 0 }, aim: { x: 0, y: 0 }, aimActive: false, atk: false, atkBtn: false, q: false, e: false, r: false, ptrs: {} }
};

// Базовый адрес HTTP-API шарда: ?dev=<url> → своя страница (http/https, не GitHub Pages) → локальный шард
function mmoDevBase() {
  try {
    const p = (new URLSearchParams(location.search).get('dev') || '').trim();
    if (p) return p.replace(/\/+$/, '');
  } catch (e) { /* нет параметров ссылки */ }
  if (typeof location !== 'undefined' && /^https?:$/.test(location.protocol) && location.origin && !/github\.io$/i.test(location.hostname || ''))
    return location.origin;
  return MMO_DEV_HTTP_DEF;
}
// Запрос к dev-API шарда (fetch с токеном) → Promise<json|null>; без fetch (headless) — null
function mmoDevHttp(path, method, body) {
  if (typeof fetch !== 'function') return Promise.resolve(null);
  const opt = { method: method || 'GET', headers: {} };
  if (mmodev.token) opt.headers['x-dev-token'] = mmodev.token;
  if (body !== undefined) { opt.headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(body); }
  return fetch(mmodev.base + path, opt)
    .then(function (r) { return r.json ? r.json().catch(function () { return null; }) : null; })
    .catch(function () { return null; });
}
// Проба шарда: жив ли dev-API (avail) и принят ли токен (tokenOk) → кнопка «РЕДАКТОР» в лобби и паузе
function mmoDevProbe(cb) {
  mmodev.base = mmoDevBase();
  mmodev.token = mmoStoreGet(MMO_DEV_TOKEN_KEY, '') || '';
  const q = mmodev.token ? ('?t=' + encodeURIComponent(mmodev.token)) : '';
  return mmoDevHttp('/dev/info' + q).then(function (j) {
    mmodev.probed = true;
    mmodev.avail = !!(j && j.dev === 1);
    if (mmodev.avail && typeof mmoHostMark === 'function') mmoHostMark('dev');   // dev-API отвечает только локалхосту — это ПК с шардом
    mmodev.tokenOk = !!(j && j.ok === 1);
    if (j && j.map) mmodev.mapName = j.map;
    if (j && j.ver) mmodev.ver = j.ver;
    mmodev.err = (!mmodev.avail && j && j.err) ? j.err : '';
    mmoDevVerSync();
    if (cb) cb();
    return j;
  });
}
// Кнопка лобби «РЕДАКТОР»: видна только на ПК-хосте и при живом /dev/info (нет шарда рядом — скрыта)
function mmoDevVerSync() {
  const b = (typeof mmoEl === 'function') ? mmoEl('mmoDev') : null;
  if (!b) return;
  const host = (typeof mmoHostOn === 'function') && mmoHostOn();
  b.style.display = (host && mmodev.avail) ? '' : 'none';
  b.textContent = mmodev.tokenOk ? '⚒ РЕДАКТОР (DEV)' : '⚒ РЕДАКТОР (НУЖЕН ТОКЕН)';
  b.title = mmodev.avail ? ('dev-API шарда ' + mmodev.ver + ' · карта ' + mmodev.mapName) : (mmodev.err || 'dev-режим недоступен');
}
function mmoDevMsg(txt) {
  mmodev.msg = String(txt || ''); mmodev.msgT = 4.5;
  if (rg.state === 'editor' && typeof ed !== 'undefined') { ed.msg = mmodev.msg; ed.msgT = 4.5; }
  if (rg.state === 'build' && typeof bd !== 'undefined') { bd.msg = mmodev.msg; bd.msgT = 4.5; }
  if (rg.state === 'charedit' && typeof ce !== 'undefined') { ce.msg = mmodev.msg; ce.msgT = 4.5; }
}

// Ленивая загрузка скриптов редакторов (по одному, с запоминанием загруженных): в обычной игре их нет
function mmoDevScriptsLoaded() {
  for (let i = 0; i < MMO_DEV_SCRIPTS.length; i++) if (!mmoDevLoaded[MMO_DEV_SCRIPTS[i]]) return false;
  return typeof editorEnter === 'function' && typeof builderEnter === 'function' && typeof charEditEnter === 'function';
}
function mmoDevLoadScripts(cb) {
  if (mmoDevScriptsLoaded()) { cb(); return; }
  let i = 0;
  const step = function () {
    while (i < MMO_DEV_SCRIPTS.length && mmoDevLoaded[MMO_DEV_SCRIPTS[i]]) i++;
    if (i >= MMO_DEV_SCRIPTS.length) { cb(); return; }
    const src = MMO_DEV_SCRIPTS[i];
    let s = null;
    try { s = document.createElement('script'); } catch (e) { s = null; }
    if (!s || !document.body) { mmoDevMsg('РЕДАКТОРЫ НЕДОСТУПНЫ В ЭТОМ ОКРУЖЕНИИ'); return; }
    s.src = src;
    s.onload = function () { mmoDevLoaded[src] = 1; step(); };
    s.onerror = function () { mmoDevMsg('НЕ ЗАГРУЖЕН СКРИПТ РЕДАКТОРА: ' + src); };
    document.body.appendChild(s);
  };
  step();
}
// Вход в dev-режим: токен (если ещё не принят) → полная карта шарда (GET /dev/map) → редактор уровней
function mmoDevEnter() {
  if (mmodev.on || mmodev.loading) return;
  if (typeof mmoHostOn === 'function' && !mmoHostOn()) { mmoDevMsg('РЕДАКТОР ТОЛЬКО НА ПК, ГДЕ РАЗВЁРНУТ ШАРД'); return; }
  if (!mmodev.avail) { mmoDevProbe(function () { if (mmodev.avail) mmoDevEnter(); }); return; }
  if (!mmodev.tokenOk) {
    let t = '';
    try { t = (window.prompt('ТОКЕН /dev — печатает шард при старте (файл server/data/dev_token)') || '').trim(); } catch (e) { t = ''; }
    if (!t) return;
    mmoStoreSet(MMO_DEV_TOKEN_KEY, t);
    mmodev.token = t;
    mmoDevProbe(function () { if (mmodev.tokenOk) mmoDevEnter(); else mmoDevMsg('ТОКЕН НЕ ПРИНЯТ ШАРДОМ'); });
    return;
  }
  mmodev.loading = true;
  mmoDevMsg('ЗАГРУЗКА КАРТЫ С ШАРДА…');
  mmoDevLoadScripts(function () {
    mmoDevHttp('/dev/map?name=' + encodeURIComponent(mmodev.mapName || 'war')).then(function (j) {
      mmodev.loading = false;
      if (!j || !j.ok || !j.map) { mmoDevMsg('КАРТА НЕ ПОЛУЧЕНА: ' + ((j && j.err) || 'шард не ответил')); return; }
      const m = mapFromJSON(j.map);
      if (!m) { mmoDevMsg('КАРТА НЕ РАЗОБРАНА (нужен формат v3)'); return; }
      rg.map = m;
      mmodev.on = true;
      if (typeof mmoFitScreen === 'function') mmoFitScreen();   // редакторы рисуются в своих 800×450
      mmodev.t = 0;
      mmoKeysClear();
      mmo.menu = '';
      const lb = mmoEl('lobby');
      if (lb) lb.style.display = 'none';                  // канва dev-режима поверх игры/лобби
      mmoDevOpen('editor');
      mmoDevMsg('DEV-РЕЖИМ: карта шарда «' + m.name + '» ' + m.w + 'x' + m.h + ' · правки — «ПРИМЕНИТЬ НА ШАРД»');
    });
  });
}
// Переключение экранов dev-режима: devmenu | editor | build | charedit (состояние — в rg.state)
function mmoDevOpen(state) {
  rg.btns.length = 0;
  rg.state = state;
  if (state === 'editor') { if (typeof editorEnter === 'function') editorEnter(); }
  else if (state === 'build') { if (typeof builderEnter === 'function') builderEnter(); }
  else if (state === 'charedit') { if (typeof charEditEnter === 'function') charEditEnter(); }
  rg.state = state;
}
function mmoDevExit() {
  mmodev.on = false; mmodev.loading = false;
  if (typeof mmoFitScreen === 'function') mmoFitScreen();     // игра снова на всё окно
  rg.state = ''; rg.map = null; rg.btns.length = 0; rg.keys = Object.create(null);
  const lb = mmoEl('lobby');
  if (lb && mmo.phase === 'lobby') lb.style.display = 'flex';
  mmoSay('РЕДАКТОР ЗАКРЫТ — ПРАВКИ УЖЕ НА ШАРДЕ', 3);
}
// «ПРИМЕНИТЬ» карты: POST /dev/map (шард рассылает 0x15/0x12/0x13 и пишет server/data/maps/<карта>.json)
function mmoDevApplyMap(owner) {
  if (!rg.map) return;
  const json = mapToJSON(rg.map);
  if (owner) { owner.msg = 'ОТПРАВКА КАРТЫ НА ШАРД…'; owner.msgT = 3; }
  mmoDevHttp('/dev/map', 'POST', { map: json }).then(function (j) {
    if (j && j.ok) {
      mmoDevMsg('КАРТА ПРИМЕНЕНА НА ШАРДЕ: чанков ' + j.chunks + ', спавнов ' + j.spawns + ', монстров ' + j.mons +
        ' за ' + j.ms + ' мс · файл ' + (j.file || 'не записан'));
      rsfx.craft();
    } else mmoDevMsg('КАРТА НЕ ПРИМЕНЕНА: ' + ((j && j.err) || 'шард не ответил'));
  });
}
// «ПРИМЕНИТЬ» таблиц персонажей: POST /dev/tune (шард пересчитывает живых монстров/героев, шлёт 0x16 и 0x19)
function mmoDevApplyTune(owner) {
  const snap = (typeof tuneSnapshot === 'function') ? tuneSnapshot() : null;
  if (!snap) return;
  if (owner) { owner.msg = 'ОТПРАВКА ТАБЛИЦ НА ШАРД…'; owner.msgT = 3; }
  mmoDevHttp('/dev/tune', 'POST', { tune: snap }).then(function (j) {
    if (j && j.ok) {
      mmoDevMsg('ТАБЛИЦЫ ПРИМЕНЕНЫ НА ШАРДЕ: полей ' + j.fields + ' за ' + j.ms + ' мс · файл ' + (j.file || 'не записан'));
      rsfx.craft();
    } else mmoDevMsg('ТАБЛИЦЫ НЕ ПРИМЕНЕНЫ: ' + ((j && j.err) || 'шард не ответил'));
  });
}

// ---- Кадр dev-режима (вместо кадра игры): экран редактора/меню + сообщение; true — кадр занят dev-режимом ----
function mmoDevActive() { return mmodev.on; }
function mmoDevFrame(dt) {
  if (!(dt > 0)) dt = 1 / 60;
  mmodev.t += dt; rg.t = mmodev.t;
  if (mmodev.msgT > 0) mmodev.msgT -= dt;
  rg.btns.length = 0;
  const st = rg.state;
  if (st === 'editor' && typeof editorStep === 'function') { editorStep(dt); drawEditor(); }
  else if (st === 'build' && typeof builderStep === 'function') { builderStep(dt); drawBuild(); }
  else if (st === 'charedit' && typeof drawCharEdit === 'function') { drawCharEdit(dt); }
  else mmoDevDrawMenu();
  return true;
}
// Меню dev-режима: выбор редактора (уровни / здания / персонажи и баланс) и выход
function mmoDevDrawMenu() {
  ctx.fillStyle = '#070a0d';
  ctx.fillRect(0, 0, RW, RH);
  drawEmbers();
  const px = 200, py = 70, pw = 400, ph = 310;
  panelBox(px, py, pw, ph, 'DEV-РЕЖИМ ШАРДА: РЕДАКТОРЫ');
  text('шард ' + (mmodev.ver || '?') + ' · карта ' + (mmodev.mapName || '?') + (rg.map ? (' ' + rg.map.w + 'x' + rg.map.h) : ''),
    px + pw / 2, py + 32, 8, '#9fb3c8', 'center');
  uiBtn(px + 30, py + 56, pw - 60, 34, 'УРОВНИ (ТЕРРЕЙН, ОБЪЕКТЫ, СПАВНЫ)', 'devGo', 'editor', { size: 9 });
  uiBtn(px + 30, py + 96, pw - 60, 34, 'ЗДАНИЯ (ДОМА, ЗАЛЫ, КРЫШИ)', 'devGo', 'build', { size: 9 });
  uiBtn(px + 30, py + 136, pw - 60, 34, 'ПЕРСОНАЖИ И БАЛАНС (СТАТЫ, МОДЕЛИ)', 'devGo', 'charedit', { size: 9 });
  wrapText('Правки идут в живой шард: «ПРИМЕНИТЬ НА ШАРД» в редакторе → клиенты получают 0x15/0x16/0x19, ' +
    'файлы — server/data/maps/<карта>.json и server/data/tune.json. В обычной игре редакторы не загружаются.',
    px + 30, py + 182, pw - 60, 11, 8, '#7f95ae');
  uiBtn(px + 30, py + ph - 44, pw - 60, 30, 'ВЫХОД ИЗ DEV-РЕЖИМА (Esc)', 'devExit', null, { size: 9 });
  if (mmodev.msgT > 0 && mmodev.msg) text(mmodev.msg, RW / 2, 40, 10, '#ffe66a', 'center');
}
function mmoDevMenuAct(b) {
  if (!b) return false;
  if (b.act === 'devGo') { mmoDevOpen(b.data); rsfx.ui(); return true; }
  if (b.act === 'devExit') { mmoDevExit(); return true; }
  return false;
}
function mmoDevHitBtn(pt) {
  for (let i = rg.btns.length - 1; i >= 0; i--) {
    const b = rg.btns[i];
    if (pt.x >= b.x && pt.x <= b.x + b.w && pt.y >= b.y && pt.y <= b.y + b.h) return b;
  }
  return null;
}

// ---- Ввод dev-режима (из обработчиков main.js): клавиши и указатель ----
// Возвращает true, если событие поглощено dev-режимом (игре оно не идёт).
function mmoDevKey(code, down) {
  if (!mmodev.on) return false;
  if (code === 'Escape' && down) {
    if (rg.state === 'devmenu') mmoDevExit();
    else if (rg.state === 'editor' && typeof editorKey === 'function') editorKey('Escape');
    else if (rg.state === 'build' && typeof builderKey === 'function') builderKey('Escape');
    else if (rg.state === 'charedit') rg.state = 'devmenu';
    else rg.state = 'devmenu';
    if (typeof rsfx !== 'undefined') rsfx.ui();
    return true;
  }
  rg.keys[code] = !!down;
  if (!down) return true;
  if (rg.state === 'editor' && typeof editorKey === 'function') editorKey(code);
  else if (rg.state === 'build' && typeof builderKey === 'function') builderKey(code);
  else if (rg.state === 'charedit' && typeof ce !== 'undefined') {
    if (code === 'ArrowLeft') ceAct({ act: 'ceAnimPrev' });
    else if (code === 'ArrowRight') ceAct({ act: 'ceAnimNext' });
    else if (code === 'Space' || code === 'Enter') ceAct({ act: 'cePause' });
    else if (code === 'KeyF') ceAct({ act: 'ceFrames' });
  }
  return true;
}
// Указатель: type 'down'|'move'|'up', pt {x,y} в 800x450, button 0 ЛКМ / 2 ПКМ
function mmoDevPtr(type, pt, button) {
  if (!mmodev.on) return false;
  rg.mouse.x = pt.x; rg.mouse.y = pt.y;
  if (type === 'down') {
    rg.mouse.down = true;
    if (rg.state === 'editor' && typeof editorClick === 'function') editorClick(pt, button === 2);
    else if (rg.state === 'build' && typeof builderClick === 'function') builderClick(pt, button === 2);
    else if (rg.state === 'charedit' && typeof charEditClick === 'function') charEditClick(pt);
    else if (rg.state === 'devmenu') mmoDevMenuAct(mmoDevHitBtn(pt));
  } else if (type === 'move') {
    if (rg.state === 'build' && typeof builderMove === 'function') builderMove(pt);
  } else if (type === 'up') {
    rg.mouse.down = false;
    if (rg.state === 'build' && typeof builderUp === 'function') builderUp();
  }
  return true;
}
// Колесо мыши в редакторе уровней — размер кисти (как в офлайн-редакторе)
function mmoDevWheel(dir) {
  if (!mmodev.on) return false;
  if (rg.state === 'editor' && typeof ed !== 'undefined') {
    ed.brush = clamp((ed.brush | 0) + (dir > 0 ? 2 : -2), 1, 5); if (ed.brush % 2 === 0) ed.brush--;
    if (typeof rsfx !== 'undefined') rsfx.ui();
  }
  return true;
}


