/* ===================== MMO-КЛИЕНТ: СЕРВЕРНОЕ ОКНО / ПУЛЬТ ШАРДА (mmod/js/server.js) ===================== */
// Окно mmod/server.html говорит с локальным агентом server/agent.js (http://localhost:8090, ?agent=<адрес>):
//   GET  /agent/status (раз в секунду) → пульт, шард, его /status (игроки, сущности, тик, трафик, память), публичный адрес
//   GET  /agent/log?since=N → новые строки лога шарда;  GET /agent/token → dev-токен
//   POST /agent/start {mode:'local'|'pub'} | /agent/stop | /agent/restart  (заголовок x-agent: 1)
// Агент не запущен → окно показывает «АГЕНТ (ПУЛЬТ) НЕ ЗАПУЩЕН» и команду node server/agent.js: браузер сам процессы не запускает.
'use strict';
const SRV_POLL = 1000;                    // мс между опросами пульта
const SRV_LOG_MAX = 400;                  // строк лога в окне
const SRV_START_CMD = 'node server/server.js';   // команда запуска локального шарда (кнопка «КОПИРОВАТЬ КОМАНДУ ЗАПУСКА»)
let srv = { base: '', on: false, j: null, seq: 0, logN: 0, paused: false, tok: '', tokAt: 0, mode: 'local', busy: false, host: false };

