/* ===================== «РОЛЕВАЯ»: ТАБЛИЦЫ ===================== */
// Числа героев/монстров/босса — здесь; правятся в «Редакторе персонажей» (сохраняются в localStorage).
// Характеристики: СИЛА (физ. урон ближнего боя), ЛОВКОСТЬ (урон лучника, крит, скорость атаки),
// ИНТЕЛЛЕКТ (магия мага и целителя, мана), ЖИВУЧЕСТЬ (здоровье, броня). Формулы — в party.js (heroStats).
const RPG_STATS = [
  { id: 'str', name: 'СИЛА', desc: '+2.5% физ. урона (воин, целитель), +0.2 брони' },
  { id: 'dex', name: 'ЛОВКОСТЬ', desc: '+3% урона лучника, +0.6% крита, +0.8% скорости атаки' },
  { id: 'int', name: 'ИНТЕЛЛЕКТ', desc: '+5% урона магии, +5 маны' },
  { id: 'vit', name: 'ЖИВУЧЕСТЬ', desc: '+9 здоровья, +0.4 брони' }
];

// ---- Классы героев. basic — обычная атака; abilities — ПУЛ ИЗ 10 УМЕНИЙ (клавиши Q/E/R).
// Герой начинает с ОДНОЙ основной абилкой (abilities[0]); каждые 3 уровня даётся выбор:
// выучить новую (в свободный слот) или УСИЛИТЬ изученную (ранг 1..5: +25% силы, −8% КД за ранг).
// kind: melee/cleave — конус, dash — рывок, shot/bolt/volley — снаряд(ы), fireball — взрыв по площади,
// nova — площадь вокруг героя (может оглушать stun / замедлять slow), heal — лечение отряда,
// buff — БАФФ отряду (buff: {dmg, armor, speed, regen, dur}), shield — щит-поглощение (shield — доля HP).
// selfHeal — лечение себя долей здоровья при ударе; blest — +50% по нежити; mag — урон от ИНТЕЛЛЕКТА. ----
// Скорость бега (speed, тайлов/с) и снарядов СОГЛАСОВАНЫ с размером спрайтов: герой 72 px (≈1.1 тайла)
// при 5.5–6.1 тайла/с пробегает ~5 своих ростов в секунду — бег, а не «плетение»; босс (144 px) — 3.4.
const HERO_CLASSES = {
  warrior: {
    id: 'warrior', name: 'ВОИН', model: 'warrior', role: 'БЛИЖНИЙ БОЙ',
    desc: 'Щит и меч: крепкий, рубит в упор, рывком догоняет врага. Умеет «УКРЕПЛЕНИЕ» и боевые кличи (баффы). Получает на 15% меньше урона.',
    dmg: 9, mag: 0, speed: 5.8, range: 1.55, armorMul: 0.85,
    base: { str: 9, dex: 5, int: 3, vit: 9 }, grow: { str: 2, dex: 1, int: 0, vit: 1 },
    basic: { kind: 'melee', mult: 1.0, cd: 0.55, arc: 1.55, range: 1.55 },
    abilities: [
      { id: 'cleave', name: 'РАССЕКАЮЩИЙ', kind: 'cleave', mult: 1.0, cd: 2.0, mp: 8, range: 2.4, arc: 2.2, targets: 4,
        desc: 'Широкий удар по всем врагам перед собой.' },
      { id: 'dash', name: 'РЫВОК', kind: 'dash', mult: 1.8, cd: 7.0, mp: 10, range: 4.6,
        desc: 'Рывок к цели, удар по всем на пути.' },
      { id: 'fortify', name: 'УКРЕПЛЕНИЕ', kind: 'buff', cd: 14, mp: 10, buff: { armor: 0.45, regen: 3, dur: 8 },
        desc: 'Стойка: +45% брони и +3 HP/с отряду на 8 с.' },
      { id: 'cry', name: 'БОЕВОЙ КЛИЧ', kind: 'buff', cd: 16, mp: 12, buff: { dmg: 0.3, speed: 0.15, dur: 7 },
        desc: 'Клич: +30% урона и +15% бега отряду на 7 с.' },
      { id: 'stomp', name: 'ЗЕМЛЕТРЯСЕНИЕ', kind: 'nova', mult: 1.3, cd: 10, mp: 14, radius: 2.3, stun: 1.4,
        desc: 'Удар по земле: урон и оглушение врагов вокруг.' },
      { id: 'whirl', name: 'ВИХРЬ', kind: 'cleave', mult: 1.35, cd: 6, mp: 12, range: 1.75, arc: 3.14, targets: 8,
        desc: 'Круговой удар по всем врагам вокруг.' },
      { id: 'bash', name: 'УДАР ЩИТОМ', kind: 'melee', mult: 1.9, cd: 7, mp: 10, range: 1.5, arc: 1.3, stun: 1.6,
        desc: 'Тяжёлый удар, оглушает цель на 1.6 с.' },
      { id: 'axe', name: 'МЕТАТЕЛЬНЫЙ ТОПОР', kind: 'shot', mult: 1.4, cd: 5, mp: 8, range: 5.2, proj: 'arrow',
        speed: 15, pierce: 1, desc: 'Топор летит и пробивает до 2 врагов.' },
      { id: 'harvest', name: 'КРОВАВАЯ ЖАТВА', kind: 'cleave', mult: 1.6, cd: 8, mp: 10, range: 2.0, arc: 1.9,
        targets: 5, selfHeal: 0.1, desc: 'Удар, лечащий воина на 10% здоровья.' },
      { id: 'banner', name: 'ЗНАМЯ ВОЙНЫ', kind: 'buff', cd: 20, mp: 16, buff: { armor: 0.25, dmg: 0.25, dur: 10 },
        desc: 'Знамя: +25% брони и урона отряду на 10 с.' }
    ]
  },
  archer: {
    id: 'archer', name: 'ЛУЧНИК', model: 'archer', role: 'ДАЛЬНИЙ БОЙ',
    desc: 'Стрелы издалека, высокий крит. Урон автоатак и умений растёт от ЛОВКОСТИ.',
    dmg: 8, mag: 0, speed: 6.1, range: 6.2, armorMul: 1.0, dmgStat: 'dex',   // урон лучника — от ЛОВКОСТИ
    base: { str: 6, dex: 9, int: 4, vit: 7 }, grow: { str: 1, dex: 2, int: 0, vit: 1 },
    basic: { kind: 'shot', mult: 1.0, cd: 0.6, range: 6.2, proj: 'arrow', speed: 17 },
    abilities: [
      { id: 'volley', name: 'ЗАЛП', kind: 'volley', mult: 0.75, cd: 4.5, mp: 8, range: 6.0, count: 3, spread: 0.42,
        proj: 'arrow', speed: 17, desc: 'Три стрелы веером.' },
      { id: 'pierce', name: 'ПРОНЗАЮЩАЯ СТРЕЛА', kind: 'shot', mult: 1.9, cd: 6.5, mp: 10, range: 8.5, proj: 'arrow',
        speed: 21, pierce: 4, desc: 'Стрела пробивает до 4 врагов.' },
      { id: 'rain', name: 'ДОЖДЬ СТРЕЛ', kind: 'nova', mult: 1.4, cd: 9, mp: 16, radius: 3.4,
        desc: 'Ливень стрел по площади вокруг стрелка.' },
      { id: 'hunt', name: 'ОХОТА НА ЗВЕРЯ', kind: 'shot', mult: 1.4, cd: 5, mp: 8, range: 7.0, proj: 'arrow',
        speed: 18, slow: 2.2, desc: 'Стрела замедляет цель на 2.2 с.' },
      { id: 'eagle', name: 'ОРЛИНЫЙ ГЛАЗ', kind: 'buff', cd: 14, mp: 12, buff: { dmg: 0.35, dur: 7 },
        desc: 'Сосредоточение: +35% урона на 7 с.' },
      { id: 'roll', name: 'КУВЫРОК', kind: 'dash', mult: 0.8, cd: 6, mp: 6, range: 3.8,
        desc: 'Отскок-рывок с ударом по всем на пути.' },
      { id: 'fan', name: 'ВЕЕР СМЕРТИ', kind: 'volley', mult: 0.6, cd: 8, mp: 14, range: 5.5, count: 6, spread: 0.85,
        proj: 'arrow', speed: 16, desc: 'Шесть стрел широким веером.' },
      { id: 'horn', name: 'ОХОТНИЧИЙ ГОРН', kind: 'buff', cd: 18, mp: 14, buff: { dmg: 0.2, speed: 0.2, dur: 8 },
        desc: 'Горн: +20% урона и бега отряду на 8 с.' },
      { id: 'barrage', name: 'ШКВАЛ', kind: 'volley', mult: 0.9, cd: 7, mp: 12, range: 6.5, count: 4, spread: 0.28,
        proj: 'arrow', speed: 24, pierce: 1, desc: 'Четыре быстрые стрелы насквозь.' },
      { id: 'trap', name: 'КАПКАН', kind: 'nova', mult: 0.9, cd: 10, mp: 12, radius: 2.2, slow: 3.2, stun: 0.8,
        desc: 'Капкан под ногами: замедляет и стопорит врагов.' }
    ]
  },
  mage: {
    id: 'mage', name: 'МАГ', model: 'mage', role: 'МАГИЯ ПО ПЛОЩАДИ',
    desc: 'Огненный шар взрывается по площади, ледяная нова замедляет врагов.',
    dmg: 4, mag: 9, speed: 5.5, range: 5.8, armorMul: 1.0,
    base: { str: 3, dex: 5, int: 10, vit: 6 }, grow: { str: 0, dex: 1, int: 2, vit: 1 },
    basic: { kind: 'bolt', mult: 0.9, cd: 0.75, range: 5.8, proj: 'fire', speed: 12, mag: true },
    abilities: [
      { id: 'fireball', name: 'ОГНЕННЫЙ ШАР', kind: 'fireball', mult: 1.7, cd: 5.0, mp: 14, range: 7.0, proj: 'fireball',
        speed: 11, blast: 1.4, mag: true, desc: 'Взрыв по площади 1.4 тайла (урон от ИНТЕЛЛЕКТА).' },
      { id: 'nova', name: 'ЛЕДЯНАЯ НОВА', kind: 'nova', mult: 1.1, cd: 8.0, mp: 12, radius: 2.5, slow: 2.5, mag: true,
        desc: 'Волна холода вокруг мага, замедляет врагов.' },
      { id: 'lightning', name: 'МОЛНИЯ', kind: 'bolt', mult: 1.5, cd: 5, mp: 12, range: 8.0, proj: 'fire', speed: 19,
        pierce: 3, mag: true, desc: 'Разряд пробивает до 4 врагов в линию.' },
      { id: 'blink', name: 'МГНОВЕННЫЙ ШАГ', kind: 'dash', mult: 0.4, cd: 7, mp: 8, range: 4.5, mag: true,
        desc: 'Рывок сквозь пространство с уроном по пути.' },
      { id: 'meteor', name: 'МЕТЕОР', kind: 'fireball', mult: 2.2, cd: 9, mp: 20, range: 8.0, proj: 'fireball',
        speed: 9, blast: 2.4, mag: true, desc: 'Огромный взрыв по площади 2.4 тайла.' },
      { id: 'iceShield', name: 'ЛЕДЯНОЙ ЩИТ', kind: 'shield', cd: 16, mp: 14, shield: 0.35, dur: 10, mag: true,
        desc: 'Щит поглощает 35% здоровья мага 10 с.' },
      { id: 'flameCloak', name: 'ПЛАМЕННЫЙ ДОСПЕХ', kind: 'buff', cd: 16, mp: 12,
        buff: { armor: 0.3, dmg: 0.2, dur: 8 }, desc: 'Доспех из пламени: +30% брони и +20% урона.' },
      { id: 'frostArmor', name: 'ЛЕДЯНАЯ БРОНЯ', kind: 'buff', cd: 14, mp: 12, buff: { armor: 0.4, dur: 8 },
        desc: 'Броня из льда: +40% брони отряду на 8 с.' },
      { id: 'wave', name: 'ВЗРЫВНАЯ ВОЛНА', kind: 'nova', mult: 1.8, cd: 9, mp: 16, radius: 3.0, mag: true,
        desc: 'Мощная волна по площади 3 тайла.' },
      { id: 'drain', name: 'ВЫТЯГИВАНИЕ ЖИЗНИ', kind: 'bolt', mult: 1.3, cd: 4, mp: 6, range: 6.5, proj: 'dark',
        speed: 13, mag: true, selfHeal: 0.08, desc: 'Луч тьмы лечит мага на 8% здоровья.' }
    ]
  },
  cleric: {
    id: 'cleric', name: 'ЦЕЛИТЕЛЬ', model: 'cleric', role: 'ПОДДЕРЖКА',
    desc: 'Святой луч жжёт нежить, «Исцеление» лечит весь отряд, а баффы («Благословение», «Святилище», «Щит веры») усиливают отряд.',
    dmg: 5, mag: 7, speed: 5.6, range: 5.5, armorMul: 0.95,
    base: { str: 4, dex: 5, int: 8, vit: 8 }, grow: { str: 0, dex: 1, int: 2, vit: 1 },
    basic: { kind: 'bolt', mult: 0.85, cd: 0.8, range: 5.5, proj: 'holy', speed: 13.5, mag: true },
    abilities: [
      { id: 'smite', name: 'КАРА', kind: 'bolt', mult: 1.6, cd: 5.0, mp: 12, range: 6.5, proj: 'holy', speed: 15,
        mag: true, blest: true, desc: 'Святой удар: +50% урона по нежити.' },
      { id: 'heal', name: 'ИСЦЕЛЕНИЕ', kind: 'heal', cd: 9.0, mp: 16, amount: 0.4,
        desc: 'Лечит весь отряд на 40% здоровья.' },
      { id: 'bless', name: 'БЛАГОСЛОВЕНИЕ', kind: 'buff', cd: 14, mp: 14, buff: { dmg: 0.3, dur: 9 },
        desc: 'БАФФ: +30% урона отряду на 9 с.' },
      { id: 'sanctuary', name: 'СВЯТИЛИЩЕ', kind: 'buff', cd: 16, mp: 14, buff: { armor: 0.5, regen: 3, dur: 9 },
        desc: 'БАФФ: +50% брони и +3 HP/с отряду на 9 с.' },
      { id: 'faithShield', name: 'ЩИТ ВЕРЫ', kind: 'shield', cd: 18, mp: 16, shield: 0.3, dur: 12, party: true,
        desc: 'Щит поглощает 30% здоровья каждого героя отряда.' },
      { id: 'holyWave', name: 'СВЯТАЯ ВОЛНА', kind: 'nova', mult: 1.3, cd: 8, mp: 14, radius: 2.8, mag: true,
        blest: true, desc: 'Свет вокруг целителя: урон и +50% по нежити.' },
      { id: 'judgement', name: 'СУД', kind: 'bolt', mult: 2.2, cd: 8, mp: 16, range: 7.5, proj: 'holy', speed: 17,
        mag: true, blest: true, desc: 'Тяжёлый святой удар по одной цели.' },
      { id: 'livingWater', name: 'ЖИВАЯ ВОДА', kind: 'buff', cd: 14, mp: 12, buff: { regen: 6, dur: 8 },
        desc: 'БАФФ: +6 HP/с отряду на 8 с.' },
      { id: 'hammer', name: 'МОЛОТ СВЕТА', kind: 'melee', mult: 1.7, cd: 6, mp: 10, range: 1.6, arc: 1.5,
        mag: true, stun: 1.2, blest: true, desc: 'Удар молотом света, оглушает на 1.2 с.' },
      { id: 'haste', name: 'БОЖЕСТВЕННАЯ ПОСТУПЬ', kind: 'buff', cd: 18, mp: 14, buff: { speed: 0.3, dmg: 0.15, dur: 8 },
        desc: 'БАФФ: +30% бега и +15% урона отряду на 8 с.' }
    ]
  }
};
const HERO_ORDER = ['warrior', 'archer', 'mage', 'cleric'];


