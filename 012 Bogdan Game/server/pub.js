/* ===================== ВНЕШНИЙ ДОСТУП К ШАРДУ (server/pub.js) ===================== */
// node server/pub.js  → поднимает шард (server/server.js) и ssh-туннель serveo.net,
// печатает публичный адрес https://<поддомен>.serveo.net: браузерный клиент (mmod/, в т.ч. со страницы GitHub Pages)
// подключается к нему сам — постоянный поддомен KM_SUB (по умолчанию bogdanmmo) вписан в MMO_SHARD_DEF клиента,
// ничего вводить в лобби не нужно.
// Serveo: поддомен выдаётся только с ЗАРЕГИСТРИРОВАННЫМ ключом server/data/serveo_key (создаётся сам):
// его .pub добавить по ссылке регистрации (печатается ниже, https://console.serveo.net/ssh/keys?add=SHA256:…).
// Пока ключ не зарегистрирован — serveo даёт случайный адрес и закрывает туннель через 10 минут («expired» →
// скрипт переподключает и печатает новый адрес — клиент тогда придётся перевести на него через ?s=хост).
// Браузеру на HTTP-страницах serveo показывает предупреждение «Continue to Site» (WebSocket-апгрейд и боты идут мимо) —
// обход: ?serveo-skip-browser-warning=true.
// Туннель идёт: игрок → узел serveo → ssh → этот компьютер (двойной путь, RTT ~0,25 с); низкий пинг в своём
// регионе даёт только прямое подключение (проброс 443 + сертификат) или шард на VPS (M11).
// Переменные окружения: KM_PORT (8088), KM_SUB (bogdanmmo), KM_TUNNEL_HOST (serveo.net), KM_SSH_KEY, KM_DATA — как у server.js.
'use strict';
const path = require('path');
const fs = require('fs');
const { spawn, exec } = require('child_process');
const MMOD = require('../common/mmod-bin.js');
const AG = require('./agent.js');                              // пульт шарда: поднимается сам (agentEnsure)

const PORT = +(process.env.KM_PORT || 8088);
const TUN = process.env.KM_TUNNEL_HOST || 'serveo.net';
const ROOT = __dirname;
const DATA = process.env.KM_DATA || path.join(ROOT, 'data');
const URL_RE = /https:\/\/(?!console\.)[a-z0-9-]+\.(?:serveousercontent\.com|lhr\.life|serveo\.net)/i;   // адрес туннеля (не console.serveo.net из ссылки регистрации)
const KEY = process.env.KM_SSH_KEY || path.join(DATA, 'serveo_key');
const SUB = process.env.KM_SUB || 'bogdanmmo';   // постоянный поддомен (работает с зарегистрированным ключом)
const SUBS = process.env.KM_SUB ? [SUB] : [SUB, SUB + '2', SUB + '3'];   // запасные имена: serveo держит поддомен за оборванной сессией
let subIdx = 0;
function curSub() { return SUBS[subIdx % SUBS.length]; }

let shard = null, tunnel = null, stopped = false, randSub = false, subFails = 0, tunAt = 0, regWarn = false, subBusy = 0;
let tunFail = 0, lastHost = '';          // неудачные попытки туннеля (backoff) и последний выданный хост
let lastSubUsed = '';                    // имя поддомена, которое просили в последней попытке

// ---- ОБЪЯВЛЕНИЕ АДРЕСА ТУННЕЛЯ (мини-MQTT): браузерный клиент mmod ищет шард сам (MMO_SHARD_TOPIC в mmod/js/main.js) ----
// Адрес случайного туннеля меняется каждые 10 минут — клиент узнаёт его из объявления {url, map, t} и подключается сам.
const TOPIC = process.env.KM_TOPIC || 'mmo3/shard/bogdanmmo';
const MAP = process.env.KM_MAP || 'war';
let mq = null, mqAddr = '', mqAt = 0;
function mqLoad() {                     // общий мини-MQTT из common/net-transport.js (без зависимостей; в Node есть WebSocket)
  try {
    const vm = require('vm');
    const sb = { WebSocket: WebSocket, TextEncoder: TextEncoder, TextDecoder: TextDecoder, console: console,
      setTimeout: setTimeout, clearTimeout: clearTimeout, setInterval: setInterval, clearInterval: clearInterval };
    vm.createContext(sb);
    vm.runInContext(fs.readFileSync(path.join(ROOT, '..', 'common', 'net-transport.js'), 'utf8'), sb, { filename: 'net-transport.js' });
    return sb;
  } catch (e) { console.log('[объявление] мини-MQTT не загружен: ' + e.message); return null; }
}
const MQ = mqLoad();
function mqPublish(retain) {            // адрес туннеля в топик (retain: '' — снять прежнее объявление)
  if (!MQ || !mqAddr) return;
  const payload = retain === '' ? '' : JSON.stringify({ url: mqAddr, map: MAP, t: Date.now() });
  if (mq && mq.open) { MQ.mqSend(mq, 'pubr', TOPIC, payload); return; }
  mq = MQ.mqConnect('mmopub' + Math.random().toString(36).slice(2, 8), function (m) {
    MQ.mqSend(m, 'pubr', TOPIC, payload);
    if (retain !== '') console.log('[объявление] адрес шарда в ' + TOPIC + ': ' + mqAddr + ' — клиент mmod подключится сам');
  }, function () { mq = null; }, null);
}

