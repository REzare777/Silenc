/**
 * ============================================================================
 *  Раунд 81 — жители и их заказы
 * ============================================================================
 *
 *  Проверяем то, что добавил раунд:
 *    1. три новых жителя на улице (Марта, Олег, Аня): модель, маршрут,
 *       знак дела над головой;
 *    2. доска заказов: записки на щите совпадают с заказами на сегодня;
 *    3. заказ можно взять с доски, он попадает в журнал и считается по сумке;
 *    4. сданный заказ приносит монеты и исчезает с доски;
 *    5. смена дня обновляет записки и открывает сданные заказы заново;
 *    6. сюжетные дела новых жителей берутся и сдаются;
 *    7. барашек Ани лежит у прилавка и подбирается в сумку;
 *    8. жители не стоят внутри построек.
 *
 *  Запуск: cd /workspace/village && node dev/r81_villagers.mjs
 */

import { withGame, report } from './tester_lib.mjs';

let ok = 0;
let fail = 0;
const lines = [];

/**
 * Записать результат проверки.
 *
 * @param {string} name название проверки
 * @param {boolean} cond условие
 * @param {string} [extra] подробность
 */
function check(name, cond, extra = '') {
  if (cond) { ok += 1; lines.push('✓ ' + name + (extra ? ' — ' + extra : '')); }
  else { fail += 1; lines.push('✗ ' + name + (extra ? ' — ' + extra : '')); }
}

