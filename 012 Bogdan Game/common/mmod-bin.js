/* ===================== MMO-ПРОТОКОЛ: БИНАРНЫЕ ПАКЕТЫ (common/mmod-bin.js) ===================== */
// Сетевой протокол ММО (этап 2, раздел 6 MMO_PLAN.md): WebSocket binary-фреймы, little-endian,
// varint (LEB128) для id/дельт, позиция — uint16 в 1/4 тайла (до 16 383 тайлов), id сущности — uint16,
// hp/проценты — uint8 (0..100), ракурс — 0..3, прицел — 0..254 шагов круга (255 = авто-цель).
// Запись идёт в ОДИН общий буфер mmW (pack-функции не аллоцируют, возвращают вид на буфер —
// годен до следующего pack; длина пакета = mmW.i), чтение — через состояние mmR (mmR0 → mmRU8/mmRV…).
// Файл — обычный <script src> (общая глобальная область), для Node отдаёт module.exports.
const MMOD_PROTO = 1;
// Версия шарда/клиента (один файл у обоих): шард шлёт её в приветствии 0x17 при входе, клиент показывает
// предупреждение, если шард старее (например, на порту остался процесс со старым кодом — боя не будет).
const MMOD_VER = '0.5.3';
const MM = {
  INPUT: 0x01, ACT: 0x05,                                        // клиент -> сервер
  SELF: 0x10, DELTA: 0x11, SPAWN: 0x12, DESPAWN: 0x13, EVENT: 0x14,
  CHUNK: 0x15, STATS: 0x16, CHAT: 0x17, SQUAD: 0x18, MODELS: 0x19  // сервер -> клиент
};
const MM_POS_K = 4;                              // квант позиции: 1/4 тайла
const MM_POS_MAX = 65535 / MM_POS_K;             // предел координаты в тайлах (~16 383)
const MM_D_HP = 0x01;                            // флаг записи дельты: есть hp (uint8, %)
const MM_D_INST = 0x80;                          // флаг записи дельты: позиция — int8-сдвиг от прошлой (lx/ly)
// C→S 0x05: вид действия (slot — номер слота/рецепта/характеристики, id — цель/вид умения)
const MM_ACT = {
  CAST: 1,                                       // умение: slot 0 basic / 1 Q / 2 E / 3 R, id — цель (0 = по прицелу/ближайший)
  TARGET: 2,                                     // захват цели: id сущности (0 — снять)
  USE: 3,                                        // действие F (костёр — отдых, кузница, сундук)
  CRAFT: 4,                                      // крафт: slot — номер рецепта в RECIPES
  STAT: 5,                                       // очко характеристики: slot — номер в RPG_STATS (str/dex/int/vit)
  ABIL: 6                                        // выбор умения: slot 0 — выучить / 1 — усилить, id — номер в пуле класса + 1
};
// S→C 0x14: события боя и мира (id — сущность/номер, val — величина)
const MM_EV = {
  HIT: 1,                                        // удар по монстру: id монстра, val — урон
  KILL: 2,                                       // монстр убит: id монстра
  HURT: 3,                                       // урон герою: id героя, val — урон
  DOWN: 4,                                       // герой пал: id героя
  UP: 5,                                         // герой встал: id героя
  LVL: 6,                                        // новый уровень: id героя, val — уровень
  CAST: 7,                                       // применение умения: id сущности, val — слот 0..3
  HEAL: 8,                                       // лечение: id героя, val — сколько HP
  CRAFT: 9,                                      // рецепт создан: id — номер рецепта
  NOMANA: 10,                                    // отказ умения: id — причина (0 нет слота/1 КД/2 мана), val — слот
  REST: 11,                                      // отдых у костра: здоровье и мана полные
  QUEST: 12,                                     // квест выполнен: id — номер квеста
  CHEST: 13,                                     // сундук: id 1 — открыт (val — золото), id 0 — пуст/нечего
  FORGE: 14                                      // рядом кузница — открыть панель крафта
};
// S→C 0x16: вид пакета статов и теги записей (k — тег, v — значение)
const MM_ST_KIND = { HERO: 1, LOOT: 2, QUEST: 3 };
const MM_ST = {
  LVL: 1, XP: 2, XPN: 3, HP: 4, MP: 5, MHP: 6, MMP: 7, STR: 8, DEX: 9, INT: 10, VIT: 11, PTS: 12, ABIL: 13,
  SQ: 14, SE: 15, SR: 16,                         // умения слотов Q/E/R: (номер в пуле класса + 1) << 4 | ранг (0 — пусто)
  GW: 17, GA: 18,                                 // экипировка: оружие/броня — номер в ITEMS + 1 (0 — нет)
  DEAD: 19, DOWN: 20                              // пал (0/1), секунд до возврата
};
function mmCl(v, a, b) { return v < a ? a : v > b ? b : v; }

