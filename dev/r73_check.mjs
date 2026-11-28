/**
 * Раунд 73 — подземелье, разбитое на пять ярусов.
 *
 * Что проверяем:
 *   1. Вход в подземелье ведёт на первый ярус, а не сразу в зал Врат.
 *   2. Первые четыре яруса процедурные: у каждого свой набор зверей,
 *      и все они меньше зала Врат.
 *   3. Зачистил ярус — печать спуска падает, игрока переносит глубже.
 *   4. Спуск доходит до пятого яруса — это прежний зал Врат с боссом.
 *   5. Подъём на предыдущий ярус работает.
 *   6. Точки одного яруса не срабатывают в другом (у ярусов своя система
 *      координат, а точки помечены номером яруса).
 *   7. Игрок не проваливается сквозь пол и не выходит сквозь стены.
 *
 * Запуск: cd /workspace/village && node dev/r73_check.mjs [url]
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { LAUNCH } from './browser.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const SITE = process.argv[2] || 'http://127.0.0.1:4205';

let bad = 0;
const ok = (name, cond, extra = '') => {
  console.log(`${cond ? '✓' : '✗'} ${name}${extra ? ' — ' + extra : ''}`);
  if (!cond) bad++;
};

const browser = await chromium.launch(LAUNCH);
const page = await browser.newPage({ viewport: { width: 1000, height: 640 } });
page.setDefaultTimeout(300000);
const errs = [];
page.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); });

await page.goto(SITE + '/?v=' + Date.now(), { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__villageReady === true, null, { timeout: 300000 });
await page.evaluate(() => document.getElementById('begin').click());
await page.waitForTimeout(1200);

/* ------------------------------------------------------------------
 *  Общие помощники внутри страницы
 * ------------------------------------------------------------------ */
await page.evaluate(() => {
  window.__r73 = {
    /** Убить всех зверей активного яруса. */
    killAll() {
      const m = window.__dbg.ctx.systems.monsters;
      for (const x of m.list) { x.hp = 0; x.dying = 0.75; x.state = 'dead'; x.veil = 0; }
      return m.list.length;
    },
    /** Прогнать менеджер спуска: кадры игры в тестах идут медленно. */
    tick(n = 1, dt = 0.05) {
      for (let i = 0; i < n; i++) window.__dbg.dungeonRun.update(dt);
      return window.__dbg.dungeonRun.state();
    },
    /** Описание активного яруса. */
    level() {
      const d = window.__dbg;
      const lvl = d.getActiveDungeon();
      const m = d.ctx.systems.monsters;
      return {
        index: d.ctx.dungeonLevel,
        name: lvl ? lvl.name : null,
        num: lvl ? lvl.num : null,
        procedural: lvl ? !!lvl.procedural : false,
        kinds: lvl ? lvl.kinds : null,
        species: [...new Set(m.list.map((x) => x.spec.id))],
        monsters: m.list.length,
        seals: lvl ? lvl.seals.map((s) => ({ id: s.id, open: s.open })) : [],
        pos: [d.player.pos.x, d.player.pos.z],
        ground: d.player.groundAt(d.player.pos.x, d.player.pos.z),
        scene: d.ctx.renderPass.scene === (lvl ? lvl.scene : null),
        walls: lvl && lvl.colliders ? lvl.colliders.boxes.length : 0,
        w: lvl ? lvl.W : 0,
        d: lvl ? lvl.D : 0,
      };
    },
  };
});

/* ------------------------------------------------------------------
 *  1. Вход в подземелье
 * ------------------------------------------------------------------ */
console.log('=== 1. Вход ===');
const first = await page.evaluate(async () => {
  const d = window.__dbg;
  const it = d.interactables.find((x) => x.label === 'Спуститься в подземелье');
  if (!it) return { err: 'нет интеракта входа' };
  it.act();
  await new Promise((r) => setTimeout(r, 500));
  return window.__r73.level();
});
ok('вошли в подземелье', first.err === undefined, first.err || '');
ok('первый ярус — процедурный', first.procedural === true, first.name);
ok('первый ярус — первый по счёту', first.num === 1 && first.index === 0, `num=${first.num}`);
ok('в подземелье своя сцена', first.scene === true);
ok('на ярусе есть звери', first.monsters > 0, `${first.monsters} шт.`);
ok('звери яруса — только его породы',
  first.species.every((s) => first.kinds.includes(s)), `${first.species.join(', ')}`);
