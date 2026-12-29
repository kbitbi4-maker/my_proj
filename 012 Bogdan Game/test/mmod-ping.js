/*
 * Проверка браузерного MMO-клиента ПРИ ВЫСОКОМ ПИНГЕ (headless): скрипты mmod/index.html в песочнице Node,
 * фальшивый WebSocket к шарду in-process с задержкой 150 мс в каждую сторону + джиттер до 30 мс (RTT ≈ 300–360 мс).
 * Проверяет модель Source/Dota 2: своё движение предсказывается сразу, чужие сущности рисуются интерполяцией
 * по буферу точек шарда (плавно, с задержкой обзора), действия уходят на шард и видны по его ответу (0x14),
 * попадания считаются с лаг-компенсацией (шард перематывает монстров на задержку обзора, lagView).
 * Запуск:  node test/mmod-ping.js
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const K = require('../server/kingdom.js');
const ROOT = path.join(__dirname, '..'), MMOD = path.join(ROOT, 'mmod');

const noop = function () {};
function makeCtx() {
  const t = {};
  return new Proxy(t, {
    get(o, key) {
      if (key in o) return o[key];
      if (key === 'measureText') return function () { return { width: 10 }; };
      if (key === 'createLinearGradient' || key === 'createRadialGradient') return function () { return { addColorStop: noop }; };
      if (key === 'getImageData') return function () { return { data: new Uint8ClampedArray(4) }; };
      return noop;
    },
    set(o, key, v) { o[key] = v; return true; }
  });
}
function makeSpriteCanvas() {
  return {
    width: 0, height: 0, getContext: function () { return makeCtx(); }, addEventListener: noop,
    getBoundingClientRect: function () { return { left: 0, top: 0, width: 800, height: 450 }; }
  };
}
const mainCanvas = {
  width: 800, height: 450, getContext: function () { return makeCtx(); }, addEventListener: noop,
  getBoundingClientRect: function () { return { left: 0, top: 0, width: 800, height: 450 }; }, setPointerCapture: noop
};
function mkEl(id) {
  return {
    id: id, style: {}, children: [], firstChild: null, _attrs: {}, _lis: {}, innerHTML: '', value: '', textContent: '',
    addEventListener: function (t, f) { (this._lis[t] = this._lis[t] || []).push(f); },
    appendChild: function (c) { this.children.push(c); if (!this.firstChild) this.firstChild = c; return c; },
    setAttribute: function (k, v) { this._attrs[k] = v; },
    getAttribute: function (k) { return this._attrs[k]; },
    classList: { add: noop, remove: noop, toggle: noop }
  };
}
const els = {}, ls = {};
const k = K.kingdomCreate({ map: 'war' });


// ---- Сеть с задержкой: пакеты копятся в очередях с временем доставки (simMs) ----
const LAG_MS = 150;                 // задержка в одну сторону
let simMs = 0, jitSeq = 0;
function jitter() { jitSeq++; return (jitSeq * 7919) % 31; }      // 0..30 мс, детерминированно
const toClient = [], toServer = [];
let wsBox = null;
// WebSocket — надёжный упорядоченный транспорт (как TCP): пакеты не обгоняют друг друга, только задерживаются
function pushMsg(arr, u8) {
  const prev = arr.length ? arr[arr.length - 1].due : 0;
  const due = Math.max(prev, simMs + LAG_MS + jitter());
  arr.push({ due: due, u8: u8 });
}
function FakeWS(url) {
  const qs = String(url).split('?')[1] || '';
  const q = {};
  qs.split('&').forEach(function (kv) { const p = kv.split('='); if (p[0]) q[p[0]] = decodeURIComponent(p[1] || ''); });
  const box = { ws: null, handle: null };
  const handle = k.join({
    id: q.id || '', name: q.name || '', cls: q.cls || 'warrior', sk: q.sk || '',
    send: function (u8) { pushMsg(toClient, Uint8Array.from(u8)); },
    close: function () {}
  });
  box.handle = handle;
  const ws = {
    binaryType: 'arraybuffer', onopen: null, onmessage: null, onerror: null, onclose: null, readyState: 1,
    send: function (u8) { pushMsg(toServer, Uint8Array.from(u8)); },
    close: function () { handle.onClose(); }
  };
  box.ws = ws; wsBox = box;
  return ws;
}
const sandbox = {
  console: console,
  window: { addEventListener: noop, requestAnimationFrame: function () { return 1; } },
  document: {
    getElementById: function (id) { return id === 'game' ? mainCanvas : (els[id] || (els[id] = mkEl(id))); },
    createElement: function (tag) { return tag === 'canvas' ? makeSpriteCanvas() : mkEl(tag); },
    addEventListener: noop, readyState: 'complete'
  },
  localStorage: {
    getItem: function (key) { return key in ls ? ls[key] : null; },
    setItem: function (key, v) { ls[key] = String(v); },
    removeItem: function (key) { delete ls[key]; }
  },
  location: { protocol: 'file:', search: '', href: 'file:///mmod/index.html' },
  navigator: {}, performance: { now: function () { return simMs; } },
  WebSocket: FakeWS,
  setTimeout: setTimeout, clearTimeout: clearTimeout, setInterval: function () { return 0; }, clearInterval: noop,
  Math: Math, Date: Date, JSON: JSON, Object: Object, Array: Array, String: String, Number: Number,
  Boolean: Boolean, Error: Error, TypeError: TypeError, Map: Map, URLSearchParams: URLSearchParams,
  isNaN: isNaN, parseInt: parseInt, parseFloat: parseFloat
};
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
function scriptList() {
  const html = fs.readFileSync(path.join(MMOD, 'index.html'), 'utf8');
  const out = [], re = /<script\s+src="([^"]+)"><\/script>/g;
  let m;
  while ((m = re.exec(html))) out.push(path.join(MMOD, m[1]));
  if (!out.length) throw new Error('Не найдены <script src> в mmod/index.html');
  return out;
}
for (const f of scriptList()) vm.runInContext(fs.readFileSync(f, 'utf8'), sandbox, { filename: path.basename(f) });
const S = function (code) { return vm.runInContext(code, sandbox); };

// Кадр: доставка пакетов по времени, 20 Гц тик шарда, 60 Гц кадр клиента
function flush() {
  while (toClient.length && toClient[0].due <= simMs && wsBox) {
    const p = toClient.shift();
    if (wsBox.ws.onmessage) wsBox.ws.onmessage({ data: p.u8.buffer });
  }
  while (toServer.length && toServer[0].due <= simMs && wsBox) {
    const p = toServer.shift();
    try { wsBox.handle.onData(p.u8); } catch (e) { /* пакет отброшен */ }
  }
}
let frameI = 0;
function frames(n) {                                 // кадр клиента 60 Гц; тик шарда ровно 20 Гц (каждый 3-й кадр)
  for (let i = 0; i < n; i++) {
    if (frameI % 3 === 0) k.step();
    frameI++;
    flush();
    S('mmoStep(1/60); mmoRender(1/60);');
    simMs += 1000 / 60;
  }
}
let failed = 0;
function ok(cond, msg) {
  if (cond) console.log('  [OK]   ' + msg);
  else { console.log('  [FAIL] ' + msg); failed++; }
}

