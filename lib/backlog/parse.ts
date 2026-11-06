import { posix } from 'node:path';

import { markdownToHtml } from '../markdown';
import type {
  BacklogItemMeta,
  BacklogItemView,
  BacklogMeta,
  BacklogPayload,
  BacklogStatus,
} from './types';

/**
 * Сборка бэклога из markdown и индекса.
 *
 * Модуль намеренно чистый: получает markdown строкой, не читает `fs`. Это
 * позволяет тестировать извлечение секций, переписывание ссылок и экранирование
 * без поднятия Next и без реального файла. Чтение файла — в `server.ts`.
 *
 * Контракт:
 *   • H2 в markdown — граница пункта; тело — до следующего H2;
 *   • заголовок пункта в тело не попадает (он уже есть в метаданных);
 *   • относительные `.md`-ссылки переписываются в docs-читалку;
 *   • исходный HTML экранируется `markdownToHtml`, поэтому вставка безопасна.
 */

/** Канонический адрес docs-читалки; старый `/docs` отдаёт 301. */
export const DOCS_BASE = '/admin/docs';

export interface BuildBacklogOptions {
  /** Индекс пунктов. */
  items: BacklogItemMeta[];
  /** Путь к markdown от корня проекта; нужен для резолва относительных ссылок. */
  sourceDoc: string;
  /** Запасная дата, если в шапке документа её нет. */
  fallbackUpdatedAt?: string;
}

function normalizeHeading(value: string): string {
  return value
    .replace(/\*\*/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

interface SectionResult {
  body: string | null;
  warning?: string;
}

/** Вырезает тело H2-секции по точному заголовку. */
export function extractSection(markdown: string, heading: string): SectionResult {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const target = normalizeHeading(heading);
  const starts: number[] = [];

  for (let index = 0; index < lines.length; index += 1) {
    const match = /^##\s+(.+?)\s*$/.exec(lines[index]);
    if (match && normalizeHeading(match[1]) === target) starts.push(index);
  }

  if (starts.length === 0) {
    return { body: null, warning: `Секция «${heading}» не найдена в источнике.` };
  }

  const start = starts[0];
  let end = lines.length;
  for (let index = start + 1; index < lines.length; index += 1) {
    if (/^##\s+/.test(lines[index])) {
      end = index;
      break;
    }
  }

  const body = lines.slice(start + 1, end).join('\n').trim();
  const warning =
    starts.length > 1 ? `Секция «${heading}» встречается ${starts.length} раза; взята первая.` : undefined;

  return { body, warning };
}

function decodeHtmlEntities(value: string): string {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

function docSlug(doc: string): string {
  return doc.replace(/^docs\//, '').replace(/\.md$/i, '');
}

function rewriteHref(href: string, sourceDoc: string): string {
  const decoded = decodeHtmlEntities(href);

  if (/^(https?:|mailto:|tel:|#)/i.test(decoded)) return href;

  if (decoded === '/docs' || decoded.startsWith('/docs#')) {
    return `${DOCS_BASE}${decoded.slice('/docs'.length)}`;
  }

  const [target] = decoded.split('#');
  if (!/\.md$/i.test(target)) return href;

  const resolved = posix.normalize(posix.join(posix.dirname(sourceDoc), target));
  return `${DOCS_BASE}#${docSlug(resolved)}`;
}

/** Переписывает ссылки в готовом HTML, не трогая внешние и якорные. */
export function rewriteDocLinks(html: string, sourceDoc: string): string {
  return html.replace(/href="([^"]*)"/g, (_match, href: string) => {
    const next = rewriteHref(href, sourceDoc);
    const safe = next.replace(/&(?!amp;|quot;|#39;|lt;|gt;)/g, '&amp;').replace(/"/g, '&quot;');
    return `href="${safe}"`;
  });
}

/** Markdown → plain text для поиска; не претендует на полноту GFM. */
export function toSearchText(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/^\s*\d+\.\s+/gm, '')
    .replace(/^\s*>\s?/gm, '')
    .replace(/[*_|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function readUpdatedAt(markdown: string): string | undefined {
  const match = /(?:\*\*)?Дата обновления:(?:\*\*)?\s*([0-9]{4}-[0-9]{2}-[0-9]{2})/.exec(markdown);
  return match?.[1];
}

function countByStatus(items: BacklogItemMeta[]): Record<BacklogStatus, number> {
  const counts: Record<BacklogStatus, number> = {
    done: 0,
    in_progress: 0,
    todo: 0,
    icebox: 0,
  };
  for (const item of items) counts[item.status] += 1;
  return counts;
}

/**
 * Собирает DTO бэклога. Не бросает на отсутствующей секции: возвращает
 * `warnings[]`, чтобы админка показала сигнал, а не пустой экран. Тест всё
 * равно падает — тихая деградация не должна доезжать до продакшна.
 */
export function buildBacklog(markdown: string, options: BuildBacklogOptions): BacklogPayload {
  const { items, sourceDoc, fallbackUpdatedAt } = options;
  const warnings: string[] = [];

  const views: BacklogItemView[] = items.map((item) => {
    const { source, ...base } = item;
    void source;
    const { body, warning: sectionWarning } = extractSection(markdown, item.source.h2);
    if (sectionWarning) warnings.push(sectionWarning);

    if (!body) {
      warnings.push(`Пункт «${item.id}»: пустое тело секции «${item.source.h2}».`);
      return {
        ...base,
        bodyHtml: '',
        searchText: '',
        sourceHref: `${DOCS_BASE}#${docSlug(sourceDoc)}`,
        sourceLabel: `${posix.basename(sourceDoc)} → ${item.source.h2}`,
      };
    }

    const searchText = [
      item.title,
      item.summary,
      item.status,
      item.type,
      item.priority,
      ...item.tags,
      toSearchText(body),
    ]
      .join(' ')
      .toLocaleLowerCase('ru')
      .replace(/ё/g, 'е')
      .replace(/\s+/g, ' ')
      .trim();

    return {
      ...base,
      bodyHtml: rewriteDocLinks(markdownToHtml(body), sourceDoc),
      searchText,
      sourceHref: `${DOCS_BASE}#${docSlug(sourceDoc)}`,
      sourceLabel: `${posix.basename(sourceDoc)} → ${item.source.h2}`,
    };
  });

  const meta: BacklogMeta = {
    updatedAt: readUpdatedAt(markdown) ?? fallbackUpdatedAt,
    total: views.length,
    counts: countByStatus(items),
    warnings,
  };

  return { items: views, meta, markdown };
}
