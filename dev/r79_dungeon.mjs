#!/usr/bin/env node
/**
 * ============================================================================
 *  РАУНД 79: вход в подземелье, дистанция до зверей, передышка, подсказки
 * ============================================================================
 *
 *  Проверяем то, что жаловался игрок:
 *   1. в каком зале игрок появляется при спуске и сколько лестниц вверх;
 *   2. не осталась ли в зале Врат вторая лестница от старой раскладки;
 *   3. держат ли звери дистанцию (игрок не должен входить в зверя вплотную);
 *   4. спасает ли передышка на первом спуске (звери не окружают, урона нет);
 *   5. есть ли подсказка про оружие у Хорта и Торна.
 *
 *  Запуск: cd /workspace/village && node dev/r79_dungeon.mjs
 *  Нужен сервер: python3 dev/serve.py (порт 4205) и сборка npm run build:test.
 *
 *  @module dev/r79-dungeon
 */

import { withGame, report } from './tester_lib.mjs';

const R = [];

/**
 * Записать результат проверки и сразу напечатать его.
 *
 * @param {string} name что проверяем
 * @param {boolean} ok прошло ли
 * @param {string} [detail] подробности
 */
function check(name, ok, detail) {
  R.push({ name, ok });
  console.log((ok ? '  \u2713 ' : '  \u2717 ') + name + (detail ? ' \u2014 ' + detail : ''));
}

console.log('=== Раунд 79: подземелье, звери, подсказки ===\n');

