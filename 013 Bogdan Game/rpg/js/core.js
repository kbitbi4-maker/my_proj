/* ===================== «РОЛЕВАЯ»: ЯДРО ДВИЖКА ===================== */
// Вид и управление — как в Diablo 3: изометрия 2:1 (ромб тайла 64x32), камера под фиксированным
// углом (не вращается), глубина — сортировка по экранной Y. Мир = сетка тайлов + объекты + спавны.
// Модели (спрайты) лежат отдельными файлами в rpg/models/: каждый файл зовёт RPGModel / RPGTile / RPGProp.
const RPG_VERSION = '1.19.3';
const TW = 64, TH = 32;                        // проекция тайла 2:1 (ширина/высота ромба)
const RPG_PIX = 2;                             // масштаб ASCII-моделей по умолчанию
const RPG_ZOOM = 0.5;                          // отдаление камеры: мир рисуется в половину пикселя
const RPG_SPR_MUL = 2;                         // герои, монстры и босс в 2 раза крупнее тайлов (стена «тоньше»)
const RPG_WALL_H = [44, 58, 72, 88, 180];      // высота стен (строки арта, ×2 px) по уровню 1..5: 88 / 116 / 144 / 176 / 360 px (×5 — городские стены в 5 ростов героя)
// ПРАВИЛО СТРОЙКИ: стены не ниже 2 ростов героя (72 px × 2 = 144 px → уровень ×3), здание не меньше 7x5 тайлов
// (по ширине 7, по глубине 5 — дома чаще вытянутые, прямоугольные, с пристройками-выступами).
// propLvl (world.js) поднимает любой hgtLvl-объект до RPG_WALL_MIN, а строители (PCottage/PBuild/builder) не дают меньше.
const RPG_WALL_MIN = 3;
const RPG_BUILD_MIN = 5;                       // мин. глубина здания (ось Y)
const RPG_BUILD_MIN_W = 7;                     // мин. ширина здания (ось X)
const RPG_ROOF_TOP = 88;                       // высота стен самого высокого уровня (для ориентиров)
function rpgKindMul(def) {
  if (!def) return 1;
  return (def.kind === 'hero' || def.kind === 'mon' || def.kind === 'boss') ? RPG_SPR_MUL : 1;
}

const RPG_MODELS = {};                         // id -> { name, kind, pal, scale, frames{anim:[rows]}, fps, spr }
const RPG_TILES = {};                          // id -> { name, walk, col, draw(g, tx, ty) }
const RPG_PROPS = {};                          // id -> { name, model, block:{w,h}|0, anim, fps }
// Реестр ПРОЦЕДУРНОГО арта (стены/крыши/колонны): id модели -> { paint(opt), art, pal, name }.
// По нему строятся варианты на другой высоте (rpgArtModel): hgt берётся из RPG_WALL_H по уровню объекта.
const RPG_ART = {};

// ---- ГИБКИЙ ФОРМАТ КАДРОВ (нормализуется один раз при регистрации/сборке) ----
// frames: { anim: [rows, rows] }           — обычный вид: кадр = массив строк;
// frames: { anim: rows }                   — один кадр без обёртки в массив;
// frames: { anim: [fn, fn] } / fn() => rows — ПРОЦЕДУРНЫЙ кадр (см. hero_warrior_hd.js): функция вызывается
// один раз, результат (строки) кладётся обратно в def.frames — дальше модель обычная.
function rpgFramesOf(v) {
  if (typeof v === 'function') v = v();
  if (!Array.isArray(v) || !v.length) return [];
  if (typeof v[0] === 'string') return [v];                    // один кадр — просто массив строк
  const out = [];
  for (let i = 0; i < v.length; i++) {
    const f = typeof v[i] === 'function' ? v[i]() : v[i];
    if (f && f.length) out.push(f);
  }
  return out;
}
function rpgNormFrames(def) {
  if (!def || !def.frames || def._frs) return;
  for (const a in def.frames) def.frames[a] = rpgFramesOf(def.frames[a]);
  def._frs = true;
}
function RPGModel(id, def) { def.id = id; rpgNormFrames(def); RPG_MODELS[id] = def; }
function RPGTile(id, def) { def.id = id; RPG_TILES[id] = def; }
function RPGProp(id, def) { def.id = id; RPG_PROPS[id] = def; }

