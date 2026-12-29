/* ===================== WEBSOCKET-СЕРВЕР БЕЗ ЗАВИСИМОСТЕЙ (server/ws.js) ===================== */
// Минимальный RFC 6455 на http + crypto: HTTP-upgrade (Sec-WebSocket-Accept), кадры 0x1/0x2 (данные),
// 0x8 close, 0x9 ping → 0xA pong, склейка фрагментов (opcode 0x0), маскирование клиентских кадров.
// Игра шлёт и принимает только бинарные сообщения (пакеты common/mmod-bin.js).
'use strict';
const http = require('http');
const crypto = require('crypto');

const WS_KEY = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const WS_MAX = 65536;          // предел входящего сообщения
const WS_PING_T = 15000;       // ping каждые 15 с
const WS_DEAD_T = 45000;       // нет данных 45 с — соединение закрывается
const WEB_MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.ico': 'image/x-icon' };

function wsAccept(key) {
  return crypto.createHash('sha1').update(key + WS_KEY).digest('base64');
}

// Страница игры прямо с шарда (прямое подключение с того же ПК, без https-страницы и туннеля):
// http://localhost:8088/ → /mmod/index.html, файлы отдаются только из каталогов игры (mmod/ common/ rpg/ index.html).
function wsStatic(root, req, res) {
  const fs = require('fs'), path = require('path');
  let p = '/';
  try { p = decodeURIComponent(new URL(req.url || '/', 'http://localhost').pathname); } catch (e) { return false; }
  if (p === '/' || p === '/mmod' || p === '/mmod/') {
    res.writeHead(302, { Location: '/mmod/index.html' });
    res.end();
    return true;
  }
  if (p !== '/index.html' && !/^\/(?:mmod|common|rpg)\//.test(p)) return false;
  if (p.indexOf('..') >= 0 || p.indexOf('\\') >= 0) return false;
  const file = path.join(root, p);
  fs.readFile(file, function (err, buf) {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('нет файла ' + p);
      return;
    }
    res.writeHead(200, { 'Content-Type': WEB_MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'no-cache', 'Access-Control-Allow-Origin': '*' });
    res.end(buf);
  });
  return true;
}

// Сервер: opts {port, host?, onConn(conn, req, url), status?(), http?(req, res) → true, web? — корень статики}.
// Возвращает http.Server (порт: srv.address().port).
function wsListen(opts) {
  const conns = new Set();
  const server = http.createServer(function (req, res) {
    if (opts.http && opts.http(req, res)) return;              // свои HTTP-обработчики (dev-режим: /dev/*)
    if (opts.status && req.url.indexOf('/status') === 0) {     // проба живости шарда
      const body = JSON.stringify(opts.status());
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
      res.end(body);
      return;
    }
    if (opts.web && wsStatic(opts.web, req, res)) return;      // страница игры с шарда (прямое подключение)
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('MMO «Проклятие Безумного Короля»: WebSocket на этом же порту (/ws?id=&name=&cls=), статус /status,\n' +
      'игра прямо с шарда: /mmod/index.html (прямое подключение с этого же ПК)\n');
  });
  server.on('upgrade', function (req, sock, head) {
    const key = req.headers['sec-websocket-key'];
    if (!key || String(req.headers.upgrade || '').toLowerCase() !== 'websocket') { sock.destroy(); return; }
    try {
      sock.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n' +
        'Sec-WebSocket-Accept: ' + wsAccept(key) + '\r\n\r\n');
      sock.setNoDelay(true);
    } catch (e) { sock.destroy(); return; }
    let url = null;
    try { url = new URL(req.url || '/', 'http://localhost'); } catch (e) { url = null; }
    let conn = null;
    conn = wsConn(sock, req, head, function () { if (conn) conns.delete(conn); });
    if (!conn.closed) conns.add(conn);
    if (opts.onConn) opts.onConn(conn, req, url);
  });
  const ping = setInterval(function () {
    const now = Date.now();
    for (const c of conns) {
      if (now - c.lastSeen > WS_DEAD_T) c.close(1001);
      else c.ping();
    }
  }, WS_PING_T);
  if (ping.unref) ping.unref();
  server.on('close', function () { clearInterval(ping); for (const c of conns) c.close(1001); });
  server.listen(opts.port, opts.host || '0.0.0.0');
  return server;
}

