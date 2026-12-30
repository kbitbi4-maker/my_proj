/* ===================== MMO-КЛИЕНТ: ЗАПУСК, ЛОББИ И ВВОД (mmod/js/main.js) ===================== */
// Лобби — HTML-панель над канвой (имя, класс-герой и стартовое умение, карта шарда; адрес шарда подставляется сам).
// В мире — управление как в «Ролевой»: WASD/стрелки — идти, ПРОБЕЛ — атака, Q/E/R — умения, клик по врагу — цель,
// ЛКМ/ПКМ — назначенные действия (панель «МЫШЬ»), F — действие (костёр/кузница/сундук), C/T/V/J — панели
// (герой / умения / кузница / квесты), Esc — меню, M — звук; на сенсоре — джойстики и кнопки (mmod/js/touch.js).
// Цикл кадров: mmoStep (ввод 15 Гц + предсказание + атака/умения) → mmoRender (движок «Ролевой» + HUD/панели).
'use strict';
let mmoLastTs = 0, mmoFpsN = 0, mmoFpsT = 0;
const MMO_BIND_KEY = 'mmo_mousebind';

function mmoStoreGet(k, def) { try { const v = localStorage.getItem(k); return v == null ? def : v; } catch (e) { return def; } }
function mmoStoreSet(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* приватный режим */ } }
function mmoEl(id) { return document.getElementById(id); }

// Адрес шарда клиент подставляет сам (поле «ШАРД» в лобби скрыто): ?s=<хост> из ссылки → MMO_SHARD_DEF на https (GitHub Pages)
// → ОБЪЯВЛЕНИЕ адреса в мини-MQTT (MMO_SHARD_TOPIC: server/pub.js шлёт {url, map, t} — годится и для случайного туннеля)
// → локальный ws://localhost:8088/ws. Пока шард молчит — автоповтор раз в MMO_SHARD_POLL с: адрес вписывать не нужно.
// Постоянные поддомены serveo (зарегистрированный ключ): bogdanmmo, запасные bogdanmmo2/bogdanmmo3 — pub.js берёт
// следующее имя, если прежнее ещё держит оборванная сессия serveo. Живой адрес клиент всё равно узнаёт из объявления.
const MMO_SHARD_DEF = ['wss://bogdanmmo.serveousercontent.com', 'wss://bogdanmmo2.serveousercontent.com',
  'wss://bogdanmmo.serveo.net', 'wss://bogdanmmo2.serveo.net', 'wss://bogdanmmo3.serveo.net'];