// ---- UTF-8 без аллокаций (текст чата, RLE-строка чанка) ----
function mmUtf8Len(s) {
  let n = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c < 128) n++;
    else if (c < 2048) n += 2;
    else if (c >= 0xD800 && c < 0xDC00 && i + 1 < s.length) { i++; n += 4; }
    else n += 3;
  }
  return n;
}
function mmUtf8Put(s, b, o) {
  const o0 = o;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c < 0x80) { b[o++] = c; continue; }
    if (c < 0x800) { b[o++] = 0xC0 | (c >> 6); b[o++] = 0x80 | (c & 63); continue; }
    if (c >= 0xD800 && c < 0xDC00 && i + 1 < s.length) {
      const cp = 0x10000 + ((c - 0xD800) << 10) + (s.charCodeAt(++i) - 0xDC00);
      b[o++] = 0xF0 | (cp >> 18); b[o++] = 0x80 | ((cp >> 12) & 63);
      b[o++] = 0x80 | ((cp >> 6) & 63); b[o++] = 0x80 | (cp & 63);
      continue;
    }
    b[o++] = 0xE0 | (c >> 12); b[o++] = 0x80 | ((c >> 6) & 63); b[o++] = 0x80 | (c & 63);
  }
  return o - o0;
}
function mmUtf8Get(b, o, n) {
  let s = '', e = o + n;
  while (o < e) {
    const c = b[o++];
    if (c < 0x80) { s += String.fromCharCode(c); continue; }
    if (c < 0xE0) { s += String.fromCharCode(((c & 31) << 6) | (b[o++] & 63)); continue; }
    if (c < 0xF0) { s += String.fromCharCode(((c & 15) << 12) | ((b[o++] & 63) << 6) | (b[o++] & 63)); continue; }
    const cp = ((c & 7) << 18) | ((b[o++] & 63) << 12) | ((b[o++] & 63) << 6) | (b[o++] & 63);
    s += String.fromCharCode(0xD800 + ((cp - 0x10000) >> 10), 0xDC00 + ((cp - 0x10000) & 1023));
  }
  return s;
}

// ---- общий буфер записи ----
const mmW = { b: new Uint8Array(4096), i: 0 };
function mmWNeed(n) {
  if (mmW.i + n <= mmW.b.length) return;
  let cap = mmW.b.length;
  while (cap < mmW.i + n) cap *= 2;
  const nb = new Uint8Array(cap);
  nb.set(mmW.b.subarray(0, mmW.i));
  mmW.b = nb;
}
function mmWReset(code) { mmW.i = 0; mmWU8(code); }
function mmWU8(v) { mmWNeed(1); mmW.b[mmW.i++] = v & 255; }
function mmWI8(v) { mmWU8(v & 255); }
function mmWU16(v) { mmWNeed(2); mmW.b[mmW.i++] = v & 255; mmW.b[mmW.i++] = (v >> 8) & 255; }
function mmWV(v) {                                              // varint (LEB128, до 32 бит)
  v = v >>> 0; mmWNeed(5);
  while (v >= 128) { mmW.b[mmW.i++] = (v & 127) | 128; v >>>= 7; }
  mmW.b[mmW.i++] = v;
}
function mmWPos(x) { mmWU16(mmPosEnc(x)); }
function mmWStr(s) {
  s = s == null ? '' : String(s);
  const n = mmUtf8Len(s);
  mmWV(n); mmWNeed(n);
  mmW.i += mmUtf8Put(s, mmW.b, mmW.i);
}
function mmWOut() { return mmW.b.subarray(0, mmW.i); }

