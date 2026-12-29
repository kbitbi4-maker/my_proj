/* ===================== БИБЛИОТЕКА «РОЛЕВОЙ»: СПИСОК СКРИПТОВ ПЕСОЧНИЦЫ (rpg/lib-list.js) ===================== */
// Шард (server/rpg-map.js) исполняет «Ролевую» в песочнице Node — список скриптов библиотеки ЯВНЫЙ:
// это файл, а не разбор rpg/index.html офлайн-игры (страницы в онлайн-проекте нет).
// Порядок: ядро (реестры/изометрия) → модели ЛАНДШАФТА и ОБЪЕКТОВ (нужны таблицам RPG_TILES/RPG_PROPS:
// проходимость тайлов и виды объектов для пакетов 0x15; порядок ключей = порядок rpg/index.html и mmod/index.html)
// → таблицы → пресет → отряд → мир → части/генератор/уровни → ИИ/бой. Спрайты героев/монстров/боссов шарду не нужны.
const RPG_LIB_SCRIPTS = [
  'js/core.js',
  'models/terrain/tile_void.js', 'models/terrain/tile_grass.js', 'models/terrain/tile_darkgrass.js',
  'models/terrain/tile_dirt.js', 'models/terrain/tile_cobble.js', 'models/terrain/tile_stone.js',
  'models/terrain/tile_water.js', 'models/terrain/tile_shallow.js', 'models/terrain/tile_sand.js',
  'models/terrain/tile_rock.js',
  'models/props/prop_tree.js', 'models/props/prop_pine.js', 'models/props/prop_deadtree.js',
  'models/props/prop_rock.js', 'models/props/prop_bush.js', 'models/props/prop_nature.js',
  'models/props/prop_farm.js', 'models/props/prop_cliff.js', 'models/props/prop_grave.js',
  'models/props/prop_pillar.js', 'models/props/prop_wall.js', 'models/props/prop_wall_variants.js',
  'models/props/prop_build.js', 'models/props/prop_decor.js', 'models/props/prop_furn.js',
  'models/props/prop_pot.js', 'models/props/prop_house.js', 'models/props/prop_campfire.js',
  'models/props/prop_forge.js', 'models/props/prop_barrel.js', 'models/props/prop_chest.js',
  'models/props/prop_exit.js',
  'js/data.js',
  'js/preset.js',
  'js/party.js',
  'js/world.js',
  'maps/parts.js',
  'maps/arc.js',
  'maps/level1.js',
  'maps/level2.js',
  'maps/level3.js',
  'maps/level4.js',
  'maps/level5.js',
  'maps/war_data.js',
  'maps/war.js',
  'js/ai.js'
];
if (typeof module !== 'undefined' && module.exports) module.exports = { RPG_LIB_SCRIPTS: RPG_LIB_SCRIPTS };

