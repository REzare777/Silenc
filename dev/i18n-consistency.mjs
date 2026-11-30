#!/usr/bin/env node
/**
 * ============================================================================
 *  ПРОВЕРКА ЕДИНООБРАЗИЯ ТЕРМИНОВ
 * ============================================================================
 *
 *  Смысл: если русское слово в одном месте переведено одним словом, а в
 *  другом — другим, игрок это заметит. Например, «стая» = pack, а рядом
 *  «flock», или «Зал Врат» = Gate Hall, а в описании — Gate Chamber.
 *
 *  Как ищет:
 *   1. Собирает термины — короткие ключи словаря (до трёх слов):
 *      «Хлеб», «Эль», «Зал Врат», «Входная падь».
 *   2. Для каждой длинной строки ищет термины, которые в русском варианте
 *      встречаются как отдельные слова.
 *   3. Проверяет, что в английском варианте на месте термина стоит то же
 *      самое слово (с учётом падежей и порядка слов — по главному слову).
 *
 *  Запуск: cd /workspace/village && node dev/i18n-consistency.mjs
 *
 *  @module dev/i18n-consistency
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { EN } from '../src/i18n/en.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, '.testlogs', 'i18n-consistency.txt');

/** Слова, которые переводятся одинаково и смысловой нагрузки не несут. */
const STOP = new Set([
  'и', 'в', 'на', 'с', 'не', 'но', 'а', 'к', 'у', 'о', 'из', 'по', 'за', 'то', 'что',
  'это', 'как', 'вы', 'он', 'она', 'они', 'так', 'же', 'бы', 'ли', 'до', 'для', 'их',
  'the', 'a', 'an', 'of', 'to', 'in', 'and', 'is', 'it', 'you', 'your', 'with',
  'for', 'on', 'at', 'or', 'but', 'not', 'be', 'are', 'was', 'were', 'that', 'this',
  'they', 'them', 'his', 'her', 'its', 'their', 'from', 'as', 'by', 'so', 'if', 'no',
]);

/** Разбить на слова. */
function words(s) {
  return String(s).split(/\s+/).filter(Boolean);
}

/** Нормализовать слово. */
function norm(w) {
  return w.toLowerCase().replace(/[.,!?;:"«»()[\]…]/g, '').replace(/[’']/g, "'");
}

/** Слово «по-русски» (кириллица). */
const isCyr = (w) => /[а-яё]/i.test(w);

/** Похоже ли слово на слово (учёт падежей: убираем окончание). */
function sameStem(a, b) {
  if (!a || !b) return false;
  if (a === b) return true;
  const cut = (w) => (w.length > 4 ? w.slice(0, w.length - 2) : w);
  return cut(a) === cut(b);
}

/* ------------------------------- термины -------------------------------- */

const terms = [];
for (const [ru, en] of Object.entries(EN)) {
  if (ru.includes('${') || en.includes('${')) continue;
  const rw = words(ru);
  if (rw.length > 3) continue;
  if (!rw.some(isCyr)) continue;
  if (rw.every((w) => STOP.has(norm(w)))) continue;   // сплошь служебные слова
  // главное слово термина: последнее слово русского и его перевод
  const ruHead = norm(rw[rw.length - 1]);
  const ew = words(en);
  if (!ew.length) continue;
  const enHead = norm(ew[ew.length - 1]);
  terms.push({ ru, en, ruHead, enHead, rw, ew, len: rw.length });
}

/* ------------------------- поиск терминов в строках ----------------------- */

const conflicts = [];
let checked = 0;

for (const [ru, en] of Object.entries(EN)) {
  if (ru.includes('${') || en.includes('${')) continue;
  const rw = words(ru);
  if (rw.length <= 3) continue;          // сами термины пропускаем
  const enLow = ' ' + norm(en) + ' ';
  for (const t of terms) {
    // термин встречается в русском варианте как отдельные слова
    // (границы — через lookaround: \b в JS не работает с кириллицей)
    const ruLow = ru.toLowerCase();
    const found = t.rw.every((w) => {
      const esc = w.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return new RegExp(`(?<![\\p{L}\\p{N}])${esc}(?![\\p{L}\\p{N}])`, 'u').test(ruLow);
    });
    if (!found) continue;
    checked++;
    // ищем перевод термина в английском варианте
    const enWords = t.ew.map(norm).filter((w) => w);   // без отсева служебных
    const longWords = words(en).map(norm);
    const enFound = enWords.some((w) => longWords.some((x) => sameStem(w, x)));
    if (!enFound) {
      conflicts.push({ ru, en, term: t.ru, termEn: t.en });
    }
  }
}

console.log('=== Единообразие терминов ===\n');
console.log(`терминов в словаре:   ${terms.length}`);
console.log(`проверок термин×строка: ${checked}`);
console.log(`расхождений:           ${conflicts.length}`);

const lines = [];
lines.push('ТЕРМИНЫ, КОТОРЫЕ В ДЛИННЫХ СТРОКАХ ПЕРЕВЕДЕНЫ ИНАЧЕ');
lines.push('='.repeat(70));
lines.push('');
for (const c of conflicts) {
  lines.push(`термин: ${c.term}  →  ${c.termEn}`);
  lines.push(`  РУ: ${c.ru}`);
  lines.push(`  МОЙ: ${c.en}`);
  lines.push('');
}

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, lines.join('\n'), 'utf8');
console.log(`\n✓ ${OUT}`);

for (const c of conflicts.slice(0, 30)) {
  console.log(`  «${c.term}» (${c.termEn}) — в строке: ${c.ru.slice(0, 70)}`);
}
