/**
 * Раунд 75 — снимки английского интерфейса.
 *
 * Что снимаем:
 *   · стартовый экран с переключателем языка;
 *   · меню паузы с настройками (там же «Язык»);
 *   · HUD в игре;
 *   · инвентарь;
 *   · журнал дел;
 *   · зверинец;
 *   · подземелье — ярус с врагами.
 *
 * Запуск: cd /workspace/village && node dev/r75_shots.mjs [url]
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
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
page.setDefaultTimeout(300000);
page.setDefaultNavigationTimeout(120000);
const errs = [];
page.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); });

const shot = async (name) => {
  await page.screenshot({ path: path.join(SHOTS, name) });
  console.log('  ✓', name);
};

await page.goto(SITE + '/?v=' + Date.now(), { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__villageReady === true, null, { timeout: 300000 });

/* --- 1. стартовый экран на русском --- */
await shot('r75-start-ru.png');

/* --- 2. переключаем на английский прямо на титульном экране --- */
await page.evaluate(() => document.querySelector('#segLangStart button[data-lang="en"]').click());
await page.waitForTimeout(700);
await shot('r75-start-en.png');

/* --- 3. в игру --- */
await page.evaluate(() => document.getElementById('begin').click());
await page.waitForTimeout(2000);
await shot('r75-hud-en.png');

/* --- 4. меню паузы --- */
await page.keyboard.press('Escape');
await page.waitForTimeout(800);
await shot('r75-menu-en.png');
await page.keyboard.press('Escape');
await page.waitForTimeout(600);

/* --- 5. инвентарь --- */
await page.keyboard.press('KeyI');
await page.waitForTimeout(900);
await shot('r75-inventory-en.png');
await page.keyboard.press('KeyI');
await page.waitForTimeout(600);

/* --- 6. журнал дел --- */
await page.keyboard.press('KeyJ');
await page.waitForTimeout(900);
await shot('r75-quests-en.png');
await page.keyboard.press('Escape');
await page.waitForTimeout(600);

/* --- 7. зверинец --- */
await page.evaluate(() => {
  const b = window.__dbg.ctx.systems.bestiary;
  for (const id of ['slime_red', 'ghost', 'goblin_sword', 'goblin_guard', 'golem_small']) {
    try { b.unlock(id); } catch (e) { /* нет такой породы */ }
  }
  window.__dbg.ctx.mode = 'play';
  window.__dbg.ctx.player.acceptInput = true;
});
await page.keyboard.press('KeyB');
await page.waitForTimeout(1200);
await shot('r75-bestiary-en.png');
await page.keyboard.press('Escape');
await page.waitForTimeout(600);

/* --- 8. подземелье --- */
await page.evaluate(() => window.__dbg.dungeonRun.enter(0));
await page.waitForTimeout(2500);
await shot('r75-dungeon-en.png');

console.log('ошибок в консоли:', errs.length);
for (const e of errs.slice(0, 6)) console.log('  ', e.slice(0, 200));
await browser.close();
process.exit(errs.length ? 1 : 0);
