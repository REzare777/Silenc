#!/usr/bin/env node
/**
 * ============================================================================
 *  РАУНД 80: «просевший» дом, единый масштаб текстур, декор построек
 * ============================================================================
 *
 * Проверяем то, что просил игрок:
 *   1. дом не «проседает»: настил вровень с полом, под ним нет щели,
 *      в проёме двери нет дыры, фахверк стоит от цоколя, а не в земле;
 *   2. масштаб текстур у всех построек один (из общей таблицы);
 *   3. у построек есть декор: цокольная доска и фриз с дентилами;
 *   4. волокна дерева идут вдоль бруса, а не поперёк.
 *
 *  Запуск: cd /workspace/village && node dev/r80_decor.mjs
 *  Нужен сервер: python3 dev/serve.py (порт 4205) и сборка npm run build:test.
 *
 *  @module dev/r80-decor
 */

import fs from 'node:fs';
import { withGame, report } from './tester_lib.mjs';
import { HOUSE_BASE, houseBase } from '../src/world/housebase.js';
import { TEX_SCALE } from '../src/world/textures.js';

const R = [];

/**
 * Записать результат проверки и сразу напечатать его.
 *
 * @param {string} name что проверяем
 * @param {boolean} ok прошло ли
 * @param {string} [detail] подробности
 */
function check(name, ok, detail) {
  R.push({ name, ok });
  console.log((ok ? '  \u2713 ' : '  \u2717 ') + name + (detail ? ' \u2014 ' + detail : ''));
}

console.log('=== Раунд 80: основание дома, масштаб текстур, декор ===\n');

/* ---------------- 1. основание дома (без браузера) ---------------- */
console.log('-- основание дома --');
const B = houseBase();
check('настил крыльца вровень с полом дома',
  Math.abs(B.deckTop - B.floorY) < 1e-6, 'настил ' + B.deckTop + ', пол ' + B.floorY);
check('под настилом нет щели (цоколь входит в настил)',
  B.plinthOverlap > 0 && B.plinthOverlap < 0.05, 'нахлёст ' + B.plinthOverlap.toFixed(3) + ' м');
check('ступень одна и удобная (12–20 см)',
  B.stepRise > 0.12 && B.stepRise < 0.2, 'перепад ' + B.stepRise.toFixed(2) + ' м');
check('порог вровень с полом',
  Math.abs(B.thresholdTop - B.floorY) < 1e-6, 'порог ' + B.thresholdTop);
check('пол в проёме двери закрывает всю толщину стены',
  B.doorwayDepth >= HOUSE_BASE.wallT, 'глубина ' + B.doorwayDepth + ' м, стена ' + HOUSE_BASE.wallT + ' м');

/* ---------------- 2. единый масштаб текстур ---------------- */
console.log('\n-- единый масштаб текстур --');
const builders = [
  'src/world/buildings.js', 'src/world/barn.js', 'src/world/tavern.js',
  'src/world/homes.js', 'src/world/church.js', 'src/game/village.js',
];
const TABLE_MATS = ['plaster', 'plasterWarm', 'plasterGrey', 'tavernWall',
  'timber', 'timberLight', 'timberH', 'plank', 'stone', 'stoneDark',
  'thatch', 'tile', 'tileSlate'];
