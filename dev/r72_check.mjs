/**
 * Раунд 72 — проверки сдвинутого дома игрока и усиленного призрака.
 *
 * Что проверяем:
 *   1. Дом игрока сдвинут от полотна дороги (примерно на полтора метра).
 *   2. Тропа к дому подходит к самой двери (она считается от дома).
 *   3. Табличка, фонарь и грядки поехали вместе с домом.
 *   4. В доме совсем пусто: ни мебели, ни кровати, ни точек.
 *   5. Переночевать можно в трактире (в доме постели больше нет).
 *   6. Призрак усилен (100 HP, 14 урона, стойкость 3) и остался «обычным».
 *
 * Запуск: cd /workspace/village && node dev/r72_check.mjs [url]
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { LAUNCH } from './browser.mjs';
import { MONSTERS } from '../src/game/monsters.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const SITE = process.argv[2] || 'http://127.0.0.1:4205';
const SHOTS = path.join(ROOT, 'shots');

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
await page.waitForTimeout(1500);

/* ------------------------------------------------------------------
 *  1–3. Дом, тропа и всё, что стоит рядом
 * ------------------------------------------------------------------ */
console.log('=== Дом игрока ===');
const home = await page.evaluate(() => {
  const ctx = window.__dbg.ctx;
  const h = (ctx.homes || []).find((x) => x.i === 10);
  const door = (ctx.doors?.homes || [])[10];
  const board = ctx.boardInteract?.pos;
  const trail = (ctx.roadTrails || []).find((t) => t.id === 'homeCliff');
  const pts = trail ? trail.pts.map((p) => [p.x ?? p[0], p.z ?? p[1]]) : [];
  const trailEnd = pts.length ? pts[pts.length - 1] : null;
  // расстояние от дома до полотна дороги к скале (по отрезкам)
  const road = [[-5, -21], [-12, -28], [-20, -33]];
  const distToRoad = (x, z) => {
    let best = Infinity;
    for (let i = 0; i < road.length - 1; i++) {
      const [ax, az] = road[i], [bx, bz] = road[i + 1];
      const dx = bx - ax, dz = bz - az;
      const l2 = dx * dx + dz * dz;
      let t = l2 ? ((x - ax) * dx + (z - az) * dz) / l2 : 0;
      t = Math.max(0, Math.min(1, t));
      best = Math.min(best, Math.hypot(x - (ax + dx * t), z - (az + dz * t)));
    }
    return best;
  };
  // угол дома (ближайший к дороге) — в локальных осях дома
  const c = Math.cos(h.ry), s = Math.sin(h.ry);
  const corner = (lx, lz) => ({ x: h.x + lx * c + lz * s, z: h.z - lx * s + lz * c });
  const near = corner(h.w / 2, -h.d / 2);       // правый передний угол
  return {
    home: { x: h.x, z: h.z, ry: h.ry, w: h.w, d: h.d },
    door: door ? { x: +door.x.toFixed(2), z: +door.z.toFixed(2) } : null,
    board: board ? { x: +board.x.toFixed(2), z: +board.z.toFixed(2) } : null,
    trailEnd: trailEnd ? { x: +trailEnd[0].toFixed(2), z: +trailEnd[1].toFixed(2) } : null,
    homeRoadDist: +distToRoad(h.x, h.z).toFixed(2),
    cornerRoadDist: +distToRoad(near.x, near.z).toFixed(2),
    lamp: (ctx.propSpots || []).find((p) => p.name === 'фонарь'
      && Math.hypot(p.x - (door?.x || 0), p.z - (door?.z || 0)) < 6),
  };
});
console.log(JSON.stringify(home, null, 2));

ok('дом сдвинут от прежнего места (-8.9, -34.3)',
  Math.abs(home.home.x + 8.9) > 0.5 || Math.abs(home.home.z + 34.3) > 0.5,
  `теперь (${home.home.x}, ${home.home.z})`);
ok('сдвиг небольшой — полтора метра',
  Math.hypot(home.home.x + 8.9, home.home.z + 34.3) < 2.2,
  `сдвиг ${Math.hypot(home.home.x + 8.9, home.home.z + 34.3).toFixed(2)} м`);
ok('дом отодвинут от полотна дороги', home.homeRoadDist > 7,
  `до дороги ${home.homeRoadDist} м`);
ok('угол дома больше не упирается в обочину', home.cornerRoadDist > 2.2,
  `угол на ${home.cornerRoadDist} м от дороги`);
