/**
 * ============================================================================
 *  Локализация: русский и английский
 * ============================================================================
 *
 *  В игре два языка: русский (родной) и английский. Выбор делается в
 *  главном меню, помнится в `localStorage['wv.lang']` и переключается
 *  **мгновенно** — без перезагрузки страницы.
 *
 *  Как это устроено
 *  ----------------
 *  Чтобы не переписывать пятьдесят файлов исходников, перевод подключается
 *  на выходе текста в интерфейс: перехватываются записи в DOM
 *  (`textContent`, `innerHTML`, `data`, атрибуты подсказок). Всё, что
 *  игрок видит, проходит через эти точки — значит, переводится всё.
 *
 *  Ключ словаря — русский текст, который видит игрок. Он же служит
 *  «исходником»: при обратном переключении на русский текст восстанавливается
 *  из него, а не переводится обратно.
 *
 *  Подстановки `${…}` работают так: ключ «Слот ${i}» превращается в
 *  шаблон, который ловит и «Слот 3», и «Слот 7», — и подставляет номер
 *  уже в английский вариант.
 *
 *  @module i18n
 */

import { EN } from './i18n/en.js';

/** Ключ в localStorage. */
const STORAGE_KEY = 'wv.lang';

/** Доступные языки. */
export const LANGS = [
  { id: 'ru', name: 'Русский', title: 'Русский язык' },
  { id: 'en', name: 'English', title: 'English language' },
];

/** Текущий язык. */
let lang = 'ru';

/** Слушатели смены языка. */
const listeners = new Set();

/** Исходный (русский) текст текстового узла. */
const nodeSource = new WeakMap();

/** Исходные значения переводимых атрибутов: элемент → { имя: значение }. */
const attrSource = new WeakMap();

/** Исходный заголовок вкладки. */
let titleSource = null;

/** Атрибуты, которые показываются игроку. */
const TEXT_ATTRS = ['title', 'placeholder', 'aria-label', 'alt', 'data-tip'];

/* ========================================================================== *
 *  Перевод строк
 * ========================================================================== */

/** Скомпилированные шаблоны: { re, en, parts }. */
let templates = null;

/**
 * Экранировать символы для регулярного выражения.
 *
 * @param {string} s строка
 * @returns {string} экранированная строка
 */
function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Слова, по которым узнаём числовую подстановку.
 * Список строкой — так его не путает проверка неиспользуемых имён.
 */
const NUM_WORDS = [
  'count', 'price', 'coins', 'index', 'num', 'dmg', 'damage', 'heal', 'left',
  'length', 'len', 'mana', 'reach', 'speed', 'weight', 'value', 'pct', 'day',
  'slot', 'total', 'kinds', 'level', 'flashcd', 'fuel', 'cooldown', 'tofixed',
];

/** Регулярное выражение по списку числовых слов. */
const NUM_RE = new RegExp(`\\b(?:${NUM_WORDS.join('|')})\\b`, 'i');

/** Функции, из которых подстановка берёт не число, а слово. */
const WORD_FUNCS = ['plural', 'fmt', 'join', 'toLowerCase', 'toUpperCase'];

/**
 * Похоже ли выражение подстановки на число.
 *
 * Такие подстановки в шаблоне ждут цифр. Если вместо них в тексте окажется
 * слово, шаблон не подходит: иначе «из рук» превратилось бы в «of рук».
 *
 * @param {string} expr выражение подстановки без `${` и `}`
 * @returns {boolean} true — ждём число
 */
function isNumericExpr(expr) {
  const e = expr.trim();
  if (WORD_FUNCS.some((f) => e.startsWith(f))) return false;
  if (NUM_RE.test(e)) return true;
  if (/^[a-z]\b/i.test(e)) return true;   // одиночная буква: i, n, w, l, v
  return false;
}

/**
 * Пересобрать список шаблонов из словаря.
 * Сортировка — от самого длинного и самого подробного к самому короткому,
 * чтобы «День ${d}, ${s}» проверялся раньше, чем «День ${d}».
 */