const MMO_SHARD_TOPIC = 'mmo3/shard/bogdanmmo';   // топик объявления адреса живого шарда (server/pub.js)
const MMO_SHARD_T = 4;                   // сколько ждать ответа шарда, с (потом — следующий адрес)
const MMO_SHARD_POLL = 15;               // пауза до нового круга поиска, с (шард подняли позже — подключимся сами)
const MMO_SHARD_AGE = 120000;            // объявление адреса старше — шард уже не там
const MMO_LOCAL_URL = 'ws://localhost:8088/ws';   // шард на этом же ПК: прямое подключение, без туннеля и задержки
const MMO_DIRECT_WIN = 'mmoDirectWin';   // окно игры, страницу которого отдаёт сам шард (прямое подключение, задержка по петле)
let mmoDirectSt = { ok: false, ver: '', port: 0, rtt: -1, at: 0 };   // последняя проба локального шарда (GET /status)
let mmoShardT = 0, mmoShardPoll = 0, mmoShardTry = null, mmoShardMq = null, mmoShardOpt = null, mmoShardFound = '';
function mmoShardParam() { try { return (new URLSearchParams(location.search).get('s') || '').trim(); } catch (e) { return ''; } }
// ПРЯМОЕ ПОДКЛЮЧЕНИЕ (галочка в лобби, localStorage mmo_local): локальный шард пробуется ПЕРВЫМ — и на https-странице
// (GitHub Pages), где иначе список адресов состоит только из туннелей, и при открытии игры по file://.
function mmoLocalOn() { return mmoStoreGet('mmo_local', '') === '1'; }
function mmoLocalSet(on) { mmoStoreSet('mmo_local', on ? '1' : '0'); }
function mmoUrlLocal(u) { return /^wss?:\/\/(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?(\/|$)/i.test(String(u || '')); }
function mmoPageOriginWs() {             // страницу отдал сам шард (http://localhost:8088/mmod/index.html) — шард на том же адресе
  if (typeof location === 'undefined' || location.protocol !== 'http:' || !location.host) return '';
  return 'ws://' + location.host + '/ws';
}
function mmoLocalStatusUrl() { return 'http://localhost:' + (mmoDirectSt.port || 8088) + '/status'; }
function mmoLocalPage() { return 'http://localhost:' + (mmoDirectSt.port || 8088) + '/mmod/index.html'; }
// Прямое окно: страницу игры отдал сам шард по локальному адресу (http://localhost:8088/mmod/index.html), а не
// https-страница/GitHub Pages и не файл с диска — соединение идёт на ws://localhost:8088/ws по петле (0 мс).
function mmoDirectOn() {
  const ws = mmoPageOriginWs();
  return !!ws && mmoUrlLocal(ws);
}
function mmoDirectSync() {               // кнопка «⚡ ОКНО ИГРЫ ПРЯМО С ШАРДА» в лобби: только на ПК-хосте и пока игра идёт не в окне шарда
  const b = mmoEl('mmDirect');
  const host = (typeof mmoHostOn === 'function') && mmoHostOn();
  if (b) b.style.display = (host && !mmoDirectOn()) ? 'block' : 'none';
}
// Проба локального шарда (GET /status: CORS *): строка #mmLocalSt в лобби, кнопка прямого окна и её состояние
function mmoLocalProbe() {
  const el = mmoEl('mmLocalSt');
  mmoDirectSync();
  if (!el) return;
  el.className = '';
  el.textContent = 'проверяю локальный шард…';
  if (typeof fetch !== 'function') { el.textContent = 'локальный шард: проверка недоступна'; return; }
  const t0 = mmoNowMs();
  fetch(mmoLocalStatusUrl(), { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (j) {
    if (!j || !j.ver) throw new Error('не шард');
    mmoDirectSt = { ok: true, ver: j.ver, port: j.port || 8088, rtt: Math.round(mmoNowMs() - t0), at: mmoNowMs() };
    if (typeof mmoHostMark === 'function') mmoHostMark('shard');   // шард на этом ПК — значит это ПК-хост (пульт, редактор)
    el.className = 'on';
    el.textContent = 'ЛОКАЛЬНЫЙ ШАРД РАБОТАЕТ: v' + j.ver + ', pid ' + (j.pid || '?') + ', игроков ' + (j.players | 0) +
      ', ответ ' + mmoDirectSt.rtt + ' мс' + (j.ver === MMOD_VER ? '' : ' (клиент ждёт ' + MMOD_VER + ')');
    mmoDirectSync();
  }).catch(function () {
    mmoDirectSt = { ok: false, ver: '', port: 0, rtt: -1, at: mmoNowMs() };
    el.textContent = 'локальный шард не отвечает — кнопка ⚡ поднимет его через пульт (или в консоли: node server/server.js)';
  });
}
// ⚡ ОКНО ИГРЫ ПРЯМО С ШАРДА (без пинга по роутерам): новая вкладка открывается на странице, которую отдаёт сам шард
// (http://localhost:8088/mmod/index.html), и подключается к ws://localhost:8088/ws по петле localhost — трафик не выходит
// из компьютера (ни туннеля serveo, ни https-страницы). Мир и герой те же: шард — один и тот же процесс, что и у туннеля.
// Шард не запущен, а пульт (server/agent.js) работает — кнопка сама поднимает шард локально и ждёт его /status.
function mmoDirectGo() {
  const msg = mmoEl('mmMsg');
  const say = function (s) { if (msg) msg.textContent = s; };
  if (mmoDirectOn()) { say('вы уже играете в окне шарда — задержка идёт по петле localhost'); return; }
  const url = mmoLocalPage();
  const openWin = function (u) { try { return window.open(u, MMO_DIRECT_WIN, 'width=1000,height=760'); } catch (e) { return null; } };
  if (mmoDirectSt.ok && (mmoNowMs() - mmoDirectSt.at) < 5000) {   // шард только что ответил — открываем сразу, без ожидания
    const w0 = openWin(url);
    if (!w0) location.href = url;                                  // окно заблокировано — заходим в этом же
    say('окно игры прямо с шарда открыто — задержка по петле localhost');
    return;
  }
  const w = openWin('about:blank');      // окно открываем СРАЗУ (в обработчике клика), адрес дадим после проверки шарда
  const go = function () {
    if (w) { try { w.location.href = url; } catch (e) { w.location = url; } } else location.href = url;
    say('окно игры прямо с шарда открыто — задержка по петле localhost');
  };
  const fail = function (s) { if (w) { try { w.close(); } catch (e) { /* уже закрыто */ } } say(s); };
  const probe = function () {
    return fetch(mmoLocalStatusUrl(), { cache: 'no-store' }).then(function (r) { return r.json(); })
      .then(function (j) { return !!(j && j.ver); }).catch(function () { return false; });
  };
  const wait = function (n) {             // ждём подъёма шарда (шагами по 0,5 с, до ~8 с)
    return probe().then(function (ok) {
      if (ok) return true;
      if (n <= 0) return false;
      return new Promise(function (res) { setTimeout(function () { res(wait(n - 1)); }, 500); });
    });
  };
  say('проверяю шард…');
  probe().then(function (ok) {
    if (ok) { go(); return; }
    if (typeof mmoAgentHttp !== 'function') { fail('шард не запущен — в консоли: node server/server.js'); return; }
    say('шард не запущен — поднимаю через пульт…');
    mmoAgentHttp('/agent/start', 'POST', { mode: 'local', dev: 1 }).then(function (j) {   // local, DEV=1: редакторы только с локалхоста
      if (!j || j.ok !== 1) {
        fail('локальный шард не отвечает и пульт не помог — в консоли: node server/server.js (пульт: node server/agent.js)');
        return null;
      }
      return wait(16).then(function (up) {
        if (up) go(); else fail('шард не поднялся за 8 с — смотрите лог в серверном окне (🖥 СЕРВЕР)');
      });
    });
  });
}
function mmoShardAuto() {                // адрес для поля лобби
  const p = mmoShardParam();
  if (p) return p;
  const po = mmoPageOriginWs();
  if (po) return po;
  if (mmoLocalOn()) return MMO_LOCAL_URL;
  if (location.protocol === 'https:') return MMO_SHARD_DEF[0];
  return mmoStoreGet('mmo_url', MMO_LOCAL_URL);
}
function mmoShardList() {                // очередь адресов для подключения
  const p = mmoShardParam();
  if (p) return [p];
  const l = [];
  const add = function (u) { u = String(u || '').trim(); if (u && l.indexOf(u) < 0) l.push(u); };
  const po = mmoPageOriginWs();
  if (po) add(po);                         // страницу отдал сам шард — он же на этом адресе
  if (mmoLocalOn()) add(MMO_LOCAL_URL);    // прямое подключение: шард на этом же ПК
  if (location.protocol === 'https:') {
    if (mmoShardFound) add(mmoShardFound); // живой туннель (из объявления)
    const f = mmoEl('mmUrl'), v = ((f && f.value) || '').trim();
    if (v) add(v);                         // адрес вписан вручную (или сохранён с прошлого раза)
    for (let i = 0; i < MMO_SHARD_DEF.length; i++) add(MMO_SHARD_DEF[i]);
    return l;
  }
  const f = mmoEl('mmUrl');
  add(((f && f.value) || '').trim() || mmoStoreGet('mmo_url', MMO_LOCAL_URL));
  add(MMO_LOCAL_URL);                      // запасной — локальный шард
  return l;
}
function mmoShardClrT() {
  if (mmoShardT) { clearTimeout(mmoShardT); mmoShardT = 0; }
  if (mmoShardPoll) { clearTimeout(mmoShardPoll); mmoShardPoll = 0; }
}
function mmoShardRescue() {              // обрыв связи в бою: вернуть панель лобби и переподключиться самим
  const lb = mmoEl('lobby');
  if (mmo.phase !== 'lobby' || !mmoShardOpt || mmoShardPoll || mmoShardTry) return false;
  if (!lb || lb.style.display !== 'none') return false;
  const o = mmoShardOpt;
  lb.style.display = 'flex';
  mmoEl('mmMsg').textContent = (mmo.err || 'связь с шардом потеряна') + ' — переподключение…';
  mmoShardPoll = setTimeout(function () { mmoShardPoll = 0; if (mmo.phase !== 'play') mmoShardGo(o); }, 2500);
  return true;
}
// Сторож обрыва: в скрытой вкладке requestAnimationFrame (mmoFrame) браузер останавливает, а связь теряется
// как раз когда игрок ушёл в другое окно (например, в серверный пульт и нажал «ПЕРЕЗАПУСК»). Таймеры работают
// и в фоне, поэтому переподключение идёт без кадров — к возврату в игру герой уже снова в мире.
setInterval(function () {
  if (typeof document !== 'undefined' && document.hidden) mmoShardRescue();
}, 1000);
function mmoShardMqStop() {              // отписка от объявлений адреса (mini-MQTT)
  const mq = mmoShardMq;
  mmoShardMq = null;
  if (!mq) return;
  mq.dead = true;
  if (mq.tid) { clearInterval(mq.tid); mq.tid = 0; }
  if (mq.ws) { try { mq.ws.close(); } catch (e) { /* уже закрыт */ } }
  mq.ws = null; mq.open = false;
}
function mmoShardStop() { mmoShardClrT(); mmoShardTry = null; mmoShardMqStop(); }
function mmoShardMqStart() {             // адрес живого туннеля от server/pub.js (только https-страница, без ?s=)
  if (mmoShardMq || typeof mqConnect !== 'function' || mmoShardParam()) return;
  if (typeof location === 'undefined' || location.protocol !== 'https:') return;
  mmoShardMq = mqConnect('mmoq' + Math.random().toString(36).slice(2, 8), function (mq) {
    mqSend(mq, 'sub', MMO_SHARD_TOPIC);
  }, function () { mmoShardMq = null; }, function (topic, payload) {
    if (topic !== MMO_SHARD_TOPIC) return;
    let d = null;
    try { d = JSON.parse(payload); } catch (e) { return; }       // пустой payload — объявление снято
    if (!d || !d.url || (d.t && Date.now() - d.t > MMO_SHARD_AGE)) return;   // устаревшее объявление пропускаем
    mmoShardAddr(String(d.url));
  });
}
function mmoShardAddr(raw) {              // адрес из объявления — пробуем сразу, не дожидаясь таймера
  const u = mmoUrlNorm(raw);
  if (!u || !mmoShardOpt || mmo.phase === 'play') return;
  mmoShardFound = raw;
  const t = mmoShardTry;
  if (!t) { mmoShardGo(mmoShardOpt, [raw]); return; }            // ждали повтора — подключаемся сразу
  if (t.list[t.i - 1] === raw) return;                           // этот адрес уже пробуем
  const j = t.list.indexOf(raw);
  if (j >= 0) t.list.splice(j, 1);
  t.list.splice(Math.max(0, t.i), 0, raw);
  mmoShardNext();
}
function mmoShardGo(opt, list) {
  mmoShardClrT();
  mmoShardOpt = opt;
  mmoShardTry = { list: (list || mmoShardList()).slice(), i: 0, opt: opt, err: '' };
  mmoShardMqStart();
  mmoShardNext();
}
function mmoShardNext() {
  const t = mmoShardTry, msgEl = mmoEl('mmMsg');
  if (!t) return;
  mmoShardT = 0;
  while (t.i < t.list.length && !mmoUrlNorm(t.list[t.i])) t.i++;
  if (t.i >= t.list.length) {              // никто не ответил — автоповтор (шард могли поднять позже)
    const last = t.err || mmo.err || 'шард не ответил';
    mmoShardTry = null;
    mmoClose();
    mmo.err = last + ' — шард не отвечает, автоповтор через ' + MMO_SHARD_POLL + ' с';
    msgEl.textContent = mmo.err;
    const row = mmoEl('mmUrlRow'); if (row) row.style.display = '';   // свой адрес можно вписать и вручную
    if (mmoShardOpt) mmoShardPoll = setTimeout(function () {          // ждём и пробуем снова (или сразу — по объявлению)
      mmoShardPoll = 0;
      if (mmoShardOpt && mmo.phase !== 'play') mmoShardGo(mmoShardOpt);
    }, MMO_SHARD_POLL * 1000);
    return;                                // лобби покажет mmoFrame (display flex + сообщение)
  }
  const u = mmoUrlNorm(t.list[t.i]);
  t.i++;
  msgEl.textContent = 'подключение к ' + u + ' …';
  if (!mmoConnect({ url: u, id: t.opt.id, name: t.opt.name, cls: t.opt.cls, sk: t.opt.sk, map: t.opt.map })) {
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

// Классы (HERO_CLASSES «Ролевой»), стартовое умение класса и карты шарда (MMO_MAPS) — кнопками/списками лобби
function mmoSkList(cls) {                // умения пула класса для выбора стартового (слот Q)
  const c = HERO_CLASSES[cls];
  return (c && c.abilities) ? c.abilities : [];
}
function mmoSkSync(cls, keep) {          // список «СТАРТОВОЕ УМЕНИЕ» по выбранному классу
  const sel = mmoEl('mmoSk');
  if (!sel) return;
  const list = mmoSkList(cls);
  const want = keep || mmoStoreGet('mmo_sk_' + cls, '');
  sel.innerHTML = '';
  for (let i = 0; i < list.length; i++) {
    const o = document.createElement('option');
    o.value = list[i].id; o.textContent = list[i].name;
    sel.appendChild(o);
  }
  let has = false;
  for (let i = 0; i < list.length; i++) if (list[i].id === want) has = true;
  if (has) sel.value = want;
  else if (list.length) sel.value = list[0].id;
}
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
  const locCb = mmoEl('mmLocal');        // галочка прямого подключения (шард на этом же ПК)
  if (locCb) locCb.checked = mmoLocalOn();
  const nm = mmoEl('mmName');
  if (nm && !nm.value) nm.value = mmoStoreGet('mmo_name', 'Герой');
  if (mapSel) { const m = mmoStoreGet('mmo_map', MMO_MAP_DEF); if (MMO_MAPS[m]) mapSel.value = m; }
  mmoSkSync(mmo.cls, null);
}
function mmoPickCls(id) {
  mmo.cls = id;
  const box = mmoEl('mmCls');
  if (box) {
    const btns = box.children;
    for (let i = 0; i < btns.length; i++) {
      const on = btns[i].getAttribute('data-cls') === id;
      if (on) btns[i].classList.add('sel'); else btns[i].classList.remove('sel');
    }
  }
  mmoSkSync(id, null);
}
// Шапка лобби: версия клиента и ЖИВАЯ версия шарда — из приветствия 0x17 «MMO <ver>» (mmo.srvVer, запомнена
// в localStorage mmo_srv). До первого подключения — «— (нужен MMOD_VER)»: MMOD_VER — версия файла common/mmod-bin.js,
// т.е. то, что ждёт клиент (постоянная в файле ≠ версия работающего шарда).
function mmoVerSync() {
  const el = mmoEl('mmoVer');
  if (!el) return;
  const live = mmo.srvVer || mmoStoreGet('mmo_srv', '');
  el.textContent = 'КЛИЕНТ v' + MMO_VERSION + ' · ШАРД ' +
    (live ? live + (live === MMOD_VER ? ' ✓' : ' (нужен ' + MMOD_VER + ')') : '— (нужен ' + MMOD_VER + ')');
}
// Показать лобби (и закрыть соединение, если было)
function mmoLobbyOpen(msg) {
  mmoShardStop();
  mmoShardOpt = null;                      // выход в лобби вручную — автопереподключение не нужно
  mmoClose();
  mmo = mmoNew();
  mmo.phase = 'lobby';
  mmoBindLoad();
  mmoLobbyBuild();
  mmoVerSync();
  mmoPickCls(mmoStoreGet('mmo_cls', 'warrior'));
  mmoEl('lobby').style.display = 'flex';
  mmoEl('mmMsg').textContent = msg || '';
  mmoTouchReset();
  if (typeof mmoHostInit === 'function') { mmoHostInit(); mmoHostSync(); }   // ПК-хост? (пульт, редактор и команда запуска — только там)
  if (typeof mmoDevProbe === 'function') mmoDevProbe();   // dev-API шарда рядом? (кнопка «РЕДАКТОР»)
  mmoLocalProbe();                                        // шард на этом же ПК? (строка и ссылка в лобби)
  if (typeof mmoSrvProbe === 'function') { mmoSrvProbe(); mmoSrvPoll(true); }   // пульт рядом? (строка «СЕРВЕР» в лобби)
}
function mmoGo() {
  const nm = (mmoEl('mmName').value || '').trim() || 'Герой';
  const mapSel = mmoEl('mmMap');
  const mapName = mapSel ? mapSel.value : MMO_MAP_DEF;
  const cls = mmo.cls || 'warrior';
  const skSel = mmoEl('mmoSk');
  const sk = skSel ? skSel.value : '';
  mmoStoreSet('mmo_name', nm); mmoStoreSet('mmo_map', mapName); mmoStoreSet('mmo_cls', cls);
  if (sk) mmoStoreSet('mmo_sk_' + cls, sk);
  // id героя постоянный: шард хранит героя и его прогресс (sqlite) и возвращает его на прежнее место
  let cid = mmoStoreGet('mmo_id', '');
  if (!cid) { cid = 'w' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); mmoStoreSet('mmo_id', cid); }
  mmoShardGo({ id: cid, name: nm, cls: cls, sk: sk, map: mapName });
}

// ---- Мышь (назначение ЛКМ/ПКМ — как в «Ролевой»), полный экран, переключение панелей ----
function mmoBindLoad() {
  try {
    const v = JSON.parse(mmoStoreGet(MMO_BIND_KEY, 'null'));
    if (v && MMO_SLOT_BINDS.indexOf(v.lmb) >= 0 && MMO_SLOT_BINDS.indexOf(v.rmb) >= 0)
      mmo.mouseBind = { lmb: v.lmb, rmb: v.rmb };
  } catch (e) { /* по умолчанию */ }
}
function mmoBindCycle(key, d) {
  const i = MMO_SLOT_BINDS.indexOf(mmo.mouseBind[key] || 'basic');
  mmo.mouseBind[key] = MMO_SLOT_BINDS[(i + (d | 0) + MMO_SLOT_BINDS.length) % MMO_SLOT_BINDS.length];
  mmoStoreSet(MMO_BIND_KEY, JSON.stringify(mmo.mouseBind));
}
function mmoFullscreenEl() { return document.fullscreenElement || document.webkitFullscreenElement || null; }
function mmoFullscreenOn() { return !!mmoFullscreenEl(); }
function mmoFsToggle() {
  if (mmoFullscreenOn()) {
    const f = document.exitFullscreen || document.webkitExitFullscreen;
    if (f) try { f.call(document); } catch (e) { /* нет API */ }
  } else {
    const el = document.documentElement, f = el.requestFullscreen || el.webkitRequestFullscreen;
    if (f) try { f.call(el); } catch (e) { /* нет API */ }
  }
}
// ---- РАЗВЁРТКА НА ВЕСЬ ЭКРАН: канва всегда занимает всё окно (вся ширина устройства), а логический
// размер RW×RH подгоняется под его пропорции: в широком окне высота 450 и больше мира по бокам, в узком —
// ширина 800 и больше мира сверху/снизу. Масштаб 1:1 по обеим осям (без растяжения спрайтов), камера
// смотрит в центр (RW/2, RH/2) — герой всегда в центре экрана. Зовётся при старте, resize, повороте
// устройства и входе/выходе из полного экрана. Dev-редакторы работают в своих 800×450.
const MMO_SCREEN_W = 800, MMO_SCREEN_H = 450;
function mmoFitScreen() {
  if (typeof window === 'undefined' || !canvas) return;
  let dw = 0, dh = 0;
  if (canvas.getBoundingClientRect) { const r = canvas.getBoundingClientRect(); dw = r.width; dh = r.height; }
  if (!(dw > 0) || !(dh > 0)) { dw = window.innerWidth || MMO_SCREEN_W; dh = window.innerHeight || MMO_SCREEN_H; }
  const devOn = (typeof mmoDevActive === 'function') && mmoDevActive();
  const ar = devOn ? (MMO_SCREEN_W / MMO_SCREEN_H) : clamp(dw / Math.max(1, dh), 0.2, 6);
  const base = MMO_SCREEN_W / MMO_SCREEN_H;
  const w = ar >= base ? Math.round(MMO_SCREEN_H * ar) : MMO_SCREEN_W;
  const h = ar >= base ? MMO_SCREEN_H : Math.round(MMO_SCREEN_W / ar);
  if (typeof rpgSetScreen === 'function') rpgSetScreen(w, h);
  else { RW = w; RH = h; }
  if (canvas.width !== RW) canvas.width = RW;
  if (canvas.height !== RH) canvas.height = RH;
  if (ctx) ctx.imageSmoothingEnabled = false;       // после смены размера канвы состояние контекста сброшено
  if (typeof mmoTouchLayout === 'function') mmoTouchLayout(RW, RH);   // джойстики — по нижним углам экрана
}
function mmoMenuToggle(name) {             // открыть/закрыть панель по горячей клавише
  mmo.menu = mmo.menu === name ? '' : name;
  rsfx.ui();
}

// ---- Клавиатура: движение WASD/стрелки, атака ПРОБЕЛ, умения Q/E/R, панели C/T/V/J, действие F ----
function mmoKeyMove(e, down) {
  switch (e.code) {
    case 'KeyW': case 'ArrowUp': mmo.keys.up = down; return true;
    case 'KeyS': case 'ArrowDown': mmo.keys.down = down; return true;
    case 'KeyA': case 'ArrowLeft': mmo.keys.left = down; return true;
    case 'KeyD': case 'ArrowRight': mmo.keys.right = down; return true;
    case 'Space': mmo.held.atk = down; return true;
    case 'KeyQ': mmo.held.q = down; return true;
    case 'KeyE': mmo.held.e = down; return true;
    case 'KeyR': mmo.held.r = down; return true;
  }
  return false;
}
function mmoKeysClear() {
  const k = mmo.keys; k.up = k.down = k.left = k.right = false;
  const h = mmo.held; h.atk = h.q = h.e = h.r = false;
  mmo.mouse.lmb = mmo.mouse.rmb = false;
  mmoTouchReset();
}
function mmoKeyDown(e) {
  if (typeof mmoDevKey === 'function' && mmoDevKey(e.code, true)) { if (e.preventDefault) e.preventDefault(); return; }   // dev-режим (редакторы)
  if (mmo.phase === 'lobby') return;             // в лобби печатают в полях — клавиши не перехватываем
  const c = e.code;
  if (c === 'Escape') {
    if (mmo.menu) { mmo.menu = ''; rsfx.ui(); }
    else if (mmo.phase === 'play') { mmo.menu = 'pause'; rsfx.ui(); }
    else mmoLobbyOpen('');
    if (e.preventDefault) e.preventDefault();
    return;
  }
  if (mmo.phase !== 'play') return;
  if (c === 'KeyM') { AudioCore.toggle(); return; }
  if (mmo.menu) {                                // в открытой панели — только панельные клавиши
    if (mmo.menu === 'abil' && (c === 'Digit1' || c === 'Digit2' || c === 'Digit3' || c === 'Digit4')) {
      const h = mmo.hero, ch = h ? abilChoices(h) : [];
      const q = ch[+c.slice(5) - 1];
      if (q) mmoUiAct({ act: 'pickAbil', data: { id: q.id, up: q.kind === 'up' } });
      return;
    }
    if (c === 'KeyC') mmoMenuToggle('char');
    else if (c === 'KeyT') mmoMenuToggle('abil');
    else if (c === 'KeyV') mmoMenuToggle('craft');
    else if (c === 'KeyJ') mmoMenuToggle('quests');
    return;
  }
  if (c === 'KeyC') { mmoMenuToggle('char'); return; }
  if (c === 'KeyT') { mmoMenuToggle('abil'); return; }
  if (c === 'KeyV') { mmoMenuToggle('craft'); return; }
  if (c === 'KeyJ') { mmoMenuToggle('quests'); return; }
  if (c === 'KeyF') { mmoInteract(); return; }
  if (mmoKeyMove(e, true) && e.preventDefault) e.preventDefault();
}
function mmoKeyUp(e) {
  if (typeof mmoDevKey === 'function' && mmoDevKey(e.code, false)) return;   // dev-режим: клавиши редактора
  if (mmoKeyMove(e, false) && e.preventDefault) e.preventDefault();
}

// ---- Указатель (мышь и касания): кнопки панелей, клик по врагу (цель и удар), прицел по курсору ----
function mmoCanvasPos(e) {
  const r = (typeof canvas !== 'undefined' && canvas && canvas.getBoundingClientRect)
    ? canvas.getBoundingClientRect() : { left: 0, top: 0, width: RW, height: RH };
  return {
    x: clamp((e.clientX - r.left) * (RW / (r.width || RW)), 0, RW),
    y: clamp((e.clientY - r.top) * (RH / (r.height || RH)), 0, RH)
  };
}
// Враг под точкой экрана (по спрайту сущности) — id или 0
function mmoPickMonster(x, y) {
  const Z = RPG_ZOOM;
  let best = 0, bd = 1e9;
  for (const e of mmo.ents.values()) {
    if (e.hero) continue;
    const def = mmoEntDef(e), b = def ? rpgSprBox(def) : { w: 40, h: 48 };
    const sx = (entSX(e) - mmo.camX) * Z + RW / 2, sy = (entSY(e) - mmo.camY) * Z + RH / 2;
    const hw = Math.max(16, b.w * Z), hh = Math.max(22, b.h * Z);
    if (x < sx - hw || x > sx + hw || y < sy - hh || y > sy + 16) continue;
    const d = Math.hypot(x - sx, y - sy);
    if (d < bd) { bd = d; best = e.id; }
  }
  return best;
}
function mmoClickBtn(pt) {               // кнопка панели под точкой (обычные — в приоритете перед «горячими» зонами карточек)
  for (let pass = 0; pass < 2; pass++) {
    for (let i = mmo.btns.length - 1; i >= 0; i--) {
      const b = mmo.btns[i];
      if (!!b.hot !== (pass === 1)) continue;
      if (pt.x >= b.x && pt.x <= b.x + b.w && pt.y >= b.y && pt.y <= b.y + b.h) return b;
    }
  }
  return null;
}
function mmoPointerDown(e) {
  const pt = mmoCanvasPos(e);
  if (typeof mmoDevPtr === 'function' && mmoDevPtr('down', pt, e.button)) { if (e.preventDefault) e.preventDefault(); return; }
  mmo.mouse.x = pt.x; mmo.mouse.y = pt.y;
  const isTouch = (e.pointerType === 'touch' || e.pointerType === 'pen');
  mmo.touch.on = isTouch;                        // касание включает сенсорные контролы, мышь — выключает
  if (mmo.phase !== 'play' || !mmo.self.ready) return;
  if (mmo.menu) {                                // панель открыта — работают только кнопки
    const b = mmoClickBtn(pt);
    if (b) mmoUiAct(b);
    if (e.preventDefault) e.preventDefault();
    return;
  }
  if (isTouch && mmoTouchDown(e.pointerId, pt)) { if (e.preventDefault) e.preventDefault(); return; }
  if (!isTouch && e.button === 0) mmo.mouse.lmb = true;
  if (!isTouch && e.button === 2) mmo.mouse.rmb = true;
  const id = mmoPickMonster(pt.x, pt.y);
  if (id) {                                      // клик по врагу — цель и удар (как в «Ролевой»)
    mmoSelect(id);
    mmoCast(0, id);
  } else if (!isTouch) {
    mmo.mouse.live = true;                       // прицел по курсору: удар/каст — по назначению ЛКМ/ПКМ
  }
  if (e.preventDefault) e.preventDefault();
}
function mmoPointerMove(e) {
  const pt = mmoCanvasPos(e);
  if (typeof mmoDevPtr === 'function' && mmoDevPtr('move', pt, e.button)) return;
  mmo.mouse.x = pt.x; mmo.mouse.y = pt.y;
  const isTouch = (e.pointerType === 'touch' || e.pointerType === 'pen');
  if (isTouch) { if (mmoTouchMove(e.pointerId, pt)) { if (e.preventDefault) e.preventDefault(); } return; }
  mmo.mouse.live = true;                         // мышь двигали — прицел берётся от курсора
  if (mmo.touch.on) { mmo.touch.on = false; mmoTouchReset(); }
}
function mmoPointerUp(e) {
  if (typeof mmoDevPtr === 'function' && mmoDevPtr('up', mmoCanvasPos(e), e.button)) return;
  const isTouch = (e.pointerType === 'touch' || e.pointerType === 'pen');
  if (isTouch) { mmoTouchUp(e.pointerId); return; }
  if (e.button === 0) mmo.mouse.lmb = false;
  if (e.button === 2) mmo.mouse.rmb = false;
}

function mmoFrame(ts) {
  const now = ts || 0;
  let dt = mmoLastTs ? (now - mmoLastTs) / 1000 : 0;
  mmoLastTs = now;
  if (!(dt > 0)) dt = 1 / 60;
  if (dt > 0.1) dt = 0.1;
  mmoFpsN++; mmoFpsT += dt;
  if (mmoFpsT >= 0.5) { mmo.fps = mmoFpsN / mmoFpsT; mmoFpsN = 0; mmoFpsT = 0; }
  if (typeof mmoDevActive === 'function' && mmoDevActive()) {     // dev-режим: кадр рисуют редакторы шарда
    mmoDevFrame(dt);
    window.requestAnimationFrame(mmoFrame);
    return;
  }
  mmoStep(dt);
  mmoRender(dt);
  // перебор адресов шарда: подключились — стоп; шард закрыл сокет — сразу следующий адрес
  const lb = mmoEl('lobby');
  if (mmoShardTry && mmo.phase === 'play') mmoShardStop();
  else if (mmoShardTry && mmo.phase === 'lobby') {
    if (!mmoShardTry.err) mmoShardTry.err = mmo.err;
    mmoShardNext();
  } else mmoShardRescue();
  if (mmo.phase === 'lobby' && lb && lb.style.display === 'none') {   // связь оборвалась — вернуть панель с сообщением
    lb.style.display = 'flex';
    mmoEl('mmMsg').textContent = mmo.err || 'отключено от шарда';
  }
  window.requestAnimationFrame(mmoFrame);
}

function mmoInit() {
  canvas = mmoEl('game');
  ctx = canvas.getContext('2d');
  mmoFitScreen();                                // канва на всё окно (вся ширина устройства), герой — в центре
  mmoBindLoad();
  mmoLobbyOpen('');
  mmoEl('mmGo').addEventListener('click', mmoGo);
  const dirBtn = mmoEl('mmDirect');              // кнопка «⚡ ОКНО ИГРЫ ПРЯМО С ШАРДА»: окно со страницей шарда (0 мс по петле)
  if (dirBtn) dirBtn.addEventListener('click', function () { mmoDirectGo(); });
  const devBtn = mmoEl('mmoDev');                // кнопка «РЕДАКТОР» — только при живом /dev/info шарда
  if (devBtn) devBtn.addEventListener('click', function () { if (typeof mmoDevEnter === 'function') mmoDevEnter(); });
  const locCb = mmoEl('mmLocal');               // галочка «прямое подключение»: шард на этом же ПК (ws://localhost:8088/ws)
  if (locCb) locCb.addEventListener('change', function () {
    mmoLocalSet(locCb.checked);
    const f = mmoEl('mmUrl');
    if (f) f.value = locCb.checked ? MMO_LOCAL_URL
      : (location.protocol === 'https:' ? MMO_SHARD_DEF[0] : mmoStoreGet('mmo_url', MMO_LOCAL_URL));
    mmoLocalProbe();
    if (typeof rsfx === 'object' && rsfx.ui) rsfx.ui();
  });
  const srvIds = ['mmSrvBtn', 'mmSrvRow'];       // кнопки «СЕРВЕР» (лобби и строка «ШАРД») — серверное окно-пульт шарда (только ПК-хост)
  for (let i = 0; i < srvIds.length; i++) {
    const sb = mmoEl(srvIds[i]);
    if (sb) sb.addEventListener('click', function () { if (mmoHostOn() && typeof mmoSrvOpen === 'function') mmoSrvOpen(); });
  }
  const cpBtn = mmoEl('mmSrvCopy');              // «⧉ КОПИРОВАТЬ КОМАНДУ ЗАПУСКА» — node server/server.js в буфер обмена
  if (cpBtn) cpBtn.addEventListener('click', function () { if (typeof mmoSrvCopy === 'function') mmoSrvCopy(); });
  canvas.addEventListener('wheel', function (e) {
    if (typeof mmoDevWheel === 'function' && mmoDevWheel(e.deltaY || 0)) { if (e.preventDefault) e.preventDefault(); }
  }, { passive: false });
  const fields = [mmoEl('mmUrl'), mmoEl('mmName')];
  for (let i = 0; i < fields.length; i++) if (fields[i]) fields[i].addEventListener('keydown', function (e) {
    if (e.code === 'Enter') mmoGo();
  });
  window.addEventListener('keydown', mmoKeyDown);
  window.addEventListener('keyup', mmoKeyUp);
  window.addEventListener('blur', mmoKeysClear);
  canvas.addEventListener('pointerdown', mmoPointerDown);
  canvas.addEventListener('pointermove', mmoPointerMove);
  window.addEventListener('pointerup', mmoPointerUp);
  window.addEventListener('pointercancel', mmoPointerUp);
  canvas.addEventListener('contextmenu', function (e) { if (e.preventDefault) e.preventDefault(); });
  window.addEventListener('resize', mmoFitScreen);                    // окно/адресная строка на телефоне
  window.addEventListener('orientationchange', mmoFitScreen);         // поворот устройства
  document.addEventListener('fullscreenchange', mmoFitScreen);        // вход/выход из полного экрана
  document.addEventListener('webkitfullscreenchange', mmoFitScreen);
  window.requestAnimationFrame(mmoFrame);
}
if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mmoInit);
  else mmoInit();
}
