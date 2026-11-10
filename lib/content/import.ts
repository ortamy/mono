import matter from 'gray-matter';

import type { ContentLanguage, ContentScheduleRule } from './types';
import {
  getZonedParts,
  isOnSchedule,
  localDateKeyFromValue,
  normalizeContentRule,
  slotStartForDateKey,
} from './schedule';

/**
 * Разбор MDX для одноразового импорта в Контент-центр.
 *
 * Модуль не пишет в БД: он превращает файлы в план, который проверяют тесты и
 * dry-run скрипта. Запись — отдельный шаг `scripts/import-content-center.mts`,
 * чтобы «разобрали» и «записали» можно было проверить раздельно.
 *
 * Импорт не пытается быть вторым редактором: после него источник правды —
 * Supabase, а файлы остаются fallback для статической сборки. Поэтому статусы
 * `draft`/`archived` не импортируются: это не опубликованный контент, и
 * тащить их в календарь публикаций нельзя.
 */

export type ImportedBlogStatus = 'active' | 'draft' | 'archived';

export interface ParsedBlogArticle {
  file: string;
  slug: string;
  title: string;
  /** Исходное значение `date` из frontmatter (строка/ISO). */
  dateValue: string;
  /** Локальная дата `YYYY-MM-DD` в timezone правила. */
  dateKey: string;
  /** UTC-инстант публикации: дата + 10:00 Тбилиси или явное время. */
  publishedAt: string;
  lang: ContentLanguage;
  status: ImportedBlogStatus;
  seoTitle: string;
  seoDescription: string;
  keywords: string[];
  cover: string;
  content: string;
  /** Дата не совпадает с днями правила (исторический off-cadence). */
  offSchedule: boolean;
}

export interface ContentImportRow extends ParsedBlogArticle {
  state: 'scheduled' | 'published';
  /** Для content_items.scheduled_for; совпадает с publishedAt. */
  scheduledFor: string;
}

export interface ContentImportSkip {
  file: string;
  reason: string;
}

export interface ContentImportPlan {
  rows: ContentImportRow[];
  skipped: ContentImportSkip[];
  duplicates: string[];
}

function asText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function asKeywords(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.map((item) => String(item).trim().toLowerCase()).filter(Boolean);
  }
  if (typeof value === 'string') {
    return value
      .split(',')
      .map((item) => item.trim().toLowerCase())
      .filter(Boolean);
  }
  return [];
}

function dateValueOf(value: unknown): string {
  if (value instanceof Date && Number.isFinite(value.getTime())) {
    return value.toISOString();
  }
  return asText(value);
}

/** Есть ли в значении явное время, а не только дата. */
function hasExplicitTime(value: string): boolean {
  return /T\d{2}:\d{2}/.test(value) || /^\d{4}-\d{2}-\d{2}\s+\d{1,2}:\d{2}/.test(value);
}

export interface ParseBlogOptions {
  now?: Date;
  rule?: Partial<ContentScheduleRule>;
}

/**
 * Один MDX → строка плана.
 *
 * Возвращает `null`, если файл нельзя импортировать (нет заголовка/даты,
 * битая дата). Причина попадает в отчёт скрипта, а не теряется молча.
 */
export function parseBlogArticle(
  file: string,
  raw: string,
  options: ParseBlogOptions = {},
): ParsedBlogArticle | null {
  const rule = normalizeContentRule(options.rule);
  let data: Record<string, unknown>;
  let content = '';

  try {
    const parsed = matter(raw);
    data = (parsed.data ?? {}) as Record<string, unknown>;
    content = parsed.content.trim();
  } catch {
    return null;
  }

  const title = asText(data.title);
  const dateValue = dateValueOf(data.date);
  if (!title || !dateValue) return null;

  const dateKey = localDateKeyFromValue(dateValue, rule.timezone);
  if (!dateKey) return null;

  const statusRaw = asText(data.status);
  const status: ImportedBlogStatus =
    statusRaw === 'draft' || statusRaw === 'archived' ? statusRaw : 'active';

  // Явное время (если оно есть) сохраняем как есть; дату без времени ставим
  // в слот правила — 10:00 Тбилиси, а не полночь UTC.
  const publishedAt = hasExplicitTime(dateValue)
    ? new Date(dateValue).toISOString()
    : slotStartForDateKey(dateKey, rule);

  const publishedParts = getZonedParts(new Date(publishedAt), rule.timezone);
  const expectedTime = rule.publishTime;
  const actualTime = `${String(publishedParts.hour).padStart(2, '0')}:${String(
    publishedParts.minute,
  ).padStart(2, '0')}`;

  return {
    file,
    slug: file.replace(/\.mdx?$/i, ''),
    title,
    dateValue,
    dateKey,
    publishedAt,
    lang: data.lang === 'en' ? 'en' : 'ru',
    status,
    seoTitle: asText(data.seo_title) || title.slice(0, 60),
    seoDescription:
      asText(data.seo_description) || asText(data.description),
    keywords: asKeywords(data.keywords),
    cover: asText(data.cover),
    content,
    offSchedule: !isOnSchedule(dateKey, rule) || actualTime !== expectedTime,
  };
}

/**
 * Набор файлов → план импорта.
 *
 * `now` передаётся явно, чтобы тест не зависел от календаря. Дубли slug
 * отбрасываются: один slug — одна статья, иначе upsert молча перезапишет
 * предыдущую.
 */
export function buildContentImportPlan(
  files: { file: string; raw: string }[],
  options: ParseBlogOptions = {},
): ContentImportPlan {
  const now = options.now ?? new Date();
  const rows: ContentImportRow[] = [];
  const skipped: ContentImportSkip[] = [];
  const duplicates: string[] = [];
  const seen = new Set<string>();

  for (const item of files) {
    const parsed = parseBlogArticle(item.file, item.raw, { ...options, now });
    if (!parsed) {
      skipped.push({ file: item.file, reason: 'нет заголовка или корректной даты' });
      continue;
    }
    if (parsed.status !== 'active') {
      skipped.push({ file: item.file, reason: `статус ${parsed.status}` });
      continue;
    }
    if (seen.has(parsed.slug)) {
      duplicates.push(parsed.slug);
      continue;
    }
    seen.add(parsed.slug);

    rows.push({
      ...parsed,
      state: Date.parse(parsed.publishedAt) <= now.getTime() ? 'published' : 'scheduled',
      scheduledFor: parsed.publishedAt,
    });
  }

  rows.sort((left, right) => Date.parse(left.publishedAt) - Date.parse(right.publishedAt));
  return { rows, skipped, duplicates };
}
