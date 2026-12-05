/**
 * Раунд 75 — локализация: английский язык и выбор в главном меню.
 *
 * Что проверяем:
 *   1. Переключатель языка есть и на стартовом экране, и в меню паузы.
 *   2. По умолчанию язык русский.
 *   3. Переключение на английский переводит интерфейс мгновенно, без
 *      перезагрузки страницы.
 *   4. Выбор языка переживает перезагрузку (localStorage).
 *   5. В английском режиме в интерфейсе не остаётся кириллицы: HUD,
 *      меню, инвентарь, журнал дел, зверинец.
 *   6. Обратное переключение возвращает русский текст целиком.
 *
 * Запуск: cd /workspace/village && node dev/r75_check.mjs [url]
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { LAUNCH } from './browser.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SITE = (process.argv[2] || 'http://127.0.0.1:4205').replace(/\/+$/, '');

let bad = 0;
const ok = (name, cond, extra = '') => {
  console.log(`${cond ? '✓' : '✗'} ${name}${extra ? ' — ' + extra : ''}`);
  if (!cond) bad++;
};

const browser = await chromium.launch(LAUNCH);
const page = await browser.newPage({ viewport: { width: 1000, height: 640 } });
page.setDefaultTimeout(300000);
page.setDefaultNavigationTimeout(120000);
const errs = [];
page.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); });

/** Есть ли кириллица. */
const CYR = /[А-Яа-яЁё]/;

/**
 * Найти кириллицу в тексте страницы.
 * Внутри страницы регулярное выражение задаётся прямо в коде — так кодировка
 * не искажается при передаче в браузер.
 */
async function cyrillica() {
  return page.evaluate(() => {
    const src = /[А-Яа-яЁё]/;
    const found = [];
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let n;
    while ((n = walk.nextNode())) {
      const p = n.parentElement;
      if (!p) continue;
      const tag = p.tagName;
      if (tag === 'SCRIPT' || tag === 'STYLE') continue;
      // блок для браузеров без JavaScript — игра там всё равно не идёт
      if (tag === 'NOSCRIPT' || p.closest('noscript')) continue;
      const txt = (n.nodeValue || '').trim();
      if (txt && src.test(txt)) {
        found.push(`${tag}#${p.id || ''}.${(p.className || '').toString().split(' ')[0]}: ${txt.slice(0, 60)}`);
      }
    }
    return found;
  });
}

/** Текст элемента. */
const text = (sel) => page.evaluate((s) => {
  const el = document.querySelector(s);
  return el ? (el.textContent || '').trim() : null;
}, sel);

/* ------------------------------------------------------------------ *
 *  1. Стартовый экран
 * ------------------------------------------------------------------ */

await page.goto(SITE + '/?v=' + Date.now(), { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__villageReady === true, null, { timeout: 300000 });

ok('переключатель языка на стартовом экране', await page.evaluate(() => !!document.getElementById('segLangStart')));
ok('переключатель языка в меню паузы', await page.evaluate(() => !!document.getElementById('segLang')));
ok('по умолчанию язык русский', await page.evaluate(() => localStorage.getItem('wv.lang') === null
  || localStorage.getItem('wv.lang') === 'ru'));
ok('кнопка «Начать игру» на русском', (await text('#begin')) === 'Начать игру', await text('#begin'));

/* ------------------------------------------------------------------ *
 *  2. Переключение на английский прямо на стартовом экране
 * ------------------------------------------------------------------ */

await page.evaluate(() => document.querySelector('#segLangStart button[data-lang="en"]').click());
await page.waitForTimeout(400);

ok('язык сохранён в localStorage', await page.evaluate(() => localStorage.getItem('wv.lang') === 'en'));
ok('кнопка старта переведена', (await text('#begin')) === 'Start game', await text('#begin'));
ok('заголовок переведён', (await text('#card h2')) === 'Whispervale', await text('#card h2'));
ok('подпись переведена', (await text('#card .sub')) === 'an interactive stroll', await text('#card .sub'));

/* на титульном экране кнопка продолжения — «Continue», в меню паузы — «Resume» */
const contBtn = await text('#continue');
ok('кнопка продолжения на титуле — Continue', /^Continue/.test(contBtn || ''), contBtn);
ok('заголовок журнала дел — Quest', (await text('#questTrack .qtHead span')) === 'Quest', await text('#questTrack .qtHead span'));
ok('полоса печати переведена', (await text('#sealText')) === 'The seal holds the way', await text('#sealText'));
ok('название в HUD без повтора', await page.evaluate(() => {
  const sp = document.querySelector('#brand span');
  if (!sp) return false;
  // в английском режиме латинская подпись скрыта — иначе она повторяла бы
  // заголовок «Whispervale»
  return getComputedStyle(sp).display === 'none';
}), await text('#brand h1'));

const startCyr = await cyrillica();
ok('на стартовом экране нет кириллицы', startCyr.length === 0, startCyr.slice(0, 5).join(' | '));

/* ------------------------------------------------------------------ *
 *  3. Выбор переживает перезагрузку
 * ------------------------------------------------------------------ */

await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__villageReady === true, null, { timeout: 300000 });
ok('после перезагрузки язык английский', (await text('#begin')) === 'Start game', await text('#begin'));
ok('в меню отмечен английский', await page.evaluate(() => {
  const b = document.querySelector('#segLang button[data-lang="en"]');
  return !!b && b.classList.contains('on');
}));

