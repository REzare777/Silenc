/**
 * Раунд 76 — снимки исправленного английского интерфейса.
 *
 * Что снимаем (то, что правили в этом раунде):
 *   · титульный экран: кнопка «Continue game» (в русском — «Продолжить игру»);
 *   · HUD: трекер дел с заголовком «Quest» и полоса печати;
 *   · меню паузы: кнопка «Resume»;
 *   · зверинец: английские названия пород и зон (Entry Hall, Gate Hall…).
 *
 * Запуск: cd /workspace/village && node dev/r76_shots.mjs [url]
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { LAUNCH } from './browser.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const SITE = (process.argv[2] || 'http://127.0.0.1:4205').replace(/\/+$/, '');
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

/* --- 1. титульный экран: русский, кнопка продолжения показана --- */
await page.evaluate(() => {
  const ui = window.__dbg && window.__dbg.ctx && window.__dbg.ctx.ui;
  if (ui && ui.setContinue) ui.setContinue(true, 12);
});
await page.waitForTimeout(500);
await shot('r76-start-ru.png');

/* --- 2. тот же экран по-английски --- */
await page.evaluate(() => document.querySelector('#segLangStart button[data-lang="en"]').click());
await page.waitForTimeout(800);
await shot('r76-start-en.png');

/* --- 3. в игру: HUD с трекером дел и полосой печати --- */
await page.evaluate(() => document.getElementById('begin').click());
await page.waitForTimeout(2500);
await shot('r76-hud-en.png');

/* --- 4. меню паузы: «Resume» --- */
await page.keyboard.press('Escape');
await page.waitForTimeout(900);
await shot('r76-menu-en.png');
await page.keyboard.press('Escape');
await page.waitForTimeout(700);

/* --- 5. зверинец --- */
await page.keyboard.press('KeyB');
await page.waitForTimeout(1200);
await shot('r76-bestiary-en.png');
await page.keyboard.press('Escape');
await page.waitForTimeout(700);

/* --- 6. инвентарь --- */
await page.keyboard.press('KeyI');
await page.waitForTimeout(1000);
await shot('r76-inventory-en.png');

console.log('');
if (errs.length) {
  console.log('Ошибки в консоли:');
  for (const e of errs.slice(0, 10)) console.log('  ' + e);
}
await browser.close();
process.exit(errs.length ? 1 : 0);
