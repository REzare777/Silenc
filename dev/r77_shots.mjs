/**
 * Раунд 77 — снимки исправлений.
 *
 * Что снимаем:
 *   · стены яруса подземелья (раньше вместо камня была пустота со звёздами);
 *   · две строки подсказки: действие сверху, состояние факела ниже;
 *   · разговор: реплика NPC по делу и реплика с наградой;
 *   · окно торговли (идёт поверх разговора);
 *   · зал Врат с полоской босса;
 *   · деревня на закате.
 *
 * Запуск: cd /workspace/village && node dev/r77_shots.mjs [url]
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { LAUNCH } from './browser.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const SITE = (process.argv[2] || 'http://127.0.0.1:4205').replace(/\/+$/, '');
const OUT = '/workspace/итог-раунд-77';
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

/* --- 1. стены яруса подземелья --- */
await page.evaluate(() => {
  const D = window.__dbg;
  D.setLocation('village');
  D.setLocation('dungeon');
  const lvl = D.getActiveDungeon();
  const b = lvl.bounds || {};
  const z0 = b.z0 !== undefined ? b.z0 : -34.5;
  D.player.teleport(0, z0 + 6, 0);
  D.player.pitch = 0.06;
  for (let i = 0; i < 30; i++) D.player.update(0.05);
});
await frames(2);
await shot('r77-стены-подземелья.png');

/* --- 2. две строки подсказки: действие и факел --- */
await page.evaluate(() => {
  const D = window.__dbg;
  D.combat.setTorchEquipped(false);
  D.combat.state.lit = false;
  const m = D.monsters.list.find((x) => x.hp > 0);
  if (m) D.monsters.hit({ x: m.x - 0.6, z: m.z }, { x: 1, z: 0 }, 4, 1.6, 9999);
  const bag = D.monsters.bags[D.monsters.bags.length - 1];
  if (bag) {
    D.player.teleport(bag.x, bag.z + 0.7, 0);
    for (let i = 0; i < 12; i++) D.player.update(0.05);
  }
});
await frames(3);
await shot('r77-подсказки.png');

/* --- 3. разговор: реплика NPC по делу --- */
await page.evaluate(() => {
  const D = window.__dbg;
  D.setLocation('village');
  D.dialog.open('barkeep');
});
await page.waitForTimeout(700);
await shot('r77-диалог-дело.png');

/* --- 4. окно торговли поверх разговора --- */
await page.evaluate(() => document.getElementById('dlgTrade').click());
await page.waitForTimeout(900);
await shot('r77-торговля.png');
await page.keyboard.press('Escape');
await page.waitForTimeout(600);

/* --- 5. реплика с наградой: сдача дела --- */
await page.evaluate(() => {
  const D = window.__dbg;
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
await shot('r77-награда.png');
await page.keyboard.press('Escape');
await page.waitForTimeout(500);

/* --- 6. зал Врат с полоской босса --- */
await page.evaluate(() => {
  const D = window.__dbg;
  D.dungeonRun.enter(4);
  D.monsters.setBossLocked(false);
  const boss = D.monsters.getBoss();
  if (boss) {
    D.player.teleport(boss.x + 7, boss.z - 4, 0);
    for (let i = 0; i < 30; i++) { D.stats.hp = D.stats.maxHp; D.monsters.update(0.1, i * 0.1); }
    D.player.teleport(boss.x + 7, boss.z - 4, 0);
  }
});
await frames(3);
await shot('r77-зал-врат.png');

/* --- 7. деревня на закате --- */
await page.evaluate(() => {
  const D = window.__dbg;
  D.env.setTimeOfDay('golden', true);
  D.setLocation('village');
  D.player.teleport(6, -4, 0.35);
  D.player.pitch = 0.02;
  for (let i = 0; i < 30; i++) D.player.update(0.05);
});
await frames(3);
await shot('r77-деревня.png');

if (errs.length) console.log('Ошибки страницы:', errs.slice(0, 8));
await browser.close();
console.log('Готово:', OUT);
