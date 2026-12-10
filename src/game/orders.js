/**
 * ============================================================================
 *  ЗАКАЗЫ ЖИТЕЛЕЙ
 * ============================================================================
 *
 *  Кроме двух больших дел (Хорт и Торн) в деревне есть обычная работа:
 *  жители пишут на доску, кому что нужно и сколько за это платят.
 *
 *  Как это устроено
 *  -----------------
 *  * На доске каждый день висят **записки**: два заказа от Марты, два от
 *    Олега и один-два от Ани. Состав меняется каждый день, но по одному и
 *    тому же правилу: день и год задают сдвиг списка, поэтому в один и тот
 *    же день заказы всегда одинаковые.
 *  * Записку можно **взять** — заказ переезжает в журнал дел, и там видно,
 *    сколько ещё принести.
 *  * Готовый заказ **сдают лично**: жителю, который его просил. Он отдаёт
 *    вещи и платит монеты.
 *
 *  Заказы выгоднее, чем продать то же самое Хорту: за рыбу он платит
 *  полную цену, а по заказу — с надбавкой. Поэтому доска — это способ
 *  заработать, а не пустая трата времени.
 *
 *  @module game/orders
 */

import { boardIcon } from '../world/ordersboard.js';

/**
 * Жители, которые оставляют заказы.
 *
 * @type {Record<string, {name: string, title: string}>}
 */
export const ORDER_GIVERS = {
  marta: { name: 'Марта', title: 'вдова и травница' },
  oleg: { name: 'Олег', title: 'писарь' },
  anya: { name: 'Аня', title: 'девочка с площади' },
};

/**
 * Каталог заказов.
 *
 * У каждого заказа один вид товара: так его можно честно посчитать по
 * сумке и показать в журнале («2 из 3»).
 *
 * @type {Array<{id: string, giver: string, title: string, need: string,
 *   item: string, count: number, reward: number}>}
 */
export const ORDER_CATALOG = [
  /* ------------------------------- Марта ------------------------------- */
  {
    id: 'marta_fish',
    giver: 'marta',
    title: 'Рыба на суп',
    need: '3 плотвы',
    item: 'plotva',
    count: 3,
    reward: 34,
  },
  {
    id: 'marta_mush',
    giver: 'marta',
    title: 'Грибы в котёл',
    need: '3 шляпки грибов',
    item: 'shroom_cap',
    count: 3,
    reward: 26,
  },
  {
    id: 'marta_moss',
    giver: 'marta',
    title: 'Мох на грядки',
    need: '3 мха с камня',
    item: 'moss_lump',
    count: 3,
    reward: 30,
  },

  /* ------------------------------- Олег ------------------------------- */
  {
    id: 'oleg_spore',
    giver: 'oleg',
    title: 'Споры для чернил',
    need: '2 споровой пыли',
    item: 'spore_powder',
    count: 2,
    reward: 40,
  },
  {
    id: 'oleg_glow',
    giver: 'oleg',
    title: 'Светящийся гриб',
    need: '2 светящиеся шляпки',
    item: 'glow_cap',
    count: 2,
    reward: 32,
  },
  {
    id: 'oleg_badge',
    giver: 'oleg',
    title: 'Жетон стража',
    need: '1 жетон стража',
    item: 'guard_badge',
    count: 1,
    reward: 42,
  },

  /* -------------------------------- Аня ------------------------------- */
  {
    id: 'anya_fish',
    giver: 'anya',
    title: 'Рыбка для кошки',
    need: '2 уклейки',
    item: 'ukleyka',
    count: 2,
    reward: 16,
  },
  {
    id: 'anya_glow',
    giver: 'anya',
    title: 'Гриб для фонарика',
    need: '1 светящаяся шляпка',
    item: 'glow_cap',
    count: 1,
    reward: 18,
  },
];

/** Сколько заказов одного жителя висят на доске в день. */
const PER_GIVER = 2;

/**
 * Создать систему заказов.
 *
 * @param {object} ctx контекст игры
 * @returns {object} система заказов
 */
