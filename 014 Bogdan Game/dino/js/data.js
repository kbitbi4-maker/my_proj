/* ============ ТАБЛИЦЫ: ВРАГИ, БАЛАНС, ГЕРОИ, ПЕРКИ ============ */

/* ===================== ТИПЫ ВРАГОВ ===================== */
// spiky — на такого нельзя прыгать сверху (топтание ранит игрока)
// charge — телеграфируемый рывок: {range, tele, dur, speed, cd}
// desc — краткое описание для меню «БИОМЫ» (пауза → БИОМЫ)
const ENEMY_TYPES = {
  slime:    { name: 'Слизень',        spr: SPR.slime,    hp: 16, dmg: 7,  speed: 58,  heal: 5,  ai: 'ground', color: '#66d97c',
              desc: 'Медленный слизень: ползёт к дино и бьёт вплотную.' },
  hedgehog: { name: 'Ёжик',           spr: SPR.hedgehog, hp: 24, dmg: 8,  speed: 104, heal: 6,  ai: 'ground', color: '#d9c2ff', spiky: true,
              desc: 'Колючий: сверху не прыгать — только кусать.' },
  mushroom: { name: 'Гриб-кусун',     spr: SPR.mushroom, hp: 20, dmg: 7,  speed: 68,  heal: 5,  ai: 'hop',    color: '#d9434f',
              shoot: { range: 320, tele: 0.45, cd: 2.8, speed: 190, proj: 'spore' },
              desc: 'Плюётся спорами — их можно отбить укусом.' },
  hornet:   { name: 'Тропический шершень', spr: SPR.hornet, hp: 18, dmg: 10, speed: 150, heal: 6, ai: 'fly', color: '#e8c24a', spiky: true,
              desc: 'Колючий, пикирует с воздуха — уклоняйся или бей на подлёте.' },
  scorpion: { name: 'Скорпион',       spr: SPR.scorpion, hp: 20, dmg: 7,  speed: 158, heal: 6,  ai: 'ground', color: '#b8462a', spiky: true,
              charge: { range: 190, tele: 0.5, dur: 0.36, speed: 300, cd: 2.4 },
              desc: 'Колючий, делает рывок после замаха «!».' },
  skeleton: { name: 'Скелет-воин',    spr: SPR.skeleton, hp: 30, dmg: 10, speed: 84,  heal: 6,  ai: 'ground', color: '#e9e3cf',
              shoot: { range: 360, tele: 0.4, cd: 2.6, speed: 230, proj: 'bone' },
              desc: 'Мечет кости — их можно отбить укусом.' },
  vulture:  { name: 'Гриф-падальщик', spr: SPR.vulture,  hp: 16, dmg: 9,  speed: 128, heal: 6,  ai: 'fly',    color: '#e8c24a',
              desc: 'Пикирует с воздуха вниз или по диагонали.' },
  hyena:    { name: 'Костяная гиена', spr: SPR.hyena, hp: 24, dmg: 10, speed: 156, heal: 6, ai: 'ground', color: '#c8b48a',
              desc: 'Быстрая: кусает выпадом, но её можно топтать.' },
  wolf:     { name: 'Ледяной волк',   spr: SPR.wolf,     hp: 26, dmg: 9,  speed: 168, heal: 6,  ai: 'ground', color: '#5f9bd6',
              charge: { range: 210, tele: 0.4, dur: 0.32, speed: 340, cd: 2.0 },
              desc: 'Быстрый рывок после короткого замаха.' },
  bogWolf:  { name: 'Топяной волк',   spr: SPR.bogWolf,  hp: 22, dmg: 8,  speed: 146, heal: 5,  ai: 'ground', color: '#5c6a54',
              charge: { range: 180, tele: 0.6, dur: 0.3, speed: 290, cd: 2.7 },
              desc: 'Красноглазый волк болот (острые ушки, белые клыки, косматый хвост): рывок после замаха «!» — можно топтать.' },
  golem:    { name: 'Снежный голем',  spr: SPR.golem,    hp: 34, dmg: 11, speed: 66,  heal: 8,  ai: 'ground', color: '#9fcbe8',
              shoot: { range: 340, tele: 0.45, cd: 3.0, speed: 200, proj: 'shard' },
              desc: 'Кидает ледяные осколки — отбиваются укусом.' },
  wasp:     { name: 'Ледяная оса',    spr: SPR.wasp,     hp: 18, dmg: 10, speed: 148, heal: 6,  ai: 'fly',    color: '#6a8fe0', spiky: true,
              desc: 'Колючая, пикирует с воздуха на дино.' },
  penguin:  { name: 'Ледяной пингвин', spr: SPR.penguin, hp: 22, dmg: 9, speed: 118, heal: 6, ai: 'ground', color: '#bfe8ff',
              desc: 'Вышагивает и клюёт выпадом — топтать можно.' },
  // --- новые биомы ---
  lavaImp:  { name: 'Лавовый бесёнок', spr: SPR.lavaImp, hp: 26, dmg: 10, speed: 120, heal: 6, ai: 'ground', color: '#e0522a',
              charge: { range: 200, tele: 0.42, dur: 0.34, speed: 330, cd: 2.1 },
              desc: 'Рывок после короткого замаха «!».' },
  magmaBat: { name: 'Огненная летучка', spr: SPR.magmaBat, hp: 18, dmg: 10, speed: 150, heal: 6, ai: 'fly', color: '#ff8a3a',
              desc: 'Летает и пикирует на дино сверху.' },
  salamander: { name: 'Огненный саламандр', spr: SPR.salamander, hp: 24, dmg: 10, speed: 86, heal: 7, ai: 'ground', color: '#ff7a2a',
              shoot: { range: 330, tele: 0.42, cd: 2.6, speed: 210, proj: 'ember' },
              desc: 'Плюётся углями с расстояния — отбиваются укусом.' },
  sandWorm: { name: 'Барханный червь', spr: SPR.sandWorm, hp: 30, dmg: 10, speed: 74, heal: 7, ai: 'hop', color: '#d9a04a',
              shoot: { range: 330, tele: 0.42, cd: 2.5, speed: 210, proj: 'sand' },
              desc: 'Плюётся песком с расстояния — отбивается укусом.' },
  duneCrab: { name: 'Песчаный краб',  spr: SPR.duneCrab, hp: 26, dmg: 9,  speed: 112, heal: 6, ai: 'ground', color: '#c98a3a', spiky: true,
              charge: { range: 170, tele: 0.5, dur: 0.34, speed: 290, cd: 2.3 },
              desc: 'Колючий, таранит рывком после замаха.' },
  duneHawk: { name: 'Барханный ястреб', spr: SPR.duneHawk, hp: 20, dmg: 10, speed: 152, heal: 6, ai: 'fly', color: '#d9a04a',
              desc: 'Парит и пикирует сверху — не колючий, можно топтать.' },
  fspider:  { name: 'Лесной паук',    spr: SPR.fspider,  hp: 24, dmg: 9,  speed: 150, heal: 6, ai: 'ground', color: '#3d7a4a',
              charge: { range: 200, tele: 0.38, dur: 0.3, speed: 350, cd: 1.9 },
              desc: 'Быстрый рывок после короткого замаха.' },
  treant:   { name: 'Древень',        spr: SPR.treant,   hp: 40, dmg: 12, speed: 62,  heal: 8, ai: 'ground', color: '#6b4a2a', spiky: true,
              desc: 'Колючий великан: медленный, но живучий.' },
  firefly:  { name: 'Лесной светляк', spr: SPR.firefly, hp: 18, dmg: 9, speed: 138, heal: 6, ai: 'fly', color: '#a8e08a',
              desc: 'Светится и пикирует с воздуха — не колючий, можно топтать.' },
  troll:    { name: 'Горный тролль',  spr: SPR.troll,    hp: 36, dmg: 12, speed: 96,  heal: 8, ai: 'ground', color: '#8a8a96',
              charge: { range: 200, tele: 0.55, dur: 0.38, speed: 300, cd: 2.4 },
              desc: 'Тяжёлый рывок с долгим замахом.' },
  eagle:    { name: 'Горный орёл',    spr: SPR.eagle,    hp: 20, dmg: 10, speed: 146, heal: 6, ai: 'fly', color: '#5a5a72', spiky: true,
              desc: 'Колючий, пикирует с неба на дино.' },
  rockling: { name: 'Горный камнемёт', spr: SPR.rockling, hp: 26, dmg: 10, speed: 80, heal: 7, ai: 'ground', color: '#9aa8b8',
              shoot: { range: 340, tele: 0.45, cd: 2.7, speed: 200, proj: 'rock' },
              desc: 'Мечет камни с расстояния — отбиваются укусом.' },
  acidSlug: { name: 'Кислотный слизень', spr: SPR.acidSlug, hp: 28, dmg: 9, speed: 72, heal: 7, ai: 'ground', color: '#9ee03a',
              shoot: { range: 320, tele: 0.45, cd: 2.4, speed: 200, proj: 'acid' },
              desc: 'Плюётся кислотой — отбивается укусом.' },
  toxicFly: { name: 'Токсичная мушка', spr: SPR.toxicFly, hp: 18, dmg: 11, speed: 152, heal: 6, ai: 'fly', color: '#7ae05a', spiky: true,
              desc: 'Колючая и быстрая, атакует с воздуха.' },
  acidBeetle: { name: 'Кислотный жук', spr: SPR.acidBeetle, hp: 26, dmg: 10, speed: 112, heal: 7, ai: 'ground', color: '#9ee03a',
              charge: { range: 190, tele: 0.46, dur: 0.34, speed: 310, cd: 2.2 },
              desc: 'Таранный рывок после замаха «!» — уклоняйся или топчи.' },
  moonAlien: { name: 'Лунный пришелец', spr: SPR.moonAlien, hp: 26, dmg: 10, speed: 78, heal: 7, ai: 'hop', color: '#b6a6e8',
              shoot: { range: 340, tele: 0.4, cd: 2.3, speed: 230, proj: 'moonBolt' },
              desc: 'Стреляет лазером — укусом НЕ отбить, уклоняйся.' },
  ghost:    { name: 'Селеновый дух',  spr: SPR.ghost,    hp: 20, dmg: 11, speed: 140, heal: 6, ai: 'fly', color: '#9fd4ff',
              desc: 'Летает и пикирует, не колючий.' },
  moonBoulder: { name: 'Лунный валун', spr: SPR.moonBoulder, hp: 30, dmg: 10, speed: 96, heal: 7, ai: 'ground', color: '#9a9fb8',
              charge: { range: 210, tele: 0.5, dur: 0.36, speed: 320, cd: 2.3 },
              desc: 'Каменный валун-таран: разгоняется после замаха, можно топтать.' },
  android:  { name: 'Андроид-страж',  spr: SPR.android,  hp: 34, dmg: 11, speed: 104, heal: 7, ai: 'ground', color: '#9fb4c8',
              charge: { range: 210, tele: 0.4, dur: 0.32, speed: 340, cd: 2.0 },
              desc: 'Крепкий страж: рывок после замаха.' },
  drone:    { name: 'Корабельный дрон', spr: SPR.drone,  hp: 22, dmg: 10, speed: 140, heal: 6, ai: 'fly', color: '#6a7a90',
              shoot: { range: 320, tele: 0.4, cd: 2.2, speed: 240, proj: 'bolt' },
              desc: 'Летает и бьёт лазером — укусом НЕ отбить.' },
  loaderBot: { name: 'Робот-погрузчик', spr: SPR.loaderBot, hp: 30, dmg: 11, speed: 110, heal: 7, ai: 'ground', color: '#9fb4c8',
              desc: 'Сервисный робот: бьёт манипулятором-выпадом, можно топтать.' }
};

