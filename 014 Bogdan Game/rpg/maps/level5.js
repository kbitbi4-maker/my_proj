/* ===================== «РОЛЕВАЯ»: УРОВЕНЬ «ПЕПЕЛЬНАЯ ДУГА» (224x224, босс — ПЛАМЕННЫЙ ГЕРЦОГ) ===================== */
// Генератор rpg/maps/arc.js: туннель-зигзаг по выжженной земле (4 прохода). Вдоль тропы: лагерь → луг →
// сожжённая деревня (7 пепелищ, тела) → захваченная деревня (9 изб, тела) → каменоломня → руины → форпост →
// лагерь демонов → горный проход → Пепельная арена Пламенного Герцога. Заливы с берегом и мелководьем,
// массивные месы с травяным плато. После босса — СКАЛЬНЫЙ ПРОХОД.
function buildLevel5() {
  return buildArcMap({
    name: 'ПЕПЕЛЬНАЯ ДУГА', w: 224, h: 224, half: 11, seed: 59, style: 'zigzag', passes: 4, zig: 4, amp: 0.22,
    base: 'darkgrass', road: 'dirt', tree: 'deadtree', decor: 0.36, exit: 'cliff', branches: 1,
    lakes: [{ t: 0.28, side: 1, r: 12 }, { t: 0.72, side: -1, r: 11 }],
    pool: ['imp', 'cultist', 'bat', 'ghoul', 'demon', 'skeleton'],
    parts: ['camp', 'meadow', 'burnedVillage', 'villageTaken', 'quarry', 'ruins', 'outpost',
            'campDemon', 'pass', 'forgeArena']
  });
}