console.log('=== MMO-клиент при высоком пинге: задержка ' + LAG_MS + ' мс в каждую сторону + джиттер (RTT ≈ ' +
  (2 * LAG_MS) + '–' + (2 * LAG_MS + 60) + ' мс) ===');

/* ---------- 1. Вход в мир с задержкой ---------- */
S("mmoConnect({ url: 'ws://test/ws', id: 'ping1', name: 'Пинг', cls: 'warrior' })");
if (wsBox.ws.onopen) wsBox.ws.onopen();
frames(180);                                        // 3 с: спавн/чанки/статы идут 150 мс
ok(S('mmo.phase') === 'play' && S('mmo.self.ready') && S('mmo.saw.chunk') >= 9,
  'вход в мир через задержанную сеть: фаза ' + S('mmo.phase') + ', чанков ' + S('mmo.saw.chunk') +
  ', сущностей ' + S('mmo.ents.size'));

/* ---------- 2. Свой герой отзывается сразу (предсказание), шард догоняет ---------- */
const srvEnt = wsBox.handle.player.ent;
const sx0 = S('mmo.self.x'), sy0 = S('mmo.self.y');
const bx0 = srvEnt.x, by0 = srvEnt.y;
S('mmo.keys.right = true');
frames(30);                                         // 0,5 с хода
const clD = Math.hypot(S('mmo.self.x') - sx0, S('mmo.self.y') - sy0);
const ahead = Math.hypot(S('mmo.self.x') - srvEnt.x, S('mmo.self.y') - srvEnt.y);
ok(clD > 2.2 && ahead > 0.6 && ahead < 2.5,
  'свой герой идёт сразу (предсказание), шард отстаёт на задержку сети: клиент прошёл ' + clD.toFixed(2) +
  ' тайла за 0,5 с, отрыв от шарда ' + ahead.toFixed(2) + ' тайла (ping/2 × скорость ≈ ' +
  (5.8 * LAG_MS / 1000).toFixed(2) + ')');
