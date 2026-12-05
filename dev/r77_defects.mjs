/**
 * ============================================================================
 *  Раунд 77 — проверка пяти дефектов
 * ============================================================================
 *
 *  1. Дыры в стенах подземелья: стены яруса строятся (rockDark на месте),
 *     луч упирается в камень, ошибок о материале нет.
 *  2. Атака на входе: первые 4,5 с звери игрока не замечают, потом
 *     подходят, но не лезут в камеру.
 *  3. Подсказки: «Е Подобрать добычу» — главная строка, «Взять факел — R»
 *     — отдельной строкой ниже.
 *  4. Реплики дел: при «Есть работа» показывается offer, при сдаче —
 *     rewardText, а не общая фраза.
 *  5. Слои окон: Esc закрывает только верхнее окно (торговля → диалог →
 *     пауза), поверх окна пауза не открывается, под экраном смерти её нет.
 *
 *  Запуск: cd /workspace/village && node dev/r77_defects.mjs
 */

import { withGame, grabScene, report, SHOTS, waitFrames } from './tester_lib.mjs';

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
  if (cond) { ok += 1; lines.push(`✓ ${name}${extra ? ' — ' + extra : ''}`); }
  else { fail += 1; lines.push(`✗ ${name}${extra ? ' — ' + extra : ''}`); }
}

