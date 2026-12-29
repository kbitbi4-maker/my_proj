/* ==================== ОБЩИЙ СЕТЕВОЙ ТРАНСПОРТ ==================== */
// Фундамент сетевой игры для всех режимов: STUN/TURN, мини-MQTT 3.1.1 поверх WebSocket (QoS 0),
// проба своего локального IPv4 (режим LAN), разбор ICE-кандидатов и утилиты диагностики.
// Прикладной протокол (лобби, роли, снапшоты) — в net.js конкретного режима.

// STUN (как в Trystero: Google/Cloudflare + Twilio/Nextcloud): свой публичный адрес и «дырка» в NAT
const NET_STUN = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun2.l.google.com:19302' },
  { urls: 'stun:stun3.l.google.com:19302' },
  { urls: 'stun:global.stun.twilio.com:3478' },
  { urls: 'stun:stun.cloudflare.com:3478' },
  { urls: 'stun:stun.nextcloud.com:443' }
];
// TURN — «железное» соединение при строгом NAT/файрволе: Open Relay (80/443, TCP и TLS/443 turns:)
// + публичный TURN PeerJS (как в его DEFAULT_CONFIG) — запасной провайдер, если Open Relay недоступен
const NET_ICE = NET_STUN.concat([
  { urls: 'turn:openrelay.metered.ca:80', username: 'openrelayproject', credential: 'openrelayproject' },
  { urls: 'turn:openrelay.metered.ca:443', username: 'openrelayproject', credential: 'openrelayproject' },
  { urls: 'turn:openrelay.metered.ca:443?transport=tcp', username: 'openrelayproject', credential: 'openrelayproject' },
  { urls: 'turns:openrelay.metered.ca:443?transport=tcp', username: 'openrelayproject', credential: 'openrelayproject' },
  { urls: ['turn:eu-0.turn.peerjs.com:3478', 'turn:us-0.turn.peerjs.com:3478'], username: 'peerjs', credential: 'peerjsp' }
]);
const NET_RTC_CFG = { bundlePolicy: 'max-bundle', iceCandidatePoolSize: 2 };   // один ICE-транспорт (меньше портов — легче пройти файрвол), кандидаты собираются заранее
const NET_PROBE_T = 1.5;                  // сколько ждём авто-определение своего LAN-IP (с)
function netRtcCfg() { return Object.assign({ iceServers: NET_ICE }, NET_RTC_CFG); }
const NET_BROKERS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt', 'wss://test.mosquitto.org:8081/'];
// --- Минимальный MQTT 3.1.1 поверх WebSocket (QoS 0: connect / subscribe / publish / ping) ---
// UTF-8 кодировщики MQTT (в Node-автотестах TextEncoder может отсутствовать — простой фолбэк)
const netEnc = (typeof TextEncoder !== 'undefined') ? new TextEncoder() : {
  encode: function (s) { const a = []; for (let i = 0; i < s.length; i++) a.push(s.charCodeAt(i) & 255); return new Uint8Array(a); }
};
const netDec = (typeof TextDecoder !== 'undefined') ? new TextDecoder() : {
  decode: function (b) { let s = ''; for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]); return s; }
};
function mqStr(s) {
  const b = netEnc.encode(s), o = new Uint8Array(b.length + 2);
  o[0] = (b.length >> 8) & 255; o[1] = b.length & 255; o.set(b, 2); return o;
}
function mqPacket(type, parts) {
  let n = 0; for (let i = 0; i < parts.length; i++) n += parts[i].length;
  const l = []; let m = n;
  do { let d = m % 128; m = Math.floor(m / 128); if (m > 0) d |= 128; l.push(d); } while (m > 0);
  const o = new Uint8Array(1 + l.length + n); o[0] = type;
  for (let i = 0; i < l.length; i++) o[1 + i] = l[i];
  let p = 1 + l.length;
  for (let i = 0; i < parts.length; i++) { o.set(parts[i], p); p += parts[i].length; }
  return o;
}
function mqParse(b) {
  if (b.length < 2) return null;
  let mul = 1, len = 0, i = 1, d;
  do { if (i >= b.length) return null; d = b[i++]; len += (d & 127) * mul; mul *= 128; } while (d & 128);
  if (b.length < i + len) return null;
  const type = b[0] & 0xF0, body = b.subarray(i, i + len), pk = { type: type, size: i + len, topic: '', payload: '' };
  if (type === 0x30) {
    const tl = (body[0] << 8) | body[1];
    pk.topic = netDec.decode(body.subarray(2, 2 + tl));
    pk.payload = netDec.decode(body.subarray(2 + tl));
  }
  return pk;
}
function mqSend(mq, kind, topic, payload) {
  if (!mq || !mq.ws || mq.ws.readyState !== 1) return false;
  try {
    if (kind === 'sub') {
      mq.ws.send(mqPacket(0x82, [new Uint8Array([0, 1]), mqStr(topic), new Uint8Array([0])]));
      if (mq.sub.indexOf(topic) < 0) mq.sub.push(topic);
    } else mq.ws.send(mqPacket(kind === 'pubr' ? 0x31 : 0x30, [mqStr(topic), netEnc.encode(payload)]));   // 'pubr' — с флагом retain (брокер отдаёт объявление новым подписчикам)
    return true;
  } catch (e) { return false; }
}
// Мини-MQTT: подключение к первому живому брокеру (connect / subscribe / publish / ping).
// clientId — идентификатор клиента, onOpen(mq) — CONNACK получен, onFail() — брокеры недоступны,
// onMsg(topic, payload) — входящая публикация.
function mqConnect(clientId, onOpen, onFail, onMsg) {
  let idx = 0;
  const mq = { ws: null, tid: 0, sub: [], open: false, dead: false };
  function close() {
    if (mq.tid) { clearInterval(mq.tid); mq.tid = 0; }
    if (mq.ws) { try { mq.ws.close(); } catch (e) { /* уже закрыт */ } }
    mq.ws = null; mq.open = false;
  }
  function fail() { if (mq.dead) return; mq.dead = true; close(); if (onFail) onFail(); }
  function next() {
    if (mq.dead) return;
    if (idx >= NET_BROKERS.length) { fail(); return; }
    const url = NET_BROKERS[idx++];
    let ws;
    try { ws = new WebSocket(url, 'mqtt'); } catch (e) { next(); return; }
    ws.binaryType = 'arraybuffer';
    mq.ws = ws;
    let buf = new Uint8Array(0), got = false;
    const tm = setTimeout(function () { if (!got) { try { ws.close(); } catch (e) { /* нет */ } } }, 7000);
    ws.onerror = function () { };
    ws.onclose = function () {
      clearTimeout(tm);
      if (mq.dead || mq.ws !== ws) return;
      close();
      if (!got) next(); else fail();
    };
    ws.onopen = function () {
      ws.send(mqPacket(0x10, [new Uint8Array([0, 4, 77, 81, 84, 84, 4, 2, 0, 50]), mqStr(clientId)]));
    };
    ws.onmessage = function (ev) {
      const ch = new Uint8Array(ev.data), nb = new Uint8Array(buf.length + ch.length);
      nb.set(buf); nb.set(ch, buf.length); buf = nb;
      for (;;) {
        const pk = mqParse(buf);
        if (!pk) break;
        buf = buf.subarray(pk.size);
        if (pk.type === 0x20) {
          got = true; clearTimeout(tm); mq.open = true;
          for (let i = 0; i < mq.sub.length; i++) mqSend(mq, 'sub', mq.sub[i]);
          mq.tid = setInterval(function () { if (ws.readyState === 1) ws.send(new Uint8Array([0xC0, 0])); }, 25000);
          if (onOpen) onOpen(mq);
        } else if ((pk.type & 0xF0) === 0x30) {
          if (onMsg) onMsg(pk.topic, pk.payload);
        }
      }
    };
  }
  next();
  return mq;
}
// --- Режим «локальная сеть» (LAN): быстрое прямое соединение в одной Wi-Fi -----------------------
// Браузер прячет локальный IPv4 в host-кандидатах (mDNS .local), а NAT роутера часто не умеет
// hairpin — в одной сети прямой канал не поднимается. В режиме LAN каждый игрок сообщает свой
// локальный адрес (авто или вручную), напарник подставляет его вместо mDNS-имени — пинг 1-5 мс,
// 30 Гц снапшоты, брокер нужен только для рукопожатия (и остаётся запасным релеем).
function netLanIpOk(ip) {
  if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(String(ip || ''))) return false;
  const p = String(ip).split('.');
  for (let i = 0; i < 4; i++) if (+p[i] > 255) return false;
  return true;
}
function netPrivIp(s) {
  const m = String(s || '').match(/\b(?:10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})\b/);
  return m ? m[0] : '';
}
// Разбор строки ICE-кандидата: приватный адрес (host без mDNS / srflx-raddr) и публичный (srflx.address)
function netCandAddr(str) {
  const f = String(str || '').split(' '), i = f.indexOf('typ'), out = { priv: '', pub: '' };
  if (f.length < 8 || i < 0) return out;
  if (f[i + 1] === 'host' && f[4].indexOf('.local') < 0) out.priv = netPrivIp(f[4]);
  else if (f[i + 1] === 'srflx') {
    const j = f.indexOf('raddr');
    out.priv = (j >= 0 ? netPrivIp(f[j + 1]) : '') || netPrivIp(f[4]);
    if (!out.priv && netLanIpOk(f[4])) out.pub = f[4];
  }
  return out;
}
// Свой локальный IPv4 — авто-пробой из НЕСКОЛЬКИХ независимых источников (mDNS-обфускацию обходим, где браузер даёт):
//  1) host-кандидаты БЕЗ STUN (приходят мгновенно): Safari/Firefox и Chrome с отключённой mDNS отдают адрес прямо;
//  2) srflx-кандидат: в Chrome настоящий LAN-IP лежит в relatedAddress / raddr, а address — публичный IP;
//  3) адресная строка (если игра открыта по IP, напр. http://192.168.1.5:8000);
//  4) собираем ВСЕ приватные адреса (Wi-Fi + кабель + VPN): напарник подставит каждый, лишний не мешает.
function netLanProbe(cb) {
  const found = [], pub = { ip: '' };
  let done = false, watch = 0, hostPc = null, stunPc = null;
  const add = function (ip) { if (ip && found.indexOf(ip) < 0 && found.length < 4) found.push(ip); };
  const fin = function () {
    if (done) return; done = true;
    if (watch) { clearInterval(watch); watch = 0; }
    if (hostPc) { try { hostPc.close(); } catch (e) { /* уже */ } }
    if (stunPc) { try { stunPc.close(); } catch (e) { /* уже */ } }
    cb(found, pub.ip);
  };
  if (typeof RTCPeerConnection === 'undefined') { fin(); return; }
  try { if (typeof location !== 'undefined') add(netPrivIp(location.hostname)); } catch (e) { /* нет location */ }
  const cand = function (str) {
    const ca = netCandAddr(str);
    if (ca.priv) add(ca.priv);
    if (ca.pub) pub.ip = ca.pub;
  };
  const sdpCand = function (pc) {
    try {
      const sdp = pc && pc.localDescription && pc.localDescription.sdp;
      const m = sdp ? sdp.match(/a=candidate:[^\r\n]+/g) : null;
      if (m) for (let i = 0; i < m.length; i++) cand(m[i].slice(2));
    } catch (e) { /* нет SDP */ }
  };
  const scan = function (pc) {
    if (!pc || typeof pc.getStats !== 'function') return;
    try {
      const p = pc.getStats();
      if (!p || !p.then) return;
      p.then(function (st) {
        try {
          st.forEach(function (r) {
            if (!r || !(r.type === 'local-candidate' || r.type === 'candidate')) return;
            const ad = String(r.address || r.ip || '');
            if (r.candidateType === 'host' && ad.indexOf('.local') < 0) add(netPrivIp(ad));
            add(netPrivIp(r.relatedAddress));                    // LAN-IP в Chrome (у srflx-кандидата)
            if (r.candidateType === 'srflx' && !netPrivIp(ad) && netLanIpOk(ad)) pub.ip = ad;
          });
        } catch (e) { /* нет статистики */ }
      }).catch(function () { /* нет статистики */ });
    } catch (e) { /* нет статистики */ }
  };
  const mk = function (ice) {
    let pc = null;
    try { pc = new RTCPeerConnection({ iceServers: ice, bundlePolicy: 'max-bundle' }); } catch (e) { return null; }
    pc.onicecandidate = function (ev) { if (ev.candidate && ev.candidate.candidate) cand(ev.candidate.candidate); };
    try {
      pc.createDataChannel('probe');
      const o = pc.createOffer();
      if (o && o.then) o.then(function (d) { return pc.setLocalDescription(d); })
        .then(function () { sdpCand(pc); scan(pc); }).catch(function () { /* не собралось */ });
    } catch (e) { /* не собралось */ }
    return pc;
  };
  hostPc = mk([]);                                  // host-кандидаты: мгновенно и без сети
  stunPc = mk(NET_STUN);                            // srflx: LAN-IP (raddr/relatedAddress) + публичный IP
  if (!hostPc && !stunPc) { fin(); return; }
  const gs = function (pc) { return !pc || pc.iceGatheringState === 'complete'; };
  watch = setInterval(function () {
    sdpCand(hostPc); sdpCand(stunPc); scan(hostPc); scan(stunPc);
    if (gs(hostPc) && gs(stunPc)) fin();            // оба пробоя закончили сбор — не ждём таймер
  }, 150);
  setTimeout(fin, NET_PROBE_T * 1000);
}
// Все корректные IPv4 из сообщения 'lan' напарника (новый формат: ip + ips, старый — только ip)
function netLanIpsOf(m) {
  const out = [], add = function (v) {
    const s = String(v || '').trim();
    if (netLanIpOk(s) && out.indexOf(s) < 0 && out.length < 4) out.push(s);
  };
  if (m && Array.isArray(m.ips)) for (let i = 0; i < m.ips.length; i++) add(m.ips[i]);
  if (m) add(m.ip);
  return out;
}
// Копия host-кандидата напарника с его LAN-адресом вместо mDNS-имени (порт/ufrag не меняются)
function netLanSub(c, ip) {
  if (!ip || !c || !c.candidate) return null;
  const f = String(c.candidate).split(' ');
  if (f.length < 8 || f[7] !== 'host' || f[4].indexOf('.local') < 0) return null;
  f[4] = ip;
  return { candidate: f.join(' '), sdpMid: c.sdpMid, sdpMLineIndex: c.sdpMLineIndex, usernameFragment: c.usernameFragment };
}
// Строка ICE-кандидата («candidate:... 1 udp 2122260223 192.168.1.5 51234 typ host ...») → поля для панели
function netCandInfo(str) {
  const f = String(str || '').split(' ');
  const i = f.indexOf('typ'), j = f.indexOf('raddr'), addr = f[4] || '';
  return {
    typ: i >= 0 ? (f[i + 1] || '?') : '?', addr: addr, port: f[5] || '',
    proto: String(f[2] || '').toLowerCase(), mdns: addr.indexOf('.local') > 0,
    rel: j >= 0 ? (f[j + 1] || '') : ''
  };
}
function netCandLine(c) {
  let s = (c.sub ? 'LAN-' : '') + (c.typ || '?') + ' ' + (c.addr || '?') + (c.port ? ':' + c.port : '') +
    (c.proto ? '/' + c.proto : '');
  if (c.mdns) s += ' (mDNS)';
  else if (c.typ === 'relay' && c.rel) s += ' (rel ' + c.rel + ')';
  return s;
}
function netCandCol(c) {
  if (c.sub) return '#7dfb8a';
  if (c.typ === 'relay') return '#c9a0ff';
  if (c.typ === 'srflx' || c.typ === 'prflx') return '#9fd4ff';
  if (c.mdns) return '#ffb86a';
  return '#b8e6c0';
}
function netDiagKb(n) { return n >= 1024 ? Math.round(n / 102.4) / 10 + ' КБ' : (n | 0) + ' Б'; }
