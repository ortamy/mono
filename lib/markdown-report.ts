import { escapeHtml } from './markdown';

/**
 * Пост-обработка HTML отчёта агента.
 *
 * Парсер (`lib/markdown.ts`) не меняем: он отдаёт предсказуемый GFM-HTML.
 * Здесь — только слой представления: иконки заголовков и списков, статусные
 * бейджи и HTTP-методы в таблицах, терминальный вид код-блоков и callout для
 * приоритетных правок. Модуль чистый (без React/DOM), поэтому его проверяют
 * тесты, а `markdown-renderer.tsx` только портирует иконки в плейсхолдеры.
 *
 * Безопасность: вход уже экранирован `markdownToHtml`; все обёртки — наши
 * статические теги. Единственная подстановка из HTML — innerHTML ячеек,
 * который тоже экранирован парсером.
 */

const GREEN_BADGE =
  'border border-agentos-upLine bg-agentos-upSoft text-agentos-upText';
const RED_BADGE =
  'border border-agentos-downLine bg-agentos-downSoft text-agentos-down';

const GREEN_STATUS = /^(ok|confirmed|success|done|resolved|passed|active)$/i;
const RED_STATUS = /^(cancelled|canceled|error|failed|timeout|rejected|revoked)$/i;
const HTTP_METHOD = /^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\b/i;

const HEADING_ICONS: ReadonlyArray<{ pattern: RegExp; icon: string }> = [
  // «Карта намерений и действий», «Intent map».
  { pattern: /(карт|намерен|map|intent)/i, icon: 'map' },
  // «Что проверено», «Результат», «Findings».
  { pattern: /(что проверено|проверено|результат|checked|result|findings)/i, icon: 'check' },
  // «Три приоритетные правки», «Рекомендации», «Fixes».
  { pattern: /(правк|рекомендац|recommend|fix|improvement)/i, icon: 'wrench' },
];

const CALLOUT_HEADING =
  /(три приоритетные правки|приоритетные правки|рекомендации|важное|внимание|priority fixes|recommendations|important)/i;

function decodeEntities(value: string): string {
  return value
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

/** Текст из HTML-фрагмента без тегов: для проверки ключевых слов и статусов. */
function plain(html: string): string {
  return decodeEntities(html.replace(/<[^>]*>/g, '')).trim();
}

function headingIcon(html: string): string | null {
  const text = plain(html);
  for (const candidate of HEADING_ICONS) {
    if (candidate.pattern.test(text)) return candidate.icon;
  }
  return null;
}

function decorateHeadings(html: string): string {
  return html.replace(
    /<h([23])\b([^>]*)>([\s\S]*?)<\/h\1>/g,
    (match, level: string, attrs: string, inner: string) => {
      if (inner.includes('data-report-icon')) return match;
      const icon = headingIcon(inner);
      if (!icon) return match;
      return `<h${level}${attrs}><span class="report-heading-icon" data-report-icon="${icon}" aria-hidden="true"></span>${inner}</h${level}>`;
    },
  );
}

function decorateLists(html: string): string {
  return html.replace(/<li\b([^>]*)>/g, (match, attrs: string) => {
    if (attrs.includes('report-li')) return match;
    const nextAttrs = /\bclass="([^"]*)"/.test(attrs)
      ? attrs.replace(/\bclass="([^"]*)"/, 'class="$1 report-li"')
      : `${attrs} class="report-li"`;
    return `<li${nextAttrs}><span class="report-li-icon" data-report-icon="check-small" aria-hidden="true"></span>`;
  });
}

function statusBadge(content: string): string {
  const text = plain(content);
  if (!text) return content;

  const tone = GREEN_STATUS.test(text)
    ? GREEN_BADGE
    : RED_STATUS.test(text)
      ? RED_BADGE
      : null;
  if (!tone) return content;

  return `<span class="inline-flex items-center rounded-full px-2 py-0.5 font-mono text-[11px] ${tone}">${content.trim()}</span>`;
}

