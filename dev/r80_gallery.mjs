/**
 * Раунд 80 — финальные снимки дома игрока и интерьера.
 *
 * Запуск: cd /workspace/village && node dev/r80_shots3.mjs
 */

import fs from 'node:fs';
import path from 'node:path';
import { openGame, waitFrames, grabScene } from './tester_lib.mjs';

const OUT = '/workspace/итог-раунд-80';
fs.mkdirSync(OUT, { recursive: true });

const { browser, page, errors } = await openGame({ start: true, w: 1024, h: 576 });

const door = await page.evaluate(() => {
  const d = window.__dbg.ctx.doors.homes[11];
  return { x: d.x, z: d.z, ry: d.ry };
});

const shot = async (name) => {
  await waitFrames(page, 1, 170000);
  await grabScene(page, path.join(OUT, name));
  console.log('  ✓', name);
};

/** Встать в k метрах от центра дома (наружу от фасада) и смотреть на дом. */
const out = async (k, pitch, name) => {
  await page.evaluate((a) => {
    const D = window.__dbg;
    const nx = -Math.sin(a.ry), nz = -Math.cos(a.ry);
    const hx = a.door.x + nx * 2.5, hz = a.door.z + nz * 2.5;   // центр дома
    D.player.teleport(hx + nx * a.k, hz + nz * a.k, a.ry + Math.PI);
    D.player.pitch = a.pitch;
  }, { door, k, pitch });
  await shot(name);
};

await out(7.5, -0.12, 'r80-дом-фасад.png');
await out(4.6, -0.22, 'r80-дом-крыльцо.png');
await out(3.3, -0.8, 'r80-дом-настил.png');

// интерьер своего дома
await page.evaluate(() => window.__dbg.setLocation('home10'));
await waitFrames(page, 2, 170000);
await page.evaluate(() => {
  const D = window.__dbg;
  D.player.teleport(1.5, 1.7, Math.PI);
  D.player.pitch = -0.05;
});
await shot('r80-дом-внутри.png');

console.log(errors.length ? 'ОШИБКИ: ' + errors.slice(0, 4).join(' | ') : 'без ошибок');
await browser.close();
