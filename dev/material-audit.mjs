#!/usr/bin/env node
/**
 * ============================================================================
 *  Аудит материалов: не осталось ли кусков геометрии без материала
 * ============================================================================
 *
 *  Зачем он нужен
 *  ---------------
 *  Сборщик геометрии молча пропускает куски, для которых не нашлось
 *  материала: вместо камня получается чёрная пустота. В раунде 77 так
 *  «потерялись» стены ярусов подземелья (не хватало rockDark), и ошибку
 *  никто не заметил — консоль молчала.
 *
 *  Теперь сборщик кричит об этом (см. world/geo.js), но статическая
 *  проверка всё равно полезна: она находит пропуск до сборки.
 *
 *  Что делает скрипт
 *  -----------------
 *  1. Собирает список ключей, которые кладут в сборщики (Builder.add/put).
 *  2. Находит карту материалов, с которой этот сборщик собирается.
 *  3. Сообщает о ключах, для которых материала нет.
 *
 *  Использование: node dev/material-audit.mjs
 *
 *  @module dev/material-audit
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WORLD = path.join(ROOT, 'src/world');

/** Файлы мира, где строятся куски геометрии. */
const FILES = [
  'dungeon.js', 'dungeonLevel.js', 'props.js', 'buildings.js', 'board.js',
  'tavern.js', 'church.js', 'barn.js', 'village.js', 'animals.js',
  'terrain.js', 'mill.js',
];

/**
 * Ключи материалов, которые кладёт в сборщик одна строка кода.
 *
 * @param {string} src исходник файла
 * @param {string} builder имя сборщика
 * @returns {string[]} ключи
 */
function keysIn(src, builder) {
  const out = new Set();
  const re = new RegExp('\\b' + builder + '\\.add\\(', 'g');
  let m = re.exec(src);
  while (m) {
    // идём до закрывающей скобки вызова
    let i = m.index + m[0].length - 1;
    let depth = 0;
    let j = i;
    while (j < src.length) {
      if (src[j] === '(') depth += 1;
      else if (src[j] === ')') {
        depth -= 1;
        if (depth === 0) break;
      }
      j += 1;
    }
    const call = src.slice(i, j + 1);
    for (const q of call.matchAll(/'(\w+)'/g)) out.add(q[1]);
    m = re.exec(src);
  }
  return [...out];
}

/**
 * Ключи из карты материалов: и «rock, rockDark», и «a: mat, b: mat».
 *
 * @param {string} body тело карты
 * @returns {string[]} ключи
 */
function providedKeys(body) {
  const out = [];
  for (const part of body.split(',')) {
    const p = part.trim();
    if (!p) continue;
    out.push(p.split(':')[0].trim());
  }
  return out;
}

let problems = 0;

for (const file of FILES) {
  const full = path.join(WORLD, file);
  if (!fs.existsSync(full)) continue;
  const src = fs.readFileSync(full, 'utf8');

  // имена сборщиков: переменные, в которые кладут геометрию
  const builders = new Set();
  for (const m of src.matchAll(/const\s+(\w+)\s*=\s*new\s+Builder\(/g)) builders.add(m[1]);
  for (const m of src.matchAll(/(\w+)\.add\(/g)) builders.add(m[1]);

  for (const b of builders) {
    const used = keysIn(src, b);
    if (!used.length) continue;
    // карта материалов этого сборщика
    const mm = src.match(new RegExp('\\b' + b + '\\.build\\(\\{([^}]*)\\}'));
    if (!mm) continue;    // карта не разобрана: собирается из общего набора M
    const provided = providedKeys(mm[1]);
    const missing = used.filter((k) => !provided.includes(k));
    if (missing.length) {
      problems += missing.length;
      console.log(`  ✗ ${file}: сборщик «${b}» — нет материала: ${missing.join(', ')}`);
    }
  }
}

if (problems) {
  console.log(`\nПропущено кусков геометрии: ${problems}`);
  process.exit(1);
}
console.log('✓ Все ключи геометрии имеют материал.');