function buildTemplates() {
  const list = [];
  for (const key of Object.keys(EN)) {
    if (!key.includes('${') && !key.includes('{n}')) continue;
    // подстановка бывает двух видов: ${…} в шаблонной строке и {n} —
    // вручную подставляемое число (его код заменяет через .replace)
    const pieces = key.split(/(\$\{[^}]*\}|\{n\})/);
    let re = '^';
    let n = 0;
    const nums = [];
    for (const p of pieces) {
      const ph = /^\$\{([^}]*)\}$/.exec(p) || /^\{n\}$/.exec(p);
      if (ph) {
        re += '([\\s\\S]*?)';
        nums.push(isNumericExpr(ph[1] || 'n'));
        n++;
      } else {
        re += escapeRe(p);
      }
    }
    re += '$';
    try {
      list.push({
        re: new RegExp(re),
        en: EN[key],
        n,
        nums,
        lit: key.replace(/\$\{[^}]*\}/g, '').replace(/\{n\}/g, '').length,
      });
    } catch (e) { /* кривой шаблон — пропускаем */ }
  }
  list.sort((a, b) => (b.n - a.n) || (b.lit - a.lit));
  templates = list;
}

/**
 * Ключи для фразового перевода — без подстановок, от длинных к коротким.
 */
let phraseKeys = null;

/** Индекс по первой букве: буква → ключи с неё (тоже от длинных к коротким). */
let phraseIndex = null;

/**
 * Собрать индекс ключей для фразового перевода.
 */
function buildPhraseIndex() {
  phraseKeys = Object.keys(EN)
    .filter((k) => !k.includes('${') && !k.includes('{n}'))
    .sort((a, b) => b.length - a.length);
  phraseIndex = new Map();
  for (const k of phraseKeys) {
    const c = k[0];
    if (!phraseIndex.has(c)) phraseIndex.set(c, []);
    phraseIndex.get(c).push(k);
  }
}

/** Буква или цифра — для проверки границ коротких слов. */
const LETTER = /[\p{L}\p{N}]/u;

/** Только буква — для проверки «числовая подстановка получила не число». */
const ALPHA = /\p{L}/u;

/**
 * Перевести текст по словарю фраз.
 *
 * Нужен для строк, которые в коде склеены из нескольких кусков: в словаре
 * лежат куски по отдельности, а в игре они стоят рядом. Ищем самые длинные
 * известные куски и переводим их; остальное оставляем как есть.
 *
 * Короткие слова (короче трёх букв) переводятся только когда стоят
 * отдельным словом: «и» — союз, но «Волк» не должен стать «Eолк».
 *
 * @param {string} str исходный текст
 * @returns {string} перевод (или исходник, если ничего не нашлось)
 */
function phraseTranslate(str) {
  if (!phraseIndex) buildPhraseIndex();
  let out = '';
  let i = 0;
  let changed = false;
  while (i < str.length) {
    const bucket = phraseIndex.get(str[i]);
    let hit = null;
    if (bucket) {
      for (const k of bucket) {
        const n = k.length;
        if (i + n > str.length) continue;
        if (!str.startsWith(k, i)) continue;
        if (n < 3) {
          const before = i > 0 ? str[i - 1] : ' ';
          const after = str[i + n] || ' ';
          if (LETTER.test(before) || LETTER.test(after)) continue;
        }
        hit = k;
        break;
      }
    }
    if (hit) {
      out += EN[hit];
      i += hit.length;
      changed = true;
    } else {
      out += str[i];
      i++;
    }
  }
  return changed ? out : str;
}

/**
 * Подставить значения в английский шаблон.
 *
 * @param {string} enTemplate английский шаблон
 * @param {string[]} groups захваченные группы
 * @param {number} depth остаток глубины рекурсии
 * @returns {string} готовый текст
 */function substitute(enTemplate, groups, depth) {
  let i = 0;
  return enTemplate.replace(/\$\{[^}]*\}|\{n\}/g, () => {
    const g = groups[i++] ?? '';
    return depth > 0 ? t(g, depth - 1) : g;
  });
}

/**
 * Проверить, не подходит ли строка под какой-нибудь шаблон словаря.
 *
 * @param {string} str исходный текст
 * @param {number} depth остаток глубины рекурсии
 * @returns {string|null} перевод или null
 */