// ---- чтение из буфера ----
const mmR = { b: null, i: 0 };
function mmR0(buf, off) { mmR.b = buf; mmR.i = off | 0; return mmR; }
function mmRU8() { return mmR.b[mmR.i++]; }
function mmRI8() { const v = mmR.b[mmR.i++]; return v > 127 ? v - 256 : v; }
function mmRU16() { const b = mmR.b, i = mmR.i; mmR.i = i + 2; return b[i] | (b[i + 1] << 8); }
function mmRV() {
  let v = 0, s = 0, c;
  do { c = mmR.b[mmR.i++]; v |= (c & 127) << s; s += 7; } while (c & 128);
  return v >>> 0;
}
function mmRPos() { return mmPosDec(mmRU16()); }
function mmRStr() { const n = mmRV(); const s = mmUtf8Get(mmR.b, mmR.i, n); mmR.i += n; return s; }

// ---- величины протокола ----
function mmPosEnc(x) { const v = Math.round((x || 0) * MM_POS_K); return v < 0 ? 0 : (v > 65535 ? 65535 : v); }
function mmPosDec(v) { return v / MM_POS_K; }
function mmAngEnc(ang) {                                        // радианы -> 0..254; null/NaN = авто-цель (255)
  if (ang == null || ang !== ang) return 255;
  let a = ang / (2 * Math.PI); a -= Math.floor(a);
  const v = Math.round(a * 255);
  return v > 254 ? 254 : v;
}
function mmAngDec(v) { return v >= 255 ? null : (v / 255) * 2 * Math.PI; }
function mmHpPct(hp, max) { return max > 0 ? mmCl(Math.round(hp * 100 / max), 0, 100) : 0; }
function mmHpNib(pct) { return mmCl(Math.round(pct * 15 / 100), 0, 15); } // hp×4 бит для строя отряда (0..15)

/* ---------- C→S 0x01: ввод (маска клавиш, прицел, задержка обзора, seq) — 6 Б ---------- */
// flags (он же lag) — оценка задержки обзора клиента в 1/100 с: RTT + задержка интерполяции чужих сущностей.
// По ней шард перематывает позиции монстров при проверке попадания (лаг-компенсация удара героя, 0 — без неё).
function mmInputPack(mask, aim, flags, seq) {
  mmWReset(MM.INPUT); mmWU8(mask); mmWU8(mmAngEnc(aim)); mmWU8(flags | 0); mmWU16(seq & 65535);
  return mmWOut();
}
function mmInputUnpack(buf, out) {
  if (!buf || buf[0] !== MM.INPUT) return null;
  out = out || {};
  mmR0(buf, 1);
  out.type = buf[0]; out.mask = mmRU8(); out.aim = mmRU8(); out.aimAng = mmAngDec(out.aim);
  out.flags = mmRU8(); out.seq = mmRU16();
  return out;
}

/* ---------- C→S 0x05: действие (вид, слот, id) — 4..6 Б ---------- */
// kind: 1 умение, 2 захват цели, 3 взять/действие (F), 4 крафт, 5 характеристика, 6 выбор умения
function mmActPack(kind, slot, id) {
  mmWReset(MM.ACT); mmWU8(kind); mmWU8(slot | 0); mmWV(id | 0);
  return mmWOut();
}
function mmActUnpack(buf, out) {
  if (!buf || buf[0] !== MM.ACT) return null;
  out = out || {};
  mmR0(buf, 1);
  out.type = buf[0]; out.kind = mmRU8(); out.slot = mmRU8(); out.id = mmRV();
  return out;
}

