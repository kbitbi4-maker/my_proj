/* ===================== «РОЛЕВАЯ»: СЕТЕВАЯ ИГРА (КООП 2–3 ИГРОКА) ===================== */
// Тот же проверенный транспорт, что в «ДИНО» (common/net-transport.js): лобби и обмен SDP через
// мини-MQTT-брокер, WebRTC DataChannel P2P + trickle ICE, запасной релей через брокер, режим LAN
// (прямое соединение по локальным IP), автодиагностика (клавиша F9).
// Хост считает мир (монстры, бой, добыча) и шлёт снапшоты 20 Гц; клиенты шлют ввод своего героя,
// своего героя предсказывают локально (плавная подтяжка к хосту, без телепортов).
const RPG_NET_APP = 'rpg3cm';             // префикс топиков лобби/игры
const RPG_NET_VER = 3;                    // версия протокола (3 — снапшот героя несёт abilPts и умения; ходьбы кликом нет)
const NET_SNAP_DT = 1 / 20;               // частота снапшотов хоста (с)
const NET_RELAY_SNAP = 1 / 10;            // частота снапшотов в релей-режиме
const NET_CONN_T = 7;                     // ожидание WebRTC до ухода на релей (с)
const NET_PSTATE = ['play', 'dead', 'victory'];
const NET_GO_CHUNK = 12000;               // размер куска большой посылки 'go' (карта ~700 КБ: WebRTC не пропускает >256 КБ)
const NET_SNAP_ERR = 2.2;                 // расхождение предсказания (тайлы), при котором герой прыгает к хосту
const NET_CORR_MIN = 0.12;                // меньше — не поправляем (шум), тайлы
const NET_CORR_SPEED = 4.2;               // скорость плавной подтяжки своего героя к хосту, тайлов/с
const MAT_IDS = ['bone', 'hide', 'iron', 'essence', 'crystal'];
const ITEM_IDS_NET = ['ironSword', 'steelSword', 'kingsBlade', 'huntBow', 'boneBow', 'stormBow',
  'appStaff', 'flameStaff', 'arcaneStaff', 'holyMace', 'lightMace', 'dawnMace',
  'leatherArmor', 'mantle', 'chainMail', 'lightRobe', 'plateArmor', 'archRobe'];

const net = {
  on: false, role: '', phase: 'off', err: '', id: '', name: '',
  myCid: 'r' + Math.random().toString(36).slice(2, 8),
  lobby: {}, sel: 0, rects: [], titleRect: null,
  mq: null, sigOk: false,
  rtc: {},                    // cid -> { cid, pc, dc, iceQ, name, cls, gotHi, relay, open }
  peerOrder: [],              // порядок подключённых напарников (хост)
  roster: [],                 // [{ cid, name, cls }] — хост первый
  cls: 0,                     // выбранный класс (индекс HERO_ORDER)
  hostCid: '', hostName: '', hostCls: 0, myIdx: 0,
  relay: false, gotHi: false, connT: 0, hiT: 0, hbT: 0, pingT: 0, pingAt: 0, rtt: 0,
  lastSnapAt: 0, lastSnapSent: 0, snapT: 0,
  iceQ: [], iceMdns: [], iceState: '',
  lan: false, lanIp: '', lanIps: [], lanSrc: '', lanGen: 0, pubIp: '', lanHint: '',
  peerIp: '', peerIps: [], lanWait: false, lanT: 0, lanClash: false,
  diag: { open: false, loc: [], rem: [], cand: {}, pairs: [], sel: '', dtls: '', at: -99, nextAt: 0, copied: -99, copyRect: null,
    lan: '', lanAt: -99, lanN: 0 },
  // клиентская сторона
  emap: {}, prPool: [], hist: [], appX: 0, appY: 0, errX: 0, errY: 0,
  lastK: -1, lastInAt: 0, lastAtk: -1, dpN: -1, paused: false, mt: {}, cmsg: '',
  goBuf: null, goAt: 0, goSeq: 0
};
try {
  if (typeof localStorage !== 'undefined') {
    const li = localStorage.getItem('rpg3_lanip') || '';
    net.lanHint = netLanIpOk(li) ? li : '';
    net.lan = localStorage.getItem('rpg3_lan') === '1';
  }
} catch (e) { /* приватный режим */ }
function netName(s) { return String(s || 'ИГРОК').slice(0, 12); }
function netPeerCount() { return net.peerOrder.length; }
function netRosterSend() { netSend({ t: 'roster', list: net.roster, hostCls: net.hostCls }); }
// Отправка: конкретному напарнику (cid) или всем (без cid — хост рассылает)
function netSend(obj, cid) {
  const txt = JSON.stringify(obj);
  if (cid) {
    const rec = net.rtc[cid];
    if (rec && rec.dc && rec.dc.readyState === 'open') { try { rec.dc.send(txt); return; } catch (e) { /* закрылся */ } }
    if (net.relay) netPubRelay(txt);
    return;
  }
  let relayed = false;
  for (const id in net.rtc) {
    const rec = net.rtc[id];
    if (rec.dc && rec.dc.readyState === 'open') { try { rec.dc.send(txt); continue; } catch (e) { /* закрылся */ } }
    if (rec.relay) relayed = true;
  }
  if (net.relay || relayed) netPubRelay(txt);
}
function netPubRelay(txt) {
  if (!net.id) return false;
  return mqSend(net.mq, 'pub', RPG_NET_APP + '/g/' + net.id + '/r', JSON.stringify({ t: 'r', f: net.myCid, d: txt }));
}
function netMqConnect(onOpen, onFail) {
  return mqConnect(net.myCid, function (mq) { net.sigOk = true; if (onOpen) onOpen(mq); }, onFail, netOnMq);
}
function netPubLobby(obj) { mqSend(net.mq, 'pub', RPG_NET_APP + '/lobby', JSON.stringify(obj)); }
function netPubGame(obj) { if (net.id) mqSend(net.mq, 'pub', RPG_NET_APP + '/g/' + net.id, JSON.stringify(obj)); }
function netOnMq(topic, payload) {
  let m; try { m = JSON.parse(payload); } catch (e) { return; }
  if (!m || typeof m !== 'object') return;
  if (topic === RPG_NET_APP + '/lobby') {
    if (m.t === 'game' && m.v === RPG_NET_VER && m.c && m.c !== net.myCid) {
      net.lobby[m.g] = { id: m.g, name: netName(m.n), c: m.c, t: rg.t };
    }
    return;
  }
  if (net.id && topic === RPG_NET_APP + '/g/' + net.id + '/r') {       // релей: сообщения через брокер
    if (m.f !== net.myCid && typeof m.d === 'string') netOnMsg(m.d, m.f);
    return;
  }
  if (!net.id || topic !== RPG_NET_APP + '/g/' + net.id) return;
  if (m.t === 'join' && net.role === 'host' && !net.on && (net.phase === 'host' || net.phase === 'ready')) { netHostAccept(m.from); return; }
  if (m.t === 'full' && m.to === net.myCid) { netFail('В ИГРЕ УЖЕ 3 ИГРОКА'); return; }
  if (m.t === 'sdp' && m.to === net.myCid) { netOnSdp(m); return; }
  if (m.t === 'ice' && m.to === net.myCid && m.c) { netAddIce(m.c, m.from); return; }
  if (m.t === 'lan') {
    if (m.from === net.myCid) return;
    const ips = netLanIpsOf(m);
    net.diag.lan = "ip='" + (ips[0] || '') + "' q=" + (m.q ? 1 : 0); net.diag.lanAt = rg.t; net.diag.lanN++;
    if (m.q && !net.lan && !net.on) { net.lan = true; netLanSave(); netLanGet(false); }
    if (ips.length) netLanSetPeer(ips);
    if (m.q) netLanSend(false);
    return;
  }
}
// --- ICE-кандидаты ручейком (trickle) ---
function netIceOut(pc, rec, to) {
  pc.onicecandidate = function (ev) {
    if (rec.pc !== pc || !ev.candidate || !ev.candidate.candidate) return;
    let c;
    try { c = ev.candidate.toJSON(); } catch (e) { c = { candidate: ev.candidate.candidate, sdpMid: ev.candidate.sdpMid, sdpMLineIndex: ev.candidate.sdpMLineIndex }; }
    netDiagCand('loc', c.candidate);
    const ca = netCandAddr(c.candidate);
    if (ca.pub) net.pubIp = ca.pub;
    if (net.lan && ca.priv) netAutoIp(ca.priv, true);
    netPubGame({ t: 'ice', from: net.myCid, to: to, c: c });
  };
}
function netIceAdd(rec, c) {
  if (!rec || !rec.pc) return;
  if (!rec.pc.remoteDescription || !rec.pc.remoteDescription.type) { rec.iceQ.push(c); return; }
  try { const p = rec.pc.addIceCandidate(c); if (p && p.catch) p.catch(function () { /* не подошёл */ }); }
  catch (e) { /* не подошёл */ }
}
function netApplyRemoteIce(rec, c) {
  if (!rec || !c) return;
  if (c.candidate && String(c.candidate).indexOf('.local') > 0) {
    net.iceMdns.push(c);
    if (net.lan) netLanSubAdd(rec, c);
  }
  netIceAdd(rec, c);
  netDiagCand('rem', c.candidate, false);
}
function netAddIce(c, from) {
  if (!c) return;
  const rec = net.rtc[from];
  if (!rec) { net.iceQ.push({ c: c, from: from }); return; }
  netApplyRemoteIce(rec, c);
}
function netFlushIce(rec) {
  if (!rec || !rec.pc) return;
  const q = rec.iceQ; rec.iceQ = [];
  for (let i = 0; i < q.length; i++) netApplyRemoteIce(rec, q[i]);
  const gq = net.iceQ; net.iceQ = [];
  for (let i = 0; i < gq.length; i++) {
    if (gq[i].from === rec.cid) netApplyRemoteIce(rec, gq[i].c);
    else net.iceQ.push(gq[i]);
  }
}
function netLanSetPeer(ips) {
  const mine = net.lanIps.length ? net.lanIps : (net.lanIp ? [net.lanIp] : []), other = [];
  for (let i = 0; i < ips.length; i++) if (mine.indexOf(ips[i]) < 0) other.push(ips[i]);
  if (!other.length) { if (mine.length) net.lanClash = true; return; }
  const same = other.length === net.peerIps.length && other.every(function (v, i) { return v === net.peerIps[i]; });
  if (same && !net.lanClash) return;
  net.lanClash = false; net.peerIps = other; net.peerIp = other[0];
  netLanApplyIp();
}
function netPeerIps() { return net.peerIps.length ? net.peerIps : (net.peerIp ? [net.peerIp] : []); }
function netAutoIp(ip, send) {
  if (!ip || !netLanIpOk(ip)) return false;
  if (net.lanSrc === 'вручную' && net.lanIp) return false;
  let ch = false;
  if (net.lanIps.indexOf(ip) < 0 && net.lanIps.length < 4) { net.lanIps.push(ip); ch = true; }
  if (!net.lanIp) { net.lanIp = ip; ch = true; }
  if (!ch) return false;
  net.lanSrc = 'авто'; net.lanClash = false;
  if (send) { netLanSave(); netLanSend(true); }
  return true;
}
function netLanEdit() {
  let v = null;
  try {
    v = (typeof prompt === 'function') ? prompt('IP ЭТОГО устройства в локальной сети (например 192.168.1.5).\n' +
      'ПК: ipconfig · Телефон: Настройки → Wi-Fi → этот Wi-Fi → IP-адрес.\nПустое поле — стереть и определить автоматически',
      net.lanIp || net.lanHint || '') : null;
  } catch (e) { v = null; }
  if (v === null || typeof v === 'undefined') return;
  v = String(v).trim();
  if (v && !netLanIpOk(v)) { net.err = 'НЕВЕРНЫЙ IP — НУЖЕН ВИД 192.168.1.5'; return; }
  net.lanIp = v; net.lanIps = v ? [v] : []; net.lanSrc = v ? 'вручную' : '';
  if (v) net.lanHint = v;
  netLanSave();
  net.lanClash = false;
  if (!net.lan) return;
  net.err = '';
  if (v) netLanSend(true); else netLanGet(true);
}
function netLanSave() {
  try {
    if (typeof localStorage !== 'undefined') {
      if (net.lanIp) net.lanHint = net.lanIp;
      localStorage.setItem('rpg3_lanip', net.lanHint || '');
      localStorage.setItem('rpg3_lan', net.lan ? '1' : '');
    }
  } catch (e) { /* нет хранилища */ }
}
function netLanReset() {
  net.lanGen++;
  net.lanIp = ''; net.lanIps = []; net.lanSrc = ''; net.peerIp = ''; net.peerIps = [];
  net.lanClash = false; net.lanT = 0; net.iceMdns = []; net.lanWait = false;
}
function netLanSend(q) {
  if (net.id && (net.phase === 'host' || net.phase === 'conn' || net.phase === 'ready'))
    netPubGame({ t: 'lan', from: net.myCid, ip: net.lanIp || '',
      ips: net.lanIps.length ? net.lanIps.slice(0) : (net.lanIp ? [net.lanIp] : []), q: q ? 1 : 0 });
}
function netLanSubAdd(rec, c) {
  if (!rec || !rec.pc) return;
  const ips = netPeerIps(), mine = net.lanIps.length ? net.lanIps : (net.lanIp ? [net.lanIp] : []);
  for (let i = 0; i < ips.length; i++) {
    if (mine.indexOf(ips[i]) >= 0) continue;
    const sub = netLanSub(c, ips[i]);
    if (sub) { netIceAdd(rec, sub); netDiagCand('rem', sub.candidate, true); }
  }
}
function netLanApplyIp() {
  if (!net.lan || !netPeerIps().length) return;
  for (const id in net.rtc) {
    const rec = net.rtc[id];
    if (!rec.pc) continue;
    for (let i = 0; i < net.iceMdns.length; i++) netLanSubAdd(rec, net.iceMdns[i]);
  }
}
function netLanGet(q) {
  if (net.lanIp) { netLanSend(q); return; }
  if (net.lanWait) return;
  const gen = net.lanGen;
  net.lanWait = true;
  netLanProbe(function (ips, pub) {
    if (gen !== net.lanGen) return;
    net.lanWait = false;
    if (pub) net.pubIp = pub;
    if (ips && ips.length) {
      for (let i = 0; i < ips.length; i++) netAutoIp(ips[i], false);
      net.lanHint = net.lanIp;
      netLanSave();
      netLanSend(q);
      net.err = '';
      return;
    }
    if (net.phase === 'conn') net.err = 'IP НЕ ЗАДАН — НАЖМИТЕ I И ВВЕДИТЕ IP ЭТОГО УСТРОЙСТВА';
  });
}
function netLanToggle() {
  net.lan = !net.lan;
  rsfx.ui();
  netLanSave();
  if (!net.lan) return;
  net.err = '';
  netLanApplyIp();
  netLanGet(true);
}