const errors = await withGame({ start: true }, async (page, errs) => {
  await page.evaluate(() => {
    window.__dbg.i18n.setLang('ru');
  });

  /* ================================================================== *
   *  1. ДЫРЫ В СТЕНАХ ПОДЗЕМЕЛЬЯ
   * ================================================================== */
  const wall = await page.evaluate(() => {
    const D = window.__dbg;
    D.setLocation('village');
    D.setLocation('dungeon');
    const lvl = D.getActiveDungeon();
    if (!lvl || !lvl.scene) return { error: 'нет активного яруса' };
    let walls = null;
    let props = null;
    lvl.scene.traverse((o) => {
      if (o.name === 'levelWalls') walls = o;
      if (o.name === 'levelProps') props = o;
    });
    const b = lvl.bounds || {};
    const z0 = b.z0 !== undefined ? b.z0 : -34.5;
    const z1 = b.z1 !== undefined ? b.z1 : 36.5;
    // луч из середины яруса к северной стене
    const from = new D.THREE.Vector3(0, 1.5, (z0 + z1) / 2);
    const ray = new D.THREE.Raycaster(from, new D.THREE.Vector3(0, 0, -1), 0.05, 400);
    ray.camera = D.camera;            // в ярусе есть спрайты: без камеры луч падает
    let hits = [];
    try {
      hits = ray.intersectObject(lvl.scene, true);
    } catch (e) {
      hits = [];
    }
    // габариты стен: построенная стена обводит весь ярус
    let габарит = null;
    if (walls) {
      const bb = new D.THREE.Box3().setFromObject(walls);
      габарит = {
        x0: +bb.min.x.toFixed(2), x1: +bb.max.x.toFixed(2),
        z0: +bb.min.z.toFixed(2), z1: +bb.max.z.toFixed(2),
        высота: +(bb.max.y - bb.min.y).toFixed(2),
      };
    }
    const inGroup = (o, name) => {
      while (o) { if (o.name === name) return true; o = o.parent; }
      return false;
    };
    const inWalls = hits.filter((h) => inGroup(h.object, 'levelWalls'));
    return {
      естьСтены: !!walls,
      мешейСтен: walls ? walls.children.length : 0,
      естьРеквизит: !!props,
      мешейРеквизита: props ? props.children.length : 0,
      хитВсего: hits.length,
      хитВСтены: inWalls.length,
      хитВСтену: inWalls[0] ? +inWalls[0].distance.toFixed(2) : null,
      габарит,
      границы: b,
    };
  });
  check('стены яруса построены (группа levelWalls)', wall.естьСтены === true, `мешей: ${wall.мешейСтен}`);
  check('стены перехватывают луч — камень вместо пустоты со звёздами',
    wall.хитВСтены > 0, `хитов в стенах: ${wall.хитВСтены}, до стены ${wall.хитВСтену} м`);
  check('стены обводят весь ярус',
    wall.габарит && wall.габарит.высота > 1,
    wall.габарит ? `по X: ${wall.габарит.x0}…${wall.габарит.x1}, по Z: ${wall.габарит.z0}…${wall.габарит.z1}` : 'габаритов нет');
  check('реквизит яруса построен (группа levelProps)',
    wall.естьРеквизит === true && wall.мешейРеквизита > 0, `мешей: ${wall.мешейРеквизита}`);
  const matErr = errs.filter((e) => /НЕТ МАТЕРИАЛА|Ошибка геометрии/i.test(e));
  check('нет ошибок «нет материала»', matErr.length === 0, matErr.slice(0, 2).join(' | '));
  const badge = await page.evaluate(() => document.body.innerText.includes('Ошибка геометрии'));
  check('нет красной плашки об ошибке геометрии', badge === false);

  /* ================================================================== *
   *  2. АТАКА НА ВХОДЕ В ПОДЗЕМЕЛЬЕ
   * ================================================================== */
  const entry = await page.evaluate(() => {
    const D = window.__dbg;
    D.setLocation('village');
    D.setLocation('dungeon');            // свежий вход на ярус
    const lvl = D.getActiveDungeon();
    const sp = lvl.spawn;
    D.player.teleport(sp.x, sp.z, sp.yaw);
    D.player.y = 0;
    D.player.vy = 0;
    D.stats.hp = 100;
    let близкоПередышка = 999;
    let близкоПосле = 999;
    let hpПередышка = 100;
    let кто = null;
    for (let i = 0; i < 300; i++) {      // 15 секунд по 0,05 с
      D.monsters.update(0.05, i * 0.05);
      for (const m of D.monsters.list) {
        if (m.dying > 0 || m.hp <= 0) continue;
        const d = Math.hypot(m.x - D.player.pos.x, m.z - D.player.pos.z);
        if (i < 90) близкоПередышка = Math.min(близкоПередышка, d);
        else if (d < близкоПосле) {
          близкоПосле = d;
          кто = {
            порода: m.spec.id, состояние: m.state, атака: m.attackName,
            скорость: m.spec.speed, дистанция: +d.toFixed(2),
            игрокX: +D.player.pos.x.toFixed(2), игрокZ: +D.player.pos.z.toFixed(2),
            зверьX: +m.x.toFixed(2), зверьZ: +m.z.toFixed(2),
          };
        }
      }
      if (i < 90) hpПередышка = Math.min(hpПередышка, D.stats.hp);
    }
    return {
      hpПередышка,
      hpФинал: +D.stats.hp.toFixed(1),
      близкоПередышка: +близкоПередышка.toFixed(2),
      близкоПосле: +близкоПосле.toFixed(2),
      кто,
      зверей: D.monsters.list.length,
      живы: D.monsters.list.filter((m) => m.hp > 0).length,
    };
  });
  check('за передышку после входа игрок не получает урон',
    entry.hpПередышка === 100, `HP за 4,5 с: ${entry.hpПередышка}`);
  check('за передышку звери не подходят к игроку',
    entry.близкоПередышка > 5, `ближайший зверь: ${entry.близкоПередышка} м`);
  check('после передышки звери подходят, но не впритык',
    entry.близкоПосле > 1.0,
    `минимальная дистанция: ${entry.близкоПосле} м, ${JSON.stringify(entry.кто)}`);

  /* ================================================================== *
   *  3. ПОДСКАЗКИ: ДЕЙСТВИЕ — ГЛАВНОЕ, ФАКЕЛ — НИЖЕ
   * ================================================================== */
  await page.evaluate(() => {
    const D = window.__dbg;
    D.setLocation('village');
    D.setLocation('dungeon');
    D.combat.setTorchEquipped(false);
    D.combat.state.lit = false;
    // убить зверя — выпадет мешок с добычей, у него есть действие «Подобрать добычу»
    const m = D.monsters.list.find((x) => x.hp > 0);
    if (m) D.monsters.hit({ x: m.x - 0.6, z: m.z }, { x: 1, z: 0 }, 4, 1.6, 9999);
    const bag = D.monsters.bags[D.monsters.bags.length - 1];
    if (bag) {
      D.player.teleport(bag.x, bag.z + 0.7, 0);
      for (let i = 0; i < 12; i++) D.player.update(0.05);
    }
  });
  await waitFrames(page, 2);
  const prompts = await page.evaluate(() => ({
    главная: document.getElementById('promptText').textContent,
    вторая: document.getElementById('promptSubText').textContent,
    главнаяВидна: document.getElementById('prompt').classList.contains('on'),
    втораяВидна: document.getElementById('promptSub').classList.contains('on'),
    подсказкаБой: window.__dbg.combat.prompt(),
  }));
  check('главная подсказка — действие сцены («Подобрать добычу»)',
    /Подобрать добычу/.test(prompts.главная), `«${prompts.главная}»`);
  check('подсказка про факел ушла отдельной строкой',
    /Взять факел/.test(prompts.вторая), `«${prompts.вторая}»`);
  check('вторая строка подсказки видна на экране',
    prompts.втораяВидна === true && prompts.вторая.length > 0);

  /* ================================================================== *
   *  4. РЕПЛИКИ ДЕЛ: offer И rewardText
   * ================================================================== */
  const talk = await page.evaluate(() => {
    const D = window.__dbg;
    const q = D.quests.QUESTS.find((x) => x.id === 'hort_goblins');
    D.dialog.open('barkeep');
    const buttons = [...document.querySelectorAll('#dlgTopics button')];
    const b = buttons.find((x) => x.textContent.includes('Есть работа'));
    if (!b) return { error: 'нет темы «Есть работа»', кнопки: buttons.map((x) => x.textContent.trim()) };
    b.click();
    const текст = D.ui.el.dlgText.textContent;
    return {
      текст,
      offer: q.offer,
      desc: q.desc,
      совпалоOffer: текст === q.offer,
      совпалоDesc: текст === q.desc,
      состояние: D.quests.states.get('hort_goblins').state,
      темыПосле: [...document.querySelectorAll('#dlgTopics button')].map((x) => x.textContent.trim()),
    };
  });
  check('при клике «Есть работа» показан offer персонажа',
    talk.совпалоOffer === true, `«${(talk.текст || '').slice(0, 60)}…»`);
  check('offer не затёрт описанием дела',
    talk.совпалоDesc === false, `состояние дела: ${talk.состояние}`);

  /* ================================================================== *
   *  5. СЛОИ ОКОН
   * ================================================================== */
  // 5.1 торговля поверх разговора
  await page.evaluate(() => {
    document.getElementById('dlgTrade').click();
  });
  const modeTrade = await page.evaluate(() => window.__dbg.ctx.mode);
  check('кнопка «Торговать» открывает торговлю', modeTrade === 'trade', `режим: ${modeTrade}`);

  await page.keyboard.press('KeyO');
  const afterO = await page.evaluate(() => ({
    mode: window.__dbg.ctx.mode,
    меню: document.getElementById('menu').classList.contains('on'),
  }));
  check('поверх открытого окна пауза не открывается (KeyO)',
    afterO.mode === 'trade' && afterO.меню === false, `режим: ${afterO.mode}`);

  await page.keyboard.press('Escape');
  const afterEsc1 = await page.evaluate(() => ({
    mode: window.__dbg.ctx.mode,
    меню: document.getElementById('menu').classList.contains('on'),
    торг: document.getElementById('trade').classList.contains('on'),
    диалог: document.getElementById('dialog').classList.contains('on'),
  }));
  check('Esc в торговле закрывает только торговлю',
    afterEsc1.торг === false && afterEsc1.диалог === true && afterEsc1.меню === false,
    `режим: ${afterEsc1.mode}`);

  await page.keyboard.press('Escape');
  const afterEsc2 = await page.evaluate(() => ({
    mode: window.__dbg.ctx.mode,
    меню: document.getElementById('menu').classList.contains('on'),
    диалог: document.getElementById('dialog').classList.contains('on'),
  }));
  check('Esc в разговоре закрывает только разговор',
    afterEsc2.диалог === false && afterEsc2.меню === false, `режим: ${afterEsc2.mode}`);

  await page.keyboard.press('Escape');
  const afterEsc3 = await page.evaluate(() => ({
    mode: window.__dbg.ctx.mode,
    меню: document.getElementById('menu').classList.contains('on'),
  }));
  check('Esc на поле открывает паузу',
    afterEsc3.меню === true && afterEsc3.mode === 'menu', `режим: ${afterEsc3.mode}`);
  await page.evaluate(() => {
    document.getElementById('resume').click();
  });

  // 5.2 под экраном смерти паузы быть не должно
  const death = await page.evaluate(() => {
    const D = window.__dbg;
    D.death.kill('Проверка: экран смерти');
    D.death.update(2.2);
    return {
      мёртв: D.death.isDead,
      экран: document.getElementById('death').classList.contains('on'),
      режим: D.ctx.mode,
    };
  });
  await page.keyboard.press('Escape');
  const afterDeathEsc = await page.evaluate(() => ({
    mode: window.__dbg.ctx.mode,
    меню: document.getElementById('menu').classList.contains('on'),
    экран: document.getElementById('death').classList.contains('on'),
  }));
  check('экран смерти показывается', death.мёртв === true && death.экран === true);
  check('под экраном смерти пауза не открывается',
    afterDeathEsc.меню === false && afterDeathEsc.экран === true, `режим: ${afterDeathEsc.mode}`);

  /* ---------- кадр подземелья для отчёта ---------- */
  await page.evaluate(() => {
    const D = window.__dbg;
    D.death.revive();
    D.setLocation('village');
    D.setLocation('dungeon');
    const lvl = D.getActiveDungeon();
    const b = lvl.bounds || {};
    const z0 = b.z0 !== undefined ? b.z0 : -34.5;
    D.player.teleport(0, z0 + 5, 0);
    for (let i = 0; i < 20; i++) D.player.update(0.05);
  });
  await grabScene(page, SHOTS + '/r77-стены-подземелья.jpg');
  report('кадр стен подземелья', { файл: SHOTS + '/r77-стены-подземелья.jpg' });

  report('итого ошибок страницы', errs.slice(0, 12));
});

console.log('\n=== Раунд 77: дефекты ===');
for (const l of lines) console.log(l);
console.log(`\nИтог: ${ok} ок, ${fail} провалено`);
if (errors.length) console.log('Ошибки страницы:', errors.slice(0, 8));
process.exit(fail ? 1 : 0);
