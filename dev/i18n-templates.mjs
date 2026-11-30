#!/usr/bin/env node
/**
 * ============================================================================
 *  ПРОВЕРКА ШАБЛОНОВ ПЕРЕВОДА (строки с подстановками)
 * ============================================================================
 *
 *  В игре строка вида «Печать входа: в зале ещё врагов — {n}» собирается из
 *  двух кусков: текста и числа, подставленного через `.replace()`. Такие строки
 *  не попадают в словарь как готовые — перевод ищется по шаблону.
 *
 *  Скрипт проверяет, что шаблоны ловят и `${…}`, и `{n}`, что число
 *  подставляется на место, и что никакая русская строка не остаётся в
 *  английском виде.
 *
 *  Запуск: cd /workspace/village && node dev/i18n-templates.mjs
 *
 *  @module dev/i18n-templates
 */

class Stub {}
for (const name of ['Node', 'Element', 'HTMLElement', 'Text', 'Comment',
  'CharacterData', 'Document', 'DocumentFragment']) {
  if (!(name in globalThis)) globalThis[name] = Stub;
}
globalThis.NodeFilter = { SHOW_TEXT: 4 };
globalThis.window = globalThis;
globalThis.document = {
  documentElement: { setAttribute() {}, getAttribute() { return null; } },
  addEventListener() {},
  createElement() { return { setAttribute() {}, style: {} }; },
  createTextNode() { return {}; },
  createTreeWalker() { return { nextNode() { return null; } }; },
  body: { appendChild() {}, querySelectorAll() { return []; } },
};

const { t, setLang } = await import('../src/i18n.js');

setLang('en');

/** @type {{ru: string, want: string}[]} ожидаемые переводы */
const CASES = [
  { ru: 'Печать входа: в зале ещё врагов — 3', want: 'Entry seal: enemies still in the hall — 3' },
  { ru: 'Печать шахты: в зале ещё врагов — 7', want: 'Shaft seal: enemies still in the hall — 7' },
  { ru: 'Печать Врат: стражей на месте — 2', want: 'Gate seal: guards in place — 2' },
  { ru: 'Ярус 2: в зале осталось врагов — 4', want: 'Level 2: enemies remain in the hall — 4' },
  { ru: 'Печать держит путь: 5', want: 'The seal holds the way: 5' },
  { ru: 'Печать спуска (ярус 3)', want: 'Descent seal (level 3)' },
  { ru: 'Ярус 3: зачищен — проём вниз открыт', want: 'Level 3: cleared — the way down is open' },
  { ru: 'Печать не спадёт, пока в зале остаются враги: 2.', want: 'The seal will not fade while enemies remain in the hall: 2.' },
  { ru: 'Печать спуска не пускает дальше: в зале осталось врагов — 1.', want: 'The descent seal bars the way: enemies remain in the hall — 1.' },
  { ru: 'Печать шахты не пускает дальше: в кристальном зале осталось врагов — 2.', want: 'The shaft seal bars the way: enemies remain in the Crystal Hall — 2.' },
  { ru: 'Печать слабеет…', want: 'The seal is weakening…' },
  { ru: 'Печать шахты слабеет… ещё минута.', want: 'The shaft seal is weakening… one more minute.' },
];

/** строки, где перевод не должен оставлять русский текст */
const PLAIN = [
  'Печать входа',
  'Печать держит путь',
  'Печать шахты',
  'Печать Врат',
];

let fail = 0;

console.log('=== Проверка шаблонов перевода ===\n');
for (const c of CASES) {
  const got = t(c.ru);
  const ok = got === c.want;
  if (!ok) fail++;
  console.log(`${ok ? '✓' : '✗'} ${c.ru}`);
  if (!ok) console.log(`   ожидали: ${c.want}\n   получили: ${got}`);
}

console.log('');
for (const ru of PLAIN) {
  const got = t(ru);
  const ok = got !== ru && !/[Ѐ-ӿ]/.test(got);
  if (!ok) fail++;
  console.log(`${ok ? '✓' : '✗'} ${ru} → ${got}`);
}

console.log(`\n${fail === 0 ? '✓ все шаблоны сработали' : `✗ несовпадений: ${fail}`}`);
process.exit(fail === 0 ? 0 : 1);
