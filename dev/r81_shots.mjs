/**
 * ============================================================================
 *  Раунд 81 — снимки жителей и доски заказов
 * ============================================================================
 *
 *  Снимаем то, что добавил раунд: жителей на улице, щит с записями
 *  и окна разговоров (доска и Марта).
 *
 *  Запуск: cd /workspace/village && node dev/r81_shots.mjs
 */

import fs from 'node:fs';
import { withGame, grabScene, shotPage, waitFrames } from './tester_lib.mjs';

const OUT = '/workspace/итог-раунд-81';
fs.mkdirSync(OUT, { recursive: true });

/**
 * Поставить камеру так, чтобы она смотрела на точку.
 *
 * @param {object} page страница
 * @param {number} px X камеры
 * @param {number} pz Z камеры
 * @param {number} tx X цели
 * @param {number} tz Z цели
 */
async function look(page, px, pz, tx, tz) {
  await page.evaluate(([x, z, ax, az]) => {
    const D = window.__dbg;
    D.env.setTimeOfDay('day', true);
    D.player.teleport(x, z, Math.atan2(-(ax - x), -(az - z)));
  }, [px, pz, tx, tz]);
  await waitFrames(page, 2);
}

const errors = await withGame({ start: true, w: 1024, h: 576 }, async (page) => {
  /* --- Марта у колодца --- */
  const marta = await page.evaluate(() => {
    const n = window.__dbg.ctx.npcs.marta;
    return { x: n.x, z: n.z };
  });
  await look(page, marta.x + 2.3, marta.z + 2.3, marta.x, marta.z);
  await grabScene(page, OUT + '/marta.png');
  console.log('снято: marta.png');

  /* --- площадь: колодец, Марта, барашек --- */
  await look(page, -6.2, 3.4, -1.0, 0.4);
  await grabScene(page, OUT + '/plaza.png');
  console.log('снято: plaza.png');

  /* --- Олег и доска заказов --- */
  const oleg = await page.evaluate(() => {
    const n = window.__dbg.ctx.npcs.oleg;
    return { x: n.x, z: n.z };
  });
  await look(page, oleg.x + 2.6, oleg.z + 2.6, oleg.x, oleg.z);
  await grabScene(page, OUT + '/oleg.png');
  console.log('снято: oleg.png');

  /* --- щит с записями --- */
  // снимаем со стороны площади: записки висят на лицевой стороне щита
  await look(page, 5.2 - 1.4, 13.4 - 3.2, 5.2, 13.4);
  await grabScene(page, OUT + '/board.png');
  console.log('снято: board.png');

  /* --- Аня --- */
  const anya = await page.evaluate(() => {
    const n = window.__dbg.ctx.npcs.anya;
    return { x: n.x, z: n.z };
  });
  await look(page, anya.x + 1.6, anya.z + 1.8, anya.x, anya.z);
  await grabScene(page, OUT + '/anya.png');
  console.log('снято: anya.png');

  /* --- окно разговора с Мартой --- */
  await page.evaluate(() => {
    window.__dbg.dialog.open('marta');
  });
  await waitFrames(page, 1);
  await shotPage(page, OUT + '/dzhogovor-marta.jpg');
  console.log('снято: dzhogovor-marta.jpg');
  await page.evaluate(() => window.__dbg.dialog.close());

  /* --- окно доски заказов --- */
  await page.evaluate(() => {
    window.__dbg.ctx.systems.orders.openBoard();
  });
  await waitFrames(page, 1);
  await shotPage(page, OUT + '/dzhogovor-doska.jpg');
  console.log('снято: dzhogovor-doska.jpg');
});

if (errors.length) {
  console.log('Ошибки:');
  for (const e of errors.slice(0, 8)) console.log('  ' + e);
}
