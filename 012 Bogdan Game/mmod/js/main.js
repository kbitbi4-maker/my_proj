/* ===================== MMO-КЛИЕНТ: ЗАПУСК, ЛОББИ И ВВОД (mmod/js/main.js) ===================== */
// Лобби — HTML-панель над канвой (имя, класс-герой, карта шарда; адрес шарда подставляется сам); в мире — клавиатура WASD/стрелки.
// Цикл кадров: mmoStep (ввод 15 Гц + предсказание) → mmoRender (движок «Ролевой»). Esc — выйти к выбору шарда.
'use strict';
let mmoLastTs = 0, mmoFpsN = 0, mmoFpsT = 0;

function mmoStoreGet(k, def) { try { const v = localStorage.getItem(k); return v == null ? def : v; } catch (e) { return def; } }
function mmoStoreSet(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* приватный режим */ } }
function mmoEl(id) { return document.getElementById(id); }

// Адрес шарда клиент подставляет сам (поле «ШАРД» в лобби скрыто): ?s=<хост> из ссылки → MMO_SHARD_DEF на https (GitHub Pages)
// → локальный ws://localhost:8088/ws. Перебор: первый шард, приславший своего героя (0x12), становится текущим.
const MMO_SHARD_DEF = ['wss://bogdanmmo.serveo.net', 'wss://bogdanmmo.serveousercontent.com'];
const MMO_SHARD_T = 4;                   // сколько ждать ответа шарда, с (потом — следующий адрес)
let mmoShardT = 0, mmoShardTry = null;
function mmoShardParam() { try { return (new URLSearchParams(location.search).get('s') || '').trim(); } catch (e) { return ''; } }
function mmoShardAuto() {                // адрес для поля лобби
  const p = mmoShardParam();
  if (p) return p;
  if (location.protocol === 'https:') return MMO_SHARD_DEF[0];
  return mmoStoreGet('mmo_url', 'ws://localhost:8088/ws');
}
function mmoShardList() {                // очередь адресов для подключения
  const p = mmoShardParam();
  if (p) return [p];
  if (location.protocol === 'https:') return MMO_SHARD_DEF.slice();
  const f = mmoEl('mmUrl');
  return [((f && f.value) || '').trim() || mmoStoreGet('mmo_url', 'ws://localhost:8088/ws')];
}
function mmoShardStop() { if (mmoShardT) { clearTimeout(mmoShardT); mmoShardT = 0; } mmoShardTry = null; }
function mmoShardGo(opt) {
  mmoShardStop();
  mmoShardTry = { list: mmoShardList(), i: 0, opt: opt, err: '' };
  mmoShardNext();
}
function mmoShardNext() {
  const t = mmoShardTry, msgEl = mmoEl('mmMsg');
  if (!t) return;
  mmoShardT = 0;
  while (t.i < t.list.length && !mmoUrlNorm(t.list[t.i])) t.i++;
  if (t.i >= t.list.length) {              // никто не ответил — показать поле «ШАРД» для ручного адреса
    const last = t.err || mmo.err || 'шард не ответил';
    mmoShardTry = null;
    mmoClose();
    mmo.err = last + ' — впишите адрес шарда вручную';
    msgEl.textContent = mmo.err;
    const row = mmoEl('mmUrlRow'); if (row) row.style.display = '';
    return;                                // лобби покажет mmoFrame (display flex + сообщение)
  }
  const u = mmoUrlNorm(t.list[t.i]);
  t.i++;
  msgEl.textContent = 'подключение к ' + u + ' …';
  if (!mmoConnect({ url: u, id: t.opt.id, name: t.opt.name, cls: t.opt.cls, map: t.opt.map })) {
    t.err = mmo.err || ('адрес не принят: ' + u);
    mmoShardNext();
    return;
  }
  mmoStoreSet('mmo_url', t.list[t.i - 1]);
  mmoEl('lobby').style.display = 'none';
  mmoShardT = setTimeout(function () {     // шард молчит — пробуем следующий адрес
    if (mmoShardTry !== t) return;
    if (mmo.phase === 'play') { mmoShardTry = null; mmoShardT = 0; return; }
    t.err = mmo.err || ('нет ответа от ' + u);
    mmoShardNext();
  }, MMO_SHARD_T * 1000);
}