// --- Автодиагностика соединения (F9 — вкл/выкл в экране сети и в бою, F8 — отчёт в буфер) ---
function netDiagReset() {
  const dg = net.diag;
  dg.loc = []; dg.rem = []; dg.cand = {}; dg.pairs = []; dg.sel = ''; dg.dtls = ''; dg.at = -99; dg.nextAt = 0;
  dg.lan = ''; dg.lanAt = -99; dg.lanN = 0;
}
function netDiagToggle() { net.diag.open = !net.diag.open; net.diag.nextAt = 0; rsfx.ui(); }
function netDiagCand(side, str, sub) {
  if (!str) return;
  const list = net.diag[side];
  for (let i = 0; i < list.length; i++) if (list[i].raw === str) return;
  const c = netCandInfo(str);
  c.raw = String(str); c.sub = !!sub;
  list.push(c);
}
function netDiagRead(st) {
  const dg = net.diag;
  if (!st || typeof st.forEach !== 'function') return;
  const cand = {}, pairs = [];
  let sel = '';
  st.forEach(function (r) {
    if (!r || typeof r !== 'object') return;
    if (r.type === 'local-candidate' || r.type === 'remote-candidate' || r.type === 'candidate') {
      cand[r.id] = { typ: r.candidateType || '', addr: r.address || r.ip || '', port: r.port || '', proto: r.protocol || '', rel: r.relatedAddress || '' };
    } else if (r.type === 'candidate-pair') {
      pairs.push({ id: r.id || '', state: r.state || '', nom: !!r.nominated, lid: r.localCandidateId || '', rid: r.remoteCandidateId || '',
        rtt: (typeof r.currentRoundTripTime === 'number') ? r.currentRoundTripTime : -1, tx: r.bytesSent || 0, rx: r.bytesReceived || 0,
        req: r.requestsSent || 0, resp: r.responsesReceived || 0 });
    } else if (r.type === 'transport') {
      if (r.selectedCandidatePairId) sel = r.selectedCandidatePairId;
      if (r.dtlsState) dg.dtls = r.dtlsState;
    }
  });
  dg.cand = cand; dg.pairs = pairs; dg.sel = sel; dg.at = rg.t;
}
function netDiagPc() {
  for (const id in net.rtc) if (net.rtc[id].pc) return net.rtc[id].pc;
  return null;
}
function netDiagPoll() {
  const dg = net.diag, pc = netDiagPc();
  if (!pc || rg.t < dg.nextAt) return;
  dg.nextAt = rg.t + 0.7;
  try {
    const p = pc.getStats();
    if (p && p.then) p.then(netDiagRead).catch(function () { /* нет статистики */ });
  } catch (e) { /* нет статистики */ }
}
function netDiagSel() {
  const ps = net.diag.pairs || [];
  if (!ps.length) return null;
  if (net.diag.sel) for (let i = 0; i < ps.length; i++) if (ps[i].id === net.diag.sel && ps[i].state === 'succeeded') return ps[i];
  for (let i = 0; i < ps.length; i++) if (ps[i].state === 'succeeded' && ps[i].nom) return ps[i];
  for (let i = 0; i < ps.length; i++) if (ps[i].state === 'succeeded') return ps[i];
  return null;
}
function netDiagSideText(id) {
  const c = net.diag.cand[id];
  if (!c) return '?';
  let s = (c.typ || '?') + ' ' + (c.addr || '?') + (c.port ? ':' + c.port : '');
  if (c.addr && c.addr.indexOf('.local') > 0) s += '(mDNS)';
  return s;
}
function netDiagPairLine(p) {
  let s = netDiagSideText(p.lid) + ' ↔ ' + netDiagSideText(p.rid) + (p.state ? ' [' + p.state + ']' : '');
  if (p.rtt >= 0) s += ' rtt ' + Math.round(p.rtt * 1000) + ' мс';
  if (p.tx || p.rx) s += ' tx ' + netDiagKb(p.tx) + '/rx ' + netDiagKb(p.rx);
  return s;
}
function netDiagVerdict() {
  const dg = net.diag;
  let open = 0, total = 0;
  for (const id in net.rtc) { total++; if (net.rtc[id].dc && net.rtc[id].dc.readyState === 'open') open++; }
  if (open && open === total) { const sp = netDiagSel(); return ['КАНАЛ РАБОТАЕТ (прямой WebRTC)' + (sp ? ': ' + netDiagPairLine(sp) : '')]; }
  if (net.relay) return ['WEBRTC НЕ ПРОБИЛСЯ — ИГРА ЧЕРЕЗ РЕЛЕЙ (БРОКЕР)', net.lan
    ? ((!net.lanIp || !net.peerIp) ? 'LAN НЕ ПОЛОН — включите LAN (L) и введите IP (I)' : 'файрвол / изоляция Wi-Fi / разные подсети')
    : 'включите LAN (L) в одной Wi-Fi или проверьте интернет'];
  const pc = netDiagPc();
  if (!pc) return ['ПРЯМОЙ КАНАЛ ЕЩЁ НЕ НАЧАТ — ждём SDP/напарника'];
  if (!dg.loc.length) return ['СВОИ КАНДИДАТЫ НЕ СОБРАНЫ — STUN/TURN недоступны?'];
  if (!dg.rem.length) return ['КАНДИДАТЫ НАПАРНИКА НЕ ПРИШЛИ — брокер/SDP?'];
  const sel = netDiagSel();
  if (sel) return ['ЛУЧШАЯ ПАРА: ' + netDiagPairLine(sel)];
  return ['ПАРЫ ЕЩЁ ПРОВЕРЯЮТСЯ / ПРОВАЛЕНЫ (' + dg.pairs.length + ' пар)'];
}
function netDiagText() {
  const dg = net.diag, L = [];
  const role = net.role === 'host' ? 'ХОСТ' : net.role === 'client' ? 'КЛИЕНТ' : '—';
  let ua = '—'; try { ua = (typeof navigator !== 'undefined' && navigator.userAgent) || '—'; } catch (e) { /* нет */ }
  L.push('=== РОЛЕВАЯ: ПРОКЛЯТИЕ БЕЗУМНОГО КОРОЛЯ ' + RPG_VERSION + ' — ДИАГНОСТИКА СЕТИ ===');
  L.push('время: ' + new Date().toISOString() + ' (t=' + Math.round(rg.t * 10) / 10 + ')');
  L.push('браузер: ' + ua);
  L.push('роль: ' + role + ' · фаза: ' + net.phase + ' · состояние: ' + rg.state + ' · игроков: ' + net.roster.length);
  L.push('игра: ' + (net.id || '—') + ' · myCid: ' + net.myCid + ' · трафик: ' + (net.relay ? 'РЕЛЕЙ' : 'WebRTC') + ' · rtt: ' + net.rtt + ' мс');
  L.push('LAN: ' + (net.lan ? 'ВКЛ' : 'ВЫКЛ') + ' · мой IP: ' + (net.lanIp || '—') + (net.lanSrc ? ' (' + net.lanSrc + ')' : '') +
    ' · все IP: ' + (net.lanIps.join(', ') || '—') + ' · IP напарника: ' + (net.peerIp || '—') + (net.peerIps.length > 1 ? ' (' + net.peerIps.join(', ') + ')' : ''));
  L.push('ошибка: ' + (net.err || '—'));
  L.push('СВОИ КАНДИДАТЫ (' + dg.loc.length + '):');
  for (let i = 0; i < dg.loc.length; i++) L.push('  → ' + netCandLine(dg.loc[i]));
  L.push('КАНДИДАТЫ НАПАРНИКА (' + dg.rem.length + '):');
  for (let i = 0; i < dg.rem.length; i++) L.push('  ← ' + netCandLine(dg.rem[i]) + (dg.rem[i].sub ? ' [LAN-подмена]' : ''));
  L.push('ПАРЫ (' + dg.pairs.length + '):');
  for (let i = 0; i < dg.pairs.length; i++) L.push('  [' + dg.pairs[i].state + '] ' + netDiagPairLine(dg.pairs[i]));
  L.push('ВЫВОД:');
  const v = netDiagVerdict();
  for (let i = 0; i < v.length; i++) L.push('  ' + v[i]);
  L.push('СЫРЫЕ КАНДИДАТЫ:');
  for (let i = 0; i < dg.loc.length; i++) L.push('  loc: ' + dg.loc[i].raw);
  for (let i = 0; i < dg.rem.length; i++) L.push('  rem: ' + dg.rem[i].raw);
  return L.join('\n');
}
function netDiagCopy() {
  const txt = netDiagText();
  copyText(txt);
  net.diag.copied = rg.t;
  rsfx.ui();
  return txt;
}
function netDiagClick(pt) {
  const r = net.diag.copyRect;
  if (r && pt.x >= r.x && pt.x <= r.x + r.w && pt.y >= r.y && pt.y <= r.y + r.h) { netDiagCopy(); return true; }
  return false;
}

