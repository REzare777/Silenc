#!/usr/bin/env node
/**
 * ============================================================================
 *  СВЕРКА ПЕРЕВОДА С НЕЗАВИСИСИМЫМ ДВИЖКОМ
 * ============================================================================
 *
 *  Берёт все пары «русский → английский» из словаря и просит независимый
 *  машинный переводчик (MyMemory) перевести русский текст ещё раз. Расхождения
 *  выписываются в отчёт: их нужно просмотреть глазами — движок не знает
 *  игрового контекста, а переводчик знает.
 *
 *  Что считается расхождением:
 *   · разные слова (после нормализации регистра и пунктуации);
 *   · разное количество смысловых слов;
 *  Мелкие различия вроде «Fire flash» против «Flash of fire» — это не
 *  ошибка, а другой вариант; их тоже показываем, но помечаем отдельно.
 *
 *  Запуск: cd /workspace/village && node dev/i18n-verify.mjs [отчёт]
 *
 *  @module dev/i18n-verify
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { EN } from '../src/i18n/en.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = process.argv[2] || path.join(ROOT, '.testlogs', 'i18n-verify.txt');

const BATCH = 12;          // строк в одном запросе
const PAUSE = 1200;        // пауза между запросами, мс

/** Нормализация для сравнения: регистр, пунктуация, лишние пробелы. */
function norm(s) {
  return String(s)
    .toLowerCase()
    .replace(/[«»"“”'’]/g, '')
    .replace(/[.,!?;:]—–-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Значимые слова — по ним судим о совпадении смысла. */
function words(s) {
  return norm(s).split(' ').filter((w) => w.length > 2);
}

/**
 * Перевести пачку строк независимым движком.
 *
 * @param {string[]} lines строки для перевода
 * @returns {Promise<string[]>} переводы в том же порядке
 */
async function translateBatch(lines) {
  const url = 'https://api.mymemory.translated.net/get?q='
    + encodeURIComponent(lines.join('\n')) + '&langpair=ru|en';
  const req = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
  const data = await req.json();
  if (data.responseStatus !== 200 || data.quotaFinished) {
    throw new Error(data.responseDetails || `статус ${data.responseStatus}`);
  }
  const text = data.responseData.translatedText;
  const out = text.split('\n');
  if (out.length !== lines.length) {
    // движок склеил или разбил строки — выравниваем по максимуму
    while (out.length < lines.length) out.push('');
    return out.slice(0, lines.length);
  }
  return out;
}

const entries = Object.entries(EN);
/* строки с подстановками машинный переводчик портит — их проверяем отдельно */
const plain = entries.filter(([ru]) => !ru.includes('${') && !ru.includes('\n'));
const special = entries.filter(([ru]) => ru.includes('${') || ru.includes('\n'));

console.log('=== Сверка перевода с независимым движком ===\n');
console.log(`пар всего:        ${entries.length}`);
console.log(`обычных строк:    ${plain.length}`);
console.log(`с подстановками:  ${special.length}`);

const diffs = [];
const same = [];
let done = 0;
let failed = 0;

for (let i = 0; i < plain.length; i += BATCH) {
  const chunk = plain.slice(i, i + BATCH);
  const ru = chunk.map(([k]) => k);
  try {
    const en = await translateBatch(ru);
    for (let j = 0; j < chunk.length; j++) {
      const [key, mine] = chunk[j];
      const theirs = (en[j] || '').trim();
      const a = norm(mine);
      const b = norm(theirs);
      if (a === b) {
        same.push(key);
      } else {
        const wa = words(mine);
        const wb = words(theirs);
        const overlap = wa.filter((w) => wb.includes(w)).length;
        const ratio = wa.length ? overlap / wa.length : 0;
        diffs.push({ ru: key, mine, theirs, ratio });
      }
    }
  } catch (e) {
    failed += chunk.length;
    console.log(`  ! запрос ${i} не удался: ${e.message}`);
  }
  done += chunk.length;
  if (i + BATCH < plain.length) await new Promise((r) => setTimeout(r, PAUSE));
}

console.log(`проверено:         ${done - failed}`);
console.log(`совпало:           ${same.length}`);
console.log(`расхождений:       ${diffs.length}`);
console.log(`не удалось:        ${failed}`);

/* разделили: сильные расхождения и мелкие различия формулировки */
const strong = diffs.filter((d) => d.ratio < 0.6);
const weak = diffs.filter((d) => d.ratio >= 0.6);

console.log(`\nсильных расхождений: ${strong.length}`);
console.log(`мелких различий:     ${weak.length}`);

const lines = [];
lines.push('СВЕРКА ПЕРЕВОДА С НЕЗАВИСИСИМЫМ ДВИЖКОМ (MyMemory)');
lines.push('='.repeat(70));
lines.push('');
lines.push(`проверено строк: ${done - failed}, совпало: ${same.length}, расхождений: ${diffs.length}`);
lines.push('');
lines.push('--- СИЛЬНЫЕ РАСХОЖДЕНИЯ (смысл может отличаться) ---');
lines.push('');
for (const d of strong) {
  lines.push(`РУ: ${d.ru}`);
  lines.push(`МОЙ: ${d.mine}`);
  lines.push(`ДВИЖОК: ${d.theirs}`);
  lines.push('');
}
lines.push('--- МЕЛКИЕ РАЗЛИЧИЯ (другой вариант формулировки) ---');
lines.push('');
for (const d of weak) {
  lines.push(`РУ: ${d.ru}`);
  lines.push(`МОЙ: ${d.mine}`);
  lines.push(`ДВИЖОК: ${d.theirs}`);
  lines.push('');
}
lines.push('--- СТРОКИ С ПОДСТАНОВКАМИ (проверить вручную) ---');
lines.push('');
for (const [ru, en] of special) {
  lines.push(`РУ: ${ru.replace(/\n/g, ' ⏎ ')}`);
  lines.push(`МОЙ: ${en.replace(/\n/g, ' ⏎ ')}`);
  lines.push('');
}

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, lines.join('\n'), 'utf8');
console.log(`\n✓ ${OUT}`);
