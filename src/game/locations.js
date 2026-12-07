/**
 * ============================================================================
 *  Локации: деревня, амбар, таверна
 * ============================================================================
 *
 *  Мир разбит на три самостоятельные «сцены»:
 *
 *  | Локация   | Сцена            | Свет                         |
 *  |-----------|------------------|------------------------------|
 *  | `village` | главная улица    | зависит от времени суток     |
 *  | `barn`    | `sceneBarn`      | зависит от времени суток     |
 *  | `tavern`  | `sceneTavern`    | всегда тёплый и постоянный  |
 *
 *  При переходе меняются: сцена рендера, коллайдеры, платформы, зоны
 *  подъёма по лестницам и положение игрока. Внутри амбара и таверны
 *  коллайдеры животных не действуют — там им негде ходить.
 *
 *  @module game/locations
 */

import * as THREE from 'three';
import { buildBarnInterior } from '../world/barn.js';
import { buildTavernInterior } from '../world/tavern.js';
import { buildDungeon } from '../world/dungeon.js';
import { DUNGEON_LEVELS } from '../world/dungeonLevel.js';
import { buildHomeInterior, HOME_NAMES } from '../world/homes.js';
import { buildChurchInterior, CHURCH_NAME } from '../world/church.js';
import { barkeep } from '../world/npc.js';
import { createNpc } from './npc.js';
import { createDungeonRun, BOSS_INDEX } from './dungeonRun.js';
import { ZONES } from './monsters.js';
import { tavernDoor, barnExitPoint, dungeonGate, HOME_LINES } from './layout.js';

/**
 * Создаёт подсистему локаций.
 *
 * @param {object} ctx контекст игры
 * @returns {object} система локаций
 */