// ===================== СОЕДИНЕНИЕ: WebRTC + релей + имена/классы =====================
function netNewRec(cid) {
  return { cid: cid, pc: null, dc: null, iceQ: [], name: '', cls: 0, gotHi: false, relay: false, connT: 0, hero: null,
    k: 0, atk: 0, ks: Object.create(null), wasAtk: 0 };
}
function netCloseRtc() {
  for (const id in net.rtc) {
    const rec = net.rtc[id];
    if (rec.dc) { try { rec.dc.onclose = null; rec.dc.close(); } catch (e) { /* уже */ } }
    if (rec.pc) { try { rec.pc.oniceconnectionstatechange = null; rec.pc.close(); } catch (e) { /* уже */ } }
  }
  net.rtc = {}; net.iceQ = []; net.relay = false; net.gotHi = false; net.connT = 0; net.hiT = 0;
  net.iceMdns = []; net.iceState = ''; net.lanT = 0; net.lanClash = false;
}
function netHiTo(rec) {
  if (!rec) return;
  netSend({ t: 'hi', v: RPG_NET_VER, n: net.name, c: net.cls, k: rec.gotHi ? 1 : 0 }, rec.cid);
}
function netHi() {
  if (net.role === 'host') {
    for (const id in net.rtc) netHiTo(net.rtc[id]);
  } else if (net.hostCid) {
    netSend({ t: 'hi', v: RPG_NET_VER, n: net.name, c: net.cls, k: net.gotHi ? 1 : 0 }, net.hostCid);
  }
}
// Клиент ушёл на релей (WebRTC не пробился): трафик через тот же MQTT-брокер
function netRelayOn() {
  if (net.relay || !net.mq || !net.mq.open || !net.id) return;
  netCloseRtc();
  net.relay = true; net.gotHi = false; net.connT = 0; net.hiT = 0;
  mqSend(net.mq, 'sub', RPG_NET_APP + '/g/' + net.id + '/r');
  net.phase = 'ready';
  netHi();
  net.err = '';
  rsfx.ui();
}
// Хост: конкретный напарник не пробился по WebRTC — он общается через релей-топик
function netHostRelayPeer(rec) {
  if (!rec || rec.relay) return;
  rec.relay = true; rec.gotHi = false; rec.connT = 0;
  if (rec.pc) { try { rec.pc.oniceconnectionstatechange = null; rec.pc.close(); } catch (e) { /* уже */ } rec.pc = null; rec.dc = null; }
  if (!net.relay) { net.relay = true; mqSend(net.mq, 'sub', RPG_NET_APP + '/g/' + net.id + '/r'); }
}
function netIceWatch(pc, rec) {
  pc.oniceconnectionstatechange = function () {
    if (rec.pc !== pc) return;
    net.iceState = pc.iceConnectionState;
    if (pc.iceConnectionState !== 'failed') return;
    if (net.on) netAbort('СВЯЗЬ ПОТЕРЯНА');
    else if (net.role === 'client') netRelayOn();
    else netHostRelayPeer(rec);
  };
}
function netAttachDc(rec, dc) {
  rec.dc = dc;
  dc.onopen = function () {
    rec.gotHi = false; rec.connT = 0;
    if (net.role === 'client') { net.phase = 'ready'; net.err = ''; }
    netHi();
    rsfx.ui();
  };
  dc.onmessage = function (ev) { netOnMsg(ev.data, rec.cid); };
  dc.onclose = function () {
    if (net.on) netAbort('СВЯЗЬ ПОТЕРЯНА');
    else if (net.role === 'client') netRelayOn();
    else netHostRelayPeer(rec);
  };
  dc.onerror = function () { };
}
function netHostAccept(cid) {
  if (!cid || net.role !== 'host') return;
  if (net.rtc[cid]) return;
  if (Object.keys(net.rtc).length >= 2) { netPubGame({ t: 'full', to: cid }); return; }
  const rec = netNewRec(cid);
  net.rtc[cid] = rec;
  netDiagReset();
  if (typeof RTCPeerConnection === 'undefined') { netHostRelayPeer(rec); return; }
  try {
    const pc = new RTCPeerConnection(netRtcCfg());
    rec.pc = pc;
    netIceWatch(pc, rec);
    netIceOut(pc, rec, cid);
    if (net.lan) netLanSend(true);
    netAttachDc(rec, pc.createDataChannel('rpg', { ordered: true }));
    pc.createOffer().then(function (off) { return pc.setLocalDescription(off); }).then(function () {
      netPubGame({ t: 'sdp', from: net.myCid, to: cid, sdp: pc.localDescription.sdp, v: RPG_NET_VER });
    }).catch(function () { netHostRelayPeer(rec); });
  } catch (e) { netHostRelayPeer(rec); }
}
async function netOnSdp(m) {
  try {
    if (net.role === 'client' && !net.rtc[m.from]) {
      netDiagReset();
      const rec = netNewRec(m.from);
      net.rtc[m.from] = rec;
      const pc = new RTCPeerConnection(netRtcCfg());
      rec.pc = pc;
      netIceWatch(pc, rec);
      netIceOut(pc, rec, m.from);
      if (net.lan) netLanSend(true);
      pc.ondatachannel = function (ev) { netAttachDc(rec, ev.channel); };
      await pc.setRemoteDescription({ type: 'offer', sdp: m.sdp });
      netFlushIce(rec);
      const ans = await pc.createAnswer();
      await pc.setLocalDescription(ans);
      netPubGame({ t: 'sdp', from: net.myCid, to: m.from, sdp: pc.localDescription.sdp, v: RPG_NET_VER });
    } else if (net.role === 'host' && m.sdp) {
      const rec = net.rtc[m.from];
      if (rec && rec.pc) {
        await rec.pc.setRemoteDescription({ type: 'answer', sdp: m.sdp });
        netFlushIce(rec);
      }
    }
  } catch (e) {
    if (net.role === 'client') netRelayOn();
    else { const rec = net.rtc[m.from || '']; if (rec) netHostRelayPeer(rec); }
  }
}
// Классы игроков: у каждого свой (без повторов — иначе одному классу не хватит оружия в крафте)
function netFreeCls(used) {
  for (let i = 0; i < HERO_ORDER.length; i++) if (!used[i]) return i;
  return 0;
}
function netFixClsFor(cid, want) {
  const used = {};
  if (cid !== net.myCid) used[net.cls] = 1;
  for (const id in net.rtc) {
    if (id === cid) continue;
    const r = net.rtc[id];
    if (r && r.gotHi) used[r.cls] = 1;
  }
  if (want == null || used[want]) want = netFreeCls(used);
  if (cid === net.myCid) net.cls = want;
  else { const r = net.rtc[cid]; if (r) r.cls = want; }
  return want;
}
function netRosterRebuild() {
  if (net.role !== 'host') return;
  const list = [{ cid: net.myCid, name: net.name, cls: net.cls }];
  for (let i = 0; i < net.peerOrder.length; i++) {
    const rec = net.rtc[net.peerOrder[i]];
    if (rec && rec.gotHi) list.push({ cid: rec.cid, name: rec.name, cls: rec.cls });
  }
  net.roster = list;
  net.hostCls = net.cls;
  netRosterSend();
}
function netClassPick(cls) {
  cls = clamp(cls | 0, 0, HERO_ORDER.length - 1);
  if (net.role === 'host') {
    net.cls = cls;
    netFixClsFor(net.myCid, cls);
    netRosterRebuild();
  } else if (net.role === 'client') {
    net.cls = cls;
    netSend({ t: 'ch', cls: cls }, net.hostCid);
  }
  rsfx.ui();
}

