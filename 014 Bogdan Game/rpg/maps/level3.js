/* ===================== «РОЛЕВАЯ»: УРОВЕНЬ «ДУГА МОГИЛ» (224x224, босс — ВЛАДЫКА МОГИЛ) ===================== */
// Генератор rpg/maps/arc.js: туннель-зигзаг по мёртвым землям (4 прохода, ломаные проходы). Вдоль тропы:
// лагерь → луг → кладбище → болото → сожжённая деревня → захваченная деревня (9 изб, тела) → руины →
// чащоба → лагерь нежити с некромантами → склеп Владыки Могил (арена босса). Заливы с берегом и мелководьем,
// массивные месы с травяным плато. После босса — СКАЛЬНЫЙ ПРОХОД на следующую карту.
function buildLevel3() {
  return buildArcMap({
    name: 'ДУГА МОГИЛ', w: 224, h: 224, half: 11, seed: 31, style: 'zigzag', passes: 4, zig: 3, amp: 0.24,
    base: 'darkgrass', road: 'dirt', tree: 'deadtree', decor: 0.38, exit: 'cliff', branches: 1,
    lakes: [{ t: 0.3, side: -1, r: 12 }, { t: 0.74, side: 1, r: 11 }],
    pool: ['skeleton', 'zombie', 'ghoul', 'bat', 'spider', 'skelArcher'],
    parts: ['camp', 'meadow', 'graveyard', 'swamp', 'burnedVillage', 'villageTaken', 'ruins',
            'forestDeep', 'campUndead', 'crypt']
  });
}
