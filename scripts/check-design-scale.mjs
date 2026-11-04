#!/usr/bin/env node
/**
 * Ратчет-гейт «дизайн-шкалы».
 *
 * Проект давно разошёлся со своей же документацией (docs/ui/TOKENS.md §4,
 * docs/ui/RULES.md §2–3): тысячи arbitrary-классов `text-[13px]`, половинные
 * кегли `text-[11.5px]`, литеральные радиусы и HEX вне закрытого списка.
 * Поэтому гейт не требует мгновенной чистоты — он фиксирует текущее
 * состояние в scripts/design-baseline.json и падает только тогда, когда
 * счётчик любого правила ВЫРОС. Долг можно только сокращать (или осознанно
 * зафиксировать новый: `--update` в том же PR).
 *
 * Правила (у каждого — счётчик, все ратчатся):
 *   half-pixel-font       `text-[11.5px]` — дробный кегль;
 *   font-size-off-ramp    `text-[13px]` целым кеглем вне шкалы §4 TOKENS.md;
 *   radius-literal-token  `rounded-[6px]` (= rounded-control) и `rounded-[10px]`
 *                         (= rounded-agentos) при существующих токенах;
 *   dark-variant          `dark:` в классах — запрещён RULES §3;
 *   hex-outside-allowlist HEX в TS/TSX вне закрытого списка RULES §2.1;
 *                         список читается из документации В РАНТАЙМЕ;
 *   leading-literal       любой `leading-[…]`;
 *   tracking-literal      любой `tracking-[…]`.
 *
 * Шкала кеглей — из docs/ui/TOKENS.md §4 (колонка «Размер» + §4.3).
 * Закрытый список HEX-исключений — из docs/ui/RULES.md §2.1: это единственный
 * источник истины, скрипт его не дублирует.
 *
 * Запуск:
 *   npm run check:design            # гейт: exit 1, если счётчик вырос
 *   node scripts/check-design-scale.mjs --update  # перезаписать базлайн
 *   node scripts/check-design-scale.mjs --json    # машиночитаемо
 *
 * Коды выхода: 0 — роста нет; 1 — счётчик любого правила вырос; 2 — сломан
 * конфиг (не читается базлайн или не разбирается список §2.1 RULES.md).
 *
 * Сканируются только `app/` и `components/`, только `.ts`/`.tsx` (CSS
 * пропускаем целиком). Обход физически ограничен этими двумя каталогами,
 * поэтому устаревшие копии репозитория в корне (`mono-94c659d/`,
 * `mono-linux-src/`, `mono-headcheck/`, `ci-check/` и т. п.) не попадают
 * в выборку. Внутри — не заходим в node_modules, .next и `tmp-*`.
 */
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCAN_ROOTS = ['app', 'components'];
const EXTS = new Set(['.ts', '.tsx']);
const BASELINE_FILE = path.join(ROOT, 'scripts', 'design-baseline.json');
const RULES_DOC = path.join(ROOT, 'docs', 'ui', 'RULES.md');
const SKIP_DIRS = new Set(['node_modules', '.next', '.git']);
const MAX_FINDINGS_PER_RULE = 20;
const TOP_FILES = 5;

/** Шкала кеглей: docs/ui/TOKENS.md §4 + §4.3 (точные px для ролей). */
const FONT_RAMP = new Set([
  8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 20, 22, 24, 26, 28, 30, 32, 34, 36,
  38, 40, 42, 44, 46, 48, 50, 52, 54, 56, 58, 60, 64, 66, 70, 72,
]);

const RULES = [
  'half-pixel-font',
  'font-size-off-ramp',
  'radius-literal-token',
  'dark-variant',
  'hex-outside-allowlist',
  'leading-literal',
  'tracking-literal',
];

const RE_TEXT_PX = /text-\[(\d+(?:\.\d+)?)px\]/g;
const RE_RADIUS = /rounded-\[(?:6|10)px\]/g;
const RE_DARK = /\bdark:/g;
// Границы: `(?<!&)` — не ловим HTML-сущности (`&#123;`), `(?![0-9a-zA-Z])` —
// не ловим якоря, где префикс случайно выглядит как 3-значный HEX (`#features`).
const RE_HEX = /(?<!&)#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{3})(?![0-9a-zA-Z])/g;
const RE_LEADING = /leading-\[[^\]\n]*\]/g;
const RE_TRACKING = /tracking-\[[^\]\n]*\]/g;