function matchTemplate(str, depth) {
  if (!templates) buildTemplates();
  for (const tpl of templates) {
    const m = tpl.re.exec(str);
    if (!m) continue;
    // числовая подстановка должна получить именно число, а не слово
    const groups = m.slice(1);
    let fits = true;
    for (let i = 0; i < groups.length; i++) {
      if (tpl.nums[i] && ALPHA.test(groups[i])) { fits = false; break; }
    }
    if (!fits) continue;
    return substitute(tpl.en, groups, depth - 1);
  }
  return null;
}

/**
 * Перевести строку.
 *
 * @param {string} str исходный текст
 * @param {number} [depth] остаток глубины рекурсии
 * @returns {string} перевод (или исходник, если перевода нет)
 */
export function t(str, depth = 3) {
  if (lang !== 'en') return str;
  if (typeof str !== 'string' || !str) return str;

  // 1. точное совпадение
  const direct = EN[str];
  if (direct !== undefined) return direct;

  // 2. шаблон по всей строке («Слот ${i}» ловит «Слот 3»)
  const tmpl = matchTemplate(str, depth);
  if (tmpl !== null) return tmpl;

  // 3. текст с пробелами по краям: ищем ключ без них
  const lead = /^\s*/.exec(str)[0];
  const trail = /\s*$/.exec(str)[0];
  if (lead || trail) {
    const core = str.slice(lead.length, str.length - trail.length);
    if (core) {
      const inner = t(core, depth);
      if (inner !== core) return lead + inner + trail;
    }
  }

  // 4. многострочный текст — переводим построчно: в разметке один
  //    текстовый узел нередко занимает несколько строк
  if (depth > 0 && str.includes('\n')) {
    const parts = str.split('\n');
    let changed = false;
    const out = parts.map((p) => {
      const tr = t(p, depth - 1);
      if (tr !== p) changed = true;
      return tr;
    });
    if (changed) return out.join('\n');
  }

  // 5. фразовый перевод: строка склеена в коде из нескольких кусков —
  //    в словаре куски лежат по отдельности, переводим их по очереди
  if (depth > 0) {
    const phr = phraseTranslate(str);
    if (phr !== str) return phr;
  }

  return str;
}

/**
 * Перевести объект с текстовыми полями (название, описание).
 * Возвращает копию — исходный объект не трогаем.
 *
 * @param {object} obj объект
 * @param {string[]} [fields] какие поля переводить
 * @returns {object} копия с переведёнными полями
 */
export function tFields(obj, fields = ['name', 'desc', 'tip', 'title']) {
  if (!obj || typeof obj !== 'object') return obj;
  const out = { ...obj };
  for (const f of fields) {
    if (typeof out[f] === 'string') out[f] = t(out[f]);
  }
  return out;
}

/* ========================================================================== *
 *  Язык
 * ========================================================================== */

/**
 * Текущий язык.
 *
 * @returns {string} 'ru' или 'en'
 */
export function getLang() {
  return lang;
}

/**
 * Прочитать сохранённый язык (до первого кадра).
 *
 * @returns {string} идентификатор языка
 */
export function loadLang() {
  let id = 'ru';
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    if (v && LANGS.some((l) => l.id === v)) id = v;
  } catch (e) { /* без localStorage — русский */ }
  lang = id;
  return lang;
}

/**
 * Сменить язык: сохранить, применить ко всему интерфейсу, позвать слушателей.
 *
 * @param {string} id идентификатор языка
 * @returns {string} применённый язык
 */
export function setLang(id) {
  if (!LANGS.some((l) => l.id === id)) id = 'ru';
  const changed = id !== lang;
  lang = id;
  try {
    localStorage.setItem(STORAGE_KEY, lang);
  } catch (e) { /* localStorage недоступен — работаем без сохранения */ }
  if (changed) {
    applyLanguage();
    for (const fn of listeners) {
      try { fn(lang); } catch (e) { /* слушатель не должен ломать переключение */ }
    }
  }
  return lang;
}

/**
 * Подписаться на смену языка.
 *
 * @param {Function} fn обработчик
 * @returns {Function} отписка
 */
export function onLanguageChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/* ========================================================================== *
 *  Перевод интерфейса
 * ========================================================================== */