// У боссов HP x2 и урон x0.5 (бой дольше), а в фазах 2 и 3 — супер-атаки:
// super: [фаза 2, фаза 3] = { name, kind, tip, color, mult?, count?, ... }.
// kind: 'meteor' — ливень по арене кроме прохода; 'wave' — волны по земле (перепрыгивать);
//   'bolts' — точечные удары под дино (look:'dive' — пикирование орла);
//   'blobs' — сгустки по дуге (invuln: босс неуязвим, каждый 3-й — в сторону уклонения);
//   'wall' — стена с проёмом (верхний — прыжок, нижний — стой; или дэш сквозь; look:'laser' — решётка);
//   'beam' — струя по земле от босса (перепрыгнуть/зайти за спину);
//   'fountains' — столбы по всей арене (стоять в промежутке);
//   'zones' — зоны под дино (выйти из круга; linger — лужа остаётся);
//   'volley' — низкие/высокие серпы (низкий — прыжок, высокий — стой); 'ram' — таран из края в край.
// tip — короткая подсказка, как уклоняться (показывается в паузе → БОССЫ).
const BOSSES = {
  toad:  { name: 'ЖАБА-ВЛАДЫКА',   spr: SPR.toad,  hp: 240, dmg: 4.5, speed: 108, dashSpeed: 400, ranged: false, proj: null,    projSpeed: 0,   shots: 1, color: '#f2d24b',
           super: [
             { name: 'ЯДОВИТЫЕ СГУСТКИ', kind: 'blobs', mult: 4, invuln: true, color: '#8fe85a', core: '#e6ffc0',
               tip: 'босс неуязвим, сгустки летят по дуге туда, где дино — уходи в сторону или перепрыгивай' },
             { name: 'ПРЫЖОК-ЗЕМЛЕТРЯСЕНИЕ', kind: 'wave', mult: 2, color: '#c8f5d0', tip: 'волны идут по земле в обе стороны — перепрыгивай' } ] },
  titan: { name: 'КОСТЯНОЙ ТИТАН', spr: SPR.titan, hp: 320, dmg: 6,   speed: 118, dashSpeed: 430, ranged: true,  proj: 'bone',  projSpeed: 230, shots: 1, color: '#e9e3cf',
           super: [
             { name: 'КОСТЯНАЯ СТЕНА', kind: 'wall', mult: 4, color: '#e9e3cf',
               tip: 'стена костей летит с проёмом: верхний — прыжок, нижний — стой на земле (или дэш сквозь)' },
             { name: 'КРУГОВОЙ ВЗМАХ', kind: 'wave', mult: 2, color: '#e9e3cf', tip: 'костяные волны идут по земле в обе стороны — перепрыгивай' } ] },
  wyrm:  { name: 'ЛЕДЯНОЙ ДРАКОН', spr: SPR.wyrm,  hp: 425, dmg: 7.5, speed: 128, dashSpeed: 460, ranged: true,  proj: 'shard', projSpeed: 260, shots: 2, color: '#8ad4f2',
           super: [
             { name: 'ЛЕДЯНОЕ ДЫХАНИЕ', kind: 'beam', mult: 4, color: '#bfe8ff',
               tip: 'струя стужи бьёт по земле в сторону дино — перепрыгни её или зайди за спину' },
             { name: 'ЛЕДЯНЫЕ ШИПЫ', kind: 'bolts', mult: 2, color: '#8ad4f2', tip: 'шипы бьют из-под земли по очереди под дино — двигайся' } ] },
  // --- боссы новых биомов ---
  ifrit:    { name: 'ИФРИТ-ВУЛКАН',      spr: SPR.ifrit,    hp: 345, dmg: 6.5, speed: 122, dashSpeed: 440, ranged: true,  proj: 'ember', projSpeed: 250, shots: 2, color: '#ff7a2a',
           super: [
             { name: 'ЛАВОВЫЕ ФОНТАНЫ', kind: 'fountains', mult: 4, color: '#ff9a3a',
               tip: 'лавовые столбы бьют по всей арене — встань в промежуток между ними' },
             { name: 'ОГНЕННАЯ ВОЛНА', kind: 'wave', mult: 2, color: '#ffd24a', tip: 'волна лавы идёт по земле в обе стороны — перепрыгивай' } ] },
  colossus: { name: 'ХАН БАРХАНОВ',      spr: SPR.colossus, hp: 375, dmg: 6.5, speed: 112, dashSpeed: 420, ranged: false, proj: null,    projSpeed: 0,   shots: 1, color: '#d9a04a',
           super: [
             { name: 'ТАРАННЫЙ БЕГ', kind: 'ram', mult: 4, color: '#e6b062',
               tip: 'босс носится из края в край — перепрыгивай его или проходи дэшем' },
             { name: 'ПЕСЧАНАЯ БУРЯ', kind: 'meteor', color: '#e6b062', tip: 'камни падают по всей арене, кроме прохода — стой в проходе' } ] },
  elder:    { name: 'ДРЕВЕНЬ-СТАРЕЙШИНА', spr: SPR.elder,   hp: 400, dmg: 7,   speed: 110, dashSpeed: 410, ranged: true,  proj: 'spore', projSpeed: 220, shots: 3, color: '#6b4a2a',
           super: [
             { name: 'ЦЕПКИЕ КОРНИ', kind: 'zones', mult: 4, count: 4, delay: 0.85, interval: 0.62, radius: 54, color: '#a8e08a',
               tip: 'корни рвутся из-под земли под дино — успей выйти из круга-метки' },
             { name: 'ГРАД ШИШЕК', kind: 'meteor', color: '#8a5a2a', tip: 'шишки падают по всей арене, кроме прохода — стой в проходе' } ] },
  // Летающий босс: стреляет перьями и пикирует на дино. Увернулся — орёл врезается в землю
  // и на 2.4 с становится уязвим (b.vuln): только тогда его можно топтать (см. stompCheck).
  skyrage:  { name: 'ЯРОСТЬ ВЕРШИН', spr: SPR.skyrage, hp: 410, dmg: 7.5, speed: 150, dashSpeed: 0, ranged: true, proj: 'feather', projSpeed: 250, shots: 3, color: '#e8b23a', fly: true, diveSpeed: 620,
           super: [
             { name: 'ПИКИРОВАНИЕ', kind: 'bolts', mult: 4, count: 5, radius: 34, look: 'dive', color: '#e8b23a',
               tip: 'орёл пикирует в метку под дино — сойди с метки до удара' },
             { name: 'ГНЕВ ВЕРШИН', kind: 'bolts', mult: 2, color: '#ffe07a', tip: 'перья-молнии бьют по очереди под дино — двигайся' } ] },
  hydra:    { name: 'ТОКСИЧНАЯ ГИДРА',   spr: SPR.hydra,    hp: 385, dmg: 7,   speed: 120, dashSpeed: 430, ranged: true,  proj: 'acid',  projSpeed: 240, shots: 2, color: '#8ad43a',
           super: [
             { name: 'КИСЛОТНЫЕ ЛУЖИ', kind: 'zones', mult: 4, count: 3, delay: 0.7, interval: 0.95, radius: 46, linger: 2.4, color: '#9ee03a',
               tip: 'под дино плюются кислотой, лужи остаются — не наступай в них' },
             { name: 'КИСЛОТНЫЙ ДОЖДЬ', kind: 'meteor', color: '#9ee03a', tip: 'капли падают по всей арене, кроме прохода — стой в проходе' } ] },
  reaper:   { name: 'ЛУННЫЙ ЖНЕЦ',       spr: SPR.reaper,   hp: 400, dmg: 7.5, speed: 124, dashSpeed: 450, ranged: true,  proj: 'shard', projSpeed: 260, shots: 2, color: '#b6a6e8',
           super: [
             { name: 'СЕРПЫ ТЬМЫ', kind: 'volley', mult: 4, color: '#b6a6e8',
               tip: 'низкие серпы перепрыгивай, под высокими просто стой на земле' },
             { name: 'ЗВЁЗДНЫЙ ДОЖДЬ', kind: 'meteor', color: '#e8f0ff', tip: 'звёзды падают по всей арене, кроме прохода — стой в проходе' } ] },
  shipai:   { name: 'КОРАБЕЛЬНЫЙ ИИ',    spr: SPR.shipai,   hp: 425, dmg: 8,   speed: 126, dashSpeed: 460, ranged: true,  proj: 'laser', projSpeed: 300, shots: 3, color: '#6a7a90',
           super: [
             { name: 'ЛАЗЕРНАЯ РЕШЁТКА', kind: 'wall', mult: 4, look: 'laser', color: '#7dfbff',
               tip: 'лучевая стена летит с проёмом: верхний — прыжок, нижний — стой (или дэш сквозь)' },
             { name: 'ОРБИТАЛЬНЫЙ ОБСТРЕЛ', kind: 'meteor', color: '#7dfbff', tip: 'лучи бьют по всей арене, кроме прохода — стой в проходе' } ] }
};

