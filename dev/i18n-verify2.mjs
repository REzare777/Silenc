#!/usr/bin/env node
/**
 * ============================================================================
 *  ВТОРАЯ НЕЗАВИСИМАЯ СВЕРКА ПЕРЕВОДА + АУДИТ САМОГО СЛОВАРЯ
 * ============================================================================
 *
 *  Первая сверка (dev/i18n-verify.mjs) идёт через MyMemory — там дневной лимит
 *  бесплатных переводов. Этот скрипт работает через другое независимое
 *  семейство движков (Google Chrome-словарь), поэтому это настоящая вторая
 *  точка отсчёта, а не повтор той же проверки.
 *
 *  Что делает скрипт:
 *
 *  1. Машинная сверка. Каждая пара «русский → английский» переводится заново
 *     независимым движком. Расхождения делятся на сильные (смысл может быть
 *     другим — смотрим глазами) и мелкие (другой вариант формулировки).
 *
 *  2. Аудит наших переводов без чужого движка — по структуре строки:
 *     · остатки кириллицы в английском тексте;
 *     · потерянные или лишние подстановки `${…}` и `{n}`;
 *     · числа из оригинала, потерянные в переводе;
 *     · несовпадение регистра первой буквы;
 *     · незакрытые кавычки, двойные пробелы, хвостовые пробелы;
 *     · строки, которые остались русскими (ключ = значение).
 *
 *  Запуск: cd /workspace/village && node dev/i18n-verify2.mjs [отчёт]
 *
 *  @module dev/i18n-verify2
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = process.argv[2] || path.join(ROOT, '.testlogs', 'i18n-verify2.txt');
const CACHE = path.join(ROOT, '.testlogs', 'i18n-verify2-cache.json');

const BATCH_MAX = 16;        // строк в одном запросе
const URL_MAX = 1500;        // предел длины URL, символов
const PAUSE = 350;           // пауза между запросами, мс
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 '
  + '(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

/* ------------------------------- словарь -------------------------------- */

/**
 * Загрузить словарь из `src/i18n/en*.js`.
 *
 * @returns {Record<string, string>} словарь
 */