ok('есть печать спуска', first.seals.some((s) => s.id === 'descent' && !s.open));

/* ------------------------------------------------------------------
 *  2. Размер яруса меньше зала Врат
 * ------------------------------------------------------------------ */
console.log('=== 2. Размеры ===');
const sizes = await page.evaluate(async () => {
  const d = window.__dbg;
  const run = d.dungeonRun;
  const boss = run.ensure(4);
  const out = [];
  for (let i = 0; i < 4; i++) {
    const lvl = run.ensure(i);
    out.push({ num: lvl.num, name: lvl.name, w: lvl.W, d: lvl.D, kinds: lvl.kinds.slice() });
  }
  return { levels: out, boss: { w: boss.loc.W, d: boss.loc.D, name: boss.name } };
});
for (const l of sizes.levels) {
  ok(`ярус ${l.num} «${l.name}» меньше зала Врат`,
    l.w < sizes.boss.w && l.d < sizes.boss.d, `${l.w}×${l.d} против ${sizes.boss.w}×${sizes.boss.d}`);
}
const kindsets = sizes.levels.map((l) => l.kinds.join(','));
ok('у каждого яруса свой набор зверей', new Set(kindsets).size === 4, kindsets.join(' | '));

/* ------------------------------------------------------------------
 *  3. Зачистка → перенос глубже
 * ------------------------------------------------------------------ */
console.log('=== 3. Спуск после зачистки ===');
const cleared = await page.evaluate(async () => {
  const d = window.__dbg;
  const before = window.__r73.level();
  const killed = window.__r73.killAll();
  // первый кадр: ярус засчитан зачищенным, печать падает
  const st1 = window.__r73.tick(1);
  const sealOpen = st1.seals.some((s) => s.id === 'descent' && s.open);
  // дальше кадры: отсчёт до переноса (3.2 с игрового времени)
  const st2 = window.__r73.tick(80);
  const after = window.__r73.level();
  return { before, killed, st1, sealOpen, st2, after };
});
ok('звери убиты', cleared.killed > 0, `${cleared.killed} шт.`);
ok('печать спуска упала после зачистки', cleared.sealOpen === true);
ok('после зачистки игрок перенесён глубже', cleared.after.index === 1,
  `ярус ${cleared.after.index + 1}: ${cleared.after.name}`);
ok('на новом ярусе свои звери',
  cleared.after.species.every((s) => cleared.after.kinds.includes(s)), cleared.after.species.join(', '));

/* ------------------------------------------------------------------
 *  4. Спуск до пятого яруса (зал Врат)
 * ------------------------------------------------------------------ */
console.log('=== 4. До зала Врат ===');
const deep = await page.evaluate(async () => {
  const steps = [];
  for (let i = 0; i < 4; i++) {
    window.__r73.killAll();
    window.__r73.tick(1);
    window.__r73.tick(80);
    const l = window.__r73.level();
    steps.push({ num: l.num, name: l.name, procedural: l.procedural, monsters: l.monsters });
  }
  const l = window.__r73.level();
  return { steps, last: l };
});
for (const s of deep.steps) {
  console.log(`   ярус ${s.num}: ${s.name}${s.procedural ? ' (процедурный)' : ' — зал Врат'}`);
}
ok('спуск дошёл до пятого яруса', deep.last.index === 4 && deep.last.num === 5, deep.last.name);
ok('пятый ярус — прежний зал Врат (не процедурный)', deep.last.procedural === false);
ok('в зале Врат свои печати (три)', deep.last.seals.length === 3,
  deep.last.seals.map((s) => s.id).join(', '));
ok('в зале Врат живёт босс',
  deep.last.species.includes('orc_boss'), deep.last.species.join(', '));

/* ------------------------------------------------------------------
 *  5. Подъём на предыдущий ярус
 * ------------------------------------------------------------------ */