/**
 * Помечен ли элемент «не переводить».
 *
 * Так помечаются кнопки переключателя языка: в английском режиме там
 * должно остаться «Русский», а не «Russian».
 *
 * @param {Element|null} el элемент
 * @returns {boolean} true, если переводить нельзя
 */
function skipTranslate(el) {
  let n = el;
  while (n && n.nodeType === 1) {
    if (n.hasAttribute && n.hasAttribute('data-noi18n')) return true;
    n = n.parentElement;
  }
  return false;
}

/**
 * Перевести один текстовый узел, запомнив исходник.
 *
 * @param {Text} node узел
 * @param {boolean} [record] записать исходник, если его ещё нет
 */
function translateNode(node, record = true) {
  if (!node || node.nodeType !== 3) return;
  // помеченный «не переводить» элемент пропускаем целиком
  if (skipTranslate(node.parentElement)) return;
  const raw = node.nodeValue;
  if (raw == null) return;
  let src = nodeSource.get(node);
  if (src === undefined) {
    src = raw;
    if (record) nodeSource.set(node, src);
  }
  const tr = t(src);
  // пишем напрямую, минуя перехват: иначе перевод записался бы в исходник
  if (tr !== raw) callOriginal(dataDesc, node, tr);
}

/**
 * Перевести все текстовые узлы внутри элемента.
 *
 * @param {Element} el элемент
 */
function translateTree(el) {
  if (!el) return;
  if (el.nodeType === 3) {
    translateNode(el);
    return;
  }
  if (skipTranslate(el)) return;
  translateAttrs(el);
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let n;
  while ((n = walker.nextNode())) translateNode(n);
  for (const d of el.querySelectorAll?.('*') || []) translateAttrs(d);
}

/**
 * Перевести переводимые атрибуты элемента.
 *
 * @param {Element} el элемент
 */
function translateAttrs(el) {
  if (!el || el.nodeType !== 1) return;
  if (skipTranslate(el)) return;
  for (const name of TEXT_ATTRS) {
    if (!el.hasAttribute?.(name)) continue;
    const raw = el.getAttribute(name);
    if (raw == null) continue;
    let map = attrSource.get(el);
    if (!map) { map = {}; attrSource.set(el, map); }
    if (!(name in map)) map[name] = raw;
    const tr = t(map[name]);
    if (tr !== el.getAttribute(name)) el.setAttribute(name, tr);
  }
}

/**
 * Перевести весь интерфейс под текущий язык.
 *
 * Текст, который игра уже вывела, берётся из запомненных исходников —
 * поэтому переключение туда-обратно ничего не теряет.
 *
 * @param {ParentNode} [root] где искать текст
 */
export function applyLanguage(root = document.body) {
  if (!root) return;
  translateTree(root);
  // заголовок вкладки живёт в <head> — обход по body его не достаёт
  if (typeof document !== 'undefined' && document.title) {
    if (titleSource === null) titleSource = document.title;
    const tr = t(titleSource);
    if (tr !== document.title) document.title = tr;
  }
  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.lang = lang;
  }
}

/* ========================================================================== *
 *  Перехват записи в DOM
 * ========================================================================== */

const textDesc = Object.getOwnPropertyDescriptor(Node.prototype, 'textContent');
const innerDesc = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML');
const dataDesc = Object.getOwnPropertyDescriptor(CharacterData.prototype, 'data');
const nodeValueDesc = Object.getOwnPropertyDescriptor(Node.prototype, 'nodeValue');
const setAttrDesc = Object.getOwnPropertyDescriptor(Element.prototype, 'setAttribute');
const removeAttrDesc = Object.getOwnPropertyDescriptor(Element.prototype, 'removeAttribute');
const createTextDesc = Object.getOwnPropertyDescriptor(Document.prototype, 'createTextNode');
const insertAdjacentDesc = Object.getOwnPropertyDescriptor(Element.prototype, 'insertAdjacentHTML');

let hooksInstalled = false;

/**
 * Вызвать оригинальный метод DOM.
 *
 * В браузере `setAttribute` и `removeAttribute` — обычные свойства, а не
 * аксессоры, поэтому у описания может не быть `.set`. Берём что есть.
 *
 * @param {PropertyDescriptor|undefined} desc описание метода
 * @param {object} self объект, на котором вызываем
 * @param {...any} args аргументы
 * @returns {any} результат вызова
 */
