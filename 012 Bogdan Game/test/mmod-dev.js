/*
 * Проверка dev-режима MMO-клиента без браузера (этап D, D3): проба /dev/info, вход в редактор (ленивая
 * загрузка js/dev/*), редактор уровней (кисть тайла/объект/спавн → «ПРИМЕНИТЬ» = POST /dev/map), меню dev,
 * редактор зданий (комната → POST /dev/map), экран персонажей и баланса (поля, пикер модели, «СРАВНЕНИЕ РОСТОВ»,
 * «КАДРЫ», POST /dev/tune), выход и обычный кадр игры. Шард и fetch подменены заглушкой (без сети).
 * Запуск:  node test/mmod-dev.js
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const MMOD_DIR = path.join(__dirname, '..', 'mmod');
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
  return { width: 0, height: 0, getContext: function () { return makeCtx(); }, addEventListener: noop, getBoundingClientRect: function () { return { left: 0, top: 0, width: 800, height: 450 }; } };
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
    setAttribute: function (k, v) { this._attrs[k] = v; }, getAttribute: function (k) { return this._attrs[k]; },
    classList: { add: noop, remove: noop, toggle: noop }
  };
}
const els = {}, ls = {};
const smallMap = { v: 3, name: 'ТЕСТ', w: 64, h: 64, chunks: [[0, 0, 'g' + (64 * 64), [['tree', 3, 3]]]], spawns: [{ t: 'warSword', x: 5, y: 5, n: 1 }], start: { x: 4, y: 4 } };
const posts = [];
function fakeFetch(url, opt) {
  posts.push({ url: url, opt: opt });
  let body = null;
  if (url.indexOf('/dev/info') > 0) body = { dev: 1, map: 'war', ver: '0.5.0', needToken: 1, ok: 1 };
  else if (url.indexOf('/dev/map') > 0 && (!opt || opt.method !== 'POST')) body = { ok: 1, map: smallMap };
  else if (url.indexOf('/dev/map') > 0) body = { ok: 1, chunks: 1, spawns: 1, mons: 1, ms: 1, file: 'x.json' };
  else if (url.indexOf('/dev/tune') > 0) body = { ok: 1, fields: 100, ms: 1, file: 't.json' };
  return Promise.resolve({ json: function () { return Promise.resolve(body); } });
}
let sandbox = null;
const bodyEl = {
  children: [],
  appendChild: function (el) {
    if (el.tagName === 'SCRIPT') {
      const f = path.join(MMOD_DIR, el.src);
      vm.runInContext(fs.readFileSync(f, 'utf8'), sandbox, { filename: path.basename(f) });
      if (el.onload) el.onload();
    }
    return el;
  }
};
sandbox = {
  console: console, window: { addEventListener: noop, requestAnimationFrame: function () { return 1; } },
  document: {
    getElementById: function (id) { return id === 'game' ? mainCanvas : (els[id] || (els[id] = mkEl(id))); },
    createElement: function (tag) {
      if (tag === 'canvas') return makeSpriteCanvas();
      const el = mkEl(tag); el.tagName = String(tag).toUpperCase(); return el;
    },
    addEventListener: noop, readyState: 'complete', body: bodyEl
  },
  localStorage: { getItem: function (k) { return k in ls ? ls[k] : null; }, setItem: function (k, v) { ls[k] = String(v); }, removeItem: function (k) { delete ls[k]; } },
  location: { protocol: 'file:', search: '', href: 'file:///mmod/index.html', hostname: '' },
  navigator: {}, performance: { now: function () { return 0; } },
  fetch: fakeFetch, WebSocket: function () { return { close: noop, send: noop }; },
  setTimeout: setTimeout, clearTimeout: clearTimeout, setInterval: function () { return 0; }, clearInterval: noop,
  Math: Math, Date: Date, JSON: JSON, Object: Object, Array: Array, String: String, Number: Number, Boolean: Boolean,
  Error: Error, TypeError: TypeError, Map: Map, Uint8Array: Uint8Array, URLSearchParams: URLSearchParams, encodeURIComponent: encodeURIComponent,
  isNaN: isNaN, parseInt: parseInt, parseFloat: parseFloat, Promise: Promise
};
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
const html = fs.readFileSync(path.join(MMOD_DIR, 'index.html'), 'utf8');
const re = /<script\s+src="([^"]+)"><\/script>/g;
let m;
while ((m = re.exec(html))) vm.runInContext(fs.readFileSync(path.join(MMOD_DIR, m[1]), 'utf8'), sandbox, { filename: path.basename(m[1]) });
const S = function (code) { return vm.runInContext(code, sandbox); };
const tick = function () { return new Promise(function (r) { setTimeout(r, 0); }); };
let failed = 0;
function ok(c, msg) { if (c) console.log('  [OK]   ' + msg); else { console.log('  [FAIL] ' + msg); failed++; } }

(async function main() {
  console.log('--- dev-режим клиента: проба, вход, редакторы, применение ---');
  await S('mmoDevProbe()');
  ok(S('mmodev.avail') === true && S('mmodev.tokenOk') === true, 'проба /dev/info: dev=1, токен принят');
  S('mmoDevEnter()');
  for (let i = 0; i < 6; i++) await tick();
  ok(S('mmodev.on') === true && S('rg.state') === 'editor' && !!S('rg.map') && S('rg.map.w') === 64,
    'вход: карта с шарда загружена (64x64), редактор уровней активен, скрипты редакторов подгружены лениво');
  S('mmoDevFrame(1/60)');
  ok(true, 'кадр редактора уровней рисуется без ошибок (' + S('rg.btns.length') + ' кнопок)');
  S("editorAct({ act: 'edTool', data: 'tile' }); editorEnter(); editorApply(10, 10, false);");
  ok(S('mapTileAt(rg.map, 10, 10)') === 'grass', 'кисть тайла: (10,10) → grass');
  S("editorAct({ act: 'edTool', data: 'prop' }); ed.prop = 'rock'; editorApply(11, 11, false);");
  ok(S('rg.map.objects.length') === 2, 'объект поставлен: объектов ' + S('rg.map.objects.length'));
  S("editorAct({ act: 'edTool', data: 'mon' }); ed.mon = 'zombie'; editorApply(12, 12, false);");
  ok(S('rg.map.spawns.length') === 2, 'спавн поставлен: спавнов ' + S('rg.map.spawns.length'));
  S("editorAct({ act: 'edSave' })");
  for (let i = 0; i < 4; i++) await tick();
  const pm = posts.filter(function (p) { return p.url.indexOf('/dev/map') > 0 && p.opt && p.opt.method === 'POST'; });
  ok(pm.length === 1 && JSON.parse(pm[0].opt.body).map.v === 3, '«ПРИМЕНИТЬ»: POST /dev/map с картой v3 (' + (pm[0] ? pm[0].opt.body.length : 0) + ' Б)');
  ok(String(S('ed.msg')).indexOf('КАРТА ПРИМЕНЕНА') === 0, 'сообщение шарда в редакторе: ' + String(S('ed.msg')).slice(0, 56));
  S("editorAct({ act: 'edExit' })");
  ok(S('rg.state') === 'devmenu', 'кнопка «НАЗАД» редактора → меню dev-режима');
  S('mmoDevFrame(1/60)');
  S("mmoDevMenuAct(mmoDevHitBtn({ x: 400, y: 180 }))");   // кнопка «ЗДАНИЯ» (py 70 + 96 .. +130)
  ok(S('rg.state') === 'build', 'меню → редактор зданий (' + S('rg.state') + ')');
  S('mmoDevFrame(1/60)');
  S("builderAct({ act: 'bdTool', data: 'room' }); bd.hgt = 3; builderApply(20, 20, 30, 28, false);");
  ok(S('rg.map.objects.length') > 2, 'комната построена: объектов ' + S('rg.map.objects.length'));
  S('mmoDevFrame(1/60)');
  S("builderAct({ act: 'bdSave' })");
  for (let i = 0; i < 4; i++) await tick();
  ok(posts.filter(function (p) { return p.url.indexOf('/dev/map') > 0 && p.opt && p.opt.method === 'POST'; }).length === 2,
    '«ПРИМЕНИТЬ» из редактора зданий: второй POST /dev/map');
  S("builderAct({ act: 'bdExit' })");
  ok(S('rg.state') === 'editor', 'редактор зданий → уровни');
  S("mmoDevOpen('charedit'); mmoDevFrame(1/60);");
  ok(S('rg.state') === 'charedit' && typeof S('ce') === 'object', 'экран персонажей и баланса открыт');
  S("ce.sel = 1; ceAct({ act: 'ceInc' }); ceAct({ act: 'ceModelNext' }); mmoDevFrame(1/60);");
  ok(true, 'поля «−/+» и пикер модели работают (без ошибок)');
  S("ceAct({ act: 'ceCmp' }); mmoDevFrame(1/60); ceAct({ act: 'ceCmp' });");
  ok(true, 'экран «СРАВНЕНИЕ РОСТОВ» рисуется');
  S("ceAct({ act: 'ceFrames' }); mmoDevFrame(1/60); ceAct({ act: 'ceFrBack' });");
  ok(true, 'экран «КАДРЫ МОДЕЛИ» рисуется');
  S("ceAct({ act: 'ceSave' })");
  for (let i = 0; i < 4; i++) await tick();
  const pt = posts.filter(function (p) { return p.url.indexOf('/dev/tune') > 0 && p.opt && p.opt.method === 'POST'; });
  ok(pt.length === 1 && !!JSON.parse(pt[0].opt.body).tune.hero && !!JSON.parse(pt[0].opt.body).tune.mon, '«ПРИМЕНИТЬ»: POST /dev/tune со снимком таблиц');
  ok(String(S('ce.msg')).indexOf('ТАБЛИЦЫ ПРИМЕНЕНЫ') === 0, 'сообщение шарда: ' + String(S('ce.msg')).slice(0, 56));
  S("ceAct({ act: 'ceExit' })");
  ok(S('rg.state') === 'devmenu', 'назад из персонажей → меню');
  S("mmoDevKey('Escape', true)"); S("mmoDevKey('Escape', false)");
  ok(S('mmodev.on') === false && S('rg.state') === '', 'Esc в меню → выход из dev-режима');
  S('mmoStep(1/60); mmoRender(1/60);');
  ok(true, 'обычный кадр игры после выхода рисуется без ошибок');
  console.log(failed ? '\nПРОВАЛЕНО: ' + failed : '\nSmoke dev-режима клиента пройден');
  process.exit(failed ? 1 : 0);
})().catch(function (e) { console.error(e); process.exit(1); });

