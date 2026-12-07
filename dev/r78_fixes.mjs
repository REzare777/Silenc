#!/usr/bin/env node
/**
 * ============================================================================
 *  Раунд 78 — проверка исправлений
 * ============================================================================
 *
 *  Блокеры:
 *    1. монстр не выталкивает игрока сквозь стену, страховка возвращает
 *       его на пол, если он оказался в пустоте;
 *    2. цены в торговле не обрезаются, когда колонка «Ваши вещи» пуста;
 *    3. «Что продаёшь?» сначала показывает реплику, торговлю открывает
 *       кнопка «Торговать».
 *
 *  Важное:
 *    4. факел выдан на старте, в темноте видны силуэты;
 *    5. трекер дел обновляется после сдачи дела;
 *    6. подсказка выбирает объект, на который игрок смотрит;
 *    7. подписи: у объектов храма — действия, у части деревни — подписи.
 *
 *  Релиз:
 *    8. экран смерти: «Смерть», убийцей называют стрелка;
 *    9. английский: переключатель пишет «Русский», старые переводы заменены;
 *   10. шрифты свои — запросов к Google нет;
 *   11. в сохранении есть номер версии;
 *   12. компас не налезает на панель времени при 1280 px.
 *
 *  Запуск: cd /workspace/village && node dev/r78_fixes.mjs
 */

import { withGame, report, waitFrames } from './tester_lib.mjs';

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

