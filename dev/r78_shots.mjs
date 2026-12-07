/**
 * Раунд 78 — снимки исправлений.
 *
 * Что снимаем:
 *   · торговля Торна: цены видны целиком (колонка «Ваши вещи» пуста);
 *   · реплика Торна на тему «Что продаёшь?» и подсветка кнопки «Торговать»;
 *   · трекер дел в углу экрана: после сдачи он показывает следующее дело;
 *   · подземелье в темноте: силуэты видны (фонарь игрока стал ярче);
 *   · подсказка по направлению взгляда: не про пса, а про то, на что смотришь;
 *   · экран смерти: «Смерть» и убийца-стрелок;
 *   · храм: новые подписи у алтаря, курильницы и двери в башню.
 *
 * Запуск: cd /workspace/village && npm run build:test && node dev/r78_shots.mjs [url]
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { LAUNCH } from './browser.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const SITE = (process.argv[2] || 'http://127.0.0.1:4205').replace(/\/+$/, '');
const OUT = '/workspace/итог-раунд-78';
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

/* --- 1. торговля: цены целиком, колонка «Ваши вещи» пуста --- */
await page.evaluate(() => {
  const D = window.__dbg;
  D.setLocation('village');
  D.dialog.open('blacksmith');
});
await page.waitForTimeout(700);
await page.evaluate(() => document.getElementById('dlgTrade').click());
await page.waitForTimeout(900);
await page.evaluate(() => {
  // ровно та картина, из-за которой цены обрезались: свои вещи пусты
  document.getElementById('tradeMine').innerHTML = '';
});
await page.waitForTimeout(400);
await shot('r78-торговля-цены.png');
await page.keyboard.press('Escape');
await page.waitForTimeout(600);

/* --- 2. реплика Торна и подсветка «Торговать» --- */
await page.evaluate(() => {
  const D = window.__dbg;
  D.dialog.open('blacksmith');
});
await page.waitForTimeout(700);
await page.evaluate(() => {
  const b = [...document.querySelectorAll('#dlgTopics button')]
    .find((x) => x.textContent.includes('Что продаёшь'));
  if (b) b.click();
});
await page.waitForTimeout(900);
await shot('r78-торн-реплика.png');
await page.keyboard.press('Escape');
await page.waitForTimeout(600);

/* --- 3. трекер дел: после сдачи показывает следующее дело --- */
await page.evaluate(() => {
  const D = window.__dbg;
  D.setLocation('village');
  const st = D.quests.states.get('hort_goblins');
  st.state = 'active';
  st.kills.goblin = 6;
  D.dialog.open('barkeep');
});
await page.waitForTimeout(700);
await page.evaluate(() => {
  const b = [...document.querySelectorAll('#dlgTopics button')]
    .find((x) => x.textContent.includes('Сдать дело'));
  if (b) b.click();
});
await page.waitForTimeout(900);
await page.keyboard.press('Escape');
await page.waitForTimeout(800);
await shot('r78-трекер-дел.png');

/* --- 4. подземелье в темноте: силуэты видны --- */
await page.evaluate(() => {
  const D = window.__dbg;
  D.setLocation('village');
  D.setLocation('dungeon');
  const lvl = D.getActiveDungeon();
  const b = lvl.bounds || {};
  const z0 = b.z0 !== undefined ? b.z0 : -34.5;
  D.combat.setTorchEquipped(false);
  D.combat.state.lit = false;
  D.player.teleport(0, z0 + 7, 0);
  D.player.pitch = 0.02;
  for (let i = 0; i < 40; i++) D.player.update(0.05);
});
await frames(3);
await shot('r78-подземелье-темнота.png');

/* --- 5. подсказка по направлению взгляда: рядом пёс, а подсказка не про него --- */
const подсказка = await page.evaluate(() => {
  const D = window.__dbg;
  D.setLocation('village');
  const dog = D.critters.dog;
  if (!dog) return { нетПса: true };
  const имя = (it) => (it ? (it.labelFn ? it.labelFn() : it.label) : '');
  // ближайший к псу объект с подписью — на него и будем смотреть
  let цель = null, ближе = 1e9;
  for (const it of D.interactables) {
    if ((it.where || 'village') !== 'village') continue;
    if (!имя(it)) continue;
    const d = Math.hypot(it.pos.x - dog.g.position.x, it.pos.z - dog.g.position.z);
    if (d < ближе) { ближе = d; цель = it; }
  }
  if (!цель) return { нетЦели: true };
  // встаём между псом и целью: пёс рядом, но взгляд — на цель
  const dx = цель.pos.x - dog.g.position.x;
  const dz = цель.pos.z - dog.g.position.z;
  const len = Math.hypot(dx, dz) || 1;
  const px = dog.g.position.x + (dx / len) * 1.4;
  const pz = dog.g.position.z + (dz / len) * 1.4;
  const yaw = Math.atan2(-(цель.pos.x - px), -(цель.pos.z - pz));
  D.player.teleport(px, pz, yaw);
  D.player.pitch = 0.02;
  for (let i = 0; i < 20; i++) D.player.update(0.05);
  const it = D.nearestInteractable();
  return {
    псаРядом: Math.hypot(dog.g.position.x - D.player.pos.x, dog.g.position.z - D.player.pos.z),
    подсказка: имя(it),
    цель: имя(цель),
  };
});
console.log('  подсказка у пса:', JSON.stringify(подсказка));
await frames(3);
await shot('r78-подсказка-взгляд.png');

/* --- 6. экран смерти --- */
await page.evaluate(() => {
  const D = window.__dbg;
  D.setLocation('village');
  D.setLocation('dungeon');
  D.dungeonRun.enter(1);
  const bow = D.monsters.list.find((m) => m.spec.id === 'goblin_bow');
  if (!bow) return;
  D.player.teleport(bow.x + 6, bow.z, 0);
  D.stats.hp = 1;
  for (let i = 0; i < 900 && !D.death.isDead; i++) D.monsters.update(0.05, i * 0.05);
  for (let i = 0; i < 80; i++) D.death.update(0.05);
});
await page.waitForTimeout(1500);
await shot('r78-смерть.png');

/* --- 7. храм: новые подписи --- */
await page.evaluate(() => {
  const D = window.__dbg;
  // снимаем экран смерти, иначе он перекрыет храм
  if (D.death.isDead) D.death.revive();
  D.setLocation('village');
  D.setLocation('church');
});
await page.waitForTimeout(1200);
await page.evaluate(() => {
  const D = window.__dbg;
  const it = D.interactables.find((x) => (x.labelFn ? x.labelFn() : x.label) === 'Осмотреть алтарь');
  if (it) {
    const dx = it.pos.x - D.player.pos.x;
    const dz = it.pos.z - D.player.pos.z;
    D.player.yaw = Math.atan2(-dx, -dz);
    D.player.teleport(it.pos.x, it.pos.z + 2.4, D.player.yaw);
    for (let i = 0; i < 20; i++) D.player.update(0.05);
  }
});
await frames(3);
await shot('r78-храм-подписи.png');

if (errs.length) console.log('Ошибки страницы:', errs.slice(0, 8));
await browser.close();
console.log('Готово:', OUT);
