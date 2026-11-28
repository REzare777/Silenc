/**
 * ============================================================================
 *  СПУСК ПО ЯРУСАМ: пять уровней подземелья
 * ============================================================================
 *
 *  Подземелье — это лестница вниз, а не одна большая пещера:
 *
 *      Ярус I    Входная падь     — процедурный, мелочь
 *      Ярус II   Костяной зал     — процедурный, другая мелочь
 *      Ярус III  Слизевой зал     — процедурный, обычные звери
 *      Ярус IV   Склеп големов    — процедурный, крепкие звери
 *      Ярус V    Зал Врат          — нынешнее подземелье, босс и стража
 *
 *  Первые четыре яруса строятся процедурно (world/dungeonLevel.js): каждый
 *  зал — другой формы, с другим рельефом и своим набором зверей. Пятый
 *  ярус остался прежним: это и есть комната босса.
 *
 *  Правило спуска
 *  ---------------
 *  Пока в ярусе живы звери — печать спуска держит проём вниз. Зачистил ярус
 *  — печать пала, и игрока переносит на следующий, более глубокий ярус.
 *  Перенос происходит сам (через несколько секунд после зачистки) либо
 *  мгновенно, если игрок шагнул в открывшийся проём.
 *
 *  Модуль не трогает сцену и игрока напрямую: он говорит «вошли на ярус
 *  такой-то» (hooks.switchLevel), а locations.js переключает сцену,
 *  коллайдеры и точку входа.
 *
 *  @module game/dungeonRun
 */

import { DUNGEON_LEVELS, buildDungeonLevel } from '../world/dungeonLevel.js';

/** Номер зала Врат — последний, пятый ярус. */
export const BOSS_INDEX = DUNGEON_LEVELS.length;

/** Сколько секунд ждать перед переносом на следующий ярус. */
const DESCEND_DELAY = 3.2;

/**
 * Создать систему спуска по ярусам.
 *
 * @param {object} ctx контекст игры
 * @param {object} hooks крючки: { bossLevel, switchLevel, seedBase }
 * @returns {object} система спуска
 */
export function createDungeonRun(ctx, hooks) {
  /** @type {object[]} построенные ярусы (индекс — номер яруса) */
  const levels = [];
  let index = -1;               // текущий ярус
  let deepest = 0;              // самый глубокий достигнутый ярус
  let descendT = 0;             // отсчёт до переноса вниз
  let cleared = false;          // текущий ярус зачищен
  let lastHud = '';             // последняя подсказка в интерфейсе

  /**
   * Построить ярус, если он ещё не построен.
   *
   * @param {number} i номер яруса
   * @returns {object} ярус
   */
  function ensure(i) {
    if (!levels[i]) {
      levels[i] = i === BOSS_INDEX
        ? hooks.bossLevel()
        : buildDungeonLevel(ctx.M, ctx.glowTex, DUNGEON_LEVELS[i], hooks.seedBase());
      // ярус построен — надо повесить его точки (спуск, подъём, детали)
      if (hooks.onBuilt) hooks.onBuilt(levels[i], i);
    }
    return levels[i];
  }

  /**
   * Текущий ярус.
   *
   * @returns {object|null} ярус
   */
  function current() {
    return index >= 0 ? levels[index] || null : null;
  }

  /**
   * Перейти на ярус: переключить сцену, коллайдеры и точку входа.
   *
   * @param {number} i номер яруса
   * @returns {object} ярус
   */
  function enter(i) {
    const lvl = ensure(i);
    index = i;
    if (i > deepest) deepest = i;
    cleared = false;
    descendT = 0;
    lastHud = '';              // подсказка в интерфейсе — с нового яруса
    if (lvl.resetSeals) lvl.resetSeals();
    hooks.switchLevel(lvl, i);
    return lvl;
  }

  /**
   * Войти в подземелье с поверхности.
   *
   * Возвращает игрока туда, где он в прошлый раз остановился: если он
   * уже спускался до третьего яруса, то начнёт с него, а не с первого.
   *
   * @returns {object} ярус
   */
  function start() {
    return enter(deepest);
  }

  /**
   * Спуститься на следующий, более глубокий ярус.
   *
   * @returns {boolean} получилось ли
   */
  function descend() {
    if (index < 0 || index >= BOSS_INDEX) return false;
    enter(index + 1);
    return true;
  }

  /**
   * Подняться на предыдущий ярус.
   *
   * @returns {boolean} получилось ли
   */
  function ascend() {
    if (index <= 0) return false;
    enter(index - 1);
    return true;
  }

  /**
   * Проверка зачистки и перенос вниз.
   *
   * @param {number} dt кадр в секундах
   */
  function update(dt) {
    const lvl = current();
    if (!lvl || !lvl.procedural) return;
    const m = ctx.systems.monsters;
    if (!m) return;

    // 1) подсказка: сколько зверей ещё осталось на ярусе
    const counts = m.zoneCounts ? m.zoneCounts() : null;
    const c = counts ? counts[lvl.zone.id] : null;
    const left = c ? c.alive : 0;
    const hud = cleared
      ? `Ярус ${lvl.num}: зачищен — проём вниз открыт`
      : `Ярус ${lvl.num}: в зале осталось врагов — ${left}`;
    if (hud !== lastHud) {
      lastHud = hud;
      if (ctx.ui && ctx.ui.setSeal) ctx.ui.setSeal(hud);
    }

    // 2) ярус зачищен — печать спуска падает
    if (!cleared && c && c.total > 0 && c.alive === 0) {
      cleared = true;
      lvl.openSeal('descent');
      if (ctx.ambience) ctx.ambience.deepBoom();
      if (ctx.ui) {
        ctx.ui.toast(`${lvl.name}: зачищено. Печать спуска упала — проём вниз открыт.`, 4200);
      }
      descendT = DESCEND_DELAY;
    }

    // 3) шагнул в открывшийся проём — значит, пора глубже.
    //    Проверяем раньше отсчёта: проём открыт, и стоять в нём незачем.
    if (cleared && ctx.player) {
      const p = ctx.player.pos;
      if (Math.hypot(p.x - lvl.exit.x, p.z - lvl.exit.z) < 1.3) {
        descendT = 0;
        descend();
        return;
      }
    }

    // 4) перенос на следующий ярус — если игрок не пошёл в проём сам
    if (descendT > 0) {
      descendT -= dt;
      if (descendT <= 0) {
        descendT = 0;
        descend();
      }
    }
  }

  /**
   * Вспомнить, до какого яруса игрок доходил.
   *
   * Нужно после загрузки сохранения: без этого вылазка в подземелье
   * начиналась бы с первого яруса, хотя игрок уже уходил глубже.
   *
   * @param {number} i номер яруса
   */
  function setDeepest(i) {
    if (typeof i === 'number' && i > deepest && i <= BOSS_INDEX) deepest = i;
  }

  /**
   * Состояние спуска — для проверок и отладки.
   *
   * @returns {object} состояние
   */
  function state() {
    const lvl = current();
    return {
      index,
      deepest,
      cleared,
      count: levels.length,
      name: lvl ? lvl.name : null,
      procedural: lvl ? !!lvl.procedural : false,
      seals: lvl && lvl.seals ? lvl.seals.map((s) => ({ id: s.id, open: s.open })) : [],
    };
  }

  return {
    levels, current, ensure, enter, start, descend, ascend, update, state, setDeepest,
    get index() { return index; },
    get deepest() { return deepest; },
    get cleared() { return cleared; },
  };
}
