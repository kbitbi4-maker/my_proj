/* ===================== ГРАФИКА: СПРАЙТЫ (ASCII-АРТ) ===================== */
// Динозаврик, фиолетовая жаба, монстры, иконки, тач-кнопки; сборка в объект SPR.

// Спрайт монстра со случайной расцветкой: варианты типа строятся один раз при первом спавне
function enemySprite(def) {
  if (!def._vars) {
    def._vars = [def.spr];
    for (let i = 1; i < ENEMY_VARIANTS; i++) {
      def._vars.push(buildSprite(def.spr.rows, varyPal(def.spr.pal), def.spr.scale));
    }
  }
  return pick(def._vars);
}
/* ===================== ГРАФИКА: ДИНОЗАВРИК ===================== */
// Тирекс: тяжёлая морда с зубами, злой красный глаз, хвост-противовес.
// Bite-кадр широко раскрывает пасть (тёмная глотка + зубы).
const DINO_PAL = { G: '#57c766', D: '#3aa652', K: '#16281c', W: '#ffffff', T: '#ffffff', E: '#ff4530', M: '#8f2230' };

// Морда вытянута: череп сдвинут назад, длинная верхняя челюсть с ноздрёй.
const D_HEAD = [
  '........GGGGG...',
  '.......GGGGGGGG.',
  '......GGKKKGGGGG',
  '......GGEKGGKGGG',
  '.....GGGGGGGGGGG',
  '.....GGKKKKKKKKK',
  '.....GGGGGGGGGG.'
];
// Кадр укуса шире (20 колонок): шея подаётся вперёд, пасть раскрыта широко
// (верхние зубы → тёмная глотка → нижние зубы).
const D_HEAD_BITE = [
  '.........GGGGGG.....',
  '........GGGGGGGG....',
  '.......GGKKKGGGGG...',
  '.......GGEKGGKGGGGGG',
  '......GGWGWGWGWGWGWG',
  '......GGMMMMMMMMMMMM',
  '......GGWGWGWGWGWGWG'
];
// Голова ПОДНЯТА вверх (укус вверх — кнопка ⬆ рядом с кнопками ходьбы, клавиша E): тирекс откинул
// голову и раскрыл пасть в небо — длинная морда-клин уходит вверх-вправо (ноздря K у кончика),
// глаз E у основания, глотка M между рядами зубов W (верхняя челюсть → глотка → нижняя челюсть).
// Кадр выше обычного (11 строк): drawPlayer выравнивает спрайт по ногам (DINO_H - spr.h).
const D_HEAD_UP_BITE = [
  '..........GGGG..',
  '.........GGGGK..',
  '.........GGGGGG.',
  '........GGGGGGGG',
  '.......GGGGGGGGG',
  '......GGWGWGWGWG',
  '.....GGEKMMMMMMM',
  '.....GGGGGGMMMMM',
  '......GGGGWGWGWG',
  '......GGGGGGGGG.',
  '.......GGGGGGG..'
];
const PAD_BITE = '....';   // добор до 20 колонок для тела/ног в кадре укуса
function padBite(rows) { return rows.map(function (r) { return r + PAD_BITE; }); }
const D_BODY = [
  '........GGGGGG..',
  '..GGGGGGGGGGGG..',
  '.GGGGGGGGGGGGG..',
  'GGGGGGGGGGGGG...',
  'GG..GGGGGGGG....'
];
const D_LEGS_A = [
  '.....GG..GG.....',
  '.....GG..GG.....',
  '.....GG..GG.....',
  '....GGG..GGG....'
];
const D_LEGS_B = [
  '.....GG..GG.....',
  '....GG....GG....',
  '....GG.....GG...',
  '...GG.......GG..'
];
const D_LEGS_JUMP = [
  '.....GG..GG.....',
  '....GG....GG....',
  '.....GGGGGG.....',
  '.....GGGGGG.....'
];

/* ===================== ГРАФИКА: ФИОЛЕТОВАЯ ЖАБА ===================== */
// Второй герой (выбор на титуле): приземистая фиолетовая жаба, глаза-бугорки, светлое брюхо.
// FROG_AIR_ROWS — кадр в прыжке/прыжочке (лапы разведены), FROG_ROWS — сидит на земле.
const FROG_PAL = { P: '#9b4ddb', L: '#d6a8ff', M: '#3a1650', W: '#ffffff', K: '#22102e' };
const FROG_ROWS = [
  '....PP....PP....',
  '...PWKP..PWKP...',
  '...PWKP..PWKP...',
  '..PPPPPPPPPPPP..',
  '.PPPPPPPPPPPPPP.',
  '.PPPPPPPPPPPPPP.',
  'PPPPPPPPPPPPPPPP',
  'PPPPMLLLLLLMPPPP',
  'PPPPPLMMMMLPPPP.',
  '.PPPPPPPPPPPPPP.',
  '.PPPPPPPPPPPPPP.',
  '..PPPPPPPPPPPP..',
  '..PP.PP..PP.PP..',
  '.PP..PP..PP..PP.',
  '.PP..PP..PP..PP.',
  'PPPP.PP..PP.PPPP'
];
const FROG_AIR_ROWS = [
  '....PP....PP....',
  '...PWKP..PWKP...',
  '...PWKP..PWKP...',
  '..PPPPPPPPPPPP..',
  '.PPPPPPPPPPPPPP.',
  '.PPPPPPPPPPPPPP.',
  'PPPPPPPPPPPPPPPP',
  'PPPPMLLLLLLMPPPP',
  'PPPPPLMMMMLPPPP.',
  '.PPPPPPPPPPPPPP.',
  '..PPPPPPPPPPPP..',
  '..PPP..PPPP..PP.',
  '.PPP....PP...PP.',
  '.PP.....PP....PP',
  'PP......PP....PP',
  '.PP.....PP.....P'
];

/* ===================== ГРАФИКА: МОНСТРЫ ===================== */
// Уровень 1 — джунгли
const SLIME_ROWS = [
  '....SSSS....',
  '..SSSSSSSS..',
  '.SSKWSSKWSS.',
  '.SSKWSSKWSS.',
  'SSSSSSSSSSSS',
  'SSSSSSSSSSSS',
  'SSDDDDDDDDSS',
  '.SSSSSSSSSS.',
  '..SSSSSSSS..'
];
const SLIME_PAL = { S: '#66d97c', K: '#123018', W: '#ffffff', D: '#2f8a4c' };

