/* ===================== ВНЕШНИЙ ДОСТУП К ШАРДУ (server/pub.js) ===================== */
// node server/pub.js  → поднимает шард (server/server.js) и ssh-туннель serveo.net (бесплатно, без аккаунта),
// печатает публичный адрес https://<...>.serveousercontent.com: страницы на GitHub Pages (https) подключаются
// к нему как wss://<host> (валидный TLS, тот же порт отвечает на /status).
// Туннель идёт: игрок → узел serveo → ssh → этот компьютер (двойной путь, RTT ~0,25 с); низкий пинг в своём
// регионе даёт только прямое подключение (проброс портов + сертификат) или шард на VPS (M11).
// Переменные окружения: KM_PORT (8088), KM_TUNNEL_HOST (serveo.net), KM_DATA — как у server.js.
'use strict';
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');

const PORT = +(process.env.KM_PORT || 8088);
const TUN = process.env.KM_TUNNEL_HOST || 'serveo.net';
const ROOT = __dirname;
const DATA = process.env.KM_DATA || path.join(ROOT, 'data');
const URL_RE = /https:\/\/[a-z0-9-]+\.(?:serveousercontent\.com|lhr\.life)/i;

let shard = null, tunnel = null, stopped = false;

function shardStart() {
  shard = spawn(process.execPath, [path.join(ROOT, 'server.js')], { cwd: ROOT, stdio: 'inherit', env: process.env });
  shard.on('exit', function (c) {
    if (stopped) return;
    console.log('шард завершился (код ' + c + '), перезапуск через 2 с');
    setTimeout(function () { if (!stopped) shardStart(); }, 2000);
  });
}

function tunnelStart() {
  try { fs.mkdirSync(DATA, { recursive: true }); } catch (e) { /* папка уже есть */ }
  const args = ['-o', 'StrictHostKeyChecking=accept-new', '-o', 'UserKnownHostsFile="' + path.join(DATA, 'known_hosts') + '"',
    '-o', 'ServerAliveInterval=20', '-o', 'ExitOnForwardFailure=yes', '-R', '80:127.0.0.1:' + PORT, TUN];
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
        shown = true;
        const host = m[0].replace(/^https:\/\//, '');
        console.log('');
        console.log('=== шард доступен снаружи ===');
        console.log('  wss://' + host + '          (WebSocket шарда: wss://' + host + '/ws?id=&name=&cls=)');
        console.log('  ' + m[0] + '/status?serveo-skip-browser-warning=true   (проверка с телефона: serveo в браузере');
        console.log('      показывает страницу-предупреждение «Continue to Site» — эта ссылка её пропускает и ставит cookie;');
        console.log('      WebSocket предупреждение не трогает, боты подключаются как есть)');
        console.log('  боты: node server/botrun.js --bots=3 --sec=10 --url=wss://' + host);
        console.log('');
      }
    }
    const tail = s.split('\n').filter(function (l) { return l.trim() && !/^Warning: Permanently added/.test(l); });
    for (let i = 0; i < tail.length; i++) console.log('[туннель] ' + tail[i].trim());
  }
  tunnel.stdout.on('data', scan);
  tunnel.stderr.on('data', scan);
  tunnel.on('exit', function (c) {
    if (stopped) return;
    console.log('туннель закрылся (код ' + c + '), переподключение через 3 с');
    shown = false;
    setTimeout(function () { if (!stopped) tunnelStart(); }, 3000);
  });
}

function stop() {
  stopped = true;
  try { if (tunnel) tunnel.kill(); } catch (e) { /* уже закрыт */ }
  try { if (shard) shard.kill(); } catch (e) { /* уже закрыт */ }
  process.exit(0);
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);

console.log('запуск: шард на порту ' + PORT + ' + туннель ' + TUN + ' …');
shardStart();
setTimeout(tunnelStart, 2500);           // даём шарду подняться, чтобы первый же запрос через туннель прошёл
