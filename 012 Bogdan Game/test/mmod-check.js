/*
 * Проверка бинарного протокола ММО (common/mmod-bin.js, веха M4): размеры пакетов против
 * таблицы раздела 6 MMO_PLAN.md (±10 %), round-trip pack→unpack по полям, скорость кодирования,
 * средний размер чанка статики на карте войны (512×512).
 * Запуск:  node test/mmod-check.js
 */
'use strict';
const vm = require('vm');
const fs = require('fs');
const path = require('path');
const rpgMap = require('../server/rpg-map.js');
// Песочница библиотеки «Ролевой» (та же, что у шарда: common util/sprite/audio + rpg/lib-list.js) + протокол
const S = rpgMap.rpgSandbox();
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'common', 'mmod-bin.js'), 'utf8'), S, { filename: 'mmod-bin.js' });
const D = vm.runInContext('({ mapToJSON: mapToJSON, RPG_PROPS: RPG_PROPS })', S);   // что нужно от библиотеки «Ролевой»
const rpg = { sandbox: S, D: S, failed: 0 };
rpg.ok = function (cond, msg) {
  if (cond) console.log('  [OK]   ' + msg);
  else { console.log('  [FAIL] ' + msg); rpg.failed++; }
};
const ok = rpg.ok;
const hr = () => Number(process.hrtime.bigint()) / 1e6;

// Все функции протокола — глобальные (common/mmod-bin.js выполнен в песочнице рядом с библиотекой)
const M = vm.runInContext(`({
  MM: MM, mmW: mmW, mmR: mmR, MM_POS_K: MM_POS_K, MMOD_PROTO: MMOD_PROTO,
  inputP: mmInputPack, inputU: mmInputUnpack, actP: mmActPack, actU: mmActUnpack,
  selfP: mmSelfPack, selfU: mmSelfUnpack, deltaP: mmDeltaPack, deltaU: mmDeltaUnpack,
  spawnP: mmSpawnPack, spawnU: mmSpawnUnpack, despawnP: mmDespawnPack, despawnU: mmDespawnUnpack,
  eventP: mmEventPack, eventU: mmEventUnpack, chunkP: mmChunkPack, chunkU: mmChunkUnpack,
  statsP: mmStatsPack, statsU: mmStatsUnpack, chatP: mmChatPack, chatU: mmChatUnpack,
  squadP: mmSquadPack, squadU: mmSquadUnpack, hpPct: mmHpPct, hpNib: mmHpNib
})`, S);

function near(a, b, d) { return Math.abs(a - b) <= d; }
// pack возвращает вид на ОБЩИЙ буфер записи (годен до следующего pack) — для round-trip копируем
function keep(p) { return Uint8Array.from(p); }
function pctTxt(got, exp) {
  return ' (' + got + ' Б против ' + exp + ' Б, ' + (got >= exp ? '+' : '') + Math.round((got / exp - 1) * 1000) / 10 + ' %)';
}

console.log('=== M4. Бинарный протокол ММО (common/mmod-bin.js) ===');
ok(M.MMOD_PROTO === 1 && M.MM.INPUT === 0x01 && M.MM.ACT === 0x05 && M.MM.SELF === 0x10 && M.MM.DELTA === 0x11 &&
   M.MM.SPAWN === 0x12 && M.MM.DESPAWN === 0x13 && M.MM.EVENT === 0x14 && M.MM.CHUNK === 0x15 && M.MM.STATS === 0x16 &&
   M.MM.CHAT === 0x17 && M.MM.SQUAD === 0x18, 'коды сообщений и версия протокола совпадают с таблицей раздела 6');

/* ---------- 1. Размеры пакетов против таблицы ---------- */
console.log('--- 1. Размеры (таблица раздела 6 ±10 %) ---');
const pIn = keep(M.inputP(0x15, Math.PI / 2, 1, 1234));      // C→S 0x01 ввод — 6 Б
ok(near(pIn.length, 6, 0.6), '0x01 ввод: ' + pIn.length + ' Б' + pctTxt(pIn.length, 6));
const pA0 = keep(M.actP(1, 0, 0)), pA1 = keep(M.actP(1, 2, 300)), pA2 = keep(M.actP(3, 0, 60000));   // C→S 0x05 — 4..6 Б
ok(pA0.length === 4 && pA1.length === 5 && pA2.length === 6,
  '0x05 действие: 4–6 Б по величине id: ' + pA0.length + '/' + pA1.length + '/' + pA2.length + ' Б');
