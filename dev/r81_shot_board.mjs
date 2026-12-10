/**
 * Раунд 81 — один снимок: окно доски заказов (с портретом записки).
 *
 * Запуск: cd /workspace/village && node dev/r81_shot_board.mjs
 */

import { withGame, shotPage, waitFrames } from './tester_lib.mjs';

const OUT = '/workspace/итог-раунд-81';

await withGame({ start: true, w: 1024, h: 576 }, async (page) => {
  await page.evaluate(() => {
    const D = window.__dbg;
    D.env.setTimeOfDay('day', true);
    D.ctx.systems.orders.openBoard();
  });
  await waitFrames(page, 1);
  await shotPage(page, OUT + '/dzhogovor-doska.jpg');
  console.log('снято: dzhogovor-doska.jpg');
});
