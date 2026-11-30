/**
 * Быстрая проверка однофайловой версии: язык переключается и с диска.
 * Запуск: node dev/r75_single.mjs [путь к html]
 */
import { chromium } from 'playwright';
import { LAUNCH } from './browser.mjs';

const FILE = process.argv[2] || '/workspace/Шёпот-Долина.html';
const browser = await chromium.launch(LAUNCH);
const page = await browser.newPage({ viewport: { width: 1000, height: 640 } });
page.setDefaultTimeout(120000);
page.setDefaultNavigationTimeout(120000);
const errs = [];
page.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); });

await page.goto('file://' + FILE, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__villageReady === true, null, { timeout: 120000 });

const ru = await page.evaluate(() => document.getElementById('begin').textContent.trim());
await page.evaluate(() => document.querySelector('#segLangStart button[data-lang="en"]').click());
await page.waitForTimeout(500);
const en = await page.evaluate(() => document.getElementById('begin').textContent.trim());
const title = await page.evaluate(() => document.title);
const stored = await page.evaluate(() => localStorage.getItem('wv.lang'));

console.log('кнопка по-русски:  ', ru);
console.log('кнопка по-английски:', en);
console.log('заголовок вкладки: ', title);
console.log('в localStorage:    ', stored);
console.log('ошибок в консоли:  ', errs.length);
for (const e of errs.slice(0, 4)) console.log('  ', e.slice(0, 160));

const ok = ru === 'Начать игру' && en === 'Start game' && stored === 'en' && errs.length === 0;
console.log(ok ? '\n✓ однофайловая версия работает' : '\n✗ есть проблемы');
await browser.close();
process.exit(ok ? 0 : 1);
