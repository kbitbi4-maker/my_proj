/* ===================== СЕТЕВАЯ ИГРА (2 ИГРОКА) ===================== */

// Кооператив на двоих: WebRTC DataChannel (P2P — трафик идёт напрямую, пинг минимальный).
// Лобби и обмен SDP — через публичный MQTT-брокер по WebSocket (свой мини-клиент, без библиотек).
// Хост считает мир и 30 раз в секунду шлёт снапшот; клиент предсказывает своего героя сам,
// а врагов/босса/снаряды/супер-атаки рисует по снапшоту. HP монстров и боссов: +75% за 2-го игрока.
const COOP_HP_MUL = 0.75;                 // прибавка HP монстрам и боссам за каждого игрока со 2-го
const RESPAWN_T = 30;                     // павший герой встаёт у напарника, если тот продержался 30 с
const NET_VER = 1;                        // версия протокола (у обоих игроков одна)
const NET_APP = 'dino3m';                 // префикс топиков лобби
const NET_SNAP_DT = 1 / 30;               // частота снапшотов хоста, с
const NET_SNAP_ERR = 160;                 // расхождение предсказания, при котором герой всё же прыгает к хосту, px
const NET_CORR_MIN = 10;                  // меньше — не поправляем (шум/джиттер), px
const NET_CORR_SPEED = 260;               // скорость плавной подтяжки своей позиции к хосту, px/с
const NET_CONN_T = 7;                     // сколько ждём WebRTC (с): не пробился (один NAT / строгий файрвол) — уходим на релей
const NET_RELAY_SNAP = 1 / 15;            // частота снапшотов в релей-режиме (трафик идёт через MQTT-брокер), с
const NET_EST = ['', 'walk', 'tele', 'dash', 'shoot', 'rest', 'super', 'crash', 'rise'];   // состояния врагов/боссов
const NET_PSTATE = ['play', 'perk', 'pause', 'dead', 'victory', 'title'];
const ENEMY_IDS = Object.keys(ENEMY_TYPES);