const pSelf = keep(M.selfP(7, 12.25, 33.5, 80, 45, 2, 5));   // S→C 0x10 свой герой — 10 Б
ok(near(pSelf.length, 10, 1), '0x10 свой герой: ' + pSelf.length + ' Б' + pctTxt(pSelf.length, 10));
// S→C 0x11 дельты: 4–8 Б/сущность (абсолютные 7–8 Б, сдвиг int8 — 5–6 Б)
const dList = [];
for (let i = 0; i < 10; i++) dList.push({ id: 100 + i, x: 10.25 + i * 3, y: 20.5 + i, dir: i & 3, hp: (i % 2 ? 100 - i * 7 : undefined) });
const pDel = keep(M.deltaP(dList));
const perEnt = (pDel.length - 2) / 10;
ok(perEnt >= 4 && perEnt <= 8, '0x11 дельты: ' + perEnt.toFixed(1) + ' Б/сущность (пакет ' + pDel.length + ' Б на 10 сущностей)');
const dInst = dList.map(function (e) { return { id: e.id, x: e.x, y: e.y, dir: e.dir, hp: e.hp, inst: 1, lx: e.x + 0.25, ly: e.y - 0.5 }; });
const pDelI = keep(M.deltaP(dInst));
const perInst = (pDelI.length - 2) / 10;
ok(perInst >= 4 && perInst <= 6, '0x11 дельты со сдвигом int8: ' + perInst.toFixed(1) + ' Б/сущность (' + pDelI.length + ' Б)');
const pSp = keep(M.spawnP(4123, 7, 120.5, 240.75, 60, 2));    // S→C 0x12 спавн — 9..10 Б
ok(pSp.length >= 9 && pSp.length <= 10, '0x12 спавн: ' + pSp.length + ' Б' + pctTxt(pSp.length, 10));
const pDe = keep(M.despawnP(42));                             // S→C 0x13 деспавн — 2 Б
ok(near(pDe.length, 2, 0.2), '0x13 деспавн: ' + pDe.length + ' Б' + pctTxt(pDe.length, 2));
const pEv = keep(M.eventP(3, 1234, 57));                      // S→C 0x14 событие — 6 Б
ok(near(pEv.length, 6, 0.6), '0x14 событие: ' + pEv.length + ' Б' + pctTxt(pEv.length, 6));
const recs = [];                                              // S→C 0x16 дельта статов — ~40 Б
for (let i = 1; i <= 18; i++) recs.push({ k: i, v: i * 3 });
const pSt = keep(M.statsP(1, recs));
ok(near(pSt.length, 40, 4), '0x16 дельта статов (18 записей): ' + pSt.length + ' Б' + pctTxt(pSt.length, 40));
const pCh = keep(M.chatP(1, 12, 0, 'Айрон: продаю сталь за 300 золота'));   // S→C 0x17 чат — ~60 Б
ok(pCh.length >= 54 && pCh.length <= 66, '0x17 чат: ' + pCh.length + ' Б' + pctTxt(pCh.length, 60));
const sqHp = [], sqN = 25;                                    // S→C 0x18 отряд 25 бойцов — ~24 Б
for (let i = 0; i < sqN; i++) sqHp.push(M.hpNib(100 - i * 3));
const pSq = keep(M.squadP(120.5, 240.25, 5, 1, sqN, 0x1FFFFFF, sqHp));
ok(near(pSq.length, 24, 2.4), '0x18 отряд 25 бойцов: ' + pSq.length + ' Б' + pctTxt(pSq.length, 24));

/* ---------- 2. Round-trip pack → unpack ---------- */
console.log('--- 2. Round-trip pack → unpack ---');
const uIn = M.inputU(pIn);
ok(uIn.type === 0x01 && uIn.mask === 0x15 && uIn.flags === 1 && uIn.seq === 1234 && near(uIn.aimAng, Math.PI / 2, 0.03) &&
   M.mmR.i === pIn.length, '0x01 ввод: маска/прицел/флаги/seq сошлись (прицел ' + (uIn.aimAng * 180 / Math.PI).toFixed(1) + '°)');
