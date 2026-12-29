/* МОДЕЛЬ ГЕРОЯ: «ВОИН 3» — детальный рыцарь: красный плюмаж и плащ,
   закрытый шлем с золотым ободом, латы, зелёный табард, большой меч справа.
   Арт 56x64 (высокая детализация) — в игре сжимается множителем size (0.5625):
   scale 1 -> спрайт 112x128 px, size 0.5625 -> 63x72 px (рост обычного героя).
   Кадры: idle (2). walk/attack идут по тем же кадрам с ускоренным fps.
   Символы палитры: K — контур, r/R/P — красный (плюмаж/плащ),
   A/B/C/N/n — сталь, M/W/m — клинок, D/T/L/l — кожа и сапоги,
   S/s — лицо, E — забрало, H/Y — золото, G — зелень (табард). */

const W3_IDLE_A = [
  '........................................................',
  '........................................................',
  '........................................................',
  '..............KK........................................',
  '...........KKKrrKK......................................',
  '............KRrrPrK.....................................',
  '.............KRRRPrKK...................................',
  '............KKKrRRPPrKK...KKKKK.........................',
  '.........KKKrrrrrRRRPRRKKKAAAAAKK.......................',
  '...........KKKrrrrrrRRRKACCCCCCAAKK.....................',
  '..............KKKKrrrrKACCCCCCCCCAAK....................',
  '..................KKKKCCCCCCCCCCCCCAK...................',
  '.....................KCCCCCCCCCCCCCAK...................',
  '.....................KCCCCCCCCCCCCCAAK..................',
  '....................KACCCCCCCCCCCCCCAK..................',
  '....................KACCCAAAAKHHHHHHKK..................',
  '...................KAACAAAAAKKEEEEEEKK..................',
  '...................KAACAAAABKKEEEEEEBK..................',
  '....................KAACCBBKKKKKKKKKBK..................',
  '....................KAAABCCCKKKKKKKKBK..................',
  '.....................KAAABBBCCCKKBBBB...................',
  '......................KKDDDDDDDDBBBB....................',
  '........................DDDDDDDDBBAK....................',
  '......................K..KKAAAAKKKK.....................',
  '....................KKAKK.KSSSKKKrKKKK..................',
  '..................KKAACAAKKKKSsK.KKBBKKK................',
  '........KK.......KAACCCCAAAKBKKKKBBCCBKKK...............',
  '.......KDDKKKK..KACCCCCCCCAKABBBKCCAAABBK...............',
  '.......KCCCDDDKKKAACYYCCCCAKAAABTTAYYAABKK..............',
  '......KHAAACCCADKDACYYCYYAAKHCAATTAYYAABKK..............',
  '......CABBBAAAADKADACCCYYAAKCHHAKBAAAABBKrK.............',
  '.....KAANnnBBBHDKKKDCCCCCAAKTTTTKBAKKKBBKrK.............',
  '.....KABNNNNNBADKKBKKKADDDAKTBBBKKKAAAKBKrrK............',
  '.....KABNNKNNBADKKBBBKDAAKKCCBBYYKACAAKKPrrK............',
  '.....KABNYYYNBADDKBBBKKKKCCYYYBYYKAACYAKPrrK............',
  '.....KABKYYYKBAADKBBBBHACCCYYYBBDBKAACYTPrrK............',
  '.....KABNKTKNBAADKBBBBHACCCYYYBBDBKAAATYTrrK............',
  '.....KABNKTKNBAADKKKKBKHCCCCCBBBBDKAAAATYrrK............',
  '....KDABNNKNnBAADKKLKBKHCCCCCBBBBDKAAAAKKKK.............',
  '....KDABnNNnnBAADKKLKKBHAGCCCBBGBBBKAAAKLKY.............',
  '....KDABnGGGBAHDKKKKK.KAGGGCCBGGGBBKKKAKLKK.............',
  '....KDAABGGGAAADK.KBK.KBBGGGGGGGABKKrrKKKKK.............',
  '....KDDAABnBAADK...K..KBBBAGGGABBBK.KrRrrKMKK...........',
  '....KDDDAABAAADK.....KTTTTTKKKKTTTK.KrrrrKMWmK..........',
  '.....KDDAHAAADK......KDDDDDKYYKDDDK..KrrrKKWmK..........',
  '......KDDADDDDK......KDDDDDKYYKDDDK..KrrK.KMWK..........',
  '.......KDDDDKK.......KKKKKKKKKKKKKK...KK..KMWmK.........',
  '........KDKK.........KAAAAAKKBBBBBK...K...KmWmK.........',
  '.........K...........KCCCCAKKAAAABK.......KmWmK.........',
  '.....................KAAACAKKBBBABK........KMWK.........',
  '.....................KATTCAKKBGGABK........KMWK.........',
  '.....................KATTAAKKBGGABK........KmWK.........',
  '.....................KAACAAKKBBBABK........KmMmK........',
  '.....................KAACAAKKBBBABK.........KmmK........',
  '.....................KAACAAKKBBBABK.........KmmK........',
  '.....................KAAAAAKKBBBBBK.........KmmK........',
  '....................KKKKKKKKKKKKKKKK.........KmK........',
  '...................KLLLLLLK.KKllllllK........KK.........',
  '...................KLLLLLLLKKKllllllK.........K.........',
  '..................KLLLLLLLLKKllllllllK..................',
  '.................KLLLLLLLLLKKllllllllK..................',
  '.................KLLLLLLLLK.KlllllllK...................',
  '..................KKKKKKKK...KKKKKKKK...................',
  '..................KKKKKKKK...KKKKKKKK...................'
];