export function createOrders(ctx) {
  /** id заказа → состояние: 'open' | 'taken' | 'done'. */
  const states = new Map();
  for (const o of ORDER_CATALOG) states.set(o.id, { id: o.id, state: 'open' });

  /** День и год, на которые посчитана текущая подборка заказов. */
  let day = -1;
  let year = -1;

  /**
   * Текущий день календаря.
   *
   * @returns {number}
   */
  function curDay() {
    return ctx.calendar ? ctx.calendar.day : 1;
  }

  /**
   * Текущий год календаря.
   *
   * @returns {number}
   */
  function curYear() {
    return ctx.calendar ? ctx.calendar.year : 1;
  }

  /**
   * Пересчитать подборку заказов на текущий день.
   *
   * @param {boolean} [force] пересчитать даже если день не изменился
   * @returns {boolean} true — подборка изменилась
   */
  function rotate(force = false) {
    const d = curDay();
    const y = curYear();
    if (!force && d === day && y === year) return false;
    const newDay = day !== -1 && (d !== day || y !== year);

    day = d;
    year = y;

    // заказы, сданные вчера, сегодня снова свободны
    if (newDay) {
      for (const s of states.values()) {
        if (s.state === 'done') s.state = 'open';
      }
    }

    // подборка: у каждого жителя своя, сдвинутая по списку
    const pools = new Map();
    for (const o of ORDER_CATALOG) {
      if (!pools.has(o.giver)) pools.set(o.giver, []);
      pools.get(o.giver).push(o);
    }
    for (const [giver, list] of pools) {
      const seed = Math.abs(y * 7919 + d * 104729 + giver.length * 131 + giver.charCodeAt(0));
      const start = seed % list.length;
      for (let i = 0; i < Math.min(PER_GIVER, list.length); i++) {
        const o = list[(start + i) % list.length];
        if (!states.has(o.id)) states.set(o.id, { id: o.id, state: 'open' });
      }
    }
    refresh();
    return true;
  }

  /**
   * Все заказы, которые сегодня висят на доске (включая взятые).
   *
   * @returns {Array<object>}
   */
  function todays() {
    rotate();
    const d = curDay();
    const y = curYear();
    const out = [];
    const pools = new Map();
    for (const o of ORDER_CATALOG) {
      if (!pools.has(o.giver)) pools.set(o.giver, []);
      pools.get(o.giver).push(o);
    }
    for (const [giver, list] of pools) {
      const seed = Math.abs(y * 7919 + d * 104729 + giver.length * 131 + giver.charCodeAt(0));
      const start = seed % list.length;
      for (let i = 0; i < Math.min(PER_GIVER, list.length); i++) {
        out.push(list[(start + i) % list.length]);
      }
    }
    return out;
  }

  /**
   * Заказы, которые ещё можно взять.
   *
   * @returns {Array<object>}
   */
  function available() {
    return todays().filter((o) => states.get(o.id).state === 'open');
  }

  /**
   * Взятые, но не сданные заказы.
   *
   * @returns {Array<object>}
   */
  function active() {
    const out = [];
    for (const o of ORDER_CATALOG) {
      const st = states.get(o.id);
      if (st && st.state === 'taken') out.push(o);
    }
    return out;
  }

  /**
   * Сколько нужно принести.
   *
   * @param {object} o заказ
   * @returns {number}
   */
  function have(o) {
    return ctx.inventory ? ctx.inventory.countOf(o.item) : 0;
  }

  /**
   * Готов ли заказ к сдаче.
   *
   * @param {object} o заказ
   * @returns {boolean}
   */
  function ready(o) {
    return have(o) >= o.count;
  }

  /**
   * Взять заказ с доски.
   *
   * @param {string} id id заказа
   * @returns {boolean} удалось ли
   */
  function take(id) {
    rotate();
    const st = states.get(id);
    const o = ORDER_CATALOG.find((x) => x.id === id);
    if (!o || !st || st.state !== 'open') return false;
    st.state = 'taken';
    if (ctx.ui) ctx.ui.toast(`Заказ взят: «${o.title}».`, 3600);
    refresh();
    return true;
  }

  /**
   * Сдать заказ жителю.
   *
   * @param {string} giver id жителя
   * @returns {boolean} сдан ли заказ
   */
  function turnIn(giver) {
    rotate();
    const list = active().filter((o) => o.giver === giver && ready(o));
    if (!list.length) return false;
    const o = list[0];
    // вещи забираем из сумки
    if (ctx.inventory) {
      for (let i = 0; i < o.count; i++) {
        const idx = ctx.inventory.findById(o.item);
        if (idx < 0) break;
        ctx.inventory.takeOne(idx);
      }
    }
    states.get(o.id).state = 'done';
    if (ctx.stats) ctx.stats.earnCoins(o.reward);
    if (ctx.ui) {
      ctx.ui.toast(`Заказ сдан: «${o.title}».`, 4200);
      ctx.ui.toast(`${ORDER_GIVERS[o.giver].name} отсчитывает ${o.reward} зол.`, 4600);
      if (ctx.inventory) ctx.ui.renderInventory(ctx.inventory);
    }
    refresh();
    return true;
  }

  /**
   * Темы разговора о заказах для жителя.
   *
   * @param {string} giver id жителя
   * @returns {Array<object>} темы для окна диалога
   */
  function topicsFor(giver) {
    rotate();
    const out = [];
    for (const o of active()) {
      if (o.giver !== giver) continue;
      const n = have(o);
      if (n >= o.count) {
        out.push({
          label: `Сдать заказ: «${o.title}»`,
          text: `Всё на месте. Держи ${o.reward} зол.`,
          act: () => { turnIn(o.id); },
        });
      } else {
        out.push({
          label: `По заказу: «${o.title}»`,
          text: `Не хватает: ${o.count - n} шт.`,
        });
      }
    }
    return out;
  }

  /**
   * Темы разговора для доски заказов.
   *
   * @returns {Array<object>} темы для окна диалога
   */
  function topicsForBoard() {
    rotate();
    const out = [];
    for (const o of available()) {
      out.push({
        label: `${ORDER_GIVERS[o.giver].name}: ${o.title}`,
        text: `${o.need}. Заплатит ${o.reward} зол.`,
        act: () => { take(o.id); },
      });
    }
    if (!out.length) {
      out.push({
        label: 'Заказов нет',
        text: 'Сегодня все записки сняли. Загляни завтра.',
      });
    }
    return out;
  }

  /**
   * Строки журнала дел по заказам.
   *
   * @returns {Array<object>}
   */
  function journal() {
    rotate();
    const rows = [];
    for (const o of active()) {
      const n = have(o);
      const left = o.count - n;
      rows.push({
        id: 'order_' + o.id,
        title: o.title,
        giver: o.giver,
        giverName: ORDER_GIVERS[o.giver].name,
        status: 'active',
        statusText: left <= 0 ? 'Готово к сдаче' : 'В работе',
        desc: o.need,
        objectives: [{
          label: o.need,
          text: `${n} из ${o.count}`,
          done: left <= 0,
        }],
        reward: `${o.reward} зол.`,
      });
    }
    return rows;
  }

  /**
   * Перерисовать записки на доске.
   */
  function refreshBoard() {
    const board = ctx.ordersBoard;
    if (!board || typeof board.setOffers !== 'function') return;
    const list = available().map((o) => ({
      who: ORDER_GIVERS[o.giver].name,
      title: o.title,
      need: o.need,
      reward: o.reward,
    }));
    board.setOffers(list);
  }

  /**
   * Обновить журнал и доску.
   */
  function refresh() {
    refreshBoard();
    const quests = ctx.systems && ctx.systems.quests;
    if (quests && typeof quests.refresh === 'function') quests.refresh();
  }

  /**
   * Открыть разговор с доской заказов.
   *
   * @returns {boolean} удалось ли открыть
   */
  function openBoard() {
    const dialog = ctx.systems && ctx.systems.dialog;
    if (!dialog || typeof dialog.openCustom !== 'function') return false;
    return dialog.openCustom({
      id: 'board',
      name: 'Доска заказов',
      title: 'записки жителей',
      text: 'На щите висят записки: кому что нужно и сколько за это платят. Записку можно взять — сдавать придётся лично тому, кто её написал.',
      portrait: boardIcon(112),
      topics: () => topicsForBoard(),
    });
  }

  /**
   * Снимок состояния заказов — для сохранения.
   *
   * @returns {object}
   */
  function snapshot() {
    const st = {};
    for (const [id, s] of states) st[id] = s.state;
    return { day, year, states: st };
  }

  /**
   * Восстановить состояние заказов из сохранения.
   *
   * @param {object} data снимок
   */
  function restore(data) {
    if (!data || typeof data !== 'object') return;
    if (data.states && typeof data.states === 'object') {
      for (const id in data.states) {
        const st = states.get(id);
        if (!st) continue;
        if (data.states[id] === 'open' || data.states[id] === 'taken' || data.states[id] === 'done') {
          st.state = data.states[id];
        }
      }
    }
    if (typeof data.day === 'number') day = data.day;
    if (typeof data.year === 'number') year = data.year;
    rotate();
  }

  /**
   * Сбросить заказы (новая игра).
   */
  function reset() {
    for (const s of states.values()) s.state = 'open';
    day = -1;
    year = -1;
    rotate(true);
  }

  rotate(true);

  return {
    ORDER_CATALOG,
    ORDER_GIVERS,
    rotate,
    todays,
    available,
    active,
    take,
    turnIn,
    topicsFor,
    topicsForBoard,
    openBoard,
    journal,
    refresh,
    refreshBoard,
    snapshot,
    restore,
    reset,
    have,
    ready,
  };
}
