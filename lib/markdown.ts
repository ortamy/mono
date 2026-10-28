/**
 * Узкий markdown → HTML для блога.
 *
 * next-mdx-remote на Next 16 + React 18 валит prerender
 * («React Element from an older version»). Посты блога — обычный
 * markdown с GFM-таблицами, JSX в них нет, поэтому отдельный MDX-
 * рантайм не нужен.
 */

const H2 = 'mt-10 text-[24px] font-semibold tracking-[-0.5px] text-agentos-ink';
const H3 = 'mt-6 text-[18px] font-semibold text-agentos-ink';
const H4 = 'mt-5 text-[15px] font-semibold text-agentos-ink';
const P = 'mt-4 text-[16px] leading-[1.7] text-agentos-muted';
const LI = 'text-[16px] leading-[1.6]';
const UL = 'mt-4 list-disc space-y-2 pl-6 text-agentos-muted';
const OL = 'mt-4 list-decimal space-y-2 pl-6 text-agentos-muted';
const TH = 'border border-agentos-line bg-agentos-soft px-3 py-2 text-left font-semibold text-agentos-ink';
const TD = 'border border-agentos-line px-3 py-2 text-agentos-muted';
const A = 'text-agentos-ink underline underline-offset-4 hover:text-agentos-graphite';
const CODE = 'rounded bg-agentos-soft px-1.5 py-0.5 font-mono text-[13px] text-agentos-ink';
const PRE =
  'mt-5 overflow-x-auto rounded-agentos border border-agentos-line bg-agentos-soft p-4';
const CODE_BLOCK = 'font-mono text-[12.5px] leading-[1.65] text-agentos-ink';
const QUOTE =
  'mt-5 border-l-2 border-agentos-line pl-4 text-[15px] leading-[1.7] text-agentos-muted';
const HR = 'mt-8 border-agentos-line';

