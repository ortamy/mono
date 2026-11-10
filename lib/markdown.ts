/**
 * Узкий markdown → HTML для блога.
 *
 * next-mdx-remote на Next 16 + React 18 валит prerender
 * («React Element from an older version»). Посты блога — обычный
 * markdown с GFM-таблицами, JSX в них нет, поэтому отдельный MDX-
 * рантайм не нужен.
 */

/**
 * Классы тела markdown. Вынесены в карту, а не в константы: блог рендерит
 * статью своим набором (крупный кегль, воздух между блоками), а документация,
 * обучение и админка — базовым. Раньше набор был один, и правка типографики
 * статьи молча меняла вид /admin/docs.
 */
export interface MarkdownStyles {
  h2: string;
  h3: string;
  h4: string;
  p: string;
  li: string;
  ul: string;
  ol: string;
  th: string;
  td: string;
  tableWrap: string;
  table: string;
  a: string;
  code: string;
  pre: string;
  codeBlock: string;
  quote: string;
  quoteP: string;
  hr: string;
}

/** Дефолт: документация, обучение, админка. Классы не трогаем без нужды. */
export const MARKDOWN_STYLES: MarkdownStyles = {
  h2: 'mt-10 text-[24px] font-semibold tracking-[-0.5px] text-agentos-ink',
  h3: 'mt-6 text-[18px] font-semibold text-agentos-ink',
  h4: 'mt-5 text-[15px] font-semibold text-agentos-ink',
  p: 'mt-4 text-[16px] leading-[1.7] text-agentos-muted',
  li: 'text-[16px] leading-[1.6]',
  ul: 'mt-4 list-disc space-y-2 pl-6 text-agentos-muted',
  ol: 'mt-4 list-decimal space-y-2 pl-6 text-agentos-muted',
  th: 'border border-agentos-line bg-agentos-soft px-3 py-2 text-left font-semibold text-agentos-ink',
  td: 'border border-agentos-line px-3 py-2 text-agentos-muted',
  tableWrap: 'mt-6 overflow-x-auto',
  table: 'w-full border-collapse text-[14px]',
  a: 'text-agentos-ink underline underline-offset-4 hover:text-agentos-graphite',
  code: 'rounded bg-agentos-soft px-1.5 py-0.5 font-mono text-[13px] text-agentos-ink',
  pre: 'mt-5 overflow-x-auto rounded-agentos border border-agentos-line bg-agentos-soft p-4',
  codeBlock: 'font-mono text-[12.5px] leading-[1.65] text-agentos-ink',
  quote: 'mt-5 border-l-2 border-agentos-line pl-4 text-[15px] leading-[1.7] text-agentos-muted',
  quoteP: 'mt-2 first:mt-0',
  hr: 'mt-8 border-agentos-line',
};

/**
 * Блог: роль-рамп вместо пикселей (docs/ui/RULES.md §8). Колонка статьи
 * 800-860 px, поэтому тело — 19 px/1.7, H2 — 30 px, воздух между блоками
 * больше базового.
 */
export const ARTICLE_MARKDOWN_STYLES: MarkdownStyles = {
  h2: 'mt-12 scroll-mt-24 text-h2 font-semibold text-agentos-ink',
  h3: 'mt-8 scroll-mt-24 text-h3-lg font-semibold text-agentos-ink',
  h4: 'mt-6 scroll-mt-24 text-h3 font-semibold text-agentos-ink',
  p: 'mt-6 text-article text-agentos-muted',
  li: 'text-article',
  ul: 'mt-6 list-disc space-y-3 pl-6 text-agentos-muted',
  ol: 'mt-6 list-decimal space-y-3 pl-6 text-agentos-muted',
  th: 'border border-agentos-line bg-agentos-soft px-3 py-2.5 text-left text-ui font-semibold text-agentos-ink',
  td: 'border border-agentos-line px-3 py-2.5 text-ui text-agentos-muted',
  tableWrap: 'mt-8 overflow-x-auto',
  table: 'w-full border-collapse text-ui',
  a: 'text-agentos-ink underline decoration-agentos-line underline-offset-4 transition-colors hover:text-agentos-graphite hover:decoration-agentos-graphite',
  code: 'rounded bg-agentos-soft px-1.5 py-0.5 font-mono text-small text-agentos-ink',
  pre: 'mt-8 overflow-x-auto rounded-agentos border border-agentos-line bg-agentos-soft p-4',
  codeBlock: 'font-mono text-small leading-relaxed text-agentos-ink',
  quote: 'mt-8 border-l-2 border-agentos-line pl-5 text-article text-agentos-muted',
  quoteP: 'mt-2 first:mt-0',
  hr: 'mt-10 border-agentos-line',
};