// Ключ serveo: с зарегистрированным ключом туннель не закрывается через 10 минут (анонимный — 10 минут).
function sshKeyEnsure() {
  try {
    if (!fs.existsSync(KEY)) {
      fs.mkdirSync(DATA, { recursive: true });
      require('child_process').execFileSync('ssh-keygen', ['-t', 'ed25519', '-f', KEY, '-N', '', '-q'], { stdio: 'ignore' });
    }
    return fs.readFileSync(KEY + '.pub', 'utf8').trim();
  } catch (e) { return ''; }
}
const PUBKEY = sshKeyEnsure();
function sshKeyFp(pub) {                // SHA256-отпечаток ключа — для ссылки регистрации на console.serveo.net
  try {
    const b64 = String(pub || '').trim().split(/\s+/)[1] || '';
    const h = require('crypto').createHash('sha256').update(Buffer.from(b64, 'base64')).digest('base64').replace(/=+$/, '');
    return h ? 'SHA256:' + h : '';
  } catch (e) { return ''; }
}
const PUBFP = sshKeyFp(PUBKEY);
const REG_URL = 'https://console.serveo.net/ssh/keys' + (PUBFP ? '?add=' + encodeURIComponent(PUBFP) : '');

function shardStart() {
  shard = spawn(process.execPath, [path.join(ROOT, 'server.js')], { cwd: ROOT, stdio: 'inherit', env: Object.assign({}, process.env, { KM_DEV: '0' }) });   // туннель наружу — dev-API выключен
  shard.on('exit', function (c) {
    if (stopped) return;
    console.log('шард завершился (код ' + c + '), перезапуск через 2 с');
    setTimeout(function () { if (!stopped) shardStart(); }, 2000);
  });
}

// ---- ПОРТ ЗАНЯТ СТАРЫМ ШАРДОМ? Проверка перед запуском ----
// Если на порту остался процесс с ПРЕЖНИМ кодом (например, запущенный до обновления), новый server.js не может
// занять порт, а туннель годами ведёт к устаревшему шарду: игроки видят движение, но ни боя, ни маны нет.
// Здесь такой шард распознаётся по /status (нет поля ver или другая версия) и завершается.
function pidOnPort(cb) {                // pid слушающего процесс на PORT (netstat на Windows, lsof на остальных)
  const cmd = process.platform === 'win32' ? 'netstat -ano -p tcp' : 'lsof -ti tcp:' + PORT;
  exec(cmd, { timeout: 6000 }, function (err, out) {
    let pid = 0;
    if (out) {
      if (process.platform === 'win32') {
        const m = String(out).match(new RegExp(':' + PORT + '\\s+\\S+\\s+LISTENING\\s+(\\d+)', 'i'));
        if (m) pid = +m[1];
      } else {
        const m = String(out).trim().match(/\d+/);
        if (m) pid = +m[0];
      }
    }
    cb(pid);
  });
}
function shardStatus(cb) {              // /status шарда на порту (null — порт свободен или отвечает не шард)
  let done = false;
  const fin = function (v) { if (!done) { done = true; cb(v); } };
  let req;
  try {
    req = require('http').get({ host: '127.0.0.1', port: PORT, path: '/status', timeout: 1500 }, function (res) {
      let b = '';
      res.setEncoding('utf8');
      res.on('data', function (d) { b += d; });
      res.on('end', function () { try { const j = JSON.parse(b); fin(j && j.W ? j : null); } catch (e) { fin(null); } });
    });
  } catch (e) { fin(null); return; }
  req.on('timeout', function () { req.destroy(); fin(null); });
  req.on('error', function () { fin(null); });
}
function shardPrepare() {               // запуск шарда с проверкой, что порт не держит СТАРЫЙ шард
  shardStatus(function (st) {
    if (!st) { shardStart(); return; }
    if (st.ver === MMOD.MMOD_VER) {     // на порту уже этот же код — подключаем туннель к нему, второй шард не нужен
      console.log('на порту ' + PORT + ' уже работает шард версии ' + st.ver + ' (pid ' + st.pid + ') — шард не запускаю, поднимаю только туннель');
      return;
    }
    console.log('ВНИМАНИЕ: на порту ' + PORT + ' старый шард (' + (st.ver ? 'версия ' + st.ver : 'код без версии/боя') +
      ', pid ' + (st.pid || '?') + ') — завершаю его и запускаю свежий ' + MMOD.MMOD_VER);
    const kill = function (pid) {
      if (!pid) { console.log('pid не найден — запускаю шард как есть (порт может остаться занят)'); shardStart(); return; }
      exec((process.platform === 'win32' ? 'taskkill /F /PID ' : 'kill -9 ') + pid, function () {
        setTimeout(shardStart, 600);
      });
    };
    if (st.pid) kill(st.pid); else pidOnPort(kill);
  });
}

