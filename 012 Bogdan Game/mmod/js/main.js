/* ===================== MMO-КЛИЕНТ: ЗАПУСК, ЛОББИ И ВВОД (mmod/js/main.js) ===================== */
// Лобби — HTML-панель над канвой (поля: адрес шарда, имя, класс, карта шарда); в мире — клавиатура WASD/стрелки.
// Цикл кадров: mmoStep (ввод 15 Гц + предсказание) → mmoRender (движок «Ролевой»). Esc — выйти к выбору шарда.
'use strict';
let mmoLastTs = 0, mmoFpsN = 0, mmoFpsT = 0;

function mmoStoreGet(k, def) { try { const v = localStorage.getItem(k); return v == null ? def : v; } catch (e) { return def; } }
function mmoStoreSet(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* приватный режим */ } }
function mmoEl(id) { return document.getElementById(id); }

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
  if (url && !url.value) url.value = mmoStoreGet('mmo_url', (location.protocol === 'https:' ? '' : 'ws://localhost:8088/ws'));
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
  mmoClose();
  mmo = mmoNew();
  mmo.phase = 'lobby';
  mmoLobbyBuild();
  mmoPickCls(mmoStoreGet('mmo_cls', 'warrior'));
  mmoEl('lobby').style.display = 'flex';
  mmoEl('mmMsg').textContent = msg || '';
}
function mmoGo() {
  const msgEl = mmoEl('mmMsg');
  const url = (mmoEl('mmUrl').value || '').trim();
  const nm = (mmoEl('mmName').value || '').trim() || 'Герой';
  const mapSel = mmoEl('mmMap');
  const mapName = mapSel ? mapSel.value : MMO_MAP_DEF;
  const cls = mmo.cls || 'warrior';
  const u = mmoUrlNorm(url);
  if (!u) { msgEl.textContent = 'укажите адрес шарда: ws://localhost:8088/ws или wss://…'; return; }
  mmoStoreSet('mmo_url', url); mmoStoreSet('mmo_name', nm);
  mmoStoreSet('mmo_map', mapName); mmoStoreSet('mmo_cls', cls);
  // id героя постоянный: шард хранит героя (sqlite) и возвращает его на прежнее место
  let cid = mmoStoreGet('mmo_id', '');
  if (!cid) { cid = 'w' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); mmoStoreSet('mmo_id', cid); }
  msgEl.textContent = 'подключение к ' + u + ' …';
  if (!mmoConnect({ url: u, id: cid, name: nm, cls: cls, map: mapName })) {
    msgEl.textContent = mmo.err || 'не удалось подключиться';
    return;
  }
  mmoEl('lobby').style.display = 'none';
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