function loadDict() {
  const out = {};
  const dir = path.join(ROOT, 'src', 'i18n');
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

/* --------------------------- нормализация ------------------------------- */

/** Нормализация для сравнения: регистр, пунктуация, пробелы. */
function norm(s) {
  return String(s)
    .toLowerCase()
    .replace(/[«»"“”'‘’]/g, '')
    .replace(/[.,!?;:()—–\-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Значимые слова строки (длиннее двух букв). */
function words(s) {
  return norm(s).split(' ').filter((w) => w.length > 2);
}

/**
 * Похожесть двух английских формулировок: доля общих слов.
 *
 * @param {string} a первая строка
 * @param {string} b вторая строка
 * @returns {number} 0…1
 */
function similarity(a, b) {
  const wa = words(a);
  const wb = words(b);
  if (!wa.length && !wb.length) return 1;
  if (!wa.length || !wb.length) return 0;
  const setB = new Set(wb);
  const hit = wa.filter((w) => setB.has(w)).length;
  return hit / Math.max(wa.length, wb.length);
}

/* ---------------------------- машинная сверка ---------------------------- */

/** Маскировать подстановки, чтобы движок их не искажал. */
function mask(s) {
  return s.replace(/\$\{[^}]*\}/g, ' X ').replace(/\{n\}/g, ' 5 ');
}

/** Развернуть маску обратно — для вывода в отчёт. */
function unmask(s) {
  return s.replace(/\bX\b/g, '…').replace(/\b5\b/g, '…');
}

/**
 * Перевести пачку строк независимым движком.
 *
 * @param {string[]} lines строки
 * @returns {Promise<string[]>} переводы в том же порядке
 */
async function translateBatch(lines) {
  const url = 'https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=ru&tl=en&'
    + lines.map((l) => 'q=' + encodeURIComponent(l)).join('&');
  const req = await fetch(url, { headers: { 'User-Agent': UA } });
  const body = await req.text();
  if (!body.startsWith('[')) throw new Error(`непонятный ответ: ${body.slice(0, 80)}`);
  const data = JSON.parse(body);
  if (!Array.isArray(data)) throw new Error('ответ не массив');
  return data.map((x) => String(x || ''));
}

/* --------------------------- аудит переводов ---------------------------- */

/**
 * Структурные замечания к английским переводам.
 *
 * @param {string} ru русский оригинал
 * @param {string} en английский перевод
 * @returns {string[]} список замечаний
 */
function audit(ru, en) {
  const bad = [];
  const cyr = en.match(/[Ѐ-ӿ]+/g);
  if (cyr) bad.push(`осталась кириллица: ${[...new Set(cyr)].join(', ')}`);

  const phRu = (ru.match(/\$\{[^}]*\}|\{n\}/g) || []);
  const phEn = (en.match(/\$\{[^}]*\}|\{n\}/g) || []);
  if (phRu.length !== phEn.length) {
    bad.push(`подстановок ${phRu.length} → ${phEn.length}`);
  } else if (phRu.length) {
    const shapeRu = phRu.map((p) => (p === '{n}' ? 'n' : 'v')).join('');
    const shapeEn = phEn.map((p) => (p === '{n}' ? 'n' : 'v')).join('');
    if (shapeRu !== shapeEn) bad.push(`порядок подстановок разошёлся (${shapeRu} / ${shapeEn})`);
  }

  const numRu = (ru.match(/\d+/g) || []);
  const numEn = (en.match(/\d+/g) || []);
  for (const n of numRu) {
    if (!numEn.includes(n)) bad.push(`потеряно число ${n}`);
  }

  const ruFirst = ru.trim().match(/^\p{L}/u);
  const enFirst = en.trim().match(/^\p{L}/u);
  if (ruFirst && enFirst) {
    const up = (ch) => ch.toUpperCase() === ch && ch.toLowerCase() !== ch;
    if (up(ruFirst[0]) && !up(enFirst[0])) bad.push('регистр первой буквы');
  }

  if (/\s{2,}/.test(en)) bad.push('двойной пробел');
  if (en !== en.trim()) bad.push('пробелы по краям');
  if (ru.trim() === en.trim()) bad.push('строка осталась русской');

  const open = (en.match(/[«"]/g) || []).length;
  const close = (en.match(/[»"]/g) || []).length;
  if (open !== close) bad.push('непарные кавычки');

  return bad;
}

/* --------------------------------- ход ----------------------------------- */

const dict = loadDict();
const entries = Object.entries(dict);

console.log('=== Вторая независимая сверка + аудит ===\n');
console.log(`пар в словаре: ${entries.length}`);

/* аудит — по всем парам */
const auditIssues = [];
for (const [ru, en] of entries) {
  const bad = audit(ru, en);
  if (bad.length) auditIssues.push({ ru, en, bad });
}
console.log(`аудит: замечаний у ${auditIssues.length} строк`);

/* машинная сверка — только строки без переносов строк (движок их склеивает) */
const plain = entries.filter(([ru]) => !ru.includes('\n'));
const special = entries.filter(([ru]) => ru.includes('\n'));

/* кэш: не переспрашивать движок то, что уже отвечено */
let cache = {};
if (fs.existsSync(CACHE)) {
  try { cache = JSON.parse(fs.readFileSync(CACHE, 'utf8')); } catch { cache = {}; }
}

const diffs = [];
const same = [];
let done = 0;
let failed = 0;
let reused = 0;

for (let i = 0; i < plain.length; i += BATCH_MAX) {
  const chunk = plain.slice(i, i + BATCH_MAX);

  /* уже известные ответы — берём из кэша */
  const cached = chunk.map(([ru]) => cache[ru]);
  const todoIdx = [];
  cached.forEach((c, j) => { if (c === undefined) todoIdx.push(j); });

  const fresh = todoIdx.map((j) => mask(chunk[j][0]));
  if (fresh.length) {
    /* режем по длине URL, чтобы не упереться в лимит */
    let part = [];
    const parts = [];
    for (const s of fresh) {
      const cand = [...part, s];
      const urlLen = cand.reduce((n, x) => n + encodeURIComponent(x).length + 3, 0);
      if (cand.length > BATCH_MAX || urlLen > URL_MAX) {
        parts.push(part);
        part = [s];
      } else {
        part = cand;
      }
    }
    if (part.length) parts.push(part);

    let k = 0;
    for (const p of parts) {
      const origIdx = todoIdx.slice(k, k + p.length);
      k += p.length;
      try {
        const en = await translateBatch(p);
        origIdx.forEach((j, t) => {
          cache[chunk[j][0]] = en[t] || '';
        });
      } catch (e) {
        console.log(`  ! пачка ${i} не удалась: ${e.message}`);
        failed += p.length;
      }
      await new Promise((r) => setTimeout(r, PAUSE));
    }
  }

  chunk.forEach(([ru, mine]) => {
    const theirs = cache[ru];
    if (theirs === undefined) return;
    done += 1;
    const a = norm(mine);
    const b = norm(theirs);
    if (a === b) {
      same.push(ru);
    } else {
      diffs.push({ ru, mine, theirs, ratio: similarity(mine, theirs) });
    }
  });
  if (i % (BATCH_MAX * 10) === 0) {
    process.stdout.write(`  … ${done}/${plain.length}\n`);
  }
}

fs.mkdirSync(path.dirname(CACHE), { recursive: true });
fs.writeFileSync(CACHE, JSON.stringify(cache, null, 1), 'utf8');

const strong = diffs.filter((d) => d.ratio < 0.6);
const weak = diffs.filter((d) => d.ratio >= 0.6);

console.log(`\nмашинно проверено: ${done}`);
console.log(`совпало:           ${same.length}`);
console.log(`сильных:           ${strong.length}`);
console.log(`мелких:            ${weak.length}`);
console.log(`не удалось:        ${failed}`);

/* ------------------------------- отчёт ---------------------------------- */

const L = [];
L.push('ВТОРАЯ НЕЗАВИСИМАЯ СВЕРКА ПЕРЕВОДА (Google Chrome-словарь) + АУДИТ');
L.push('='.repeat(72));
L.push('');
L.push(`пар в словаре: ${entries.length}, машинно проверено: ${done}`);
L.push('');
L.push('--- АУДИТ НАШИХ ПЕРЕВОДОВ (замечания по структуре) ---');
L.push('');
if (!auditIssues.length) L.push('  замечаний нет.');
for (const a of auditIssues) {
  L.push(`РУ: ${a.ru.replace(/\n/g, ' ⏎ ')}`);
  L.push(`EN: ${a.en.replace(/\n/g, ' ⏎ ')}`);
  L.push(`  → ${a.bad.join('; ')}`);
  L.push('');
}
L.push('--- СИЛЬНЫЕ РАСХОЖДЕНИЯ (смысл может отличаться — смотреть глазами) ---');
L.push('');
for (const d of strong) {
  L.push(`РУ: ${d.ru}`);
  L.push(`МОЙ: ${d.mine}`);
  L.push(`ДВИЖОК: ${unmask(d.theirs)}`);
  L.push('');
}
L.push('--- МЕЛКИЕ РАСХОЖДЕНИЯ (другой вариант формулировки) ---');
L.push('');
for (const d of weak) {
  L.push(`РУ: ${d.ru}`);
  L.push(`МОЙ: ${d.mine}`);
  L.push(`ДВИЖОК: ${unmask(d.theirs)}`);
  L.push('');
}
L.push('--- СТРОКИ С ПЕРЕНОСОМ СТРОК (проверяются глазами) ---');
L.push('');
for (const [ru, en] of special) {
  L.push(`РУ: ${ru.replace(/\n/g, ' ⏎ ')}`);
  L.push(`EN: ${en.replace(/\n/g, ' ⏎ ')}`);
  L.push('');
}

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, L.join('\n'), 'utf8');
console.log(`\n✓ ${OUT}`);