// Одно соединение: conn {ip, url, onData(u8), onClose(), send(u8), close(code), ping()}
function wsConn(sock, req, head, onDrop) {
  const c = {
    ip: String(req.socket.remoteAddress || '').replace(/^::ffff:/, ''), url: (req && req.url) || '',
    onData: null, onClose: null, closed: false, bytesOut: 0, bytesIn: 0, lastSeen: Date.now(),
    send: null, close: null, ping: null
  };
  let buf = (head && head.length) ? Buffer.from(head) : Buffer.alloc(0);
  let frag = null;                                            // незакрытое сообщение (фрагменты 0x0)
  let done = false;

  function raw(op, payload) {
    if (c.closed) return;
    const len = payload ? payload.length : 0;
    let hdr;
    if (len < 126) { hdr = Buffer.allocUnsafe(2); hdr[0] = 0x80 | op; hdr[1] = len; }
    else if (len < 65536) { hdr = Buffer.allocUnsafe(4); hdr[0] = 0x80 | op; hdr[1] = 126; hdr.writeUInt16BE(len, 2); }
    else { hdr = Buffer.allocUnsafe(10); hdr[0] = 0x80 | op; hdr[1] = 127; hdr.writeUInt32BE(0, 2); hdr.writeUInt32BE(len, 6); }
    try { sock.write(len ? Buffer.concat([hdr, payload]) : hdr); } catch (e) { drop(); return; }
    c.bytesOut += len + hdr.length;
  }
  function drop() {
    if (done) return;
    done = true; c.closed = true;
    try { sock.destroy(); } catch (e) { /* уже закрыт */ }
    if (onDrop) onDrop();
    if (c.onClose) { const f = c.onClose; c.onClose = null; f(); }
  }
  function deliver(op, payload) {
    if (op === 0x2 && c.onData) c.onData(new Uint8Array(payload.buffer, payload.byteOffset, payload.length));
    // текстовые кадры (0x1) игра не использует
  }
  function parse() {
    while (!c.closed) {
      if (buf.length < 2) return;
      const b0 = buf[0], b1 = buf[1];
      const fin = (b0 & 0x80) !== 0, op = b0 & 0x0f, masked = (b1 & 0x80) !== 0;
      let len = b1 & 0x7f, off = 2;
      if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); off = 4; }
      else if (len === 127) {
        if (buf.length < 10) return;
        if (buf.readUInt32BE(2) !== 0) { c.close(1009); return; }
        len = buf.readUInt32BE(6); off = 10;
      }
      if (len > WS_MAX) { c.close(1009); return; }
      if (masked && buf.length < off + 4) return;
      const mk = masked ? buf.subarray(off, off + 4) : null;
      if (masked) off += 4;
      if (buf.length < off + len) return;
      let payload = buf.subarray(off, off + len);
      if (masked) { const p = Buffer.allocUnsafe(len); for (let i = 0; i < len; i++) p[i] = payload[i] ^ mk[i & 3]; payload = p; }
      buf = buf.subarray(off + len);
      c.lastSeen = Date.now(); c.bytesIn += len;
      if (op === 0x8) { c.close(1000); return; }              // close
      if (op === 0x9) { raw(0xA, payload); continue; }        // ping → pong
      if (op === 0xA) continue;                               // pong
      if (op === 0x1 || op === 0x2) {
        if (!fin) { frag = { op: op, chunks: [payload], len: len }; continue; }
        deliver(op, payload);
        continue;
      }
      if (op === 0x0 && frag) {                               // продолжение фрагмента
        frag.chunks.push(payload); frag.len += len;
        if (frag.len > WS_MAX) { c.close(1009); return; }
        if (fin) { const all = Buffer.concat(frag.chunks), o = frag.op; frag = null; deliver(o, all); }
        continue;
      }
    }
  }

  c.send = function (u8) { raw(0x2, Buffer.from(u8)); };      // Buffer.from(Uint8Array) копирует из общего mmW
  c.ping = function () { raw(0x9, null); };
  c.close = function (code) {
    if (c.closed) return;
    const p = Buffer.allocUnsafe(2); p.writeUInt16BE(code || 1000, 0);
    raw(0x8, p);
    c.closed = true;
    try { sock.end(); } catch (e) { /* уже закрыт */ }
    drop();
  };
  sock.on('data', function (chunk) {
    buf = buf.length ? Buffer.concat([buf, chunk]) : chunk;
    parse();
  });
  sock.on('close', drop);
  sock.on('error', drop);
  if (buf.length) parse();
  return c;
}

module.exports = { wsListen: wsListen, wsAccept: wsAccept };