// ---- 11 видов монстров (включая НЕКРОМАНТА, поднимающего нежить). kind: melee — ближний бой, ranged — держит дистанцию и стреляет,
// brute — медленный тяжёлый удар с долгим замахом. undead — нежить (святая магия бьёт сильнее).
// Скорости (тайлов/с) кратны росту спрайтов: зомби 2.1 (медленный, но не стоит), скелет 3.5, упырь 5.2,
// бес 5.8, мышь 6.4; снаряды монстров 11–12.5 — быстрее бегущего героя (5.5–6.1).
const MONSTERS = {
  zombie:     { name: 'ЗОМБИ', model: 'zombie', hp: 36, dmg: 6, speed: 2.1, range: 1.25, kind: 'melee',
                atkCd: 1.5, windup: 0.45, xp: 12, gold: 5, loot: { bone: 1 }, undead: true },
  skeleton:   { name: 'СКЕЛЕТ-МЕЧНИК', model: 'skeleton', hp: 30, dmg: 8, speed: 3.5, range: 1.3, kind: 'melee',
                atkCd: 1.15, windup: 0.32, xp: 15, gold: 7, loot: { bone: 1, iron: 1 }, undead: true },
  skelArcher: { name: 'СКЕЛЕТ-ЛУЧНИК', model: 'skelArcher', hp: 24, dmg: 7, speed: 3.0, range: 6.0, kind: 'ranged',
                atkCd: 1.9, windup: 0.4, proj: 'bone', pspeed: 12.5, keep: 4.2, xp: 18, gold: 8,
                loot: { bone: 1 }, undead: true },
  ghoul:      { name: 'УПЫРЬ', model: 'ghoul', hp: 28, dmg: 8, speed: 5.2, range: 1.25, kind: 'melee',
                atkCd: 1.0, windup: 0.24, xp: 16, gold: 6, loot: { hide: 1 }, undead: true },
  imp:        { name: 'БЕС', model: 'imp', hp: 20, dmg: 5, speed: 5.8, range: 1.15, kind: 'melee',
                atkCd: 0.9, windup: 0.2, xp: 13, gold: 6, loot: { essence: 1 } },
  demon:      { name: 'ДЕМОН', model: 'demon', hp: 78, dmg: 13, speed: 3.0, range: 1.5, kind: 'melee',
                atkCd: 1.5, windup: 0.42, xp: 34, gold: 15, loot: { essence: 1, iron: 1, crystal: 1 } },
  spider:     { name: 'ЯДОВИТЫЙ ПАУК', model: 'spider', hp: 24, dmg: 6, speed: 4.2, range: 5.2, kind: 'ranged',
                atkCd: 1.7, windup: 0.35, proj: 'venom', pspeed: 11.5, keep: 3.6, xp: 16, gold: 6, loot: { hide: 1 } },
  bat:        { name: 'ПЕЩЕРНАЯ МЫШЬ', model: 'bat', hp: 15, dmg: 4, speed: 6.4, range: 1.0, kind: 'melee',
                atkCd: 0.9, windup: 0.18, xp: 9, gold: 4, loot: {}, fly: true },
  cultist:    { name: 'ТЁМНЫЙ КУЛЬТИСТ', model: 'cultist', hp: 32, dmg: 10, speed: 2.8, range: 6.4, kind: 'ranged',
                atkCd: 2.0, windup: 0.45, proj: 'dark', pspeed: 11, keep: 4.6, xp: 24, gold: 12,
                loot: { essence: 1, crystal: 1 }, undead: true },
  ogre:       { name: 'ОГР-ГРОМИЛА', model: 'ogre', hp: 120, dmg: 17, speed: 1.9, range: 1.7, kind: 'brute',
                atkCd: 2.2, windup: 0.7, xp: 42, gold: 20, loot: { iron: 2, hide: 1, crystal: 1 } },
  // НЕКРОМАНТ: держит дистанцию, бьёт тёмной магией и ПОДНИМАЕТ зомби/скелетов (raise: виды, КД, лимит свиты)
  necromancer: { name: 'НЕКРОМАНТ', model: 'necromancer', hp: 46, dmg: 9, speed: 2.6, range: 6.0, kind: 'ranged',
                atkCd: 2.2, windup: 0.5, proj: 'dark', pspeed: 11, keep: 4.8, xp: 30, gold: 14,
                loot: { bone: 2, essence: 2, crystal: 1 }, undead: true,
                raise: { types: ['zombie', 'skeleton'], cd: 7.0, n: 1, cap: 5, range: 7.5 } },
  // ВОЙСКА ТОРГАРДА (вражеское королевство): стандартные модели воина и лучника в СИНЕЙ расцветке
  warSword:   { name: 'МЕЧНИК ТОРГАРДА', model: 'blueSword', hp: 34, dmg: 9, speed: 4.6, range: 1.3, kind: 'melee',
                atkCd: 1.1, windup: 0.3, xp: 18, gold: 9, loot: { iron: 1, hide: 1 } },
  warArcher:  { name: 'ЛУЧНИК ТОРГАРДА', model: 'blueArcher', hp: 26, dmg: 8, speed: 4.2, range: 6.0, kind: 'ranged',
                atkCd: 1.8, windup: 0.4, proj: 'arrow', pspeed: 13, keep: 4.4, xp: 20, gold: 9, loot: { hide: 1 } }
};
const MON_ORDER = ['zombie', 'skeleton', 'skelArcher', 'ghoul', 'imp', 'demon', 'spider', 'bat', 'cultist', 'ogre', 'necromancer',
                   'warSword', 'warArcher'];

