/**
 * Раунд 74 — снимок «Зверинца» с новыми названиями ярусов.
 *
 * Запуск: cd /workspace/village && node dev/r74_shots.mjs [url]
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

// изучаем несколько пород — чтобы в справочнике было что показать
await page.evaluate(() => {
  const b = window.__dbg.ctx.systems.bestiary;
  for (const id of ['slime_red', 'ghost', 'goblin_sword', 'goblin_guard']) {
    try { b.unlock(id); } catch (e) { /* нет такой породы */ }
  }
  window.__dbg.ctx.mode = 'play';
  window.__dbg.ctx.player.acceptInput = true;
});
await page.keyboard.press('KeyB');
await page.waitForTimeout(1200);

// прокручиваем к призраку
await page.evaluate(() => {
  const card = document.querySelector('#bestList .bItem[data-monster="ghost"]');
  if (card) card.scrollIntoView({ block: 'center' });
});
await page.waitForTimeout(600);
await page.screenshot({ path: path.join(SHOTS, 'r74-bestiary-levels.png') });

const info = await page.evaluate(() => {
  const cards = [...document.querySelectorAll('#bestList .bItem')].map((c) => ({
    name: c.querySelector('.bName') ? c.querySelector('.bName').textContent.trim() : '',
    where: c.querySelector('.bWhere') ? c.querySelector('.bWhere').textContent.trim() : '',
  }));
  return { count: document.getElementById('bestCount').textContent, cards };
});
console.log(JSON.stringify(info, null, 1));
console.log('ошибок в консоли:', errs.length);
for (const e of errs.slice(0, 5)) console.log('  ', e.slice(0, 200));
await browser.close();
process.exit(0);