function tunnelStart() {
  try { fs.mkdirSync(DATA, { recursive: true }); } catch (e) { /* папка уже есть */ }
  const sub = curSub();
  const useSub = !randSub && !!sub;
  tunAt = Date.now();
  lastSubUsed = useSub ? sub : '';
  const args = ['-i', KEY, '-o', 'StrictHostKeyChecking=accept-new', '-o', 'UserKnownHostsFile="' + path.join(DATA, 'known_hosts') + '"',
    '-o', 'ServerAliveInterval=20', '-o', 'ServerAliveCountMax=3', '-o', 'ConnectTimeout=15', '-o', 'ExitOnForwardFailure=yes',
    '-R', (useSub ? sub + ':' : '') + '80:127.0.0.1:' + PORT, TUN];
  let shown = false;
  tunnel = spawn('ssh', args, { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
  tunnel.on('error', function (e) {
    console.log('ssh не запущен: ' + e.message + ' (нужен клиент OpenSSH: «Возможности Windows → Клиент OpenSSH»)');
    process.exit(1);
  });
  function scan(buf) {
    const s = String(buf);
    if (!shown) {
      const m = s.match(URL_RE);
      if (m) {
        shown = true; subBusy = 0; tunFail = 0;
        const host = m[0].replace(/^https:\/\//, '');
        lastHost = host;
        mqAddr = 'wss://' + host;                 // объявляем адрес: клиент mmod подключится сам, даже если он случайный
        mqPublish();
        console.log('');
        console.log('=== шард доступен снаружи ===');
        console.log('  wss://' + host + '          (WebSocket шарда: wss://' + host + '/ws?id=&name=&cls=)');
        console.log('  ' + m[0] + '/status?serveo-skip-browser-warning=true   (проверка с телефона: serveo в браузере');
        console.log('      показывает страницу-предупреждение «Continue to Site» — эта ссылка её пропускает и ставит cookie;');
        console.log('      WebSocket предупреждение не трогает, боты подключаются как есть)');
        console.log('  боты: node server/botrun.js --bots=3 --sec=10 --url=wss://' + host);
        if (useSub && host.toLowerCase().indexOf(sub.toLowerCase() + '.') !== 0) {
          console.log('  ВНИМАНИЕ: поддомен ' + sub + ' не выдан — ключ не зарегистрирован, адрес случайный и живёт 10 мин.');
          console.log('  Клиент mmod находит этот адрес сам (объявление в мини-MQTT, топик ' + TOPIC + '), но после смены адреса 10 мин.');
          console.log('  Зарегистрируйте ключ (один раз, вход через Google/GitHub): ' + REG_URL);
          console.log('  После регистрации поддомен ' + sub + ' закрепляется за ключом: адрес больше не меняется (клиент подключится сам).');
        } else if (useSub) {
          console.log('  адрес постоянный: браузерный клиент подключается сам (MMO_SHARD_DEF в mmod/js/main.js).');
        }
        if (PUBKEY) {
          console.log('  ключ туннеля (анонимный живёт 10 мин): ' + REG_URL);
          console.log('    ' + PUBKEY);
        }
        console.log('');
      }
    }
    if (/remote port forwarding failed/i.test(s)) {    // поддомен ещё держит ПРЕЖНЕЕ соединение serveo — это не отказ ключа
      const was = curSub();
      subBusy = Date.now();
      if (SUBS.length > 1 && !randSub) {
        subIdx = (subIdx + 1) % SUBS.length;
        console.log('[туннель] поддомен ' + was + ' ещё занят (serveo не отпустил прежнее соединение) — пробую ' + curSub());
      } else {
        console.log('[туннель] поддомен ' + was + ' ещё занят (serveo не отпустил прежнее соединение) — повтор позже');
      }
    }
    if (/need to register your SSH public key|request your subdomain/i.test(s) && !regWarn) {
      regWarn = true;                                  // serveo не знает этот ключ — поддомен не выдадут
      console.log('');
      console.log('=== КЛЮЧ ТУННЕЛЯ НЕ ЗАРЕГИСТРИРОВАН НА SERVEO ===');
      console.log('  отпечаток ключа на диске: ' + (PUBFP || '—') + '   файл: ' + KEY);
      console.log('  1) откройте ссылку и войдите через Google/GitHub: ' + REG_URL);
      console.log('  2) перезапустите node server/pub.js — ключ читается только при запуске,');
      console.log('     и поддомен ' + SUB + ' закрепится за ним (адрес станет постоянным)');
      console.log('  сейчас serveo выдал случайный адрес (живёт 10 минут), его знает клиент mmod — объявление в ' + TOPIC);
      console.log('');
    }
    if (/expired|last 10 minutes/i.test(s)) {          // анонимный туннель истёк — переподключаем (адрес сменится)
      console.log('[туннель] срок анонимного туннеля истёк — переподключаю, адрес будет новый');
      setTimeout(function () { try { tunnel.kill(); } catch (e) { /* уже закрыт */ } }, 800);
    }
    const tail = s.split('\n').filter(function (l) { return l.trim() && !/^Warning: Permanently added/.test(l); });
    for (let i = 0; i < tail.length; i++) console.log('[туннель] ' + tail[i].trim());
  }
  tunnel.stdout.on('data', scan);
  tunnel.stderr.on('data', scan);
  tunnel.on('exit', function (c) {
    if (stopped) return;
    const busy = !!subBusy && Date.now() - subBusy < 90000;   // поддомен держит прежнее соединение serveo — ждём, не сдаёмся
    if (!busy && useSub && shown && lastHost &&
        lastHost.toLowerCase().indexOf(lastSubUsed.toLowerCase() + '.') !== 0) {   // serveo выдал случайный адрес вместо поддомена — ключ не принят
      if (++subFails >= 2) { randSub = true; console.log('[туннель] поддомен ' + lastSubUsed + ' не принят serveo — адрес будет случайным'); }
    }
    tunFail++;
    const delay = busy ? 20 : Math.min(60, 5 * Math.max(1, tunFail));   // backoff: частые переподключения serveo рвёт по таймауту
    console.log('туннель закрылся (код ' + c + '), переподключение через ' + delay + ' с');
    shown = false;
    mqPublish('');                            // снять объявление: старый адрес больше не отвечает
    mqAddr = '';
    setTimeout(function () { if (!stopped) tunnelStart(); }, delay * 1000);
  });
}

function stop() {
  stopped = true;
  try { mqPublish(''); } catch (e) { /* объявление уже снято */ }
  try { if (tunnel) tunnel.kill(); } catch (e) { /* уже закрыт */ }
  try { if (shard) shard.kill(); } catch (e) { /* уже закрыт */ }
  process.exit(0);
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);

console.log('запуск: шард ' + MMOD.MMOD_VER + ' на порту ' + PORT + ' + туннель ' + TUN + ' …');
if (PUBFP) console.log('ключ serveo: ' + PUBFP + ' (' + KEY + ') — регистрация (если ещё нет): ' + REG_URL);
if (PORT === 8088) AG.agentEnsure({});      // пульт (серверное окно) поднимается вместе с шардом
shardPrepare();
setInterval(mqPublish, 8000);            // адрес в объявлении обновляем (t = время) — клиент отбрасывает устаревшие
setTimeout(tunnelStart, 2500);           // даём шарду подняться, чтобы первый же запрос через туннель прошёл