// ---- Боссы. Фаза 2 (ниже 50% HP) — ярость: быстрее, чаще призыв (summon — вид монстра, summonName — подпись).
// body — множитель «ТЕЛО (×)» (хитбокс и радиус от размера спрайта, core.js: rpgHitR/rpgBodyR): босс крупный,
// поэтому у него хитбокс больше расчётного «по спрайту» — по нему проще попасть, и достаёт он дальше.
// madKing — двор замка (главная карта и первый уровень); graveLord — склеп «Дуги могил»;
// spiderQueen — логово «Лесного кольца»; flameDuke — «Пепельная арена». ----
const BOSSES = {
  madKing: { name: 'БЕЗУМНЫЙ КОРОЛЬ', model: 'madKing', hp: 560, dmg: 18, speed: 3.4, range: 1.9, kind: 'boss', body: 1.2,
             atkCd: 1.7, windup: 0.55, slamCd: 6.0, slamR: 2.3, summonCd: 13, chargeCd: 9,
             summon: 'skeleton', summonName: 'СКЕЛЕТОВ',
             xp: 260, gold: 160, loot: { crystal: 4, essence: 4, iron: 4 } },
  graveLord: { name: 'ВЛАДЫКА МОГИЛ', model: 'graveLord', hp: 480, dmg: 16, speed: 3.2, range: 1.9, kind: 'boss', body: 1.2,
             atkCd: 1.6, windup: 0.5, slamCd: 5.2, slamR: 2.4, summonCd: 11, chargeCd: 10,
             summon: 'zombie', summonName: 'ЗОМБИ',
             xp: 220, gold: 140, loot: { bone: 6, iron: 3, essence: 4 } },
  spiderQueen: { name: 'ПАУЧЬЯ МАТКА', model: 'spiderQueen', hp: 430, dmg: 14, speed: 4.6, range: 1.7, kind: 'boss', body: 1.2,
             atkCd: 1.2, windup: 0.36, slamCd: 4.6, slamR: 2.2, summonCd: 8, chargeCd: 7,
             summon: 'spider', summonName: 'ПАУКОВ',
             xp: 200, gold: 130, loot: { hide: 6, essence: 3, crystal: 2 } },
  flameDuke: { name: 'ПЛАМЕННЫЙ ГЕРЦОГ', model: 'flameDuke', hp: 660, dmg: 20, speed: 3.6, range: 2.0, kind: 'boss', body: 1.2,
             atkCd: 1.7, windup: 0.55, slamCd: 5.6, slamR: 2.6, summonCd: 13, chargeCd: 8,
             summon: 'imp', summonName: 'БЕСОВ',
             xp: 280, gold: 180, loot: { crystal: 5, essence: 5, iron: 4 } }
};