const pAct = M.actP(5, 3, 5432), uAct = M.actU(pAct);
ok(uAct.kind === 5 && uAct.slot === 3 && uAct.id === 5432 && M.mmR.i === pAct.length, '0x05 действие: вид/слот/id сошлись (id 5432)');
const uSelf = M.selfU(pSelf);
ok(uSelf.seq === 7 && uSelf.x === 12.25 && uSelf.y === 33.5 && uSelf.hp === 80 && uSelf.res === 45 && uSelf.dir === 2 &&
   uSelf.st === 5 && M.mmR.i === pSelf.length, '0x10 свой герой: позиция/проценты/ракурс сошлись');
const uDel = M.deltaU(pDel);
let delOk = uDel.n === 10;
for (let i = 0; i < 10; i++) {
  const e = uDel.list[i], s = dList[i];
  if (e.id !== s.id || Math.abs(e.x - s.x) > 0.25 || Math.abs(e.y - s.y) > 0.25 || e.dir !== s.dir ||
      e.hp !== (s.hp == null ? -1 : s.hp)) delOk = false;
}
ok(delOk && M.mmR.i === pDel.length, '0x11 дельты: id/позиция/ракурс/hp сошлись (10 сущностей)');
const prev = {};
dInst.forEach(function (e) { prev[e.id] = { x: e.lx, y: e.ly }; });
const uDelI = M.deltaU(pDelI, null, prev);
let delIOk = uDelI.n === 10;
for (let i = 0; i < 10; i++) {
  const e = uDelI.list[i], s = dInst[i];
  if (!e.inst || e.id !== s.id || Math.abs(e.x - s.x) > 0.25 || Math.abs(e.y - s.y) > 0.25 || e.dir !== s.dir) delIOk = false;
}
ok(delIOk, '0x11 дельты со сдвигом int8: позиция восстановлена по прошлой (' + uDelI.list[0].x.toFixed(2) + ', ' + uDelI.list[0].y.toFixed(2) + ')');
const uSp = M.spawnU(pSp);
ok(uSp.id === 4123 && uSp.mtype === 7 && uSp.flags === 2 && uSp.x === 120.5 && uSp.y === 240.75 && uSp.hp === 60 &&
   M.mmR.i === pSp.length, '0x12 спавн: id/тип/позиция/hp сошлись');
const uDe = M.despawnU(pDe);
ok(uDe.id === 42 && M.mmR.i === pDe.length, '0x13 деспавн: id сошёлся');
const uEv = M.eventU(pEv);
ok(uEv.kind === 3 && uEv.id === 1234 && uEv.val === 57 && M.mmR.i === pEv.length, '0x14 событие: вид/id/значение сошлись');
const uSt = M.statsU(pSt);
let stOk = uSt.n === 18 && uSt.kind === 1;
for (let i = 0; i < 18; i++) if (uSt.recs[i].k !== recs[i].k || uSt.recs[i].v !== recs[i].v) stOk = false;
ok(stOk && M.mmR.i === pSt.length, '0x16 дельта статов: 18 записей сошлись');
const uCh = M.chatU(pCh);
ok(uCh.kind === 1 && uCh.a === 12 && uCh.b === 0 && uCh.text === 'Айрон: продаю сталь за 300 золота' && M.mmR.i === pCh.length,
  '0x17 чат: кириллица и поля сошлись (' + uCh.text.length + ' символов)');
const uSq = M.squadU(pSq);
let sqOk = uSq.n === sqN && uSq.mtype === 1 && uSq.dir === 5 && uSq.x === 120.5 && uSq.y === 240.25 && uSq.alive === 0x1FFFFFF;
for (let i = 0; i < sqN; i++) if (uSq.hp[i] !== sqHp[i]) sqOk = false;
ok(sqOk && M.mmR.i === pSq.length, '0x18 отряд: origin/строй/битмаска/hp×4 бит сошлись');

