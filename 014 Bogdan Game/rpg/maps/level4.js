/* ===================== «РОЛЕВАЯ»: УРОВЕНЬ «ЛЕСНОЕ КОЛЬЦО» (224x224, босс — ПАУЧЬЯ МАТКА) ===================== */
// Генератор rpg/maps/arc.js: туннель-синусоида в лесу (4 прохода). Вдоль тропы: лагерь → луг → роща →
// плодовый сад → ручей → хутор → пшеничное поле → чащоба → поле → кладбище → логово Паучьей Матки.
// Заливы с песчаным берегом и проходимым мелководьем, месы с травяным плато.
// После босса у берега появляется ЛОДКА — переправа на следующую карту.
function buildLevel4() {
  return buildArcMap({
    name: 'ЛЕСНОЕ КОЛЬЦО', w: 224, h: 224, half: 11, seed: 47, style: 'sine', passes: 4, waves: 3, amp: 0.18,
    base: 'grass', road: 'dirt', tree: 'pine', decor: 0.44, exit: 'boat', branches: 1,
    lakes: [{ t: 0.24, side: 1, r: 13 }, { t: 0.66, side: -1, r: 12 }, { t: 0.95, side: 1, r: 12 }],
    pool: ['spider', 'bat', 'imp', 'ghoul', 'skeleton', 'skelArcher'],
    parts: ['camp', 'meadow', 'grove', 'orchard', 'creek', 'homestead', 'wheatField', 'forestDeep',
            'field', 'graveyard', 'lair']
  });
}