// Классы (из HERO_CLASSES «Ролевой») и карты шарда (MMO_MAPS) — кнопками в панели лобби
function mmoLobbyBuild() {
  const box = mmoEl('mmCls');
  if (box && !box.firstChild) {
    const list = mmoClsList();
    for (let i = 0; i < list.length; i++) (function (id) {
      const c = HERO_CLASSES[id] || {};
      const b = document.createElement('button');
      b.type = 'button'; b.setAttribute('data-cls', id); b.textContent = c.name || id;
      b.title = (c.role || '') + ' · бег ' + (c.speed || 5.8);
      b.addEventListener('click', function () { mmoPickCls(id); });
      box.appendChild(b);
    })(list[i]);
  }
  const mapSel = mmoEl('mmMap');
  if (mapSel && !mapSel.firstChild) {
    for (const k in MMO_MAPS) {
      const o = document.createElement('option');
      o.value = k; o.textContent = MMO_MAPS[k].name + ' ' + MMO_MAPS[k].w + '×' + MMO_MAPS[k].h;
      mapSel.appendChild(o);
    }
  }
  const url = mmoEl('mmUrl');
  if (url && !url.value) url.value = mmoShardAuto();
  const urow = mmoEl('mmUrlRow');        // адрес известен — строку «ШАРД» не показываем
  if (urow) urow.style.display = (url && url.value) ? 'none' : '';
  const nm = mmoEl('mmName');
  if (nm && !nm.value) nm.value = mmoStoreGet('mmo_name', 'Герой');
  if (mapSel) { const m = mmoStoreGet('mmo_map', MMO_MAP_DEF); if (MMO_MAPS[m]) mapSel.value = m; }
}
function mmoPickCls(id) {
  mmo.cls = id;
  const box = mmoEl('mmCls');
  if (!box) return;
  const btns = box.children;
  for (let i = 0; i < btns.length; i++) {
    const on = btns[i].getAttribute('data-cls') === id;
    if (on) btns[i].classList.add('sel'); else btns[i].classList.remove('sel');
  }
}
// Показать лобби (и закрыть соединение, если было)
function mmoLobbyOpen(msg) {
  mmoShardStop();
  mmoClose();
  mmo = mmoNew();
  mmo.phase = 'lobby';
  mmoLobbyBuild();
  mmoPickCls(mmoStoreGet('mmo_cls', 'warrior'));
  mmoEl('lobby').style.display = 'flex';
  mmoEl('mmMsg').textContent = msg || '';
}
function mmoGo() {
  const nm = (mmoEl('mmName').value || '').trim() || 'Герой';
  const mapSel = mmoEl('mmMap');
  const mapName = mapSel ? mapSel.value : MMO_MAP_DEF;
  const cls = mmo.cls || 'warrior';
  mmoStoreSet('mmo_name', nm); mmoStoreSet('mmo_map', mapName); mmoStoreSet('mmo_cls', cls);
  // id героя постоянный: шард хранит героя (sqlite) и возвращает его на прежнее место
  let cid = mmoStoreGet('mmo_id', '');
  if (!cid) { cid = 'w' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); mmoStoreSet('mmo_id', cid); }
  mmoShardGo({ id: cid, name: nm, cls: cls, map: mapName });
}

// Клавиши движения: биты маски 1/2/4/8 = W/S/A/D (как kwMove шарда)
function mmoKeyMove(e, down) {
  switch (e.code) {
    case 'KeyW': case 'ArrowUp': mmo.keys.up = down; return true;
    case 'KeyS': case 'ArrowDown': mmo.keys.down = down; return true;
    case 'KeyA': case 'ArrowLeft': mmo.keys.left = down; return true;
    case 'KeyD': case 'ArrowRight': mmo.keys.right = down; return true;
  }
  return false;
}
function mmoKeyDown(e) {
  if (mmo.phase === 'lobby') return;             // в лобби печатают в полях — клавиши не перехватываем
  if (e.code === 'Escape') { mmoLobbyOpen(''); return; }
  if (mmo.phase === 'play' && mmoKeyMove(e, true) && e.preventDefault) e.preventDefault();
}
function mmoKeyUp(e) {
  if (mmoKeyMove(e, false) && e.preventDefault) e.preventDefault();
}
function mmoKeysClear() { const k = mmo.keys; k.up = k.down = k.left = k.right = false; }

function mmoFrame(ts) {
  const now = ts || 0;
  let dt = mmoLastTs ? (now - mmoLastTs) / 1000 : 0;
  mmoLastTs = now;
  if (!(dt > 0)) dt = 1 / 60;
  if (dt > 0.1) dt = 0.1;
  mmoFpsN++; mmoFpsT += dt;
  if (mmoFpsT >= 0.5) { mmo.fps = mmoFpsN / mmoFpsT; mmoFpsN = 0; mmoFpsT = 0; }
  mmoStep(dt);
  mmoRender(dt);
  // перебор адресов шарда: подключились — стоп; шард закрыл сокет — сразу следующий адрес
  if (mmoShardTry && mmo.phase === 'play') mmoShardStop();
  else if (mmoShardTry && mmo.phase === 'lobby') {
    if (!mmoShardTry.err) mmoShardTry.err = mmo.err;
    mmoShardNext();
  }
  const lb = mmoEl('lobby');                     // связь оборвалась — вернуть панель с сообщением
  if (mmo.phase === 'lobby' && lb && lb.style.display === 'none') {
    lb.style.display = 'flex';
    mmoEl('mmMsg').textContent = mmo.err || 'отключено от шарда';
  }
  window.requestAnimationFrame(mmoFrame);
}

function mmoInit() {
  canvas = mmoEl('game');
  ctx = canvas.getContext('2d');
  mmoLobbyOpen('');
  mmoEl('mmGo').addEventListener('click', mmoGo);
  const fields = [mmoEl('mmUrl'), mmoEl('mmName')];
  for (let i = 0; i < fields.length; i++) if (fields[i]) fields[i].addEventListener('keydown', function (e) {
    if (e.code === 'Enter') mmoGo();
  });
  window.addEventListener('keydown', mmoKeyDown);
  window.addEventListener('keyup', mmoKeyUp);
  window.addEventListener('blur', mmoKeysClear);
  window.requestAnimationFrame(mmoFrame);
}
if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mmoInit);
  else mmoInit();
}
