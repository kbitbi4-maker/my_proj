/* МОДЕЛИ ОБЪЕКТОВ: ВАРИАНТЫ СТЕН И СОЧЛЕНЕНИЯ (см. rpgWallArt и wallDef в prop_wall.js).
   Все блоки 1x1 стыкуются грань-в-грань в любую сторону; «СТЕНА» сама выбирает вариант по месту
   (auto) и ставит пилон-стык (wallPost) на углах/Т-стыках/концах. Низкие стены простреливаются (shot).
   Базовая высота всех стен — 22 строки арта (44 px); уровень высоты объекта (o.h = 2..4) даёт 88/132/176 px. */
// Высокие стены: 5 вариантов + пилон-стык + факел
wallDef('wallIvy',      'СТЕНА С ПЛЮЩОМ',    'wallIvy',     { _art: { seed: 2, ivy: true } });
wallDef('wallCracked',  'СТЕНА РАЗРУШЕННАЯ', 'wallCracked', { _art: { seed: 3, crumble: true } });
wallDef('wallMoss',     'СТЕНА ВО МХУ',      'wallMoss',    { _art: { seed: 4, moss: true } });
wallDef('wallDark',     'СТЕНА С БОЙНИЦЕЙ',  'wallDark',    { _art: { seed: 5, dark: true } });
wallDef('wallTorch',    'СТЕНА С ФАКЕЛОМ',   'wallTorch',   { _art: { seed: 6, torch: true } });
wallDef('wallPost',     'СТЫК СТЕН (ПИЛОН)', 'wallPost',    { _art: { seed: 7, post: true } });
// Низкие стены-парапеты — снаряды летят поверх (shot: true); высота не масштабируется
wallDef('wallLow',      'НИЗКАЯ СТЕНА',      'wallLow',     { shot: true, hgtLvl: false, _art: { seed: 8, hgt: 8 } });
wallDef('wallLowIvy',   'НИЗКАЯ СТЕНА (ПЛЮЩ)','wallLowIvy', { shot: true, hgtLvl: false, _art: { seed: 9, hgt: 8, ivy: true } });
// Руины: осыпавшаяся стена со щебнем (низкая, простреливается)
wallDef('wallRuin',     'РУИНЫ СТЕНЫ',       'wallRuin',    { shot: true, hgtLvl: false, _art: { seed: 10, hgt: 12, crumble: true, moss: true, rubble: true } });
// Обгоревшая стена (сожжённые деревни): тёмный уголь, осыпавшийся верх, щебень
wallDef('wallBurnt',    'ОБГОРЕВШАЯ СТЕНА',  'wallBurnt',   { _art: { seed: 11, crumble: true, burnt: true, rubble: true } });
// Скалы (cliff / cliffLow) — в отдельном файле prop_cliff.js: природный гранёный камень, а не кладка.