function callOriginal(desc, self, ...args) {
  if (!desc) return undefined;
  const fn = desc.set || desc.value;
  return fn ? fn.apply(self, args) : undefined;
}

/**
 * Включить перехват записи текста в DOM.
 * Вызывается один раз при старте — до того, как игра что-либо нарисует.
 */
export function installDomHooks() {
  if (hooksInstalled || typeof document === 'undefined') return;
  hooksInstalled = true;

  Object.defineProperty(Node.prototype, 'textContent', {
    configurable: true,
    enumerable: true,
    get: textDesc.get,
    set(v) {
      callOriginal(textDesc, this, v);
      const node = this.firstChild;
      if (node && node.nodeType === 3) {
        const src = v == null ? '' : String(v);
        nodeSource.set(node, src);
        const tr = t(src);
        if (tr !== node.nodeValue) callOriginal(dataDesc, node, tr);
      }
    },
  });

  Object.defineProperty(Element.prototype, 'innerHTML', {
    configurable: true,
    enumerable: true,
    get: innerDesc.get,
    set(v) {
      callOriginal(innerDesc, this, v == null ? '' : String(v));
      translateTree(this);
    },
  });

  Object.defineProperty(CharacterData.prototype, 'data', {
    configurable: true,
    enumerable: true,
    get: dataDesc.get,
    set(v) {
      const src = v == null ? '' : String(v);
      callOriginal(dataDesc, this, src);
      if (this.nodeType === 3) {
        nodeSource.set(this, src);
        const tr = t(src);
        if (tr !== this.nodeValue) callOriginal(dataDesc, this, tr);
      }
    },
  });

  Object.defineProperty(Node.prototype, 'nodeValue', {
    configurable: true,
    enumerable: true,
    get: nodeValueDesc.get,
    set(v) {
      const src = v == null ? '' : String(v);
      callOriginal(nodeValueDesc, this, src);
      if (this.nodeType === 3) {
        nodeSource.set(this, src);
        const tr = t(src);
        if (tr !== this.nodeValue) callOriginal(dataDesc, this, tr);
      }
    },
  });

  Object.defineProperty(Element.prototype, 'setAttribute', {
    configurable: true,
    enumerable: true,
    value: function setAttribute(name, value) {
      if (TEXT_ATTRS.includes(name) && typeof value === 'string') {
        let map = attrSource.get(this);
        if (!map) { map = {}; attrSource.set(this, map); }
        map[name] = value;
        callOriginal(setAttrDesc, this, name, t(value));
        return;
      }
      callOriginal(setAttrDesc, this, name, value);
    },
    writable: true,
  });

  Object.defineProperty(Element.prototype, 'removeAttribute', {
    configurable: true,
    enumerable: true,
    value: function removeAttribute(name) {
      const map = attrSource.get(this);
      if (map) delete map[name];
      callOriginal(removeAttrDesc, this, name);
    },
    writable: true,
  });

  Object.defineProperty(Document.prototype, 'createTextNode', {
    configurable: true,
    enumerable: true,
    value: function createTextNode(data) {
      const node = callOriginal(createTextDesc, this, data);
      const src = data == null ? '' : String(data);
      nodeSource.set(node, src);
      const tr = t(src);
      if (tr !== node.nodeValue) callOriginal(dataDesc, node, tr);
      return node;
    },
    writable: true,
  });

  Object.defineProperty(Element.prototype, 'insertAdjacentHTML', {
    configurable: true,
    enumerable: true,
    value: function insertAdjacentHTML(position, html) {
      const src = html == null ? '' : String(html);
      callOriginal(insertAdjacentDesc, this, position, src);
      translateTree(this);
    },
    writable: true,
  });
}

/**
 * Подготовить локализацию: прочитать сохранённый язык и перевести страницу.
 * Вызывается самым первым, до сборки игры.
 */
export function initI18n() {
  loadLang();
  installDomHooks();
  applyLanguage(document.body);
  if (document.documentElement) document.documentElement.lang = lang;
}