// Ёжик (вместо «колючего жука»): шипы видны на самой модели — прыгать сверху не стоит
const HEDGEHOG_ROWS = [
  '.S.S.S.S.S..',
  'SSSSSSSSSS..',
  'KPPPPPPPPPS.',
  'KWWPPPPPPSS.',
  'KKPPPPPPPPSS',
  '.PPPPPPPPPP.',
  '..PPPPPPPP..',
  '..K.K..K.K..',
  '.K..K..K..K.'
];
const HEDGEHOG_PAL = { P: '#8b52d6', S: '#e6d6ff', K: '#2a1642', W: '#ffffff' };

const MUSH_ROWS = [
  '....WWWW....',
  '..WWWWWWWW..',
  '.WRRWWWWWRR.',
  'WRRRRRRRRRRW',
  '.RRRRRRRRRR.',
  '..RRRRRRRR..',
  '...SSSSSS...',
  '...SWKSSS...',
  '...SSSSSS...',
  '...SSSSSS...',
  '..SSSSSSSS..'
];
const MUSH_PAL = { W: '#f6f2e6', R: '#d9434f', S: '#e6d3a8', K: '#2a1a12' };

// Тропический шершень (джунгли): колючий летун, жало S торчит справа
const HORNET_ROWS = [
  '..WW....WW..',
  '.WWWW..WWWW.',
  '..BBBBBBBB..',
  'KBBKBBBBBB..',
  'BBBKBBBBBKSS',
  '..BBBBBBBB..',
  '...BBBBBB...',
  '....K..K....',
  '...K....K...'
];
const HORNET_PAL = { B: '#e8b23a', K: '#2a1a08', W: '#fff2b0', S: '#fffbe0' };

// Босс 1 — Жаба-Владыка
const TOAD_ROWS = [
  '...Y..YY..Y...........',
  '..YYYYYYYYYY..........',
  '..TTTTTTTTTTTT........',
  '.TTTTTTTTTTTTTT.......',
  '.TTWWTTTTTTWWTT.......',
  '.TTKWTTTTTTKWTT.......',
  '.TTTTTTTTTTTTTT.......',
  'TTTTTTTTTTTTTTTT......',
  'TTKKKKKKKKKKKKKKTT....',
  '.TTTTTTTTTTTTTTTTT....',
  'TTTTTTTTTTTTTTTTTTTT..',
  'TTTTTTTTTTTTTTTTTTTT..',
  '.TTTTTTTTTTTTTTTTTTT..',
  '..TTTTTTTTTTTTTTTTTT..',
  '..TTTTTTT...TTTTTTTT..',
  '.TTTTTTTT...TTTTTTTTT.',
  '.TTTTTTTT...TTTTTTTTT.',
  '.DDDDDDDD...DDDDDDDDD.'
];
const TOAD_PAL = { T: '#5fbf6a', Y: '#f2d24b', W: '#ffffff', K: '#14261a', D: '#3d8a4c' };

// Уровень 2 — костяная пустошь
const SCORPION_ROWS = [
  '.........KK...',
  '........AAA...',
  '........AA....',
  '..AA...AAA....',
  '.AAAA.AAAA....',
  'AAAKAAAAAAA...',
  'AAAAAAAAAAAA..',
  '.AAAAAAAAAAA..',
  '..A.A...A.A...',
  '.A..A...A..A..'
];
const SCORPION_PAL = { A: '#b8462a', K: '#2c1208' };

const SKELETON_ROWS = [
  '...WWWW.....',
  '..WWWWWW....',
  '..WKKWWW....',
  '..WWWWWW....',
  '..WKWKW.....',
  '...WWWW.....',
  '....WW......',
  '..WWWWWW....',
  '..W.WW.W....',
  '..W.WW.W....',
  '..WWWWWW....',
  '...WW.WW....',
  '...W...W....',
  '..WW...WW...'
];
const SKELETON_PAL = { W: '#e9e3cf', K: '#2a2a34' };

const VULTURE_ROWS = [
  '......BB..BB....',
  '.....BBBBBBBB...',
  '...BBBBBBBBBBB..',
  '..BBBBBBBBBBBBB.',
  'YYBBRBBBBBBBBB..',
  '.YBBBBBBBBBBBB..',
  '..BBBBBBBBBB....',
  '....BBBB........',
  '.....BB.........',
  '....YY..YY......'
];
const VULTURE_PAL = { B: '#2e2636', Y: '#e8c24a', R: '#ff6a3a' };
// Костяная гиена: поджарая, с гривой M и клыком W — быстрый выпад, но топчется
const HYENA_ROWS = [
  '..M...M.......',
  '.BBBBBBB......',
  'KBBKBBBBBBB...',
  '.WBBBBBBBBBB..',
  '..BBBBBBBBBB..',
  '..MBBBBBBBB...',
  '..BBBBBBBBB...',
  '..BBB..BBBB...',
  '..B.B..B..B...',
  '..B.B..B..B...',
  '..K.K..K..K...'
];
const HYENA_PAL = { B: '#c8b48a', M: '#8a6a3a', K: '#2a2418', W: '#fff6d8' };

// Босс 2 — Костяной Титан
const TITAN_ROWS = [
  '....WWWWWWWW............',
  '..WWWWWWWWWWWW..........',
  '.WWWWWWWWWWWWWW.........',
  '.WWKRRWWWWKRRWW.........',
  '..WWWWWWWWWWWW..........',
  '..WWWWKKKKWWWW..........',
  '...WWWWWWWWWW...........',
  '.....WWWWWW.............',
  '..WWWWWWWWWWWWWWWW......',
  '.WWWW..WWWWWWWW..WW.....',
  'WWWW...WWWWWWWW.....WWWW',
  'WWW...WW.WW.WW.WW....WWW',
  'WWW...WWWWWWWWWW.....WWW',
  '.WW...WW.WWWW.WW.....WW.',
  '.......WWWWWWWW.........',
  '......WWW....WWW........',
  '......WWW....WWW........',
  '.....WWWW....WWWW.......'
];
const TITAN_PAL = { W: '#e9e3cf', R: '#ff503a', K: '#2a2a34' };