export function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function safeHref(href: string): string {
  const trimmed = href.trim();
  // Браузер вычищает табы и переводы строк из URL ДО разбора схемы
  // (WHATWG URL: «remove all ASCII tab or newline»), поэтому `java\tscript:`
  // иначе проходил проверку как относительная ссылка, а при клике исполнялся
  // как javascript:. Схему проверяем на той же нормализованной строке, что
  // увидит браузер: без C0-контролов и DEL.
  const normalized = trimmed.replace(/[\u0000-\u001F\u007F]/g, '');
  if (/^(https?:\/\/|\/|#|mailto:)/i.test(normalized)) return trimmed;
  // Относительные ссылки нужны документации: `../05-archive/...md`,
  // `01-product/PRICING.md`. Любую другую схему (javascript:, data:) режем.
  if (!/^[a-z][a-z0-9+.-]*:/i.test(normalized)) return trimmed;
  return '#';
}

function inline(text: string): string {
  const escaped = escapeHtml(text);
  return escaped
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_m, label: string, href: string) => {
      const safe = safeHref(href);
      const external = /^https?:\/\//i.test(safe);
      const attrs = external ? ' target="_blank" rel="noreferrer"' : '';
      return `<a href="${escapeHtml(safe)}" class="${A}"${attrs}>${label}</a>`;
    })
    .replace(/\*\*([^*]+)\*\*/g, '<strong class="font-semibold text-agentos-ink">$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>')
    .replace(/`([^`]+)`/g, `<code class="${CODE}">$1</code>`);
}

function isTableSeparator(line: string): boolean {
  return /^\|?[\s:|-]+\|[\s:|-]+\|?$/.test(line) && /---/.test(line);
}

function splitRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  return trimmed.split('|').map((cell) => cell.trim());
}

function renderTable(header: string, rows: string[]): string {
  const heads = splitRow(header);
  const body = rows.map(splitRow);
  const thead = heads.map((h) => `<th class="${TH}">${inline(h)}</th>`).join('');
  const tbody = body
    .map((cells) => `<tr>${cells.map((c) => `<td class="${TD}">${inline(c)}</td>`).join('')}</tr>`)
    .join('');
  return `<div class="mt-6 overflow-x-auto"><table class="w-full border-collapse text-[14px]"><thead><tr>${thead}</tr></thead><tbody>${tbody}</tbody></table></div>`;
}

type ListMarker = {
  indent: number;
  type: 'ul' | 'ol';
  text: string;
};

/**
 * Разметка пункта списка с учётом вложенности. Табуляция считается за 4
 * пробела, чтобы `\t- пункт` был вложенным, а не соседним.
 */
function listMarker(line: string): ListMarker | null {
  const match = /^(\s*)([-*]|\d+\.)\s+(.+)$/.exec(line);
  if (!match) return null;

  return {
    indent: match[1].replace(/\t/g, '    ').length,
    type: match[2].endsWith('.') ? 'ol' : 'ul',
    text: match[3],
  };
}

/**
 * Пункт списка в документации часто переносится на следующую строку с
 * отступом. Без склейки такой перенос превращался в отдельный абзац и разрывал
 * список. Вложенные списки (`  - ...`) собираются рекурсивно.
 */
function parseList(
  lines: string[],
  start: number,
  baseIndent: number,
): { html: string; next: number } {
  const first = listMarker(lines[start]);
  if (!first) return { html: '', next: start };

  const type = first.type;
  const items: string[] = [];
  let i = start;

  while (i < lines.length) {
    const line = lines[i];

    if (line.trim() === '') {
      // Пустая строка между пунктами не завершает список, если следующий
      // непустой пункт — тот же уровень и тип.
      let j = i + 1;
      while (j < lines.length && lines[j].trim() === '') j += 1;
      const nextMarker = j < lines.length ? listMarker(lines[j]) : null;
      if (nextMarker && nextMarker.indent === baseIndent && nextMarker.type === type) {
        i = j;
        continue;
      }
      break;
    }

    const marker = listMarker(line);
    if (!marker || marker.indent < baseIndent) break;

    if (marker.indent > baseIndent) {
      // Вложенный список без родительского пункта (битый markdown) — не теряем.
      const nested = parseList(lines, i, marker.indent);
      if (items.length) {
        items[items.length - 1] = items[items.length - 1].replace(
          /<\/li>$/,
          `${nested.html}</li>`,
        );
      }
      i = nested.next;
      continue;
    }

    if (marker.type !== type) break;

    let text = marker.text;
    let extra = '';
    i += 1;

    while (i < lines.length) {
      const next = lines[i];

      if (next.trim() === '') {
        let j = i + 1;
        while (j < lines.length && lines[j].trim() === '') j += 1;
        const nextMarker = j < lines.length ? listMarker(lines[j]) : null;
        if (nextMarker && nextMarker.indent === baseIndent && nextMarker.type === type) {
          i = j;
        }
        break;
      }

      const nextMarker = listMarker(next);
      if (nextMarker) {
        if (nextMarker.indent > baseIndent) {
          const nested = parseList(lines, i, nextMarker.indent);
          extra += nested.html;
          i = nested.next;
          continue;
        }
        break;
      }

      // Строка-продолжение: только с отступом. Иначе начинается новый блок.
      if (/^\s+/.test(next)) {
        text += ' ' + next.trim();
        i += 1;
        continue;
      }

      break;
    }

    items.push(`<li class="${LI}">${inline(text)}${extra}</li>`);
  }

  const tag = type === 'ol' ? 'ol' : 'ul';
  const cls = type === 'ol' ? OL : UL;
  return {
    html: `<${tag} class="${cls}">${items.join('')}</${tag}>`,
    next: i,
  };
}

/** Строка начинает новый блок, а не продолжает абзац. */
function isBlockStart(line: string, lines: string[], index: number): boolean {
  const trimmed = line.trim();
  if (!trimmed) return true;
  if (/^#{1,4}\s+\S/.test(trimmed)) return true;
  if (trimmed.startsWith('```')) return true;
  if (trimmed === '---' || trimmed === '***') return true;
  if (trimmed.startsWith('>')) return true;
  if (listMarker(line)) return true;
  if (
    trimmed.startsWith('|') &&
    index + 1 < lines.length &&
    isTableSeparator(lines[index + 1].trim())
  ) {
    return true;
  }
  return false;
}