// ===================== ПРИЁМ СООБЩЕНИЙ (канал/релей) =====================
function netPeerByHero(h) {
  for (const id in net.rtc) if (net.rtc[id].hero === h) return net.rtc[id];
  return null;
}
function netFindMonsterNid(nid) {
  for (let i = 0; i < rg.monsters.length; i++) if (rg.monsters[i].alive && rg.monsters[i].nid === nid) return rg.monsters[i];
  return null;
}
function netOnMsg(data, from) {
  let m; try { m = JSON.parse(data); } catch (e) { return; }
  if (!m || typeof m !== 'object') return;
  net.lastSnapAt = rg.t;
  const rec = from ? net.rtc[from] : null;
  switch (m.t) {
    case 'hi':
      if (m.v !== RPG_NET_VER) { netAbort('РАЗНЫЕ ВЕРСИИ ИГРЫ'); return; }
      if (net.role === 'host') {
        let r1 = net.rtc[from];
        if (!r1) { if (Object.keys(net.rtc).length >= 2) { netSend({ t: 'full' }, from); return; } r1 = net.rtc[from] = netNewRec(from); }
        if (net.peerOrder.indexOf(from) < 0) net.peerOrder.push(from);
        r1.gotHi = true; r1.name = netName(m.n); r1.cls = clamp(m.c | 0, 0, HERO_ORDER.length - 1);
        netFixClsFor(from, r1.cls);
        if (net.phase === 'host') net.phase = 'ready';
        netHiTo(r1);
        netRosterRebuild();
        net.err = '';
        if (!m.k) netHiTo(r1);                     // напарник нас ещё не знает — представляемся
      } else {
        net.gotHi = true; net.hostName = netName(m.n); net.hostCls = clamp(m.c | 0, 0, HERO_ORDER.length - 1);
        net.phase = 'ready'; net.err = '';
        if (!m.k) netHi();
      }
      return;
    case 'roster':
      if (net.role === 'client') {
        net.roster = m.list || [];
        net.hostCls = m.hostCls | 0;
        for (let i = 0; i < net.roster.length; i++) if (net.roster[i].cid === net.myCid) { net.cls = net.roster[i].cls | 0; net.myIdx = i; }
      }
      return;
    case 'ch':
      if (net.role === 'host' && rec) {
        rec.cls = clamp(m.cls | 0, 0, HERO_ORDER.length - 1);
        netFixClsFor(from, rec.cls);
        netRosterRebuild();
      }
      return;
    case 'p': netSend({ t: 'q' }, from); return;
    case 'q': if (net.pingAt) { net.rtt = Math.max(0, Math.round(performance.now() - net.pingAt)); net.pingAt = 0; } return;
    case 'i':
      if (net.role === 'host' && rec) {
        rec.k = m.k | 0;
        if (m.ax !== undefined) { rec.ax = +m.ax || 0; rec.ay = +m.ay || 0; }
      }
      return;
    case 'a': if (net.role === 'host' && rec) rec.atk = m.v ? 1 : 0; return;
    case 'tg':
      if (net.role === 'host' && rec && rec.hero) {
        const tgt = netFindMonsterNid(m.id | 0);
        if (tgt) rec.hero.target = tgt;
      }
      return;
    case 'f': if (net.role === 'host' && rec && rec.hero) doInteract(rec.hero); return;
    case 'cr':
      if (net.role === 'host' && m.i >= 0 && RECIPES[m.i]) {
        const ldr = rg.leader;
        if (rec && rec.idx != null && rg.heroes[rec.idx]) rg.leader = rec.idx;   // броню — герою клиента
        doCraft(RECIPES[m.i]);
        rg.leader = ldr;
      }
      return;
    case 'sp': if (net.role === 'host' && rg.heroes[m.h | 0]) heroSpend(rg.heroes[m.h | 0], m.st); return;
    // выбор умения напарником (каждые 3 уровня): хост применяет тот же выбор своему экземпляру героя
    case 'ab': if (net.role === 'host' && rg.heroes[m.h | 0]) applyAbilityPick(rg.heroes[m.h | 0], m.id, !!m.up); return;
    case 'go': if (net.role === 'client') netClientRun(m); return;
    // большая посылка 'go' (карта ~700 КБ) приходит кусками: WebRTC не шлёт сообщения больше 256 КБ
    case 'goc':
      if (net.role === 'client') {
        if (!net.goBuf || net.goBuf.id !== m.id) net.goBuf = { id: m.id, n: m.n | 0, parts: [], got: 0 };
        const g = net.goBuf;
        net.goAt = rg.t;
        const pi = m.i | 0;
        if (pi >= 0 && pi < g.n && g.parts[pi] === undefined) { g.parts[pi] = m.d; g.got++; }
        if (g.got >= g.n) {
          net.goBuf = null;
          let msg = null;
          try { msg = JSON.parse(g.parts.join('')); } catch (e) { msg = null; }
          if (msg && msg.t === 'go') netClientRun(msg);
          else if (net.phase === 'ready') netSend({ t: 'gor' }, net.hostCid);
        }
      }
      return;
    case 'gor': if (net.role === 'host' && net.on) netHostAfterStart(from && from !== net.myCid ? from : ''); return;
    case 's': if (net.role === 'client') netApplySnap(m); return;
    case 'restart': if (net.role === 'host' && (rg.state === 'dead' || rg.state === 'victory')) runStart(); return;
    case 'bye': netAbort('НАПАРНИК ОТКЛЮЧИЛСЯ'); return;
  }
}
// --- Экран сети: лобби, создание, вход ---
function netSigStart() {
  if (net.mq && net.mq.open) { mqSend(net.mq, 'sub', RPG_NET_APP + '/lobby'); return; }
  net.sigOk = false;
  net.mq = netMqConnect(function (mq) { net.err = ''; mqSend(mq, 'sub', RPG_NET_APP + '/lobby'); },
    function () { net.sigOk = false; net.err = 'ЛОББИ НЕДОСТУПНО — ПРОВЕРЬТЕ ИНТЕРНЕТ (R — ПОВТОР)'; });
}
function netEnter() {
  if (rg.state !== 'title' && rg.state !== 'net') return;
  rg.state = 'net'; net.phase = 'lobby'; net.err = ''; net.lobby = {}; net.sel = 0;
  net.role = ''; net.id = ''; net.on = false; net.hostCid = ''; net.hostName = ''; net.roster = [];
  net.peerOrder = []; net.cls = 0;
  net.goBuf = null; net.goAt = 0;
  netCloseRtc();
  netLanReset();
  netDiagReset();
  if (!net.name) net.name = 'ИГРОК-' + Math.floor(10 + Math.random() * 90);
  netSigStart();
  rsfx.ui();
}
function netLeave() {
  netPubLobby({ t: 'bye', c: net.myCid });
  netSend({ t: 'bye' });
  netCloseRtc();
  netLanReset();
  netDiagReset();
  net.role = ''; net.id = ''; net.phase = 'off'; net.err = ''; net.on = false;
  net.roster = []; net.peerOrder = []; net.hostCid = ''; net.hostName = '';
  net.paused = false;
  rg.state = 'title'; rg.menu = '';
  rsfx.ui();
}
function netFail(msg) {
  net.err = msg || '';
  netSend({ t: 'bye' });
  netCloseRtc();
  netLanReset();
  net.role = ''; net.phase = 'lobby'; net.id = ''; net.hostCid = ''; net.roster = []; net.peerOrder = [];
  net.on = false; net.paused = false;
  if (rg.state !== 'net') rg.state = 'net';
  rg.menu = '';
  rsfx.ui();
}
function netAbort(msg) {
  const playing = net.on;
  netSend({ t: 'bye' });
  netCloseRtc();
  netLanReset();
  net.on = false; net.roster = []; net.peerOrder = []; net.paused = false;
  net.role = ''; net.id = ''; net.phase = 'lobby'; net.rtt = 0; net.myIdx = 0;
  net.emap = {}; net.prPool = []; net.hist.length = 0;
  if (playing) {
    rg.state = 'title'; rg.menu = '';
    rg.netMsg = msg ? { text: msg, t: 0 } : null;
    rsfx.die();
  } else netFail(msg);
}
function netHostCreate() {
  if (!net.mq || !net.mq.open) { net.err = 'ЛОББИ НЕДОСТУПНО — ПРОВЕРЬТЕ ИНТЕРНЕТ'; return; }
  netCloseRtc();
  netLanReset();
  net.role = 'host'; net.phase = 'host'; net.err = ''; net.roster = []; net.peerOrder = []; net.gotHi = false;
  net.cls = clamp(net.cls | 0, 0, HERO_ORDER.length - 1);
  net.id = 'R' + Math.random().toString(36).slice(2, 5).toUpperCase();
  mqSend(net.mq, 'sub', RPG_NET_APP + '/g/' + net.id);
  net.hbT = 0;
  if (net.lan) netLanGet(false);
  rsfx.ui();
}
function netJoin(id) {
  const g = net.lobby[id];
  if (!g || !net.mq || !net.mq.open) return;
  netCloseRtc();
  netLanReset();
  net.role = 'client'; net.phase = 'conn'; net.err = ''; net.lanT = 0.8;
  net.id = id; net.hostCid = g.c; net.hostName = g.name; net.myIdx = 1; net.gotHi = false; net.connT = 0;
  if (net.lan && !net.lanIp) netLanGet(true);
  mqSend(net.mq, 'sub', RPG_NET_APP + '/g/' + id);
  netPubGame({ t: 'join', from: net.myCid, to: g.c, v: RPG_NET_VER });
  rsfx.ui();
}
function netLobbyIds() {
  const ids = Object.keys(net.lobby);
  ids.sort(function (a, b) { return net.lobby[b].t - net.lobby[a].t; });
  return ids.slice(0, 7);
}
// Хост жмёт ПРОБЕЛ в готовой комнате: собираем отряд из игроков и стартуем
function netHostStart() {
  if (net.role !== 'host' || net.phase !== 'ready') return;
  netRosterRebuild();
  if (net.roster.length < 2) { net.err = 'ЖДЁМ НАПАРНИКА'; return; }
  net.on = true; net.myIdx = 0;
  runStart();
}
// Большая посылка ('go' с картой ~700 КБ) кусками: DataChannel не пропускает сообщение больше 256 КБ
// (dc.send бросал исключение и 'go' терялся — клиент навсегда оставался на «ЖДЁМ СТАРТА ХОСТА»)
function netSendGo(cid, obj) {
  if (!cid || cid === net.myCid) return;
  const txt = JSON.stringify(obj);
  if (txt.length <= NET_GO_CHUNK) { netSend(obj, cid); return; }
  net.goSeq = (net.goSeq || 0) + 1;
  const id = net.goSeq + '-' + Math.round(rg.t * 100);
  const n = Math.ceil(txt.length / NET_GO_CHUNK);
  for (let i = 0; i < n; i++) netSend({ t: 'goc', id: id, i: i, n: n, d: txt.slice(i * NET_GO_CHUNK, (i + 1) * NET_GO_CHUNK) }, cid);
}
// Хост: после старта забега — разослать 'go' напарникам (карта + состав отряда + кто есть кто).
// onlyCid — повторить одному напарнику (потерялся кусок в релее).
function netHostAfterStart(onlyCid) {
  net.on = true; net.role = 'host'; net.myIdx = 0;
  net.lastSnapSent = 0; net.lastSnapAt = rg.t; net.snapT = 0; net.dpN = -1;
  const mapJSON = mapToJSON(rg.map);
  let i = 1;
  for (let k = 0; k < net.roster.length; k++) {
    const p = net.roster[k];
    if (p.cid === net.myCid) continue;
    const idx = i++;
    if (onlyCid && p.cid !== onlyCid) continue;
    const rec = net.rtc[p.cid];
    if (rec) { rec.hero = rg.heroes[idx] || null; rec.k = 0; rec.atk = 0; rec.ax = 0; rec.ay = 0; rec.ks = Object.create(null); rec.idx = idx; }
    netSendGo(p.cid, { t: 'go', map: mapJSON, roster: net.roster, you: idx, start: rg.map.start, sk: rg.startSkill || {} });
  }
}