/* ------------------------------------------------------------------ *
 *  4. Игра в английском режиме
 * ------------------------------------------------------------------ */

await page.evaluate(() => document.getElementById('begin').click());
await page.waitForTimeout(1500);

const hudCyr = await cyrillica();
ok('в игре нет кириллицы', hudCyr.length === 0, hudCyr.slice(0, 6).join(' | '));

/* меню паузы */
await page.keyboard.press('Escape');
await page.waitForTimeout(500);
ok('меню паузы открылось', await page.evaluate(() => document.getElementById('menu').classList.contains('on')));
ok('кнопка «Продолжить» переведена', (await text('#resume')) === 'Resume', await text('#resume'));
ok('заголовок меню переведён', (await text('#menu .mTitle')) === 'Pause', await text('#menu .mTitle'));

const menuCyr = await cyrillica();
ok('в меню нет кириллицы', menuCyr.length === 0, menuCyr.slice(0, 6).join(' | '));

/* переключаем язык прямо в меню паузы */
await page.evaluate(() => document.querySelector('#segLang button[data-lang="ru"]').click());
await page.waitForTimeout(500);
ok('переключение на русский из меню', (await text('#resume')) === 'Продолжить', await text('#resume'));
ok('заголовок меню снова русский', (await text('#menu .mTitle')) === 'Пауза', await text('#menu .mTitle'));
ok('язык сохранён как русский', await page.evaluate(() => localStorage.getItem('wv.lang') === 'ru'));

/* обратно на английский — интерфейс должен вернуться в английский */
await page.evaluate(() => document.querySelector('#segLang button[data-lang="en"]').click());
await page.waitForTimeout(500);
ok('обратное переключение работает', (await text('#resume')) === 'Resume', await text('#resume'));

/* инвентарь */
await page.keyboard.press('Escape');
await page.waitForTimeout(300);
await page.keyboard.press('KeyI');
await page.waitForTimeout(700);
const invCyr = await cyrillica();
ok('в инвентаре нет кириллицы', invCyr.length === 0, invCyr.slice(0, 6).join(' | '));
await page.keyboard.press('KeyI');
await page.waitForTimeout(400);

/* журнал дел */
await page.keyboard.press('KeyJ');
await page.waitForTimeout(700);
const qCyr = await cyrillica();
ok('в журнале дел нет кириллицы', qCyr.length === 0, qCyr.slice(0, 6).join(' | '));
await page.keyboard.press('Escape');
await page.waitForTimeout(400);

/* зверинец */
await page.keyboard.press('KeyB');
await page.waitForTimeout(700);
const bCyr = await cyrillica();
ok('в зверинце нет кириллицы', bCyr.length === 0, bCyr.slice(0, 6).join(' | '));
const bestTitle = await text('#bestList');
ok('зверинец открылся', !!bestTitle, bestTitle);
await page.keyboard.press('Escape');
await page.waitForTimeout(400);

/* ------------------------------------------------------------------ *
 *  5. Возврат к русскому — текст должен вернуться целиком
 * ------------------------------------------------------------------ */

await page.evaluate(() => {
  const btn = document.querySelector('#segLang button[data-lang="ru"]');
  if (btn) btn.click();
});
await page.evaluate(() => window.__dbg && window.__dbg.ctx && window.__dbg.ctx.ui.setLanguage('ru'));
await page.waitForTimeout(600);

ok('HUD снова русский', (await text('#clock')) !== null && CYR.test(await text('#clock')), await text('#clock'));
const backCyr = await cyrillica();
ok('русский текст вернулся', backCyr.length > 0, `блоков с кириллицей: ${backCyr.length}`);

console.log('');
if (errs.length) {
  console.log('Ошибки в консоли:');
  for (const e of errs.slice(0, 12)) console.log('  ' + e);
}
const fail = bad + (errs.length ? 1 : 0);
console.log(`\n${fail === 0 ? '✓ все проверки пройдены' : `✗ ошибок: ${fail}`}`);
await browser.close();
process.exit(fail === 0 ? 0 : 1);
