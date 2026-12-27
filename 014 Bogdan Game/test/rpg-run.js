/*
 * Прогон логики «Ролевой» в песочнице Node (вызывается из rpg-check.js):
 * забег, движение, бой, опыт и уровни, крафт, квесты, босс, редакторы, сохранение карты.
 */
'use strict';
module.exports = function (sandbox, D, ok) {
  const rg = D.rg;
  const DT = 1 / 60;
  function ticks(n) { for (let i = 0; i < n; i++) D.step(DT); }
  function renderOk() {
    try { D.render(); return true; }
    catch (e) { console.log('  render: ' + e.message); return false; }
  }

  console.log('=== 4. Забег: отряд, движение, бой ===');
  rg.partySel = [true, true, false, false];
  D.runStart();
  ok(rg.state === 'play', 'забег стартовал (state=play)');
  ok(rg.heroes.length === 2, 'в отряде 2 героя: ' + rg.heroes.map(function (h) { return h.name; }).join(', '));
  ok(rg.monsters.length >= 30, 'монстров на карте: ' + rg.monsters.length);
  ok(!!rg.boss && rg.boss.def.name === 'БЕЗУМНЫЙ КОРОЛЬ', 'босс на арене: ' + (rg.boss && rg.boss.def.name));
  ok(renderOk(), 'render() в бою не падает');

  const h0 = rg.heroes[0];
  const x0 = h0.x, y0 = h0.y;
  rg.keys['KeyD'] = true;
  ticks(30);
  rg.keys['KeyD'] = false;
  ok(Math.abs(h0.x - x0) + Math.abs(h0.y - y0) > 0.3, 'герой идёт по D: сдвиг ' + (Math.abs(h0.x - x0) + Math.abs(h0.y - y0)).toFixed(2) + ' тайла');
  ok(!D.cellBlocked(rg.map, h0.x, h0.y), 'герой стоит на проходимом тайле');

  // бой: зомби рядом, бьём пробелом (удержание = автоатака)
  const m0 = D.spawnMonster('zombie', h0.x + 0.9, h0.y, 1);
  m0.hp = 20; m0.maxHp = 20;
  h0.faceX = 1; h0.faceY = 0;
  const kills0 = rg.killsTotal;
  rg.keys['Space'] = true;
  ticks(150);
  rg.keys['Space'] = false;
  ok(!m0.alive, 'зомби убит атакой (kills ' + kills0 + ' -> ' + rg.killsTotal + ')');
  ok(rg.killsTotal > kills0, 'счётчик убийств вырос');

  console.log('=== 5. Опыт, уровни, характеристики ===');
  const lv0 = h0.level, str0 = h0.str;
  ok(h0.skills.length >= 1 && !!D.abilityDef(h0.cls, h0.skills[0].id), 'герой начинает с одной основной абилкой: ' + h0.skills[0].id);
  ok((D.HERO_CLASSES[h0.cls].abilities || []).length >= 10, 'пул умений класса: ' + (D.HERO_CLASSES[h0.cls].abilities || []).length);
  const ups = D.heroGainXp(h0, 600);
  ok(ups >= 1 && h0.level > lv0, 'герой получил уровень: ' + lv0 + ' -> ' + h0.level + ' (очков ' + h0.points + ')');
  ok(h0.points > 0, 'есть очки характеристик для вложения');
  ok(h0.abilPts > 0, 'каждые 3 уровня даётся выбор умения (abilPts=' + h0.abilPts + ')');
  const chAb = D.abilChoices(h0);
  ok(chAb.length > 0, 'варианты выбора умений: ' + chAb.map(function (c) { return c.kind + ':' + c.id; }).join(', '));
  const pickAb = chAb.filter(function (c) { return c.kind === 'new'; })[0] || chAb[0];
  ok(D.applyAbilityPick(h0, pickAb.id, pickAb.kind === 'up'), 'выбор умения применён: ' + pickAb.id);
  ok(!!D.heroSkill(h0, 'q'), 'умение в слоте Q доступно к применению');
  const phys0 = h0.stats.phys;
  ok(D.heroSpend(h0, 'str'), 'очко вложено в СИЛУ');
  ok(h0.str === str0 + 1, 'сила выросла');
  ok(h0.stats.phys > phys0, 'физический урон вырос от силы (' + phys0.toFixed(1) + ' -> ' + h0.stats.phys.toFixed(1) + ')');
  const hp0 = h0.stats.maxHp;
  D.heroSpend(h0, 'vit');
  ok(h0.stats.maxHp > hp0, 'здоровье выросло от живучести');

  console.log('=== 6. Добыча и крафт ===');
  D.lootAdd(1000, { iron: 20, hide: 12, essence: 8, crystal: 8, bone: 8 });
  const physBefore = h0.stats.phys;
  const rec = D.RECIPES[0];
  ok(D.recipeReady(rec), 'рецепт «' + D.ITEMS[rec.item].name + '» доступен');
  ok(D.doCraft(rec), 'предмет скрафтен');
  ok(h0.gear.weapon === rec.item, 'воин надел ' + D.ITEMS[rec.item].name);
  ok(h0.stats.phys > physBefore, 'урон вырос от оружия (' + physBefore.toFixed(1) + ' -> ' + h0.stats.phys.toFixed(1) + ')');
  const armorRec = D.RECIPES.filter(function (r) { return r.item === 'leatherArmor'; })[0];
  const hpB = h0.stats.maxHp;
  D.doCraft(armorRec);
  ok(h0.gear.armor === 'leatherArmor' && h0.stats.maxHp > hpB, 'доспех надет, здоровье выросло');

  console.log('=== 7. Квесты ===');
  const q1 = D.QUESTS[0], q2 = D.QUESTS[1];
  rg.killsTotal = q1.n;
  rg.questIdx = 0;
  D.questCheck();
  ok(rg.questIdx >= 1, 'первый квест закрыт по ' + q1.n + ' убийствам');
  rg.killsTotal = q2.n;
  D.questCheck();
  ok(rg.questIdx >= 2, 'второй квест закрыт по ' + q2.n + ' убийствам');
  ok(D.questProgress().q.kind === 'kill' || D.questProgress().q.kind === 'boss', 'следующий квест в журнале есть');

  console.log('=== 8. Монстры и ИИ ===');
  D.render();
  ticks(120);
  ok(rg.monsters.length > 0, 'монстры живы после 2 секунд симуляции: ' + rg.monsters.length);
  ok(renderOk(), 'render() после боя не падает');

  console.log('=== 9. Босс и победа ===');
  const b = rg.boss;
  ok(!!b, 'босс существует');
  if (b) {
    const lead = rg.heroes[0];
    lead.x = b.x - 2; lead.y = b.y; lead.hp = lead.maxHp; lead.dead = false;
    ticks(30);
    ok(b.state !== 'sleep', 'босс проснулся при подходе отряда (state=' + b.state + ')');
    b.hp = 100;
    D.damageMonster(b, 50, {});
    ticks(60);
    ok(b.phase === 2 || !b.alive, 'фаза ярости включается ниже 50% HP');
    D.damageMonster(b, 99999, {});
    ok(rg.bossDead, 'босс побеждён');
    if (rg.questIdx < D.QUESTS.length - 1) rg.killsTotal = Math.max(rg.killsTotal, D.QUESTS[D.QUESTS.length - 2].n);
    D.questCheck();
    ok(rg.questIdx >= D.QUESTS.length, 'квест на босса закрыт');
    ticks(200);
    ok(!!rg.exit, 'после победы открылся переход на новую карту: ' + (rg.exit && rg.exit.k));
    ok(!!rg.exit && (rg.exit.k === 'boat' || rg.exit.k === 'cliffPass'), 'переход — лодка или скальный проход');
    const lv0m = rg.levelSel, party0 = rg.heroes.length, hLvl0 = lead.level, gold0 = rg.loot.gold;
    lead.x = rg.exit.x; lead.y = rg.exit.y; lead.dead = false;
    ticks(2);
    D.doInteract(lead);
    ok(rg.levelSel === lv0m + 1, 'переход на следующую карту: ' + lv0m + ' -> ' + rg.levelSel);
    ok(rg.state === 'play' && rg.heroes.length === party0, 'отряд идёт дальше (state=' + rg.state + ')');
    ok(rg.heroes[0].level === hLvl0 && rg.loot.gold === gold0, 'уровень героя и добыча перенесены');
    ok(renderOk(), 'render() на новой карте не падает');
  }

  console.log('=== 10. Редактор уровней ===');
  D.editorEnter();
  ok(rg.state === 'editor', 'вход в редактор');
  const map = rg.map;
  D.tuneReset();
  const obj0 = map.objects.length, sp0 = map.spawns.length;
  D.ed.tool = 'tile'; D.ed.tile = 'sand';
  D.editorApply(6, 33, false);
  ok(D.mapGet(map, 6, 33) === 'sand', 'тайл поставлен кистью');
  D.ed.tool = 'prop'; D.ed.prop = 'barrel';
  D.editorApply(7, 33, false);
  ok(map.objects.length === obj0 + 1, 'объект поставлен кистью');
  D.ed.tool = 'mon'; D.ed.mon = 'imp';
  D.editorApply(8, 33, false);
  ok(map.spawns.length === sp0 + 1, 'спавн монстра поставлен');
  D.editorApply(8, 33, true);
  ok(map.spawns.length === sp0, 'ПКМ (стереть) убирает спавн');
  D.ed.tool = 'part'; D.ed.part = 'camp';
  const nObj = map.objects.length;
  D.editorApply(30, 35, false);
  ok(map.objects.length > nObj, 'часть карты («лагерь») поставлена штампом');
  D.ed.tool = 'start';
  D.editorApply(5, 33, false);
  ok(map.start.x === 5 && map.start.y === 33, 'точка старта перенесена');
  D.ed.tool = 'boss';
  D.editorApply(31, 15, false);
  ok(!!map.boss && Math.round(map.boss.x) === 31, 'босс переставлен');
  ok(renderOk(), 'render() в редакторе не падает');
  D.mapResetProps(map);                              // разрушенные в бою объекты восстанавливаются перед сериализацией
  const json = D.mapToJSON(map);
  const map2 = D.mapFromJSON(JSON.parse(JSON.stringify(json)));
  ok(!!map2 && map2.w === map.w && map2.h === map.h, 'карта сериализуется и читается обратно');
  let same = true;
  for (let y = 0; y < map.h && same; y++) {
    for (let x = 0; x < map.w; x++) if (map.tiles[y][x] !== map2.tiles[y][x]) { same = false; break; }
  }
  ok(same, 'тайлы совпадают после round-trip');
  ok(map2.objects.length === map.objects.length && map2.spawns.length === map.spawns.length, 'объекты и спавны сохраняются');
  ok(D.mapSave(map), 'сохранение в localStorage');
  ok(!!D.mapLoadSaved(), 'загрузка из localStorage');
  D.mapClearSaved();

  console.log('=== 11. Редактор персонажей ===');
  D.charEditEnter();
  ok(rg.state === 'charedit', 'вход в редактор персонажей');
  const hpDef = D.MONSTERS.zombie.hp;
  D.tuneSetVal('mon', 'zombie', 'hp', hpDef + 50);
  ok(D.MONSTERS.zombie.hp === hpDef + 50, 'правка здоровья монстра применяется к таблице');
  D.tuneSave();
  D.tuneReset();
  ok(D.MONSTERS.zombie.hp === hpDef, 'сброс возвращает базовое значение');
  ok(D.CE_ITEMS.length >= 15, 'в списке редактора 4 героя + 10 монстров + боссы: ' + D.CE_ITEMS.length);
  D.ce.sel = 0;
  const dmgDef = D.HERO_CLASSES.warrior.dmg;
  D.ceAct({ act: 'ceInc', data: 0 });
  ok(D.HERO_CLASSES.warrior.dmg === dmgDef + 1, 'кнопка «+» поднимает урон героя');
  D.tuneReset();
  ok(renderOk(), 'render() в редакторе персонажей не падает');
  D.uiAct({ act: 'backTitle' });
  ok(rg.state === 'title', 'возврат в меню');
  ok(renderOk(), 'render() на титуле не падает');
};