function fail(message, code = 2) {
  console.error(message);
  process.exit(code);
}

/** Рекурсивный обход. Каталоги — только внутри переданного корня. */
async function walk(dir, out = []) {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch (err) {
    fail(`Не удалось прочитать каталог ${dir}: ${err.message}`);
  }
  // Сортировка — ради детерминированного порядка findings в отчёте.
  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name) || entry.name.startsWith('tmp-')) continue;
      await walk(p, out);
    } else if (entry.isFile() && EXTS.has(path.extname(entry.name))) {
      out.push(p);
    }
    // Симлинки не разыменовываем: иначе можно выйти за пределы app/components.
  }
  return out;
}

function lineAt(src, index) {
  let line = 1;
  for (let i = 0; i < index; i += 1) {
    if (src.charCodeAt(i) === 10) line += 1;
  }
  return line;
}

/**
 * Вырезает комментарии, сохраняя переводы строк (номера строк не сдвигаются).
 * Строковые литералы не разбираем: это компромисс, но `//` после `:` (URL)
 * намеренно не считается комментарием, чтобы не съесть остаток строки.
 */
function stripComments(src) {
  const noBlock = src.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
  return noBlock.replace(/(^|[^:\\])\/\/[^\n]*/gm, (_m, lead) => lead);
}

/**
 * Разбор §2.1 «Закрытый список исключений» из docs/ui/RULES.md.
 * Берём текст от заголовка `### 2.1` до следующего `## `/`### ` и вытаскиваем
 * ВСЕ backtick-пути из первой ячейки каждой строки таблицы (в одной строке их
 * может быть два: `components/agents/previews/**`, `components/agents/agent-*.tsx`).
 */