let leftovers = [];
for (const f of builders) {
  const src = fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
  const re = /B\.put\(\s*'([A-Za-z]+)'/g;
  let m;
  while ((m = re.exec(src))) {
    const mat = m[1];
    if (!TABLE_MATS.includes(mat)) continue;
    let i = src.indexOf('(', m.index), depth = 0, j = i;
    while (j < src.length) {
      if (src[j] === '(') depth++;
      else if (src[j] === ')') { depth--; if (!depth) break; }
      j++;
    }
    const args = src.slice(i + 1, j).split(',');
    if (args.length >= 8 && /^\s*-?\d+(\.\d+)?\s*$/.test(args[7])) {
      leftovers.push(f + ' → ' + mat + ' (' + args[7].trim() + ')');
    }
  }
}
check('в постройках не осталось «своих» чисел вместо таблицы',
  leftovers.length === 0, leftovers.length ? leftovers.slice(0, 4).join('; ') : 'все масштабы из TEX_SCALE');
check('в таблице есть масштаб для каждого основного материала',
  TABLE_MATS.every((k) => (k === 'timberH' || TEX_SCALE[k] !== undefined)),
  Object.keys(TEX_SCALE).join(', '));

/* ---------------- 3. декор построек в сцене ---------------- */
console.log('\n-- декор построек --');
await withGame({}, async (page, errors) => {
  const info = await page.evaluate(() => {
    const D = window.__dbg;
    const out = { decor: [], friezeVerts: 0, woodX: 0, woodY: 0, houseW: 0 };
    D.scene.traverse((o) => {
      if (o.userData && o.userData.decor) {
        out.decor.push(Object.assign({ name: o.name }, o.userData.decor));
      }
    });
    // фриз дома игрока: бруски бруса выше стены и снаружи от неё
    let home = null;
    const door = D.ctx.doors.homes[11];
    D.scene.traverse((o) => {
      if (o.name !== 'cottage') return;
      const dd = Math.hypot(o.position.x - door.x, o.position.z - door.z);
      if (!home || dd < home.dd) home = { dd, o };
    });
    if (home) {
      const dec = home.o.userData.decor || {};
      out.houseW = dec.w || 0;
      const y0 = (dec.friezeY || 0) - 0.3, y1 = (dec.friezeY || 0) + 0.4;
      const half = (dec.w || 6) / 2 + 0.02;
      home.o.traverse((m) => {
        if (!m.isMesh || !m.material || m.material.name !== 'timber') return;
        const pos = m.geometry.attributes.position;
        for (let i = 0; i < pos.count; i++) {
          const y = pos.getY(i), x = pos.getX(i);
          if (y >= y0 && y <= y1 && Math.abs(x) > half) out.friezeVerts++;
        }
      });
    }
    // направление волокон: «шум» поперёк и вдоль полотна
    const img = D.ctx.M.timber.map.image;
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    const g = c.getContext('2d');
    g.drawImage(img, 0, 0);
    const px = g.getImageData(0, 0, c.width, c.height).data;
    const lum = (x, y) => {
      const i = (y * c.width + x) * 4;
      return px[i] * 0.3 + px[i + 1] * 0.6 + px[i + 2] * 0.1;
    };
    let sx = 0, sy = 0, n = 0;
    for (let y = 2; y < c.height - 2; y += 2) {
      for (let x = 2; x < c.width - 2; x += 2) {
        sx += Math.abs(lum(x + 1, y) - lum(x, y));
        sy += Math.abs(lum(x, y + 1) - lum(x, y));
        n++;
      }
    }
    out.woodX = +(sx / n).toFixed(3);
    out.woodY = +(sy / n).toFixed(3);
    return out;
  });

  const cottages = info.decor.filter((d) => d.kind === 'cottage');
  check('у всех 12 домов есть декор', cottages.length === 12, 'домов с декором: ' + cottages.length);
  check('у каждого дома есть цокольная доска и фриз',
    cottages.every((d) => d.baseY > 0 && d.friezeY > 0 && d.friezeY < d.wallTop - 0.1),
    'фриз на ' + (cottages[0] ? cottages[0].friezeY : '?') + ', верх стены ' + (cottages[0] ? cottages[0].wallTop : '?'));
  check('фриз у всех домов на одном уровне от стены',
    cottages.every((d) => Math.abs((d.wallTop - d.friezeY) - (cottages[0].wallTop - cottages[0].friezeY)) < 1e-6),
    'отступ ' + (cottages[0] ? (cottages[0].wallTop - cottages[0].friezeY).toFixed(2) : '?') + ' м');
  check('у всех домов одинаковый цоколь',
    cottages.every((d) => Math.abs((d.baseY - d.floorY) - 0.085) < 1e-6),
    'цокольная доска на ' + (cottages[0] ? cottages[0].baseY : '?') + ', пол ' + (cottages[0] ? cottages[0].floorY : '?'));
  check('фахверк дома стоит от пола, а не уходит в землю',
    cottages.every((d) => d.frameY0 === d.floorY),
    'низ каркаса ' + (cottages[0] ? cottages[0].frameY0 : '?') + ', пол ' + (cottages[0] ? cottages[0].floorY : '?'));
  const tav = info.decor.find((d) => d.kind === 'tavern');
  check('фахверк трактира тоже от пола', !!tav && tav.frameY0 === tav.floorY,
    tav ? 'низ каркаса ' + tav.frameY0 : 'трактир не найден');
  check('у трактира, амбара, кузницы и колодца есть свой декор',
    ['tavern', 'barn', 'blacksmith', 'well'].every((k) => info.decor.some((d) => d.kind === k)),
    info.decor.map((d) => d.kind).join(', '));
  check('фриз с дентилами есть в геометрии дома',
    info.friezeVerts > 20, 'брусков фриза: ' + info.friezeVerts);
  check('волокна дерева идут вдоль полотна (брус не полосатый)',
    info.woodX > info.woodY * 1.3,
    'шум поперёк ' + info.woodX + ', вдоль ' + info.woodY);

  const bad = errors.filter((e) => !/THREE.Clock/.test(e));
  check('в игре нет ошибок', bad.length === 0, bad.slice(0, 3).join(' | ') || 'чисто');
});

const failed = R.filter((r) => !r.ok);
console.log('\n=== Итог: ' + (R.length - failed.length) + '/' + R.length + ' ===');
if (failed.length) {
  console.log('Провалено:');
  for (const f of failed) console.log('  \u2717 ' + f.name);
  process.exitCode = 1;
}

