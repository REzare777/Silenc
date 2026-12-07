#!/usr/bin/env node
/**
 * ============================================================================
 *  ПРОВЕРКА РЕЛИЗНОЙ СБОРКИ
 * ============================================================================
 *
 *  В релизной сборке не должно быть отладочных хуков: через консоль
 *  браузера игрок мог менять здоровье и деньги, телепортироваться и
 *  проходить дела. Отладочная клавиша C, границы столкновений и
 *  отладочные параметры адреса — тоже прочь.
 *
 *  Проверяем дважды:
 *    1) по тексту собранных файлов (быстро, без браузера);
 *    2) в настоящем браузере: игра запускается, хуков нет, шрифты свои.
 *
 *  Запуск:
 *    cd /workspace/village && npm run build && node dev/r78_release_check.mjs
 *
 *  @module dev/r78-release-check
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { LAUNCH } from './browser.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const URL_BASE = 'http://127.0.0.1:4205/';

let ok = 0;
let fail = 0;
const lines = [];

/**
 * Записать результат проверки.
 *
 * @param {string} name название проверки
 * @param {boolean} cond условие
 * @param {string} [extra] подробность
 */
function check(name, cond, extra = '') {
  const line = (cond ? '✓ ' : '✗ ') + name + (extra ? ' — ' + extra : '');
  if (cond) ok += 1; else fail += 1;
  lines.push(line);
  console.log(line);        // печатаем сразу: если скрипт упадёт, результаты не потеряются
}

/* ------------------------------------------------------------------ *
 *  1. ПО ТЕКСТУ СБОРКИ
 * ------------------------------------------------------------------ */

const assets = fs.existsSync(DIST)
  ? fs.readdirSync(path.join(DIST, 'assets')).filter((f) => f.endsWith('.js'))
  : [];
if (!assets.length) {
  console.log('Нет сборки в dist/ — сначала npm run build');
  process.exit(2);
}
const bundle = assets.map((f) => fs.readFileSync(path.join(DIST, 'assets', f), 'utf8')).join('\n');
const indexHtml = fs.readFileSync(path.join(DIST, 'index.html'), 'utf8');

check('в сборке есть бандл', assets.length > 0, assets.join(', '));
check('в бандле нет window.__dbg', !bundle.includes('__dbg'));
check('в бандле нет границ столкновений (клавиша C)', !bundle.includes('colliderDebug'));
check('в бандле нет отладочных параметров адреса', !bundle.includes('applyHashMode'));
// в разметке осталось только упоминание в комментарии — проверяем настоящие ссылки
const гуглСсылка = /<link[^>]+fonts\.(googleapis|gstatic)|@import[^;]+fonts\.(googleapis|gstatic)/
  .test(indexHtml);
check('нет запросов к Google Fonts', !гуглСсылка && !bundle.includes('fonts.gstatic'));
check('шрифты подключены локально', (bundle + indexHtml).includes('./fonts/')
  || (bundle + indexHtml).includes('data:font/woff2'));

/* ------------------------------------------------------------------ *
 *  2. ОДНОФАЙЛОВАЯ ВЕРСИЯ
 * ------------------------------------------------------------------ */

const single = path.join(ROOT, 'whispervale.html');
if (fs.existsSync(single)) {
  const html = fs.readFileSync(single, 'utf8');
  check('в однофайловой версии нет отладочных хуков', !html.includes('__dbg')
    && !html.includes('colliderDebug'));
  check('в однофайловой версии шрифты вшиты в файл',
    html.includes('data:font/woff2;base64,'),
    'шрифтов: ' + (html.match(/data:font\/woff2/g) || []).length);
} else {
  check('однофайловая версия собрана', false, 'нет whispervale.html');
}

/* ------------------------------------------------------------------ *
 *  3. В БРАУЗЕРЕ
 * ------------------------------------------------------------------ */

const browser = await chromium.launch(LAUNCH);
const errors = [];

/**
 * Открыть страницу с повторами: программный рендер грузит процессор,
 * и первая загрузка иногда не успевает.
 *
 * @param {object} page страница
 * @param {string} url адрес
 */
async function open(page, url) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 120000 });
      await page.waitForFunction(() => window.__villageReady === true, null, { timeout: 300000 });
      return true;
    } catch (e) {
      if (attempt === 2) throw e;
      console.log('  ! загрузка не удалась, повтор: ' + String(e.message).split('\n')[0]);
      await page.waitForTimeout(3000);
    }
  }
  return false;
}

/* --- сначала отладочные параметры адреса: отдельная страница, чтобы не
       мешать основной проверке --- */
const page2 = await browser.newPage({ viewport: { width: 1024, height: 576 } });
await open(page2, URL_BASE + '#pos=0,16&shot=1');
await page2.waitForTimeout(1500);
const старт = await page2.evaluate(() => {
  const el = document.getElementById('start');
  return {
    visible: !!el && getComputedStyle(el).display !== 'none',
    dbg: typeof window.__dbg,
  };
});
check('отладочные параметры адреса не срабатывают', старт.visible === true,
  'стартовый экран виден: ' + старт.visible);
check('в игре с параметрами адреса тоже нет хуков', старт.dbg === 'undefined');
await page2.close();

/* --- основная проверка --- */
const page = await browser.newPage({ viewport: { width: 1024, height: 576 } });
page.on('pageerror', (e) => errors.push('PAGEERROR: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push('CONSOLE: ' + m.text()); });

await open(page, URL_BASE + '?v=' + Date.now());

const хуки = await page.evaluate(() => ({
  dbg: typeof window.__dbg,
  frames: window.__frames || 0,
}));
check('в игре нет window.__dbg', хуки.dbg === 'undefined', 'typeof: ' + хуки.dbg);

// клавиша C не должна ничего включать: страница должна остаться такой же
const было = await page.evaluate(() => ({
  детей: document.body.children.length,
  канвасов: document.querySelectorAll('canvas').length,
}));
await page.keyboard.press('KeyC');
await page.waitForTimeout(1200);
const стало = await page.evaluate(() => ({
  детей: document.body.children.length,
  канвасов: document.querySelectorAll('canvas').length,
}));
check('клавиша C ничего не включает',
  стало.детей === было.детей && стало.канвасов === было.канвасов,
  'детей: ' + было.детей + ' → ' + стало.детей
    + ', канвасов: ' + было.канвасов + ' → ' + стало.канвасов);

// игра запускается как обычно
await page.evaluate(() => {
  const b = document.getElementById('begin');
  if (b) b.click();
});
await page.waitForFunction(() => (window.__frames || 0) > 2, null, { timeout: 300000 });
check('игра запускается без отладочных хуков', true);

// шрифты свои
// ключи в латинице: evaluate возвращает объект через сериализацию,
// и кириллица в ключах иногда теряется по дороге
const шрифты = await page.evaluate(() => ({
  google: performance.getEntriesByType('resource').map((r) => r.name)
    .filter((n) => /fonts\.(googleapis|gstatic)/.test(n)),
  ok: document.fonts.check('16px "Cormorant Garamond"'),
}));
check('шрифты свои, запросов к Google нет', шрифты.google.length === 0 && шрифты.ok === true,
  'запросов: ' + (шрифты.google ? шрифты.google.length : '?'));

const настоящие = errors.filter((e) => !/favicon/i.test(e));
check('в консоли нет ошибок', настоящие.length === 0, настоящие.slice(0, 3).join(' | '));

await browser.close();

console.log('\n=== Релизная сборка ===');
console.log(lines.join('\n'));
console.log('\nИтог: ' + ok + ' ок, ' + fail + ' не ок');
process.exit(fail ? 1 : 0);