function actionChip(content: string): string {
  const text = plain(content);
  if (!HTTP_METHOD.test(text)) return content;
  // `GET`/`POST` уже в inline-code: двойная серая плашка не нужна.
  if (content.includes('<code')) return content;
  return `<span class="inline-flex rounded-control bg-agentos-soft px-1.5 py-0.5 font-mono text-[11px] text-agentos-ink">${content.trim()}</span>`;
}

function decorateTable(table: string): string {
  const head = /<thead>([\s\S]*?)<\/thead>/.exec(table)?.[1];
  const body = /<tbody>([\s\S]*?)<\/tbody>/.exec(table)?.[1];
  if (!head || !body) return table;

  const headers = Array.from(head.matchAll(/<th\b[^>]*>([\s\S]*?)<\/th>/g), (match) =>
    plain(match[1]).toLowerCase(),
  );
  const stateIndex = headers.findIndex((header) => /(состояни|state|status)/.test(header));
  const actionIndex = headers.findIndex((header) => /(действи|action|метод|method)/.test(header));
  if (stateIndex < 0 && actionIndex < 0) return table;

  const decoratedBody = body.replace(/<tr>([\s\S]*?)<\/tr>/g, (row, cells: string) => {
    let index = 0;
    const nextCells = cells.replace(
      /<td\b([^>]*)>([\s\S]*?)<\/td>/g,
      (_cell, attrs: string, content: string) => {
        const current = index;
        index += 1;
        if (current === stateIndex) return `<td${attrs}>${statusBadge(content)}</td>`;
        if (current === actionIndex) return `<td${attrs}>${actionChip(content)}</td>`;
        return `<td${attrs}>${content}</td>`;
      },
    );
    return `<tr>${nextCells}</tr>`;
  });

  // Функция-замена, а не строка: `$` в отчёте не должен трактоваться как группа.
  return table.replace(/<tbody>[\s\S]*?<\/tbody>/, () => `<tbody>${decoratedBody}</tbody>`);
}

function decorateCodeBlock(
  _match: string,
  _preAttrs: string,
  codeAttrs: string,
  code: string,
): string {
  const language = /data-language="([^"]*)"/.exec(codeAttrs)?.[1] ?? '';
  const label = language ? `Terminal · ${escapeHtml(language)}` : 'Terminal';

  return [
    // Терминал — инверсная пара: `ink`/`bg` переворачиваются вместе с темой,
    // поэтому белый текст на чёрном фоне остаётся читаемым и в dark mode.
    '<div class="report-terminal mt-4 overflow-hidden rounded-control border border-agentos-line bg-agentos-ink">',
    '<div class="flex items-center justify-between gap-3 border-b border-agentos-line px-3 py-1.5">',
    `<span class="font-mono text-[10px] uppercase tracking-[0.14em] text-agentos-muted">${label}</span>`,
    '<span class="font-mono text-[10px] text-agentos-subtle">code</span>',
    '</div>',
    '<pre class="overflow-x-auto p-3"><code class="block whitespace-pre font-mono text-[12px] leading-[1.65] text-agentos-bg">',
    code,
    '</code></pre>',
    '</div>',
  ].join('');
}

function decorateCallouts(html: string): string {
  return html.replace(
    /(<h2\b[^>]*>[\s\S]*?<\/h2>)([\s\S]*?)(?=<h2\b|$)/g,
    (match, heading: string, body: string) => {
      if (!CALLOUT_HEADING.test(plain(heading))) return match;
      return `<section class="report-callout mt-6 rounded-agentos border border-agentos-line border-l-4 border-l-agentos-warn bg-agentos-soft p-4 sm:p-5">${heading}${body}</section>`;
    },
  );
}

/**
 * Превратить HTML парсера в HTML отчёта.
 *
 * Порядок важен: таблицы и код украшаются до callout-обёртки, чтобы секция
 * «Три приоритетные правки» уже содержала готовые бейджи и терминал.
 */
export function decorateReportHtml(html: string): string {
  let out = html;
  out = out.replace(/<table\b[\s\S]*?<\/table>/g, decorateTable);
  out = out.replace(
    /<pre\b([^>]*)><code\b([^>]*)>([\s\S]*?)<\/code><\/pre>/g,
    decorateCodeBlock,
  );
  out = decorateHeadings(out);
  out = decorateLists(out);
  out = decorateCallouts(out);
  return out;
}