// ---- Материалы и предметы (крафт у кузницы, клавиша V) ----
const MATERIALS = {
  bone:    { name: 'КОСТИ', col: '#dfe0d0' },
  hide:    { name: 'ШКУРА', col: '#b08a54' },
  iron:    { name: 'ЖЕЛЕЗО', col: '#9aa7bd' },
  essence: { name: 'ЭССЕНЦИЯ', col: '#b07aff' },
  crystal: { name: 'КРИСТАЛЛ', col: '#74c4f0' }
};
const ITEMS = {
  // --- ОРУЖИЕ (3 тира на класс: 1-й тир — первая треть карты, 2-й — середина, 3-й — финал) ---
  ironSword:   { name: 'ЖЕЛЕЗНЫЙ МЕЧ', type: 'weapon', cls: 'warrior', tier: 1, bonus: { dmg: 4 } },
  steelSword:  { name: 'СТАЛЬНОЙ КЛИНОК', type: 'weapon', cls: 'warrior', tier: 2, bonus: { dmg: 9, str: 2 } },
  kingsBlade:  { name: 'КЛИНОК КОРОЛЕЙ', type: 'weapon', cls: 'warrior', tier: 3, bonus: { dmg: 15, str: 4, vit: 2 } },
  huntBow:     { name: 'ОХОТНИЧИЙ ЛУК', type: 'weapon', cls: 'archer', tier: 1, bonus: { dmg: 3, dex: 2 } },
  boneBow:     { name: 'КОСТЯНОЙ ЛУК', type: 'weapon', cls: 'archer', tier: 2, bonus: { dmg: 7, dex: 3 } },
  stormBow:    { name: 'ГРОЗОВОЙ ЛУК', type: 'weapon', cls: 'archer', tier: 3, bonus: { dmg: 12, dex: 5 } },
  appStaff:    { name: 'ПОСОХ УЧЕНИКА', type: 'weapon', cls: 'mage', tier: 1, bonus: { mag: 5 } },
  flameStaff:  { name: 'ПОСОХ ПЛАМЕНИ', type: 'weapon', cls: 'mage', tier: 2, bonus: { mag: 11, int: 3 } },
  arcaneStaff: { name: 'ПОСОХ ТАЙН', type: 'weapon', cls: 'mage', tier: 3, bonus: { mag: 18, int: 6, mp: 12 } },
  holyMace:    { name: 'СВЯЩЕННЫЙ МОЛОТ', type: 'weapon', cls: 'cleric', tier: 1, bonus: { dmg: 2, mag: 4 } },
  lightMace:   { name: 'МОЛОТ СВЕТА', type: 'weapon', cls: 'cleric', tier: 2, bonus: { dmg: 4, mag: 9, int: 2 } },
  dawnMace:    { name: 'МОЛОТ РАССВЕТА', type: 'weapon', cls: 'cleric', tier: 3, bonus: { dmg: 6, mag: 15, int: 4 } },
  // --- ДОСПЕХИ (3 тира × 2 вида: тяжёлые и лёгкие) ---
  leatherArmor:{ name: 'КОЖАНЫЙ ДОСПЕХ', type: 'armor', cls: null, tier: 1, bonus: { hp: 15, armor: 3 } },
  mantle:      { name: 'МАНТИЯ', type: 'armor', cls: null, tier: 1, bonus: { mp: 16, armor: 2 } },
  chainMail:   { name: 'КОЛЬЧУГА', type: 'armor', cls: null, tier: 2, bonus: { hp: 32, armor: 8 } },
  lightRobe:   { name: 'РОБА СВЕТА', type: 'armor', cls: null, tier: 2, bonus: { hp: 16, mp: 26, armor: 5 } },
  plateArmor:  { name: 'ЛАТНЫЙ ДОСПЕХ', type: 'armor', cls: null, tier: 3, bonus: { hp: 55, armor: 14, str: 2 } },
  archRobe:    { name: 'АРХИМАГОВА РОБА', type: 'armor', cls: null, tier: 3, bonus: { hp: 30, mp: 45, armor: 9, int: 3 } }
};
// Рецепты: tier — для подсказки в кузнице; стоимость растёт по третям карты.
const RECIPES = [
  { item: 'ironSword',    tier: 1, gold: 40,  mats: { iron: 5 } },
  { item: 'huntBow',      tier: 1, gold: 40,  mats: { hide: 4, iron: 2 } },
  { item: 'appStaff',     tier: 1, gold: 40,  mats: { bone: 3, crystal: 1 } },
  { item: 'holyMace',     tier: 1, gold: 40,  mats: { iron: 4, essence: 1 } },
  { item: 'leatherArmor', tier: 1, gold: 45,  mats: { hide: 5 } },
  { item: 'mantle',       tier: 1, gold: 45,  mats: { hide: 3, essence: 2 } },
  { item: 'steelSword',   tier: 2, gold: 130, mats: { iron: 10, essence: 3 } },
  { item: 'boneBow',      tier: 2, gold: 130, mats: { bone: 8, hide: 5, iron: 2 } },
  { item: 'flameStaff',   tier: 2, gold: 130, mats: { crystal: 4, essence: 4 } },
  { item: 'lightMace',    tier: 2, gold: 130, mats: { iron: 8, crystal: 3 } },
  { item: 'chainMail',    tier: 2, gold: 150, mats: { iron: 10, essence: 2 } },
  { item: 'lightRobe',    tier: 2, gold: 150, mats: { hide: 5, crystal: 4, essence: 2 } },
  { item: 'kingsBlade',   tier: 3, gold: 300, mats: { iron: 14, essence: 6, crystal: 2 } },
  { item: 'stormBow',     tier: 3, gold: 300, mats: { bone: 10, hide: 8, essence: 3 } },
  { item: 'arcaneStaff',  tier: 3, gold: 300, mats: { crystal: 8, essence: 6, bone: 5 } },
  { item: 'dawnMace',     tier: 3, gold: 300, mats: { iron: 10, crystal: 6, essence: 5 } },
  { item: 'plateArmor',   tier: 3, gold: 340, mats: { iron: 16, crystal: 3, essence: 5 } },
  { item: 'archRobe',     tier: 3, gold: 340, mats: { hide: 7, crystal: 8, essence: 6 } }
];

