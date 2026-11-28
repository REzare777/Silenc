/**
 * ============================================================================
 *  Зверинец: данные для справочника в игре
 * ============================================================================
 *
 *  Что это
 *  -------
 *  Игра показывает игроку «Зверинец» — список всех пород подземелья с
 *  полными характеристиками: здоровье, урон, скорость, дальность, стойкость,
 *  броня, щит, где водится, что с него падает и как с ним бороться.
 *
 *  Зачем отдельный модуль
 *  ----------------------
 *  Таблица пород живёт в `src/game/monsters.js` (там же — бой), названия
 *  предметов добычи — в `src/game/items.js`, а интерфейс — в `src/ui.js`.
 *  Этот модуль — тонкий слой между ними: собирает из разных таблиц готовые
 *  строки для интерфейса и следит, чтобы «Зверинец» и документ
 *  `docs/БАЛАНС-МОБЫ.md` говорили об одном и том же.
 *
 *  Порядок пород — по ступени силы (мелочь → обычные → стража → владыка),
 *  внутри ступени — по убыванию опасности.
 *
 *  @module game/bestiary
 */

import { MONSTERS, TIERS, ZONES, LOOT_TABLE } from './monsters.js';
import { DUNGEON_LEVELS } from '../world/dungeonLevel.js';
import { LOOT } from './items.js';

/**
 * Название предмета по идентификатору.
 *
 * @param {string} id идентификатор предмета
 * @returns {string} название (или сам идентификатор, если предмета нет)
 */
function itemName(id) {
  const it = LOOT.find((x) => x.id === id);
  return it ? it.name : id;
}

/**
 * Где водится порода.
 *
 *  Раньше порода привязывалась к ступени силы: «обычные» — значит
 *  «Кристальный зал». Теперь подземелье разбито на яруса, и у каждой
 *  породы своё место: слизни водятся в «Слизевом зале», призрак — в
 *  «Склепе големов». Показываем ярус, где породу встречаешь впервые,
 *  а для тех, кто остался только в зале Врат, — название его зала.
 *
 * @param {object} spec порода
 * @returns {string[]} где водится
 */
function homeOf(spec) {
  if (spec.boss) return ['Зал Врат'];
  for (const lvl of DUNGEON_LEVELS) {
    if (lvl.kinds.indexOf(spec.id) >= 0) return [lvl.name];
  }
  const zone = ZONES.find((z) => z.tier === spec.tier);
  return zone ? [zone.name] : ['Зал Врат'];
}

/**
 * Собрать «Зверинец» — список пород, готовых к показу.
 *
 * @returns {object[]} породы по ступеням силы
 */
export function buildBestiary() {
  const tierById = new Map(TIERS.map((t) => [t.id, t]));
  return MONSTERS
    .map((spec) => {
      const tier = tierById.get(spec.tier) || TIERS[0];
      // где водится: свой ярус у каждой породы. Босс стоит отдельно —
      // в зале Врат, у самых Врат.
      const where = homeOf(spec);
      return {
        id: spec.id,
        name: spec.name,
        tier: spec.tier,
        tierName: tier.name,
        tierDesc: tier.desc,
        hp: spec.hp,
        dmg: spec.dmg,
        speed: spec.speed,
        aggro: spec.aggro,
        reach: spec.reach,
        cd: spec.cd,
        veil: spec.veil != null ? spec.veil : (spec.tier === 'boss' ? 6 : spec.tier === 'elite' ? 3 : 2),
        armor: spec.armor || 0,
        guard: spec.guard || 0,
        exp: spec.exp,
        sp: spec.sp,
        height: spec.height,
        ghost: !!spec.ghost,
        boss: !!spec.boss,
        where: where.join(' и '),
        desc: spec.desc || '',
        tip: spec.tip || '',
        drops: (LOOT_TABLE[spec.tier] || []).map((e) => itemName(e.id)),
      };
    })
    .sort((a, b) => {
      const ta = tierById.get(a.tier) || TIERS[0];
      const tb = tierById.get(b.tier) || TIERS[0];
      if (ta.order !== tb.order) return ta.order - tb.order;
      // внутри ступени — сначала самые опасные
      return (b.hp * b.dmg) - (a.hp * a.dmg);
    });
}

