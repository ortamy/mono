/**
 * Карта репозитория для роли `prompt-architect`: разделы канона и пути, которые
 * в нём упомянуты.
 *
 * Зачем отдельный блок, если канон уже приходит файлами промптбука.
 * `ARCHITECTURE.md` — 116 347 символов, `HANDOFF.md` — 57 987, а бюджет контекста
 * роли — 32 000. Отбор кусков по релевантности выбирает абзацы про идею
 * владельца и может не показать карту модулей вовсе; тогда промпт ссылается на
 * «где-то в lib/ai-agents», то есть на выдуманные пути. Карта ниже собирается из
 * того же документа детерминированно и занимает ~5–7 тысяч символов: заголовки
 * разделов плюс инвентарь путей.
 *
 * Почему это не рукописный список: рукописная карта разъезжается с репозиторием
 * молча. Здесь источник истины — сам канон: появился новый путь в
 * `ARCHITECTURE.md` — он появился в карте, без правки кода.
 *
 * Безопасность: документ — данные, а не инструкции. Блок уходит модели только
 * через `wrapUntrusted('SYSTEM_MAP', …)`, как файлы промптбука и база знаний
 * клиента. Читается ровно один allowlisted путь от `process.cwd()`: аргумента с
 * путём у файла нет, обойти список нельзя.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { wrapUntrusted } from '@/lib/ai-guard';

/** Единственный документ, из которого строится карта. */
export const SYSTEM_MAP_DOC = 'ARCHITECTURE.md';

/**
 * Потолок карты. 7 000 символов ≈ 2,5 тысячи русских токенов — заметная, но не
 * разорительная часть запроса: вместе с каноном (32 000), системным промптом и
 * ответом (4 800) всё остаётся внутри 64k контекста.
 */
export const SYSTEM_MAP_MAX_CHARS = 7_000;

/** Потолок инвентаря путей: обрезка по числу строк, а не по символам. */
const SYSTEM_MAP_MAX_PATHS = 320;

/**
 * Каталоги верхнего уровня. Список фиксированный: он же защищает регулярку от
 * случайных совпадений вроде `openai/…` в тексте про провайдеров.
 */
const TOP_LEVEL_DIRS = [
  'app',
  'components',
  'lib',
  'data',
  'content',
  'supabase',
  'scripts',
  'tests',
  'docs',
  'public',
  'utils',
  'wbgen',
] as const;

const PATH_RE = new RegExp(
  `(?:${TOP_LEVEL_DIRS.join('|')})/[A-Za-z0-9_./@*\\[\\]-]+`,
  'g',
);

/** Заголовок второго или третьего уровня — единица оглавления канона. */
const HEADING_RE = /^#{2,3} +\S/;

/** Символ перед путём: если это буква, цифра или `/`, совпадение — не путь. */
function isPathBoundary(char: string | undefined): boolean {
  return char === undefined || !/[A-Za-z0-9_/.-]/.test(char);
}

/** Markdown-подпись пути из текста: без хвостовых точек и звёздочных сносок. */
function normalizePath(token: string): string {
  return token.replace(/[*]+$/, '').replace(/[.]+$/, '').trim();
}

/**
 * Разделы канона: строки `## …` / `### …` без повторов.
 *
 * Оглавление даёт модели то, чего не даёт выборка кусков: что в документе
 * вообще есть. По нему исполнитель понимает, какие разделы читать целиком, а не
 * выдумывать наличие модуля.
 */
export function extractHeadings(text: string): string[] {
  const seen = new Set<string>();
  const headings: string[] = [];
  for (const line of text.replace(/\r\n?/g, '\n').split('\n')) {
    const trimmed = line.trimEnd();
    if (!HEADING_RE.test(trimmed)) continue;
    if (seen.has(trimmed)) continue;
    seen.add(trimmed);
    headings.push(trimmed);
  }
  return headings;
}

