/**
 * Проверка однофайловой сборки: открыть с диска и убедиться, что игра
 * запускается и ошибок в консоли нет.
 *
 * Запуск: cd /workspace/village && node dev/r81_single.mjs
 */

import { chromium } from 'playwright';
import { LAUNCH } from './browser.mjs';

const browser = await chromium.launch(LAUNCH);
const page = await browser.newPage({ viewport: { width: 900, height: 600 } });
page.setDefaultTimeout(240000);
const errs = [];
page.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); });

await page.goto('file:///workspace/Шёпот-Долина.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__villageReady === true, null, { timeout: 240000 });
await page.evaluate(() => {
  const b = document.getElementById('begin');
  if (b) b.click();
});
await page.waitForTimeout(4000);
const r = await page.evaluate(() => ({
  заголовок: document.title,
  видноМеню: !!document.querySelector('.on'),
  естьЖурнал: document.body.innerText.includes('Журнал') || document.body.innerText.includes('дел'),
  надписьМарта: document.body.innerHTML.includes('Марта'),
}));
console.log(JSON.stringify(r, null, 1));
console.log('ошибки:', errs.length, errs.slice(0, 4));
await browser.close();
process.exit(errs.length ? 1 : 0);