/* ===================== БАЛАНС (пауза → БАЛАНС) ===================== */
// Значения читаются из таблиц ENEMY_TYPES/BOSSES и ATK; в `bal` хранятся ТОЛЬКО изменённые
// относительно базы (BAL_BASE/ATK_BASE) параметры — их и копируем в буфер для ассистента.
const BAL_BASE = {};
(function () {
  for (const id in ENEMY_TYPES) {
    BAL_BASE['enemy:' + id + ':dmg'] = ENEMY_TYPES[id].dmg;
    BAL_BASE['enemy:' + id + ':hp'] = ENEMY_TYPES[id].hp;
  }
  for (const id in BOSSES) {
    BAL_BASE['boss:' + id + ':dmg'] = BOSSES[id].dmg;
    BAL_BASE['boss:' + id + ':hp'] = BOSSES[id].hp;
  }
})();
const bal = {};
function balBase(key) { return key.indexOf('atk:') === 0 ? ATK_BASE[key.slice(4)] : BAL_BASE[key]; }
function balGet(key) {
  if (key.indexOf('atk:') === 0) return ATK[key.slice(4)];
  const p = key.split(':');
  return (p[0] === 'boss' ? BOSSES : ENEMY_TYPES)[p[1]][p[2]];
}
function balSet(key, v) {
  v = Math.max(0.1, Math.round(v * 100) / 100);
  if (key.indexOf('atk:') === 0) ATK[key.slice(4)] = v;
  else { const p = key.split(':'); (p[0] === 'boss' ? BOSSES : ENEMY_TYPES)[p[1]][p[2]] = v; }
  if (v === balBase(key)) delete bal[key]; else bal[key] = v;
}
function balReset() {
  for (const key in BAL_BASE) balSet(key, BAL_BASE[key]);
  for (const k in ATK_BASE) balSet('atk:' + k, ATK_BASE[k]);
  for (const k in bal) delete bal[k];
}
// Плоский список строк меню: коэффициенты атак, затем монстры, затем боссы
const BAL_ROWS = [];
(function () {
  const atk = [['charge', 'РЫВОК МОНСТРА'], ['shoot', 'ВЫСТРЕЛ МОНСТРА'], ['bossDash', 'РЫВОК БОССА'], ['bossShot', 'ВЫСТРЕЛ БОССА'],
               ['dive', 'ПИКЕ ОРЛА'], ['wave', 'ВОЛНА'], ['bolts', 'МОЛНИИ'], ['meteor', 'МЕТЕОР']];
  for (let i = 0; i < atk.length; i++) BAL_ROWS.push({ key: 'atk:' + atk[i][0], label: atk[i][1], step: 0.1, min: 0.1 });
  for (const id in ENEMY_TYPES) {
    BAL_ROWS.push({ key: 'enemy:' + id + ':dmg', label: ENEMY_TYPES[id].name + ' · УРОН', step: 0.5, min: 1 });
    BAL_ROWS.push({ key: 'enemy:' + id + ':hp', label: ENEMY_TYPES[id].name + ' · HP', step: 5, min: 1 });
  }
  for (const id in BOSSES) {
    BAL_ROWS.push({ key: 'boss:' + id + ':dmg', label: BOSSES[id].name + ' · УРОН', step: 0.5, min: 1 });
    BAL_ROWS.push({ key: 'boss:' + id + ':hp', label: BOSSES[id].name + ' · HP', step: 25, min: 1 });
  }
})();
function balChanged() {
  const out = [];
  for (const key in bal) out.push({ key: key, val: bal[key], base: balBase(key) });
  return out;
}
// Текст для буфера: только изменённые параметры в виде key = значение (база)
function balClipText() {
  const list = balChanged(), df = DIFFS[game.diff];
  let s = 'БАЛАНС • DINO: ТРИ МИРА v' + VERSION + ' • изменённых параметров: ' + list.length;
  for (let i = 0; i < list.length; i++) s += '\n' + list[i].key + ' = ' + list[i].val + '   (база ' + list[i].base + ')';
  s += '\n# сложность: ' + df.name + ' (hp x' + df.hp + ', урон x' + df.dmg + ', спавн x' + df.spawn + ')';
  return s;
}
/* ===================== ГЕРОИ (выбор на титульном экране) ===================== */
// jump — множитель ВЫСОТЫ прыжка относительно дино: от него считаются ярусы, разрывы и дэш-зоны (applyCharMetrics);
// dmg/cd/speed — БАЗОВЫЕ атака/перезарядка/бег (перки и уровни считаются от них, см. recalcStats);
// combo — множители комбо (у жабы 3-я атака сквозная, без бонуса урона);
// hop — вместо бега мелкие прыжочки («прыжок» из них — длинный); tongue — атака языком на треть экрана.
const CHARS = [
  { id: 'dino', name: 'ДИНО', jump: 1, dmg: 10, cd: 0.45, speed: MOVE_SPEED, combo: [1, 1.2, 1.6],
    hop: false, tongue: false, sprStand: 'dinoStand', sprAir: 'dinoJump',
    desc: 'Кусит вблизи: комбо 10/12/16, добивающий отбрасывает и оглушает. Бег и обычный прыжок.' },
  { id: 'frog', name: 'ФИОЛЕТОВАЯ ЖАБА', jump: 1.3, dmg: 10 * 2 / 3, cd: 0.45, speed: MOVE_SPEED, combo: [1, 1.2, 1],
    hop: true, tongue: true, sprStand: 'frogStand', sprAir: 'frogAir',
    desc: 'Язык на треть экрана (урон 2/3 от укуса): 2-й выстрел +20%, 3-й сквозной. Вплотную бьёт вдвое медленнее. Не бегает — прыгает, длинный прыжок +30%.' }
];
let charSel = 0;                       // выбранный герой (индекс CHARS) — переключается на титуле
function charDef() { return CHARS[charSel] || CHARS[0]; }
function comboMult(step) {
  const c = (player.char && player.char.combo) || COMBO_MULT;
  return c[clamp(step, 1, c.length) - 1];
}