// Уровень 3 — ледяные пики
const WOLF_ROWS = [
  '..L..L....W...',
  '.WWWWW...WW...',
  'WWKWWWWWWWW...',
  'WWWWWWWWWWWW..',
  'WKWKWWWWWWWWW.',
  '.WWWWWWWWWWWW.',
  '..WWWWWWWWWW..',
  '...WW..WW.WW..',
  '...WW..WW.WW..',
  '..WW...WW..WW.'
];
const WOLF_PAL = { W: '#5f9bd6', K: '#12283c', L: '#bfe2ff' };

// Болотный (топяной) волк из джунглей (локация с жабой-владыкой): красные глаза E, белые клыки W,
// косматый хвост и острые ушки; шерсть — мшисто-серая, светлые пряди L.
const BOGWOLF_ROWS = [
  '..F...F....FF...',
  '.FF...FF..FF....',
  '.LFFFFFFF.FFF...',
  '.FEKFFFFF.FFFF..',
  'WFWFFFFFFF.FFF..',
  '.FFFFLFFFFFFFF..',
  '..FFLFFFFFFFF.FF',
  '..FF.FF..FF..FFF',
  '..FF.FF..FF...FF',
  '.FF..FF..FF...F.',
  '.FF..FF..FF.....'
];
const BOGWOLF_PAL = { F: '#4e5c4a', L: '#7f9078', E: '#ff3524', W: '#ffffff', K: '#151b15' };

const GOLEM_ROWS = [
  '...IIIIIIII...',
  '..IIIIIIIIII..',
  '..IKKIIIIKKI..',
  '..IIIIIIIIII..',
  '..IIKIIIIKII..',
  '...IIIIIIII...',
  '....IIIIII....',
  '..IIIIIIIIII..',
  '.IIIIIIIIIIII.',
  '.IIIIIIIIIIII.',
  '.IIIIIIIIIIII.',
  '..IIIIIIIIII..',
  '..III....III..',
  '..III....III..'
];
const GOLEM_PAL = { I: '#9fcbe8', K: '#1b3a57' };

const WASP_ROWS = [
  '..WWW..WWW..',
  '.WWWWWWWWWW.',
  '..BBBBBBBB..',
  'KBKBBBBBBB..',
  'BBBKBBBBBBSS',
  '..BBBBBKBBS.',
  '...BBBBBB...',
  '....K..K....',
  '...K....K...'
];
const WASP_PAL = { W: '#cfeaff', B: '#6a8fe0', K: '#16243d', S: '#eaf6ff' };   // S — жало
// Ледяной пингвин: клюв-выпад Y, белое брюхо — топтать можно
const PENGUIN_ROWS = [
  '...BBBBBB...',
  '..BBBBBBBB..',
  '..BBKBBKBB..',
  '.YBBBBBBBB..',
  '..BBWWWWBB..',
  '..BWWWWWWB..',
  '..BWWWWWWB..',
  '..BWWWWWWB..',
  '..BBWWWWBB..',
  '...BBBBBB...',
  '...Y....Y...',
  '..YY....YY..'
];
const PENGUIN_PAL = { B: '#2c4a6e', W: '#eaf8ff', Y: '#ffb347', K: '#12283c' };

// Босс 3 — Ледяной Дракон
const WYRM_ROWS = [
  '....W...W...............',
  '...WIIIIII..............',
  '..IIIIIIIIII............',
  '.EEIIIIIIIIII...........',
  '.IIIIIIIIIIIII..W.......',
  '.IIKIIIIIIIIII.WWW......',
  '..IIKWWWWWWWI.WWWWW.....',
  '...IIIIIIIIIII.WWWWWW...',
  '..IIIIIIIIIIIIIIIWWWWWW.',
  '.IIIIIIIIIIIIIIIIIIIWWW.',
  '..IIIIIIIIIIIIIIIIII....',
  '..IIIIIIIIIIIIIIIII.....',
  '.IIIIIIIIIIIIIIII.......',
  '..IIIIIIIIIIIII.........',
  '..IIIIII..IIIIII........',
  '.IIIIIII..IIIIIII.......',
  '.IIIIIII..IIIIIII.......',
  '.AAAAAAA..AAAAAAA.......'
];
const WYRM_PAL = { I: '#8ad4f2', A: '#4d84b8', W: '#ffffff', K: '#12283c', E: '#ffe14a' };

/* ---- 7 новых биомов: монстры и боссы ---- */
// 1. Лавово-вулканический
const LAVA_IMP_ROWS = [
  '..H..H..H...',
  '..HHHHHHH...',
  '.HHHHHHHHH..',
  '.HHKKHHKKH..',
  '.HHHHHHHHH..',
  '.HHKHHHHKH..',
  '..HHHHHHH...',
  '.HHHHHHHHH..',
  '.H.HHHHH.H..',
  '..H.HHH.H...'
];
const LAVA_IMP_PAL = { H: '#e0522a', K: '#3a1208' };
const MAGMA_BAT_ROWS = [
  '..W......W....',
  '.WWW....WWW...',
  'WWWWWWWWWWWW..',
  '..BBBBBBBBB...',
  '.BBKKBBBBBB...',
  '.BBBBBBBBBB...',
  '..BBBBBBBB....',
  '...B....B.....',
  '..B......B....'
];
const MAGMA_BAT_PAL = { W: '#ff8a3a', B: '#8a2a4a', K: '#2a0a18' };
// Огненный саламандр: стрелок лавы — плюётся углями (proj 'ember')
const SALAMANDER_ROWS = [
  '.....D..D...',
  '..BBBBBBBB.B',
  '.BKEBBBBBB.B',
  '.BBBBBBBBB..',
  '.BBDDBBBBB..',
  '..BDB..BDB..',
  '..BDB..BDB..',
  '..K.K..K.K..'
];
const SALAMANDER_PAL = { B: '#ff7a2a', D: '#a8321a', K: '#3a1208', E: '#ffe14a' };
const IFRIT_ROWS = [
  '...Y.....Y.....Y........',
  '..YYYY..YYY...YYYY......',
  '..YYYYYYYYYYYYYYYY......',
  '.YYYYYYYYYYYYYYYYY......',
  '.YYKKYYYYYYKKYYYYY......',
  '.YYKEYYYYYYKEYYYYY......',
  '.YYYYYYYYYYYYYYYYY......',
  '.YYYKKKKKKKYYYYYYY......',
  '..YYYYYYYYYYYYYYY.......',
  '.YYYYYYYYYYYYYYYYYY.....',
  'YYYY..YYYYYYYYYY..YY....',
  'YYYY..YYYYYYYYYY..YYYY..',
  'YYY...YY.YYYY.YY...YYY..',
  '.YY...YYYYYYYYYY...YY...',
  '......YYYYYYYYYY........',
  '.....YYYY..YYYY.........',
  '.....YYY....YYY.........',
  '....YYYY....YYYY........'
];
const IFRIT_PAL = { Y: '#ff7a2a', E: '#ffe14a', K: '#3a1208' };