async function loadHexAllowlist() {
  let doc;
  try {
    doc = await readFile(RULES_DOC, 'utf8');
  } catch (err) {
    fail(`Не удалось прочитать ${path.relative(ROOT, RULES_DOC)}: ${err.message}`);
  }
  const lines = doc.split(/\r?\n/);
  const start = lines.findIndex((l) => /^###\s+2\.1\b/.test(l));
  if (start === -1) {
    fail('Не удалось разобрать allowlist: в docs/ui/RULES.md нет заголовка "### 2.1".');
  }
  const entries = [];
  for (let i = start + 1; i < lines.length; i += 1) {
    const line = lines[i];
    if (/^#{2,3}\s/.test(line)) break; // конец раздела §2.1
    if (!line.trim().startsWith('|')) continue;
    const firstCell = line.split('|')[1] ?? '';
    for (const m of firstCell.matchAll(/`([^`]+)`/g)) {
      const value = m[1].trim();
      if (value) entries.push(value);
    }
  }
  const unique = [...new Set(entries)];
  if (unique.length < 5) {
    fail(
      `Не удалось разобрать закрытый список HEX-исключений из docs/ui/RULES.md §2.1 ` +
        `(найдено ${unique.length}, нужно ≥ 5). Гейт не имеет права молча разрешать всё.`,
    );
  }
  return unique;
}

/** glob-ish запись → предикат по относительному пути (через `/`). */
function toMatcher(entry) {
  if (entry.endsWith('/')) {
    const prefix = entry;
    return (p) => p.startsWith(prefix);
  }
  if (!entry.includes('*') && !entry.includes('?')) {
    const exact = entry;
    return (p) => p === exact;
  }
  let re = '';
  for (let i = 0; i < entry.length; i += 1) {
    const c = entry[i];
    if (c === '*') {
      if (entry[i + 1] === '*') {
        re += '.*';
        i += 1;
      } else {
        re += '[^/]*';
      }
    } else if (c === '?') {
      re += '[^/]';
    } else {
      re += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
    }
  }
  const rx = new RegExp(`^${re}$`);
  return (p) => rx.test(p);
}

function parseArgs(argv) {
  const mode = 'default';
  let update = false;
  let json = false;
  for (const arg of argv) {
    if (arg === '--update') update = true;
    else if (arg === '--json') json = true;
    else fail(`Неизвестный аргумент: ${arg}\n\nИспользование:\n  node scripts/check-design-scale.mjs [--update | --json]`);
  }
  if (update && json) fail('Флаги --update и --json взаимоисключающие.');
  return { mode: update ? 'update' : json ? 'json' : mode };
}

async function main() {
  const { mode } = parseArgs(process.argv.slice(2));

  const allowlist = await loadHexAllowlist();
  const allowMatchers = allowlist.map(toMatcher);
  const isAllowedPath = (rel) => allowMatchers.some((m) => m(rel));

  /** @type {Record<string, {file: string, line: number, text: string}[]>} */
  const findings = {};
  for (const id of RULES) findings[id] = [];
  const add = (rule, file, line, text) => {
    findings[rule].push({ file, line, text });
  };

  const files = [];
  for (const rootName of SCAN_ROOTS) {
    files.push(...(await walk(path.join(ROOT, rootName))));
  }

  for (const absolute of files) {
    const rel = path.relative(ROOT, absolute).replace(/\\/g, '/');
    const src = await readFile(absolute, 'utf8');
    const commentFree = stripComments(src);

    // A + B: один проход по `text-[<N>px]`; дробный кегль → A, целый → шкала §4.
    for (const m of src.matchAll(RE_TEXT_PX)) {
      const value = Number(m[1]);
      const line = lineAt(src, m.index);
      if (!Number.isInteger(value)) add('half-pixel-font', rel, line, m[0]);
      else if (!FONT_RAMP.has(value)) add('font-size-off-ramp', rel, line, m[0]);
    }

    for (const m of src.matchAll(RE_RADIUS)) {
      add('radius-literal-token', rel, lineAt(src, m.index), m[0]);
    }

    for (const m of src.matchAll(RE_DARK)) {
      add('dark-variant', rel, lineAt(src, m.index), m[0]);
    }

    // HEX — только вне закрытого списка §2.1; считаем по тексту без комментариев.
    if (!isAllowedPath(rel)) {
      for (const m of commentFree.matchAll(RE_HEX)) {
        add('hex-outside-allowlist', rel, lineAt(commentFree, m.index), m[0]);
      }
    }

    for (const m of src.matchAll(RE_LEADING)) {
      add('leading-literal', rel, lineAt(src, m.index), m[0]);
    }

    for (const m of src.matchAll(RE_TRACKING)) {
      add('tracking-literal', rel, lineAt(src, m.index), m[0]);
    }
  }

  const current = {};
  for (const id of RULES) current[id] = findings[id].length;

  const baselineRaw = await loadBaseline();
  const baseline = baselineRaw?.rules ?? null;

  if (mode === 'update') {
    await writeBaseline(current, baselineRaw);
    return;
  }

  if (mode === 'json') {
    if (!baseline) missingBaseline();
    const payload = {};
    for (const id of RULES) {
      const base = baseline[id] ?? 0;
      payload[id] = { baseline: base, current: current[id], delta: current[id] - base };
    }
    console.log(JSON.stringify(payload, null, 2));
    const grown = RULES.some((id) => payload[id].delta > 0);
    process.exit(grown ? 1 : 0);
  }

  if (!baseline) missingBaseline();
  report(current, baseline, findings, baselineRaw?.generatedAt);
}

function missingBaseline() {
  fail(
    `Нет файла базлайна ${path.relative(ROOT, BASELINE_FILE)}.\n` +
      'Создайте его из текущего состояния: node scripts/check-design-scale.mjs --update',
  );
}

async function loadBaseline() {
  let raw;
  try {
    raw = await readFile(BASELINE_FILE, 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') return null;
    fail(`Не удалось прочитать ${path.relative(ROOT, BASELINE_FILE)}: ${err.message}`);
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    fail(`Базлайн ${path.relative(ROOT, BASELINE_FILE)} — некорректный JSON: ${err.message}`);
  }
  if (!parsed || typeof parsed !== 'object' || typeof parsed.rules !== 'object' || parsed.rules === null) {
    fail(`Базлайн ${path.relative(ROOT, BASELINE_FILE)} не содержит поля "rules".`);
  }
  return parsed;
}

async function writeBaseline(current, previous) {
  const previousRules = previous?.rules ?? null;
  const payload = {
    generatedAt: new Date().toISOString(),
    rules: current,
  };
  await writeFile(BASELINE_FILE, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');

  console.log('Правило'.padEnd(26) + 'было → стало');
  for (const id of RULES) {
    const before = previousRules?.[id];
    const after = current[id];
    let suffix;
    if (before === undefined) suffix = `новое правило: ${after}`;
    else if (before === after) suffix = `${before} (без изменений)`;
    else suffix = `${before} → ${after} (${after - before > 0 ? '+' : ''}${after - before})`;
    console.log(`${id.padEnd(26)}${suffix}`);
  }
  if (!previousRules) {
    console.log(`\nПредыдущего базлайна не было — ${path.relative(ROOT, BASELINE_FILE)} создан с нуля.`);
  } else {
    const changed = RULES.filter((id) => previousRules[id] !== current[id]);
    console.log(
      changed.length === 0
        ? '\nИзменений нет — базлайн актуален.'
        : `\nИзменено правил: ${changed.length}.`,
    );
  }
  console.log('OK: базлайн дизайн-шкалы обновлён.');
}

async function report(current, baseline, findings, generatedAt) {
  const deltas = {};
  for (const id of RULES) {
    const base = baseline[id] ?? 0;
    deltas[id] = current[id] - base;
  }
  const growing = RULES.filter((id) => deltas[id] > 0);
  const width = Math.max(...RULES.map((id) => String(current[id]).length));

  console.log('Счётчик  правило');
  for (const id of RULES) {
    const count = String(current[id]).padStart(width);
    const mark = deltas[id] > 0 ? `  +${deltas[id]}` : '';
    console.log(`${count}  ${id}${mark}`);
  }
  console.log(
    `\nВсего вхождений по 7 правилам: ${RULES.reduce((sum, id) => sum + current[id], 0)}. ` +
      `Базлайн: ${path.relative(ROOT, BASELINE_FILE)}` +
      (generatedAt ? ` (${generatedAt})` : ''),
  );

  // «Худшее растущее» правило — максимум прироста; отчёт для людей, не гейт.
  if (growing.length > 0) {
    const worst = growing.reduce((a, b) => (deltas[b] > deltas[a] ? b : a), growing[0]);
    const perFile = new Map();
    for (const f of findings[worst]) perFile.set(f.file, (perFile.get(f.file) ?? 0) + 1);
    const top = [...perFile.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, TOP_FILES);
    console.log(`\nХудшее растущее правило: ${worst} (+${deltas[worst]}). Топ-${TOP_FILES} файлов:`);
    for (const [file, n] of top) console.log(`  ${String(n).padStart(4)}  ${file}`);
  }

  if (growing.length === 0) {
    console.log('\nOK: дизайн-шкала не отклонилась от базлайна.');
    process.exit(0);
  }

  console.error(`\nДизайн-шкала деградировала: рост в ${growing.length} правил(ах).`);
  for (const id of growing) {
    const base = baseline[id] ?? 0;
    console.error(`\n${id}: было ${base}, стало ${current[id]} (+${deltas[id]}). Файлы и строки:`);
    for (const f of findings[id].slice(0, MAX_FINDINGS_PER_RULE)) {
      const text = f.text.length > 70 ? `${f.text.slice(0, 67)}…` : f.text;
      console.error(`  ${f.file}:${f.line}  ${text}`);
    }
    if (findings[id].length > MAX_FINDINGS_PER_RULE) {
      console.error(`  … и ещё ${findings[id].length - MAX_FINDINGS_PER_RULE}`);
    }
  }
  console.error(
    '\nПравила: docs/ui/RULES.md §2–3, шкала — docs/ui/TOKENS.md §4. ' +
      'Уберите новые нарушения; если долг осознанный — зафиксируйте его: ' +
      'node scripts/check-design-scale.mjs --update (в том же PR).',
  );
  process.exit(1);
}

await main();