/* ===================== ПЕРКИ ===================== */
// Урон/перезарядка атаки/бег считаются ОТ БАЗЫ героя (не умножением текущих) — см. recalcStats.
const PERKS = [
  { id: 'dmg',   name: 'ОСТРЫЕ ЗУБЫ',    desc: 'Урон атаки +30% от базы',      icon: SPR.iconTeeth, apply: recalcStats },
  { id: 'speed', name: 'БЫСТРАЯ ХВАТКА', desc: 'Атака быстрее на 18% от базы', icon: SPR.iconSpeed, apply: recalcStats },
  { id: 'armor', name: 'ТОЛСТАЯ КОЖА',   desc: 'Урон по тебе -15% от базы',    icon: SPR.iconArmor, apply: recalcStats },
  { id: 'regen', name: 'РЕГЕНЕРАЦИЯ',    desc: '+0.9 HP в секунду',            icon: SPR.iconRegen, apply: recalcStats },
  { id: 'hp',    name: 'КРЕПКИЕ КОСТИ',  desc: 'Макс. HP +25 (и +25 HP)',      icon: SPR.iconHp, apply: function () { player.maxHp += 25; player.hp = Math.min(player.maxHp, player.hp + 25); } },
  { id: 'run',   name: 'ЛЁГКИЙ БЕГ',     desc: 'Скорость бега +10% от базы',   icon: SPR.iconRun, apply: recalcStats }
];
// Пересчёт характеристик игрока от БАЗЫ героя: +30% урона/бит, -18% перезарядки, +10% бега за каждый
// перк, -15% получаемого урона, +0.9 HP/с реген и +5% урона за уровень — всё считается от базы,
// поэтому стаки растут линейно и не ломают баланс.
function recalcStats(tp) {
  const p = tp || player, c = p.perkCounts || {}, lv = game.level || 0;
  p.biteDmg = p.baseDmg * (1 + 0.30 * (c.dmg || 0)) * (1 + 0.05 * lv);
  p.biteCdMax = p.baseCd * Math.max(0.25, 1 - 0.18 * (c.speed || 0));
  p.moveSpeed = p.baseMove * (1 + 0.10 * (c.run || 0));
  p.dmgMult = Math.max(0.25, 1 - 0.15 * (c.armor || 0));
  p.regen = 0.9 * (c.regen || 0);
}

// Настройки (пауза -> ползунки): ориентация экрана и цифры урона
const settings = { screen: 0, dmgNumbers: 0, touchMode: 0 };   // screen: 0 свободно, 1 горизонтально, 2 вертикально; touchMode: 0 авто, 1 вкл, 2 выкл
let rot90 = false;