/* ---------- 3. Чанк статики 0x15 на карте войны ---------- */
console.log('--- 3. Чанк статики 0x15 (карта войны 512×512) ---');
const war = vm.runInContext('buildWarMap()', S);
const wjson = D.mapToJSON(war);
const propIds = Object.keys(D.RPG_PROPS);
let cTot = 0, cMax = 0, jTot = 0, oTot = 0, cN = 0;
const tCh = hr();
for (let i = 0; i < wjson.chunks.length; i++) {
  const c = wjson.chunks[i];
  const p = M.chunkP(c[0], c[1], c[2], c[3], propIds);
  cTot += p.length; jTot += JSON.stringify(c).length; oTot += c[3].length; cN++;
  if (p.length > cMax) cMax = p.length;
}
const msChunk = hr() - tCh;
const cAvg = cTot / cN;
ok(cAvg <= 0.9 * 1024, 'средний чанк 0x15 ≤ плана (0,9 КБ): ' + cAvg.toFixed(0) + ' Б (' + (cAvg / 1024).toFixed(2) +
  ' КБ), максимум ' + cMax + ' Б; в JSON тот же чанк ' + (jTot / cN).toFixed(0) + ' Б — бинарь меньше в ' +
  (jTot / cTot).toFixed(1) + '× (' + cN + ' чанков, объектов ' + oTot + ', упаковка ' + msChunk.toFixed(0) + ' мс)');
let heavy = wjson.chunks[0];
for (let i = 1; i < wjson.chunks.length; i++) if (wjson.chunks[i][3].length > heavy[3].length) heavy = wjson.chunks[i];
function normObj(o) {
  const a = Array.isArray(o) ? o : [o.k, o.x, o.y, o.h, o.lay, o.f];
  return [a[0], a[1], a[2], (a[3] && a[3] !== 1) ? a[3] : 0, (a[4] && a[4] !== 2) ? a[4] : 0, a[5] ? 1 : 0].join(',');
}
const pHv = M.chunkP(heavy[0], heavy[1], heavy[2], heavy[3], propIds);
const uHv = M.chunkU(pHv, null, propIds);
let chOk = uHv.cx === heavy[0] && uHv.cy === heavy[1] && uHv.rle === heavy[2] && uHv.n === heavy[3].length && M.mmR.i === pHv.length;
for (let i = 0; chOk && i < heavy[3].length; i++) if (normObj(uHv.objs[i]) !== normObj(heavy[3][i])) chOk = false;
ok(chOk, '0x15 чанк round-trip: RLE и ' + heavy[3].length + ' объектов совпали (чанк ' + heavy[0] + ',' + heavy[1] + ', ' + pHv.length + ' Б)');

/* ---------- 4. Скорость кодирования ---------- */
console.log('--- 4. Скорость (общий буфер, без аллокаций на пакет) ---');
function speed(name, n, fn) {
  const t = hr();
  for (let i = 0; i < n; i++) fn(i);
  const ms = hr() - t;
  console.log('  ' + name + ': ' + n + ' пакетов за ' + ms.toFixed(1) + ' мс = ' +
    Math.round(n / ms * 1000) + ' пакетов/с (' + (ms / n * 1000).toFixed(2) + ' мкс/пакет)');
  return ms / n;
}
const oIn = {}, oDel = {};
const usIn = speed('0x01 ввод pack+unpack', 50000, function (i) { M.inputU(M.inputP(0x15, i * 0.01, 1, i & 65535), oIn); });
speed('0x11 дельты 10 сущностей pack+unpack', 20000, function () { M.deltaU(M.deltaP(dList, 10), oDel); });
speed('0x15 чанк (' + cAvg.toFixed(0) + ' Б) pack+unpack', 2000, function (i) {
  const c = wjson.chunks[i % cN]; M.chunkU(M.chunkP(c[0], c[1], c[2], c[3], propIds), oDel, propIds);
});
ok(usIn < 0.05, 'кодирование ввода дешевле 50 мкс/пакет: ' + (usIn * 1000).toFixed(2) + ' мкс');
console.log('  общий буфер записи: ' + M.mmW.b.length + ' Б (один на все пакеты, растёт только при переполнении)');

console.log('----------------------------------------');
console.log(rpg.failed ? ('ПРОВАЛЕНО: ' + rpg.failed) : 'Все проверки протокола ММО пройдены.');
process.exit(rpg.failed ? 1 : 0);