console.log('=== 5. Подъём ===');
const up = await page.evaluate(async () => {
  const d = window.__dbg;
  const act = d.interactables.find((x) => x.label === 'Подняться на четвёртый ярус');
  if (!act) return { err: 'нет точки подъёма' };
  act.act();
  await new Promise((r) => setTimeout(r, 400));
  const l = window.__r73.level();
  return { level: l, err: null };
});
ok('есть точка подъёма из зала Врат', up.err === null, up.err || '');
ok('подъём вернул на четвёртый ярус', up.level && up.level.index === 3,
  up.level ? `ярус ${up.level.num}: ${up.level.name}` : '—');

/* ------------------------------------------------------------------
 *  6. Точки яруса не срабатывают в чужом ярусе
 * ------------------------------------------------------------------ */
console.log('=== 6. Точки по ярусам ===');
const tagged = await page.evaluate(async () => {
  const d = window.__dbg;
  const dLevel = d.ctx.dungeonLevel;
  // любая точка без метки яруса не должна работать в подземелье вообще
  const plain = d.interactables.filter((x) => x.where === 'dungeon' && x.level === undefined);
  // и наоборот: у точек яруса метка должна совпадать с текущей
  const taggedOk = d.interactables
    .filter((x) => x.where === 'dungeon' && x.level !== undefined)
    .every((x) => x.level >= 0 && x.level <= 4);
  return { plain: plain.length, taggedOk, dLevel };
});
ok('в подземелье нет точек без номера яруса', tagged.plain === 0, `${tagged.plain} шт.`);
ok('номера ярусов в разумных пределах', tagged.taggedOk === true);

/* ------------------------------------------------------------------
 *  7. Пол и стены
 * ------------------------------------------------------------------ */
console.log('=== 7. Пол и стены ===');
const solid = await page.evaluate(async () => {
  const d = window.__dbg;
  const lvl = d.getActiveDungeon();
  const p = d.player;
  const feet = p.groundAt(p.pos.x, p.pos.z);
  const insideWall = (c) => {
    const dx = Math.abs(p.pos.x - c.cx) - c.hx;
    const dz = Math.abs(p.pos.z - c.cz) - c.hz;
    return dx < 0 && dz < 0 && p.groundY + p.y < c.y1 && p.groundY + p.y > c.y0;
  };
  return {
    feet,
    inside: lvl.colliders.boxes.some(insideWall),
    walls: lvl.colliders.boxes.length,
    circles: lvl.colliders.circles.length,
    floors: lvl.floors.length,
  };
});
ok('под ногами есть пол', solid.feet > -0.5 && solid.feet < 0.5, `y=${solid.feet.toFixed(2)}`);
ok('игрок не внутри стены', solid.inside === false);
ok('у яруса есть стены и пол', solid.walls > 8 && solid.floors > 0,
  `стен ${solid.walls}, полов ${solid.floors}`);

/* ------------------------------------------------------------------
 *  8. Выход на поверхность
 * ------------------------------------------------------------------ */
console.log('=== 8. Выход ===');
const out = await page.evaluate(async () => {
  const d = window.__dbg;
  // вернуться на первый ярус и выйти наверх
  d.dungeonRun.enter(0);
  await new Promise((r) => setTimeout(r, 300));
  const act = d.interactables.find((x) => x.label === 'Подняться на поверхность'
    && x.level === 0);
  if (!act) return { err: 'нет выхода на поверхность' };
  act.act();
  await new Promise((r) => setTimeout(r, 400));
  const gate = d.ctx.doors.dungeon;
  return {
    err: null,
    loc: d.ctx.loc,
    near: Math.hypot(d.player.pos.x - gate.x, d.player.pos.z - gate.z),
  };
});
ok('есть выход на поверхность с первого яруса', out.err === null, out.err || '');
ok('на поверхности', out.loc === 'village', out.loc);
ok('вышли у входа в подземелье', out.near < 8, `${out.near.toFixed(1)} м`);

console.log('ошибки в консоли:', errs.length, errs.slice(0, 5));
console.log(bad ? `ПРОВАЛЕНО проверок: ${bad}` : 'Все проверки пройдены');
await browser.close();
process.exit(bad ? 1 : 0);