/**
 * Отчёт агента в кабинете: тот же markdown-контракт, что у статьи, но плотнее.
 *
 * Модалка и история — не колонка блога: 30-пиксельные H2 и 19-пиксельные
 * абзацы там разрывают экран. База — `ARTICLE_MARKDOWN_STYLES` (значит,
 * типографика остаётся общей), переопределены только размеры и цвета таблиц:
 * шапка приглушённая, тело — основным цветом, рамки — `agentos-line`.
 *
 * `pre`/`code` намеренно на `bg-agentos-bg`, а не `soft`: код-блок должен
 * читаться как отдельный листинг, а не как цитата.
 */
export const REPORT_MARKDOWN_STYLES: MarkdownStyles = {
  ...ARTICLE_MARKDOWN_STYLES,
  h2: 'mt-8 text-h3 font-semibold text-agentos-ink first:mt-0',
  h3: 'mt-6 text-[16px] font-semibold text-agentos-ink',
  h4: 'mt-5 text-[14px] font-semibold text-agentos-ink',
  p: 'mt-4 text-small leading-[1.7] text-agentos-ink',
  li: 'text-small leading-[1.6]',
  // Точки заменяет Check-иконка в рендерере; у ol номера остаются значимыми.
  ul: 'mt-4 list-none space-y-2 pl-0 text-agentos-ink',
  ol: 'mt-4 list-decimal space-y-2 pl-5 text-agentos-ink',
  // Только горизонтальные разделители: таблица читается как список, а не сетка.
  th: 'border-b border-agentos-line px-3 py-2 text-left text-meta font-semibold text-agentos-muted',
  td: 'border-b border-agentos-line px-3 py-2 text-small text-agentos-ink',
  tableWrap: 'mt-4 overflow-x-auto border-y border-agentos-line',
  table: 'w-full border-collapse text-small',
  a: 'text-agentos-ink underline decoration-agentos-line underline-offset-4 transition-colors hover:text-agentos-graphite hover:decoration-agentos-graphite',
  // Inline-код: мягкая поверхность, не чёрный терминал.
  code: 'rounded-control bg-agentos-soft px-1.5 py-0.5 font-mono text-small text-agentos-ink',
  // Fallback, если код-блок не поймал терминальный декоратор.
  pre: 'mt-4 overflow-x-auto rounded-control border border-agentos-line bg-agentos-ink p-3',
  // Пара ink/bg переворачивается вместе с темой: терминал остаётся контрастным.
  codeBlock: 'font-mono text-[12px] leading-[1.65] text-agentos-bg',
  // Цитаты в отчётах — предупреждения: акцентная полоса + мягкий фон.
  quote: 'mt-4 rounded-r-control border-l-4 border-agentos-warn bg-agentos-soft px-4 py-3 text-small leading-[1.7] text-agentos-muted',
  quoteP: 'mt-2 first:mt-0',
  hr: 'mt-6 border-agentos-line',
};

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

/**
 * Транслитерация для якорей заголовков. Та же таблица, что в `slugify`
 * (lib/blog-ai.ts), но здесь она про id внутри страницы, а не про адрес
 * статьи, поэтому модуль не зависит от генератора.
 */
const ANCHOR_TRANSLIT: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i',
  й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't',
  у: 'u', ф: 'f', х: 'h', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sch', ъ: '', ы: 'y', ь: '',
  э: 'e', ю: 'yu', я: 'ya',
};