// ===================== ХОСТ: ввод напарников, снапшоты мира =====================
// Герой напарника — обычный playerUpdate с подменой клавиш/мыши на его ввод (маска + атака)
function netHeroUpdate(h, dt) {
  const rec = netPeerByHero(h);
  if (!rec) return;
  const myKeys = rg.keys, myMouse = rg.mouse;
  const ks = rec.ks;
  ks['KeyW'] = ks['ArrowUp'] = !!(rec.k & 1);
  ks['KeyS'] = ks['ArrowDown'] = !!(rec.k & 2);
  ks['KeyA'] = ks['ArrowLeft'] = !!(rec.k & 4);
  ks['KeyD'] = ks['ArrowRight'] = !!(rec.k & 8);
  ks['KeyQ'] = !!(rec.k & 16);
  ks['KeyE'] = !!(rec.k & 32);
  ks['KeyR'] = !!(rec.k & 64);
  ks['Space'] = false;
  rg.keys = ks;
  rg.mouse = { attack: !!rec.atk, x: 0, y: 0, down: false };
  rg.netAim = (rec.ax || rec.ay) ? { x: rec.ax, y: rec.ay } : null;     // прицел напарника (курсор/джойстик)
  playerUpdate(h, dt, h);
  rg.netAim = null;
  rg.keys = myKeys; rg.mouse = myMouse;
}
// Сериализация героя (компактный массив): позиция, hp/mp, уровень, статы, экипировка, КД, анимация,
// выборы умений (abilPts) и изученные умения строкой «id:ранг,...»
function netSkillsStr(h) {
  let s = '';
  for (let i = 0; i < h.skills.length; i++) s += (i ? ',' : '') + h.skills[i].id + ':' + h.skills[i].rank;
  return s;
}
function netHeroArr(h) {
  return [Math.round(h.x * 100) / 100, Math.round(h.y * 100) / 100, h.flip ? 1 : 0, h.dead ? 1 : 0, Math.round((h.downT || 0) * 10),
    Math.round(h.hp), h.maxHp, Math.round(h.mp), h.maxMp, h.level, Math.round(h.xp), h.xpNext, h.points,
    h.str, h.dex, h.int, h.vit, ITEM_IDS_NET.indexOf(h.gear.weapon), ITEM_IDS_NET.indexOf(h.gear.armor),
    Math.round((h.cd.basic || 0) * 100), Math.round((h.cd.q || 0) * 100), Math.round((h.cd.e || 0) * 100),
    Math.max(0, ['idle', 'walk', 'attack'].indexOf(h.anim)), Math.round(h.animT * 10), h.hitFlash > 0 ? 1 : 0,
    h.abilPts | 0, netSkillsStr(h)];
}
function netMonArr(m) {
  const boss = m.boss ? 1 : 0;
  const bi = boss ? Math.max(0, Object.keys(BOSSES).indexOf(m.type)) : 0;   // индекс босса в BOSSES
  const t = boss ? 100 + bi : Math.max(0, MON_ORDER.indexOf(m.type));
  return [m.nid | 0, t, Math.round(m.x * 100) / 100, Math.round(m.y * 100) / 100, Math.round(m.hp), m.maxHp,
    Math.max(0, ['idle', 'walk', 'attack'].indexOf(m.anim)), m.flip ? 1 : 0, m.hitFlash > 0 ? 1 : 0, boss ? (m.phase || 1) : 0];
}
function netBuildSnap() {
  const st = rg.menu ? 3 : (rg.state === 'dead' ? 1 : rg.state === 'victory' ? 2 : 0);
  const s = { t: 's', st: st, k: rg.killsTotal, qi: rg.questIdx, et: Math.round(rg.endT * 100),
    g: [rg.loot.gold].concat(MAT_IDS.map(function (k) { return rg.loot.mats[k] || 0; })),
    hs: [], ms: [], ps: [] };
  for (let i = 0; i < rg.heroes.length; i++) s.hs.push(netHeroArr(rg.heroes[i]));
  for (let i = 0; i < rg.monsters.length; i++) {
    const m = rg.monsters[i];
    if (!m.alive || !m.nid) continue;
    let near = false;
    for (let j = 0; j < rg.heroes.length; j++) {
      const h = rg.heroes[j];
      if (Math.hypot(h.x - m.x, h.y - m.y) < 17) { near = true; break; }
    }
    if (near) s.ms.push(netMonArr(m));
  }
  for (let i = 0; i < rg.proj.length; i++) {
    const p = rg.proj[i];
    s.ps.push([p.kind || 'arrow', Math.round(p.x * 100) / 100, Math.round(p.y * 100) / 100, p.vx < 0 ? 0 : 1]);
  }
  const op = [];
  for (const k in rg.opened) if (rg.opened[k]) op.push(k);
  s.op = op;
  const dp = [];
  for (let i = 0; i < rg.map.objects.length; i++) if (rg.map.objects[i].dead) dp.push(i);
  s.dp = dp;
  s.ex = rg.exit ? [rg.exit.k, rg.exit.x, rg.exit.y] : 0;      // переход после босса (лодка/скальный проход)
  return s;
}
function netHostTick(dt) {
  if (net.role !== 'host' || !net.on) return;
  if (rg.state !== 'play' && rg.state !== 'dead' && rg.state !== 'victory') return;
  net.pingT -= dt;
  if (net.pingT <= 0) { net.pingT = 1; net.pingAt = performance.now(); netSend({ t: 'p' }); }
  if (rg.t - net.lastSnapSent < (net.relay ? NET_RELAY_SNAP : NET_SNAP_DT)) return;
  for (const id in net.rtc) {
    const rec = net.rtc[id];
    if (rec.dc && rec.dc.bufferedAmount > 90000) return;       // канал забит — пропускаем кадр
  }
  net.lastSnapSent = rg.t;
  netSend(netBuildSnap());
}

