#!/usr/bin/env node
/**
 * ============================================================================
 *  ЛОКАЛЬНЫЕ ШРИФТЫ
 * ============================================================================
 *
 *  Игра грузила шрифты с Google Fonts. Для релиза это плохо: без интернета
 *  текст выпадает в запасный шрифт, а в ЕС подгрузка с Google — известный
 *  повод для претензий по GDPR.
 *
 *  Скрипт скачивает те же файлы (Cormorant Garamond + Inter, латиница и
 *  кириллица) в public/fonts/ и печатает готовые @font-face — их нужно
 *  вставить в index.html вместо ссылок на Google.
 *
 *  Запуск: cd /workspace/village && node scripts/fetch-fonts.mjs
 *
 *  @module scripts/fetch-fonts
 */

import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const OUT = path.join(ROOT, 'public', 'fonts');
const URL_CSS = 'https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@500;600&family=Inter:wght@300;400;500&display=swap';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36';

/** Подмножества, которые нужны игре: латиница и кириллица. */
const KEEP = new Set(['latin', 'cyrillic']);

/** Скачать файл. */
async function get(url, bin = false) {
  const res = await fetch(url, { headers: { 'User-Agent': UA } });
  if (!res.ok) throw new Error(url + ' -> ' + res.status);
  return bin ? Buffer.from(await res.arrayBuffer()) : res.text();
}

const css = await get(URL_CSS);
const blocks = [];
const re = /\/\* ([^*]+) \*\/\s*@font-face \{([^}]+)\}/g;
let m;
while ((m = re.exec(css))) {
  const subset = m[1].trim();
  const body = m[2];
  const family = /font-family:\s*'([^']+)'/.exec(body)[1];
  const weight = /font-weight:\s*(\d+)/.exec(body)[1];
  const src = /url\((https:[^)]+)\)/.exec(body)[1];
  const range = /unicode-range:\s*([^;]+);/.exec(body)[1].trim();
  blocks.push({ subset, family, weight, src, range });
}

fs.mkdirSync(OUT, { recursive: true });
const seen = new Map();
const out = [];
for (const b of blocks) {
  if (!KEEP.has(b.subset)) continue;
  let name = seen.get(b.src);
  if (!name) {
    const file = b.family.toLowerCase().replace(/[^a-z]+/g, '-') + '-' + b.weight + '-' + b.subset + '.woff2';
    const data = await get(b.src, true);
    fs.writeFileSync(path.join(OUT, file), data);
    name = file;
    seen.set(b.src, file);
    console.log('скачан', file, (data.length / 1024).toFixed(1) + ' КБ');
  }
  out.push({ ...b, file: name });
}

// склеиваем одинаковые начертания: у Cormorant один файл на оба веса
const byKey = new Map();
for (const b of out) {
  const key = b.family + '|' + b.subset + '|' + b.file;
  if (!byKey.has(key)) byKey.set(key, []);
  byKey.get(key).push(b);
}

const lines = [];
for (const [, list] of byKey) {
  const first = list[0];
  const weights = list.map((x) => x.weight).join(' ');
  lines.push('/* ' + first.family + ' ' + weights + ' — ' + first.subset + ' */');
  lines.push('@font-face {');
  lines.push("  font-family: '" + first.family + "';");
  lines.push('  font-style: normal;');
  lines.push('  font-weight: ' + weights + ';');
  lines.push('  font-display: swap;');
  lines.push("  src: url('./fonts/" + first.file + "') format('woff2');");
  lines.push('  unicode-range: ' + first.range + ';');
  lines.push('}');
  lines.push('');
}
fs.writeFileSync(path.join(OUT, 'fonts.css'), lines.join('\n'), 'utf8');
console.log('готово:', lines.length, 'строк @font-face');