const W3_IDLE_B = [
  '........................................................',
  '........................................................',
  '........................................................',
  '..............KK........................................',
  '...........KKKrrKK......................................',
  '............KRrrPrK.....................................',
  '.............KRRRPrKK...................................',
  '............KKKrRRPPrKK.................................',
  '.........KKKrrrrrRRRPRRKK.KKKKK.........................',
  '...........KKKrrrrrrRRRKKKAAAAAKK.......................',
  '..............KKKKrrrrRKACCCCCCAAKK.....................',
  '..................KKKKKACCCCCCCCCAAK....................',
  '......................CCCCCCCCCCCCCAK...................',
  '.....................KCCCCCCCCCCCCCAK...................',
  '.....................KCCCCCCCCCCCCCAAK..................',
  '....................KACCCCCCCCCCCCCCAK..................',
  '....................KACCCAAAAKHHHHHHKK..................',
  '...................KAACAAAAAKKEEEEEEKK..................',
  '...................KAACAAAABKKEEEEEEBK..................',
  '....................KAACCBBKKKKKKKKKBK..................',
  '....................KAAABCCCKKKKKKKKBK..................',
  '.....................KAAABBBCCCKKBBBB...................',
  '......................KKDDDDDDDDBBBB....................',
  '........................DDDDDDDDBBAK....................',
  '......................K..KKAAAAKKKK.....................',
  '....................KKAKK.KSSSKK.KKKKK..................',
  '..................KKAACAAKKKKSsK.KKBBKKK................',
  '........KK.......KAACCCCAAAKBKKKKBBCCBKKK...............',
  '.......KDDKKKK..KACCCCCCCCAKABBBKCCAAABBK...............',
  '.......KCCCDDDKKKAACYYCCCCAKAAABTTAYYAABKK..............',
  '......KHAAACCCADKDACYYCYYAAKHCAATTAYYAABKrK.............',
  '......CABBBAAAADKADACCCYYAAKCHHAKBAAAABBKrK.............',
  '.....KAANnnBBBHDKKKDCCCCCAAKTTTTKBAKKKBBKrrK............',
  '.....KABNNNNNBADKKBKKKADDDAKTBBBKKKAAAKBKrrK............',
  '.....KABNNKNNBADKKBBBKDAAKKCCBBYYKACAAKKPrrK............',
  '.....KABNYYYNBADDKBBBKKKKCCYYYBYYKAACYAKPrrK............',
  '.....KABKYYYKBAADKBBBBHACCCYYYBBDBKAACYTPrrK............',
  '.....KABNKTKNBAADKBBBBHACCCYYYBBDBKAAATYTrrK............',
  '.....KABNKTKNBAADKKKKBKHCCCCCBBBBDKAAAATYrK.............',
  '....KDABNNKNnBAADKKLKBKHCCCCCBBBBDKAAAAKKKK.............',
  '....KDABnNNnnBAADKKLKKBHAGCCCBBGBBBKAAAKLKY.............',
  '....KDABnGGGBAHDKKKKK.KAGGGCCBGGGBBKKKAKLKK.............',
  '....KDAABGGGAAADK.KBK.KBBGGGGGGGABK.KrKKKKK.............',
  '....KDDAABnBAADK...K..KBBBAGGGABBBK.KrrrrKMKK...........',
  '....KDDDAABAAADK.....KTTTTTKKKKTTTK..KrrrKMWmK..........',
  '.....KDDAHAAADK......KDDDDDKYYKDDDK..KrrK.KWmK..........',
  '......KDDADDDDK......KDDDDDKYYKDDDK...KK..KMWK..........',
  '.......KDDDDKK.......KKKKKKKKKKKKKK...K...KMWmK.........',
  '........KDKK.........KCCCCAKKAAAABK.......KmWmK.........',
  '.........K...........KAAACAKKBBBABK.......KmWmK.........',
  '.....................KATTCAKKBGGABK........KMWK.........',
  '.....................KATTAAKKBGGABK........KMWK.........',
  '.....................KAACAAKKBBBABK........KmWK.........',
  '.....................KAACAAKKBBBABK........KmMmK........',
  '.....................KAACAAKKBBBABK.........KmmK........',
  '.....................KAAAAAKKBBBBBK.........KmmK........',
  '....................KKKKKKKKKKKKKKKK........KmmK........',
  '...................KLLLLLLK.KKllllllK........KmK........',
  '...................KLLLLLLLKKKllllllK........KK.........',
  '..................KLLLLLLLLKKllllllllK........K.........',
  '.................KLLLLLLLLLKKllllllllK..................',
  '.................KLLLLLLLLK.KlllllllK...................',
  '..................KKKKKKKK...KKKKKKKK...................',
  '..................KKKKKKKK...KKKKKKKK...................'
];

