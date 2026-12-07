/**
 * Раунд 79 — снимки исправлений.
 *
 * Что снимаем:
 *   · первый ярус подземелья: игрок появился у лестницы на поверхность;
 *   · зал Врат: одна лестница вверх, у портала;
 *   · зверь держит дистанцию около метра;
 *   · подсказка Хорта про кинжал и подсказка Торна;
 *   · английский вариант того же диалога.
 *
 * Запуск: cd /workspace/village && npm run build:test && node dev/r79_shots.mjs [url]
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { LAUNCH } from './browser.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const SITE = (process.argv[2] || 'http://127.0.0.1:4205').replace(/\/+$/, '');
const OUT = '/workspace/итог-раунд-79';
fs.mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch(LAUNCH);
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
page.setDefaultTimeout(300000);
page.setDefaultNavigationTimeout(120000);
const errs = [];
page.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); });

const shot = async (name) => {
  await page.screenshot({ path: path.join(OUT, name) });
  console.log('  ✓', name);
};

/** Дождаться, пока счётчик кадров вырастет на n. */
const frames = async (n = 2) => {
  const start = await page.evaluate(() => window.__frames || 0);
  await page.waitForFunction((t) => (window.__frames || 0) >= t, start + n, { timeout: 180000, polling: 250 });
};

await page.goto(SITE + '/?v=' + Date.now(), { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__villageReady === true, null, { timeout: 300000 });
await page.evaluate(() => document.getElementById('begin').click());
await page.waitForTimeout(2500);
await page.evaluate(() => window.__dbg.i18n.setLang('ru'));

/* --- 1. первый ярус: игрок у лестницы на поверхность --- */
await page.evaluate(() => {
  const D = window.__dbg;
  D.setLocation('dungeon');
  D.combat.setTorchEquipped(true);
  D.combat.lightNow();
});
await frames(3);
await page.evaluate(() => {
  const D = window.__dbg;
  const lvl = D.getActiveDungeon();
  // встать у лестницы вверх и посмотреть на неё
  D.player.teleport(lvl.up.x, lvl.up.z + 2.6, 0);
});
await frames(3);
await shot('r79-вход-первый-ярус.png');

/* --- 2. зал Врат: одна лестница вверх, у портала --- */
await page.evaluate(() => {
  const D = window.__dbg;
  D.dungeonRun.enter(4);
  D.player.teleport(D.dungeonLoc.exit.x, D.dungeonLoc.exit.z + 2.8, 0);
});
await frames(3);
await shot('r79-зал-врата-лестница.png');

/* --- 3. зверь держит дистанцию --- */
await page.evaluate(() => {
  const D = window.__dbg;
  D.dungeonRun.enter(0);
  const m = D.monsters.list[0];
  if (m) {
    // встать в метре от зверя и посмотреть на него
    D.player.teleport(m.x + 1.4, m.z + 0.6, 0);
  }
});
await frames(3);
await shot('r79-дистанция-зверь.png');

/* --- 4. подсказка Хорта --- */
await page.evaluate(() => {
  const D = window.__dbg;
  D.setLocation('village');
  D.dialog.open('barkeep');
});
await page.waitForTimeout(800);
await page.evaluate(() => {
  const b = [...document.querySelectorAll('#dlgTopics button')]
    .find((x) => x.textContent.includes('Как спуститься'));
  if (b) b.click();
});
await page.waitForTimeout(600);
await shot('r79-подсказка-хорт.png');
await page.keyboard.press('Escape');
await page.waitForTimeout(500);

/* --- 5. подсказка Торна --- */
await page.evaluate(() => window.__dbg.dialog.open('blacksmith'));
await page.waitForTimeout(800);
await page.evaluate(() => {
  const b = [...document.querySelectorAll('#dlgTopics button')]
    .find((x) => x.textContent.includes('Что взять'));
  if (b) b.click();
});
await page.waitForTimeout(600);
await shot('r79-подсказка-торн.png');
await page.keyboard.press('Escape');
await page.waitForTimeout(500);

/* --- 6. английский вариант --- */
await page.evaluate(() => {
  const D = window.__dbg;
  D.i18n.setLang('en');
  D.dialog.open('barkeep');
});
await page.waitForTimeout(800);
await page.evaluate(() => {
  const b = [...document.querySelectorAll('#dlgTopics button')]
    .find((x) => /dungeon/i.test(x.textContent));
  if (b) b.click();
});
await page.waitForTimeout(600);
await shot('r79-английский-диалог.png');

console.log(errs.length ? 'ОШИБКИ: ' + errs.slice(0, 5).join(' | ') : 'без ошибок');
await browser.close();