ok('тропа подходит к двери', home.door && home.trailEnd
  && Math.hypot(home.trailEnd.x - home.door.x, home.trailEnd.z - home.door.z) < 0.6,
  home.trailEnd ? `конец тропы (${home.trailEnd.x}, ${home.trailEnd.z}), дверь (${home.door?.x}, ${home.door?.z})` : 'нет тропы');
ok('табличка едет вместе с домом', home.board
  && Math.hypot(home.board.x - home.home.x, home.board.z - home.home.z) < 6,
  home.board ? `доска в ${Math.hypot(home.board.x - home.home.x, home.board.z - home.home.z).toFixed(1)} м от дома` : 'нет доски');
ok('фонарь у двери на месте', !!home.lamp);

// вид с фасада — дом и тропа
await page.evaluate(() => {
  const d = window.__dbg;
  const ctx = d.ctx;
  const h = (ctx.homes || []).find((x) => x.i === 10);
  const dir = { x: -0.5387, z: 0.8439 };
  ctx.player.teleport(h.x + dir.x * 11, h.z + dir.z * 11, Math.atan2(dir.x, dir.z));
  ctx.player.pitch = -0.02;
});
await page.waitForTimeout(700);
await page.screenshot({ path: path.join(SHOTS, 'r72-home-facade.png') });

/* ------------------------------------------------------------------
 *  4–5. В доме пусто, спать — в трактире
 * ------------------------------------------------------------------ */
console.log('\n=== Внутри дома ===');
const inside = await page.evaluate(() => {
  const d = window.__dbg;
  const ctx = d.ctx;
  d.setLocation('home10');
  const loc = ctx.systems.locations.homeLocs[10];
  const acts = (ctx.interactables || [])
    .filter((i) => (i.where || 'village') === 'home10')
    .map((i) => (i.labelFn ? i.labelFn() : i.label));
  const spots = loc.spots.map((s) => s[1]);
  return {
    bed: !!loc.bed,
    spots,
    acts,
    solids: loc.colliders.boxes.length,
  };
});
ok('в доме нет кровати', !inside.bed);
ok('в доме нет точек-подсказок', inside.spots.length === 0, inside.spots.join(', '));
ok('в доме только выход', inside.acts.length === 1 && inside.acts[0] === 'Выйти из дома',
  inside.acts.join(' · '));
await page.waitForTimeout(500);
await page.screenshot({ path: path.join(SHOTS, 'r72-home-inside.png') });

const tavernSleep = await page.evaluate(() => {
  const d = window.__dbg;
  const ctx = d.ctx;
  d.setLocation('tavern');
  const room = (ctx.systems.locations.tavernLoc.rooms || [])[0];
  const it = (ctx.interactables || []).find((i) => /^Переночевать в комнате/.test(i.label));
  if (!it) return { found: false };
  // ночевать можно только на втором этаже: встаём к кровати и ставим
  // игрока на настил (по лестнице он поднимается сам, а нам нужен результат)
  if (room) {
    ctx.player.teleport(room.bedX, room.bedZ);
    ctx.player.groundY = 4.2;              // высота настила второго этажа
  }
  const day0 = ctx.calendar.day;
  ctx.stats.hp = 1;
  it.act();
  return {
    found: true,
    label: it.label,
    healed: ctx.stats.hp > 1,
    dayUp: ctx.calendar.day !== day0,
    morning: ctx.env.current === 'morning' || ctx.env.target === 'morning',
  };
});
ok('переночевать можно в трактире', tavernSleep.found);
ok('сон лечит и сдвигает день',
  tavernSleep.healed && tavernSleep.dayUp && tavernSleep.morning,
  JSON.stringify(tavernSleep));

/* ------------------------------------------------------------------
 *  6. Призрак
 * ------------------------------------------------------------------ */
console.log('\n=== Призрак ===');
const ghost = MONSTERS.find((m) => m.id === 'ghost');
ok('призрак усилен: 100 HP, 14 урона, стойкость 3',
  ghost && ghost.hp === 100 && ghost.dmg === 14 && ghost.veil === 3,
  ghost ? `${ghost.hp} HP, ${ghost.dmg} урона, стойкость ${ghost.veil}` : 'нет');
ok('призрак остался «обычным»', ghost && ghost.tier === 'normal', ghost?.tier);
ok('вес призрака 20 — запись 100 зол.', ghost && ghost.exp === 20, String(ghost?.exp));

console.log('\nошибок в консоли:', errs.length);
for (const e of errs.slice(0, 5)) console.log('  ', e.slice(0, 200));

await browser.close();
console.log(bad || errs.length ? `\nошибок: ${bad + errs.length}` : '\nошибок: 0');
process.exit(bad || errs.length ? 1 : 0);