/* ---------- S→C 0x10: подтверждение своего героя (seq, x, y, hp%, ресурс%, ракурс, состояние) — 10 Б ---------- */
function mmSelfPack(seq, x, y, hp, res, dir, st) {
  mmWReset(MM.SELF); mmWU8(seq & 255); mmWPos(x); mmWPos(y);
  mmWU8(hp | 0); mmWU8(res | 0); mmWU8(dir | 0); mmWU8(st | 0);
  return mmWOut();
}
function mmSelfUnpack(buf, out) {
  if (!buf || buf[0] !== MM.SELF) return null;
  out = out || {};
  mmR0(buf, 1);
  out.type = buf[0]; out.seq = mmRU8(); out.x = mmRPos(); out.y = mmRPos();
  out.hp = mmRU8(); out.res = mmRU8(); out.dir = mmRU8(); out.st = mmRU8();
  return out;
}

/* ---------- S→C 0x11: пачка дельт сущностей — id(2) + флаги/ракурс(1) + позиция + [hp(1)] ---------- */
// Запись list[i]: {id, x, y, dir, hp? (0..100, нет поля = не шлём), inst?, lx?, ly?}
// inst — позиция int8-сдвигом от прошлой (lx, ly): запись 5..6 Б вместо 7..8 Б.
function mmDeltaPack(list, n) {
  if (n == null) n = list.length;
  mmWReset(MM.DELTA); mmWV(n);
  for (let i = 0; i < n; i++) {
    const e = list[i];
    const hasHp = e.hp != null && e.hp >= 0;
    mmWU16(e.id & 65535);
    let fl = (((e.dir | 0) & 3) << 4) | (hasHp ? MM_D_HP : 0);
    let dx = 0, dy = 0, inst = false;
    if (e.inst) {
      dx = Math.round((e.x - e.lx) * MM_POS_K); dy = Math.round((e.y - e.ly) * MM_POS_K);
      if (dx >= -128 && dx <= 127 && dy >= -128 && dy <= 127) { inst = true; fl |= MM_D_INST; }
    }
    mmWU8(fl);
    if (inst) { mmWI8(dx); mmWI8(dy); } else { mmWPos(e.x); mmWPos(e.y); }
    if (hasHp) mmWU8(mmCl(e.hp | 0, 0, 100));
  }
  return mmWOut();
}
// prev — прошлые позиции по id (объект id -> {x, y}) для восстановления inst-записей
function mmDeltaUnpack(buf, out, prev) {
  if (!buf || buf[0] !== MM.DELTA) return null;
  out = out || {};
  mmR0(buf, 1);
  out.type = buf[0];
  const n = mmRV();
  out.n = n;
  const list = out.list || (out.list = []);
  list.length = n;
  for (let i = 0; i < n; i++) {
    const e = list[i] || (list[i] = {});
    const id = mmRU16();
    e.id = id;
    const fl = mmRU8();
    e.dir = (fl >> 4) & 3;
    if (fl & MM_D_INST) {
      const dx = mmRI8() / MM_POS_K, dy = mmRI8() / MM_POS_K, p = prev && prev[id];
      e.inst = 1; e.dx = dx; e.dy = dy;
      e.x = p ? p.x + dx : dx; e.y = p ? p.y + dy : dy;
    } else {
      e.inst = 0; e.x = mmRPos(); e.y = mmRPos();
    }
    e.hp = (fl & MM_D_HP) ? mmRU8() : -1;
  }
  return out;
}