// 2. Пустынно-барханный
const SAND_WORM_ROWS = [
  '....SSSS....',
  '..SSSSSSSS..',
  '.SSKSSSSSSS.',
  '.SSSSSSSSSS.',
  'SSSSSSSSSSSS',
  'SDDDDDDDDDS.',
  '.SSSSSSSSSS.',
  '..SSSSSSSS..',
  '...SSSSSS...',
  '...SSSSSS...',
  '....SSSS....',
  '....SSSS....'
];
const SAND_WORM_PAL = { S: '#d9a04a', K: '#3a2410', D: '#8a5a24' };
const DUNE_CRAB_ROWS = [
  '.K......K...',
  '..K....K....',
  '.CCCCCCCCCC.',
  'CCKKCCCCKKCC',
  'CCCCCCCCCCCC',
  '.CCCCCCCCCC.',
  'C.C.C..C.C.C',
  'C..C.C..C..C'
];
const DUNE_CRAB_PAL = { C: '#c98a3a', K: '#3a2410' };
// Барханный ястреб: летун пустыни, не колючий (можно топтать)
const DUNE_HAWK_ROWS = [
  '.W..........W.',
  '.WW........WW.',
  '.WWW..WW..WWW.',
  '..WWWBBBBWWW..',
  '...BBKBBKBB...',
  'Y..BBBBBBBB...',
  '....BBBBBB....',
  '.....BBBB.....',
  '....Y....Y....'
];
const DUNE_HAWK_PAL = { B: '#d9a04a', W: '#8a5a24', Y: '#ffe14a', K: '#2a1a08' };
const COLOSSUS_ROWS = [
  '.....SSSSSSSSSS.........',
  '...SSSSSSSSSSSSSS.......',
  '..SSSSSSSSSSSSSSSS......',
  '..SSKKSSSSSSKKSSSS......',
  '..SSSSSSSSSSSSSSSS......',
  '...SSSSKKKKKKSSSS.......',
  '..SSSSSSSSSSSSSSSS......',
  '.SSSSSSSSSSSSSSSSSS.....',
  'SSSSSDDDDDDDDDDDSSSS....',
  'SSSS.DDDDDDDDDD.SSSS....',
  'SSS..SSSSSSSSSS..SSS....',
  'SSS..SSS....SSS..SSSS...',
  'SS...SSS....SSS...SS....',
  '.....SSS....SSS.........',
  '.....SSS....SSS.........',
  '....SSSS....SSSS........',
  '...SSSSS....SSSSS.......',
  '...SSSS......SSSS.......'
];
const COLOSSUS_PAL = { S: '#d9a04a', K: '#3a2410', D: '#8a5a24' };

// 3. Лесной
const FSPIDER_ROWS = [
  'K...........K.',
  '.K.........K..',
  '..PPPPPPPPP...',
  '.PPPPPPPPPPP..',
  '.PPKKPPPPKKP..',
  '.PPPPPPPPPPP..',
  '..PPPPPPPPP...',
  '..K.K...K.K...',
  '.K..K...K..K..'
];
const FSPIDER_PAL = { P: '#3d7a4a', K: '#14240f' };
const TREANT_ROWS = [
  '.L.L.L.L.L.L..',
  'LLLLLLLLLLLL..',
  '..LDDDDDDDL...',
  '.DDDDDDDDDDD..',
  '.DDKKDDDDKKD..',
  '.DDDDDDDDDDD..',
  '..DDDDDDDDD...',
  '.DDDDDDDDDDDD.',
  '.DD.DDDDDD.DD.',
  '.DD.DDDDDD.DD.',
  '..D.DDDDDD.D..',
  '...DDD..DDD...'
];
const TREANT_PAL = { L: '#3d8a3a', D: '#6b4a2a', K: '#2a1a10' };
// Лесной светляк: летун со светящимся брюшком G, не колючий
const FIREFLY_ROWS = [
  '..K......K..',
  '.W........W.',
  'WWW......WWW',
  '.BBBBBBBBB..',
  '.BKBBBBBB...',
  '..BBBBBBGG..',
  '..BBBBBGGG..',
  '...GGGGGG...',
  '....GGGG....',
  '...K....K...'
];
const FIREFLY_PAL = { B: '#2f4a2a', G: '#a8e08a', W: '#e2ffcc', K: '#14240f' };
const ELDER_ROWS = [
  '..LLL..LLLLLL..LLL......',
  '.LLLLLLLLLLLLLLLLLL.....',
  'LLLLLLLLLLLLLLLLLLLL....',
  '.LLLLLLLLLLLLLLLLLL.....',
  '..LLLLLLLLLLLLLLLL......',
  '....DDDDDDDDDDDD........',
  '..DDDDDDDDDDDDDDDD......',
  '.DDDDKKKDDDDDKKKDDD.....',
  '.DDDKEKDDDDDKEKDDDD.....',
  '..DDDDDDDDDDDDDDDD......',
  '.DDDDDDDDDDDDDDDDDD.....',
  'DDDD..DDDDDDDDDD..DDD...',
  'DDD...DDDDDDDDDD...DDD..',
  'DD....DDDDDDDDDD....DD..',
  '.....DDDDDDDDDDD........',
  '....DDDD.DDDD.DDDD......',
  '...DDDD...DDD...DDD.....',
  '..DDDDD...DDDD...DDD....'
];
const ELDER_PAL = { L: '#3d8a3a', D: '#6b4a2a', K: '#2a1a10', E: '#ffe14a' };

