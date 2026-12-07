/**
 * ============================================================================
 *  Взаимодействия (клавиша E)
 * ============================================================================
 *
 *  Каждый объект, с которым можно что-то сделать, регистрируется здесь как
 *  «интеракт»:
 *
 *  ```js
 *  interactions.add({
 *    pos: new THREE.Vector3(0, 1.2, 0),
 *    radius: 2.8,
 *    label: 'Набрать воды',
 *    act: () => ctx.ui.toast('Вода из колодца — ледяная и чистая.'),
 *  });
 *  ```
 *
 *  У интеракта есть поле `where` — локация, в которой он доступен:
 *  `'village'` (по умолчанию), `'barn'` или `'tavern'`. Так одна и та же
 *  система обслуживает все три локации.
 *
 *  @module game/interactions
 */

/**
 * Создаёт реестр взаимодействий.
 *
 * @param {object} ctx контекст игры
 * @returns {object} реестр взаимодействий
 */
export function createInteractions(ctx) {

  /**
   * Добавить действие по нажатию E.
   *
   * @param {THREE.Vector3} pos точка действия в мировых координатах
   * @param {number} radius радиус срабатывания
   * @param {string} label подпись в подсказке
   * @param {Function} act что делать
   * @param {string} [where] локация: 'village' | 'barn' | 'tavern' | 'dungeon'
   * @param {number} [level] номер яруса подземелья (для действий внутри него)
   * @returns {object} зарегистрированный интеракт (позицию можно двигать)
   */
  function add(pos, radius, label, act, where = 'village', level = undefined) {
    const it = { pos, radius, label, act, where, level };
    ctx.interactables.push(it);
    return it;
  }

  /**
   * Ближайшее доступное действие в текущей локации.
   *
   * @returns {object|null} интеракт или null
   */
  /** Насколько широким должен быть взгляд, чтобы объект попал в подсказку (рад). */
  const GAZE_CONE = 0.85;

  /**
   * На каком расстоянии объект ещё показывается, когда игрок смотрит в сторону.
   * Всё, что дальше, молчит: подсказка не должна предлагать то, мимо чего
   * игрок смотрит.
   */
  const NEAR_SHOW = 1.0;

  /**
   * Угол между направлением взгляда и направлением на объект.
   *
   * Считается в горизонтали: наклон головы на выбор объекта не влияет.
   *
   * @param {object} it интеракт
   * @returns {number} угол в радианах (0 — прямо по курсу)
   */
  function gazeAngle(it) {
    const p = ctx.player;
    if (!p) return Math.PI;
    // камера смотрит по yaw игрока: вперёд — (-sin yaw, -cos yaw)
    const fx = -Math.sin(p.yaw);
    const fz = -Math.cos(p.yaw);
    let dx = it.pos.x - p.pos.x;
    let dz = it.pos.z - p.pos.z;
    const dl = Math.hypot(dx, dz);
    if (dl < 1e-4) return 0;
    dx /= dl; dz /= dl;
    const c = fx * dx + fz * dz;
    return Math.acos(Math.max(-1, Math.min(1, c)));
  }

  /**
   * Доступное действие в текущей локации.
   *
   * Сначала выбирается то, на что игрок СМОТРИТ: раньше бралось просто
   * ближайшее, и рядом с псом подсказка всегда была «Дать команду псу»,
   * даже когда игрок смотрел в другую сторону.
   *
   * @returns {object|null} интеракт или null
   */
  function nearest() {
    const cands = [];
    // высота ног игрока: интеракт наверху (колокол в башне) не должен
    // срабатывать, когда игрок стоит внизу, под ним
    const feet = ctx.player.y + ctx.player.groundY;
    for (const it of ctx.interactables) {
      if ((it.where || 'village') !== ctx.loc) continue;
      // в подземельле у каждого яруса своя система координат: действие
      // другого яруса не должно срабатывать, даже если точки совпали
      if (it.level !== undefined && it.level !== ctx.dungeonLevel) continue;
      if (it.y !== undefined && Math.abs(feet - it.y) > (it.yTol ?? 1.8)) continue;
      const dx = ctx.player.pos.x - it.pos.x;
      const dz = ctx.player.pos.z - it.pos.z;
      const d = Math.hypot(dx, dz);
      if (d < it.radius) cands.push({ it, d });
    }
    if (!cands.length) return null;

    // 1) то, на что игрок смотрит
    let looked = null, lookedScore = Infinity;
    for (const c of cands) {
      const ang = gazeAngle(c.it);
      if (ang > GAZE_CONE) continue;
      // ближе к центру взгляда — лучше; совсем близкие объекты чуть важнее
      const score = ang - Math.min(c.d, 4) * 0.04;
      if (score < lookedScore) { lookedScore = score; looked = c.it; }
    }
    if (looked) return looked;

    // 2) прямо перед собой ничего нет — показываем лишь то, что под самыми
    //    ногами: иначе рядом с псом подсказка снова была бы «Дать команду псу»,
    //    даже когда игрок смотрит в другую сторону
    let near = null, nearD = Infinity;
    for (const c of cands) {
      if (c.d > NEAR_SHOW) continue;
      if (c.d < nearD) { nearD = c.d; near = c.it; }
    }
    return near;
  }

  /**
   * Выполнить ближайшее действие.
   *
   * @returns {boolean} было ли что-то выполнено
   */
  function doInteract() {
    const it = nearest();
    if (!it) return false;
    it.act();
    return true;
  }

  return { add, nearest, doInteract };
}