// ---- Квесты (журнал — клавиша J). kill — суммарно убить N монстров; boss — победить босса ----
// Порог убийств растёт по третям большой карты: 12 (первый тир крафта) → 45 (второй) → 90 (третий) → босс.
const QUESTS = [
  { id: 'clear', title: 'ЗАЧИСТИТЬ ОКРЕСТНОСТИ', desc: 'Убейте 12 монстров на пути от лагеря', kind: 'kill', n: 12,
    reward: { xp: 90, gold: 60, mats: { iron: 2, hide: 2 } } },
  { id: 'grave', title: 'ТИШИНА НА КЛАДБИЩЕ', desc: 'Убейте 45 монстров до руин', kind: 'kill', n: 45,
    reward: { xp: 220, gold: 140, mats: { iron: 3, essence: 2, crystal: 2 } } },
  { id: 'ruins', title: 'ДОРОГА К ЗАМКУ', desc: 'Убейте 90 монстров на пути к воротам замка', kind: 'kill', n: 90,
    reward: { xp: 420, gold: 260, mats: { crystal: 3, essence: 3, iron: 3 } } },
  { id: 'king', title: 'ФИНАЛ', desc: 'Войдите на арену и победите босса', kind: 'boss', n: 1,
    reward: { xp: 400, gold: 300 } }
];