// 4. Каменно-горный
const TROLL_ROWS = [
  '..RRRRRRRR....',
  '.RRRRRRRRRR...',
  '.RRKKRRRRKKR..',
  '.RRRRRRRRRRR..',
  '..RRRRRRRRR...',
  '...RRRRRRR....',
  '.RRRRRRRRRRR..',
  'RRRRRRRRRRRRR.',
  'RRR.RRRRRR.RR.',
  'RRR.RRRRRR.RR.',
  'RR..RRRRRR..RR',
  'RR...RR.RR...R'
];
const TROLL_PAL = { R: '#8a8a96', K: '#22222a' };
const EAGLE_ROWS = [
  'WS.........SW.',
  'WW.........WW.',
  'WWWW..S.S..WWW',
  '.WWWWWWWWWWW..',
  '..WWKKWWWWWW..',
  '..WWWWWWWWW...',
  '...WWWWWWW....',
  '....WWWW......',
  '...YY..YY.....'
];
const EAGLE_PAL = { W: '#5a5a72', K: '#1a1a24', Y: '#e8b23a', S: '#c9c9e0' };
// Горный камнемёт: стрелок камнями (proj 'rock')
const ROCKLING_ROWS = [
  '...RRRRRR...',
  '..RRRRRRRR..',
  '..RKKRRKKR..',
  '..RRRRRRRR..',
  '..RDKKKKDR..',
  '..RRRRRRRR..',
  '.DRRRRRRRRD.',
  '.RRRRRRRRRR.',
  '.RRRRRRRRRR.',
  '.RR.RRRR.RR.',
  '.RR.RRRR.RR.',
  '..D.D..D.D..'
];
const ROCKLING_PAL = { R: '#9aa8b8', D: '#5b6678', K: '#222a36' };
const ROCKBOSS_ROWS = [
  '.....RRRRRR...........',
  '....RRRRRRRR..........',
  '....RKKRRKKR..........',
  '....RRRRRRRR..........',
  '.....RRRRRR...........',
  '..RRRRRRRRRRRR........',
  '.RRRRRRRRRRRRRR.......',
  'RRRRRRRRRRRRRRRR......',
  'RRR..RRRRRRRR..RR.....',
  'RR...RRRRRRRR...R.....',
  '.....RRRRRRRR.........',
  '.....RRRRRRRR.........',
  '....RRRRRRRRRR........',
  '....RRR....RRR........',
  '....RRR....RRR........',
  '....RRR....RRR........',
  '...RRRR....RRRR.......',
  '..RRRRR....RRRRR......'
];
const ROCKBOSS_PAL = { R: '#8a8a96', K: '#22222a' };

// 5. Кислотно-токсичный
// Босс «ЯРОСТЬ ВЕРШИН» — большой злой орёл (летающий босс «Каменных кряжей», 26x16 ячеек)
const SKYRAGE_ROWS = [
  '.SSS..................SSS.',
  '.SSSS................SSSS.',
  '..SSSSS............SSSSS..',
  '...SSSSSHHHHHHHHHHSSSSS...',
  '....SSSSHHHKKHHHHKKHSSSS..',
  '.....SSSHHKEKHHHHKEKSSS...',
  '......SSHHHHHHHHHHHHSS....',
  '......YYYKWWWWWWWWK.......',
  '.....YYYYKWWWWWWWWWK......',
  '......YYKKBBBBBBBBKK......',
  '........KBBBBBBBBBBK......',
  '.......KBBBHHHBBBBBBK.....',
  '.......KBBBHHHBBBBBBK.....',
  '........KBBBBBBBBBBK......',
  '.......YYYY....YYYY.......',
  '......YYYY......YYYY......',
  '.....YYYY........YYYY.....',
  '....YYYY..........YYYY....'
];
const SKYRAGE_PAL = { K: '#241a12', B: '#9a6a2a', H: '#e8c27a', W: '#f3ead2', S: '#5a5a72', Y: '#ffb020', E: '#ff5a3a' };

const ACID_SLUG_ROWS = [
  '...AAAAAA...',
  '..AAAAAAAA..',
  '.AAKKAAKKA..',
  '.AAAAAAAAAA.',
  'AAAAAAAAAAAA',
  'AALLLLLLLLAA',
  '.AAAAAAAAAA.',
  '..AA....AA..',
  '..A......A..'
];
const ACID_SLUG_PAL = { A: '#9ee03a', K: '#1a2a08', L: '#d9ff7a' };
// Кислотный жук: рывковик-таран с рогом (поэтому чуть шире — 13 колонок)
const ACID_BEETLE_ROWS = [
  '.KK..........',
  '.KSSSSSSSS...',
  '.SSKSSSSSSS..',
  'SSSSSSSSSSSS.',
  '.SSLLSSLLSS..',
  '.SSSSSSSSSS..',
  '..K.K...K.K..',
  '..K.K...K.K..',
  '...K.....K...'
];
const ACID_BEETLE_PAL = { S: '#5fae2a', L: '#d9ff7a', K: '#1a2a08' };
const TOXIC_FLY_ROWS = [
  'S.S.SSSSSS.S',
  '.WWWWWWWWWW.',
  'WWWWWWWWWWWW',
  '..WWWWWWWW..',
  '..WWKWWKWW..',
  '...WWWWWW...',
  '....WWWW....',
  '...K....K...',
  '..K......K..'
];
const TOXIC_FLY_PAL = { W: '#7ae05a', K: '#12240c', S: '#d9ff7a' };
const HYDRA_ROWS = [
  '..HHH...HHH...HHH.......',
  '.HHEHH.HHEHH.HHEHH......',
  '.HHHHH.HHHHH.HHHHH......',
  '..HHH...HHH...HHH.......',
  '...HH...HHH...HH........',
  '...HH...HH...HH.........',
  '...HHHHHHHHHHHH.........',
  '..HHHHHHHHHHHHHH........',
  '.HHHHHHHHHHHHHHHH.......',
  '.HHHHSHHHSHHHSHHHHHH....',
  'HHHHHHSSHHSSHHSSHHHHHH..',
  'HHHHHSSHHSSHHSSHHHHHHH..',
  'HHHHHHHHHHHHHHHHHHHHHH..',
  'SHHHHHHHHHHHHHHHHHHHHH..',
  '.HHHHHHHHHHHHHHHHHHHH...',
  '..HHHHHHH..HHHHHHHHH....',
  '..HHHHHH....HHHHHHH.....',
  '.HHHHHH......HHHHHH.....'
];
const HYDRA_PAL = { H: '#8ad43a', S: '#5fae2a', E: '#ff5a3a' };