const errors = await withGame({ start: true }, async (page, errs) => {
  /* ================================================================== *
   *  1. ТОЛЧОК НЕ ПРОТАСКИВАЕТ СКВОЗЬ СТЕНУ
   * ================================================================== */
  const push = await page.evaluate(() => {
    const D = window.__dbg;
    D.setLocation('village');
    D.setLocation('dungeon');
    const lvl = D.getActiveDungeon();
    const b = lvl.bounds;
    // игрок у северной стены, толчок в стену
    D.player.teleport(0, b.z0 + 1.4, 0);
    for (let i = 0; i < 6; i++) D.player.update(0.05);
    const до = { x: +D.player.pos.x.toFixed(2), z: +D.player.pos.z.toFixed(2) };
    D.player.push(0, -4);
    const после = { x: +D.player.pos.x.toFixed(2), z: +D.player.pos.z.toFixed(2) };
    // игрок после толчка всё ещё стоит на полу
    const наПолуПослеТолчка = D.player.standableAt(
      D.player.pos.x, D.player.pos.z, D.player.groundY + D.player.y);
    // страховка: игрока вытолкнули за край пола
    D.player.teleport(0, b.z0 - 4, 0);
    for (let i = 0; i < 8; i++) D.player.update(0.05);
    const послеСтраховки = {
      x: +D.player.pos.x.toFixed(2),
      z: +D.player.pos.z.toFixed(2),
      наПолу: D.player.standableAt(D.player.pos.x, D.player.pos.z, D.player.groundY + D.player.y),
    };
    return { граница: b.z0, до, после, наПолуПослеТолчка, послеСтраховки };
  });
  // граница — это внутренняя грань стены: за неё игрок выйти не должен
  check('толчок в стену не выносит игрока за стену',
    push.после.z >= push.граница - 0.15 && push.после.z < push.до.z,
    'граница ' + push.граница + ', стало z=' + push.после.z);
  check('после толчка игрок остался на полу',
    push.наПолуПослеТолчка === true,
    'на полу: ' + push.наПолуПослеТолчка);
  check('страховка возвращает игрока на пол',
    push.послеСтраховки.наПолу === true,
    'z=' + push.послеСтраховки.z + ', на полу: ' + push.послеСтраховки.наПолу);

  /* ================================================================== *
   *  2. ЦЕНЫ В ТОРГОВЛЕ НЕ ОБРЕЗАНЫ
   * ================================================================== */
  const trade = await page.evaluate(() => {
    const D = window.__dbg;
    D.setLocation('village');
    D.dialog.open('blacksmith');
    document.getElementById('dlgTrade').click();
    const measure = () => [...document.querySelectorAll('#tradeGoods .tradeRow')].map((r) => {
      const s = r.querySelector('.tradePrice');
      if (!s) return { нет: true };
      const cs = getComputedStyle(s);
      return {
        текст: s.textContent,
        обрезано: s.scrollWidth > s.clientWidth + 1,
        многоточие: cs.textOverflow === 'ellipsis',
      };
    });
    const цены = measure();
    // ровно та ситуация, из-за которой была жалоба: колонка «Ваши вещи» пуста
    document.getElementById('tradeMine').innerHTML = '';
    const безСвоих = measure();
    return {
      открыта: document.getElementById('trade').classList.contains('on'),
      своих: document.querySelectorAll('#tradeMine .tradeRow').length,
      цены,
      безСвоих,
    };
  });
  check('торговля открылась', trade.открыта === true);
  check('цены в списке товаров видны целиком',
    trade.цены.length > 0 && trade.цены.every((c) => !c.нет && !c.обрезано && !c.многоточие),
    'цен: ' + trade.цены.length + ', пример: «' + ((trade.цены[0] || {}).текст || '') + '»');
  check('цены видны целиком и при пустой колонке «Ваши вещи»',
    trade.безСвоих.length > 0
      && trade.безСвоих.every((c) => !c.нет && !c.обрезано && !c.многоточие),
    'цен: ' + trade.безСвоих.length + ', пример: «'
      + ((trade.безСвоих[0] || {}).текст || '') + '»');

  /* ================================================================== *
   *  3. «ЧТО ПРОДАЁШЬ?» — СНАЧАЛА РЕПЛИКА
   * ================================================================== */
  const dlg = await page.evaluate(() => {
    const D = window.__dbg;
    document.getElementById('tradeClose').click();
    D.dialog.open('blacksmith');
    const b = [...document.querySelectorAll('#dlgTopics button')]
      .find((x) => x.textContent.includes('Что продаёшь'));
    if (!b) return { нетТемы: true };
    b.click();
    return {
      текст: document.getElementById('dlgText').textContent,
      торговля: document.getElementById('trade').classList.contains('on'),
      режим: D.ctx.mode,
    };
  });
  check('тема «Что продаёшь?» есть', dlg.нетТемы !== true);
  check('после темы показана реплика Торна',
    /Клинки/.test(dlg.текст || ''), '«' + (dlg.текст || '').slice(0, 50) + '…»');
  check('торговля не открылась сама', dlg.торговля === false, 'режим: ' + dlg.режим);

  const dlg2 = await page.evaluate(() => {
    document.getElementById('dlgTrade').click();
    return {
      торговля: document.getElementById('trade').classList.contains('on'),
      режим: window.__dbg.ctx.mode,
    };
  });
  check('кнопка «Торговать» открывает торговлю',
    dlg2.торговля === true && dlg2.режим === 'trade', 'режим: ' + dlg2.режим);
  await page.evaluate(() => document.getElementById('tradeClose').click());

  /* ================================================================== *
   *  4. ФАКЕЛ НА СТАРТЕ И СИЛУЭТЫ В ТЕМНОТЕ
   * ================================================================== */
  const torch = await page.evaluate(() => {
    const D = window.__dbg;
    const факелЕсть = D.inventory.findById('torch') >= 0;
    // подсказка про факел живёт только в подземелье: там включается боевая
    // часть, а в деревне её нет
    D.setLocation('village');
    D.setLocation('dungeon');
    return {
      факелЕсть,
      подсказка: D.combat.prompt(),
    };
  });
  check('факел выдан на старте', torch.факелЕсть === true);
  check('подсказка про факел осталась осмысленной',
    /факел/i.test(torch.подсказка || ''), '«' + torch.подсказка + '»');

  const dark = await page.evaluate(() => {
    const D = window.__dbg;
    D.setLocation('village');
    D.setLocation('dungeon');
    const lvl = D.getActiveDungeon();
    const L = lvl.lights && lvl.lights.lantern;
    D.combat.setTorchEquipped(false);
    D.combat.state.lit = false;
    D.combat.update(0.05, 1);
    return {
      есть: !!L,
      intensity: L ? +L.intensity.toFixed(2) : 0,
      distance: L ? +L.distance.toFixed(1) : 0,
    };
  });
  check('в темноте фонарь игрока не гаснет',
    dark.есть && dark.intensity >= 2.5,
    'яркость: ' + dark.intensity + ', дальность: ' + dark.distance);

  /* ================================================================== *
   *  5. ТРЕКЕР ДЕЛ ОБНОВЛЯЕТСЯ ПОСЛЕ СДАЧИ
   * ================================================================== */
  const tracker = await page.evaluate(() => {
    const D = window.__dbg;
    D.setLocation('village');
    D.dialog.open('barkeep');
    const взять = [...document.querySelectorAll('#dlgTopics button')]
      .find((x) => x.textContent.includes('Есть работа'));
    if (!взять) return { нетТемы: true };
    взять.click();
    for (let i = 0; i < 6; i++) D.quests.onKill({ id: 'goblin_sword', name: 'Гоблин с тесаком' });
    const до = document.getElementById('qtGoal').textContent;
    // после темы окно диалога закрывается — открываем его снова
    D.dialog.open('barkeep');
    const сдать = [...document.querySelectorAll('#dlgTopics button')]
      .find((x) => x.textContent.includes('Сдать дело'));
    if (!сдать) return { нетСдачи: true, до };
    сдать.click();
    return {
      до,
      после: document.getElementById('qtGoal').textContent,
      заголовок: document.getElementById('qtTitle').textContent,
      виден: document.getElementById('questTrack').classList.contains('on'),
    };
  });
  check('дело взято и цель засчитана', tracker.нетТемы !== true, 'цель: «' + tracker.до + '»');
  check('после сдачи трекер не показывает сданное дело',
    tracker.нетСдачи !== true
      && !/Гоблинья возня/.test(tracker.заголовок || '')
      && !/Гоблинья возня/.test(tracker.после || ''),
    'заголовок: «' + tracker.заголовок + '», цель: «' + tracker.после + '», виден: ' + tracker.виден);
  check('после сдачи трекер показывает следующее дело',
    tracker.нетСдачи !== true && tracker.виден === true
      && !!(tracker.заголовок || '').trim(),
    'заголовок: «' + tracker.заголовок + '», цель: «' + tracker.после + '»');

  /* ================================================================== *
   *  6. ПОДСКАЗКА — ПО НАПРАВЛЕНИЮ ВЗГЛЯДА
   * ================================================================== */
  const gaze = await page.evaluate(() => {
    const D = window.__dbg;
    D.setLocation('village');
    const dog = D.critters.dog;
    if (!dog) return { нетПса: true };
    D.player.teleport(dog.g.position.x + 1.2, dog.g.position.z, 0);
    D.player.update(0.05);
    // пёс слева по X: смотрим в другую сторону (+X), потом — на пса
    D.player.yaw = -Math.PI / 2;
    const вСторону = D.nearestInteractable();
    const dx = dog.g.position.x - D.player.pos.x;
    const dz = dog.g.position.z - D.player.pos.z;
    D.player.yaw = Math.atan2(-dx, -dz);
    const наПса = D.nearestInteractable();
    const имя = (it) => (it ? (it.labelFn ? it.labelFn() : it.label) : null);
    return { вСторону: имя(вСторону), наПса: имя(наПса) };
  });
  check('подсказка выбирает объект, на который смотрят',
    gaze.нетПса !== true && /псу/.test(gaze.наПса || ''),
    'на пса: «' + gaze.наПса + '», в сторону: «' + gaze.вСторону + '»');
  check('в сторону от пса подсказка не про пса',
    gaze.нетПса !== true && !/псу/.test(gaze.вСторону || ''),
    '«' + gaze.вСторону + '»');

  /* ================================================================== *
   *  7. ПОДПИСИ ОБЪЕКТОВ
   * ================================================================== */
  const labels = await page.evaluate(() => {
    const D = window.__dbg;
    D.setLocation('village');
    const безПодписи = D.interactables.filter((it) => {
      const подпись = it.labelFn ? it.labelFn() : it.label;
      return !подпись || !String(подпись).trim();
    }).map((it) => ({
      где: it.where || 'village',
      x: +it.pos.x.toFixed(1), z: +it.pos.z.toFixed(1),
    }));
    const есть = (текст) => D.interactables.some((it) => {
      const п = it.labelFn ? it.labelFn() : it.label;
      return typeof п === 'string' && п.includes(текст);
    });
    return {
      безПодписи,
      курица: есть('Погладить курицу'),
      овца: есть('Погладить овцу'),
      курятник: есть('Осмотреть курятник'),
      пень: есть('Осмотреть пень'),
      телега: есть('Осмотреть телегу'),
      поилка: есть('Осмотреть поилку'),
      указатель: есть('Осмотреть указатель'),
      навес: есть('Осмотреть навес'),
    };
  });
  check('у всех интерактов в деревне есть подпись',
    labels.безПодписи.length === 0,
    'без подписи: ' + JSON.stringify(labels.безПодписи));
  check('подписи есть у кур и овец', labels.курица && labels.овца);
  check('подписи есть у пяти предметов деревни',
    labels.курятник && labels.пень && labels.телега && labels.поилка
      && labels.указатель && labels.навес);

  const church = await page.evaluate(() => {
    const D = window.__dbg;
    D.setLocation('church');
    const подписи = D.interactables
      .filter((it) => it.where === 'church')
      .map((it) => (it.labelFn ? it.labelFn() : it.label));
    return {
      алтарь: подписи.some((п) => /Осмотреть алтарь/.test(п || '')),
      курильница: подписи.some((п) => /Осмотреть курильницу/.test(п || '')),
      башня: подписи.some((п) => /дверь в башню/i.test(п || '')),
      описания: подписи.filter((п) => /Курильница дымит|На алтаре —/.test(п || '')),
    };
  });
  check('в храме у алтаря действие, а не описание', church.алтарь === true);
  check('в храме у курильницы действие, а не описание', church.курильница === true);
  check('в храме есть действие «дверь в башню»', church.башня === true);
  check('в подписях храма не осталось описаний',
    church.описания.length === 0, JSON.stringify(church.описания));

  /* ================================================================== *
   *  8. ЭКРАН СМЕРТИ
   * ================================================================== */
  const death = await page.evaluate(() => {
    const D = window.__dbg;
    D.setLocation('village');
    // второй ярус: там живут гоблины-лучники
    D.dungeonRun.enter(1);
    const bow = D.monsters.list.find((m) => m.spec.id === 'goblin_bow');
    if (!bow) return { нетЛучника: true };
    D.player.teleport(bow.x + 6, bow.z, 0);
    D.stats.hp = 1;
    for (let i = 0; i < 900 && !D.death.isDead; i++) {
      D.monsters.update(0.05, i * 0.05);
    }
    // экран смерти показывается после падения: даём анимации дойти до конца
    for (let i = 0; i < 80; i++) D.death.update(0.05);
    return {
      причина: document.getElementById('deathReason').textContent,
      заголовок: (document.querySelector('#death h2') || {}).textContent,
    };
  });
  check('заголовок экрана смерти — «Смерть»',
    death.нетЛучника !== true && death.заголовок === 'Смерть', '«' + death.заголовок + '»');
  check('убийцей называют стрелка, а не снаряд',
    death.нетЛучника !== true && /Гоблин-лучник/.test(death.причина || ''),
    '«' + death.причина + '»');

  /* ================================================================== *
   *  9. АНГЛИЙСКИЙ РЕЖИМ
   * ================================================================== */
  const en = await page.evaluate(() => {
    const D = window.__dbg;
    D.i18n.setLang('en');
    const кнопки = [...document.querySelectorAll('#segLang button, #segLangStart button')]
      .map((b) => b.textContent.trim());
    const переводы = {
      торн: D.i18n.t('Торн'),
      борода: D.i18n.t('А борода не мешает?'),
      смола: D.i18n.t('Что такое смола и фитиль?'),
      работа: D.i18n.t('Есть работа: «' + String.fromCharCode(36) + '{quest.title}»'),
      смерть: D.i18n.t('Смерть'),
    };
    D.i18n.setLang('ru');
    return { кнопки, переводы };
  });
  check('в английском режиме переключатель пишет «Русский»',
    en.кнопки.includes('Русский'), 'кнопки: ' + JSON.stringify(en.кнопки));
  check('имя кузнеца переведено как Thorn', en.переводы.торн === 'Thorn', en.переводы.торн);
  check('старая реплика про бороду заменена',
    en.переводы.борода !== 'Does the beard not get in the way?', en.переводы.борода);
  check('старая реплика про смолу заменена',
    en.переводы.смола !== 'What are resin and wick?', en.переводы.смола);
  check('старое «There is work» заменено',
    !/^There is work/.test(en.переводы.работа), en.переводы.работа);
  check('экран смерти переведён', en.переводы.смерть === 'Death', en.переводы.смерть);

  /* ================================================================== *
   *  10. ШРИФТЫ СВОИ
   * ================================================================== */
  const fonts = await page.evaluate(() => {
    const запросы = performance.getEntriesByType('resource')
      .map((r) => r.name)
      .filter((n) => /fonts\.(googleapis|gstatic)/.test(n));
    const семейства = [...document.fonts].map((f) => f.family);
    return {
      запросы,
      загружены: ['Cormorant Garamond', 'Inter'].filter((f) => семейства.includes(f)),
      доступно: document.fonts.check('16px "Cormorant Garamond"'),
    };
  });
  check('запросов к Google Fonts нет', fonts.запросы.length === 0, JSON.stringify(fonts.запросы));
  check('локальные шрифты загрузились',
    fonts.загружены.length === 2 && fonts.доступно === true,
    'загружены: ' + JSON.stringify(fonts.загружены));

  /* ================================================================== *
   *  11. ВЕРСИЯ В СОХРАНЕНИИ
   * ================================================================== */
  const save = await page.evaluate(() => {
    const D = window.__dbg;
    D.saveGame(true);
    const raw = localStorage.getItem('wv.save.v1');
    let data = null;
    try { data = JSON.parse(raw); } catch (e) { data = null; }
    return data ? { v: data.v, ver: data.ver } : { нет: true };
  });
  check('в сохранении есть номер формата и версия игры',
    save.v === 1 && typeof save.ver === 'string' && save.ver.length > 0,
    'v=' + save.v + ', ver=' + save.ver);

  /* ================================================================== *
   *  12. КОМПАС НЕ НАЛЕЗАЕТ НА ПАНЕЛЬ ВРЕМЕНИ
   * ================================================================== */
  await page.setViewportSize({ width: 1280, height: 720 });
  await waitFrames(page, 3);
  const layout = await page.evaluate(() => {
    const c = document.getElementById('compass').getBoundingClientRect();
    const t = document.getElementById('timebar').getBoundingClientRect();
    return {
      компас: { левая: Math.round(c.left), правая: Math.round(c.right) },
      панель: { левая: Math.round(t.left), правая: Math.round(t.right) },
      пересекаются: c.right > t.left && c.left < t.right,
    };
  });
  check('компас и панель времени не пересекаются при 1280 px',
    layout.пересекаются === false,
    'компас ' + layout.компас.левая + '–' + layout.компас.правая
      + ', панель ' + layout.панель.левая + '–' + layout.панель.правая);

  /* ================================================================== *
   *  13. СООБЩЕНИЕ ДЛЯ ТЕЛЕФОНА
   * ================================================================== */
  const mobile = await page.evaluate(() => {
    const el = document.getElementById('mobileNote');
    return {
      есть: !!el,
      текст: el ? el.textContent.replace(/\s+/g, ' ').trim().slice(0, 60) : '',
    };
  });
  check('сообщение «Играйте с компьютера» есть в разметке',
    mobile.есть === true && /Играйте с компьютера/.test(mobile.текст), '«' + mobile.текст + '»');

  /* ================================================================== *
   *  14. ОШИБКИ В КОНСОЛИ
   * ================================================================== */
  const real = errs.filter((e) => !/favicon|fonts\.googleapis/i.test(e));
  check('в консоли нет ошибок', real.length === 0, real.slice(0, 3).join(' | '));
});

report('Раунд 78 — исправления', lines.join('\n'));
console.log('\nИтог: ' + ok + ' ок, ' + fail + ' не ок');
if (errors.length) {
  console.log('Ошибки страницы:');
  console.log(errors.slice(0, 8).join('\n'));
}
process.exit(fail ? 1 : 0);