// ---- Модель персонажа и её варианты ----
// Класс/монстр/босс ссылается на модель полем model ('warrior', 'warrior2', ...). rpgModelOf — единственная
// точка, где строка таблицы превращается в модель (с кадрами, fps, scale и множителем размера size).
function rpgModelOf(def) {
  if (!def) return null;
  const m = def.model ? RPG_MODELS[def.model] : null;
  if (m) return m;
  return def.frames ? def : null;                    // сам объект модели (RPG_MODELS[id])
}
// База семейства моделей: 'warrior2' / 'warrior_hd' -> 'warrior' (если такая модель есть)
function rpgModelBase(id) {
  const m = /^(.+?)(\d+|_[A-Za-z0-9_]+)$/.exec(String(id || ''));
  if (m && RPG_MODELS[m[1]]) return m[1];
  return id;
}
// Варианты модели для персонажа: база + все модели того же kind с id «база + цифры/суффикс»
// (hero_warrior.js -> 'warrior', hero_warrior2.js -> 'warrior2', 'warrior_hd') — выбор в редакторе персонажей.
function rpgModelVariants(baseId, kind) {
  const base = rpgModelBase(baseId);
  const out = [];
  if (base && RPG_MODELS[base]) out.push(base);
  const esc = String(base || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = base ? new RegExp('^' + esc + '(\\d+|_[A-Za-z0-9_]+)$') : null;
  for (const id in RPG_MODELS) {
    const d = RPG_MODELS[id];
    if (!re || id === base || !d) continue;
    if (kind && d.kind !== kind) continue;
    if (!re.test(id)) continue;
    out.push(id);
  }
  out.sort();
  if (base && out.indexOf(base) > 0) { out.splice(out.indexOf(base), 1); out.unshift(base); }
  return out;
}
// Паспорт модели для редактора: сетка арта, размер в мир. px (с учётом size), список анимаций
function rpgModelInfo(id) {
  const m = RPG_MODELS[id];
  if (!m) return null;
  rpgNormFrames(m);
  const s = m.spr || rpgBuildModel(id);
  let gw = 0, gh = 0;
  for (const a in m.frames) {
    const fr = m.frames[a] && m.frames[a][0];
    if (!fr) continue;
    if (fr[0] && fr[0].length > gw) gw = fr[0].length;
    if (fr.length > gh) gh = fr.length;
  }
  const k = m.size || 1;
  return { id: id, name: m.name, kind: m.kind, gridW: m.frameWidth || gw, gridH: m.frameHeight || gh, w: s.w, h: s.h, k: k,
           pw: Math.round(s.w * k), ph: Math.round(s.h * k), anims: Object.keys(s.anim) };
}

// ---- Изометрия: тайл (tx,ty) -> экранная точка его ЦЕНТРА (ромб) ----
function isoX(tx, ty) { return (tx - ty) * (TW / 2); }
function isoY(tx, ty) { return (tx + ty) * (TH / 2) + TH / 2; }
// экранная точка -> тайл (дробные координаты, целые = угол тайла)
function isoToTile(sx, sy) {
  const a = sx / (TW / 2), b = (sy - TH / 2) / (TH / 2);
  return { x: (b + a) / 2, y: (b - a) / 2 };
}
// Детерминированный «шум» по тайлу (детали травы/камней без random — карта всегда одинаковая)
function rpgHash(a, b, s) {
  const v = Math.sin(a * 127.1 + b * 311.7 + (s || 0) * 74.7) * 43758.5453;
  return v - Math.floor(v);
}

// ---- Рисование ромба тайла (общее для моделей ландшафта и редактора) ----
function isoDiamond(g, cx, cy, k) {
  const w = (TW / 2) * (k || 1), h = (TH / 2) * (k || 1);
  g.beginPath();
  g.moveTo(cx, cy - h); g.lineTo(cx + w, cy); g.lineTo(cx, cy + h); g.lineTo(cx - w, cy);
  g.closePath();
}
function isoFill(g, cx, cy, col) { isoDiamond(g, cx, cy, 1); g.fillStyle = col; g.fill(); }
// Маленький ромбик-«пятно» внутри тайла (детали травы/камней): u,v — смещение в долях тайла (-1..1)
function isoBlob(g, cx, cy, u, v, w, h, col) {
  const x = cx + u * (TW / 4), y = cy + v * (TH / 4);
  g.fillStyle = col;
  g.fillRect(Math.round(x - w / 2), Math.round(y - h / 2), Math.round(w), Math.round(h));
}

// ---- Сборка спрайтов модели: каждый кадр анимации -> canvas через общий buildSprite (common/sprite.js) ----
function rpgBuildModel(id) {
  const def = RPG_MODELS[id];
  if (!def) throw new Error('Ролевая: нет модели "' + id + '"');
  if (def.spr) return def.spr;
  rpgNormFrames(def);
  const spr = { anim: {}, w: 0, h: 0, first: '' };
  for (const a in def.frames) {
    const list = [];
    const sc = (def.scale || RPG_PIX) * rpgKindMul(def);
    for (let i = 0; i < def.frames[a].length; i++) {
      const s = buildSprite(def.frames[a][i], def.pal, sc);
      if (s.w > spr.w) spr.w = s.w;
      if (s.h > spr.h) spr.h = s.h;
      list.push(s);
    }
    spr.anim[a] = list;
    if (!spr.first) spr.first = a;
  }
  def.spr = spr;
  return spr;
}
// ---- РАКУРСЫ (4 направления): кадры вида 'idle_down' (к зрителю) / 'idle_up' (спина) / 'idle_left' / 'idle_right'.
// Направление считается по вектору в осях тайлов и переводится в экран изометрии 2:1 (x = tx-ty, y = (tx+ty)/2):
// вниз по экрану — лицом к нам, вверх — спиной, влево/вправо — боком.
function rpgDirOfVec(dx, dy) {
  const sx = (dx || 0) - (dy || 0), sy = ((dx || 0) + (dy || 0)) * 0.5;
  if (Math.abs(sy) >= Math.abs(sx)) return sy >= 0 ? 'down' : 'up';
  return sx < 0 ? 'left' : 'right';
}
// Есть ли у модели кадры ракурсов (hero_warrior_hd.js -> idle_down/up/left/right)
function rpgModelHasDirs(m) {
  if (!m || !m.frames) return false;
  for (const a in m.frames) if (/_(down|up|left|right)$/.test(a)) return true;
  return false;
}
// Текущий кадр анимации сущности (anim: 'idle'|'walk'|'attack'..., t — время, dir — ракурс 'down'|'up'|'left'|'right').
// def может быть и строкой таблицы (класс/монстр/босс), и самой моделью — берём модель через rpgModelOf.
// Кадр ракурса: '<anim>_<dir>' -> 'idle_<dir>' -> без ракурса; модель без ракурсов рисуется как раньше.
function rpgFrame(def, anim, t, dir) {
  const m = rpgModelOf(def) || def;
  const spr = m.spr || rpgBuildModel(m.id);
  const d = dir || (rpgModelHasDirs(m) ? 'down' : '');        // без ракурса — лицом к зрителю
  const list = (d && (spr.anim[anim + '_' + d] || spr.anim['idle_' + d])) ||
    spr.anim[anim] || spr.anim.idle || spr.anim[spr.first];
  const fps = (m.fps && m.fps[anim]) || 6;
  const n = list.length;
  return list[((Math.floor(t * fps) % n) + n) % n];
}
// Отражать ли кадр ракурса: нужный ракурс у модели есть — рисуем как есть (без зеркала);
// есть только противоположный бок (например лишь _left) — отражаем; у моделей без ракурсов — прежний flip.
function rpgDirFlip(m, anim, dir, flip) {
  if (!dir || !m || !m.frames) return flip;
  const has = function (k) { return !!(m.spr ? m.spr.anim[k] : m.frames[k]); };
  if (has(anim + '_' + dir) || has('idle_' + dir)) return false;
  const opp = dir === 'left' ? 'right' : dir === 'right' ? 'left' : '';
  if (opp && (has(anim + '_' + opp) || has('idle_' + opp))) return true;
  return flip;
}

// ---- РАЗМЕРЫ: всё, что зависит от роста персонажа (полосы HP, кольца, клик, камера, окклюзия, хитбокс) ----
// Единый источник правды — фактический спрайт модели × множитель «РАЗМЕР» (size) из редактора персонажей.
const RPG_HIT_REF = 0.35;                      // радиус попадания эталонного героя (64x72 px), тайлы
const RPG_HIT_GM = 67.9;                       // sqrt(64 * 72) — средний размер эталона, px
function rpgSizeK(def) { const m = rpgModelOf(def); return (m && m.size) || 1; }
// Габариты модели (самый большой кадр) в мир. px с учётом размера — рамки превью, хитбоксы, полосы HP
function rpgSprBox(def) {
  const m = rpgModelOf(def);
  if (!m) return { w: 0, h: 0, k: 1 };
  const s = m.spr || rpgBuildModel(m.id), k = m.size || 1;
  return { w: s.w * k, h: s.h * k, k: k };
}
// Высота над опорной точкой для цифр урона/фонтанчиков (эталон: герой 72 px -> 52)
function rpgHeadPx(def) { const b = rpgSprBox(def); return b.h ? Math.round(b.h * 0.72) : 52; }
// Радиус ПОПАДАНИЯ (тайлы): от фактического размера спрайта. Крупный монстр/босс легче ловится
// ударом, снарядом, площадью и наводкой; def.body — множитель «ТЕЛО (×)» из редактора персонажей.
function rpgHitR(def) {
  const m = rpgModelOf(def);
  if (!m) return RPG_HIT_REF;
  const b = rpgSprBox(m), gm = Math.sqrt(b.w * b.h) || RPG_HIT_GM;
  return RPG_HIT_REF * ((def && def.body) || 1) * gm / RPG_HIT_GM;
}
// Радиус ТЕЛА для проходимости (движение): чуть больше у крупных, но не больше 0.5 тайла —
// иначе монстр застревает в 1-тайловых щелях и дверях.
function rpgBodyR(def, base) {
  const m = rpgModelOf(def);
  const b0 = base || ((m && m.kind === 'boss') ? 0.5 : (m && m.kind === 'hero' ? 0.3 : 0.32));
  if (!m) return b0;
  const b = rpgSprBox(m), gm = Math.sqrt(b.w * b.h) || RPG_HIT_GM;
  return clamp(b0 * ((def && def.body) || 1) * gm / RPG_HIT_GM, 0.2, 0.5);
}

// ---- Звуки «Ролевой» поверх общего AudioCore (common/audio.js) ----
const rsfx = {
  ui:      function () { AudioCore.tone(520, 0.06, 'square', 0.03, 640); },
  swing:   function () { AudioCore.noise(0.07, 0.035, 900); AudioCore.tone(260, 0.06, 'sawtooth', 0.025, 140); },
  hit:     function () { AudioCore.tone(170, 0.09, 'square', 0.05, 90); AudioCore.noise(0.05, 0.03, 700); },
  arrow:   function () { AudioCore.tone(700, 0.07, 'square', 0.03, 380); },
  fire:    function () { AudioCore.tone(220, 0.2, 'sawtooth', 0.05, 70); AudioCore.noise(0.2, 0.04, 500); },
  magic:   function () { AudioCore.tone(880, 0.14, 'triangle', 0.04, 1320); },
  frost:   function () { AudioCore.tone(1200, 0.16, 'triangle', 0.035, 500); AudioCore.noise(0.12, 0.025, 2600); },
  heal:    function () { AudioCore.tone(660, 0.16, 'triangle', 0.04, 990); AudioCore.tone(990, 0.18, 'triangle', 0.03, 1320); },
  hurt:    function () { AudioCore.tone(190, 0.18, 'square', 0.055, 80); },
  die:     function () { AudioCore.tone(120, 0.3, 'sawtooth', 0.05, 50); AudioCore.noise(0.2, 0.04, 400); },
  levelup: function () { AudioCore.tone(520, 0.1, 'triangle', 0.05, 780); AudioCore.tone(780, 0.14, 'triangle', 0.05, 1040); AudioCore.tone(1040, 0.2, 'triangle', 0.05, 1560); },
  craft:   function () { AudioCore.tone(320, 0.1, 'square', 0.04, 180); AudioCore.noise(0.08, 0.03, 1600); AudioCore.tone(640, 0.14, 'triangle', 0.04, 960); },
  coin:    function () { AudioCore.tone(1040, 0.06, 'square', 0.025, 1320); },
  quest:   function () { AudioCore.tone(440, 0.1, 'triangle', 0.045, 660); AudioCore.tone(660, 0.18, 'triangle', 0.045, 880); },
  boss:    function () { AudioCore.tone(80, 0.7, 'sawtooth', 0.07, 40); AudioCore.noise(0.5, 0.05, 300); },
  alert:   function () { AudioCore.tone(700, 0.05, 'square', 0.03, 520); AudioCore.tone(700, 0.05, 'square', 0.025, 520); }
};

// ---- БАЗОВЫЕ ЭЛЕМЕНТЫ ИНТЕРФЕЙСА «РОЛЕВОЙ» (общие для офлайн-игры и dev-редакторов MMO-клиента) ----
// Кнопки рисуются в экранных 800x450 и складываются в rg.btns (хозяин состояния — игра или dev-режим MMO);
// курсор мыши — rg.mouse, часы анимаций — rg.t. Клик ищет кнопку в rg.btns и зовёт uiAct({act, data}).
function uiBtn(x, y, w, h, label, act, data, opts) {
  opts = opts || {};
  const m = rg.mouse;
  const hov = !opts.dis && m.x >= x && m.x <= x + w && m.y >= y && m.y <= y + h;
  ctx.fillStyle = opts.dis ? 'rgba(18,24,32,0.9)' : (hov ? '#2a3d52' : (opts.sel ? '#31465e' : '#16222f'));
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = opts.dis ? '#2a3038' : (hov ? '#ffe66a' : (opts.sel ? '#ffd24a' : '#3a4e63'));
  ctx.lineWidth = 2;
  ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);
  text(label, x + w / 2, y + Math.round((h - (opts.size || 11)) / 2) - 1, opts.size || 11,
    opts.dis ? '#55606c' : (hov ? '#ffe66a' : '#dfe9f2'), 'center', false);
  rg.btns.push({ x: x, y: y, w: w, h: h, act: act, data: data });
  return hov;
}
function panelBox(x, y, w, h, title) {
  ctx.fillStyle = 'rgba(8,12,18,0.94)';
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = '#3a4e63';
  ctx.lineWidth = 3;
  ctx.strokeRect(x + 1.5, y + 1.5, w - 3, h - 3);
  if (title) {
    ctx.fillStyle = 'rgba(35,48,63,0.92)';
    ctx.fillRect(x + 3, y + 3, w - 6, 22);
    text(title, x + w / 2, y + 7, 12, '#ffe66a', 'center', false);
  }
}
// Клик-зона без отрисовки (карточки, строки списков)
function uiHot(x, y, w, h, act, data) { rg.btns.push({ x: x, y: y, w: w, h: h, act: act, data: data }); }
function drawBackdrop(a) {
  ctx.fillStyle = 'rgba(4,7,10,' + (a === undefined ? 0.72 : a) + ')';
  ctx.fillRect(0, 0, RW, RH);
}
function drawEmbers() {
  for (let i = 0; i < 70; i++) {
    const x = Math.floor(rpgHash(i, 1, 5) * RW), y = Math.floor((rpgHash(i, 2, 6) * RH + rg.t * (10 + (i % 5) * 6)) % RH);
    ctx.fillStyle = i % 4 ? '#131e29' : '#2a1a16';
    ctx.fillRect(x, y, 2, 2);
  }
}