RPGModel('warrior3', {
  name: 'ВОИН 3',
  kind: 'hero',
  scale: 1,                                   // 1 арт-пиксель = 2 px (множитель героев) -> спрайт 112x128
  size: 0.5625,                               // сжатие при отрисовке -> 63x72 px (рост обычного героя)

  pal: {
    K: '#151119',                             // контур
    r: '#8c2f2f',                             // тёмно-красный (плюмаж/плащ)
    R: '#c23b3f',                             // красный
    P: '#e26a66',                             // алый блик
    A: '#7d8aa2',                             // сталь
    B: '#3f4759',                             // тёмная сталь
    C: '#b7c4d8',                             // блик стали
    N: '#9aa7bd',                             // светлый металл
    n: '#5a6076',                             // тёмный металл
    M: '#d5e0f0',                             // клинок
    W: '#eef4ff',                             // блик клинка
    m: '#9aa7bd',                             // тень клинка
    D: '#6a4a33',                             // кожа
    T: '#8a5a2c',                             // коричневая кожа
    L: '#7a4a2f',                             // сапоги
    l: '#4a2f20',                             // тень сапог
    S: '#d9a066',                             // лицо
    s: '#a97a4a',                             // тень лица
    E: '#1f2430',                             // забрало
    H: '#d8a43a',                             // золото
    Y: '#e6c24a',                             // яркое золото
    G: '#4f7a44'                              // зелень (табард)
  },

  fps: {
    idle: 2.5,
    walk: 9,
    attack: 11
  },

  frames: {
    idle: [W3_IDLE_A, W3_IDLE_B],
    walk: [W3_IDLE_A, W3_IDLE_B],             // бег и удар — те же кадры, но чаще (своего арта пока нет)
    attack: [W3_IDLE_A, W3_IDLE_B]
  }
});