// 6. Лунный
const MOON_ALIEN_ROWS = [
  '....MMMM....',
  '...MMMMMM...',
  '..MMKMMKMM..',
  '..MMMMMMMM..',
  '...MMMMMM...',
  'CC..MMMM....',
  'CLMMMMMMMM..',
  'CMM.MMMM.MM.',
  '.MM.MMMM.MM.',
  '...MM..MM...',
  '...M....M...'
];
const MOON_ALIEN_PAL = { M: '#b6a6e8', K: '#2a1a3a', C: '#ffd24a', L: '#5a4a8a' };
const GHOST_ROWS = [
  '...GGGGGG...',
  '..GGGGGGGG..',
  '.GGKKGGKKGG.',
  '.GGGGGGGGGG.',
  '..GGKKKKGG..',
  '...GGGGGG...',
  '..GGGGGGGG..',
  '...G.GG.G...',
  '..G..GG..G..'
];
const GHOST_PAL = { G: '#9fd4ff', K: '#16284a' };
// Лунный валун: катится тараном, глаза светятся E — топтать можно
const MOON_BOULDER_ROWS = [
  '...RRRRRR...',
  '..RRRRRRRR..',
  '.RRKRRRRKRR.',
  '.RRRRRRRRRR.',
  'RRERRRRRERRR',
  'RRRRRRRRRRRR',
  '.RRKRRRRKRR.',
  '.RRRRRRRRRR.',
  '..DRRRRRRD..',
  '...DDDDDD...'
];
const MOON_BOULDER_PAL = { R: '#9a9fb8', D: '#6a6f8a', K: '#2a2e46', E: '#7dfbff' };
// Лунный жнец: в левой руке лунный жезл (навершие-полумесяц), за спиной (справа)
// развевается красный плащ, лицо в капюшоне — нахмуренные брови, узкие глаза, клыкастая пасть.
const REAPER_ROWS = [
  '...YY...................',
  '..YYY...................',
  '.YYW....................',
  '.YYW...MMMMMM...........',
  '.YYW.MMMMMMMMMMM........',
  '..YYYMMMMMMMMMMMM.......',
  '...YSMKKMMMKKMMMMM......',
  '...YSMMKKMKKMMMMMM......',
  '...YSMMEEKEEMDMMMMRRR...',
  '...YSMMKKKKKMDMMMMRRRRR.',
  '...YSMMTKTKTMDMMMMRRRRRR',
  '...YSMMMKKKMDMMMMRRRRRr.',
  '...YTMMDMMMMMMMMDMRRRRRR',
  '...YSMMDMMMMMDMMMMRRRRRR',
  '...YSMMDMMMMDMMMMRRRRRr.',
  '...YSMMMMMMM..MMMMRRRRRr',
  '...YSMMMMM...MMMM.RRR.RR',
  '...YYMMMM...MMMM..RR..R.'
];
const REAPER_PAL = { M: '#b6a6e8', D: '#7f6cb8', K: '#241a3a', E: '#7dfbff', T: '#f4f0ff', R: '#c8243a', r: '#8a1526', Y: '#ffe66a', S: '#6f5f9e', W: '#fff6c0' };

// 7. Космический корабль
const ANDROID_ROWS = [
  '...SSSS.....',
  '..SSSSSS....',
  '..SKSSKS....',
  '..SSSSSS....',
  '...SSSS.....',
  '..SSSSSS....',
  '.SSSSSSSS...',
  '.SS.SS.SS...',
  '.SS.SS.SS...',
  '..S.SS.S....',
  '...SSSS.....',
  '...S..S.....',
  '..SS..SS....'
];
const ANDROID_PAL = { S: '#9fb4c8', K: '#ff4a3a' };
// Робот-погрузчик: манипулятор Y слева бьёт выпадом, гусеницы D — топтать можно
const LOADER_BOT_ROWS = [
  '..SSSSSS....',
  '..SKSSKS....',
  '..SSSSSS....',
  '...SSSS.....',
  'YY.SSSSSS...',
  'Y.SSSSSSSS..',
  'Y.SDDDDDDS..',
  '..SSSSSSSS..',
  '..SSSSSSSS..',
  '.DDDDDDDDDD.',
  '.DKDKDKDKDK.',
  '.DDDDDDDDDD.'
];
const LOADER_BOT_PAL = { S: '#9fb4c8', K: '#ff4a3a', Y: '#ffd24a', D: '#3a4a60' };
const DRONE_ROWS = [
  '.SSSSSSSSSSSS.',
  'SSKKSSSSSSKKSS',
  'SSSSSSSSSSSSSS',
  'CCCLLLLLSSSSS.',
  'CCCLLLLSSSSSS.',
  '...S......S...',
  '..SSS....SSS..',
  '...S......S...'
];
const DRONE_PAL = { S: '#6a7a90', K: '#7dfbff', L: '#3a4a60', C: '#ffd24a' };
const SHIPAI_ROWS = [
  '....SSSSSSSSSSSS........',
  '..SSSSSSSSSSSSSSSS......',
  '.SSSSLLLLLLLLLLSSSS.....',
  '.SSSSLKKSSSSKKLSSSS.....',
  '.SSSSLKCSSSSCKLSSSS.....',
  '.SSSSLLLLLLLLLLSSSS.....',
  '..SSSSSSSSSSSSSSSS......',
  '.SSSSSSSSSSSSSSSSSS.....',
  'SSSSS..SSSSSSSS..SSSS...',
  'SSSS...SSSSSSSS...SSS...',
  'SSS....SSSSSSSS....SS...',
  'SS.....SSS..SSS.....SS..',
  '.......SSS..SSS.........',
  '......SSSS..SSSS........',
  '.....SSSS....SSSS.......',
  '.....SSSS....SSSS.......',
  '....SSSSS....SSSSS......',
  '....SSSS......SSSS......'
];
const SHIPAI_PAL = { S: '#6a7a90', L: '#3a4a60', K: '#7dfbff', C: '#ff4a3a' };
const LASER_ROWS = [
  'RRRR',
  'LLLL',
  'LLLL',
  'RRRR'
];

// Снаряды боссов
const BONE_ROWS = [
  '.WW....WW.',
  'WWWWWWWWWW',
  'WWWWWWWWWW',
  '.WW....WW.'
];
const SHARD_ROWS = [
  '...CC...',
  '..CCCC..',
  '.CCLLCC.',
  'CCLLLLCC',
  '.CCLLCC.',
  '..CCCC..'
];
// Бластерный выстрел космических стрелков: яркий продолговатый сгусток (линия 64x16)
const BOLT_ROWS = [
  '...CCCCCCCC.....',
  '.CCWWWWWWWWCC...',
  '.CCWWWWWWWWCC...',
  '...CCCCCCCC.....'
];