function srvEl(id) { return document.getElementById(id); }
// Пульт — только на ПК, где развёрнут шард: файл с диска проекта, локалхост-страница или запомненный mmo_host (ставит клиент,
// когда локальный шард/пульт ответил). На других ПК окно показывает одну строку «ПУЛЬТ ТОЛЬКО НА ПК…» без кнопок и команд.
function srvHost() {
  if (typeof location === 'undefined') return true;
  const proto = location.protocol || '', host = String(location.hostname || '');
  if (proto === 'file:' || host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]') return true;
  try { if (localStorage.getItem('mmo_host') === '1') return true; } catch (e) { /* приватный режим */ }
  return false;
}
function srvBase() {
  let p = '';
  try { p = (new URLSearchParams(location.search).get('agent') || '').trim(); } catch (e) { p = ''; }
  if (p) return p.replace(/\/+$/, '');
  try { const s = localStorage.getItem('mmo_agent'); if (s) return String(s).replace(/\/+$/, ''); } catch (e) { /* нет */ }
  return 'http://localhost:8090';
}
function srvHttp(path, method, body) {
  if (typeof fetch !== 'function') return Promise.resolve(null);
  const opt = { method: method || 'GET', headers: { 'x-agent': '1' } };
  if (body !== undefined) { opt.headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(body); }
  return fetch(srv.base + path, opt)
    .then(function (r) { return r.json ? r.json().catch(function () { return null; }) : null; })
    .catch(function () { return null; });
}
function srvSet(id, s) { const el = srvEl(id); if (el) el.textContent = s; }
function srvMsg(s) { srvSet('msg', String(s || '')); }
function srvUp(sec) {                     // длительность по-русски: «1 ч 02 мин 05 с»
  if (!(sec >= 0)) return '—';
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = Math.floor(sec % 60);
  const p2 = function (n) { return (n < 10 ? '0' : '') + n; };
  return (h ? h + ' ч ' : '') + (h || m ? p2(m) + ' мин ' : '') + p2(s) + ' с';
}
function srvKb(b) { return b >= 1048576 ? (b / 1048576).toFixed(1) + ' МБ' : (b / 1024).toFixed(1) + ' КБ'; }
function srvTime(t) {                     // метка времени строки лога: ЧЧ:ММ:СС
  const d = new Date(t || Date.now());
  const p2 = function (n) { return (n < 10 ? '0' : '') + n; };
  return p2(d.getHours()) + ':' + p2(d.getMinutes()) + ':' + p2(d.getSeconds());
}
// Состояние пульта и шарда → надписи окна (если агент не отвечает — «НЕ ЗАПУЩЕН» и команда запуска)
function srvRender(j) {
  srv.on = !!(j && j.agent === 1);
  srv.j = srv.on ? j : null;
  if (srv.on) { try { localStorage.setItem('mmo_host', '1'); } catch (e) { /* приватный режим */ } }
  srv.host = srvHost() || srv.on;                   // панель пульта — только на ПК с шардом (или если агент ответил)
  const nh = srvEl('noHost'), bx = srvEl('box'), lg = srvEl('logBox'), hn = srvEl('hint');
  if (nh) nh.style.display = srv.host ? 'none' : 'block';
  if (bx) bx.style.display = srv.host ? '' : 'none';
  if (lg) lg.style.display = srv.host ? '' : 'none';
  if (hn) hn.style.display = srv.host ? '' : 'none';
  const big = srvEl('stBig');
  if (!srv.on) {
    if (big) { big.textContent = 'АГЕНТ (ПУЛЬТ) НЕ ЗАПУЩЕН'; big.className = 'big off'; }
    srvSet('ver', 'пульт не отвечает на ' + srv.base);
    srvSet('stSub', 'Запустите в консоли на этом ПК: node server/agent.js — тогда здесь появятся состояние шарда, кнопки запуска и его лог. ' +
      'Обычно пульт поднимается сам вместе с шардом (node server/server.js), а чтобы он был всегда — один раз: node server/agent.js --install (автозагрузка Windows). ' +
      'Браузер сам процессы не запускает (песочница), поэтому без агента кнопки не работают.');
    const ks = ['kAgent', 'kShard', 'kPort', 'kPl', 'kEnt', 'kTick', 'kNet', 'kMem', 'kStore'];
    for (let i = 0; i < ks.length; i++) srvSet(ks[i], '—');
    const pr = srvEl('pubRow'); if (pr) pr.style.display = 'none';
    srv.seq = 0; srv.logN = 0; srv.tok = ''; srvSet('tok', '—');
    srvBtnState();
    return;
  }
  const sh = j.shard || {}, s = sh.st || null;
  srv.mode = sh.mode || j.mode || srv.mode;
  if (big) {
    if (sh.run) { big.textContent = 'ШАРД РАБОТАЕТ' + (sh.ver ? ' · версия ' + sh.ver : ''); big.className = 'big on'; }
    else { big.textContent = 'ШАРД НЕ ЗАПУЩЕН'; big.className = 'big off'; }
  }
  srvSet('ver', 'пульт (агент) ' + (j.ver || '?') + ' · узел ' + (j.node || '?') + ' · шард ' + (sh.ver || '—') + ' · карта ' + (j.map || '—'));
  let sub = 'пульт слушает ' + srv.base + ', работает ' + srvUp(j.uptime);
  if (sh.run) {
    sub += sh.mode === 'pub' ? ' · шард поднят с туннелем serveo (server/pub.js)' :
      (sh.our ? ' · шард запущен пультом (server/server.js' + (sh.dev ? ', редакторы /dev/* включены' : ', dev выключен') + ')'
        : ' · шард запущен не пультом (консоль/pub.js)');
  } else if (sh.exit) sub += ' · ' + sh.exit;
  srvSet('stSub', sub);
  srvSet('kAgent', 'агент ' + (j.ver || '?') + ' · pid ' + j.pid + ' · работает ' + srvUp(j.uptime));
  srvSet('kShard', sh.run ? ('pid ' + (sh.pid || '?') + (sh.our ? '' : ' (не пультом)') + ' · работает ' + srvUp(sh.up)) : (sh.exit || 'остановлен'));
  srvSet('kPort', (j.port || '?') + ' · пульт ' + (j.agentPort || '?') + ' · карта ' + (j.map || '—'));
  srvSet('kPl', s ? (String(s.players) + (s.players ? ' (на игрока ' + Math.round(s.bpsBot) + ' Б/с)' : '')) : '—');
  srvSet('kEnt', s ? (s.ents + ' · монстров ' + s.monN + ': активных ' + s.monActive + ', спят ' + s.monSim + '/' + s.monDorm) : '—');
  srvSet('kTick', s ? (s.tickAvg.toFixed(2) + ' / ' + s.tickP95.toFixed(2) + ' мс (макс ' + s.tickMax.toFixed(2) + ')') : '—');
  srvSet('kNet', s ? ('отдано ' + srvKb(s.bytesOut) + ' / ' + s.pktsOut + ' пакетов, принято ' + srvKb(s.bytesIn) +
    (s.gov ? ' · СТОП-КРАН gov=1' : '')) : '—');
  srvSet('kMem', s ? ('heap ' + s.heapMB + ' МБ · rss ' + s.rssMB + ' МБ') : '—');
  srvSet('kStore', s ? (s.store + ' · чанков ' + s.chunks + ' · спавнов ' + s.spawns + ', деспавнов ' + s.despawns) : '—');
  const pr = srvEl('pubRow');
  if (pr) {
    if (sh.pub) { pr.style.display = ''; pr.textContent = 'АДРЕС СНАРУЖИ (туннель serveo): ' + sh.pub + '  →  сокет ' + sh.pub + '/ws'; }
    else pr.style.display = 'none';
  }
  const st = srvEl('bStatus');
  if (st && j.port) st.href = 'http://localhost:' + j.port + '/status';
  srvBtnState();
  if (!srv.tok && Date.now() - srv.tokAt > 1200) {     // dev-токен (появляется при первом старте шарда в DEV) — просим, пока его нет
    srv.tokAt = Date.now();
    srvHttp('/agent/token').then(function (r) {
      if (r && r.ok === 1 && r.token) { srv.tok = r.token; srvSet('tok', r.token); }
    });
  }
}
function srvBtnState() {                  // кнопки запуска — только когда агент жив и шард ещё не поднят
  const on = !!(srv.j && srv.j.shard && srv.j.shard.run);
  const loc = srvEl('bLocal'), pub = srvEl('bPub'), stp = srvEl('bStop'), rst = srvEl('bRest');
  if (loc) loc.disabled = !srv.on || on;
  if (pub) pub.disabled = !srv.on || on;
  if (stp) stp.disabled = !srv.on;
  if (rst) rst.disabled = !srv.on;
}