/* ---------- S→C 0x12: спавн сущности (id, тип, флаги, x, y, hp%) — 10 Б ---------- */
function mmSpawnPack(id, type, x, y, hp, flags) {
  mmWReset(MM.SPAWN); mmWU16(id & 65535); mmWU8(type | 0); mmWU8(flags | 0);
  mmWPos(x); mmWPos(y); mmWU8(mmCl(hp | 0, 0, 100));
  return mmWOut();
}
function mmSpawnUnpack(buf, out) {
  if (!buf || buf[0] !== MM.SPAWN) return null;
  out = out || {};
  mmR0(buf, 1);
  out.type = buf[0]; out.id = mmRU16(); out.mtype = mmRU8(); out.flags = mmRU8();
  out.x = mmRPos(); out.y = mmRPos(); out.hp = mmRU8();
  return out;
}

/* ---------- S→C 0x13: деспавн (varint id) — 2 Б ---------- */
function mmDespawnPack(id) { mmWReset(MM.DESPAWN); mmWV(id | 0); return mmWOut(); }
function mmDespawnUnpack(buf, out) {
  if (!buf || buf[0] !== MM.DESPAWN) return null;
  out = out || {};
  mmR0(buf, 1);
  out.type = buf[0]; out.id = mmRV();
  return out;
}

/* ---------- S→C 0x14: событие боя/эффект (вид, id, значение) — 6 Б ---------- */
function mmEventPack(kind, id, val) {
  mmWReset(MM.EVENT); mmWU8(kind | 0); mmWU16(id & 65535); mmWU16(val & 65535);
  return mmWOut();
}
function mmEventUnpack(buf, out) {
  if (!buf || buf[0] !== MM.EVENT) return null;
  out = out || {};
  mmR0(buf, 1);
  out.type = buf[0]; out.kind = mmRU8(); out.id = mmRU16(); out.val = mmRU16();
  return out;
}

/* ---------- S→C 0x15: чанк статики 32×32 (RLE тайлов + объекты) ---------- */
// RLE — та же строка легенды, что в JSON v3 (mapRunEnc/mapRunDec); объекты — [k, x, y, h?, lay?, f?]
// (как в v3): индекс вида объекта (varint) + локальные x,y (0..31) + флаги(1) + [h(1)]. ~0,3–0,6 КБ/чанк.
const mmPIdx = { ids: null, map: null };                        // кэш «вид объекта -> индекс» (пересобирается при смене таблицы)
function mmPropIdx(propIds) {
  if (mmPIdx.ids === propIds && mmPIdx.map) return mmPIdx.map;
  const m = {};
  (propIds || []).forEach(function (k, i) { m[k] = i; });
  mmPIdx.ids = propIds; mmPIdx.map = m;
  return m;
}
function mmChunkPack(cx, cy, rle, objs, propIds) {
  const pm = mmPropIdx(propIds);
  mmWReset(MM.CHUNK);
  mmWU16(cx & 65535); mmWU16(cy & 65535);
  mmWStr(rle || '');
  const list = objs || [], n = list.length, bx = (cx | 0) * 32, by = (cy | 0) * 32;
  mmWV(n);
  for (let i = 0; i < n; i++) {
    const o = list[i], arr = Array.isArray(o);
    const k = arr ? o[0] : o.k, x = arr ? o[1] : o.x, y = arr ? o[2] : o.y;
    const h = arr ? o[3] : o.h, lay = arr ? o[4] : o.lay, f = arr ? o[5] : o.f;
    const hasH = (h && h > 1), l = (lay && lay !== 2) ? lay : 0, ff = f ? 1 : 0;
    mmWV(pm[k] || 0);
    mmWU8(mmCl(Math.round(x - bx), 0, 255)); mmWU8(mmCl(Math.round(y - by), 0, 255));
    mmWU8((hasH ? 1 : 0) | ((l & 3) << 1) | (ff << 3));
    if (hasH) mmWU8(mmCl(h | 0, 1, 5));
  }
  return mmWOut();
}
function mmChunkUnpack(buf, out, propIds) {
  if (!buf || buf[0] !== MM.CHUNK) return null;
  out = out || {};
  mmR0(buf, 1);
  out.type = buf[0]; out.cx = mmRU16(); out.cy = mmRU16();
  out.rle = mmRStr();
  const n = mmRV(), bx = out.cx * 32, by = out.cy * 32;
  const list = out.objs || (out.objs = []);
  list.length = 0;
  for (let i = 0; i < n; i++) {
    const k = (propIds || [])[mmRV()] || '', x = bx + mmRU8(), y = by + mmRU8();
    const fl = mmRU8(), hh = (fl & 1) ? mmRU8() : 0, ll = (fl >> 1) & 3, ff = (fl >> 3) & 1;
    const o = [k, x, y];
    if (hh || ll || ff) { o.push(hh, ll); if (ff) o.push(1); }
    list.push(o);
  }
  out.n = list.length;
  return out;
}

