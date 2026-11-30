#!/usr/bin/env node
/**
 * ============================================================================
 *  ПРОВЕРКА ПОКРЫТИЯ АНГЛИЙСКОГО СЛОВАРЯ
 * ============================================================================
 *
 *  Собирает все видимые игроку строки (те же, что попадают в
 *  `ВЕСЬ-ТЕКСТ-ИГРЫ.txt`, но разрезанные по тегам HTML) и сверяет их
 *  со словарём `src/i18n/en.js`.
 *
 *  Что проверяется:
 *   · каждая строка из исходников есть в словаре (иначе в английском режиме
 *     игрок увидит русский текст);
 *   · в словаре нет пустых переводов;
 *   · в переводах не потерялись подстановки `${…}` — их количество должно
 *     совпадать с русским оригиналом;
 *   · лишние ключи (те, которых больше нет в коде) — только предупреждение.
 *
 *  Запуск: cd /workspace/village && node dev/i18n-check.mjs
 *  Код возврата: 0 — всё переведено, 1 — есть пробелы.
 *
 *  @module dev/i18n-check
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractLiterals, extractHtml, segments } from './i18n-extract.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'src');
const SKIP_DIR = path.join(SRC, 'i18n');

/**
 * Все файлы исходников, кроме папки словаря.
 *
 * @param {string} dir папка
 * @param {string[]} [acc] накопитель
 * @returns {string[]} пути
 */
function walk(dir, acc = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const p = path.join(dir, e.name);
    if (p === SKIP_DIR) continue;
    if (e.isDirectory()) walk(p, acc);
    else if (e.name.endsWith('.js')) acc.push(p);
  }
  return acc;
}

/** Подстановки `${…}` в строке. */
function placeholders(s) {
  return (s.match(/\$\{[^}]*\}/g) || []);
}

/**
 * Загрузить словарь из `src/i18n/en.js`.
 *
 * @returns {Record<string, string>} словарь
 */
function loadDict() {
  const out = {};
  const dir = path.join(SRC, 'i18n');
  if (!fs.existsSync(dir)) return out;
  for (const f of fs.readdirSync(dir).filter((n) => /^en.*\.js$/.test(n)).sort()) {
    const src = fs.readFileSync(path.join(dir, f), 'utf8');
    const re = /^\s*(['"`])((?:\\.|(?!\1)[^\\])*)\1\s*:\s*(['"`])((?:\\.|(?!\3)[^\\])*)\3\s*,?\s*$/gm;
    let m;
    while ((m = re.exec(src))) {
      const key = m[2].replace(/\\(['"`\\])/g, '$1').replace(/\\n/g, '\n');
      const val = m[4].replace(/\\(['"`\\])/g, '$1').replace(/\\n/g, '\n');
      out[key] = val;
    }
  }
  return out;
}

/* ---------------------------------- сбор ---------------------------------- */

/** Ключ → где встречается. */
const source = new Map();
for (const file of walk(SRC)) {
  const rel = path.relative(ROOT, file);
  for (const l of extractLiterals(fs.readFileSync(file, 'utf8'))) {
    for (const seg of segments(l.text)) {
      if (!source.has(seg)) source.set(seg, []);
      source.get(seg).push(`${rel}:${l.line}`);
    }
  }
}
{
  const rel = 'index.html';
  for (const l of extractHtml(fs.readFileSync(path.join(ROOT, rel), 'utf8'))) {
    for (const seg of segments(l.text)) {
      if (!source.has(seg)) source.set(seg, []);
      source.get(seg).push(`${rel}:${l.line}`);
    }
  }
}

const dict = loadDict();
const missing = [];
const empty = [];
const broken = [];

for (const [text, where] of source) {
  if (!(text in dict)) {
    missing.push({ text, where });
    continue;
  }
  const tr = dict[text];
  if (!tr || !tr.trim()) {
    empty.push({ text, where });
    continue;
  }
  const a = placeholders(text);
  const b = placeholders(tr);
  if (a.length !== b.length) {
    broken.push({ text, tr, where, why: `подстановок ${a.length} → ${b.length}` });
  }
}

const ghosts = Object.keys(dict).filter((k) => !source.has(k));

console.log('=== Проверка английского словаря ===\n');
console.log(`строк в игре:         ${source.size}`);
console.log(`ключей в словаре:     ${Object.keys(dict).length}`);
console.log(`переведено:           ${source.size - missing.length - empty.length}`);
console.log(`не переведено:        ${missing.length}`);
console.log(`пустых переводов:     ${empty.length}`);
console.log(`сломанных подстановок: ${broken.length}`);
console.log(`лишних ключей:        ${ghosts.length}`);

if (missing.length) {
  console.log('\n--- НЕ ПЕРЕВЕДЕНО ---');
  for (const m of missing) console.log(`  ${m.where[0]}  "${m.text}"`);
}
if (empty.length) {
  console.log('\n--- ПУСТЫЕ ПЕРЕВОДЫ ---');
  for (const m of empty) console.log(`  ${m.where[0]}  "${m.text}"`);
}
if (broken.length) {
  console.log('\n--- СЛОМАННЫЕ ПОДСТАНОВКИ ---');
  for (const m of broken) console.log(`  ${m.where[0]}  "${m.text}" → "${m.tr}"  (${m.why})`);
}
if (ghosts.length) {
  console.log('\n--- ЛИШНИЕ КЛЮЧИ (нет в коде) ---');
  for (const g of ghosts.slice(0, 40)) console.log(`  "${g}"`);
  if (ghosts.length > 40) console.log(`  … ещё ${ghosts.length - 40}`);
}

const bad = missing.length + empty.length + broken.length;
console.log(`\n${bad === 0 ? '✓ словарь полный' : `✗ пробелов: ${bad}`}`);
process.exit(bad === 0 ? 0 : 1);