// ===================== КЛИЕНТ: мир из снапшотов + предсказание своего героя =====================
function netClientRun(m) {
  net.on = true; net.role = 'client'; net.myIdx = m.you | 0;
  net.roster = m.roster || [];
  if (m.sk) rg.startSkill = m.sk;                    // стартовые умения, выбранные хостом на экране отряда
  net.hostCls = net.roster.length ? (net.roster[0].cls | 0) : 0;
  const map = m.map ? mapFromJSON(m.map) : null;
  if (map) { rg.map = map; }
  if (rg.map) { mapResetProps(rg.map); }
  rg.monsters = []; rg.proj = []; net.prPool = []; net.emap = {}; rg.fx = []; rg.floats = [];
  rg.boss = null; rg.bossDead = false; rg.bossFight = false; rg.victoryT = 0;
  rg.portalT = 0; rg.exit = null; rg.bossPos = null;
  rg.killsTotal = 0; rg.questIdx = 0; rg.opened = {};
  rg.loot = { gold: 0, mats: {} };
  rg.heroes = [];
  const start = (rg.map && rg.map.start) || { x: 2, y: 2 };
  const sp = nearestFree(rg.map, start.x, start.y, 8);
  for (let i = 0; i < net.roster.length; i++) {
    const p = net.roster[i];
    const clsId = HERO_ORDER[clamp(p.cls | 0, 0, HERO_ORDER.length - 1)] || HERO_ORDER[0];
    const h = heroNew(clsId, false, (rg.startSkill && rg.startSkill[clsId]) || '');
    const pos = nearestFree(rg.map, sp.x + (i === 0 ? 0 : (i === 1 ? 0.9 : -0.9)), sp.y + (i > 1 ? 0.9 : 0), 5);
    h.x = h.tx = pos.x; h.y = h.ty = pos.y;
    h.isPlayer = (i === net.myIdx); h.auto = false; h.netIdx = i;
    h.faceX = 0.707; h.faceY = 0.707; h.flip = false;
    rg.heroes.push(h);
  }
  rg.leader = clamp(net.myIdx, 0, Math.max(0, rg.heroes.length - 1));
  rg.cam = { x: 0, y: 0, init: false };
  rg.menu = ''; rg.msg = ''; rg.msgT = 0; rg.state = 'play'; rg.endT = 0;
  net.errX = 0; net.errY = 0; net.appX = 0; net.appY = 0; net.hist.length = 0;
  net.goBuf = null; net.goAt = 0;
  net.lastSnapAt = rg.t; net.dpN = -1; net.lastK = -1; net.lastAtk = -1; net.paused = false;
  rsfx.ui();
}
function netMonMirror(typeIdx) {
  if (typeIdx >= 100) {
    const ids = Object.keys(BOSSES), bid = ids[Math.max(0, Math.min(ids.length - 1, typeIdx - 100))] || 'madKing';
    const def = BOSSES[bid];
    return { type: bid, def: def, x: 0, y: 0, tx: 0, ty: 0, hp: 1, maxHp: 1, anim: 'idle', animT: 0, flip: true,
      hitFlash: 0, alive: true, boss: true, phase: 1, aggro: true, slow: 0, nid: 0 };
  }
  const id = MON_ORDER[typeIdx] || MON_ORDER[0], def = MONSTERS[id];
  return { type: id, def: def, x: 0, y: 0, tx: 0, ty: 0, hp: 1, maxHp: 1, anim: 'idle', animT: 0, flip: true,
    hitFlash: 0, alive: true, boss: false, phase: 1, aggro: true, slow: 0, nid: 0 };
}
function netApplyMonsters(list) {
  const seen = {};
  let boss = null;
  for (let i = 0; i < list.length; i++) {
    const a = list[i], id = a[0];
    seen[id] = 1;
    let m = net.emap[id];
    if (!m) { m = netMonMirror(a[1]); m.nid = id; m.x = m.tx = a[2]; m.y = m.ty = a[3]; net.emap[id] = m; rg.monsters.push(m); }
    if (a[4] < m.hp) {
      const d = Math.max(1, Math.round(m.hp - a[4]));
      addFloat(m.x, m.y - 0.5, String(d), '#ffffff', rpgHeadPx(m.def));
      m.hitFlash = 0.12;
      rsfx.hit();
    }
    m.tx = a[2]; m.ty = a[3]; m.hp = a[4]; m.maxHp = a[5];
    m.anim = ['idle', 'walk', 'attack'][a[6] || 0] || 'idle';
    m.flip = !!a[7];
    if (a[8]) m.hitFlash = Math.max(m.hitFlash, 0.1);
    m.phase = a[9] || 1;
    if (m.boss) boss = m;
  }
  for (const id in net.emap) {
    if (seen[id]) continue;
    const m = net.emap[id];
    delete net.emap[id];
    const k = rg.monsters.indexOf(m);
    if (k >= 0) rg.monsters.splice(k, 1);
    let near = !!m.boss;
    for (let j = 0; j < rg.heroes.length; j++) {
      if (Math.hypot(rg.heroes[j].x - m.x, rg.heroes[j].y - m.y) < 9) { near = true; break; }
    }
    if (near) {                                                  // рядом — значит убит (взрыв); ушёл из радиуса — убираем молча
      addFx({ kind: 'boom', x: m.x, y: m.y, r: m.boss ? 2.6 : 0.8, dur: m.boss ? 0.9 : 0.35, col: m.boss ? '#ff5030' : '#c0c8d8' });
      if (m.boss) { rsfx.boss(); if (rg.boss === m) rg.boss = null; }
      else rsfx.die();
    } else if (rg.boss === m) rg.boss = null;
  }
  if (boss) rg.boss = boss;
  else if (rg.boss && !net.emap[rg.boss.nid]) rg.boss = null;
}
function netApplyProj(list) {
  const pool = net.prPool;
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    let p = pool[i];
    if (!p) p = pool[i] = { kind: a[0], x: a[1], y: a[2], tx: a[1], ty: a[2], vx: a[3] ? 1 : -1, vy: 0, from: 'hero', dmg: 0, life: 1, t: 0 };
    p.kind = a[0]; p.tx = a[1]; p.ty = a[2]; p.vx = a[3] ? 1 : -1;
  }
  pool.length = list.length;
  rg.proj = pool.slice();
}
function netApplyHero(h, a, own) {
  const oldHp = h.hp;
  h.tx = a[0]; h.ty = a[1];
  h.flip = !!a[2]; h.dead = !!a[3]; h.downT = a[4] / 10;
  const wi = ITEM_IDS_NET[a[17]], ai = ITEM_IDS_NET[a[18]];
  if (a[9] !== h.level || a[13] !== h.str || a[14] !== h.dex || a[15] !== h.int || a[16] !== h.vit ||
      (wi || null) !== h.gear.weapon || (ai || null) !== h.gear.armor) {
    h.level = a[9]; h.xp = a[10]; h.xpNext = a[11]; h.points = a[12];
    h.str = a[13]; h.dex = a[14]; h.int = a[15]; h.vit = a[16];
    h.gear.weapon = wi || null; h.gear.armor = ai || null;
    heroRecalc(h, true);
  }
  h.hp = a[5]; h.maxHp = a[6]; h.mp = a[7]; h.maxMp = a[8];
  // выборы умений и изученные умения (клиент качает своего героя сам — тогда у него те же варианты, что у хоста)
  const skStr = a[26] || '';
  if ((a[25] | 0) !== h.abilPts || skStr !== netSkillsStr(h)) {
    h.abilPts = a[25] | 0;
    if (skStr !== netSkillsStr(h)) {
      const parts = skStr ? skStr.split(',') : [];
      h.skills = [];
      for (let i = 0; i < parts.length; i++) {
        const q = parts[i].split(':');
        h.skills.push({ id: q[0] || '', rank: Math.max(1, q[1] | 0 || 1) });
      }
      if (!h.skills.length) h.skills.push({ id: '', rank: 1 });
    }
  }
  h.cd.basic = (a[19] || 0) / 100; h.cd.q = (a[20] || 0) / 100; h.cd.e = (a[21] || 0) / 100;
  if (!own) {
    h.anim = ['idle', 'walk', 'attack'][a[22] || 0] || 'idle';
    h.animT = (a[23] || 0) / 10;
    h.hitFlash = a[24] ? 0.12 : 0;
  }
  if (own) {
    if (a[5] < oldHp - 0.5) addFloat(h.x, h.y - 0.6, '-' + Math.round(oldHp - a[5]), '#ff6a5a', rpgHeadPx(h.def));
    if (h.dead) { net.errX = 0; net.errY = 0; return; }
    const ex = a[0] - h.x, ey = a[1] - h.y, d = Math.hypot(ex, ey);
    if (d > NET_SNAP_ERR) { h.x = a[0]; h.y = a[1]; net.errX = 0; net.errY = 0; net.hist.length = 0; }
    else if (d > NET_CORR_MIN) { net.errX = ex; net.errY = ey; }
    else { net.errX = 0; net.errY = 0; }
  }
}
function netApplySnap(m) {
  if (net.role !== 'client') return;
  net.lastSnapAt = rg.t;
  if (m.st === 3) {
    net.paused = true;
    if (!rg.menu) rg.menu = 'netwait';              // своя панель (герой/умения/кузница) остаётся открытой и на паузе хоста
  } else {
    if (net.paused) { net.paused = false; if (rg.menu === 'netwait') rg.menu = ''; }
    if (m.st === 1) { if (rg.state !== 'dead') { rg.state = 'dead'; rg.endT = 0; } }
    else if (m.st === 2) { if (rg.state !== 'victory') { rg.state = 'victory'; rg.endT = 0; } }
    else if (m.st === 0 && (rg.state === 'dead' || rg.state === 'victory')) { rg.state = 'play'; rg.endT = 0; }
  }
  if ((m.qi | 0) > rg.questIdx) { rg.msg = 'КВЕСТ ВЫПОЛНЕН!'; rg.msgT = 2.6; rsfx.quest(); }
  rg.killsTotal = m.k | 0; rg.questIdx = m.qi | 0;
  if (m.g) {
    rg.loot.gold = m.g[0] | 0;
    for (let i = 0; i < MAT_IDS.length; i++) rg.loot.mats[MAT_IDS[i]] = m.g[i + 1] | 0;
  }
  if (m.op) { rg.opened = {}; for (let i = 0; i < m.op.length; i++) rg.opened[m.op[i]] = true; }
  if (m.dp && m.dp.length !== net.dpN) {
    let full = net.dpN < 0;                            // первый снапшот — просто пересобираем карту
    net.dpN = m.dp.length;
    for (let i = 0; i < m.dp.length; i++) {
      const o = rg.map.objects[m.dp[i]];
      if (!o || o.dead) continue;
      o.dead = true; o.hp = 0;
      if (full) continue;
      if (typeof mapPropGone === 'function') mapPropGone(rg.map, o);   // только клетки объекта (без мигания)
      else full = true;
    }
    if (full) mapRebuild(rg.map);
  }
  if (m.ex && !rg.exit) {                              // переход на следующую карту открылся у хоста
    const o = { k: m.ex[0], x: m.ex[1], y: m.ex[2] };
    rg.map.objects.push(o);
    rg.exit = o;
    mapPropAdd(rg.map, o);
    rg.msg = 'ПЕРЕХОД ОТКРЫТ — ЖМИ F'; rg.msgT = 3;
  }
  if (m.hs) for (let i = 0; i < m.hs.length && i < rg.heroes.length; i++) netApplyHero(rg.heroes[i], m.hs[i], i === net.myIdx);
  netApplyMonsters(m.ms || []);
  netApplyProj(m.ps || []);
}
// Кадр клиента: своё управление (с предсказанием своего героя), мир плавно подтягивается к снапшотам
function netClientPlay(dt) {
  const own = rg.heroes[net.myIdx] || rg.heroes[0];
  if (!net.paused) netClientInput(dt);                 // при открытой панели шлём «стоим» (netClientInput сам обнуляет ввод)
  if (!net.paused && rg.state === 'play' && own && !own.dead && !rg.menu) {
    if (net.errX || net.errY) {
      const l = Math.hypot(net.errX, net.errY);
      if (l > 0.001) {
        const step = Math.min(l, NET_CORR_SPEED * dt);
        const sx = net.errX / l * step, sy = net.errY / l * step;
        own.x += sx; own.y += sy; net.errX -= sx; net.errY -= sy; net.appX += sx; net.appY += sy;
      }
    }
    playerUpdate(own, dt, own);
  }
  const k = Math.min(1, dt * 16);
  for (let i = 0; i < rg.heroes.length; i++) {
    const h = rg.heroes[i];
    h.animT += dt; if (h.hitFlash > 0) h.hitFlash -= dt;
    if (i !== net.myIdx && h.tx != null) { h.x += (h.tx - h.x) * k; h.y += (h.ty - h.y) * k; }
  }
  for (let i = 0; i < rg.monsters.length; i++) {
    const m = rg.monsters[i];
    m.animT += dt; if (m.hitFlash > 0) m.hitFlash -= dt;
    m.x += (m.tx - m.x) * Math.min(1, dt * 14); m.y += (m.ty - m.y) * Math.min(1, dt * 14);
  }
  for (let i = 0; i < rg.proj.length; i++) {
    const p = rg.proj[i];
    p.x += (p.tx - p.x) * Math.min(1, dt * 22); p.y += (p.ty - p.y) * Math.min(1, dt * 22);
  }
  updateFx(dt);
  if (!net.paused) {
    net.pingT -= dt;
    if (net.pingT <= 0) { net.pingT = 1; net.pingAt = performance.now(); netSend({ t: 'p' }, net.hostCid); }
    if (rg.state === 'play' && rg.t - net.lastSnapAt > 3.5) netAbort('СВЯЗЬ ПОТЕРЯНА');
  }
}
// Ввод клиента хосту: маска клавиш (1 W 2 S 4 A 8 D 16 Q 32 E 64 R) по изменению и 8 раз в секунду,
// плюс направление прицела (ax, ay — оси тайлов) для атаки «в сторону» (курсор/джойстик прицела).
// Открыта панель (rg.menu) — герой стоит: хост получает нулевой ввод.
function netClientInput(dt) {
  const ks = rg.keys, touch = rg.touch && rg.touch.on;
  const mv = typeof playerMoveVec === 'function' ? playerMoveVec() : null;
  const idle = !!rg.menu;
  let k = 0, atk = 0;
  if (!idle) {
    if (ks['KeyW'] || ks['ArrowUp'] || (mv && mv.sy < -0.35)) k |= 1;
    if (ks['KeyS'] || ks['ArrowDown'] || (mv && mv.sy > 0.35)) k |= 2;
    if (ks['KeyA'] || ks['ArrowLeft'] || (mv && mv.sx < -0.35)) k |= 4;
    if (ks['KeyD'] || ks['ArrowRight'] || (mv && mv.sx > 0.35)) k |= 8;
    const mb = (rg.mouse && rg.mouse.held) || {};
    if (ks['KeyQ'] || (touch && rg.touch.q) || mb.lmb === 'q' || mb.rmb === 'q') k |= 16;
    if (ks['KeyE'] || (touch && rg.touch.e) || mb.lmb === 'e' || mb.rmb === 'e') k |= 32;
    if (ks['KeyR'] || (touch && rg.touch.r) || mb.lmb === 'r' || mb.rmb === 'r') k |= 64;
    atk = (rg.mouse.attack || ks['Space'] || (touch && (rg.touch.atk || rg.touch.atkBtn)) ||
      mb.lmb === 'basic' || mb.rmb === 'basic') ? 1 : 0;
  }
  const own = rg.heroes[net.myIdx] || rg.heroes[0];
  const aim = own && typeof aimDir === 'function' ? aimDir(own) : null;
  const ax = aim ? Math.round(aim.x * 100) / 100 : 0, ay = aim ? Math.round(aim.y * 100) / 100 : 0;
  if (k !== net.lastK || rg.t - net.lastInAt > 0.12 || ax !== net.lastAx || ay !== net.lastAy) {
    net.lastK = k; net.lastInAt = rg.t; net.lastAx = ax; net.lastAy = ay;
    netSend({ t: 'i', k: k, ax: ax, ay: ay }, net.hostCid);
  }
  if (atk !== net.lastAtk) { net.lastAtk = atk; netSend({ t: 'a', v: atk }, net.hostCid); }
}
// Кадр сети (из step): протухание лобби, heartbeat хоста, таймауты WebRTC/релея, пинг, снапшоты хоста
function netTick(dt) {
  for (const id in net.lobby) if (rg.t - net.lobby[id].t > 6) delete net.lobby[id];
  if (net.diag.open || net.on) netDiagPoll();
  if (net.role === 'host' && !net.on && (net.phase === 'host' || net.phase === 'ready')) {
    net.hbT -= dt;
    if (net.hbT <= 0) { net.hbT = 2; netPubLobby({ t: 'game', g: net.id, n: net.name, c: net.myCid, v: RPG_NET_VER }); }
  }
  if (net.role === 'host') {
    for (const id in net.rtc) {
      const rec = net.rtc[id];
      if (!rec.gotHi && !rec.relay) {
        rec.connT = (rec.connT || 0) + dt;
        const lim = net.lan ? (net.lanIp && net.peerIp ? NET_CONN_T + 5 : NET_CONN_T + 18) : NET_CONN_T;
        if (rec.connT > lim) netHostRelayPeer(rec);
      }
      if (rec.relay && !rec.gotHi) {
        rec.hiT = (rec.hiT || 0) - dt;
        if (rec.hiT <= 0) { rec.hiT = 0.6; netHiTo(rec); }
      }
    }
  }
  if (net.role === 'client' && net.phase === 'conn') {
    net.connT += dt;
    if (net.lan && (!net.lanIp || !net.peerIp)) {
      net.lanT -= dt;
      if (net.lanT <= 0) { net.lanT = 1.2; netLanSend(true); if (!net.lanIp && !net.lanWait && !net.on) netLanGet(false); }
    }
    const lim = net.lan ? (net.lanIp && net.peerIp ? NET_CONN_T + 5 : NET_CONN_T + 18) : NET_CONN_T;
    if (net.connT > lim) netRelayOn();
  }
  if (net.lan && net.phase === 'ready' && (!net.lanIp || !net.peerIp)) {
    net.lanT -= dt;
    if (net.lanT <= 0) { net.lanT = 3; netLanSend(true); if (!net.lanIp && !net.lanWait && !net.on) netLanGet(false); }
  }
  if (net.relay && net.phase === 'ready' && net.role === 'client' && !net.gotHi) {
    net.hiT -= dt;
    if (net.hiT <= 0) { net.hiT = 0.6; netHi(); }
    net.connT += dt;
    if (net.connT > 12) { netFail('НАПАРНИК НЕ ОТВЕЧАЕТ — ПОПРОБУЙТЕ ЕЩЁ РАЗ'); return; }
  }
  if (net.role === 'client' && net.goBuf && rg.t - net.goAt > 4) { net.goAt = rg.t; netSend({ t: 'gor' }, net.hostCid); }
  if (net.role === 'host' && net.on) netHostTick(dt);
}