// Иконки перков
const ICON_TEETH = [
  'WWWWWWWWWW',
  '.W.W.W.W.W',
  '..W.W.W.W.',
  '..........',
  '..........',
  '..W.W.W.W.',
  '.W.W.W.W.W',
  'WWWWWWWWWW'
];
const ICON_SPEED = [
  '.....YY...',
  '....YYY...',
  '...YYY....',
  '..YYYYYY..',
  '.YYYYYYY..',
  '...YYYY...',
  '....YYY...',
  '...YYY....',
  '..YYY.....',
  '.YY.......'
];
const ICON_ARMOR = [
  '.SSSSSSSS.',
  'SSSSSSSSSS',
  'SSSSWWSSSS',
  'SSSWWWWSSS',
  'SSSWWWWSSS',
  '.SSSWWSSS.',
  '..SSSSSS..',
  '...SSSS...',
  '....SS....'
];
const ICON_REGEN = [
  '.RRR..RRR.',
  'RRRRWWRRRR',
  'RRRWWWWRRR',
  'RRRRWWRRRR',
  'RRRRRRRRRR',
  '.RRRRRRRR.',
  '..RRRRRR..',
  '...RRRR...',
  '....RR....'
];
const ICON_HP = [
  '.HH...HH..',
  'HHHH.HHHH.',
  'HHWWWWWHHH',
  'HWWWWWWWHH',
  'HHWWWWWHHH',
  '.HHHHHHH..',
  '..HHHHH...',
  '...HHH....',
  '....H.....'
];
const ICON_RUN = [
  'W.......W.',
  'WW.....WW.',
  '.WW...WW..',
  '..WW.WW...',
  '...WWW....',
  '..WW.WW...',
  '.WW...WW..',
  'WW.....WW.',
  'W.......W.'
];

// Глифы экранных тач-кнопок (9x9 пикселей, масштаб PIX=4 -> 36x36)
const T_LEFT = [
  '....W....',
  '...WW....',
  '..WWW....',
  '.WWWW....',
  'WWWWWWWWW',
  '.WWWW....',
  '..WWW....',
  '...WW....',
  '....W....'
];
const T_RIGHT = [
  '....W....',
  '....WW...',
  '....WWW..',
  '....WWWW.',
  'WWWWWWWWW',
  '....WWWW.',
  '....WWW..',
  '....WW...',
  '....W....'
];
const T_JUMP = [
  '....W....',
  '...WWW...',
  '..WWWWW..',
  '.WWWWWWW.',
  'WWWWWWWWW',
  '...WWW...',
  '...WWW...',
  '...WWW...',
  '.........'
];
const T_BITE = [
  'WWWWWWWWW',
  'W.W.W.W.W',
  '.W.W.W.W.',
  '..W.W.W..',
  '.........',
  '..W.W.W..',
  '.W.W.W.W.',
  'W.W.W.W.W',
  'WWWWWWWWW'
];
const T_DOWN = [
  '.........',
  '...WWW...',
  '...WWW...',
  '...WWW...',
  'WWWWWWWWW',
  '.WWWWWWW.',
  '..WWWWW..',
  '...WWW...',
  '....W....'
];
const T_DASH = [
  '.W..W....',
  '.W..W....',
  '.W..WW...',
  '.W..WWW..',
  '.W..WWWW.',
  '.W..WWW..',
  '.W..WW...',
  '.W..W....',
  '.W..W....'
];

/* ===================== СБОРКА СПРАЙТОВ ===================== */
const BOSS_SCALE = 6;   // боссы крупные: ширина 132..156 (>2x дино), высота 108 (< высоты прыжка ~136 — перепрыгиваются)
const DINO_STAND_SPR = buildSprite(D_HEAD.concat(D_BODY, D_LEGS_A), DINO_PAL);