/** Текст заголовка без markdown-разметки: для якоря и для оглавления. */
function headingText(markdown: string): string {
  return markdown
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[`*_]/g, '')
    .trim();
}

/** Латиница вместо кириллицы: ссылка на раздел остаётся читаемой. */
export function headingAnchor(text: string): string {
  const latin = headingText(text)
    .toLowerCase()
    .split('')
    .map((char) => ANCHOR_TRANSLIT[char] ?? char)
    .join('');
  return latin.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'section';
}

/** Уникальный id: повторный заголовок получает -2, -3. */
function withHeadingId(text: string, used: Map<string, number>): string {
  const base = headingAnchor(text);
  const count = (used.get(base) ?? 0) + 1;
  used.set(base, count);
  return count === 1 ? base : `${base}-${count}`;
}

function inline(text: string, styles: MarkdownStyles): string {
  const escaped = escapeHtml(text);
  return escaped
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_m, label: string, href: string) => {
      const safe = safeHref(href);
      const external = /^https?:\/\//i.test(safe);
      const attrs = external ? ' target="_blank" rel="noreferrer"' : '';
      return `<a href="${escapeHtml(safe)}" class="${styles.a}"${attrs}>${label}</a>`;
    })
    .replace(/\*\*([^*]+)\*\*/g, '<strong class="font-semibold text-agentos-ink">$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>')
    .replace(/`([^`]+)`/g, `<code class="${styles.code}">$1</code>`);
}

function isTableSeparator(line: string): boolean {
  return /^\|?[\s:|-]+\|[\s:|-]+\|?$/.test(line) && /---/.test(line);
}

function splitRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  return trimmed.split('|').map((cell) => cell.trim());
}

function renderTable(header: string, rows: string[], styles: MarkdownStyles): string {
  const heads = splitRow(header);
  const body = rows.map(splitRow);
  const thead = heads.map((h) => `<th class="${styles.th}">${inline(h, styles)}</th>`).join('');
  const tbody = body
    .map(
      (cells) =>
        `<tr>${cells.map((c) => `<td class="${styles.td}">${inline(c, styles)}</td>`).join('')}</tr>`,
    )
    .join('');
  return `<div class="${styles.tableWrap}"><table class="${styles.table}"><thead><tr>${thead}</tr></thead><tbody>${tbody}</tbody></table></div>`;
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
  styles: MarkdownStyles,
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
      const nested = parseList(lines, i, marker.indent, styles);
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
          const nested = parseList(lines, i, nextMarker.indent, styles);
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

    items.push(`<li class="${styles.li}">${inline(text, styles)}${extra}</li>`);
  }

  const tag = type === 'ol' ? 'ol' : 'ul';
  const cls = type === 'ol' ? styles.ol : styles.ul;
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
 *
 * `styles` — набор классов: блог передаёт ARTICLE_MARKDOWN_STYLES, остальные
 * вызовы остаются на дефолте. Заголовки получают `id` (транслит + `-2` при
 * повторе) — на них ссылается оглавление статьи.
 */
export function markdownToHtml(
  source: string,
  styles: MarkdownStyles = MARKDOWN_STYLES,
): string {
  const lines = source.replace(/\r\n/g, '\n').split('\n');
  const out: string[] = [];
  const usedHeadingIds = new Map<string, number>();
  let i = 0;
  let skippedTitle = false;

  const heading = (tag: 'h2' | 'h3' | 'h4', markdown: string): string => {
    const id = withHeadingId(markdown, usedHeadingIds);
    return `<${tag} id="${id}" class="${styles[tag]}">${inline(markdown, styles)}</${tag}>`;
  };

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
      out.push(`<hr class="${styles.hr}" />`);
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
        `<pre class="${styles.pre}"><code class="${styles.codeBlock}"${lang}>${escapeHtml(code.join('\n'))}</code></pre>`,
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
        `<blockquote class="${styles.quote}">${paragraphs
          .map((paragraph) => `<p class="${styles.quoteP}">${inline(paragraph, styles)}</p>`)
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
      out.push(renderTable(header, rows, styles));
      continue;
    }

    if (trimmed.startsWith('#### ')) {
      out.push(heading('h4', trimmed.slice(5)));
      i += 1;
      continue;
    }
    if (trimmed.startsWith('### ')) {
      out.push(heading('h3', trimmed.slice(4)));
      i += 1;
      continue;
    }
    if (trimmed.startsWith('## ')) {
      out.push(heading('h2', trimmed.slice(3)));
      i += 1;
      continue;
    }
    if (trimmed.startsWith('# ')) {
      out.push(heading('h2', trimmed.slice(2)));
      i += 1;
      continue;
    }

    const marker = listMarker(line);
    if (marker) {
      const parsed = parseList(lines, i, marker.indent, styles);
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
    out.push(`<p class="${styles.p}">${inline(paragraph.join(' '), styles)}</p>`);
  }

  return out.join('\n');
}

/** Заголовок статьи, собранный из HTML: якорь и подпись для оглавления. */
export interface MarkdownHeading {
  id: string;
  text: string;
}

function decodeEntities(value: string): string {
  return value
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

/**
 * Оглавление по готовому HTML. Собирается не из markdown, а из рендера:
 * так подпись всегда совпадает с тем, что видит читатель, а якоря — те же,
 * что проставил `markdownToHtml`.
 */
export function tableOfContents(html: string, level: 2 | 3 = 2): MarkdownHeading[] {
  const headings: MarkdownHeading[] = [];
  const pattern = new RegExp(`<h${level} id="([^"]+)"[^>]*>([\\s\\S]*?)</h${level}>`, 'g');
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(html)) !== null) {
    const text = decodeEntities(match[2].replace(/<[^>]*>/g, '')).trim();
    if (text) headings.push({ id: match[1], text });
  }

  return headings;
}