// ===================== ОТРИСОВКА ЭКРАНА СЕТИ =====================
function drawNetWait(txt) {
  ctx.fillStyle = 'rgba(6, 12, 20, 0.72)';
  ctx.fillRect(0, 0, RW, RH);
  text(txt, RW / 2, 196, 22, '#ffe66a', 'center');
  text('ПАУЗА У ХОСТА · 2–3 ИГРОКА', RW / 2, 238, 12, '#9fb3c8', 'center');
}
function drawNetLan(y) {
  const bw = 520, bx = RW / 2 - bw / 2, bh = 26, on = net.lan;
  net.rects.push({ x: bx, y: y, w: bw, h: bh, act: 'lan' });
  ctx.fillStyle = on ? '#14321f' : '#111a24'; ctx.fillRect(bx, y, bw, bh);
  ctx.fillStyle = on ? '#7dfb8a' : '#2f4761';
  ctx.fillRect(bx, y, 4, bh); ctx.fillRect(bx + bw - 4, y, 4, bh);
  text('L — РЕЖИМ LAN: ' + (on ? 'ВКЛ' : 'ВЫКЛ') + (on && net.lanIp ? '  ·  МОЙ IP ' + net.lanIp : ''),
    RW / 2, y + 7, 11, on ? '#eaf3ff' : '#9fb4cd', 'center');
  let sub;
  if (!on) sub = 'одна Wi-Fi: включите LAN на обоих — прямое соединение, пинг 1–5 мс';
  else if (net.lanWait) sub = 'определяем ваш IP в локальной сети...';
  else if (!net.lanIp) sub = 'IP не определён — прямое mDNS; I — ввести IP устройства вручную';
  else if (net.lanClash) sub = 'напарник прислал ваш же IP — введите IP ЭТОГО устройства (I)';
  else if (net.peerIp) sub = 'мой ' + net.lanIp + ' ↔ напарник ' + net.peerIp + (net.iceState ? '  ·  ICE: ' + net.iceState : '') + '  ·  I — сменить IP';
  else sub = 'мой ' + net.lanIp + ' · ждём адрес напарника' + (net.iceState ? '  ·  ICE: ' + net.iceState : '') + '  ·  I — сменить IP';
  if (on) net.rects.push({ x: bx, y: y + bh + 2, w: bw, h: 16, act: 'ip' });
  text(sub, RW / 2, y + bh + 5, 9, on ? '#9fd4ff' : '#8fa6bd', 'center');
}
function drawNetDiag() {
  const dg = net.diag, x0 = 24;
  ctx.fillStyle = 'rgba(4, 10, 18, 0.95)';
  ctx.fillRect(0, 0, RW, RH);
  text('ДИАГНОСТИКА LAN / WEBRTC', x0, 10, 14, '#ffe66a');
  const cw = 160, cx = RW - x0 - cw, cy = 6, chh = 20;
  dg.copyRect = { x: cx, y: cy, w: cw, h: chh };
  ctx.fillStyle = '#14321f'; ctx.fillRect(cx, cy, cw, chh);
  ctx.fillStyle = '#7dfb8a'; ctx.fillRect(cx, cy, 4, chh); ctx.fillRect(cx + cw - 4, cy, 4, chh);
  text('КОПИРОВАТЬ (F8)', cx + cw / 2, cy + 5, 10, '#eaf3ff', 'center');
  if (rg.t - dg.copied < 2.5) text('СКОПИРОВАНО В БУФЕР', cx - 10, 12, 10, '#7dfb8a', 'right');
  else text('F9 — ЗАКРЫТЬ', cx - 10, 12, 10, '#9fb4cd', 'right');
  const role = net.role === 'host' ? 'ХОСТ' : net.role === 'client' ? 'КЛИЕНТ' : '—';
  const pc0 = netDiagPc();
  const tr = net.relay ? 'РЕЛЕЙ (БРОКЕР)' : (pc0 ? 'WebRTC' : 'НЕТ');
  text('РОЛЬ: ' + role + '   LAN: ' + (net.lan ? 'ВКЛ' : 'ВЫКЛ') + '   ICE: ' + (net.iceState || '—') +
    '   DTLS: ' + (dg.dtls || '—') + '   ТРАНСПОРТ: ' + tr + '   PING: ' + net.rtt + ' мс', x0, 30, 10, '#eaf3ff');
  const ipTxt = net.lanIp ? net.lanIp + (net.lanSrc ? ' (' + net.lanSrc + ')' : '') : '—';
  text('МОЙ IP: ' + ipTxt + '   ↔   НАПАРНИК: ' + (net.peerIp || '—') + (net.peerIps.length > 1 ? ' (+' + (net.peerIps.length - 1) + ')' : '') +
    (net.lanClash ? '   КОНФЛИКТ IP — ВВЕДИТЕ СВОЙ (I)' : ''), x0, 45, 10, net.lanClash ? '#ff7a6a' : '#9fd4ff');
  let y = 64;
  const put = function (s, c) { text(s, x0, y, 9, c || '#cfdcea'); y += 12; };
  put('СВОИ КАНДИДАТЫ (' + dg.loc.length + ')' + (dg.loc.length ? ':' : ': пока нет — STUN/TURN недоступны?'), '#7dfb8a');
  for (let i = 0; i < dg.loc.length && i < 4; i++) put('  → ' + netCandLine(dg.loc[i]), netCandCol(dg.loc[i]));
  if (dg.loc.length > 4) put('  … ещё ' + (dg.loc.length - 4), '#8fa6bd');
  put('КАНДИДАТЫ НАПАРНИКА (' + dg.rem.length + ')' + (dg.rem.length ? ':' : ': не пришли'), '#7dfb8a');
  for (let i = 0; i < dg.rem.length && i < 4; i++) put('  ← ' + netCandLine(dg.rem[i]), netCandCol(dg.rem[i]));
  if (dg.rem.length > 4) put('  … ещё ' + (dg.rem.length - 4), '#8fa6bd');
  const ps = dg.pairs || [];
  put('ПАРЫ (' + ps.length + ')' + (dg.at >= 0 ? '  ·  статистика ' + Math.max(0, Math.round(rg.t - dg.at)) + ' с назад' : '') + ':', '#7dfb8a');
  if (!ps.length) put('  пар пока нет — ждём SDP и кандидатов с обеих сторон', '#8fa6bd');
  for (let i = 0; i < ps.length && i < 5; i++) put('  [' + ps[i].state + '] ' + netDiagPairLine(ps[i]),
    ps[i].state === 'succeeded' ? '#7dfb8a' : ps[i].state === 'failed' ? '#ff7a6a' : '#ffe66a');
  const v = netDiagVerdict(), vy = Math.max(y + 8, RH - 56);
  ctx.fillStyle = '#2f4761'; ctx.fillRect(x0, vy - 7, RW - x0 * 2, 2);
  const vc = (pc0 && pc0.iceConnectionState === 'connected') ? '#7dfb8a' : (net.relay ? '#ffb86a' : '#ffe66a');
  for (let i = 0; i < v.length && i < 3; i++) text(v[i], x0, vy + i * 14, 10, i === 0 ? vc : '#b8cbe0');
}
// Экран сети: лобби → ожидание/подключение → выбор класса и старт
function drawNet() {
  ctx.fillStyle = 'rgba(6, 12, 20, 0.84)';
  ctx.fillRect(0, 0, RW, RH);
  net.rects = [];
  text('СЕТЕВАЯ ИГРА · КООП 2–3 ИГРОКА', RW / 2, 14, 22, '#ffe66a', 'center');
  const ph = net.phase;
  if (ph === 'ready') {
    const tr = net.relay ? 'ЧЕРЕЗ БРОКЕР' : (net.lan && net.peerIp ? 'LAN ' + net.lanIp + '↔' + net.peerIp : 'ПРЯМОЕ (P2P)');
    const stTxt = net.role === 'host'
      ? (net.roster.length > 1 ? 'ИГРОКОВ В ОТРЯДЕ: ' + net.roster.length + ' / 3  ·  ' + tr + '  ·  ГОТОВЫ' : 'ИГРА СОЗДАНА ' + net.id + ' — ЖДЁМ НАПАРНИКА...')
      : 'ПОДКЛЮЧЕНО К ' + (net.hostName || 'ХОСТУ') + '  ·  PING ' + net.rtt + ' МС  ·  ' + tr;
    text(stTxt, RW / 2, 48, 11, net.err ? '#ff7a6a' : '#7dfb8a', 'center');
    if (net.err) text(net.err, RW / 2, 64, 10, '#ffb86a', 'center');
    for (let i = 0; i < 3; i++) {
      const p = net.roster[i];
      const col = p ? (p.cid === net.myCid ? '#ffe66a' : '#c8d4e2') : '#55606c';
      text(p ? (p.name + ' — ' + HERO_CLASSES[HERO_ORDER[p.cls | 0]].name) : '— свободное место —', 24 + i * 180, 84, 10, col);
    }
    text('ТВОЙ КЛАСС:', RW / 2, 142, 11, '#9fb3c8', 'center');
    for (let i = 0; i < HERO_ORDER.length; i++) {
      const id = HERO_ORDER[i], c = HERO_CLASSES[id], sel = i === net.cls;
      const taken = net.roster.some(function (p) { return p.cid !== net.myCid && (p.cls | 0) === i; });
      const x = 24 + i * 190, y0 = 164, w = 178, h = 156;
      net.rects.push({ x: x, y: y0, w: w, h: h, act: 'cls', i: i });
      ctx.fillStyle = sel ? 'rgba(49,70,94,0.96)' : 'rgba(13,20,30,0.92)';
      ctx.fillRect(x, y0, w, h);
      ctx.strokeStyle = sel ? '#ffe66a' : (taken ? '#3a2a2a' : '#2f4761');
      ctx.lineWidth = 3;
      ctx.strokeRect(x + 1.5, y0 + 1.5, w - 3, h - 3);
      const md = rpgModelOf(c);
      if (md) {
        const f = rpgFrame(md, 'idle', rg.t + i);
        const k = md.size || 1, fw = f.w * k, fh = f.h * k;
        const sc = Math.min(1, (w - 16) / fw, 60 / fh);      // вписываем модель в карточку класса
        ctx.drawImage(f.normal, Math.round(x + w / 2 - fw * sc / 2), Math.round(y0 + 8 + (60 - fh * sc)), Math.round(fw * sc), Math.round(fh * sc));
      }
      text(c.name, x + w / 2, y0 + 72, 11, sel ? '#ffe66a' : '#c8d4e2', 'center');
      text(c.role, x + w / 2, y0 + 88, 8, '#8fa2b6', 'center');
      text(sel ? '✓ ВЫБРАН' : (taken ? 'ЗАНЯТ' : 'СВОБОДЕН'), x + w / 2, y0 + 106, 9, sel ? '#8fe6a0' : (taken ? '#a05050' : '#9fb3c8'), 'center');
      text('[Q] ' + ((c.abilities && c.abilities[0]) ? c.abilities[0].name.slice(0, 14) : '—'), x + w / 2, y0 + 124, 7, '#7fd4ff', 'center');
      text('умений в пуле: ' + (c.abilities ? c.abilities.length : 0), x + w / 2, y0 + 136, 7, '#7fd4ff', 'center');
    }
    text('← → выбрать класс · у каждого игрока свой класс (классы не повторяются)', RW / 2, 330, 9, '#9fb3c8', 'center');
    if (net.role === 'host') {
      const runnable = net.roster.length >= 2;
      text(runnable ? (Math.floor(rg.t * 2) % 2 === 0 ? 'ПРОБЕЛ / ENTER — НАЧАТЬ ЗАБЕГ' : '') : 'ЖДЁМ ПОДКЛЮЧЕНИЯ НАПАРНИКА (до 2 напарников)...',
        RW / 2, 350, 14, runnable ? '#ffffff' : '#cfe0f0', 'center');
    } else text('ЖДЁМ СТАРТА ХОСТА...', RW / 2, 350, 14, '#cfe0f0', 'center');
    drawNetLan(384);
    text('F9 — диагностика · Esc — выйти в меню', RW / 2, 432, 9, '#7f95ae', 'center');
    if (net.diag.open) drawNetDiag();
    return;
  }
  if (ph === 'host' || ph === 'conn') {
    const stTxt = net.err ? net.err : (ph === 'host' ? 'ИГРА ' + net.id + ' СОЗДАНА — ЖДЁМ ИГРОКОВ...' : 'ПОДКЛЮЧЕНИЕ К ИГРЕ ' + net.id + '...');
    text(stTxt, RW / 2, 56, 13, net.err ? '#ff7a6a' : '#cfe0f0', 'center');
    if (ph === 'host') text('Напарники увидят игру в списке лобби и войдут сами (до 2 человек)',
      RW / 2, 106, 11, '#9fb4cd', 'center');
    else text('ЖДЁМ ОТВЕТА ХОСТА... (WebRTC не пробьётся — пойдём через брокер)', RW / 2, 106, 11, '#9fb4cd', 'center');
    if (ph === 'host') {
      text('ТВОЙ КЛАСС: ← ' + HERO_CLASSES[HERO_ORDER[net.cls]].name + ' →', RW / 2, 160, 13, '#eaf3ff', 'center');
      let n = 0;
      for (const id in net.rtc) if (net.rtc[id].gotHi) n++;
      text('ВОШЛИ: ' + n + ' / 2' + (net.peerOrder.length ? '  ·  ' + net.peerOrder.map(function (c) { return net.rtc[c] ? net.rtc[c].name : '?'; }).join(', ') : ''),
        RW / 2, 188, 11, '#8fe6a0', 'center');
    }
    drawNetLan(240);
    text('F9 — диагностика · L — LAN · I — сменить IP · X / Esc — отмена', RW / 2, 432, 9, '#7f95ae', 'center');
    if (net.diag.open) drawNetDiag();
    return;
  }
  const ids = netLobbyIds();
  const stTxt = net.err ? net.err : (net.sigOk ? 'ЛОББИ: ИГР ' + ids.length : 'ПОДКЛЮЧЕНИЕ К ЛОББИ...');
  text(stTxt, RW / 2, 52, 12, net.err ? '#ff7a6a' : '#cfe0f0', 'center');
  const rows = [{ act: 'create', label: '+ СОЗДАТЬ ИГРУ' }];
  for (let i = 0; i < ids.length; i++) {
    const g = net.lobby[ids[i]];
    rows.push({ act: 'join', id: g.id, label: g.name + '   ·   игра ' + g.id + '   ·   войти  →' });
  }
  net.sel = clamp(net.sel, 0, rows.length - 1);
  const y0 = 86, rh = 28;
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i], y = y0 + i * rh, sel = i === net.sel, x = 150, w = 500;
    net.rects.push({ x: x, y: y, w: w, h: rh - 6, i: i, act: r.act, id: r.id });
    ctx.fillStyle = sel ? '#22364c' : '#111a24'; ctx.fillRect(x, y, w, rh - 6);
    ctx.fillStyle = sel ? '#ffe66a' : '#2f4761';
    ctx.fillRect(x, y, 4, rh - 6); ctx.fillRect(x + w - 4, y, 4, rh - 6);
    text(r.label, x + 16, y + 6, 11, sel ? '#ffffff' : '#cfdcea');
  }
  if (!ids.length) text('Игр пока нет — создайте свою, напарники увидят её в списке', RW / 2, y0 + rh + 8, 10, '#8fa6bd', 'center');
  drawNetLan(340);
  text('↑ ↓ выбор · ПРОБЕЛ / ENTER — создать или войти · R — обновить лобби', RW / 2, 420, 9, '#7f95ae', 'center');
  if (net.diag.open) drawNetDiag();
}
function netKey(code) {
  if (code === 'Escape') { netLeave(); return; }
  if (code === 'F9') { netDiagToggle(); return; }
  if (code === 'F8' && net.diag.open) { netDiagCopy(); return; }
  if (code === 'KeyI') { netLanEdit(); return; }
  if (net.phase === 'ready') {
    if (code === 'ArrowLeft' || code === 'ArrowRight') {
      const d = code === 'ArrowLeft' ? HERO_ORDER.length - 1 : 1;
      netClassPick((net.cls + d) % HERO_ORDER.length);
      return;
    }
    if ((code === 'Space' || code === 'Enter') && net.role === 'host') netHostStart();
    return;
  }
  if (net.phase === 'host' || net.phase === 'conn') {
    if (code === 'KeyX') netLeave();
    if (code === 'KeyL') { netLanToggle(); return; }
    if ((code === 'ArrowLeft' || code === 'ArrowRight') && net.role === 'host') {
      netClassPick((net.cls + (code === 'ArrowLeft' ? HERO_ORDER.length - 1 : 1)) % HERO_ORDER.length);
    }
    return;
  }
  if (code === 'KeyR') { net.err = ''; netSigStart(); return; }
  if (code === 'KeyL') { netLanToggle(); return; }
  if (!net.sigOk) return;
  const ids = netLobbyIds(), n = ids.length + 1;
  if (code === 'ArrowUp') { net.sel = (net.sel + n - 1) % n; rsfx.ui(); return; }
  if (code === 'ArrowDown') { net.sel = (net.sel + 1) % n; rsfx.ui(); return; }
  if (code === 'Space' || code === 'Enter') {
    if (net.sel === 0) netHostCreate(); else if (ids[net.sel - 1]) netJoin(ids[net.sel - 1]);
  }
}
function netClick(pt) {
  if (net.diag.open && netDiagClick(pt)) return;
  if (net.phase === 'ready') {
    for (let i = 0; i < net.rects.length; i++) {
      const r = net.rects[i];
      if (pt.x >= r.x && pt.x <= r.x + r.w && pt.y >= r.y && pt.y <= r.y + r.h) {
        if (r.act === 'cls') { netClassPick(r.i); return; }
        if (r.act === 'lan') { netLanToggle(); return; }
        if (r.act === 'ip') { netLanEdit(); return; }
      }
    }
    if (net.role === 'host') netHostStart();
    return;
  }
  if (net.phase === 'host' || net.phase === 'conn') {
    for (let i = 0; i < net.rects.length; i++) {
      const r = net.rects[i];
      if (pt.x >= r.x && pt.x <= r.x + r.w && pt.y >= r.y && pt.y <= r.y + r.h) {
        if (r.act === 'lan') { netLanToggle(); return; }
        if (r.act === 'ip') { netLanEdit(); return; }
      }
    }
    return;
  }
  if (net.phase !== 'lobby' || !net.sigOk) return;
  for (let i = 0; i < net.rects.length; i++) {
    const r = net.rects[i];
    if (pt.x >= r.x && pt.x <= r.x + r.w && pt.y >= r.y && pt.y <= r.y + r.h) {
      if (r.act === 'lan') { netLanToggle(); return; }
      if (r.act === 'ip') { netLanEdit(); return; }
      net.sel = r.i;
      if (r.act === 'create') netHostCreate(); else if (r.id) netJoin(r.id);
      return;
    }
  }
}