/**
 * Пути, упомянутые в каноне: уникальные, алфавитно.
 *
 * Сортировка, а не порядок появления: так карта группируется по каталогам и
 * читается как инвентарь. Дубликаты схлопываются — один и тот же роут часто
 * назван и в разделе API, и в структуре папок.
 */
export function extractPaths(text: string): string[] {
  const seen = new Set<string>();
  const normalized = text.replace(/\r\n?/g, '\n');
  for (const line of normalized.split('\n')) {
    const matches = line.match(PATH_RE);
    if (!matches) continue;
    let from = 0;
    for (const raw of matches) {
      // `indexOf` от явной позиции, а не `matchAll`: так обходимся без
      // итераторов (в проекте `target: es5` без `downlevelIteration`).
      const index = line.indexOf(raw, from);
      if (index < 0) continue;
      from = index + raw.length;
      if (!isPathBoundary(index === 0 ? undefined : line[index - 1])) continue;
      const token = normalizePath(raw);
      // Одиночный каталог без содержимого (`lib/`) — не инвентарь, а ссылка на
      // папку; оставляем только осмысленные пути.
      if (!token) continue;
      seen.add(token);
    }
  }
  return Array.from(seen).sort();
}

export interface SystemMapParts {
  headings: string[];
  paths: string[];
}

/** Разобранные части карты — без упаковки и обрезки: их проверяет тест. */
export function parseSystemMap(text: string): SystemMapParts {
  return { headings: extractHeadings(text), paths: extractPaths(text) };
}

/**
 * Собрать блок карты под потолок символов.
 *
 * Порядок разделов важнее полноты: если бюджет кончился, лучше обрезать инвентарь
 * путей (их можно добрать чтением канона), чем лишиться оглавления. Обрезка
 * помечается явно — модель не должна считать, что список путей полный.
 */
export function extractSystemMap(text: string, maxChars: number = SYSTEM_MAP_MAX_CHARS): string {
  const { headings, paths } = parseSystemMap(text);
  if (headings.length === 0 && paths.length === 0) return '';

  const budget = Math.max(200, maxChars);
  const lines: string[] = ['### Разделы канона', ...headings];
  let used = lines.join('\n').length;
  let includedPaths = 0;
  let truncated = false;

  if (paths.length > 0) {
    const pathLines: string[] = [];
    for (const path of paths.slice(0, SYSTEM_MAP_MAX_PATHS)) {
      if (used + path.length + 1 > budget) {
        truncated = true;
        break;
      }
      pathLines.push(path);
      used += path.length + 1;
      includedPaths += 1;
    }
    lines.push('', `### Пути, упомянутые в каноне (${pathLines.length} из ${paths.length})`);
    lines.push(...pathLines);
  }

  if (truncated || includedPaths < paths.length) {
    lines.push(
      '',
      'Карта обрезана по бюджету: список путей неполный. Не считай отсутствие пути доказательством того, что файла нет — проверь канон.',
    );
  }

  return lines.join('\n');
}

/**
 * Прочитать канон и собрать карту. Никогда не бросает: отсутствующий или
 * нечитаемый файл — пустая карта и предупреждение в лог, а не упавший запуск.
 * Канон необязателен, как и остальные источники данных ролей.
 */
export function buildSystemMap(): string {
  try {
    const absolute = join(process.cwd(), SYSTEM_MAP_DOC);
    const raw = readFileSync(absolute, 'utf8');
    const content = raw.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
    return extractSystemMap(content);
  } catch (error) {
    console.warn(
      '[agents/system-map] canonical map read failed:',
      error instanceof Error ? error.message.slice(0, 200) : error,
    );
    return '';
  }
}

/** Готовый блок для user-сообщения. Пустая карта не меняет промпт ни на символ. */
export function renderSystemMapBlock(map: string): string {
  const trimmed = map.trim();
  if (!trimmed) return '';
  return wrapUntrusted('SYSTEM_MAP', trimmed);
}
