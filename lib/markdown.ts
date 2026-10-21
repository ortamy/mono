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
const P = 'mt-4 text-[16px] leading-[1.7] text-agentos-muted';
const LI = 'text-[16px] leading-[1.6]';
const UL = 'mt-4 list-disc space-y-2 pl-6 text-agentos-muted';
const OL = 'mt-4 list-decimal space-y-2 pl-6 text-agentos-muted';
const TH = 'border border-agentos-line bg-agentos-soft px-3 py-2 text-left font-semibold text-agentos-ink';
const TD = 'border border-agentos-line px-3 py-2 text-agentos-muted';
const A = 'text-agentos-ink underline underline-offset-4 hover:text-agentos-graphite';
const CODE = 'rounded bg-agentos-soft px-1.5 py-0.5 font-mono text-[13px] text-agentos-ink';
const HR = 'mt-8 border-agentos-line';

export function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function safeHref(href: string): string {
  const trimmed = href.trim();
  if (/^(https?:\/\/|\/|#|mailto:)/i.test(trimmed)) return trimmed;
  return '#';
}

function inline(text: string): string {
  const escaped = escapeHtml(text);
  return escaped
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_m, label: string, href: string) => {
      return `<a href="${escapeHtml(safeHref(href))}" class="${A}">${label}</a>`;
    })
    .replace(/\*\*([^*]+)\*\*/g, '<strong class="font-semibold text-agentos-ink">$1</strong>')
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

/**
 * Рендерит markdown поста. Первый ATX-заголовок `#` пропускаем:
 * страница уже печатает post.title как h1.
 */
export function markdownToHtml(source: string): string {
  const lines = source.replace(/\r\n/g, '\n').split('\n');
  const out: string[] = [];
  let i = 0;
  let skippedTitle = false;
  let list: { type: 'ul' | 'ol'; items: string[] } | null = null;

  const flushList = () => {
    if (!list) return;
    const tag = list.type === 'ol' ? 'ol' : 'ul';
    const cls = list.type === 'ol' ? OL : UL;
    out.push(`<${tag} class="${cls}">${list.items.map((item) => `<li class="${LI}">${item}</li>`).join('')}</${tag}>`);
    list = null;
  };

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!skippedTitle && /^#\s+\S/.test(trimmed) && !/^##/.test(trimmed)) {
      skippedTitle = true;
      i += 1;
      continue;
    }

    if (trimmed === '') {
      flushList();
      i += 1;
      continue;
    }

    if (trimmed === '---' || trimmed === '***') {
      flushList();
      out.push(`<hr class="${HR}" />`);
      i += 1;
      continue;
    }

    if (trimmed.startsWith('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1].trim())) {
      flushList();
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

    const ol = trimmed.match(/^(\d+)\.\s+(.+)$/);
    if (ol) {
      if (list && list.type !== 'ol') flushList();
      if (!list) list = { type: 'ol', items: [] };
      list.items.push(inline(ol[2]));
      i += 1;
      continue;
    }

    const ul = trimmed.match(/^[-*]\s+(.+)$/);
    if (ul) {
      if (list && list.type !== 'ul') flushList();
      if (!list) list = { type: 'ul', items: [] };
      list.items.push(inline(ul[1]));
      i += 1;
      continue;
    }

    flushList();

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

    out.push(`<p class="${P}">${inline(trimmed)}</p>`);
    i += 1;
  }

  flushList();
  return out.join('\n');
}