/**
 * Рендерит markdown. Первый ATX-заголовок `#` пропускаем:
 * страница уже печатает заголовок как h1.
 *
 * Это узкий GFM-подмножество под документацию и блог: заголовки, абзацы,
 * списки с вложенностью и переносами, таблицы, цитаты и fenced code. Сырой HTML
 * всегда экранируется.
 */
export function markdownToHtml(source: string): string {
  const lines = source.replace(/\r\n/g, '\n').split('\n');
  const out: string[] = [];
  let i = 0;
  let skippedTitle = false;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!skippedTitle && /^#\s+\S/.test(trimmed) && !trimmed.startsWith('##')) {
      skippedTitle = true;
      i += 1;
      continue;
    }

    if (trimmed === '') {
      i += 1;
      continue;
    }

    if (trimmed === '---' || trimmed === '***') {
      out.push(`<hr class="${HR}" />`);
      i += 1;
      continue;
    }

    // Fenced code: содержимое не форматируем как markdown, только экранируем.
    // Иначе строки `**...**` и `<div>` внутри примеров превращались бы в разметку.
    if (trimmed.startsWith('```')) {
      const language = trimmed.slice(3).trim().replace(/[^a-z0-9-]/gi, '').slice(0, 24);
      i += 1;
      const code: string[] = [];
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        code.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1; // закрывающий fence
      const lang = language ? ` data-language="${escapeHtml(language)}"` : '';
      out.push(
        `<pre class="${PRE}"><code class="${CODE_BLOCK}"${lang}>${escapeHtml(code.join('\n'))}</code></pre>`,
      );
      continue;
    }

    // Цитаты: в документации ими помечены важные оговорки и решения.
    // Пустая строка внутри цитаты (`>`) разделяет абзацы, а не список.
    if (trimmed.startsWith('>')) {
      const quote: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quote.push(lines[i].trim().replace(/^>\s?/, ''));
        i += 1;
      }

      const paragraphs = quote
        .join('\n')
        .split(/\n\s*\n/)
        .map((paragraph) => paragraph.split('\n').map((part) => part.trim()).join(' '))
        .filter(Boolean);

      out.push(
        `<blockquote class="${QUOTE}">${paragraphs
          .map((paragraph) => `<p class="mt-2 first:mt-0">${inline(paragraph)}</p>`)
          .join('')}</blockquote>`,
      );
      continue;
    }

    if (trimmed.startsWith('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1].trim())) {
      const header = trimmed;
      i += 2;
      const rows: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        rows.push(lines[i].trim());
        i += 1;
      }
      out.push(renderTable(header, rows));
      continue;
    }

    if (trimmed.startsWith('#### ')) {
      out.push(`<h4 class="${H4}">${inline(trimmed.slice(5))}</h4>`);
      i += 1;
      continue;
    }
    if (trimmed.startsWith('### ')) {
      out.push(`<h3 class="${H3}">${inline(trimmed.slice(4))}</h3>`);
      i += 1;
      continue;
    }
    if (trimmed.startsWith('## ')) {
      out.push(`<h2 class="${H2}">${inline(trimmed.slice(3))}</h2>`);
      i += 1;
      continue;
    }
    if (trimmed.startsWith('# ')) {
      out.push(`<h2 class="${H2}">${inline(trimmed.slice(2))}</h2>`);
      i += 1;
      continue;
    }

    const marker = listMarker(line);
    if (marker) {
      const parsed = parseList(lines, i, marker.indent);
      out.push(parsed.html);
      i = parsed.next;
      continue;
    }

    // Абзац: склеиваем перенесённые строки, пока не начался новый блок.
    const paragraph: string[] = [trimmed];
    i += 1;
    while (i < lines.length && !isBlockStart(lines[i], lines, i)) {
      paragraph.push(lines[i].trim());
      i += 1;
    }
    out.push(`<p class="${P}">${inline(paragraph.join(' '))}</p>`);
  }

  return out.join('\n');
}
