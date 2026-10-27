#!/usr/bin/env node
/**
 * Проверка правила UI: подпись кнопки — максимум 2 слова.
 *
 * Смотрит литеральные подписи в `<button>`, `<Button>`, `<a className="button…">`,
 * `<Link className="d-btn…">` (и «кнопочные» классы: button / btn / cta).
 * Динамические подписи (`{t.save}`) не проверяются — их значения живут в словарях,
 * для словарей есть отдельный аудит в docs/ENGINEERING_RULES.md §5.
 *
 * Исключения (текст — контент, а не подпись действия):
 *  - аккордеоны и раскрывашки: у элемента есть `aria-expanded` или класс `faq`;
 *  - примеры фраз в демо-чате (`components/demo/restaurant-concierge.tsx`);
 *  - `sr-only`-хвосты для скринридера («Запустить» + sr-only «агента X»).
 *
 * Запуск: npm run check:buttons
 */
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

const ROOTS = ['app', 'components'];
const ALLOWLIST = new Set(['components/demo/restaurant-concierge.tsx']);
const MAX_WORDS = 2;

async function walk(dir) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await walk(p)));
    else if (entry.name.endsWith('.tsx')) out.push(p);
  }
  return out;
}

/** Индекс `>` открывающего тега: кавычки и фигурные скобки учитываются. */
function tagEnd(src, from) {
  let brace = 0;
  let quote = null;
  for (let i = from; i < src.length; i += 1) {
    const c = src[i];
    if (quote) {
      if (c === '\\') { i += 1; continue; }
      if (c === quote) quote = null;
      continue;
    }
    if (c === '"' || c === "'" || c === '`') { quote = c; continue; }
    if (c === '{') { brace += 1; continue; }
    if (c === '}') { brace -= 1; continue; }
    if (c === '>' && brace === 0) return i;
  }
  return -1;
}

const TAG_RE = /<(button|Button|Link|a)\b/g;
const CLASSY =
  /(?:^|\s)(?:flex|grid|inline-flex|block|hidden|items-|justify-|rounded|text-\[|text-\[?\d|bg-|px-|py-|p-|h-|w-|gap-|mt-|mb-|ml-|mr-|shrink|truncate|font-|leading-|border|absolute|relative|inset|overflow|transition|hover:|focus|disabled:|active:|sm:|md:|lg:)/;
const looksLikeClass = (s) => CLASSY.test(s) || /[:\[]/.test(s);

/**
 * Кнопка — это не только класс `button`: на проекте много CTA-ссылок, собранных
 * из утилит (`inline-flex h-12 items-center rounded-control bg-agentos-ink`),
 * например «Связаться для подключения» на /pricing. Такие тоже проверяем:
 * геометрия кнопки (высота + скругление) и заливка/рамка.
 */
function isButtonish(tag, attrs) {
  if (tag === 'button' || tag === 'Button') return true;
  if (/(?:button|d-btn|btn|cta)/i.test(attrs)) return true;
  const cls = (attrs.match(/className=(?:"([^"]*)"|'([^']*)')/) ?? []).slice(1).filter(Boolean).join(' ');
  if (!cls) return false;
  const geometry = /\b(?:h-(?:8|9|10|11|12|14|16)|min-h-\[(?:3[6-9]|4\d|5[0-9]|6[0-9])px\]|py-(?:2|3|4))\b/.test(cls);
  const shape = /\brounded/.test(cls);
  const paint = /\b(?:bg-|border)\S*/.test(cls);
  return geometry && shape && paint;
}

const problems = [];

for (const root of ROOTS) {
  for (const file of await walk(root)) {
    const rel = file.replace(/\\/g, '/');
    if (ALLOWLIST.has(rel)) continue;
    const src = await readFile(file, 'utf8');
    TAG_RE.lastIndex = 0;
    let m;
    while ((m = TAG_RE.exec(src))) {
      const tag = m[1];
      const start = m.index;
      const end = tagEnd(src, start);
      if (end === -1) continue;
      const attrs = src.slice(start + 1 + tag.length, end);
      if (attrs.trimEnd().endsWith('/')) continue;
      if (/\baria-expanded\b/.test(attrs) || /faq/i.test(attrs)) continue;
      // Кнопка-телефон: подпись — номер, а не текст действия.
      if (/tel:/.test(attrs)) continue;
      if (!isButtonish(tag, attrs)) continue;

      const close = src.indexOf(`</${tag}>`, end + 1);
      if (close === -1) continue;
      const children = src.slice(end + 1, close);
      if (children.length > 3000) continue;
      const line = src.slice(0, start).split('\n').length;

      const literals = [
        ...children.matchAll(/'([^'\\\n]{2,200})'/g),
        ...children.matchAll(/"([^"\\\n]{2,200})"/g),
        ...children.matchAll(/`([^`\\]{2,200})`/g),
      ]
        // Значение атрибута вложенного элемента (`d="M4 12…"`, `viewBox="0 0 24 24"`)
        // — не подпись кнопки: перед кавычкой стоит `=`.
        .filter((x) => children[x.index - 1] !== '=')
        .map((x) => x[1]);

      const plain = children
        .replace(/<span className="sr-only">[\s\S]*?<\/span>/g, ' ')
        .replace(/\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}/g, ' ')
        .replace(/<[^>]*>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (plain && plain.length < 200) literals.push(plain);

      for (const lit of literals) {
        if (looksLikeClass(lit)) continue;
        const clean = lit.replace(/\$\{[^}]*\}/g, ' ').replace(/&[a-z]+;/g, ' ').replace(/\s+/g, ' ').trim();
        const words = clean.split(/\s+/).filter((x) => /[A-Za-zА-Яа-яЁё0-9]/.test(x));
        if (words.length <= MAX_WORDS) continue;
        problems.push({ file: rel, line, label: clean, words: words.length });
      }
      TAG_RE.lastIndex = close;
    }
  }
}

if (problems.length === 0) {
  console.log(`OK: подписи кнопок — не длиннее ${MAX_WORDS} слов.`);
  process.exit(0);
}

console.error(`Найдены подписи кнопок длиннее ${MAX_WORDS} слов (правило UI, docs/ENGINEERING_RULES.md §5):`);
for (const p of problems) {
  console.error(`  ${p.file}:${p.line}  [${p.words}w] ${p.label}`);
}
process.exit(1);