const SPR = {
  dinoStand: DINO_STAND_SPR,
  dinoWalkA: DINO_STAND_SPR,
  dinoWalkB: buildSprite(D_HEAD.concat(D_BODY, D_LEGS_B), DINO_PAL),
  dinoBite: buildSprite(D_HEAD_BITE.concat(padBite(D_BODY), padBite(D_LEGS_A)), DINO_PAL),
  dinoJump: buildSprite(D_HEAD.concat(D_BODY, D_LEGS_JUMP), DINO_PAL),
  dinoBiteJump: buildSprite(D_HEAD_BITE.concat(padBite(D_BODY), padBite(D_LEGS_JUMP)), DINO_PAL),
  // укус вверх (кнопка ⬆): голова поднята, пасть в небо — кадры на земле и в прыжке
  dinoUpBite: buildSprite(D_HEAD_UP_BITE.concat(D_BODY, D_LEGS_A), DINO_PAL),
  dinoUpJump: buildSprite(D_HEAD_UP_BITE.concat(D_BODY, D_LEGS_JUMP), DINO_PAL),
  frogStand: buildSprite(FROG_ROWS, FROG_PAL),
  frogAir: buildSprite(FROG_AIR_ROWS, FROG_PAL),
  slime: buildSprite(SLIME_ROWS, SLIME_PAL),
  hedgehog: buildSprite(HEDGEHOG_ROWS, HEDGEHOG_PAL),
  mushroom: buildSprite(MUSH_ROWS, MUSH_PAL),
  hornet: buildSprite(HORNET_ROWS, HORNET_PAL),
  toad: buildSprite(TOAD_ROWS, TOAD_PAL, BOSS_SCALE),
  scorpion: buildSprite(SCORPION_ROWS, SCORPION_PAL),
  skeleton: buildSprite(SKELETON_ROWS, SKELETON_PAL),
  vulture: buildSprite(VULTURE_ROWS, VULTURE_PAL),
  hyena: buildSprite(HYENA_ROWS, HYENA_PAL),
  titan: buildSprite(TITAN_ROWS, TITAN_PAL, BOSS_SCALE),
  wolf: buildSprite(WOLF_ROWS, WOLF_PAL),
  bogWolf: buildSprite(BOGWOLF_ROWS, BOGWOLF_PAL),
  golem: buildSprite(GOLEM_ROWS, GOLEM_PAL),
  wasp: buildSprite(WASP_ROWS, WASP_PAL),
  penguin: buildSprite(PENGUIN_ROWS, PENGUIN_PAL),
  wyrm: buildSprite(WYRM_ROWS, WYRM_PAL, BOSS_SCALE),
  // новые биомы
  lavaImp: buildSprite(LAVA_IMP_ROWS, LAVA_IMP_PAL),
  magmaBat: buildSprite(MAGMA_BAT_ROWS, MAGMA_BAT_PAL),
  salamander: buildSprite(SALAMANDER_ROWS, SALAMANDER_PAL),
  ifrit: buildSprite(IFRIT_ROWS, IFRIT_PAL, BOSS_SCALE),
  sandWorm: buildSprite(SAND_WORM_ROWS, SAND_WORM_PAL),
  duneCrab: buildSprite(DUNE_CRAB_ROWS, DUNE_CRAB_PAL),
  duneHawk: buildSprite(DUNE_HAWK_ROWS, DUNE_HAWK_PAL),
  colossus: buildSprite(COLOSSUS_ROWS, COLOSSUS_PAL, BOSS_SCALE),
  fspider: buildSprite(FSPIDER_ROWS, FSPIDER_PAL),
  treant: buildSprite(TREANT_ROWS, TREANT_PAL),
  firefly: buildSprite(FIREFLY_ROWS, FIREFLY_PAL),
  elder: buildSprite(ELDER_ROWS, ELDER_PAL, BOSS_SCALE),
  troll: buildSprite(TROLL_ROWS, TROLL_PAL),
  eagle: buildSprite(EAGLE_ROWS, EAGLE_PAL),
  rockling: buildSprite(ROCKLING_ROWS, ROCKLING_PAL),
  skyrage: buildSprite(SKYRAGE_ROWS, SKYRAGE_PAL, BOSS_SCALE),
  acidSlug: buildSprite(ACID_SLUG_ROWS, ACID_SLUG_PAL),
  toxicFly: buildSprite(TOXIC_FLY_ROWS, TOXIC_FLY_PAL),
  acidBeetle: buildSprite(ACID_BEETLE_ROWS, ACID_BEETLE_PAL),
  hydra: buildSprite(HYDRA_ROWS, HYDRA_PAL, BOSS_SCALE),
  moonAlien: buildSprite(MOON_ALIEN_ROWS, MOON_ALIEN_PAL),
  ghost: buildSprite(GHOST_ROWS, GHOST_PAL),
  moonBoulder: buildSprite(MOON_BOULDER_ROWS, MOON_BOULDER_PAL),
  reaper: buildSprite(REAPER_ROWS, REAPER_PAL, BOSS_SCALE),
  android: buildSprite(ANDROID_ROWS, ANDROID_PAL),
  drone: buildSprite(DRONE_ROWS, DRONE_PAL),
  loaderBot: buildSprite(LOADER_BOT_ROWS, LOADER_BOT_PAL),
  shipai: buildSprite(SHIPAI_ROWS, SHIPAI_PAL, BOSS_SCALE),
  bone: buildSprite(BONE_ROWS, { W: '#efeadb' }),
  shard: buildSprite(SHARD_ROWS, { C: '#a8e0ff', L: '#eaf8ff' }),
  feather: buildSprite(SHARD_ROWS, { C: '#e8b23a', L: '#fff0b0' }),   // перо-снаряд орла
  spore: buildSprite(SHARD_ROWS, { C: '#8fe07a', L: '#e2ffcc' }),   // снаряд гриба
  ember: buildSprite(SHARD_ROWS, { C: '#ff7a2a', L: '#ffe07a' }),
  sand: buildSprite(SHARD_ROWS, { C: '#c98a3a', L: '#ffe0a0' }),
  acid: buildSprite(SHARD_ROWS, { C: '#9ee03a', L: '#e9ffb0' }),
  laser: buildSprite(LASER_ROWS, { R: '#ff4a6a', L: '#7dfbff' }),
  bolt: buildSprite(BOLT_ROWS, { C: '#7dfbff', W: '#ffffff' }),          // бластер дрона (корабль)
  moonBolt: buildSprite(BOLT_ROWS, { C: '#c8a8ff', W: '#ffffff' }),     // бластер пришельца (луна)
  rock: buildSprite(SHARD_ROWS, { C: '#8a98ab', L: '#d6e0ec' }),          // камень горного камнемёта
  iconTeeth: buildSprite(ICON_TEETH, { W: '#f3f6ff' }),
  iconSpeed: buildSprite(ICON_SPEED, { Y: '#ffd84a' }),
  iconArmor: buildSprite(ICON_ARMOR, { S: '#7fa8d8', W: '#eaf3ff' }),
  iconRegen: buildSprite(ICON_REGEN, { R: '#e34b5a', W: '#ffe9ec' }),
  iconHp: buildSprite(ICON_HP, { H: '#e34b5a', W: '#ffffff' }),
  iconRun: buildSprite(ICON_RUN, { W: '#8fe6a0' }),
  heart: buildSprite(ICON_REGEN, { R: '#e34b5a', W: '#ffe9ec' }, 2),
  mini: {
    dmg: buildSprite(ICON_TEETH, { W: '#f3f6ff' }, 2),
    speed: buildSprite(ICON_SPEED, { Y: '#ffd84a' }, 2),
    armor: buildSprite(ICON_ARMOR, { S: '#7fa8d8', W: '#eaf3ff' }, 2),
    regen: buildSprite(ICON_REGEN, { R: '#e34b5a', W: '#ffe9ec' }, 2),
    hp: buildSprite(ICON_HP, { H: '#3fbf6a', W: '#ffffff' }, 2),
    run: buildSprite(ICON_RUN, { W: '#8fe6a0' }, 2)
  },
  touch: {
    left: buildSprite(T_LEFT, { W: '#dfe9f2' }),
    right: buildSprite(T_RIGHT, { W: '#dfe9f2' }),
    jump: buildSprite(T_JUMP, { W: '#8fe6a0' }),
    up: buildSprite(T_JUMP, { W: '#ffd85a' }),      // ⬆ — прыжок с укусом вверх (только у дино)
    down: buildSprite(T_DOWN, { W: '#ff9a6a' }),
    bite: buildSprite(T_BITE, { W: '#ffd85a' }),
    dash: buildSprite(T_DASH, { W: '#7dfbff' })
  }
};