await withGame({}, async (page, errors) => {
  /* ---------------- 1. вход в подземелье ---------------- */
  console.log('-- вход в подземелье --');
  const entry = await page.evaluate(() => {
    const D = window.__dbg;
    D.setLocation('dungeon');
    const lvl = D.getActiveDungeon();
    return {
      level: D.ctx.dungeonLevel,
      name: lvl ? lvl.name : '',
      num: lvl ? lvl.num : -1,
      procedural: lvl ? !!lvl.procedural : false,
      px: D.player.pos.x,
      pz: D.player.pos.z,
      sx: lvl && lvl.spawn ? lvl.spawn.x : 0,
      sz: lvl && lvl.spawn ? lvl.spawn.z : 0,
      upx: lvl && lvl.up ? lvl.up.x : 0,
      upz: lvl && lvl.up ? lvl.up.z : 0,
    };
  });
  check('спуск ведёт на первый ярус', entry.level === 0, 'ярус ' + entry.level + ', ' + entry.name);
  check('первый ярус — входная падь (процедурный)', entry.name === 'Входная падь' && entry.procedural, entry.name);
  check('игрок появился в точке яруса',
    Math.abs(entry.px - entry.sx) < 0.02 && Math.abs(entry.pz - entry.sz) < 0.02,
    '(' + entry.px.toFixed(1) + '; ' + entry.pz.toFixed(1) + ')');
  const upDist = Math.hypot(entry.px - entry.upx, entry.pz - entry.upz);
  check('лестница вверх видна сразу (рядом с точкой появления)', upDist < 3.0, upDist.toFixed(2) + ' м');

  const upLadder0 = await page.evaluate(() => window.__dbg.interactables
    .filter((i) => i.where === 'dungeon' && i.level === 0 && i.label.startsWith('Подняться'))
    .map((i) => i.label));
  check('на первом ярусе одна лестница вверх',
    upLadder0.length === 1 && upLadder0[0] === 'Подняться на поверхность',
    JSON.stringify(upLadder0));

  /* ---------------- 2. зал Врат: одна лестница ---------------- */
  console.log('\n-- зал Врат (пятый ярус) --');
  const boss = await page.evaluate(() => {
    const D = window.__dbg;
    D.dungeonRun.enter(4);   // BOSS_INDEX: четыре процедурных яруса + зал Врат
    const lvl = D.getActiveDungeon();
    // лестницы яруса (выход выше) и внутренние лестницы пещеры
    const allUps = D.interactables
      .filter((i) => i.where === 'dungeon' && i.level === 4 && i.label.startsWith('Подняться'))
      .map((i) => i.label);
    const ups = allUps.filter((l) => /Подняться на /.test(l));
    const atPortal = D.interactables.some((i) => i.where === 'dungeon' && i.level === 4
      && i.label.startsWith('Подняться')
      && Math.hypot(i.pos.x - D.dungeonLoc.exit.x, i.pos.z - D.dungeonLoc.exit.z) < 0.5);
    return {
      level: D.ctx.dungeonLevel,
      name: lvl ? lvl.name : '',
      px: D.player.pos.x,
      pz: D.player.pos.z,
      ups,
      allUps,
      atPortal,
      exitX: D.dungeonLoc.exit.x,
      exitZ: D.dungeonLoc.exit.z,
    };
  });
  check('пятый ярус — зал Врат', boss.level === 4 && boss.name === 'Зал Врат', boss.name);
  check('в зале Врат одна лестница вверх (из яруса)', boss.ups.length === 1,
    JSON.stringify(boss.ups) + ' | внутренние: ' + JSON.stringify(boss.allUps));
  check('лестница вверх — на четвёртый ярус',
    boss.ups.length === 1 && boss.ups[0] === 'Подняться на четвёртый ярус', boss.ups.join());
  check('лестница стоит у портала (на виду)', boss.atPortal,
    'портал (' + boss.exitX + '; ' + boss.exitZ + ')');
  const oldLadder = await page.evaluate(() => window.__dbg.interactables
    .filter((i) => i.label === 'Подняться на поверхность' && i.where === 'dungeon')
    .map((i) => i.level));
  check('в зале Врат старой лестницы «Подняться на поверхность» нет',
    !oldLadder.includes(4), JSON.stringify(oldLadder));
  check('на первом ярусе лестница на поверхность осталась',
    oldLadder.includes(0), JSON.stringify(oldLadder));

  /* ---------------- 3. дистанция до зверей ---------------- */
  console.log('\n-- дистанция до зверей --');
  const spacing = await page.evaluate(() => {
    const D = window.__dbg;
    D.dungeonRun.enter(0);
    const mons = D.monsters;
    const list = mons.list.filter((m) => m.dying <= 0 && m.hp > 0);
    if (!list.length) return { err: 'звери не появились' };
    const m = list[0];
    let min = Infinity;
    // игрок идёт вплотную к зверю: каждый кадр ставим его в 0,1 м от зверя
    // и прогоняем столкновения и логику зверей
    for (let i = 0; i < 200; i++) {
      D.player.pos.x = m.x + 0.1;
      D.player.pos.z = m.z;
      D.player.resolve();
      mons.update(0.05, i * 0.05);
      const d = Math.hypot(D.player.pos.x - m.x, D.player.pos.z - m.z);
      if (d < min) min = d;
    }
    return {
      min: +min.toFixed(3),
      keep: (D.player.keepOff || []).length,
      count: list.length,
    };
  });
  check('звери не пускают игрока вплотную', !spacing.err && spacing.min >= 0.85,
    spacing.err || ('минимум ' + spacing.min + ' м, кругов ' + spacing.keep));

  /* ---------------- 4. передышка на входе ---------------- */
  console.log('\n-- передышка на первом спуске --');
  const truce = await page.evaluate(() => {
    const D = window.__dbg;
    D.dungeonRun.enter(0);
    const mons = D.monsters;
    const hp0 = D.stats.hp;
    // 15 секунд стоим в точке появления
    for (let i = 0; i < 300; i++) mons.update(0.05, i * 0.05);
    let min = Infinity;
    for (const m of mons.list) {
      const d = Math.hypot(m.x - D.player.pos.x, m.z - D.player.pos.z);
      if (d < min) min = d;
    }
    return {
      hp0,
      hp1: D.stats.hp,
      min: +min.toFixed(2),
      count: mons.list.length,
      awake: mons.list.filter((m) => m.state !== 'sleep').length,
    };
  });
  check('за передышку не сняли ни одного HP', truce.hp0 === truce.hp1,
    'HP ' + truce.hp0 + ' \u2192 ' + truce.hp1);
  check('звери не подошли к нише у входа', truce.min >= 3.0,
    'ближайший через 15 с: ' + truce.min + ' м (зверей ' + truce.count + ')');

  // после выхода из ниши звери просыпаются
  const wake = await page.evaluate(() => {
    const D = window.__dbg;
    const mons = D.monsters;
    // выходим из ниши
    D.player.teleport(D.player.pos.x + 8, D.player.pos.z, 0);
    for (let i = 0; i < 200; i++) mons.update(0.05, 100 + i * 0.05);
    let min = Infinity;
    for (const m of mons.list) {
      const d = Math.hypot(m.x - D.player.pos.x, m.z - D.player.pos.z);
      if (d < min) min = d;
    }
    return { min: +min.toFixed(2), awake: mons.list.filter((m) => m.state !== 'sleep').length };
  });
  check('после выхода из ниши звери просыпаются и подходят', wake.min < 3.0,
    'ближайший: ' + wake.min + ' м, проснулось ' + wake.awake);

  /* ---------------- 5. подсказки про оружие ---------------- */
  console.log('\n-- подсказки про оружие --');
  const hint = await page.evaluate(() => {
    const D = window.__dbg;
    D.dungeonRun.enter(0);
    D.combat.setTorchEquipped(true);
    D.combat.lightNow();
    const prompt = D.combat.prompt();
    D.dialog.open('barkeep');
    const bark = Array.from(document.querySelectorAll('#dlgTopics button')).map((b) => b.textContent);
    D.dialog.close();
    D.dialog.open('blacksmith');
    const smith = Array.from(document.querySelectorAll('#dlgTopics button')).map((b) => b.textContent);
    D.dialog.close();
    return { prompt, bark, smith };
  });
  check('подсказка в HUD упоминает, что оружия нет',
    /оружия нет/.test(hint.prompt), JSON.stringify(hint.prompt));
  check('у Хорта есть совет про клинок',
    hint.bark.includes('Как спуститься в подземелье?'),
    hint.bark.join(' | '));
  check('у Торна есть совет, что взять',
    hint.smith.includes('Что взять в подземелье?'),
    hint.smith.join(' | '));

  /* ---------------- 6. английские переводы новых строк ---------------- */
  console.log('\n-- английский --');
  const en = await page.evaluate(() => {
    const D = window.__dbg;
    D.i18n.setLang('en');
    const out = [
      D.i18n.t('Подняться на четвёртый ярус'),
      D.i18n.t('Как спуститься в подземелье?'),
      D.i18n.t('Что взять в подземелье?'),
      D.i18n.t('Ударить факелом — ЛКМ · оружия нет'),
    ];
    D.i18n.setLang('ru');
    return out;
  });
  const asciiAp = en.filter((s) => /[\u0027]/.test(s)).length;
  check('новые строки переведены на английский',
    en.every((s) => s && s !== '' && !/Ё|Шёпот/u.test(s)), JSON.stringify(en));
  check('в новых переводах нет ASCII-апострофа', asciiAp === 0, 'найдено: ' + asciiAp);

  const en2 = await page.evaluate(() => {
    const D = window.__dbg;
    D.i18n.setLang('en');
    const out = {
      beard: D.i18n.t('А борода не мешает?'),
      ladder: D.i18n.t('Подняться на четвёртый ярус'),
      topic: D.i18n.t('Как спуститься в подземелье?'),
      level1: D.i18n.t('Первый ярус — входная падь. Тесная каменная падь: гоблины с тесаком и пауки в потолке. Лестница у входа ведёт на поверхность.'),
      tip: D.i18n.t('Факел гасит стойкость, но здоровья не снимает. Нужен клинок: у Торна есть кинжал за 25 зол.'),
    };
    D.i18n.setLang('ru');
    return out;
  });
  check('реплика про бороду переведена живым английским',
    /beard/i.test(en2.beard) && /way/i.test(en2.beard), en2.beard);
  check('лестница на четвёртый ярус переведена', /fourth/i.test(en2.ladder), en2.ladder);
  check('тема про подземелье переведена', /dungeon/i.test(en2.topic), en2.topic);
  check('описание первого яруса переведено', /stair|ladder/i.test(en2.level1), en2.level1);
  check('подсказка про клинок переведена', /blade/i.test(en2.tip), en2.tip);

  /* ---------------- ошибки в консоли ---------------- */
  const realErrors = errors.filter((e) => !/favicon|ResizeObserver/i.test(e));
  check('без ошибок в консоли', realErrors.length === 0, realErrors.slice(0, 3).join(' / '));
});

const bad = R.filter((r) => !r.ok);
report('Итог', {
  всего: R.length,
  прошло: R.length - bad.length,
  провалено: bad.length,
  провалы: bad.map((b) => b.name),
});
process.exit(bad.length ? 1 : 0);
