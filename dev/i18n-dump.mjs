#!/usr/bin/env node
/**
 * ============================================================================
 *  ВЫГРУЗКА АНГЛИЙСКИХ ПЕРЕВОДОВ
 * ============================================================================
 *
 *  Печатает словарь парами «русский → английский», чтобы перевод можно
 *  было вычитать и править. Рядом кладётся тот же список в виде JSON —
 *  по нему изменения можно вносить прямо в `src/i18n/en*.js`.
 *
 *  Файлы:
 *    АНГЛИЙСКИЙ-ТЕКСТ-ИГРЫ.txt   — список для чтения и правки;
 *    docs/АНГЛИЙСКИЙ-ТЕКСТ.json   — тот же список структурой.
 *
 *  Запуск: cd /workspace/village && node dev/i18n-dump.mjs
 *
 *  @module dev/i18n-dump
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { EN } from '../src/i18n/en.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DOCS = path.join(ROOT, 'docs');
const OUT_TXT = path.join(ROOT, 'АНГЛИЙСКИЙ-ТЕКСТ-ИГРЫ.txt');
const OUT_JSON = path.join(DOCS, 'АНГЛИЙСКИЙ-ТЕКСТ.json');

/** Экранировать текст для вывода в файл. */
const esc = (s) => s.replace(/\n/g, '⏎').replace(/\r/g, '');

const entries = Object.entries(EN);

const lines = [];
lines.push('ШЁПОТ-ДОЛИНА — АНГЛИЙСКИЕ ПЕРЕВОДЫ');
lines.push('='.repeat(64));
lines.push('');
lines.push('Что это: все видимые игроку строки и их английский перевод.');
lines.push('Ключ словаря — русский текст. Правка перевода идёт в файлах');
lines.push('src/i18n/en-ui.js, en-items.js, en-bestiary.js, en-story.js.');
lines.push('');
lines.push('Подстановки вида ${имя} — живые значения, их трогать нельзя.');
lines.push(`Всего переводов: ${entries.length}`);
lines.push('');

for (const [ru, en] of entries) {
  lines.push(`"${esc(ru)}"`);
  lines.push(`  → "${esc(en)}"`);
  lines.push('');
}

fs.writeFileSync(OUT_TXT, lines.join('\n'), 'utf8');

fs.mkdirSync(DOCS, { recursive: true });
fs.writeFileSync(OUT_JSON, JSON.stringify({
  generated: new Date().toISOString(),
  total: entries.length,
  entries: entries.map(([ru, en]) => ({ ru, en })),
}, null, 2), 'utf8');

console.log('=== Выгрузка английских переводов ===');
console.log(`переводов: ${entries.length}`);
console.log(`\n✓ ${OUT_TXT}`);
console.log(`✓ ${OUT_JSON}`);