export function createLocations(ctx) {
  /* ---------------- двери ---------------- */
  // Локация владеет своими дверями: точки входа и выхода считаются здесь,
  // по единой планировке (game/layout.js). Деревня читает ту же планировку,
  // поэтому двери гарантированно совпадают с фасадами зданий.
  const tavernEntry = tavernDoor();
  ctx.doors.tavern = tavernEntry.pos;
  ctx.doors.tavernRy = tavernEntry.ry;
  ctx.doors.barnExit = barnExitPoint();

  /* ---------------- амбар ---------------- */
  // Внутри амбара — своя сцена со своим освещением; часы берутся у основной локации.
  const sceneBarn = new THREE.Scene();
  sceneBarn.fog = new THREE.Fog(0x3a2a1c, 10, 60);
  const WARM_OUT = new THREE.Color(0x7a5230);      // цвет «двора» за воротами
  const barnLoc = buildBarnInterior(ctx.M, ctx.glowTex);
  sceneBarn.add(barnLoc.group);

  /* ---------------- таверна ---------------- */
  // Внутри таверны — своя сцена с ПОСТОЯННЫМ тёплым светом: атмосфера
  // внутри не зависит от времени суток на улице (окна завешены шторами).
  const sceneTavern = new THREE.Scene();
  sceneTavern.fog = new THREE.Fog(0x241408, 6, 40);
  const TAVERN_BG = new THREE.Color(0x1a0f07);
  const tavernLoc = buildTavernInterior(ctx.M, ctx.glowTex);
  sceneTavern.add(tavernLoc.group);
  sceneTavern.background = TAVERN_BG;

  /* ---------------- подземелье ----------------
   *
   * Пещера под долиной: своя сцена, свой мрачный свет, свои коллайдеры.
   * Свет не зависит от времени суток — под землёй всегда темно.
   *
   * Подземелье разбито на пять ярусов. Первые четыре строятся
   * процедурно (world/dungeonLevel.js): каждый — небольшой каменный зал
   * со своим набором зверей и проёмом вниз. Пятый — нынешняя пещера с
   * кристальным залом, стражей и боссом. Спуск идёт вниз: зачистил ярус —
   * игрока переносит на следующий, более глубокий.
   */
  const sceneDungeon = new THREE.Scene();
  sceneDungeon.fog = new THREE.FogExp2(0x0a1024, 0.016);
  const DUNGEON_BG = new THREE.Color(0x05070e);
  const dungeonLoc = buildDungeon(ctx.M, ctx.glowTex);
  sceneDungeon.add(dungeonLoc.group);
  sceneDungeon.background = DUNGEON_BG;
  const dungeonGatePoint = dungeonGate();
  // игрок стоит у подножия лестницы — на земле, перед входом в скалу
  ctx.doors.dungeon = {
    x: dungeonGatePoint.foot.x, z: dungeonGatePoint.foot.z, ry: dungeonGatePoint.ry,
  };

  /**
   * Описание пятого яруса — зала Врат.
   *
   * Это прежнее подземелье: входной зал, кристальный зал, шахта и зал
   * Врат с боссом. Оно устроено как раньше — тремя зонами и тремя
   * печатями, — и отличается от процедурных ярусов только тем, что
   * сгенерирован не по зерну, а стоит руками.
   *
   * Описание создаётся один раз: и менеджер спуска, и монстры берут его
   * отсюда, даже если подземелье ещё не открыто.
   *
   * @returns {object} описание яруса
   */
  let bossLevelDesc = null;
  function bossLevel() {
    if (bossLevelDesc) return bossLevelDesc;
    bossLevelDesc = {
      key: 'boss',
      index: BOSS_INDEX,
      num: BOSS_INDEX + 1,
      name: 'Зал Врат',
      line: 'Пятый ярус — зал Врат. Здесь холоднее, и из глубины тянет чьим-то дыханием. Позади портал вверх, на четвёртый ярус.',
      procedural: false,
      scene: sceneDungeon,
      colliders: dungeonLoc.colliders,
      platforms: dungeonLoc.platforms,
      climbs: dungeonLoc.climbs,
      floors: dungeonLoc.floors,
      lights: dungeonLoc.lights,
      spawn: dungeonLoc.spawn,
      /** Место появления игрока: у входа звери не появляются. */
      safe: { x: dungeonLoc.spawn.x, z: dungeonLoc.spawn.z, r: 7.0 },
      update: dungeonLoc.update,
      seals: dungeonLoc.seals,
      openSeal: dungeonLoc.openSeal,
      resetSeals: dungeonLoc.resetSeals,
      spots: dungeonLoc.spots,
      torchBrackets: dungeonLoc.torchBrackets,
      zones: ZONES,
      kinds: null,
      bounds: { x0: -15, x1: 15, z0: -34.5, z1: 36.5 },
      /** Точка выхода в зал Врат (вниз по шахте) — на месте прежнего спуска. */
      exit: { x: 0, y: 0, z: 5.3 },
      /** Точка подъёма на четвёртый ярус — старый портал в северной стене. */
      up: { x: dungeonLoc.exit.x, y: 0, z: dungeonLoc.exit.z },
      loc: dungeonLoc,
    };
    return bossLevelDesc;
  }

  /* ---------------- дома ----------------
   *
   * У каждого дома своя сцена, свой свет и своя мебель. В дом пускают только
   * утром и днём: ночью хозяева спят, а вечером дом уже заперт.
   */
  const homeLocs = [];
  for (let i = 0; i < HOME_NAMES.length; i++) {
    homeLocs.push(buildHomeInterior(ctx.M, ctx.glowTex, i));
  }
  // двери домов в деревне (чтобы вернуться к своей двери)
  ctx.doors.homes = ctx.doors.homes || [];

  /* ---------------- храм ----------------
   *
   * Внутри храма — своя сцена со своим светом: витражи дают холодный
   * отблеск, алтарь — тёплый. Снаружи это тот же неф, что и на холме.
   */
  const churchLoc = buildChurchInterior(ctx.M, ctx.glowTex);
  const sceneChurch = churchLoc.scene;
  const CHURCH_BG = new THREE.Color(0x14121a);

  /* ---------------- бармен ----------------
   *
   * Живёт за стойкой: ходит вдоль неё, протирает кружку, останавливается.
   * С закатом уходит домой — ночью в трактире его нет.
   */
  const barkeepModel = barkeep();
  sceneTavern.add(barkeepModel.group);
  const barkeepNpc = createNpc(ctx, {
    id: 'barkeep',
    name: 'Хорт',
    model: barkeepModel,
    // маршрут за стойкой (x ≈ 6,45 — между стойкой и восточной стеной)
    route: [
      { x: 6.28, z: 2.3 },
      { x: 6.28, z: -1.7 },
      { x: 6.28, z: 0.35 },
    ],
    // ночью уходит домой через заднюю дверь сзади стойки
    exit: tavernLoc.barExit,
    speed: 0.85,
    wait: 2.6,
    face: -Math.PI / 2,      // стоя лицом к залу
  });

  /** Текущая локация: 'village' | 'barn' | 'tavern'. */
  let current = 'village';
  ctx.loc = current;
  /** Активный ярус подземелья (null — подземелье не открыто). */
  let activeLevel = null;
  ctx.dungeonLevel = -1;

  /**
   * Переход между локациями.
   *
   * @param {string} next 'village' | 'barn' | 'tavern'
   */
  function setLocation(next, where = null) {
    // внутри храма есть переходы между нефом и звонарной: это одна сцена,
    // но игрок переносится в другой её конец
    if (current === next && !(next === 'church' && where)) return;
    // подземелье — не одна локация, а спуск по ярусам: вход начинает
    // (или продолжает) спуск, а переход между ярусами ведёт менеджер спуска
    if (next === 'dungeon' && current !== 'dungeon') {
      dungeonRun.start();
      return;
    }
    const prev = current;
    current = next;
    ctx.loc = current;
    if (current !== 'dungeon') {
      activeLevel = null;
      ctx.dungeonLevel = -1;
      // подсказка о печати — только в подземелье
      if (ctx.ui && ctx.ui.setSeal) ctx.ui.setSeal('');
    }

    const inBarn = current === 'barn';
    const inTavern = current === 'tavern';
    const inDungeon = current === 'dungeon';
    const inChurch = current === 'church';
    const homeIdx = current.startsWith('home') ? parseInt(current.slice(4), 10) : -1;
    const inHome = homeIdx >= 0 && homeIdx < homeLocs.length;
    const L = inBarn ? barnLoc : inTavern ? tavernLoc : inDungeon ? dungeonLoc
      : inChurch ? churchLoc
        : inHome ? homeLocs[homeIdx] : null;

    ctx.renderPass.scene = inBarn ? sceneBarn
      : inTavern ? sceneTavern
        : inDungeon ? sceneDungeon
          : inChurch ? sceneChurch
            : inHome ? homeLocs[homeIdx].scene : ctx.scene;
    ctx.player.setColliders(L ? L.colliders.boxes : ctx.colliders.boxes,
      L ? L.colliders.circles : ctx.colliders.circles);
    ctx.player.setPlatforms(L ? L.platforms : ctx.platforms);
    ctx.player.setFloors(L ? (L.floors || []) : ctx.floors);
    ctx.player.setClimbs(L ? (L.climbs || []) : []);
    ctx.player.dynamicCircles = L ? [] : ctx.animalCircles;

    /* --- звуковое пространство подстраивается под локацию --- */
    // под землёй — гул и эхо, шаги по камню; в храме — по каменным плитам;
    // в комнатах — глухие доски; на улице — ветер, птицы и трава под ногами
    if (ctx.ambience) {
      ctx.ambience.setInterior(inDungeon ? 'dungeon' : (L ? 'room' : 'outdoor'));
      const surface = inDungeon ? 'stone'
        : inChurch ? 'stone'
          : L ? 'wood'
            : 'grass';
      ctx.ambience.setSurface(surface);
    }

    // вошёл в дом — значит, это теперь дом хозяина: пёс будет ждать здесь
    if (current.startsWith('home')) ctx.playerHome = parseInt(current.slice(4), 10);

    // пёс уходит к дому хозяина и ждёт там
    if (ctx.systems.animals && ctx.systems.animals.onLocationChange) {
      ctx.systems.animals.onLocationChange();
    }

    // боёвка живёт только в подземелье: в деревне факела нет и теней нет
    if (ctx.systems.combat) {
      if (inDungeon) {
        ctx.systems.combat.setActive(true);
        if (ctx.systems.monsters) ctx.systems.monsters.spawn();
      } else {
        ctx.systems.combat.setActive(false);
        if (ctx.systems.monsters) ctx.systems.monsters.clear();
      }
    }

    // печати подземелья: новая вылазка — печати снова закрыты, а босс
    // снова запечатан (звери-то расставились заново)
    if (inDungeon && ctx.systems.progression) ctx.systems.progression.reset();

    if (L) {
      // в храм можно войти с юга (через крыльцо) и с севера (через заднюю
      // дверь); между нефом и звонарной дверь переносит по локации
      const sp = inChurch
        ? (where === 'back' ? (L.spawnBack || L.spawn)
          : where === 'tower' ? (L.spawnTower || L.spawn)
            : where === 'nave' ? (L.spawnNave || L.spawn)
              : L.spawn)
        : L.spawn;
      ctx.player.teleport(sp.x, sp.z, sp.yaw);
      ctx.player.y = 0; ctx.player.vy = 0; ctx.player.camY = null;
      ctx.ui.toast(inDungeon
        ? 'Подземелье. Холодный свет кристаллов и мёртвая тишина. Вглубь ведёт лестница в шахте.'
        : inTavern
          ? '«Уставший вепрь». Тепло, пахнет дымом и элем.'
          : inChurch
            ? `${CHURCH_NAME}. Цветной свет витражей, запах ладана, тишина.`
            : inHome
              ? `${homeLocs[homeIdx].name}. ${HOME_LINES[homeIdx] || ''}`.trim()
              : 'Амбар. Пахнет сеном и зерном.', 2600);
    } else {
      // назад — к той двери, откуда вошли
      if (prev.startsWith('home')) {
        const idx = parseInt(prev.slice(4), 10);
        const door = (ctx.doors.homes || [])[idx];
        if (door) {
          ctx.player.teleport(door.x, door.z, door.ry);
        }
      } else if (prev === 'dungeon') {
        const gate = ctx.doors.dungeon;
        ctx.player.teleport(gate.x, gate.z, gate.ry);
      } else if (prev === 'church') {
        // выход через заднюю дверь нефа — в задний двор, иначе к башне
        const door = where === 'churchBack' && ctx.doors.churchBack
          ? ctx.doors.churchBack : ctx.doors.church;
        ctx.player.teleport(door.x, door.z, door.ry);
      } else if (prev === 'tavern') {
        // выход через сени — к задней двери таверны, иначе к фасаду
        const back = where === 'tavernBack' && ctx.doors.tavernBack;
        const door = back ? ctx.doors.tavernBack : ctx.doors.tavern;
        ctx.player.teleport(door.x, door.z, back ? door.ry : ctx.doors.tavernRy);
      } else {
        const barnExit = ctx.doors.barnExit;
        const rx = barnExit.x + (-5.4) * Math.sin(barnExit.ry);
        const rz = barnExit.z + (-5.4) * Math.cos(barnExit.ry);
        ctx.player.teleport(rx, rz, barnExit.ry);
      }
      ctx.player.y = 0; ctx.player.vy = 0; ctx.player.camY = null;
      ctx.ui.toast('Вы вернулись в деревню.', 2200);
    }
    ctx.player.keys.clear();
    // смена локации — повод для автосохранения
    if (ctx.onLocationChanged) ctx.onLocationChanged();
  }

  /* ================================================================
   *  СПУСК ПО ЯРУСАМ
   *
   *  Подземелье — пять ярусов. Четыре верхних строятся процедурно,
   *  пятый (зал Врат с боссом) остался прежним. Зачистил ярус — печать
   *  спуска падает, и игрока переносит на следующий, более глубокий.
   * ================================================================ */

  /**
   * Переключить игрока на ярус подземелья.
   *
   * @param {object} level ярус
   * @param {number} index номер яруса
   */
  function switchLevel(level, index) {
    current = 'dungeon';
    ctx.loc = 'dungeon';
    ctx.dungeonLevel = index;
    activeLevel = level;

    ctx.renderPass.scene = level.scene;
    ctx.player.setColliders(level.colliders.boxes, level.colliders.circles);
    ctx.player.setPlatforms(level.platforms || []);
    ctx.player.setFloors(level.floors || []);
    ctx.player.setClimbs(level.climbs || []);
    ctx.player.dynamicCircles = [];

    // под землёй — гул и эхо, шаги по камню
    if (ctx.ambience) {
      ctx.ambience.setInterior('dungeon');
      ctx.ambience.setSurface('stone');
    }
    if (ctx.systems.animals && ctx.systems.animals.onLocationChange) {
      ctx.systems.animals.onLocationChange();
    }

    // боёвка живёт только в подземелье: в деревне факела нет и теней нет
    if (ctx.systems.combat) {
      ctx.systems.combat.setActive(true);
      if (ctx.systems.monsters) ctx.systems.monsters.spawn();
    }
    // печати яруса снова закрыты, а босс снова запечатан
    if (ctx.systems.progression) ctx.systems.progression.reset();

    const sp = level.spawn;
    ctx.player.teleport(sp.x, sp.z, sp.yaw);
    ctx.player.y = 0; ctx.player.vy = 0; ctx.player.camY = null;
    ctx.player.keys.clear();

    ctx.ui.toast(level.line || 'Подземелье.', 3200);
    if (ctx.onLocationChanged) ctx.onLocationChanged();
  }

  /**
   * Точки яруса: спуск вниз, подъём наверх, детали и факелы.
   *
   * Точки помечены номером яруса: у каждого яруса своя система координат,
   * и без метки точка одного яруса срабатывала бы в другом.
   *
   * @param {object} level ярус
   * @param {number} index номер яруса
   */
  function registerLevelInteractions(level, index) {
    if (!level.procedural) return;

    // спуск вниз — только когда печать упала
    add(new THREE.Vector3(level.exit.x, level.exit.y + 1.0, level.exit.z), 2.8,
      'Спуститься глубже', () => {
        const seal = (level.seals || []).find((s) => s.id === 'descent');
        if (seal && !seal.open) {
          const m = ctx.systems.monsters;
          const counts = m && m.zoneCounts ? m.zoneCounts() : null;
          const left = counts && counts[level.zone.id] ? counts[level.zone.id].alive : 0;
          ctx.ui.toast(left > 0
            ? `Печать спуска не пускает дальше: в зале осталось врагов — ${left}.`
            : 'Печать спуска слабеет…', 3200);
          return;
        }
        dungeonRun.descend();
      }, 'dungeon', index);

    // подъём наверх: с первого яруса — на поверхность, с остальных — выше
    // (ORDINAL[index] — порядковый номер того яруса, на который поднимаемся:
    //  со второго — на первый, с пятого — на четвёртый)
    const upLabel = index === 0
      ? 'Подняться на поверхность'
      : `Подняться на ${ORDINAL[index]} ярус`;
    add(new THREE.Vector3(level.up.x, level.up.y + 1.0, level.up.z), 2.6, upLabel, () => {
      if (index === 0) {
        setLocation('village');
        return;
      }
      dungeonRun.ascend();
    }, 'dungeon', index);

    // точки для осмотра
    level.spots.forEach((spot) => {
      add(spot.pos.clone(), 2.6, 'Осмотреть', () => {
        ctx.ui.toast(spot.line, 3600);
      }, 'dungeon', index);
    });

    // снимаемые факелы: забрать свет себе
    (level.torchBrackets || []).forEach((b) => {
      add(new THREE.Vector3(b.x, b.y, b.z), 2.4, 'Снять факел с кронштейна', () => {
        if (b.taken) return;
        b.taken = true;
        if (b.flame) b.flame.visible = false;
        if (b.light) b.light.intensity = 0;
        const combat = ctx.systems.combat;
        if (combat) combat.state.fuel = 100;
        if (ctx.ambience) ctx.ambience.torchLight();
        ctx.ui.toast('Факел с кронштейна теперь у вас в руке. Вокруг стало темнее.', 3200);
      }, 'dungeon', index);
    });
  }

  /** Порядковые числительные для названий ярусов. */
  const ORDINAL = ['', 'первый', 'второй', 'третий', 'четвёртый', 'пятый'];

  const dungeonRun = createDungeonRun(ctx, {
    bossLevel,
    switchLevel,
    onBuilt: registerLevelInteractions,
    seedBase: () => 1,
  });

  /* ---------------- взаимодействия внутри локаций ---------------- */
  const add = ctx.systems.interactions.add;

  /* ---- бармен: поговорить ----
   * Интеракт ходит вместе с барменом, поэтому его позиция обновляется
   * каждый кадр (см. updateNpc).
   *
   * Отдельной точки «Торговать с трактирщиком» больше нет: она стояла
   * у стойки и перехватывала нажатие E — стоя перед Хортом, игрок
   * открывал лавку вместо разговора. Теперь E на Хорте всегда открывает
   * разговор, а торговля — по кнопке «Торговать» в окне диалога.
   */
  const talkToBarkeep = add(new THREE.Vector3(barkeepNpc.x, 1.4, barkeepNpc.z), 2.9,
    'Поговорить с трактирщиком', () => {
      if (barkeepNpc.away) {
        ctx.ui.toast('Трактир закрыт: Хорт ушёл домой. Вернётся с рассветом.', 3000);
        return;
      }
      if (ctx.systems.dialog) ctx.systems.dialog.open('barkeep');
    }, 'tavern');

  /**
   * Обновление персонажей локации: бармен ходит за стойкой, смотрит на
   * игрока, а с наступлением ночи уходит домой.
   *
   * @param {number} dt кадр в секундах
   * @param {number} t  мировое время
   */
  function updateNpc(dt, t) {
    const night = !!(ctx.env && ctx.env.target === 'night');
    const wasAway = barkeepNpc.away;
    barkeepNpc.setAway(night);
    if (night !== wasAway) {
      ctx.ui.toast(night
        ? 'Хорт задул свечу и ушёл домой через заднюю дверь.'
        : 'Хорт вернулся: протёр стойку, зажёг свечу и ждёт гостей.', 3200);
    }
    barkeepNpc.update(dt, t, ctx.player.pos);
    talkToBarkeep.pos.set(barkeepNpc.x, 1.4, barkeepNpc.z);
  }

  // амбар
  add(new THREE.Vector3(barnLoc.exitDoor.x, 1.4, barnLoc.exitDoor.z), 2.6,
    'Выйти из амбара', () => setLocation('village'), 'barn');

  const barnCartLines = [
    'Телега гружена мешками: вчера привезли зерно с мельницы.',
    'Колёса крепкие, оглобли ровные. На такой и до ярмарки доедешь.',
  ];
  [{ x: -3.4, z: 2.6 }, { x: 4.6, z: 2.2 }].forEach((c, i) => {
    add(new THREE.Vector3(c.x, 1.1, c.z), 2.1, 'Осмотреть телегу',
      () => ctx.ui.toast(barnCartLines[i % barnCartLines.length]), 'barn');
  });
  add(new THREE.Vector3(2.6, 4.9, -3.4), 2.2, 'Осмотреть сено',
    () => ctx.ui.toast('Сено сухое, душистое. Зимой коровы голодать не будут.'), 'barn');
  add(new THREE.Vector3(5.0, 1.2, -3.4), 2.2, 'Осмотреть верстак',
    () => ctx.ui.toast('На верстаке — топор, колода и свежая стружка.'), 'barn');

  // таверна
  add(new THREE.Vector3(tavernLoc.exitDoor.x, 1.4, tavernLoc.exitDoor.z), 2.6,
    'Выйти из трактира', () => setLocation('village'), 'tavern');
  add(new THREE.Vector3(-6.5, 1.2, 0), 2.4, 'Погреться у очага',
    () => ctx.ui.toast('Очаг пышет жаром. Потрескивают дрова.'), 'tavern');
  add(new THREE.Vector3(5.0, 1.5, -1.0), 2.4, 'Осмотреть стойку',
    () => ctx.ui.toast('Бутылки на полках — от тёмного эля до прозрачной сливовицы.'), 'tavern');
  add(new THREE.Vector3(-7.0, 2.0, -3.4), 2.0, 'Взять лютню',
    () => ctx.ui.toast('Струны звонкие, но пыльные — на лютне давно никто не играл.'), 'tavern');
  add(new THREE.Vector3(-2.6, 1.0, 2.0), 2.2, 'Сесть за стол',
    () => ctx.ui.toast('Дубовый стол, весь в зарубках и кругах от кружек. Хорошее место.'), 'tavern');
  // задняя дверь за стойкой: её можно отворить и выйти в сени
  add(new THREE.Vector3(tavernLoc.barExit.x - 1.05, 1.4, tavernLoc.barExit.z), 2.2,
    'Открыть заднюю дверь', () => {
      if (tavernLoc.openBackDoor()) {
        ctx.ui.toast('Щеколда щёлкнула, дверь подалась. За ней — сени с бочками и дровами.', 3200);
      } else {
        ctx.ui.toast('Дверь уже открыта. В сенях пахнет дровами и пролитым элем.', 2600);
      }
    }, 'tavern');
  // выход из сеней на улицу — с задней стороны таверны
  add(new THREE.Vector3(tavernLoc.backExit.x - 0.5, 1.4, tavernLoc.backExit.z), 2.4,
    'Выйти на улицу', () => {
      ctx.ui.toast('Вы выходите на задний двор трактира. За забором — тропа к мельнице.', 2800);
      setLocation('village', 'tavernBack');
    }, 'tavern');

  /* ---- дома: выход и детали ---- */
  homeLocs.forEach((loc, i) => {
    add(new THREE.Vector3(loc.exitDoor.x, 1.3, loc.exitDoor.z), 2.4,
      'Выйти из дома', () => setLocation('village'), `home${i}`);
    loc.spots.forEach((spot, k) => {
      add(spot[0], 2.1, spot[1], () => {
        ctx.ui.toast(loc.lines[k % loc.lines.length], 3600);
      }, `home${i}`);
    });
  });

  /* ---- храм: выход, колокол и детали ---- */
  add(new THREE.Vector3(churchLoc.exitDoor.x, 1.4, churchLoc.exitDoor.z), 2.6,
    'Выйти из храма', () => setLocation('village'), 'church');
  // задняя дверь нефа: рабочий выход в задний двор
  add(new THREE.Vector3(churchLoc.backExit.x, 1.4, churchLoc.backExit.z), 2.6,
    'Открыть тяжёлую дверь', () => {
      ctx.ui.toast('Засов отодвинут. За дверью — задний двор и тропа вниз, в долину.', 3200);
      setLocation('village', 'churchBack');
    }, 'church');
  // колокол — только наверху, в самой колокольне: с пола он недоступен
  const bellAct = add(churchLoc.bellPoint.clone(), 2.6, 'Ударить в колокол', () => {
    churchLoc.ringBell();
    if (ctx.ambience && ctx.ambience.bell) ctx.ambience.bell();
    ctx.ui.toast('Колокол гудит над долиной — глухо и тепло. Звук уходит далеко вниз.', 3200);
  }, 'church');
  bellAct.y = 9.2;          // галерея башни: на каком уровне ног срабатывает интеракт
  bellAct.yTol = 1.6;
  // Дверь из нефа в звонарную: переход между двумя половинами храма.
  // Сцена одна и та же, но игрок переносится к другой двери.
  if (churchLoc.naveDoor) {
    add(new THREE.Vector3(churchLoc.naveDoor.x, 1.4, churchLoc.naveDoor.z - 0.9), 2.4,
      'Открыть дверь в башню', () => {
        ctx.ui.toast('За дверью — винтовая лестница. Наверху, на перекладине, висит колокол.', 3200);
        setLocation('church', 'tower');
      }, 'church');
    add(new THREE.Vector3(churchLoc.naveDoor.x, 1.4, churchLoc.naveDoor.z + 0.9), 2.4,
      'Вернуться в неф', () => setLocation('church', 'nave'), 'church');
  }
  churchLoc.spots.forEach((spot, k) => {
    // Подпись — действие («Осмотреть курильницу»), описание — в тексте осмотра.
    // Раньше описание стояло в подписи, и игрок вместо действия видел
    // «Курильница дымит ладаном…».
    const text = spot.length > 2 ? spot[2] : churchLoc.lines[k % churchLoc.lines.length];
    add(spot[0], 2.3, spot[1], () => {
      ctx.ui.toast(text, 3600);
    }, 'church');
  });

  /* ---- подземелье: вход и выход ---- */
  add(new THREE.Vector3(dungeonGatePoint.foot.x, 1.4, dungeonGatePoint.foot.z), 3.4,
    'Спуститься в подземелье', () => setLocation('dungeon'));

  // Подъём из зала Врат наверх — путь один, и он на виду: старый портал
  // в северной стене входного зала.
  //
  // Раньше здесь стояли две лестницы: «Подняться на поверхность» (от прежней
  // раскладки, когда пещера начиналась с этого зала, а портал вёл в деревню)
  // и лестница на четвёртый ярус. Вторая шла от невидимой точки, и игрок
  // не понимал, откуда выход. Теперь лестница одна, и она у портала.
  add(new THREE.Vector3(dungeonLoc.exit.x, dungeonLoc.exit.y, dungeonLoc.exit.z), 3.0,
    'Подняться на четвёртый ярус', () => {
      if (dungeonRun.ascend()) {
        ctx.ui.toast('Наверх, на четвёртый ярус — склеп големов. Там пахнет железом и сыростью.', 2800);
      }
    }, 'dungeon', BOSS_INDEX);

  /* ---- переход между ярусами: лестницы нет, спуск мгновенный ---- */
  // Спуск в зал Врат: у края шахты. Пока печать шахты держит — не спустишься.
  add(new THREE.Vector3(dungeonLoc.shaftTop.x, dungeonLoc.shaftTop.y + 1.0, dungeonLoc.shaftTop.z), 2.8,
    'Спуститься в зал Врат', () => {
      const seal = (dungeonLoc.seals || []).find((s) => s.id === 'crystal');
      if (seal && !seal.open) {
        const m = ctx.systems.monsters;
        const counts = m && m.zoneCounts ? m.zoneCounts() : null;
        const left = counts && counts.crystal ? counts.crystal.alive : 0;
        ctx.ui.toast(left > 0
          ? `Печать шахты не пускает дальше: в кристальном зале осталось врагов — ${left}.`
          : 'Печать шахты слабеет… ещё минута.', 3200);
        return;
      }
      ctx.player.teleport(dungeonLoc.spawnDeep.x, dungeonLoc.spawnDeep.z, dungeonLoc.spawnDeep.yaw);
      ctx.player.y = 0; ctx.player.vy = 0; ctx.player.camY = null;
      ctx.player.keys.clear();
      ctx.ui.toast('Зал Врат — пятый, последний ярус. Здесь холоднее, и из глубины тянет чьим-то дыханием.', 3000);
    }, 'dungeon', BOSS_INDEX);

  // Подъём обратно: из ниши шахты, со стороны зала Врат.
  add(new THREE.Vector3(dungeonLoc.shaftBottom.x, dungeonLoc.shaftBottom.y + 1.0, dungeonLoc.shaftBottom.z), 2.8,
    'Подняться в кристальный зал', () => {
      ctx.player.teleport(dungeonLoc.spawnTop.x, dungeonLoc.spawnTop.z, dungeonLoc.spawnTop.yaw);
      ctx.player.y = 0; ctx.player.vy = 0; ctx.player.camY = null;
      ctx.player.keys.clear();
      ctx.ui.toast('Кристальный зал. Снова холодный свет и тишина.', 2600);
    }, 'dungeon', BOSS_INDEX);

  const dungeonLines = [
    'Кристаллы растут прямо из камня, ладонь от них стынет. В долине таких не сыщешь.',
    'Врата в глубине: огромный синий самоцвет, внутри которого будто клубится туман.',
    'Колонны из тёмного камня держат свод. Кто и зачем их поставил — неизвестно.',
    'По полу стелется сизый туман. Звуки здесь глохнут, будто пещера прислушивается.',
    'Знаки на стене светятся синим. Их не высекли — нарисовали чем-то жидким.',
    'Самоцвет лежит в пыли, будто его положили только что. Рядом никого.',
  ];
  const dungeonSpots = [
    [dungeonLoc.spots.crystal, 'Осмотреть кристалл'],
    [dungeonLoc.spots.gate, 'Осмотреть Врата'],
    [dungeonLoc.spots.pillar, 'Осмотреть колонну'],
    [dungeonLoc.spots.fog, 'Прислушаться к туману'],
    [dungeonLoc.spots.runes, 'Прочитать руны на стене'],
    [dungeonLoc.spots.gems[0], 'Осмотреть самоцвет'],
    [dungeonLoc.spots.gems[1], 'Осмотреть самоцвет'],
  ];
  dungeonSpots.forEach((spot, i) => {
    const v = spot[0];
    const label = spot[1];
    add(new THREE.Vector3(v.x, v.y, v.z), 2.6, label,
      () => {
        // кристаллы и самоцветы отзываются тонким звоном
        if (label.startsWith('Осмотреть кристалл') || label.startsWith('Осмотреть самоцвет')) {
          if (ctx.ambience) ctx.ambience.crystalChime();
        }
        ctx.ui.toast(dungeonLines[i % dungeonLines.length], 3600);
      }, 'dungeon', BOSS_INDEX);
  });

  // снимаемые факелы на кронштейнах: забрать свет себе
  (dungeonLoc.torchBrackets || []).forEach((b, i) => {
    add(new THREE.Vector3(b.x, b.y, b.z), 2.4, 'Снять факел с кронштейна', () => {
      if (b.taken) return;
      b.taken = true;
      if (b.flame) b.flame.visible = false;
      if (b.light) b.light.intensity = 0;
      const combat = ctx.systems.combat;
      if (combat) combat.state.fuel = 100;
      if (ctx.ambience) ctx.ambience.torchLight();
      ctx.ui.toast('Факел с кронштейна теперь у вас в руке. Вокруг стало темнее.', 3200);
    }, 'dungeon', BOSS_INDEX);
  });

  // прикосновение к Вратам — самый мрачный момент локации
  add(new THREE.Vector3(dungeonLoc.gateHall.x, dungeonLoc.gateHall.y + 1.6, dungeonLoc.gateHall.z - 3.2), 3.0,
    'Прикоснуться к Вратам', () => {
      const monsters = ctx.systems.monsters;
      const cleared = monsters ? monsters.guardsCleared() : false;
      if (ctx.ambience) ctx.ambience.deepBoom();
      if (cleared) {
        // стражи рассеяны — Врата отвечают
        const lights = dungeonLoc.lights;
        if (lights) lights.gateBoost = 2.0;
        setTimeout(() => { if (lights) lights.gateBoost = 0; }, 8000);
        if (ctx.ambience) ctx.ambience.crystalChime();
        ctx.ui.toast('Тишина после боя оказывается '
          + 'живой. Самоцвет горит ровно, будто ждёт. Где-то в глубине ударило — '
          + 'на этот раз тихо, почти ласково.', 6000);
      } else {
        ctx.ui.toast('Самоцвет холодит ладонь, и на миг кажется, что из глубины '
          + 'кто-то коснулся её в ответ. Где-то внизу глухо ударило. Потом всё стихло.', 5200);
      }
    }, 'dungeon', BOSS_INDEX);

  // ---- комнаты второго этажа: переночевать ----
  const nightLines = [
    'Вы устроились на ночь. Свеча догорела, за окном запел петух.',
    'Тёплая постель — и сон приходит сразу, будто только вас и ждал.',
    'Вы засыпаете под тихий скрип половиц. Утро начнётся с колокола.',
  ];

  /**
   * Переночевать: восстановить силы, сменить время на утро, сдвинуть
   * календарь на день и сохранить игру.
   *
   * @param {string} line что сказать игроку перед сном
   */
  function sleepThroughNight(line) {
    if (line) ctx.ui.toast(line, 4200);
    // ночь восстанавливает силы: раны заживают, отдохнувшие руки крепнут
    if (ctx.stats) {
      ctx.stats.hp = ctx.stats.maxHp;
      ctx.stats.restoreStamina(ctx.stats.maxStamina);
      ctx.stats.restoreMana(ctx.stats.maxMana);
      ctx.stats._changed();
    }
    if (ctx.systems.combat) ctx.systems.combat.state.fuel = 100;
    // ночь сменяется утром — и в доме, и на улице
    if (ctx.env) {
      ctx.env.setTimeOfDay('morning', true);
      ctx.ui.setTime('morning');
    }
    // переночевали — значит наступил новый день: двигаем календарь
    if (ctx.calendar) {
      ctx.calendar.nextDay();
      if (ctx.ui) ctx.ui.setDate(ctx.calendar.label());
      if (ctx.ui) ctx.ui.toast(ctx.calendar.info.note, 4200);
    }
    // и сохраняемся: это самое безопасное место в игре
    if (ctx.saveGame) ctx.saveGame(true);
  }

  (tavernLoc.rooms || []).forEach((room, i) => {
    add(new THREE.Vector3(room.bedX, room.bedY, room.bedZ), 1.7,
      `Переночевать в комнате ${room.name}`,
      () => {
        // переночевать можно только на втором этаже.
        // pos.y у игрока всегда 0 — высота считается как пол + смещение
        if (ctx.player.groundY + ctx.player.y < 3.0) {
          ctx.ui.toast('Сначала поднимитесь на второй этаж — лестница у очага.');
          return;
        }
        sleepThroughNight(nightLines[i % nightLines.length]);
      }, 'tavern');
  });

  /* ---- дом игрока: спать тут уже негде ---- */
  // Кровати в своём доме больше нет (по вашей просьбе дом пустой), поэтому
  // переночевать можно только в трактире: у Хорта или в комнатах второго
  // этажа. Дом остаётся открытым всегда — зайти и посмотреть можно.
  // Если в доме появится постель, точка «Лечь и поспать» вернётся сюда.

  return {
    setLocation,
    WARM_OUT,
    TAVERN_BG,
    DUNGEON_BG,
    CHURCH_BG,
    barnLoc,
    tavernLoc,
    dungeonLoc,
    churchLoc,
    homeLocs,
    sceneBarn,
    sceneTavern,
    sceneDungeon,
    sceneChurch,
    /** Персонажи по идентификатору — их находит диалог. */
    npcs: { barkeep: barkeepNpc },
    /** Обновление персонажей (вызывается из игрового цикла). */
    updateNpc,
    /** Текущая локация. */
    get current() { return current; },
    /** Активный ярус подземелья.
     *
     *  Если подземелье ещё не открыто, отдаём зал Врат: так «звери в
     *  пещере» можно расставить и не заходя в подземелье.
     */
    get activeDungeon() { return activeLevel || bossLevel(); },
    /** Менеджер спуска по ярусам. */
    dungeonRun,
    /** Описания процедурных ярусов (для проверок и подсказок). */
    dungeonLevels: DUNGEON_LEVELS,
  };
}
