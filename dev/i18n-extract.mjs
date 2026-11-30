#!/usr/bin/env node
/**
 * ============================================================================
 *  ИЗВЛЕЧЕНИЕ ВИДИМОГО ТЕКСТА ИГРЫ
 * ============================================================================
 *
 *  Собирает те строки, которые игрок действительно видит, — в том числе
 *  куски внутри HTML-шаблонов вида:
 *
 *      r.innerHTML = 'Награда: <b></b>';
 *
 *  Здесь игрок видит только «Награда:», а `<b></b>` — разметка. Поэтому
 *  текст режется по тегам, и в словарь попадают только видимые куски.
 *
 *  Ключ словаря — обрезанный кусок текста. Подстановки `${…}` сохраняются:
 *  по ним потом собирается шаблон, который ловит и «Слот 3», и «Слот 7».
 *
 *  @module dev/i18n-extract
 */

/** Есть ли кириллица. */
export const CYR = /[А-Яа-яЁё]/;

/**
 * Похоже ли это на шейдерный код, а не на текст для игрока.
 * В шейдерах кириллица встречается только в комментариях.
 *
 * @param {string} s строка
 * @returns {boolean} true — это код шейдера
 */
export function isShader(s) {
  return /gl_FragColor|void\s+main\s*\(|uniform\s+\w+\s+\w+;|varying\s+\w+\s+\w+;/.test(s);
}

/**
 * Видимые куски текста из строкового литерала.
 *
 * Куски режутся по тегам, а многострочные — ещё и по строкам: в интерфейсе
 * текст элемента часто занимает несколько строк разметки, а в браузере это
 * один текстовый узел. Игра переводит такие узлы построчно, поэтому и ключи
 * словаря должны быть построчными.
 *
 * Исключение — куски с подстановками `${…}`: их нельзя резать, иначе
 * шаблон перестанет собираться (например «День ${d}, ${s}»).
 *
 * @param {string} s литерал из кода
 * @returns {string[]} видимые куски без разметки
 */
export function segments(s) {
  if (typeof s !== 'string' || !s) return [];
  if (isShader(s)) return [];
  const parts = s.split(/<[^>]*>/);
  const out = [];
  for (const p of parts) {
    // сущности вида &nbsp; и прочие — не переводим
    if (/^&/.test(p.trim())) continue;
    if (p.includes('${')) {
      const v = p.trim();
      if (v && CYR.test(v)) out.push(v);
      continue;
    }
    for (const ln of p.split('\n')) {
      const v = ln.trim();
      if (v && CYR.test(v)) out.push(v);
    }
  }
  return out;
}

/**
 * Разобрать файл на строковые литералы, пропуская комментарии.
 *
 * @param {string} src содержимое файла
 * @returns {{line: number, text: string, kind: string}[]} найденные литералы
 */
export function extractLiterals(src) {
  const out = [];
  let line = 1;
  let i = 0;
  const n = src.length;
  while (i < n) {
    const c = src[i];
    const d = src[i + 1];
    if (c === '/' && d === '/') {
      while (i < n && src[i] !== '\n') i++;
      continue;
    }
    if (c === '/' && d === '*') {
      i += 2;
      while (i < n && !(src[i] === '*' && src[i + 1] === '/')) {
        if (src[i] === '\n') line++;
        i++;
      }
      i += 2;
      continue;
    }
    if (c === '"' || c === "'" || c === '`') {
      const quote = c;
      const startLine = line;
      let text = '';
      i++;
      while (i < n) {
        const ch = src[i];
        if (ch === '\\') {
          text += src[i] + (src[i + 1] || '');
          i += 2;
          continue;
        }
        if (ch === quote) {
          i++;
          break;
        }
        if (ch === '\n') {
          line++;
          if (quote !== '`') break;
        }
        text += ch;
        i++;
      }
      if (CYR.test(text)) out.push({ line: startLine, text, kind: quote === '`' ? 'template' : 'string' });
      continue;
    }
    if (c === '\n') line++;
    i++;
  }
  return out;
}

/**
 * Видимый текст из HTML-разметки.
 *
 * Разбирает разметку по-настоящему: вырезает `script`, `style`, `noscript`,
 * затем берёт текст между тегами — построчно, как это и видит браузер.
 *
 * @param {string} html разметка
 * @returns {{line: number, text: string, kind: string}[]}
 */
export function extractHtml(html) {
  const out = [];
  // служебные куски вырезаем целиком — их текст игроку не показывают
  const s = html
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, '');

  // подсказки в атрибутах
  const attrRe = /(?:title|placeholder|aria-label)="([^"]*[А-Яа-яЁё][^"]*)"/g;
  let am;
  while ((am = attrRe.exec(s))) {
    const line = s.slice(0, am.index).split('\n').length;
    out.push({ line, text: am[1], kind: 'attr' });
  }

  // текст между тегами: идём по строке, считая номера строк
  let line = 1;
  const re = /<[^>]*>|[^<]+/g;
  let m;
  while ((m = re.exec(s))) {
    const chunk = m[0];
    if (chunk[0] === '<') {
      line += (chunk.match(/\n/g) || []).length;
      continue;
    }
    const startLine = line;
    const parts = chunk.split('\n');
    parts.forEach((p, i) => {
      const v = p.trim();
      if (v && CYR.test(v)) out.push({ line: startLine + i, text: v, kind: 'html' });
    });
    line += parts.length - 1;
  }
  return out;
}