// ---- Прогресс: опыт до следующего уровня, очки характеристик и ВЫБОР УМЕНИЙ ----
// abilEvery — каждые N уровней герой выбирает новое умение из пула (10) или усиливает изученное;
// abilRankMax — максимальный ранг умения (сила +25%/ранг, КД −8%/ранг).
const RPG_PROGRESS = { xpBase: 55, xpPerLevel: 45, points: 3, hpPerLevel: 8, mpPerLevel: 3,
                       abilEvery: 3, abilRankMax: 5 };


// ===================== ТЮНИНГ ИЗ «РЕДАКТОРА ПЕРСОНАЖЕЙ» =====================
// Редактор правит те же таблицы (HERO_CLASSES / MONSTERS / BOSSES), выбор модели (поле model) и её размер
// (size — на модели, см. core.js) и сохраняет снимок в localStorage / файл-пресет (rpg/js/preset.js);
// «СБРОС» возвращает значения из RPG_DEFAULTS (снимок базовых значений, снимается сразу после загрузки таблиц).
const RPG_TUNE_KEY = 'rpg3_tuning';
// Поля, доступные в редакторе: для героя и для монстра/босса.
// size — множитель отрисовки модели («РАЗМЕР»), body — множитель хитбокса/радиуса («ТЕЛО»), оба в тайлах-условиях.
// Выбор модели (model) — не число: пикер в редакторе, в снимок пишется отдельно (tuneSnapshot/tuneApply).
const TUNE_FIELDS = {
  hero: [
    { k: 'dmg', label: 'УРОН (ФИЗ.)', step: 1, min: 0 },
    { k: 'mag', label: 'СИЛА МАГИИ', step: 1, min: 0 },
    { k: 'speed', label: 'СКОРОСТЬ', step: 0.1, min: 0.5 },
    { k: 'range', label: 'РАДИУС АТАКИ', step: 0.1, min: 0.5 },
    { k: 'str', label: 'СИЛА (БАЗА)', step: 1, min: 1 },
    { k: 'dex', label: 'ЛОВКОСТЬ (БАЗА)', step: 1, min: 1 },
    { k: 'int', label: 'ИНТЕЛЛЕКТ (БАЗА)', step: 1, min: 1 },
    { k: 'vit', label: 'ЖИВУЧЕСТЬ (БАЗА)', step: 1, min: 1 },
    { k: 'cd', label: 'ПЕРЕЗАРЯДКА АТАКИ', step: 0.05, min: 0.1 },
    { k: 'size', label: 'РАЗМЕР (×)', step: 0.05, min: 0.5, max: 2.5 },
    { k: 'body', label: 'ТЕЛО (×)', step: 0.05, min: 0.4, max: 3 }
  ],
  mon: [
    { k: 'hp', label: 'ЗДОРОВЬЕ', step: 5, min: 1 },
    { k: 'dmg', label: 'УРОН', step: 1, min: 0 },
    { k: 'speed', label: 'СКОРОСТЬ', step: 0.1, min: 0.2 },
    { k: 'range', label: 'РАДИУС АТАКИ', step: 0.1, min: 0.5 },
    { k: 'atkCd', label: 'ПЕРЕЗАРЯДКА АТАКИ', step: 0.1, min: 0.2 },
    { k: 'xp', label: 'ОПЫТ ЗА УБИЙСТВО', step: 1, min: 0 },
    { k: 'gold', label: 'ЗОЛОТО', step: 1, min: 0 },
    { k: 'size', label: 'РАЗМЕР (×)', step: 0.05, min: 0.5, max: 2.5 },
    { k: 'body', label: 'ТЕЛО (×)', step: 0.05, min: 0.4, max: 3 }
  ]
};
function tuneTable(kind, id) {
  if (kind === 'hero') return HERO_CLASSES[id];
  if (kind === 'boss') return BOSSES[id];
  return MONSTERS[id];
}
function tuneGetVal(kind, id, k) {
  const t = tuneTable(kind, id);
  if (!t) return 0;
  if (k === 'cd') return (t.basic && t.basic.cd) || 0;
  if (k === 'str' || k === 'dex' || k === 'int' || k === 'vit') return t.base[k];
  if (k === 'model') return t.model;
  if (k === 'size') { const m = RPG_MODELS[t.model]; return (m && m.size) || 1; }
  if (k === 'body') return t.body == null ? 1 : t.body;
  return t[k];
}
function tuneSetVal(kind, id, k, v) {
  const t = tuneTable(kind, id);
  if (!t) return;
  if (k === 'cd') { t.basic.cd = v; return; }
  if (k === 'str' || k === 'dex' || k === 'int' || k === 'vit') { t.base[k] = v; return; }
  if (k === 'model') {                                  // вариант модели того же вида (hero/mon/boss)
    const m = RPG_MODELS[v];
    if (m && m.kind === kind) t.model = v;
    return;
  }
  if (k === 'size') {                                   // размер — на модели (множитель отрисовки)
    const m = RPG_MODELS[t.model];
    if (m) { m.size = Math.round(clamp(v, 0.2, 4) * 100) / 100; if (m.size === 1) delete m.size; }
    return;
  }
  if (k === 'body') { t.body = Math.round(clamp(v, 0.2, 5) * 100) / 100; if (t.body === 1) delete t.body; return; }
  t[k] = v;
}
// Снимок изменяемых полей всех героев и монстров (числа + выбранная модель)
function tuneSnapshot() {
  const snap = { hero: {}, mon: {}, boss: {} };
  HERO_ORDER.forEach(function (id) {
    snap.hero[id] = {};
    TUNE_FIELDS.hero.forEach(function (f) { snap.hero[id][f.k] = tuneGetVal('hero', id, f.k); });
    snap.hero[id].model = tuneGetVal('hero', id, 'model');
  });
  MON_ORDER.forEach(function (id) {
    snap.mon[id] = {};
    TUNE_FIELDS.mon.forEach(function (f) { snap.mon[id][f.k] = tuneGetVal('mon', id, f.k); });
    snap.mon[id].model = tuneGetVal('mon', id, 'model');
  });
  Object.keys(BOSSES).forEach(function (id) {
    snap.boss[id] = {};
    TUNE_FIELDS.mon.forEach(function (f) { snap.boss[id][f.k] = tuneGetVal('boss', id, f.k); });
    snap.boss[id].model = tuneGetVal('boss', id, 'model');
  });
  return snap;
}
// Базовые значения (снимок при загрузке): «СБРОС» возвращает и числа, и выбранные модели, и размеры
const RPG_DEFAULTS = tuneSnapshot();
function tuneApply(snap) {
  if (!snap) return;
  // сначала МОДЕЛЬ (от неё зависит, куда писать size), затем числа
  ['hero', 'mon', 'boss'].forEach(function (kind) {
    const part = snap[kind];
    if (!part) return;
    Object.keys(part).forEach(function (id) { if (part[id] && part[id].model) tuneSetVal(kind, id, 'model', part[id].model); });
  });
  ['hero', 'mon', 'boss'].forEach(function (kind) {
    const part = snap[kind];
    if (!part) return;
    Object.keys(part).forEach(function (id) {
      const f = part[id];
      if (!f) return;
      Object.keys(f).forEach(function (k) {
        if (k === 'model' || typeof f[k] !== 'number') return;
        tuneSetVal(kind, id, k, f[k]);
      });
    });
  });
}
function tuneSave() {
  try { if (typeof localStorage !== 'undefined') localStorage.setItem(RPG_TUNE_KEY, JSON.stringify(tuneSnapshot())); } catch (e) { /* нет хранилища */ }
}
function tuneLoad() {
  try {
    if (typeof localStorage === 'undefined') return;
    const s = localStorage.getItem(RPG_TUNE_KEY);
    if (s) tuneApply(JSON.parse(s));
  } catch (e) { /* битый снимок — играем на базовых числах */ }
}
function tuneReset() {
  tuneApply(RPG_DEFAULTS);
  try { if (typeof localStorage !== 'undefined') localStorage.removeItem(RPG_TUNE_KEY); } catch (e) { /* нет хранилища */ }
}