/* ---------- S→C 0x16: дельта статов/инвентаря/квестов (вид, записи [тег, значение]) ---------- */
// kind: 1 герой (статы/опыт/золото), 2 инвентарь/добыча, 3 квесты
function mmStatsPack(kind, recs, n) {
  if (n == null) n = recs.length;
  mmWReset(MM.STATS); mmWU8(kind | 0); mmWV(n);
  for (let i = 0; i < n; i++) { mmWV(recs[i].k | 0); mmWV(recs[i].v | 0); }
  return mmWOut();
}
function mmStatsUnpack(buf, out) {
  if (!buf || buf[0] !== MM.STATS) return null;
  out = out || {};
  mmR0(buf, 1);
  out.type = buf[0]; out.kind = mmRU8();
  const n = mmRV(), list = out.recs || (out.recs = []);
  list.length = n;
  for (let i = 0; i < n; i++) {
    const r = list[i] || (list[i] = {});
    r.k = mmRV(); r.v = mmRV();
  }
  out.n = n;
  return out;
}

/* ---------- S→C 0x17: чат/рынок/система/отряд (вид, a, b, текст) ---------- */
// kind: 1 чат, 2 рынок, 3 система, 4 отряд; a/b — id отправителя/канал/цена/лот (по виду сообщения)
function mmChatPack(kind, a, b, text) {
  mmWReset(MM.CHAT); mmWU8(kind | 0); mmWV(a | 0); mmWV(b | 0); mmWStr(text || '');
  return mmWOut();
}
function mmChatUnpack(buf, out) {
  if (!buf || buf[0] !== MM.CHAT) return null;
  out = out || {};
  mmR0(buf, 1);
  out.type = buf[0]; out.kind = mmRU8(); out.a = mmRV(); out.b = mmRV(); out.text = mmRStr();
  return out;
}

/* ---------- S→C 0x18: отряд (строй) — origin x,y, направление, тип, число, живые (4 Б), hp×4 бит ---------- */
// alive — битмаска живых по слотам (uint32, бит i = слот i), hp — массив «процентов / 15» (0..15)
function mmSquadPack(x, y, dir, type, n, alive, hp) {
  mmWReset(MM.SQUAD);
  mmWPos(x); mmWPos(y); mmWU8(dir & 15); mmWU8(type | 0); mmWU8(n & 63);
  mmWU16(alive & 65535); mmWU16((alive >>> 16) & 65535);
  const nb = (n + 1) >> 1;
  mmWNeed(nb);
  for (let i = 0; i < nb; i++) {
    const a = (hp[i * 2] | 0) & 15, b = (i * 2 + 1 < n ? (hp[i * 2 + 1] | 0) & 15 : 0);
    mmW.b[mmW.i++] = a | (b << 4);
  }
  return mmWOut();
}
function mmSquadUnpack(buf, out) {
  if (!buf || buf[0] !== MM.SQUAD) return null;
  out = out || {};
  mmR0(buf, 1);
  out.type = buf[0]; out.x = mmRPos(); out.y = mmRPos();
  out.dir = mmRU8(); out.mtype = mmRU8(); out.n = mmRU8();
  out.alive = mmRU16() | (mmRU16() << 16);
  const n = out.n, hp = out.hp || (out.hp = []);
  hp.length = n;
  for (let i = 0; i < n; i += 2) {
    const v = mmRU8();
    hp[i] = v & 15;
    if (i + 1 < n) hp[i + 1] = (v >> 4) & 15;
  }
  return out;
}