const net = {
  on: false,                 // идёт сетевая игра
  role: '',                  // 'host' | 'client'
  coop: false,               // в мире два героя
  sim: true,                 // этот браузер считает мир (хост; в одиночной игре всегда true)
  players: 1,                // игроков в мире (для множителя HP)
  phase: 'off', err: '', id: '', name: '',
  myCid: 'p' + Math.random().toString(36).slice(2, 8),
  partnerName: '', hostCid: '', peer: '',
  lobby: {}, sel: 0, rects: [], titleRect: null,
  mq: null, pc: null, dc: null, sigOk: false,
  rtt: 0, pingT: 0, pingAt: 0,
  uid: 0, p2: null, p2keys: null, inp: { k: 0, j: 0, dash: 0 },
  hostP: null,               // герой хоста (стабильная ссылка: player подменяется на p2 в netStepP2/netPass2)
  mate: null, emap: {}, prPool: [],
  snapT: 0, hbT: 0, lastSnapAt: 0, lastSnapSent: 0, camT: 0, cyT: 0,
  wasJB: false, wasDash: false, lastK: -1, lastInAt: 0, hadSa: false,
  cliChar: 0, hostChar: 0, perkIds: [], perkStr: '', msg: '',
  bot: null,                 // бот-напарник вместо второго игрока (хост взял бота в лобби)
  hist: [], errX: 0, errY: 0, appX: 0, appY: 0,  // история предсказания клиента и плавная правка позиции
  iceQ: [],                  // входящие ICE-кандидаты, пришедшие раньше remoteDescription
  relay: false,              // запасной транспорт: сообщения идут через MQTT-брокер (WebRTC не пробился)
  gotHi: false, connT: 0, hiT: 0,    // получен ли 'hi' напарника, ожидание WebRTC, повтор 'hi' в релее
  lan: false,                // режим «локальная сеть»: прямое соединение по LAN-адресам (без брокера в игре)
  lanIp: '', lanIps: [], lanSrc: '',   // свой IPv4 ЭТОГО подключения (основной / все найденные) и как получен ('авто' / 'вручную')
  lanGen: 0,                 // поколение авто-пробоя: после сброса старый пробой не имеет права записать адрес
  pubIp: '',                 // свой публичный IPv4 (srflx-кандидат STUN) — в диагностику
  lanHint: '',               // последний известный свой IP — только подсказка в окне ввода (адрес мог смениться!)
  peerIp: '', peerIps: [], lanWait: false,   // IPv4 напарника (сообщение 'lan': основной / все), идёт авто-определение
  lanT: 0, lanClash: false,  // повтор обмена адресами при подключении; напарник прислал наш же IP (кто-то ввёл чужой адрес)
  iceMdns: [], iceState: '', // host-кандидаты напарника с mDNS-именем (ждём его IP) и состояние ICE для UI
  // автодиагностика соединения (панель по клавише D): кандидаты ICE, пары из getStats и вывод «где рвётся»
  diag: { open: false, loc: [], rem: [], cand: {}, pairs: [], sel: '', dtls: '', at: -99, nextAt: 0, copied: -99, copyRect: null,
    lan: '', lanAt: -99, lanN: 0 }   // последнее 'lan'-сообщение напарника (ip/q), когда и сколько раз приходило
};
try {                        // режим LAN помним между запусками, а свой IP — только как подсказку для ввода:
  if (typeof localStorage !== 'undefined') {   // активный адрес берём заново при каждом подключении (он мог смениться)
    const li = localStorage.getItem('dino3m_lanip') || '';
    net.lanHint = netLanIpOk(li) ? li : '';
    net.lan = localStorage.getItem('dino3m_lan') === '1';
  }
} catch (e) { /* приватный режим / нет хранилища */ }
// Множитель HP монстров и боссов в кооперативе: +75% за каждого игрока, начиная со 2-го
function netCoopHp() { return net.coop ? 1 + COOP_HP_MUL * Math.max(0, net.players - 1) : 1; }
// Напарник: на хосте — симулируемый второй герой, на клиенте — зеркало героя хоста
function netPartner() { return !net.coop ? null : (net.role === 'host' ? net.p2 : net.mate); }
function netName(s) { return String(s || 'ИГРОК').slice(0, 14); }
function netSend(obj) {
  const dc = net.dc;
  if (dc && dc.readyState === 'open') { try { dc.send(JSON.stringify(obj)); return; } catch (e) { /* канал закрылся */ } }
  if (net.relay) netPubRelay(obj);             // запасной транспорт — через тот же MQTT-брокер
}
// Релей-режим: сообщения игры публикуются в топик игры /r (своё же эхо отсекаем по net.myCid)
function netPubRelay(obj) {
  if (!net.id || !net.relay) return false;
  return mqSend(net.mq, 'pub', NET_APP + '/g/' + net.id + '/r',
    JSON.stringify({ t: 'r', f: net.myCid, d: JSON.stringify(obj) }));
}
// Клиент MQTT общий (common/net-transport.js); здесь — привязка к состоянию игры:
// свой идентификатор, флаг net.sigOk и приём сообщений через netOnMq.
function netMqConnect(onOpen, onFail) {
  return mqConnect(net.myCid, function (mq) { net.sigOk = true; if (onOpen) onOpen(mq); }, onFail, netOnMq);
}
// --- Лобби и сигнализация: анонс игры в общем топике, обмен SDP в топике игры ---
function netPubLobby(obj) { mqSend(net.mq, 'pub', NET_APP + '/lobby', JSON.stringify(obj)); }
function netPubGame(obj) { if (net.id) mqSend(net.mq, 'pub', NET_APP + '/g/' + net.id, JSON.stringify(obj)); }
function netOnMq(topic, payload) {
  let m; try { m = JSON.parse(payload); } catch (e) { return; }
  if (!m || typeof m !== 'object') return;
  if (topic === NET_APP + '/lobby') {
    if (m.t === 'game' && m.v === NET_VER && m.c && m.c !== net.myCid) {
      net.lobby[m.g] = { id: m.g, name: netName(m.n), c: m.c, t: game.t };
    }
    return;
  }
  if (net.id && net.relay && topic === NET_APP + '/g/' + net.id + '/r') {   // релей-режим: трафик игры через брокер
    if (m.f !== net.myCid && typeof m.d === 'string') netOnMsg(m.d);
    return;
  }
  if (!net.id || topic !== NET_APP + '/g/' + net.id) return;
  if (m.t === 'join' && net.role === 'host' && net.phase === 'host') { netHostAccept(m.from); return; }
  if (m.t === 'sdp' && m.to === net.myCid) { netOnSdp(m); return; }
  if (m.t === 'ice' && m.to === net.myCid && m.c) { netAddIce(m.c); return; }
  if (m.t === 'lan') {                                    // LAN-режим: обмен локальными адресами (ip + ips — все интерфейсы)
    if (m.from === net.myCid) return;                      // своё же эхо от брокера: свой IP за адрес напарника не берём
    const ips = netLanIpsOf(m);
    net.diag.lan = "ip='" + (ips[0] || '') + "' q=" + (m.q ? 1 : 0); net.diag.lanAt = game.t; net.diag.lanN++;
    if (m.q && !net.lan && !net.on) {                      // напарник включил LAN — подхватываем режим (в бою не лезем с prompt)
      net.lan = true; netLanSave();
      netLanGet(false);
    }
    if (ips.length) netLanSetPeer(ips);                    // адреса напарника (конфликт «наш же IP» отсеивается там же)
    if (m.q) netLanSend(false);
    return;
  }
}
// --- ICE-кандидаты «ручейком» (trickle): SDP уходит сразу, кандидаты — по мере сбора.
//     Так соединение устанавливается быстрее и не зависит от того, успел ли собраться TURN.
function netIceOut(pc, to) {
  pc.onicecandidate = function (ev) {
    if (net.pc !== pc || !ev.candidate || !ev.candidate.candidate) return;
    let c;
    try { c = ev.candidate.toJSON(); } catch (e) { c = { candidate: ev.candidate.candidate, sdpMid: ev.candidate.sdpMid, sdpMLineIndex: ev.candidate.sdpMLineIndex }; }
    netDiagCand('loc', c.candidate);                  // в диагностику: какой кандидат предлагаем сами
    const ca = netCandAddr(c.candidate);              // host без mDNS → наш LAN-IP; srflx → LAN-IP в raddr + публичный IP
    if (ca.pub) net.pubIp = ca.pub;
    if (net.lan && ca.priv) netAutoIp(ca.priv, true); // адрес отдал сам браузер — берём без окна prompt
    netPubGame({ t: 'ice', from: net.myCid, to: to, c: c });
  };
}
function netIceAdd(pc, c) {
  if (!pc) return;
  if (!pc.remoteDescription || !pc.remoteDescription.type) { net.iceQ.push(c); return; }   // ещё нет SDP — придержим
  try { const p = pc.addIceCandidate(c); if (p && p.catch) p.catch(function () { /* кандидат не подошёл */ }); }
  catch (e) { /* кандидат не подошёл */ }
}
// Кандидат напарника: в режиме LAN host-кандидат с mDNS-именем («xxx.local») сохраняем и добавляем
// его же копию с настоящим LAN-адресом напарника (порт и ufrag его) — ICE пойдёт напрямую по Wi-Fi
function netApplyRemoteIce(pc, c) {
  if (!pc || !c) return;
  if (c.candidate && String(c.candidate).indexOf('.local') > 0) {
    net.iceMdns.push(c);                            // пригодится в LAN-режиме (подставим адрес напарника)
    if (net.lan) netLanSubAdd(pc, c);
  }
  netIceAdd(pc, c);
  netDiagCand('rem', c.candidate, false);           // в диагностику: что пришло от напарника
}
function netAddIce(c) {
  if (!c) return;
  if (!net.pc) { net.iceQ.push(c); return; }       // кандидат пришёл раньше SDP/создания pc — придержим
  netApplyRemoteIce(net.pc, c);
}
function netFlushIce(pc) {
  const q = net.iceQ; net.iceQ = [];
  for (let i = 0; i < q.length; i++) netApplyRemoteIce(pc, q[i]);
}
// Запомнить адреса напарника: наш же адрес отсеиваем (конфликт «одинаковых IP» — кто-то ввёл чужой)
function netLanSetPeer(ips) {
  const mine = net.lanIps.length ? net.lanIps : (net.lanIp ? [net.lanIp] : []), other = [];
  for (let i = 0; i < ips.length; i++) if (mine.indexOf(ips[i]) < 0) other.push(ips[i]);
  if (!other.length) { if (mine.length) net.lanClash = true; return; }
  const same = other.length === net.peerIps.length &&
    other.every(function (v, i) { return v === net.peerIps[i]; });
  if (same && !net.lanClash) return;
  net.lanClash = false; net.peerIps = other; net.peerIp = other[0];
  netLanApplyIp();
}
function netPeerIps() { return net.peerIps.length ? net.peerIps : (net.peerIp ? [net.peerIp] : []); }
// Запомнить автоматически найденный свой IPv4 (без prompt): первый — основной, остальные — в список адресов
function netAutoIp(ip, send) {
  if (!ip || !netLanIpOk(ip)) return false;
  if (net.lanSrc === 'вручную' && net.lanIp) return false;          // ручной адрес авто-пробой не перебивает
  let ch = false;
  if (net.lanIps.indexOf(ip) < 0 && net.lanIps.length < 4) { net.lanIps.push(ip); ch = true; }
  if (!net.lanIp) { net.lanIp = ip; ch = true; }
  if (!ch) return false;
  net.lanSrc = 'авто'; net.lanClash = false;
  if (send) { netLanSave(); netLanSend(true); }
  return true;
}
// Сменить свой LAN-IP вручную (ошиблись при вводе / адрес сменился): клавиша I в сетевом экране или клик по строке диагностики
function netLanEdit() {
  let v = null;
  try {
    v = (typeof prompt === 'function') ? prompt('IP ЭТОГО устройства в локальной сети (например 192.168.1.5).\n' +
      'ПК: ipconfig · Телефон: Настройки → Wi-Fi → этот Wi-Fi → IP-адрес.\n' +
      'Пустое поле — стереть и определить автоматически', net.lanIp || net.lanHint || '') : null;
  } catch (e) { v = null; }
  if (v === null || typeof v === 'undefined') return;       // отмена — ничего не меняем
  v = String(v).trim();
  if (v && !netLanIpOk(v)) { net.err = 'НЕВЕРНЫЙ IP — НУЖЕН ВИД 192.168.1.5'; return; }
  net.lanIp = v;
  net.lanIps = v ? [v] : [];
  net.lanSrc = v ? 'вручную' : '';
  if (v) net.lanHint = v;
  netLanSave();
  net.lanClash = false;                                      // адрес сменили — конфликт «одинаковых IP» снят
  if (!net.lan) return;
  net.err = '';
  if (v) netLanSend(true);                                   // новый адрес — сразу напарнику
  else netLanGet(true);                                      // стёрли — авто-пробой заново
}
function netLanSave() {
  try {
    if (typeof localStorage !== 'undefined') {
      if (net.lanIp) net.lanHint = net.lanIp;              // помним последний адрес — как подсказку при следующем вводе
      localStorage.setItem('dino3m_lanip', net.lanHint || '');
      localStorage.setItem('dino3m_lan', net.lan ? '1' : '');
    }
  } catch (e) { /* приватный режим / нет хранилища */ }
}
// Сброс LAN-адресов перед новым подключением: запомненный IP мог устареть (роутер выдал другой),
// поэтому при каждом переподключении свой адрес определяем заново — авто-пробой, а не вышло — вопрос с подсказкой.
function netLanReset() {
  net.lanGen++;               // старый авто-пробой (если ещё идёт) уже ничего не запишет
  net.lanIp = ''; net.lanIps = []; net.lanSrc = ''; net.peerIp = ''; net.peerIps = [];
  net.lanClash = false; net.lanT = 0; net.iceMdns = []; net.lanWait = false;
}
// Сообщить напарнику свой LAN-адрес (q=1 — ждём ответный адрес, q=0 — просто ответ)
function netLanSend(q) {
  if (net.id && (net.phase === 'host' || net.phase === 'conn' || net.phase === 'ready'))
    netPubGame({ t: 'lan', from: net.myCid, ip: net.lanIp || '',
      ips: net.lanIps.length ? net.lanIps.slice(0) : (net.lanIp ? [net.lanIp] : []), q: q ? 1 : 0 });
}
// Все копии mDNS-кандидата напарника — с каждым его LAN-адресом (Wi-Fi/кабель/VPN: какой-нибудь да сработает)
function netLanSubAdd(pc, c) {
  const ips = netPeerIps(), mine = net.lanIps.length ? net.lanIps : (net.lanIp ? [net.lanIp] : []);
  for (let i = 0; i < ips.length; i++) {
    if (mine.indexOf(ips[i]) >= 0) continue;                         // свой же адрес напарнику не подставляем
    const sub = netLanSub(c, ips[i]);
    if (sub) { netIceAdd(pc, sub); netDiagCand('rem', sub.candidate, true); }
  }
}
// Пришёл LAN-адрес напарника: подставляем его в уже полученные mDNS-кандидаты
function netLanApplyIp() {
  const pc = net.pc;
  if (!pc || !net.lan || !netPeerIps().length) return;
  for (let i = 0; i < net.iceMdns.length; i++) netLanSubAdd(pc, net.iceMdns[i]);
}
// Узнать свой LAN-адрес: авто-пробой (несколько источников, БЕЗ блокирующих окон); не вышло — подсказка «I — вручную»
function netLanGet(q) {
  if (net.lanIp) { netLanSend(q); return; }
  if (net.lanWait) return;                           // авто-пробой уже идёт
  const gen = net.lanGen;
  net.lanWait = true;
  netLanProbe(function (ips, pub) {
    if (gen !== net.lanGen) return;                  // пока пробовали — началось другое подключение
    net.lanWait = false;
    if (pub) net.pubIp = pub;                        // публичный IP (STUN) — в диагностику
    if (ips && ips.length) {
      for (let i = 0; i < ips.length; i++) netAutoIp(ips[i], false);
      net.lanHint = net.lanIp;
      netLanSave();
      netLanSend(q);
      net.err = '';
      return;
    }
    // без блокирующего prompt: прямое соединение идёт по mDNS-кандидатам, ручной адрес — по клавише I
    if (net.phase === 'conn') net.err = 'IP НЕ ЗАДАН — НАЖМИТЕ I И ВВЕДИТЕ IP ЭТОГО УСТРОЙСТВА';
  });
}
function netLanToggle() {
  net.lan = !net.lan;
  sfx.perk();
  netLanSave();
  if (!net.lan) return;
  net.err = '';
  netLanApplyIp();                                     // уже полученные mDNS-кандидаты напарника — с его IP
  netLanGet(true);
}
// --- Автодиагностика соединения (клавиша D): ICE-кандидаты и статистика пар из pc.getStats() ----------
// Копим свои кандидаты (ушли напарнику) и кандидатов напарника (включая LAN-подмену адреса), раз в 0.7 с
// читаем статистику WebRTC (пары, выбранная пара, RTT, байты, DTLS) и делаем вывод «где именно рвётся»:
// нет кандидатов / нет IP / пары не проходят / ICE сошёлся, а DTLS нет / ушли на релей.
function netDiagReset() {
  const dg = net.diag;
  dg.loc = []; dg.rem = []; dg.cand = {}; dg.pairs = []; dg.sel = ''; dg.dtls = ''; dg.at = -99; dg.nextAt = 0;
  dg.lan = ''; dg.lanAt = -99; dg.lanN = 0;
}
function netDiagToggle() {
  net.diag.open = !net.diag.open;
  net.diag.nextAt = 0;                                 // при открытии — статистика сразу
  sfx.bite(1);
}
// Запомнить кандидата в диагностику (side: 'loc' — свой, 'rem' — напарника; sub — LAN-подмена mDNS-адреса)
function netDiagCand(side, str, sub) {
  if (!str) return;
  const list = net.diag[side];
  for (let i = 0; i < list.length; i++) if (list[i].raw === str) return;
  const c = netCandInfo(str);
  c.raw = String(str); c.sub = !!sub;
  list.push(c);
}
// Разбор отчёта getStats(): кандидаты (id → тип/адрес), пары (состояние/номинация/RTT/байты), DTLS
function netDiagRead(st) {
  const dg = net.diag;
  if (!st || typeof st.forEach !== 'function') return;
  const cand = {}, pairs = [];
  let sel = '';
  st.forEach(function (r) {
    if (!r || typeof r !== 'object') return;
    if (r.type === 'local-candidate' || r.type === 'remote-candidate' || r.type === 'candidate') {
      cand[r.id] = { typ: r.candidateType || '', addr: r.address || r.ip || '', port: r.port || '',
        proto: r.protocol || '', rel: r.relatedAddress || '' };
    } else if (r.type === 'candidate-pair') {
      pairs.push({ id: r.id || '', state: r.state || '', nom: !!r.nominated,
        lid: r.localCandidateId || '', rid: r.remoteCandidateId || '',
        rtt: (typeof r.currentRoundTripTime === 'number') ? r.currentRoundTripTime :
          (typeof r.googRtt === 'number' ? r.googRtt / 1000 : -1),
        tx: r.bytesSent || 0, rx: r.bytesReceived || 0,
        req: r.requestsSent || 0, resp: r.responsesReceived || 0 });
    } else if (r.type === 'transport') {
      if (r.selectedCandidatePairId) sel = r.selectedCandidatePairId;
      if (r.dtlsState) dg.dtls = r.dtlsState;
    }
  });
  dg.cand = cand; dg.pairs = pairs;
  dg.sel = sel;                                       // нет выбранной пары в новом отчёте — не держим старую
  dg.at = game.t;
}
function netDiagPoll() {
  const dg = net.diag;
  if (!net.pc || game.t < dg.nextAt) return;
  dg.nextAt = game.t + 0.7;
  try {
    const p = net.pc.getStats();
    if (p && p.then) p.then(netDiagRead).catch(function () { /* статистики нет */ });
  } catch (e) { /* статистики нет */ }
}
function netDiagSel() {
  const ps = net.diag.pairs || [];
  if (!ps.length) return null;
  if (net.diag.sel) for (let i = 0; i < ps.length; i++)
    if (ps[i].id === net.diag.sel && ps[i].state === 'succeeded') return ps[i];
  for (let i = 0; i < ps.length; i++) if (ps[i].state === 'succeeded' && ps[i].nom) return ps[i];
  for (let i = 0; i < ps.length; i++) if (ps[i].state === 'succeeded') return ps[i];
  return null;
}
function netDiagSideText(id, loc) {
  const c = net.diag.cand[id];
  if (!c) return '?';
  let s = (c.typ || '?') + ' ' + (c.addr || '?') + (c.port ? ':' + c.port : '');
  if (c.addr && c.addr.indexOf('.local') > 0) s += '(mDNS)';
  else if (!loc && c.typ === 'host' && net.lan && net.peerIp && String(c.addr) === String(net.peerIp)) s += '(LAN)';
  return s;
}
function netDiagPairLine(p) {
  let s = netDiagSideText(p.lid, true) + ' ↔ ' + netDiagSideText(p.rid, false) +
    (p.state ? ' [' + p.state + ']' : '');
  if (p.rtt >= 0) s += ' rtt ' + Math.round(p.rtt * 1000) + ' мс';
  if (p.tx || p.rx) s += ' tx ' + netDiagKb(p.tx) + ' / rx ' + netDiagKb(p.rx);
  else if (p.req || p.resp) s += ' проверок ' + p.req + '/' + p.resp;
  return s;
}
// Вывод «где именно рвётся» по кандидатам и парам (до 3 строк для панели)
function netDiagVerdict() {
  const dg = net.diag;
  if (net.dc && net.dc.readyState === 'open') {
    const sp = netDiagSel();
    return ['КАНАЛ РАБОТАЕТ (прямой WebRTC)' + (sp ? ': ' + netDiagPairLine(sp) : '')];
  }
  if (net.relay) return ['WEBRTC НЕ ПРОБИЛСЯ — ИГРА ЧЕРЕЗ РЕЛЕЙ (БРОКЕР)', net.lan
    ? ((!net.lanIp || !net.peerIp)
      ? 'LAN НЕ ПОЛОН: ' + (!net.lanIp ? 'не задан свой IP (I)' : 'напарник не прислал свой IP') + ' — прямой путь не проверялся'
      : 'причина: файрвол на ПК / изоляция клиентов Wi-Fi / разные подсети')
    : 'причина: NAT без hairpin / строгий файрвол — в одной Wi-Fi включите LAN (L)'];
  if (!net.pc) return ['ПРЯМОЙ КАНАЛ ЕЩЁ НЕ НАЧАТ — нет pc (ждём SDP/напарника)'];
  if (!dg.loc.length) return ['СВОИ КАНДИДАТЫ НЕ СОБРАНЫ — STUN/TURN недоступны (UDP закрыт?)'];
  if (!dg.rem.length) return ['КАНДИДАТЫ НАПАРНИКА НЕ ПРИШЛИ — брокер/SDP (QoS 0) или напарник их не собрал'];
  const sel = netDiagSel();
  if (sel) {
    if (dg.dtls && dg.dtls !== 'connected' && dg.dtls !== 'new')
      return ['ICE СОШЁЛСЯ, НО DTLS ' + String(dg.dtls).toUpperCase() + ' — канал не открылся', netDiagPairLine(sel)];
    return ['ЛУЧШАЯ ПАРА: ' + netDiagPairLine(sel)];
  }
  if (!dg.pairs.length) return ['ПАРЫ ЕЩЁ НЕ СОБРАНЫ — нет SDP или кандидатов с одной из сторон'];
  let fail = 0, prog = 0, wait = 0, sub = 0, relay = 0;
  for (let i = 0; i < dg.pairs.length; i++) {
    const s = dg.pairs[i].state;
    if (s === 'failed') fail++; else if (s === 'in-progress') prog++; else if (s === 'waiting' || s === 'frozen') wait++;
  }
  for (let i = 0; i < dg.loc.length; i++) if (dg.loc[i].typ === 'relay') relay++;
  for (let i = 0; i < dg.rem.length; i++) {
    if (dg.rem[i].typ === 'relay') relay++;
    if (dg.rem[i].sub) sub++;
  }
  const out = [prog || wait ? 'ПАРЫ ЕЩЁ ПРОВЕРЯЮТСЯ: в работе ' + prog + ', ждут ' + wait + ', провалено ' + fail
    : 'ВСЕ ПАРЫ ПРОВАЛЕНЫ (' + fail + ') — прямой путь не проходит'];
  if (net.lan && net.peerIp && sub) out.push('LAN-ПАРЫ НЕ ПРОХОДЯТ: файрвол на ПК / изоляция Wi-Fi / разные подсети');
  else if (net.lan && (!net.lanIp || !net.peerIp))
    out.push('LAN НЕ ГОТОВ: ' + (!net.lanIp ? 'не задан свой IP (I)' : 'не пришёл IP напарника'));
  else if (!net.lan && !relay) out.push('только локальные/mDNS-кандидаты — в одной Wi-Fi включите LAN (L) на обоих');
  else out.push('нет доступных пар — ждём релей через брокер');
  return out;
}
// Полный текстовый отчёт диагностики (кнопка «КОПИРОВАТЬ» в панели / клавиша C): одна вставка в чат —
// версия, браузер, роль и фаза, LAN-адреса (с источником), все ICE-кандидаты с сырыми строками, пары и вывод.
function netDiagText() {
  const dg = net.diag, L = [];
  const add = function (s) { L.push(s); };
  const role = net.role === 'host' ? 'ХОСТ' : net.role === 'client' ? 'КЛИЕНТ' : '—';
  const tr = net.relay ? 'РЕЛЕЙ (БРОКЕР)' : (net.dc && net.dc.readyState === 'open') ? 'ПРЯМОЙ (WebRTC)' :
    (net.dc ? 'DC ' + net.dc.readyState : 'НЕТ');
  let ua = '—', scr = '—';
  try { ua = (typeof navigator !== 'undefined' && navigator.userAgent) || '—'; } catch (e) { /* нет */ }
  try {
    scr = (typeof screen !== 'undefined' ? screen.width + 'x' + screen.height : '—') + ' dpr ' +
      (typeof devicePixelRatio !== 'undefined' ? devicePixelRatio : '?') + (rot90 ? ' (повёрнут)' : '');
  } catch (e) { /* нет */ }
  add('=== ДИНО: ТРИ МИРА ' + VERSION + ' — ДИАГНОСТИКА СЕТИ ===');
  add('время: ' + new Date().toISOString() + '  (t=' + Math.round(game.t * 10) / 10 + ')');
  add('браузер: ' + ua);
  add('экран: ' + scr + '  ·  тач-режим: ' + settings.touchMode);
  add('роль: ' + role + '  ·  фаза: ' + net.phase + '  ·  экран: ' + game.state +
    '  ·  кооп: ' + (net.coop ? 'да' : 'нет') + '  ·  бот: ' + (net.bot ? 'да' : 'нет') +
    '  ·  sim: ' + (net.sim ? 'да' : 'нет') + '  ·  игроков: ' + net.players);
  add('игра: ' + (net.id || '—') + '  ·  myCid: ' + net.myCid + '  ·  герой: ' + CHARS[charSel].name +
    '  ·  у напарника: ' + CHARS[clamp(net.cliChar | 0, 0, CHARS.length - 1)].name);
  add('транспорт: ' + tr + '  ·  dc: ' + (net.dc ? net.dc.readyState : '—') + '  ·  pc.ice: ' + (net.iceState || '—') +
    '  ·  dtls: ' + (dg.dtls || '—') + '  ·  релей: ' + (net.relay ? 'да' : 'нет') + '  ·  hi: ' + (net.gotHi ? 'да' : 'нет') +
    '  ·  ping: ' + net.rtt + ' мс');
  add('LAN: ' + (net.lan ? 'ВКЛ' : 'ВЫКЛ') + '  ·  мой IP: ' + (net.lanIp || '—') + (net.lanSrc ? ' (' + net.lanSrc + ')' : '') +
    '  ·  все мои IP: ' + (net.lanIps.join(', ') || '—') + '  ·  публичный IP: ' + (net.pubIp || '—') +
    '  ·  подсказка из памяти: ' + (net.lanHint || '—') + '  ·  IP напарника: ' + (net.peerIp || '—') +
    (net.peerIps.length > 1 ? ' (все: ' + net.peerIps.join(', ') + ')' : '') +
    '  ·  конфликт IP: ' + (net.lanClash ? 'да' : 'нет') + '  ·  идёт авто-пробой: ' + (net.lanWait ? 'да' : 'нет') +
    '  ·  mDNS-кандидатов напарника: ' + net.iceMdns.length +
    '  ·  от напарника lan: ' + (dg.lanN ? dg.lan + ' (' + Math.max(0, Math.round(game.t - dg.lanAt)) + ' с назад, ' + dg.lanN + ' шт)' : 'не приходило'));
  add('ICE: соединение ' + (net.pc && net.pc.connectionState ? net.pc.connectionState : '—') +
    '  ·  выбранная пара: ' + (dg.sel || '—') + '  ·  статистика: ' +
    (dg.at >= 0 ? 'обновлена ' + Math.max(0, Math.round(game.t - dg.at)) + ' с назад' : 'ещё не читалась') +
    '  ·  кандидатов из stats: ' + Object.keys(dg.cand || {}).length);
  add('ошибка/сообщение: ' + (net.err || '—'));
  add('');
  add('СВОИ КАНДИДАТЫ (' + dg.loc.length + '):');
  for (let i = 0; i < dg.loc.length; i++) add('  → ' + netCandLine(dg.loc[i]));
  add('КАНДИДАТЫ НАПАРНИКА (' + dg.rem.length + '):');
  for (let i = 0; i < dg.rem.length; i++) add('  ← ' + netCandLine(dg.rem[i]) + (dg.rem[i].sub ? '  [LAN-подмена адреса]' : ''));
  add('');
  const ps = dg.pairs || [];
  add('ПАРЫ (' + ps.length + '):');
  const ord = { succeeded: 0, 'in-progress': 1, waiting: 2, frozen: 3, failed: 4 };
  const sorted = ps.slice(0).sort(function (a, b) {
    const oa = ord[a.state] == null ? 5 : ord[a.state], ob = ord[b.state] == null ? 5 : ord[b.state];
    return oa !== ob ? oa - ob : (b.nom ? 1 : 0) - (a.nom ? 1 : 0);
  });
  for (let i = 0; i < sorted.length; i++) {
    const p = sorted[i], mk = p.state === 'succeeded' ? (p.nom ? '[OK] ' : '[ok] ') : p.state === 'failed' ? '[!!] ' : '[..] ';
    add('  ' + mk + netDiagPairLine(p) + '  nom=' + (p.nom ? 1 : 0) + ' · проверок ' + p.req + '/' + p.resp);
  }
  if (!sorted.length) add('  пар нет');
  add('');
  add('ВЫВОД:');
  const v = netDiagVerdict();
  for (let i = 0; i < v.length; i++) add('  ' + v[i]);
  add('');
  add('СЫРЫЕ КАНДИДАТЫ:');
  for (let i = 0; i < dg.loc.length; i++) add('  loc: ' + dg.loc[i].raw);
  for (let i = 0; i < dg.rem.length; i++) add('  rem: ' + dg.rem[i].raw + (dg.rem[i].sub ? '  [LAN-подмена]' : ''));
  return L.join('\n');
}
// Кнопка «КОПИРОВАТЬ» (клик по панели / клавиша C): весь отчёт — в буфер обмена
function netDiagCopy() {
  const txt = netDiagText();
  copyText(txt);
  net.diag.copied = game.t;
  net.diag.lastLen = txt.length;
  sfx.perk();
  return txt;
}
// Клик по панели диагностики: кнопка «КОПИРОВАТЬ» (возвращает true, если клик обработан панелью)
function netDiagClick(pt) {
  const r = net.diag.copyRect;
  if (r && pt.x >= r.x && pt.x <= r.x + r.w && pt.y >= r.y && pt.y <= r.y + r.h) { netDiagCopy(); return true; }
  return false;
}

