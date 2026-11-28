/**
 * Раунд 73 — снимки пяти ярусов подземелья.
 *
 * Запуск: cd /workspace/village && node dev/r73_shots.mjs [url]
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { LAUNCH } from './browser.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const SITE = process.argv[2] || 'http://127.0.0.1:4205';
const SHOTS = path.join(ROOT, 'shots');

const browser = await chromium.launch(LAUNCH);
const page = await browser.newPage({ viewport: { width: 1100, height: 700 } });
page.setDefaultTimeout(300000);
const errs = [];
page.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); });

await page.goto(SITE + '/?v=' + Date.now(), { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__villageReady === true, null, { timeout: 300000 });
await page.evaluate(() => document.getElementById('begin').click());
await page.waitForTimeout(1500);

// в подземелье
await page.evaluate(async () => {
  const d = window.__dbg;
  const it = d.interactables.find((x) => x.label === 'Спуститься в подземелье');
  it.act();
  await new Promise((r) => setTimeout(r, 600));
  d.ctx.mode = 'play';
  d.ctx.player.acceptInput = true;
});

/** Посмотреть с яруса: встать у входа и посмотреть вглубь. */
async function look(levelIndex, file, opts = {}) {
  const info = await page.evaluate(async (i) => {
    const d = window.__dbg;
    d.dungeonRun.enter(i);
    await new Promise((r) => setTimeout(r, 400));
    const lvl = d.getActiveDungeon();
    const p = d.player;
    // встать у входа, лицом вглубь яруса
    p.teleport(lvl.spawn.x, lvl.spawn.z, lvl.spawn.yaw);
    p.y = 0; p.vy = 0; p.groundY = p.groundAt(p.pos.x, p.pos.z); p.grounded = true;
    p.keys.clear();
    return {
      name: lvl.name, num: lvl.num,
      monsters: d.ctx.systems.monsters.list.length,
      pos: [p.pos.x.toFixed(1), p.pos.z.toFixed(1)],
    };
  }, levelIndex);
  await page.waitForTimeout(2200);
  await page.screenshot({ path: path.join(SHOTS, file) });
  console.log(file, JSON.stringify(info));
}

await look(0, 'r73-level1.png');
await look(1, 'r73-level2.png');
await look(2, 'r73-level3.png');
await look(3, 'r73-level4.png');

// зал Врат — пятый ярус
await page.evaluate(async () => {
  const d = window.__dbg;
  d.dungeonRun.enter(4);
  await new Promise((r) => setTimeout(r, 400));
  const p = d.player;
  p.teleport(0, 20, Math.PI);
  p.y = 0; p.vy = 0; p.groundY = p.groundAt(p.pos.x, p.pos.z); p.grounded = true;
});
await page.waitForTimeout(2400);
await page.screenshot({ path: path.join(SHOTS, 'r73-level5-gate.png') });
console.log('r73-level5-gate.png снят');

// проём вниз на первом ярусе
await page.evaluate(async () => {
  const d = window.__dbg;
  d.dungeonRun.enter(0);
  await new Promise((r) => setTimeout(r, 400));
  const lvl = d.getActiveDungeon();
  const p = d.player;
  p.teleport(lvl.exit.x, lvl.exit.z - 3.2, Math.PI);
  p.y = 0; p.vy = 0; p.groundY = p.groundAt(p.pos.x, p.pos.z); p.grounded = true;
});
await page.waitForTimeout(2200);
await page.screenshot({ path: path.join(SHOTS, 'r73-descent-hole.png') });
console.log('r73-descent-hole.png снят');

console.log('ошибок в консоли:', errs.length);
for (const e of errs.slice(0, 5)) console.log('  ', e.slice(0, 200));
await browser.close();
