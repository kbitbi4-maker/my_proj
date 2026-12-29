/* ===================== MMO-КЛИЕНТ: СЕРВЕРНОЕ ОКНО / ПУЛЬТ ШАРДА (mmod/js/srv.js) ===================== */
// Пульт — локальный агент server/agent.js на http://localhost:8090 (KM_AGENT_PORT): он запускает и гасит шард,
// отдаёт его /status, лог консоли, публичный адрес туннеля и dev-токен. Браузер сам процессы не запускает,
// поэтому кнопка «СЕРВЕР» в лобби (и в строке «ШАРД», и в паузе игры) открывает окно mmod/server.html?agent=<адрес>.
// Здесь — проба пульта для строки состояния в лобби (mmoSrvSt) и само открытие окна.
const MMO_AGENT_DEF = 'http://localhost:8090';     // адрес пульта по умолчанию (server/agent.js)
const MMO_SRV_WIN = 'mmoSrvWin';                   // имя окна пульта: повторный клик поднимает уже открытое
const MMO_SRV_KEY = 'mmo_agent';                   // запомненный адрес пульта (?agent= или этот ключ localStorage)
const MMO_SRV_POLL = 4000;                         // мс между пробами пульта, пока открыто лобби
let mmosrv = { avail: false, ver: '', port: 0, agentPort: 0, map: '', run: false, sver: '', pid: 0, probed: false, busy: false };
let mmoSrvTid = 0;

function mmoAgentParam() { try { return (new URLSearchParams(location.search).get('agent') || '').trim(); } catch (e) { return ''; } }
function mmoAgentBase() {
  const p = mmoAgentParam();
  if (p) return p.replace(/\/+$/, '');
  const s = mmoStoreGet(MMO_SRV_KEY, '');
  if (s) return String(s).replace(/\/+$/, '');
  return MMO_AGENT_DEF;
}
function mmoAgentHttp(path, method, body) {        // запрос к пульту (заголовок x-agent: 1 — чужой сайт так не сможет)
  if (typeof fetch !== 'function') return Promise.resolve(null);
  const opt = { method: method || 'GET', headers: { 'x-agent': '1' } };
  if (body !== undefined) { opt.headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(body); }
  return fetch(mmoAgentBase() + path, opt)
    .then(function (r) { return r.json ? r.json().catch(function () { return null; }) : null; })
    .catch(function () { return null; });
}
// Проба пульта: жив ли агент и работает ли шард → строка состояния в лобби и кнопка «СЕРВЕР»
function mmoSrvProbe(cb) {
  if (mmosrv.busy) { if (cb) cb(mmosrv); return Promise.resolve(mmosrv); }
  mmosrv.busy = true;
  return mmoAgentHttp('/agent/info').then(function (j) {
    mmosrv.busy = false;
    mmosrv.probed = true;
    mmosrv.avail = !!(j && j.agent === 1);
    const s = (mmosrv.avail && j.shard) ? j.shard : null;
    mmosrv.ver = mmosrv.avail ? (j.ver || '') : '';
    mmosrv.port = mmosrv.avail ? (j.port || 0) : 0;
    mmosrv.agentPort = mmosrv.avail ? (j.agentPort || 0) : 0;
    mmosrv.map = mmosrv.avail ? (j.map || '') : '';
    mmosrv.run = !!(s && s.run);
    mmosrv.sver = (s && s.ver) || '';
    mmosrv.pid = (s && s.pid) || 0;
    mmoSrvLine();
    if (cb) cb(mmosrv);
    return mmosrv;
  });
}
function mmoSrvLine() {
  const el = mmoEl('mmoSrvSt');
  if (!el) return;
  let s = '', col = '#7f95ae';
  if (!mmosrv.probed) s = 'СЕРВЕР: проверяю пульт…';
  else if (!mmosrv.avail) { s = 'СЕРВЕР: пульт не запущен — в консоли: node server/agent.js (тогда шард запускается кнопкой в окне пульта)'; col = '#c9a24a'; }
  else if (mmosrv.run) { s = 'СЕРВЕР: шард работает' + (mmosrv.sver ? ' · версия ' + mmosrv.sver : '') +
    (mmosrv.pid ? ' · pid ' + mmosrv.pid : '') + ' · порт ' + mmosrv.port; col = '#8fe6a0'; }
  else { s = 'СЕРВЕР: шард не запущен · пульт на ' + mmosrv.agentPort + ' — откройте окно «СЕРВЕР» и нажмите «ЗАПУСТИТЬ»'; col = '#e08f8f'; }
  el.textContent = s;
  el.style.color = col;
}
function mmoSrvPoll(on) {                          // опрос пульта, пока открыто лобби
  if (mmoSrvTid) { clearInterval(mmoSrvTid); mmoSrvTid = 0; }
  if (!on) return;
  mmoSrvTid = setInterval(function () {
    if (mmo.phase !== 'lobby') { mmoSrvPoll(false); return; }
    mmoSrvProbe();
  }, MMO_SRV_POLL);
}
function mmoSrvUrl() { return 'server.html?agent=' + encodeURIComponent(mmoAgentBase()); }
function mmoSrvOpen() {                            // окно пульта (серверное окно): состояние шарда, кнопки, лог, токен
  const u = mmoSrvUrl();
  if (mmoAgentParam()) { try { mmoStoreSet(MMO_SRV_KEY, mmoAgentBase()); } catch (e) { /* приватный режим */ } }
  let w = null;
  try { w = window.open(u, MMO_SRV_WIN, 'width=1000,height=720'); } catch (e) { w = null; }
  if (w && w.focus) { try { w.focus(); } catch (e) { /* нет фокуса */ } }
  return w;
}