// --- WebRTC не пробился (частая беда в ОДНОЙ локальной сети: оба за одним NAT, host-кандидаты
//     в mDNS, а NAT не умеет hairpin) — переключаем транспорт на MQTT-брокер, через который уже идёт лобби.
//     Для игры это просто ещё один канал: тот же netSend/netOnMsg, только медленнее (снапшоты реже).
function netRelayOn() {
  if (net.relay || !net.mq || !net.mq.open || !net.id) return;
  netCloseRtc();
  net.relay = true; net.gotHi = false; net.connT = 0; net.hiT = 0;
  mqSend(net.mq, 'sub', NET_APP + '/g/' + net.id + '/r');
  net.phase = 'ready';
  netHi();
  net.err = '';
  sfx.perk();
}
function netRelayOrFail() {
  if (net.mq && net.mq.open && net.id) netRelayOn();
  else netFail('НЕ УДАЛОСЬ СОЕДИНИТЬСЯ (NAT/ФАЙРВОЛ)');
}
// 'hi' (кто я и кем играю): k=1 — имя напарника уже знаю. В релее (QoS 0) первое 'hi' могло потеряться,
// поэтому на 'hi' с k=0 отвечаем своим 'hi' — иначе тот, чьё приветствие пропало, не узнает напарника
function netHi() { netSend({ t: 'hi', v: NET_VER, n: net.name, ch: charSel, k: net.gotHi ? 1 : 0 }); }
function netCloseRtc() {
  if (net.dc) { try { net.dc.onclose = null; net.dc.close(); } catch (e) { /* уже */ } }
  if (net.pc) { try { net.pc.oniceconnectionstatechange = null; net.pc.close(); } catch (e) { /* уже */ } }
  net.dc = null; net.pc = null;
  net.iceQ = []; net.relay = false; net.gotHi = false; net.connT = 0; net.hiT = 0;
  net.iceMdns = []; net.iceState = ''; net.lanT = 0; net.lanClash = false;   // peerIp не стираем: адрес напарника нужен и после ухода на релей (обмен/диагностика)
}
// Не пробились по ICE (failed): в бою — обрыв, при подключении — сначала пробуем релей через брокер.
// 'disconnected' не считаем приговором: канал часто восстанавливается сам, а если нет — ICE уйдёт в 'failed'.
function netIceWatch(pc) {
  pc.oniceconnectionstatechange = function () {
    if (net.pc !== pc) return;
    net.iceState = pc.iceConnectionState;
    if (pc.iceConnectionState !== 'failed') return;
    if (net.on) netAbort('СВЯЗЬ ПОТЕРЯНА');
    else if (net.phase === 'conn') netRelayOrFail();
  };
}
async function netHostAccept(cid) {
  if (net.pc || !cid) return;
  net.phase = 'conn'; net.peer = cid; net.err = ''; net.connT = 0; net.lanT = 0.8;
  netDiagReset();
  try {
    const pc = new RTCPeerConnection(netRtcCfg());
    net.pc = pc;
    netIceWatch(pc);
    netIceOut(pc, cid);
    if (net.lan) netLanSend(true);                     // режим LAN: сообщаем свой локальный адрес
    netAttachDc(pc.createDataChannel('dino', { ordered: true }));
    const off = await pc.createOffer();
    await pc.setLocalDescription(off);
    netPubGame({ t: 'sdp', from: net.myCid, to: cid, sdp: pc.localDescription.sdp });
  } catch (e) { netFail('ОШИБКА СОЕДИНЕНИЯ'); }
}
async function netOnSdp(m) {
  try {
    if (net.role === 'client' && !net.pc) {
      netDiagReset();
      const pc = new RTCPeerConnection(netRtcCfg());
      net.pc = pc;
      netIceWatch(pc);
      netIceOut(pc, m.from);
      if (net.lan) netLanSend(true);                 // режим LAN: сообщаем свой локальный адрес
      pc.ondatachannel = function (ev) { netAttachDc(ev.channel); };
      await pc.setRemoteDescription({ type: 'offer', sdp: m.sdp });
      netFlushIce(pc);
      const ans = await pc.createAnswer();
      await pc.setLocalDescription(ans);
      netPubGame({ t: 'sdp', from: net.myCid, to: m.from, sdp: pc.localDescription.sdp });
    } else if (net.role === 'host' && net.pc && m.sdp) {
      await net.pc.setRemoteDescription({ type: 'answer', sdp: m.sdp });
      netFlushIce(net.pc);
    }
  } catch (e) { netFail('ОШИБКА СОЕДИНЕНИЯ'); }
}
function netAttachDc(dc) {
  net.dc = dc;
  dc.onopen = function () {
    net.phase = 'ready';
    net.err = '';
    netHi();
    sfx.perk();
  };
  dc.onmessage = function (ev) { netOnMsg(ev.data); };
  dc.onclose = function () {                        // канал не поднялся/развалился: в бою — обрыв, в лобби — релей
    if (net.on) netAbort('СВЯЗЬ ПОТЕРЯНА');
    else netRelayOrFail();
  };
  dc.onerror = function () { };
}
// Сообщения по каналу: 'hi'/'ch' — кто играет и кем, 'p'/'q' — пинг, 'i' — ввод клиента,
// 'go' — старт забега, 's' — снапшот мира, 'pause'/'restart'/'bye' — управление
function netOnMsg(data) {
  let m; try { m = JSON.parse(data); } catch (e) { return; }
  if (!m || typeof m !== 'object') return;
  net.lastSnapAt = game.t;
  switch (m.t) {
    case 'hi':
      if (m.v !== NET_VER) { netAbort('РАЗНЫЕ ВЕРСИИ ИГРЫ'); return; }
      net.gotHi = true;
      net.partnerName = netName(m.n);
      if (net.role === 'host') net.cliChar = clamp(m.ch | 0, 0, CHARS.length - 1);
      else net.hostChar = clamp(m.ch | 0, 0, CHARS.length - 1);
      netSend({ t: 'ch', ch: charSel });
      if (net.relay && !m.k) netHi();            // напарник нас ещё не знает — представляемся
      return;
    case 'ch':
      if (net.role === 'host') net.cliChar = clamp(m.ch | 0, 0, CHARS.length - 1);
      else net.hostChar = clamp(m.ch | 0, 0, CHARS.length - 1);
      return;
    case 'p': netSend({ t: 'q' }); return;
    case 'q': if (net.pingAt) { net.rtt = Math.max(0, Math.round(performance.now() - net.pingAt)); net.pingAt = 0; } return;
    case 'i':
      if (net.role === 'host') {
        net.inp.k = m.k | 0;
        if (m.j) net.inp.j = 1;
        if (m.d) net.inp.dash = m.d > 0 ? 1 : -1;
      }
      return;
    case 'go': if (net.role === 'client') netClientRun(m); return;
    case 's': if (net.role === 'client') netApplySnap(m); return;
    case 'restart': if (net.role === 'host' && (game.state === 'dead' || game.state === 'victory')) startRun(); return;
    case 'pause': if (net.role === 'host') { if (game.state === 'play') pauseGame(); else if (game.state === 'pause') resumeGame(); } return;
    case 'bye': netAbort('НАПАРНИК ОТКЛЮЧИЛСЯ'); return;
  }
}
// --- Хост: ввод клиента, второй герой (тот же updatePlayer), «второй проход» мира для урона по нему ---
function netStepP2(dt) {
  const p2 = net.p2;
  if (!p2 || p2.down) return;
  if (net.bot) netBotThink(p2, dt);                    // бот-напарник сам формирует ввод (net.inp), как клиент
  const me = player, myKeys = keys, ks = net.p2keys || (net.p2keys = Object.create(null));
  net.hostP = me;                                      // помним героя хоста (в netDown нужен напарник)
  ks['ArrowLeft'] = !!(net.inp.k & 1);
  ks['ArrowRight'] = !!(net.inp.k & 2);
  ks['ArrowDown'] = !!(net.inp.k & 4);
  ks['KeyA'] = !!(net.inp.k & 8);
  ks['KeyE'] = !!(net.inp.k & 16);                     // укус вверх (кнопка ⬆ у дино)
  keys = ks; player = p2;
  if (net.inp.dash) { tryDash(net.inp.dash); net.inp.dash = 0; }
  if (net.inp.j) { p2.jumpBuf = 0.14; net.inp.j = 0; }
  updatePlayer(dt);
  updateTongues(dt, p2);
  keys = myKeys; player = me;
}
// --- ИИ бота: ведёт героя p2 (напарник-бот из лобби или сам игрок в режиме «БОТ»); mate — напарник (или null),
//     B — память бота, out — ввод {k, j, dash} в формате ввода клиента (net.inp / autoBot.inp) ---
// Идёт за героем напарника (без него — вперёд по уровню), бьёт монстров рядом, перепрыгивает разрывы
// (дэш-разрыв — прыжок + дэш), запрыгивает на настилы/уступы, спускается с настила по ▼ (логика «ног» — как у бота-симулятора)
function botThink(p2, mate, B, out, dt) {
  const inp = out;
  inp.j = 0; inp.dash = 0;
  if (!B || game.state !== 'play') { inp.k = 0; return; }
  const pcx = p2.x + DINO_W / 2, feet = p2.y + DINO_H;
  // цель — ближайший живой монстр рядом (по горизонтали не дальше ~460 px)
  let target = null, bd = 1e9;
  for (let i = 0; i < game.enemies.length; i++) {
    const e = game.enemies[i];
    if (e.dead || e.dying) continue;
    const ex = e.x + e.spr.w / 2;
    const d = Math.abs(ex - pcx) + (ex < pcx - 60 ? 140 : 0);
    if (d < bd) { bd = d; target = e; }
  }
  if (target && bd > 460) target = null;
  const dxT = target ? (target.x + target.spr.w / 2) - pcx : 0;
  const dxH = mate ? mate.x - p2.x : 0;               // где напарник (без него — идём вперёд)
  let dir = 0;                                        // к цели, а без цели — держаться за напарником
  if (target) dir = dxT > 0 ? 1 : -1;
  else if (!mate) dir = 1;
  else if (dxH > 90) dir = 1; else if (dxH < -90) dir = -1;
  let k = 0, jump = false, stop = false;
  const sup = p2.onGround ? p2.surf : null;
  let wantDrop = false;                               // напарник ниже, а мы на настиле/кувшинке — спрыгиваем
  if (sup && sup.kind !== 'ground' && !target && mate && (mate.y - p2.y) > 48) wantDrop = true;
  if (wantDrop) {
    if (B.down) B.down = false;                       // нужен свежий фронт ▼ (downHeld)
    else { k |= 4; B.down = true; }
    dir = 0;
  } else if (p2.onGround && sup && sup.ref && dir !== 0) {
    const edge = dir > 0 ? sup.ref.x1 : sup.ref.x0;
    const de = (edge - pcx) * dir;                    // расстояние до края своей поверхности впереди
    if (de < 280) {
      let upDu = null;                                // настил/уступ выше впереди — запрыгиваем на него
      const upMax = TIER_STEP * 2;
      for (let d = 8; d <= 240; d += 8) {
        const x = pcx + dir * d;
        if ((x - edge) * dir > 180) break;
        const s = surfUnder(x, feet - upMax + 2);
        if (s && s.y < feet - 30 && s.y >= feet - upMax) { upDu = d; break; }
      }
      let gap = null;                                 // куда приземлимся за краем (разрыв впереди)
      if (upDu == null && de < 200) {
        for (let d = 16; d <= 300; d += 8) {
          const x = edge + dir * d;
          const s = surfUnder(x, feet);
          if (s && s.y >= feet - 4 && s.y <= GROUND_Y + 8) { gap = d; break; }
        }
      }
      if (upDu != null) {
        if (upDu <= 24) jump = true;
      } else if (gap != null) {
        const fast = p2.vx * dir >= 150;
        if (gap <= GAP_J) {                           // обычный разрыв — прыжок с края
          const lim = Math.max(10, GAP_J - gap);
          if (de <= lim && (fast || de <= 8)) jump = true;
        } else if (gap <= GAP_DASH_MAX && p2.dashCharges > 0) {
          if (de <= 44 && (fast || de <= 8)) { jump = true; B.dashWait = 0.16; }   // прыжок + дэш в полёте
        } else stop = de < 70;                        // не перепрыгнуть — ждём у края
      } else stop = de < 28;                          // за краем пустота (низина) — не идём
    }
  }
  if (stop) dir = 0;
  if (jump && p2.onGround) { inp.j = 1; B.jumpDir = dir; }
  if (!p2.onGround && B.jumpDir) dir = B.jumpDir;     // в полёте держим направление прыжка
  if (p2.onGround) B.jumpDir = 0;
  if (B.dashWait > 0) {                               // дэш через разрыв — уже в воздухе
    B.dashWait -= dt;
    if (!p2.onGround && p2.dashT <= 0 && p2.dashCharges > 0) { inp.dash = dir || 1; B.dashWait = 0; }
  }
  if (p2.onGround && dir !== 0 && Math.abs(p2.x - B.lastX) < 0.5) B.stuck += dt; else B.stuck = 0;
  B.lastX = p2.x;
  if (B.stuck > 0.16) { inp.j = 1; B.stuck = 0; }     // упёрся в уступ — прыгаем
  // атака: монстр в зоне удара, герой смотрит на него (жаба бьёт языком с автонаводкой)
  if (target && Math.abs(dxT) < 120 && (dxT > 0 ? 1 : -1) === p2.facing) k |= 8;
  if (dir > 0) k |= 2; else if (dir < 0) k |= 1;
  inp.k = k;
}
// Бот-напарник (хост создал лобби и взял бота вместо второго игрока): пишет ввод в net.inp
function netBotThink(p2, dt) { botThink(p2, player, net.bot, net.inp, dt); }
// Автопилот «БОТ»: бот ведёт героя игрока (me) за напарником (mate) — тот же ИИ, ввод в autoBot.inp/autoBot.keys
function autoBotDrive(me, mate, dt) {
  botThink(me, mate, autoBot.mem, autoBot.inp, dt);
  const ak = autoBot.keys;
  ak['ArrowLeft'] = !!(autoBot.inp.k & 1);
  ak['ArrowRight'] = !!(autoBot.inp.k & 2);
  ak['ArrowDown'] = !!(autoBot.inp.k & 4);
  ak['KeyA'] = !!(autoBot.inp.k & 8);
  if (autoBot.inp.dash) { tryDash(autoBot.inp.dash); autoBot.inp.dash = 0; }
  if (autoBot.inp.j) { me.jumpBuf = 0.14; autoBot.inp.j = 0; }
}
// Снимок изменяемого мира: примитивы и вложенные массивы копируются, ссылки (спрайты/описания) — нет
const NET_REF = { spr: 1, def: 1, char: 1, boss: 1 };
function netClone(v, key) {
  if (v === null || typeof v !== 'object') return v;
  if (NET_REF[key]) return v;
  if (Array.isArray(v)) { const a = []; for (let i = 0; i < v.length; i++) a.push(netClone(v[i], '')); return a; }
  const o = {};
  for (const k in v) if (Object.prototype.hasOwnProperty.call(v, k)) o[k] = netClone(v[k], k);
  return o;
}
function netRestore(dst, src) {
  if (src === null || typeof src !== 'object') return src;
  if (Array.isArray(src)) {
    if (!Array.isArray(dst)) dst = [];
    for (let i = 0; i < src.length; i++) dst[i] = netRestore(dst[i], src[i]);
    dst.length = src.length;
    return dst;
  }
  if (dst === null || typeof dst !== 'object') return netClone(src, '');
  for (const k in src) { if (!NET_REF[k]) dst[k] = netRestore(dst[k], src[k]); }
  for (const k in dst) { if (!NET_REF[k] && !Object.prototype.hasOwnProperty.call(src, k)) delete dst[k]; }
  return dst;
}
// Второй проход обновления мира с player = второй герой: столкновения/урон считаются для него,
// а состояние врагов, снарядов и супер-атаки откатывается к снимку после первого прохода
function netPass2(fn, dt) {
  const me = player, myKeys = keys;
  net.hostP = me;
  const es = netClone(game.enemies, ''), ps = netClone(game.projectiles, '');
  const sRef = game.superAtk, ss = sRef ? netClone(sRef, '') : null;
  const bn = game.banner;
  player = net.p2; keys = net.p2keys || myKeys;
  try { fn(dt); } catch (err) { /* второй проход не должен ронять игру */ }
  player = me; keys = myKeys;
  netRestore(game.enemies, es);
  netRestore(game.projectiles, ps);
  if (sRef) { game.superAtk = sRef; netRestore(sRef, ss); } else if (game.superAtk) game.superAtk = null;
  if (bn !== game.banner) game.banner = bn;
}
// --- Снапшот мира (хост -> клиент): герои, враги, снаряды, супер-атака ---
function netPState(p) {
  return [Math.round(p.x), Math.round(p.y), Math.round(p.hp), Math.round(p.maxHp), p.facing > 0 ? 1 : 0,
    Math.round(p.biteT * 60), p.combo, Math.round(p.dashT * 60), Math.round(p.iframes * 60),
    p.onGround ? 1 : 0, Math.round(p.animT * 20), p.sinkT > 0 ? 1 : 0,
    p.surf ? p.surf.tier : 0,
    (p.down ? 1 : 0) | (p.hurtFlash > 0 ? 2 : 0) | (p.hopAir ? 4 : 0), p.dashCharges,
    Math.round((p.downT || 0) * 10)];
}
function netEnemyArr(en) {
  let t = 100;                                         // 100 — босс текущего уровня
  if (!en.boss) { t = ENEMY_IDS.indexOf(en.type); if (t < 0) t = 0; }
  let fl = (en.dying ? 1 : 0) | (en.invuln ? 2 : 0) | (en.flying ? 4 : 0) | (en.boss ? 8 : 0);
  if ((en.tele || 0) > 0 || en.mode === 'tele' || (en.boss && en.state === 'tele')) fl |= 16;
  return [en.netId | 0, t, Math.round(en.x), Math.round(en.y), Math.round(en.hp), Math.round(en.maxHp),
    en.dir > 0 ? 1 : 0, fl, Math.round((en.tele || 0) * 20), Math.round((en.stun || 0) * 10),
    en.flash > 0 ? 1 : 0, Math.round((en.dyingT || 0) * 20), Math.round(en.vuln || 0),
    NET_EST.indexOf(en.state || ''), en.phase || 0];
}
// Сериализуемое подмножество супер-атаки (числа/строки/булевы и вложенные массивы; def/boss — отдельно)
function netWire(v) {
  if (v === null || v === undefined) return null;
  const t = typeof v;
  if (t === 'number' || t === 'boolean' || t === 'string') return v;
  if (Array.isArray(v)) { const a = []; for (let i = 0; i < v.length; i++) a.push(netWire(v[i])); return a; }
  if (t !== 'object') return null;
  const o = {};
  for (const k in v) {
    if (k === 'boss' || k === 'def' || !Object.prototype.hasOwnProperty.call(v, k)) continue;
    const w = netWire(v[k]);
    if (w !== null) o[k] = w;
  }
  return o;
}
function netBuildSnap() {
  const s = {
    t: 's', l: game.level, w: LEVELS[game.level].world, st: NET_PSTATE.indexOf(game.state),
    k: game.kills, kn: killsNeeded(), bs: game.bossSpawned ? 1 : 0, et: Math.round(game.endT * 100),
    cam: Math.round(game.camX), cy: Math.round(game.camYo), fy: Math.round(game.floorY),
    fl: game.flat ? [Math.round(game.flat.x0), Math.round(game.flat.x1), game.flat.tier] : null,
    p1: netPState(player), p2: net.p2 ? netPState(net.p2) : null,
    e: [], pr: [], sa: game.superAtk ? netWire(game.superAtk) : null, pk: net.perkIds.join(','), tn: []
  };
  const x0 = game.camX - 480, x1 = game.camX + VW + 700;
  for (let i = 0; i < game.enemies.length; i++) {
    const en = game.enemies[i];
    if (en.dead || !en.netId || en.x + en.spr.w < x0 || en.x > x1) continue;
    s.e.push(netEnemyArr(en));
  }
  for (let i = 0; i < game.projectiles.length; i++) {
    const pr = game.projectiles[i];
    if (pr.dead || pr.x < x0 || pr.x > x1) continue;
    s.pr.push([String(pr.type || ''), Math.round(pr.x), Math.round(pr.y), pr.vx < 0 ? 0 : 1]);
  }
  // Язык жабы хоста: клиент рисует его зеркалом (свой язык он считает сам, см. netApplyTongues)
  for (let i = 0; i < game.tongues.length; i++) {
    const tg = game.tongues[i];
    if (tg.owner !== player) continue;              // язык напарника клиент уже симулирует у себя
    s.tn.push([Math.round(tg.x), Math.round(tg.y), Math.round(tg.dx * 100), Math.round(tg.dy * 100),
      Math.round(tg.reach), tg.step, tg.pierce ? 1 : 0, Math.round(tg.t * 100), tg.dur, tg.stuck ? 1 : 0]);
  }
  return s;
}
function netHostTick(dt) {
  if (!net.coop || net.role !== 'host') return;
  if (!net.relay && (!net.dc || net.dc.readyState !== 'open')) return;
  net.pingT -= dt;
  if (net.pingT <= 0) { net.pingT = 1; net.pingAt = performance.now(); netSend({ t: 'p' }); }
  if (game.t - net.lastSnapSent < (net.relay ? NET_RELAY_SNAP : NET_SNAP_DT)) return;
  if (!net.relay && net.dc.bufferedAmount > 60000) return;
  net.lastSnapSent = game.t;
  netSend(netBuildSnap());
}
// Падение героя в кооперативе: встаёт у напарника через RESPAWN_T; лежат оба — общий проигрыш
function netDown(p) {
  if (p.down) return;
  p.down = true; p.downT = RESPAWN_T; p.hp = 0; p.vx = 0; p.vy = 0; p.knockVx = 0;
  p.dashT = 0; p.sinkT = 0; p.sinkH = null; p.biteT = 0; p.combo = 0; p.comboT = 0; p.upT = 0;
  game.shake = Math.max(game.shake, 0.7);
  sfx.die();
  // напарник: НЕ через player — в netStepP2/netPass2 в player временно подменён второй герой (net.p2),
  // из-за чего падение одного героя раньше считалось «лежат оба» и забег обрывался проигрышем
  const o = p === net.p2 ? (net.hostP || null) : net.p2;
  if (!o || o.down) { game.deathByPit = false; game.deathBySand = false; game.state = 'dead'; game.endT = 0; }
}
function netCoopTick(dt) {
  const ps = [player, net.p2];
  for (let i = 0; i < 2; i++) {
    const p = ps[i];
    if (!p || !p.down) continue;
    p.downT -= dt;
    if (p.downT > 0) continue;
    const o = ps[1 - i] || { x: player.x, y: player.y };
    p.down = false; p.hp = Math.max(1, Math.round(p.maxHp * 0.6)); p.iframes = 1.6;
    p.x = clamp((o.x || 160) + (i ? 56 : -56), game.camX + 20, game.camX + VW - DINO_W - 20);
    p.y = (o.y || GROUND_Y - DINO_H) - 10;
    p.vx = 0; p.vy = 0; p.knockVx = 0; p.surf = null; p.onGround = false; p.dropFrom = null;
    spawnParticles(p.x + 32, p.y + 30, 16, '#7dfb8a');
    sfx.perk();
  }
  // камера на двоих: середина между героями + мягкие границы кадра (никто не уходит за экран)
  const want = (player.x + net.p2.x) / 2 + DINO_W / 2 - VW / 2;
  game.camX += (want - game.camX) * Math.min(1, dt * 6);
  const lo = game.camX + 20, hi = game.camX + VW - DINO_W - 20;
  for (let i = 0; i < 2; i++) { const p = ps[i]; if (p.x < lo) p.x = lo; else if (p.x > hi) p.x = hi; }
}
// --- Клиент: зеркала врагов/снарядов/супер-атаки и героя хоста (рисуем по снапшоту) ---
function netEmptyEnemy(def, spr, color, ai) {
  return { def: def, spr: spr, color: color, ai: ai, type: def ? def.id : '',
    x: 0, y: 0, tx: 0, ty: 0, hp: 1, maxHp: 1, dir: -1, tele: 0, stun: 0, flash: 0, dying: false, dyingT: 0,
    invuln: false, flying: ai === 'fly', spiky: !!(def && def.spiky), vuln: 0, state: '', phase: 1,
    boss: false, knockVx: 0, dashT: 0, lunge: false, mode: 'hover', atkKind: 'vert', dmg: 0, speed: 0, heal: 0, t: 0 };
}
function netMakeEnemy(t) {
  if (t >= 100) {                                      // босс текущего уровня
    const def = BOSSES[LEVELS[game.level].boss], spr = def.spr;
    const e = netEmptyEnemy(def, spr, def.color, def.ai || 'ground');
    e.boss = true; e.def = def;
    game.banner = { text: 'БОСС!', sub: def.name, t: 0, dur: 1.9, boss: true };
    sfx.boss();
    return e;
  }
  const id = ENEMY_IDS[t] || ENEMY_IDS[0], def = ENEMY_TYPES[id];
  return netEmptyEnemy(def, enemySprite(def), def.color, def.ai);
}
function netApplyEnemies(list) {
  const seen = {}, arr = list || [];
  for (let i = 0; i < arr.length; i++) {
    const a = arr[i], id = a[0];
    seen[id] = 1;
    let e = net.emap[id];
    if (!e) {
      e = netMakeEnemy(a[1]);
      net.emap[id] = e; game.enemies.push(e);
      e.x = e.tx = a[2]; e.y = e.ty = a[3]; e.hp = a[4]; e.maxHp = a[5];
    }
    const boss = !!(a[7] & 8);
    if (a[4] < e.hp) {                                 // урон по врагу — по разнице HP в снапшоте
      const d = Math.max(1, Math.round(e.hp - a[4]));
      spawnParticles(e.x + e.spr.w / 2, e.y + e.spr.h / 2, 5, '#ffffff');
      if (settings.dmgNumbers) addFloater(e.x + e.spr.w / 2, e.y + 4, d, (boss && (a[12] > 0 || a[13] === 5)) ? '#ffe66a' : '#ffffff');
      sfx.hit();
    }
    e.tx = a[2]; e.ty = a[3]; e.hp = a[4]; e.maxHp = a[5];
    e.dir = a[6] ? 1 : -1;
    e.dying = !!(a[7] & 1); e.invuln = !!(a[7] & 2); e.flying = !!(a[7] & 4); e.boss = boss;
    e.tele = (a[8] > 0 || (a[7] & 16)) ? 0.05 : 0;
    e.stun = a[9] / 10; e.flash = a[10] ? 0.1 : 0; e.dyingT = a[11] / 20;
    e.vuln = a[12]; e.state = NET_EST[a[13]] || ''; e.phase = a[14] || 1;
    if (boss) { e.def = BOSSES[LEVELS[game.level].boss]; game.boss = e; }
  }
  for (const id in net.emap) {                         // враг пропал из снапшота — убит
    if (seen[id]) continue;
    const e = net.emap[id];
    delete net.emap[id];
    const k = game.enemies.indexOf(e);
    if (k >= 0) game.enemies.splice(k, 1);
    spawnParticles(e.x + e.spr.w / 2, e.y + e.spr.h / 2, e.boss ? 40 : 14, e.color || '#ffffff');
    if (e.boss) { sfx.die(); game.shake = Math.max(game.shake, 0.65); if (game.boss === e) game.boss = null; }
    else sfx.kill();
  }
}
function netApplyProjectiles(list) {
  const arr = list || [], pool = net.prPool;
  for (let i = 0; i < arr.length; i++) {
    const a = arr[i];
    let pr = pool[i];
    if (!pr) {
      const spr = SPR[a[0]] || SPR.spore;
      pr = { type: a[0], spr: spr, x: a[1], y: a[2], tx: a[1], ty: a[2], vx: a[3] ? 1 : -1, vy: 0,
        w: spr ? spr.w : 8, h: spr ? spr.h : 8, dmg: 0, dead: false, t: 0 };
      pool[i] = pr;
    }
    pr.tx = a[1]; pr.ty = a[2]; pr.vx = a[3] ? 1 : -1;
  }
  pool.length = arr.length;
  game.projectiles = pool.slice();
}
function netApplySuper(sa) {
  if (!sa) { game.superAtk = null; net.hadSa = false; return; }
  const S = sa, dd = BOSSES[LEVELS[game.level].boss];
  const sup = (dd.super || [])[clamp(S.ph || 2, 2, 3) - 2] || {};
  S.def = sup; S.boss = game.boss || null;
  if (!net.hadSa) {                                    // супер-атака только началась — баннер
    net.hadSa = true;
    game.banner = { text: sup.name || 'СУПЕР-АТАКА!', sub: 'СУПЕР-АТАКА!', t: 0, dur: 1.5, boss: false };
    sfx.boss();
  }
  game.superAtk = S;
}
function netApplyMate(a) {
  const ch = CHARS[clamp(net.hostChar | 0, 0, CHARS.length - 1)];
  let m = net.mate;
  if (!m) { m = net.mate = newPlayer(ch); m.x = a[0]; m.y = a[1]; }
  m.char = ch; m.tx = a[0]; m.ty = a[1];
  m.hp = a[2]; m.maxHp = a[3]; m.facing = a[4] ? 1 : -1;
  m.biteT = a[5] / 60; m.combo = a[6]; m.dashT = a[7] / 60; m.iframes = a[8] / 60;
  m.onGround = !!a[9]; m.animT = a[10] / 20; m.sinkT = a[11] ? 1 : 0; m.sinkH = null;
  m.down = !!(a[13] & 1); m.hurtFlash = (a[13] & 2) ? 0.1 : 0; m.hopAir = !!(a[13] & 4);
  m.downT = (a[15] || 0) / 10;
}
// Своя позиция в момент t по истории предсказания: [t, x, y, применённая правка X, Y]
function netHistAt(t) {
  const h = net.hist;
  if (!h.length) return null;
  if (t <= h[0][0]) return h[0];
  for (let i = h.length - 1; i > 0; i--) {
    const a = h[i - 1], b = h[i];
    if (a[0] <= t) {
      const k = b[0] > a[0] ? clamp((t - a[0]) / (b[0] - a[0]), 0, 1) : 1;
      return [t, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k,
        a[3] + (b[3] - a[3]) * k, a[4] + (b[4] - a[4]) * k];
    }
  }
  return h[0];
}
function netApplySelf(a) {
  const hp = a[2], mhp = a[3];
  if (mhp !== player.maxHp) player.maxHp = mhp;
  if (hp < player.hp - 0.5) {                          // хост подтвердил урон — вспышка и отбрасывание
    const d = Math.max(1, Math.round(player.hp - hp));
    player.hp = hp;
    if (player.iframes <= 0) {
      player.iframes = 1.0; player.hurtFlash = 0.2; player.combo = 0; player.comboT = 0;
      player.vy = Math.min(player.vy, -190); player.onGround = false; player.surf = null;
      game.shake = Math.max(game.shake, 0.35);
      spawnParticles(player.x + 32, player.y + 26, 10, '#ff5a4a');
      if (settings.dmgNumbers) addFloater(player.x + 32, player.y + 2, '-' + d, '#ff6a5a');
      sfx.hurt();
    }
  } else player.hp = hp;
  const down = !!(a[13] & 1);
  if ((hp <= 0 || down) && !player.down) { player.down = true; player.downT = RESPAWN_T; player.hp = 0; sfx.die(); game.shake = 0.7; }
  if (down) player.downT = (a[15] || 0) / 10;          // сколько ещё ждать возрождения (считает хост)
  if (!down && player.down) {                          // возрождение: хост вернул героя к напарнику
    player.down = false; player.x = a[0]; player.y = a[1]; player.vx = 0; player.vy = 0;
    player.knockVx = 0; player.surf = null; player.onGround = false; player.sinkT = 0; player.sinkH = null;
    player.iframes = 1.6; player.hurtFlash = 0; player.biteT = 0; player.combo = 0; player.dashT = 0;
    net.errX = 0; net.errY = 0; net.appX = 0; net.appY = 0; net.hist.length = 0;
  }
  if (player.down) { net.errX = 0; net.errY = 0; return; }
  // Снимок хоста показывает нашего героя на RTT назад, поэтому сравниваем его со СВОЕЙ позицией
  // в тот же момент (net.hist): чистое отставание по пингу расхождения не даёт — телепортов нет.
  // Расхождение гасим плавно (net.errX/errY -> netClientPlay) и лишь при большом — прыгаем к хосту.
  if (net.rtt > 0 && net.hist.length) {
    const h = netHistAt(game.t - net.rtt / 1000);
    if (h) {
      // нужно ещё поправить: ошибка на тот момент минус уже применённые с тех пор правки
      const ex = a[0] - h[1] + h[3] - net.appX, ey = a[1] - h[2] + h[4] - net.appY;
      const d2 = ex * ex + ey * ey;
      if (d2 > NET_SNAP_ERR * NET_SNAP_ERR) {          // серьёзное расхождение (возрождение/телепорт) — прыгаем
        player.x = a[0]; player.y = a[1]; player.vx = 0; player.surf = null; player.onGround = false;
        net.errX = 0; net.errY = 0; net.appX = 0; net.appY = 0; net.hist.length = 0;
      } else if (d2 > NET_CORR_MIN * NET_CORR_MIN) {    // мелкое — плавная подтяжка
        net.errX = ex; net.errY = ey;
      } else { net.errX = 0; net.errY = 0; }
    }
  }
  if (a[14] !== player.dashCharges) player.dashCharges = a[14];
}
function netApplyPerks(str) {
  const ids = str ? String(str).split(',') : [];
  player.perkCounts = {};
  for (let i = 0; i < ids.length; i++) if (ids[i]) player.perkCounts[ids[i]] = (player.perkCounts[ids[i]] || 0) + 1;
  recalcStats(player);
}
function netApplySnap(m) {
  if (!net.coop) return;
  if (m.l !== game.level) netClientLevel(m.l, m.w);
  const st = NET_PSTATE[m.st] || 'play';
  if (st !== game.state && (st === 'play' || st === 'perk' || st === 'pause' || st === 'dead')) game.state = st;
  if (typeof m.et === 'number' && (st === 'dead' || st === 'perk')) game.endT = m.et / 100;
  game.kills = m.k | 0; game.needKills = m.kn | 0; game.bossSpawned = !!m.bs;
  net.camT = m.cam; net.cyT = m.cy; game.floorY = m.fy;
  game.flat = m.fl ? { x0: m.fl[0], x1: m.fl[1], tier: m.fl[2] } : null;
  if (m.pk !== net.perkStr) { net.perkStr = m.pk || ''; netApplyPerks(net.perkStr); }
  if (m.p2) netApplySelf(m.p2);
  netApplyEnemies(m.e);
  netApplyProjectiles(m.pr);
  netApplyTongues(m.tn);
  netApplySuper(m.sa);
  netApplyMate(m.p1);
}
// Языки жабы-напарника (зеркало хоста): старые зеркала убираем, новые берём из снапшота.
// owner — герой хоста (net.mate), поэтому клиентский updateTongues(dt, player) их не трогает:
// рост/затухание языка приходят готовыми в снапшоте (30 Гц)
function netApplyTongues(list) {
  const keep = [];
  for (let i = 0; i < game.tongues.length; i++) if (!game.tongues[i].net) keep.push(game.tongues[i]);
  const arr = list || [];
  for (let i = 0; i < arr.length; i++) {
    const a = arr[i];
    const d = Math.sqrt(a[2] * a[2] + a[3] * a[3]) || 1;
    keep.push({ x: a[0], y: a[1], dx: a[2] / d, dy: a[3] / d, reach: a[4], max: TONGUE_LEN,
      t: a[7] / 100, dur: a[8] || TONGUE_DUR, step: a[5], pierce: !!a[6], stuck: !!a[9],
      hit: [], owner: net.mate || null, net: true });
  }
  game.tongues = keep;
}
// Смена уровня на клиенте: биом приходит от хоста (world), рельеф дальше детерминирован
function netClientLevel(l, w) {
  while (LEVELS.length <= l) ensureLevel(LEVELS.length);
  LEVELS[l] = makeLevel(l, l > 0 ? LEVELS[l - 1].world : -1, w);
  net.emap = {}; net.prPool = []; net.hadSa = false;
  net.hist.length = 0; net.errX = 0; net.errY = 0; net.appX = 0; net.appY = 0;
  startLevel(l);
}
// Старт забега на клиенте по команде хоста ('go'): свой герой, та же последовательность биомов
function netClientRun(m) {
  if (net.role !== 'client') return;
  net.on = true; net.coop = true; net.sim = false; net.players = 2;
  net.emap = {}; net.prPool = []; net.hadSa = false; net.perkIds = []; net.perkStr = '';
  net.mate = null; net.wasJB = false; net.wasDash = false; net.lastK = -1;
  net.hist.length = 0; net.errX = 0; net.errY = 0; net.appX = 0; net.appY = 0;
  charSel = clamp(charSel, 0, CHARS.length - 1);
  LEVELS.length = 0;
  for (let i = 0; i < RUN_LEVELS; i++) ensureLevel(i);
  LEVELS[0] = makeLevel(0, -1, m.w | 0);
  startRun(true);
  player.x = 240;                                      // там же, где второй герой на хосте (без рывка на старте)
  net.lastSnapAt = game.t;
  sfx.perk();
}
// Кадр клиента: своё управление и предсказание своего героя, мир — по снапшотам хоста
function netClientPlay(dt) {
  netClientInput(dt);
  // Плавная правка позиции своего героя после сверки со снимком хоста: не быстрее NET_CORR_SPEED,
  // поэтому при пинге 200–300 мс герой не дёргается и не телепортируется
  const cLen = Math.sqrt(net.errX * net.errX + net.errY * net.errY);
  if (cLen > 0.01) {
    const step = Math.min(cLen, NET_CORR_SPEED * dt);
    const sx = net.errX / cLen * step, sy = net.errY / cLen * step;
    player.x += sx; player.y += sy;
    net.errX -= sx; net.errY -= sy; net.appX += sx; net.appY += sy;
  } else { net.errX = 0; net.errY = 0; }
  if (game.state === 'play' && !player.down) {
    const abKeys = keys;                         // «БОТ»: ввод бота (посчитан в netClientInput)
    if (autoBot.on) keys = autoBot.keys;
    updatePlayer(dt);
    keys = abKeys;
    updateTongues(dt, player);
    net.hist.push([game.t, player.x, player.y, net.appX, net.appY]);   // история предсказания для сверки
    while (net.hist.length > 2 && game.t - net.hist[0][0] > 2.5) net.hist.shift();
  }
  updateParticles(dt);
  updateFloaters(dt);
  updateWorld();
  const k = Math.min(1, dt * 18);                      // плавное подтягивание зеркал к целям снапшота
  for (let i = 0; i < game.enemies.length; i++) { const e = game.enemies[i]; e.x += (e.tx - e.x) * k; e.y += (e.ty - e.y) * k; }
  for (let i = 0; i < game.projectiles.length; i++) { const pr = game.projectiles[i]; pr.x += (pr.tx - pr.x) * k; pr.y += (pr.ty - pr.y) * k; }
  if (net.mate) { net.mate.x += (net.mate.tx - net.mate.x) * k; net.mate.y += (net.mate.ty - net.mate.y) * k; }
  if (net.mate) {                                      // камера как на хосте (середина между героями) — без лага пинга
    const want = (player.x + net.mate.x) / 2 + DINO_W / 2 - VW / 2;
    game.camX += (want - game.camX) * Math.min(1, dt * 6);
  } else game.camX += (net.camT - game.camX) * Math.min(1, dt * 14);
  game.camYo += (net.cyT - game.camYo) * Math.min(1, dt * 14);
  if (game.banner) { game.banner.t += dt; if (game.banner.t > game.banner.dur) game.banner = null; }
  if (game.shake > 0) game.shake = Math.max(0, game.shake - dt * 1.7);
  net.pingT -= dt;
  if (net.pingT <= 0) { net.pingT = 1; net.pingAt = performance.now(); netSend({ t: 'p' }); }
  if (game.t - net.lastSnapAt > 3) netAbort('СВЯЗЬ ПОТЕРЯНА');
}
// Ввод клиента хосту: маска клавиш + фронты (прыжок, дэш) — по изменению и 8 раз в секунду
function netClientInput(dt) {
  let k = 0;
  if (autoBot.on) {
    autoBotDrive(player, net.mate, dt);          // автопилот «БОТ»: ввод бота ведёт своего героя
    k = autoBot.inp.k;
  } else {
    if (keys['ArrowLeft']) k |= 1;
    if (keys['ArrowRight']) k |= 2;
    if (keys['ArrowDown'] || keys['KeyS']) k |= 4;
    if (keys['KeyA']) k |= 8;
    if (keys['KeyE']) k |= 16;                 // укус вверх (кнопка ⬆ у дино)
  }
  let j = 0, d = 0;
  if (player.jumpBuf > 0 && !net.wasJB) j = 1;
  net.wasJB = player.jumpBuf > 0;
  if (player.dashT > 0 && !net.wasDash) d = player.dashVx > 0 ? 1 : -1;
  net.wasDash = player.dashT > 0;
  if (k !== net.lastK || j || d || game.t - net.lastInAt > 0.12) {
    net.lastK = k; net.lastInAt = game.t;
    netSend({ t: 'i', k: k, j: j, d: d });
  }
}
// --- Экран сети: лобби, создание игры, вход, выбор героя, старт ---
function netSigStart() {
  if (net.mq && net.mq.open) { mqSend(net.mq, 'sub', NET_APP + '/lobby'); return; }
  net.sigOk = false;
  net.mq = netMqConnect(function (mq) { net.err = ''; mqSend(mq, 'sub', NET_APP + '/lobby'); },
    function () { net.sigOk = false; net.err = 'ЛОББИ НЕДОСТУПНО — ПРОВЕРЬТЕ ИНТЕРНЕТ (R — ПОВТОР)'; });
}
function netEnter() {
  if (game.state !== 'title' && game.state !== 'net') return;
  game.state = 'net'; net.phase = 'lobby'; net.err = ''; net.lobby = {}; net.sel = 0;
  net.role = ''; net.id = ''; net.peer = ''; net.partnerName = '';
  net.bot = null; net.on = false; net.coop = false; net.sim = true; net.players = 1;
  netCloseRtc();
  netLanReset();                 // свой LAN-IP определяем заново (адрес в памяти мог устареть)
  netDiagReset();
  if (!net.name) net.name = 'ИГРОК-' + Math.floor(10 + Math.random() * 90);
  netSigStart();
  sfx.perk();
}
function netLeave() {
  netPubLobby({ t: 'bye', c: net.myCid });
  netSend({ t: 'bye' });
  netCloseRtc();
  netLanReset();
  netDiagReset();
  net.role = ''; net.id = ''; net.phase = 'off'; net.err = ''; net.partnerName = '';
  net.bot = null; net.on = false; net.coop = false; net.sim = true; net.players = 1;
  game.state = 'title';
  sfx.bite(1);
}
function netFail(msg) {
  net.err = msg || '';
  netSend({ t: 'bye' });
  netCloseRtc();
  netLanReset();                 // переподключение — адреса определяем заново
  net.role = ''; net.phase = 'lobby'; net.peer = ''; net.id = '';
  if (game.state !== 'net') game.state = 'net';
  sfx.die();
}
// Обрыв связи: в бою — выход на титул с сообщением, в лобби — ошибка на экране сети
function netAbort(msg) {
  const playing = net.on;
  netSend({ t: 'bye' });
  netCloseRtc();
  netLanReset();
  net.on = false; net.coop = false; net.sim = true; net.players = 1;
  net.p2 = null; net.mate = null; net.emap = {}; net.prPool = []; net.perkIds = []; net.perkStr = '';
  net.role = ''; net.id = ''; net.phase = 'lobby'; net.rtt = 0;
  net.bot = null;
  if (playing) {
    game.state = 'title';
    game.netMsg = msg ? { text: msg, t: 0 } : null;
    sfx.die();
  } else netFail(msg);
}
function netHostCreate() {
  if (!net.mq || !net.mq.open) { net.err = 'ЛОББИ НЕДОСТУПНО — ПРОВЕРЬТЕ ИНТЕРНЕТ'; return; }
  netCloseRtc();
  netLanReset();                 // новая игра — свой LAN-адрес определяем заново (он мог смениться)
  net.role = 'host'; net.phase = 'host'; net.err = ''; net.peer = ''; net.partnerName = '';
  net.bot = null; net.cliChar = (charSel + 1) % CHARS.length;   // герой бота по умолчанию — другой герой
  net.id = 'D' + Math.random().toString(36).slice(2, 5).toUpperCase();
  mqSend(net.mq, 'sub', NET_APP + '/g/' + net.id);
  net.hbT = 0;
  if (net.lan) netLanGet(false);   // LAN: авто-определение своего IP (не вышло — остаются mDNS и клавиша I)
  sfx.perk();
}
function netJoin(id) {
  const g = net.lobby[id];
  if (!g || !net.mq || !net.mq.open) return;
  netCloseRtc();
  netLanReset();                 // новое подключение — свой LAN-адрес заново (в фазе 'conn' окно prompt уже не откроем)
  net.role = 'client'; net.phase = 'conn'; net.err = ''; net.partnerName = ''; net.lanT = 0.8;
  net.bot = null;
  net.id = id; net.hostCid = g.c;
  if (net.lan && !net.lanIp) netLanGet(true);      // LAN: авто-определение своего IP (без блокирующего окна)
  mqSend(net.mq, 'sub', NET_APP + '/g/' + id);
  netPubGame({ t: 'join', from: net.myCid, to: g.c, v: NET_VER });
  sfx.perk();
}
function netLobbyIds() {
  const ids = Object.keys(net.lobby);
  ids.sort(function (a, b) { return net.lobby[b].t - net.lobby[a].t; });
  return ids.slice(0, 8);                      // больше 8 строк не влезает — свежие сверху
}
// Хост жмёт ПРОБЕЛ в лобби: старт совместного забега (с игроком или с ботом)
function netHostStart() {
  if (net.role !== 'host' || net.phase !== 'ready') return;
  if (!net.bot && !net.gotHi && !(net.dc && net.dc.readyState === 'open')) return;   // в релее ждём 'hi' напарника
  net.on = true; net.coop = true; net.sim = true; net.players = 2;
  startRun();                          // внутри — netRunInit: второй герой + 'go' клиенту
}
// Хост создал лобби и берёт бота вместо второго игрока (клавиша B или кнопка на экране)
function netHostBot() {
  if (net.role !== 'host' || net.phase !== 'host') return;
  net.bot = { dashWait: 0, jumpDir: 0, stuck: 0, lastX: 0, down: false };
  net.phase = 'ready'; net.partnerName = 'БОТ';
  net.cliChar = clamp(net.cliChar | 0, 0, CHARS.length - 1);
  sfx.perk();
}
// Старт забега вдвоём (после startLevel(0)): хост создаёт второго героя и шлёт клиенту 'go'
function netRunInit() {
  net.uid = 0; net.emap = {}; net.prPool = []; net.hadSa = false;
  net.lastSnapSent = 0; net.snapT = 0; net.pingT = 0;
  if (net.role !== 'host') return;
  net.perkIds = []; net.inp = { k: 0, j: 0, dash: 0 }; net.p2keys = Object.create(null);
  net.hostP = player;
  const p2 = net.p2 = newPlayer(CHARS[clamp(net.cliChar | 0, 0, CHARS.length - 1)]);
  resetPlayer(p2);
  p2.x = 240; p2.y = GROUND_Y - DINO_H; p2.hp = p2.maxHp; p2.down = false; p2.downT = 0;
  p2.biteId = 1000000;                 // свои номера укусов: иначе удар второго героя гасился бы об e.biteId первого
  netSend({ t: 'go', w: LEVELS[0].world });
}
// Перк в кооперативе применяется обоим героям (статы у каждого свои — считаются от базы героя)
function netApplyPerk(id, p) {
  const me = player;
  if (p && p !== me) player = p;
  player.perkCounts[id] = (player.perkCounts[id] || 0) + 1;
  for (let i = 0; i < PERKS.length; i++) if (PERKS[i].id === id) PERKS[i].apply();
  recalcStats(player);
  if (p && p !== me) player = me;
}
// Кадр лобби: протухание анонсов, heartbeat хоста, пинг до напарника
function netTick(dt) {
  for (const id in net.lobby) if (game.t - net.lobby[id].t > 6) delete net.lobby[id];
  if (net.role === 'host' && net.phase === 'host') {
    net.hbT -= dt;
    if (net.hbT <= 0) { net.hbT = 2; netPubLobby({ t: 'game', g: net.id, n: net.name, c: net.myCid, v: NET_VER }); }
  }
  if (net.phase === 'conn' && !net.relay) {          // WebRTC не пробился за отведённое время — уходим на релей
    net.connT += dt;
    if (net.lan && (!net.lanIp || !net.peerIp)) {     // LAN: адреса ещё не сошлись — повторяем обмен (QoS 0 мог потерять)
      net.lanT -= dt;
      if (net.lanT <= 0) {
        net.lanT = 1.2;
        netLanSend(true);
        if (!net.lanIp && !net.lanWait && !net.on) netLanGet(false);
      }
    }
    const lim = net.lan ? (net.lanIp && net.peerIp ? NET_CONN_T + 5 : NET_CONN_T + 18) : NET_CONN_T;
    if (net.connT > lim) netRelayOrFail();            // в LAN даём проверкам больше времени (и ждём, пока введут IP)
  }
  if (net.lan && net.phase === 'ready' && (!net.lanIp || !net.peerIp)) {   // релей: адреса ещё не сошлись — дожимаем обмен (к следующему подключению)
    net.lanT -= dt;
    if (net.lanT <= 0) {
      net.lanT = 3;
      netLanSend(true);
      if (!net.lanIp && !net.lanWait && !net.on) netLanGet(false);
    }
  }
  if (net.relay && net.phase === 'ready' && !net.gotHi) {   // в релее 'hi' мог потеряться (QoS 0) — повторяем
    net.hiT -= dt;
    if (net.hiT <= 0) { net.hiT = 0.6; netHi(); }
    if (net.role === 'client') {                     // хост так и не ответил — соединения нет
      net.connT += dt;
      if (net.connT > 12) { netFail('НАПАРНИК НЕ ОТВЕЧАЕТ — ПОПРОБУЙТЕ ЕЩЁ РАЗ'); return; }
    }
  }
  if (net.phase === 'ready') {
    net.pingT -= dt;
    if (net.pingT <= 0) { net.pingT = 1; net.pingAt = performance.now(); netSend({ t: 'p' }); }
  }
}
function netKey(code) {
  if (code === 'Escape') { netLeave(); return; }
  if (code === 'KeyI') { netLanEdit(); return; }   // сменить свой IP в локальной сети (в любой фазе сети)
  if (code === 'KeyD') { netDiagToggle(); return; }   // автодиагностика: ICE-кандидаты и статистика пар
  if (code === 'KeyC') { netDiagCopy(); return; }     // отчёт диагностики — в буфер обмена
  if (net.phase === 'ready') {
    if (code === 'ArrowLeft' || code === 'ArrowRight') {
      charSel = (charSel + (code === 'ArrowLeft' ? CHARS.length - 1 : 1)) % CHARS.length;
      netSend({ t: 'ch', ch: charSel });
      sfx.bite(1);
      return;
    }
    if ((code === 'Space' || code === 'Enter') && net.role === 'host') netHostStart();
    return;
  }
  if (net.phase === 'host' || net.phase === 'conn') {
    if (code === 'KeyX') netLeave();
    if (code === 'KeyL') { netLanToggle(); return; }
    if (net.phase === 'host') {
      if (code === 'KeyB') { netHostBot(); return; }
      if (code === 'ArrowLeft' || code === 'ArrowRight') {
        net.cliChar = (clamp(net.cliChar | 0, 0, CHARS.length - 1) +
          (code === 'ArrowLeft' ? CHARS.length - 1 : 1)) % CHARS.length;
        sfx.bite(1);
      }
    }
    return;
  }
  if (code === 'KeyR') { net.err = ''; netSigStart(); return; }
  if (code === 'KeyL') { netLanToggle(); return; }
  if (!net.sigOk) return;
  const ids = netLobbyIds(), n = ids.length + 1;
  if (code === 'ArrowUp') { net.sel = (net.sel + n - 1) % n; sfx.bite(1); return; }
  if (code === 'ArrowDown') { net.sel = (net.sel + 1) % n; sfx.bite(1); return; }
  if (code === 'Space' || code === 'Enter') {
    if (net.sel === 0) netHostCreate(); else if (ids[net.sel - 1]) netJoin(ids[net.sel - 1]);
  }
}
function netClick(pt) {
  if (net.phase === 'ready') {
    for (let i = 0; i < net.rects.length; i++) {
      const r = net.rects[i];
      if (r.act === 'char' && pt.x >= r.x && pt.x <= r.x + r.w && pt.y >= r.y && pt.y <= r.y + r.h) {
        charSel = r.i; netSend({ t: 'ch', ch: charSel }); sfx.bite(1); return;
      }
    }
    if (net.role === 'host') netHostStart();
    return;
  }
  if (net.phase === 'host' || net.phase === 'conn') {   // кнопки «ВЗЯТЬ БОТА» и «РЕЖИМ LAN»
    for (let i = 0; i < net.rects.length; i++) {
      const r = net.rects[i];
      if (pt.x >= r.x && pt.x <= r.x + r.w && pt.y >= r.y && pt.y <= r.y + r.h) {
        if (r.act === 'bot') { netHostBot(); return; }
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
// --- Отрисовка экрана сети ---
// Полоса-переключатель режима LAN + диагностика (общая для лобби и экрана ожидания)
function drawNetLan(y) {
  const bw = 520, bx = W / 2 - bw / 2, bh = 28, on = net.lan;
  net.rects.push({ x: bx, y: y, w: bw, h: bh, act: 'lan' });
  ctx.fillStyle = on ? '#14321f' : '#111a24'; ctx.fillRect(bx, y, bw, bh);
  ctx.fillStyle = on ? '#7dfb8a' : '#2f4761';
  ctx.fillRect(bx, y, 4, bh); ctx.fillRect(bx + bw - 4, y, 4, bh);
  text('L — РЕЖИМ LAN: ' + (on ? 'ВКЛ' : 'ВЫКЛ') + (on && net.lanIp ? '  ·  МОЙ IP ' + net.lanIp : ''),
    W / 2, y + 7, 14, on ? '#eaf3ff' : '#9fb4cd', 'center');
  let sub;
  if (!on) sub = 'одна Wi-Fi: включите LAN на обоих — прямое соединение, пинг 1-5 мс';
  else if (net.lanWait) sub = 'определяем ваш IP в локальной сети...';
  else if (!net.lanIp) sub = 'IP не определён — прямое mDNS; I — ввести IP устройства вручную';
  else if (net.lanClash) sub = 'напарник прислал ваш же IP — введите IP ЭТОГО устройства (I)';
  else if (net.peerIp) sub = 'мой ' + net.lanIp + (net.lanIps.length > 1 ? ' (+' + (net.lanIps.length - 1) + ')' : '') +
    '  ↔  напарник ' + net.peerIp + (net.iceState ? '  ·  ICE: ' + net.iceState : '') + '  ·  I — сменить IP';
  else sub = 'мой ' + net.lanIp + (net.lanIps.length > 1 ? ' (+' + (net.lanIps.length - 1) + ')' : '') +
    '  ·  ждём адрес напарника' + (net.iceState ? '  ·  ICE: ' + net.iceState : '') + '  ·  I — сменить IP';
  if (on) net.rects.push({ x: bx, y: y + bh + 2, w: bw, h: 18, act: 'ip' });   // клик по строке диагностики — сменить IP
  text(sub, W / 2, y + bh + 6, 12, on ? '#9fd4ff' : '#8fa6bd', 'center');
}
function drawNetWait(txt) {
  ctx.fillStyle = 'rgba(6,12,20,0.78)';
  ctx.fillRect(0, 0, W, H);
  text(txt, W / 2, 196, 26, '#ffe66a', 'center');
  text('СЕТЕВАЯ ИГРА · 2 ИГРОКА', W / 2, 244, 13, '#9fb4cd', 'center');
}
// Панель автодиагностики (клавиша D в сетевом экране, в бою и в паузе по сети):
// ICE-кандидаты обеих сторон, пары из getStats и автоматический вывод «где именно рвётся»
function drawNetDiag() {
  const dg = net.diag, x0 = 30;
  ctx.fillStyle = 'rgba(4,10,18,0.94)';
  ctx.fillRect(0, 0, W, H);
  text('ДИАГНОСТИКА LAN / WEBRTC', x0, 12, 15, '#ffe66a', 'left');
  // кнопка «скопировать весь отчёт в буфер» (клавиша C или клик по ней): одна вставка в чат — весь разбор
  const cw = 168, cx = W - x0 - cw, cy = 6, chh = 20;
  dg.copyRect = { x: cx, y: cy, w: cw, h: chh };
  ctx.fillStyle = '#14321f'; ctx.fillRect(cx, cy, cw, chh);
  ctx.fillStyle = '#7dfb8a';
  ctx.fillRect(cx, cy, 4, chh); ctx.fillRect(cx + cw - 4, cy, 4, chh);
  text('КОПИРОВАТЬ (C)', cx + cw / 2, cy + 5, 11, '#eaf3ff', 'center');
  if (game.t - dg.copied < 2.5) text('СКОПИРОВАНО В БУФЕР', cx - 12, 12, 12, '#7dfb8a', 'right');
  else text('D — ЗАКРЫТЬ', cx - 12, 12, 12, '#9fb4cd', 'right');
  const role = net.role === 'host' ? 'ХОСТ' : net.role === 'client' ? 'КЛИЕНТ' : '—';
  const tr = net.relay ? 'РЕЛЕЙ (БРОКЕР)' : (net.dc && net.dc.readyState === 'open') ? 'ПРЯМОЙ' : 'НЕТ';
  text('РОЛЬ: ' + role + '   LAN: ' + (net.lan ? 'ВКЛ' : 'ВЫКЛ') + '   ICE: ' + (net.iceState || '—') +
    '   DTLS: ' + (dg.dtls || '—') + '   ТРАНСПОРТ: ' + tr, x0, 34, 11, '#eaf3ff', 'left');
  let ls, lc = '#9fd4ff';
  const ipTxt = net.lanIp ? net.lanIp + (net.lanSrc ? ' (' + net.lanSrc + ')' : '') : '';
  if (!net.lan) ls = 'LAN ВЫКЛ — host-кандидаты браузера скрыты в mDNS (.local); в одной Wi-Fi включите L';
  else if (net.lanClash) { ls = 'КОНФЛИКТ IP: напарник прислал наш же адрес — введите IP ЭТОГО устройства (I)'; lc = '#ff7a6a'; }
  else if (!net.lanIp) { ls = 'МОЙ IP НЕ ЗАДАН — нажмите I и введите IP этого устройства'; lc = '#ffb86a'; }
  else if (!net.peerIp) { ls = 'МОЙ IP ' + ipTxt + ' · IP НАПАРНИКА НЕ ПРИШЁЛ' +
    (dg.lanN ? ' (его lan: ' + dg.lan + ')' : ' (от него lan не было — LAN выкл?)'); lc = '#ffb86a'; }
  else ls = 'МОЙ IP ' + ipTxt + ' ↔ НАПАРНИК ' + net.peerIp;
  text(ls, x0, 50, 11, lc, 'left');
  let y = 72;
  const put = function (s, c) { text(s, x0, y, 11, c || '#cfdcea', 'left'); y += 13; };
  put('СВОИ КАНДИДАТЫ (' + dg.loc.length + ')' + (dg.loc.length ? ':' : ': пока нет — STUN/TURN недоступны?'), '#7dfb8a');
  for (let i = 0; i < dg.loc.length && i < 4; i++) put('  → ' + netCandLine(dg.loc[i]), netCandCol(dg.loc[i]));
  if (dg.loc.length > 4) put('  … ещё ' + (dg.loc.length - 4), '#8fa6bd');
  put('КАНДИДАТЫ НАПАРНИКА (' + dg.rem.length + ')' + (dg.rem.length ? ':' : ': не пришли — брокер/SDP?'), '#7dfb8a');
  for (let i = 0; i < dg.rem.length && i < 4; i++) put('  ← ' + netCandLine(dg.rem[i]), netCandCol(dg.rem[i]));
  if (dg.rem.length > 4) put('  … ещё ' + (dg.rem.length - 4), '#8fa6bd');
  const ps = dg.pairs || [];
  put('ПАРЫ (' + ps.length + ')' + (dg.at >= 0 ? '  ·  статистика ' + Math.max(0, Math.round(game.t - dg.at)) + ' с назад' : '') + ':', '#7dfb8a');
  const ord = { succeeded: 0, 'in-progress': 1, waiting: 2, frozen: 3, failed: 4 };
  const sorted = ps.slice(0).sort(function (a, b) {
    const oa = ord[a.state] == null ? 5 : ord[a.state], ob = ord[b.state] == null ? 5 : ord[b.state];
    return oa !== ob ? oa - ob : (b.nom ? 1 : 0) - (a.nom ? 1 : 0);
  });
  if (!sorted.length) put('  пар пока нет — ждём SDP и кандидатов с обеих сторон', '#8fa6bd');
  for (let i = 0; i < sorted.length && i < 5; i++) {
    const p = sorted[i], mk = p.state === 'succeeded' ? (p.nom ? '[OK] ' : '[ok] ') :
      p.state === 'failed' ? '[!!] ' : '[..] ';
    put('  ' + mk + netDiagPairLine(p),
      p.state === 'succeeded' ? (p.nom ? '#7dfb8a' : '#b8e6c0') : p.state === 'failed' ? '#ff7a6a' : '#ffe66a');
  }
  if (sorted.length > 5) put('  … ещё ' + (sorted.length - 5), '#8fa6bd');
  const v = netDiagVerdict(), vy = Math.max(y + 8, H - 66);
  ctx.fillStyle = '#2f4761';
  ctx.fillRect(x0, vy - 7, W - x0 * 2, 2);
  const vc = (net.dc && net.dc.readyState === 'open') ? '#7dfb8a' : (net.relay ? '#ffb86a' : '#ffe66a');
  for (let i = 0; i < v.length && i < 3; i++) text(v[i], x0, vy + i * 15, 12, i === 0 ? vc : '#b8cbe0', 'left');
}
function drawNet() {
  ctx.fillStyle = 'rgba(6,12,20,0.74)';
  ctx.fillRect(0, 0, W, H);
  net.rects = [];
  text('СЕТЕВАЯ ИГРА · 2 ИГРОКА', W / 2, 20, 24, '#ffe66a', 'center');
  const ph = net.phase;
  if (ph === 'ready') {                                // подключено: выбор героя и старт
    const noMate = net.relay && !net.gotHi && !net.bot;
    const tr = net.relay ? '  ·  ЧЕРЕЗ БРОКЕР' :
      (net.lan && net.peerIp ? '  ·  LAN ' + net.lanIp + '↔' + net.peerIp : '  ·  ПРЯМОЕ');
    text(net.bot ? 'БОТ-НАПАРНИК: ' + (net.partnerName || 'БОТ') + '  ·  ГОТОВ К СТАРТУ'
      : noMate ? 'РЕЛЕЙ ЧЕРЕЗ БРОКЕР  ·  ЖДЁМ НАПАРНИКА...'
        : 'ПОДКЛЮЧЕНО!  НАПАРНИК: ' + (net.partnerName || '—') + '  ·  PING ' + net.rtt + ' МС' + tr,
      W / 2, 62, 15, noMate ? '#ffe66a' : '#7dfb8a', 'center');
    text('ТВОЙ ГЕРОЙ:  ←  ' + CHARS[charSel].name + '  →', W / 2, 96, 18, '#eaf3ff', 'center');
    for (let i = 0; i < CHARS.length; i++) {
      const ch = CHARS[i], sel = i === charSel;
      const x = W / 2 - 244 + i * 254, y0 = 124;
      net.rects.push({ x: x, y: y0, w: 234, h: 118, i: i, act: 'char' });
      ctx.fillStyle = sel ? '#22364c' : '#111a24'; ctx.fillRect(x, y0, 234, 118);
      ctx.fillStyle = sel ? '#ffe66a' : '#2f4761';
      ctx.fillRect(x, y0, 234, 4); ctx.fillRect(x, y0 + 114, 234, 4);
      ctx.fillRect(x, y0, 4, 118); ctx.fillRect(x + 230, y0, 4, 118);
      ctx.drawImage(SPR[ch.sprStand].normal, x + 12, y0 + 40);
      text(ch.name, x + 84, y0 + 14, 14, sel ? '#ffffff' : '#cfdcea', 'left');
      if (sel) text('ВЫБРАН', x + 84, y0 + 96, 11, '#ffe66a', 'left');
    }
    text('У напарника: ' + CHARS[clamp(net.cliChar | 0, 0, CHARS.length - 1)].name +
      (net.role === 'client' ? ' (хост)' : (net.bot ? ' (бот)' : '')), W / 2, 262, 13, '#9fd4ff', 'center');
    text('HP монстров и боссов +75% за второго игрока', W / 2, 284, 13, '#9fd4ff', 'center');
    if (net.relay && !net.bot)
      text(net.lan ? 'LAN НЕ ПОДНЯЛСЯ (ФАЙРВОЛ / ИЗОЛЯЦИЯ WI-FI) — ИГРА ИДЁТ ЧЕРЕЗ БРОКЕР, МЕДЛЕННО'
        : 'МЕДЛЕННО (релей через брокер) — Esc и включите LAN (L) в лобби для прямого соединения',
        W / 2, 304, 12, '#ffb86a', 'center');
    if (net.role === 'host') {
      if (Math.floor(game.t * 2) % 2 === 0) text('ПРОБЕЛ / ENTER — СТАРТ', W / 2, 326, 22, '#ffffff', 'center');
    } else text('ЖДЁМ СТАРТА ХОСТА...', W / 2, 326, 18, '#cfe0f0', 'center');
    text('D — диагностика   ·   Esc — выйти в меню', W / 2, 424, 12, '#7f95ae', 'center');
    return;
  }
  const ids = netLobbyIds();
  const stTxt = net.err ? net.err :
    (ph === 'host' ? 'ИГРА ' + net.id + ' СОЗДАНА — ЖДЁМ ВТОРОГО ИГРОКА...' :
      (ph === 'conn' ? 'ПОДКЛЮЧЕНИЕ К ИГРЕ...' :
        (net.sigOk ? 'ЛОББИ: ИГР ' + ids.length : 'ПОДКЛЮЧЕНИЕ К ЛОББИ...')));
  text(stTxt, W / 2, 62, 15, net.err ? '#ff7a6a' : '#cfe0f0', 'center');
  if (ph === 'host' || ph === 'conn') {
    text(ph === 'host' ? 'Напарник увидит игру в списке лобби и войдёт сам (без пароля)'
      : 'ЖДЁМ ОТВЕТА ХОСТА... (прямой канал не пробьётся — пойдём через брокер)', W / 2, 130, 14, '#9fb4cd', 'center');
    if (ph === 'host') {                               // вместо игрока можно взять бота
      const bx = W / 2 - 190, by = 166, bw = 380, bh = 38;
      net.rects.push({ x: bx, y: by, w: bw, h: bh, act: 'bot' });
      ctx.fillStyle = '#14283a'; ctx.fillRect(bx, by, bw, bh);
      ctx.fillStyle = '#7dfb8a';
      ctx.fillRect(bx, by, 4, bh); ctx.fillRect(bx + bw - 4, by, 4, bh);
      text('B — ВЗЯТЬ БОТА ВМЕСТО ИГРОКА', W / 2, by + 11, 15, '#eaf3ff', 'center');
      text('герой бота (← →): ' + CHARS[clamp(net.cliChar | 0, 0, CHARS.length - 1)].name,
        W / 2, 224, 13, '#9fd4ff', 'center');
    }
    drawNetLan(272);
    text('D — диагностика   ·   X — отмена', W / 2, 424, 12, '#7f95ae', 'center');
    return;
  }
  const rows = [{ act: 'create', label: '+ СОЗДАТЬ ИГРУ' }];
  for (let i = 0; i < ids.length; i++) {
    const g = net.lobby[ids[i]];
    rows.push({ act: 'join', id: g.id, label: g.name + '   ·   игра ' + g.id + '   ·   войти  →' });
  }
  net.sel = clamp(net.sel, 0, rows.length - 1);
  const y0 = 96, rh = 30;
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i], y = y0 + i * rh, sel = i === net.sel, x = 150, w = 500;
    net.rects.push({ x: x, y: y, w: w, h: rh - 6, i: i, act: r.act, id: r.id });
    ctx.fillStyle = sel ? '#22364c' : '#111a24';
    ctx.fillRect(x, y, w, rh - 6);
    ctx.fillStyle = sel ? '#ffe66a' : '#2f4761';
    ctx.fillRect(x, y, 4, rh - 6); ctx.fillRect(x + w - 4, y, 4, rh - 6);
    text(r.label, x + 16, y + 6, 14, sel ? '#ffffff' : '#cfdcea', 'left');
  }
  if (!ids.length) text('Игр пока нет — создайте свою, и напарник увидит её в списке', W / 2, y0 + rh + 8, 13, '#8fa6bd', 'center');
  drawNetLan(342);
  text('↑ ↓ — выбор  ·  ПРОБЕЛ/ENTER — создать или войти  ·  L — LAN  ·  D — диагностика  ·  Esc — назад', W / 2, 402, 13, '#9fb4cd', 'center');
  text('Соединение напрямую (WebRTC), в одной Wi-Fi — режим LAN. HP монстров и боссов +75% за 2-го игрока.', W / 2, 426, 12, '#7f95ae', 'center');
}