// ---- лог консоли шарда (пульт отдаёт только новые строки по номеру) ----
function srvLogClear() { const pre = srvEl('log'); if (pre) pre.textContent = ''; }
function srvLogAdd(lines) {
  const pre = srvEl('log');
  if (!pre || !lines || !lines.length) return;
  let add = '';
  for (let i = 0; i < lines.length; i++) add += '[' + srvTime(lines[i].t) + '] ' + lines[i].s + '\n';
  pre.textContent += add;
  const parts = pre.textContent.split('\n');
  if (parts.length > SRV_LOG_MAX) pre.textContent = parts.slice(parts.length - SRV_LOG_MAX).join('\n');
  const auto = srvEl('autoscroll');
  if (!auto || auto.checked) pre.scrollTop = pre.scrollHeight;
}
function srvLogPoll() {
  if (!srv.on || srv.paused || srv.busy) return;
  srvHttp('/agent/log?since=' + srv.logN).then(function (j) {
    if (!j || j.ok !== 1) return;
    if (j.reset) { srvLogClear(); srv.logN = 0; }
    srvLogAdd(j.lines || []);
    srv.logN = j.seq | 0;
  });
}

// ---- действия кнопок: POST на пульт (start|stop|restart), затем сразу перечитать состояние ----
function srvAct(path, body, okMsg) {
  if (!srv.on) { srvMsg('ПУЛЬТ НЕ ЗАПУЩЕН — в консоли: node server/agent.js'); return Promise.resolve(null); }
  srvMsg('выполняю: ' + okMsg + ' …');
  srv.busy = true;
  return srvHttp(path, 'POST', body || {}).then(function (r) {
    srv.busy = false;
    if (!r) { srvMsg('ПУЛЬТ НЕ ОТВЕЧАЕТ (агент закрыт?)'); return null; }
    if (r.ok !== 1) { srvMsg('ОШИБКА: ' + (r.err || 'не выполнено')); return r; }
    srvMsg(okMsg + ' — готово' + (r.pid ? ' (pid ' + r.pid + ')' : '') +
      (r.already ? ' · шард уже работал, второй не нужен' : '') +
      (r.foreign ? ' · шард был запущен не пультом' : '') + (r.none ? ' · шард и так не работал' : ''));
    srvPoll();
    return r;
  });
}
function srvPoll() {
  return srvHttp('/agent/status').then(function (j) {
    srvRender(j);
    if (srv.on) srvLogPoll();
  });
}
function srvInit() {
  srv.base = srvBase();
  srv.host = srvHost();
  const on = function (id, ev, fn) { const el = srvEl(id); if (el) el.addEventListener(ev, fn); };
  on('bLocal', 'click', function () { srvAct('/agent/start', { mode: 'local', dev: 1 }, 'ЗАПУСК (локально, DEV)'); });
  on('bPub', 'click', function () { srvAct('/agent/start', { mode: 'pub' }, 'ЗАПУСК + ТУННЕЛЬ'); });
  on('bStop', 'click', function () { srvAct('/agent/stop', {}, 'ОСТАНОВКА'); });
  on('bRest', 'click', function () { srvAct('/agent/restart', { mode: srv.mode || 'local' }, 'ПЕРЕЗАПУСК'); });
  on('bLogClr', 'click', function () { srvLogClear(); srvMsg('окно лога очищено (на пульте лог остался)'); });
  on('bCmdCopy', 'click', function () {           // команда запуска шарда в буфер обмена (только ПК-хост — кнопка в #btns)
    if (!srv.host) return;
    copyText(SRV_START_CMD);
    srvMsg('команда запуска скопирована: ' + SRV_START_CMD);
  });
  on('bTokCopy', 'click', function () {
    if (!srv.tok) { srvMsg('ТОКЕНА ЕЩЁ НЕТ — его создаёт шард при первом старте в DEV'); return; }
    copyText(srv.tok);
    srvMsg('токен скопирован — вставьте его в окно «РЕДАКТОР (DEV)» клиента');
  });
  on('paused', 'change', function () { const p = srvEl('paused'); srv.paused = !!(p && p.checked); });
  srvPoll();
  setInterval(srvPoll, SRV_POLL);
}
if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', srvInit);
  else srvInit();
}