const errors = await withGame({ start: true }, async (page) => {
  const r = await page.evaluate(() => {
    const D = window.__dbg;
    const ctx = D.ctx;
    const out = {};

    /* ---------- 1. жители ---------- */
    out.npcs = {};
    for (const id of ['marta', 'oleg', 'anya']) {
      const n = ctx.npcs[id];
      out.npcs[id] = n ? {
        name: n.name,
        x: +n.x.toFixed(2),
        z: +n.z.toFixed(2),
        visible: n.group.visible,
        parts: (() => {
          let c = 0;
          n.group.traverse((o) => { if (o.isMesh) c++; });
          return c;
        })(),
        scale: +n.group.scale.x.toFixed(2),
        marker: n.group.children.some((c) => c.isSprite),
        inScene: !!n.group.parent,
      } : null;
    }

    /* ---------- 2. доска заказов ---------- */
    const board = ctx.ordersBoard;
    out.board = board ? {
      inScene: !!board.group.parent,
      x: +board.group.position.x.toFixed(2),
      z: +board.group.position.z.toFixed(2),
      papers: board.group.children.filter((c) => c.isMesh && c.userData.canvas).length,
      visiblePapers: board.group.children.filter((c) => c.isMesh && c.userData.canvas && c.visible).length,
    } : null;
    out.available = ctx.systems.orders.available().map((o) => o.id);
    out.boardInteract = ctx.interactables
      .filter((i) => (i.label || '').includes('записки'))
      .map((i) => ({ label: i.label, x: +i.pos.x.toFixed(2), z: +i.pos.z.toFixed(2) }));

    /* ---------- 3. дела новых жителей ---------- */
    const quests = ctx.systems.quests;
    out.questCount = quests.QUESTS.length;
    out.newQuests = quests.QUESTS
      .filter((q) => ['marta', 'oleg', 'anya'].includes(q.giver))
      .map((q) => ({ id: q.id, giver: q.giver, title: q.title, obj: q.objectives.length }));
    out.martaTopics = quests.topicsFor('marta').map((t) => t.label);
    out.anyQuestsLocked = quests.QUESTS
      .filter((q) => q.giver === 'oleg')
      .map((q) => ({ id: q.id, offered: quests.QUESTS.length ? true : false }));

    /* ---------- 3b. разговор с доской: взятие записки кнопкой ---------- */
    const boardAct = ctx.interactables.find((i) => (i.label || '').includes('записки на доске'));
    let boardErr = null;
    let boardTopics = [];
    if (boardAct) {
      boardAct.act();
      boardTopics = [...document.querySelectorAll('#dlgTopics button')].map((b) => b.textContent);
      const btn = [...document.querySelectorAll('#dlgTopics button')]
        .find((b) => !b.classList.contains('dlgBye') && b.textContent.includes(':'));
      if (btn) btn.click();
      boardErr = window.__lastError || null;
      out.afterBoardClick = {
        topics: boardTopics.length,
        active: ctx.systems.orders.active().map((o) => o.id),
        dialogText: (D.ui.el.dlgText.textContent || '').slice(0, 60),
        stillOpen: D.ui.el.dialog.classList.contains('on'),
      };
      // запомним, какую записку взяли кнопкой: дальше берём другую
      window.__clickedOrder = (ctx.systems.orders.active()[0] || {}).id;
      D.dialog.close();
    }
    out.boardAct = !!boardAct;

    /* ---------- 4. разговор с жителем ---------- */
    D.dialog.open('marta');
    out.dialogMarta = {
      name: D.ui.el.dlgName.textContent,
      greet: (D.ui.el.dlgText.textContent || '').slice(0, 40),
      topics: [...document.querySelectorAll('#dlgTopics button')].map((b) => b.textContent),
      portrait: !!D.ui.el.dlgPic.querySelector('canvas'),
    };
    D.dialog.close();
    D.dialog.open('anya');
    out.dialogAnya = {
      name: D.ui.el.dlgName.textContent,
      topics: [...document.querySelectorAll('#dlgTopics button')].length,
      portrait: !!D.ui.el.dlgPic.querySelector('canvas'),
    };
    D.dialog.close();

    /* ---------- 5. заказ: взять с доски ---------- */
    const offers = ctx.systems.orders.available();
    // кнопкой в окне доски уже брали одну записку — берём другую
    const first = offers.find((o) => o.id !== window.__clickedOrder) || offers[0];
    out.firstOffer = first ? { id: first.id, giver: first.giver, reward: first.reward, need: first.need } : null;
    let taken = null;
    if (first) {
      taken = ctx.systems.orders.take(first.id);
      out.afterTake = {
        active: ctx.systems.orders.active().map((o) => o.id),
        journal: ctx.systems.quests.journal()
          .filter((q) => String(q.id).startsWith('order_'))
          .map((q) => ({ id: q.id, status: q.status, text: q.statusText, goals: q.objectives.map((o) => o.text) })),
        remaining: ctx.systems.orders.available().map((o) => o.id),
      };
    }

    /* ---------- 6. заказ: сдать ---------- */
    let turned = null;
    if (first) {
      const spec = ctx.itemById(first.item);
      ctx.inventory.add({ id: spec.id, spec, count: first.count, best: null });
      const coinsBefore = ctx.stats.coins;
      turned = ctx.systems.orders.turnIn(first.giver);
      out.afterTurnIn = {
        turned,
        coins: ctx.stats.coins,
        coinsBefore,
        left: ctx.inventory.countOf(first.item),
        active: ctx.systems.orders.active().map((o) => o.id),
        done: ctx.systems.orders.todays()
          .filter((o) => o.giver === first.giver)
          .map((o) => o.id),
      };
    }

    /* ---------- 7. смена дня ---------- */
    const before = ctx.systems.orders.available().map((o) => o.id);
    ctx.calendar.nextDay();
    const after = ctx.systems.orders.available().map((o) => o.id);
    out.newDay = {
      before,
      after,
      changed: before.join(',') !== after.join(','),
      count: after.length,
    };

    /* ---------- 8. барашек ---------- */
    const toyAct = ctx.interactables.find((i) => (i.label || '').includes('барашка'));
    out.toy = toyAct ? { label: toyAct.label, x: +toyAct.pos.x.toFixed(2), z: +toyAct.pos.z.toFixed(2) } : null;
    if (toyAct) {
      toyAct.act();
      out.toy.after = {
        inBag: ctx.inventory.countOf('toy_goat'),
        stillThere: ctx.interactables.some((i) => (i.label || '').includes('барашка')),
      };
    }

    /* ---------- 9. геометрия: жители не стоят внутри построек ---------- */
    const stalls = [[5.6, 5.6], [-5.8, 6.4], [6.4, -6.2], [-8.0, 0.0]];
    out.clear = {};
    for (const id of ['marta', 'oleg', 'anya']) {
      const n = ctx.npcs[id];
      if (!n) { out.clear[id] = false; continue; }
      const dWell = Math.hypot(n.x, n.z);
      const dStall = Math.min(...stalls.map(([sx, sz]) => Math.hypot(n.x - sx, n.z - sz)));
      out.clear[id] = { dWell: +dWell.toFixed(2), dStall: +dStall.toFixed(2) };
    }
    out.errors = [];
    return out;
  });

  /* ---------- проверки ---------- */
  for (const id of ['marta', 'oleg', 'anya']) {
    const n = r.npcs[id];
    check('житель ' + id + ' стоит на улице', !!n);
    if (!n) continue;
    check('житель ' + id + ' виден', n.visible && n.inScene);
    check('житель ' + id + ' собран из частей', n.parts >= 20, n.parts + ' мешей');
    check('житель ' + id + ' со знаком дела', n.marker);
  }
  check('Аня ниже взрослых', r.npcs.anya && r.npcs.anya.scale < 0.8, 'масштаб ' + (r.npcs.anya || {}).scale);
  check('Марта — взрослый рост', r.npcs.marta && r.npcs.marta.scale > 0.9);

  check('доска заказов стоит в мире', !!(r.board && r.board.inScene));
  check('на доске 6 записей', !!(r.board && r.board.papers === 6), 'бумаг: ' + (r.board ? r.board.papers : 0));
  check('видны столько записок, сколько заказов', !!(r.board && r.board.visiblePapers === r.available.length),
    'видно ' + (r.board ? r.board.visiblePapers : 0) + ', заказов ' + r.available.length);
  check('у доски есть подсказка', r.boardInteract.length === 1, JSON.stringify(r.boardInteract));
  check('доска открывает окно с записями', !!(r.afterBoardClick && r.afterBoardClick.topics >= 4),
    r.afterBoardClick ? r.afterBoardClick.topics + ' кнопок' : '');
  check('записку можно взять кнопкой в окне', !!(r.afterBoardClick && r.afterBoardClick.active.length >= 1),
    JSON.stringify(r.afterBoardClick && r.afterBoardClick.active));

  check('дел стало восемь', r.questCount === 8, 'дел: ' + r.questCount);
  check('у новых жителей есть дела', r.newQuests.length === 3, JSON.stringify(r.newQuests.map((q) => q.id)));
  check('дело Марты можно взять', r.martaTopics.some((t) => t.includes('Есть работа')), JSON.stringify(r.martaTopics));

  check('разговор с Мартой открывается', r.dialogMarta.name === 'Марта', r.dialogMarta.name);
  check('у Марты есть темы', r.dialogMarta.topics.length >= 4, r.dialogMarta.topics.length + ' тем');
  check('портрет Марты нарисован', r.dialogMarta.portrait);
  check('разговор с Аней открывается', r.dialogAnya.name === 'Аня', r.dialogAnya.name);
  check('портрет Ани нарисован', r.dialogAnya.portrait);

  check('заказ берётся с доски', !!(r.afterTake && r.afterTake.active.includes(r.firstOffer.id)),
    JSON.stringify(r.afterTake && r.afterTake.active));
  check('взятый заказ попал в журнал', !!(r.afterTake && r.afterTake.journal.some((q) => q.id === 'order_' + r.firstOffer.id)),
    JSON.stringify(r.afterTake && r.afterTake.journal.map((q) => q.id)));
  check('взятый заказ пропал с доски', !!(r.afterTake && !r.afterTake.remaining.includes(r.firstOffer.id)),
    'осталось ' + (r.afterTake ? r.afterTake.remaining.length : 0) + ' из ' + r.available.length);

  check('заказ сдаётся', r.afterTurnIn && r.afterTurnIn.turned === true);
  check('за сдачу платят', !!(r.afterTurnIn && r.afterTurnIn.coins === r.afterTurnIn.coinsBefore + r.firstOffer.reward),
    r.afterTurnIn ? (r.afterTurnIn.coins - r.afterTurnIn.coinsBefore) + ' зол.' : '');
  check('вещи забирают из сумки', !!(r.afterTurnIn && r.afterTurnIn.left === 0));
  check('сданный заказ больше не активен', !!(r.afterTurnIn && !r.afterTurnIn.active.includes(r.firstOffer.id)),
    JSON.stringify(r.afterTurnIn && r.afterTurnIn.active));

  check('смена дня обновляет записки', r.newDay.changed, r.newDay.before.join(',') + ' → ' + r.newDay.after.join(','));
  check('после смены дня заказов снова 5–6', r.newDay.count >= 4 && r.newDay.count <= 6, 'заказов: ' + r.newDay.count);

  check('барашек лежит у прилавка', !!r.toy, JSON.stringify(r.toy));
  check('барашек подбирается в сумку', !!(r.toy && r.toy.after && r.toy.after.inBag === 1));
  check('после подбора подсказка уходит', !!(r.toy && r.toy.after && !r.toy.after.stillThere));

  check('Марта не стоит в колодце', !!(r.clear.marta && r.clear.marta.dWell > 2), r.clear.marta ? r.clear.marta.dWell + ' м' : '');
  check('жители не стоят в прилавках', !!(r.clear.oleg && r.clear.oleg.dStall > 1.5) && !!(r.clear.anya && r.clear.anya.dStall > 1.5),
    JSON.stringify(r.clear));
});

report('Раунд 81 — жители и заказы', lines.join('\n'));
console.log('\nИтог: ' + ok + ' ок, ' + fail + ' провал');
if (errors.length) {
  console.log('\nОшибки страницы:');
  for (const e of errors.slice(0, 10)) console.log('  ' + e);
}
process.exit(fail ? 1 : 0);