S('mmo.keys.right = false');
frames(120);                                        // 2 с: шард догнал очередь ввода
ok(Math.hypot(S('mmo.self.x') - srvEnt.x, S('mmo.self.y') - srvEnt.y) < 0.6 && S('mmo.syncMax') < 0.8,
  'шард догнал ввод, предсказание сходится: клиент vs шард ' +
  Math.hypot(S('mmo.self.x') - srvEnt.x, S('mmo.self.y') - srvEnt.y).toFixed(2) +
  ' тайла, макс. ошибка сверки ' + S('mmo.syncMax').toFixed(3));

/* ---------- 3. Пинг и задержка обзора уходят в шард (лаг-компенсация) ---------- */
frames(180);
const rtt = S('mmo.rttMin'), lagV = wsBox.handle.player.lagView, dly = S('mmo.entDly');
ok(rtt > LAG_MS && rtt < 800 && dly > 0.1 && dly < 0.6,
  'клиент измерил задержку: RTT ' + Math.round(rtt) + ' мс, задержка интерполяции ' + dly.toFixed(2) + ' с');
ok(lagV > 0.25 && lagV <= 0.6,
  'шард получил задержку обзора клиента (лаг-компенсация удара): lagView ' + lagV.toFixed(2) + ' с');


/* ---------- 4. Чужие сущности: интерполяция по буферу (плавно), без рывков ---------- */
const m1 = k.mon.list().find(function (m) { return !m.dead && k.mon.defOf(m).kind === 'melee'; });
srvEnt.x = Math.round((m1.x + 1.0) * 4) / 4; srvEnt.y = m1.y;      // герой рядом с монстром (на шарде)
wsBox.handle.player.h.hp = wsBox.handle.player.h.maxHp;
frames(90);
const smp = [];
for (let i = 0; i < 240; i++) {
  frames(1);
  smp.push(JSON.parse(S('JSON.stringify(Array.from(mmo.ents.values()).map(function (e) { return [e.id, e.x, e.y]; }))')));
}
const prev = new Map();
let maxStep = 0, sumStep = 0, cnt = 0, moved = 0;
for (const s of smp) {
  for (const a of s) {
    const p = prev.get(a[0]);
    prev.set(a[0], [a[1], a[2]]);
    if (!p) continue;
    const d = Math.hypot(a[1] - p[0], a[2] - p[1]);
    if (d > maxStep) maxStep = d;
    if (d > 0.002) moved++;
    sumStep += d; cnt++;
  }
}
ok(cnt > 200 && maxStep < 0.6 && moved > 50,
  'чужие сущности едут плавно при пинге ' + Math.round(rtt) + ' мс: макс. сдвиг ' + maxStep.toFixed(3) +
  ' тайла за кадр клиента (средний ' + (sumStep / Math.max(1, cnt)).toFixed(4) + ', кадров с движением ' + moved + ')');

/* ---------- 5. Бой при высоком пинге: удар уходит на шард и попадает (лаг-компенсация) ---------- */
const hits0 = k.stats().hits, cast0 = k.stats().casts, ev0 = S('mmo.saw.event');
S('mmoSelect(' + m1.id + '); mmo.held.atk = true;');
const hp0 = m1.hpCur;
let hitAt = -1;
for (let i = 0; i < 900 && !m1.dead; i++) {
  frames(1);
  if (hitAt < 0 && k.stats().hits > hits0) hitAt = i;
}
S('mmo.held.atk = false;');
frames(60);
ok(k.stats().hits > hits0 && (m1.dead || m1.hpCur < hp0),
  'удар героя дошёл до шарда с задержкой и попал: применений +' + (k.stats().casts - cast0) + ', попаданий +' +
  (k.stats().hits - hits0) + ', монстр ' + (m1.dead ? 'убит' : 'HP ' + hp0 + ' → ' + m1.hpCur) +
  ', первое попадание через ' + (hitAt < 0 ? '—' : (hitAt / 60).toFixed(2) + ' с') + ' (пинг ' + Math.round(rtt) + ' мс)');
ok(S('mmo.saw.event') > ev0,
  'ответ шарда пришёл клиенту (события 0x14: +' + (S('mmo.saw.event') - ev0) + ', анимация/цифры урона по подтверждению)');

console.log('----------------------------------------');
console.log(failed ? ('ПРОВАЛЕНО: ' + failed) : 'Проверка клиента при высоком пинге пройдена.');
process.exit(failed ? 1 : 0);