/**
 * Ступени силы для заголовков «Зверинца».
 *
 * @returns {object[]} ступени с описанием
 */
export function buildTiers() {
  return TIERS.slice().sort((a, b) => a.order - b.order);
}

/* ------------------------------------------------------------------
 *  Изучение пород
 * ------------------------------------------------------------------ */

/**
 * Сколько стоит запись о породе.
 *
 * Цена пропорциональна силе породы — её весу в общей таблице (`exp`):
 * мелочь стоит как пара рыб, владыка — как добрый час рыбалки. Считаем
 * от вера, округляя до пяти золотых, чтобы цены были круглыми.
 *
 * @param {object} spec порода
 * @returns {number} цена в золотых
 */
export function entryPrice(spec) {
  return Math.max(5, Math.round((spec.exp * 5) / 5) * 5);
}

/**
 * Товар для торговли: «запись в зверинце» о породе.
 *
 * Это не предмет, а услуга: купив запись, игрок навсегда узнаёт породу.
 * Поэтому у такой «записи» нет веса и она не попадает в сумку.
 *
 * @param {object} spec порода
 * @returns {object} товар для окна торговли
 */
export function entryGood(spec) {
  return {
    id: `codex_${spec.id}`,
    name: `Запись в зверинце: ${spec.name}`,
    kind: 'codex',
    species: spec.id,
    price: entryPrice(spec),
    value: 0,
    sell: 0,
    weight: 0,
    stackable: false,
    desc: `Хорт записал, как берут такую породу: ${spec.desc || ''}`,
  };
}

/**
 * Создать систему «Зверинца»: кто изучен, кто ещё нет.
 *
 * Породы открываются двумя путями:
 *   * убить зверя — запись бесплатна и появляется сразу;
 *   * купить запись у Хорта — цена зависит от силы породы.
 *
 * Открытые породы помнятся навсегда и переживают загрузку сохранения.
 *
 * @param {object} ctx контекст игры
 * @returns {object} система «Зверинца»
 */
export function createBestiary(ctx) {
  /** @type {Set<string>} изученные породы */
  const known = new Set();

  /**
   * Изучена ли порода.
   *
   * @param {string} id идентификатор породы
   * @returns {boolean}
   */
  function has(id) {
    return known.has(id);
  }

  /**
   * Открыть породу. Возвращает true, если она была открыта именно сейчас.
   *
   * @param {string} id идентификатор породы
   * @returns {boolean} открылась ли порода
   */
  function unlock(id) {
    if (!id || known.has(id)) return false;
    known.add(id);
    const spec = MONSTERS.find((m) => m.id === id);
    if (spec && ctx.ui && ctx.ui.toast) {
      ctx.ui.toast(`Новая порода в зверинце: ${spec.name}.`, 3600);
    }
    return true;
  }

  /**
   * Все породы с пометкой «изучено / нет» и ценой записи.
   *
   * @returns {object[]} породы
   */
  function entries() {
    return buildBestiary().map((e) => {
      const spec = MONSTERS.find((m) => m.id === e.id);
      return {
        ...e,
        known: known.has(e.id),
        price: spec ? entryPrice(spec) : 0,
      };
    });
  }

  /**
   * Записи, которые Хорт ещё может продать.
   *
   * @returns {object[]} товары
   */
  function forSale() {
    return MONSTERS
      .filter((m) => !known.has(m.id))
      .map((m) => entryGood(m));
  }

  /**
   * Снимок состояния для сохранения.
   *
   * @returns {object} данные
   */
  function snapshot() {
    return { known: [...known] };
  }

  /**
   * Восстановить состояние из сохранения.
   *
   * @param {object} data данные
   */
  function restore(data) {
    known.clear();
    if (!data || !Array.isArray(data.known)) return;
    for (const id of data.known) {
      if (MONSTERS.some((m) => m.id === id)) known.add(id);
    }
  }

  return {
    has, unlock, entries, forSale, snapshot, restore,
    /** Сколько пород изучено. */
    get count() { return known.size; },
    /** Сколько пород всего. */
    get total() { return MONSTERS.length; },
  };
}