/* ---------- S→C 0x19: таблица моделей и размеров (dev-режим шарда) ---------- */
// Записи: kind (0 герой / 1 монстр), ix (номер вида: clsIndex героя или MON_ORDER монстра), model (id модели),
// size (×100) и body (×100). Клиент применяет таблицу к таблицам «Ролевой» (tuneSetVal) — смена модели без перезахода.
function mmModelsPack(list, n) {
  if (n == null) n = list.length;
  mmWReset(MM.MODELS); mmWV(n);
  for (let i = 0; i < n; i++) {
    const e = list[i];
    mmWU8(e.kind | 0); mmWU8(e.ix | 0); mmWStr(e.model || '');
    mmWU16(mmCl(Math.round((e.size || 1) * 100), 0, 65535));
    mmWU16(mmCl(Math.round((e.body || 1) * 100), 0, 65535));
  }
  return mmWOut();
}
function mmModelsUnpack(buf, out) {
  if (!buf || buf[0] !== MM.MODELS) return null;
  out = out || {};
  mmR0(buf, 1);
  out.type = buf[0];
  const n = mmRV(), list = out.list || (out.list = []);
  list.length = n;
  for (let i = 0; i < n; i++) {
    const e = list[i] || (list[i] = {});
    e.kind = mmRU8(); e.ix = mmRU8(); e.model = mmRStr();
    e.size = mmRU16() / 100; e.body = mmRU16() / 100;
  }
  out.n = n;
  return out;
}

// ---- Node (сервер/тесты): те же функции через require ----
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    MMOD_PROTO: MMOD_PROTO, MMOD_VER: MMOD_VER, MM: MM, MM_ACT: MM_ACT, MM_EV: MM_EV, MM_ST: MM_ST, MM_ST_KIND: MM_ST_KIND,
    MM_POS_K: MM_POS_K, MM_POS_MAX: MM_POS_MAX, MM_D_HP: MM_D_HP, MM_D_INST: MM_D_INST,
    mmW: mmW, mmR: mmR, mmWOut: mmWOut, mmPropIdx: mmPropIdx,
    mmPosEnc: mmPosEnc, mmPosDec: mmPosDec, mmAngEnc: mmAngEnc, mmAngDec: mmAngDec, mmHpPct: mmHpPct, mmHpNib: mmHpNib,
    mmInputPack: mmInputPack, mmInputUnpack: mmInputUnpack, mmActPack: mmActPack, mmActUnpack: mmActUnpack,
    mmSelfPack: mmSelfPack, mmSelfUnpack: mmSelfUnpack, mmDeltaPack: mmDeltaPack, mmDeltaUnpack: mmDeltaUnpack,
    mmSpawnPack: mmSpawnPack, mmSpawnUnpack: mmSpawnUnpack, mmDespawnPack: mmDespawnPack, mmDespawnUnpack: mmDespawnUnpack,
    mmEventPack: mmEventPack, mmEventUnpack: mmEventUnpack, mmChunkPack: mmChunkPack, mmChunkUnpack: mmChunkUnpack,
    mmStatsPack: mmStatsPack, mmStatsUnpack: mmStatsUnpack, mmChatPack: mmChatPack, mmChatUnpack: mmChatUnpack,
    mmSquadPack: mmSquadPack, mmSquadUnpack: mmSquadUnpack,
    mmModelsPack: mmModelsPack, mmModelsUnpack: mmModelsUnpack
  };
}
