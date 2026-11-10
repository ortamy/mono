import fs from 'node:fs';
import path from 'node:path';

import type { SupabaseClient } from '@supabase/supabase-js';

import { serviceClient } from '@/lib/store/supabase';
import { buildContentImportPlan } from '@/lib/content/import';
import {
  getCalendarWeeks,
  getZonedParts,
  normalizeContentRule,
  slotStartForDateKey,
} from '@/lib/content/schedule';
import type {
  ContentCenterPayload,
  ContentItem,
  ContentLanguage,
  ContentPublishedRow,
  ContentReviewState,
  ContentScheduleRule,
  ContentSlot,
} from '@/lib/content/types';

/**
 * Данные Контент-центра для админки.
 *
 * Серверный модуль: читает Supabase и, если миграция 116 ещё не применена или
 * база недоступна, честно падает в fallback из `content/blog` + `blog_posts`.
 * Fallback не «делает вид, что всё хорошо»: в payload есть `source` и
 * `warning`, а UI показывает баннер.
 *
 * Почему не в `lib/admin/content-calendar.ts`: старый модуль читал только
 * файлы и остаётся для обратной совместимости. Новый центр — про очередь,
 * слоты и публичную дату; смешивать их в одном файле значило бы снова
 * получить два источника правды в одном месте.
 */

const WORKSPACE = process.cwd();
const BLOG_DIR = path.join(WORKSPACE, 'content', 'blog');

interface ScheduleRow {
  timezone?: string | null;
  weekdays?: number[] | null;
  publish_time?: string | null;
  lead_time_hours?: number | null;
  min_lead_hours?: number | null;
  review_deadline_hours?: number | null;
  max_per_week?: number | null;
  auto_publish?: boolean | null;
  require_review?: boolean | null;
  paused_until?: string | null;
  last_tick_at?: string | null;
}

interface ItemRow {
  id?: string;
  state?: string | null;
  title?: string | null;
  slug?: string | null;
  lang?: string | null;
  niche?: string | null;
  audience?: string | null;
  keyword?: string | null;
  keywords?: string[] | null;
  angle?: string | null;
  topic_cluster?: string | null;
  mode?: string | null;
  priority?: number | null;
  scheduled_for?: string | null;
  content_state?: string | null;
  review_state?: string | null;
  article_slug?: string | null;
  attempts?: number | null;
  last_error_code?: string | null;
  last_error_message?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
}

interface PostRow {
  slug?: string | null;
  title?: string | null;
  lang?: string | null;
  status?: string | null;
  published_at?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  review_status?: string | null;
}

function isoOrNull(value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function langOf(value: unknown): ContentLanguage {
  return value === 'en' ? 'en' : 'ru';
}

function stateOf(value: unknown): ContentItem['state'] {
  return value === 'queued' ||
    value === 'draft' ||
    value === 'scheduled' ||
    value === 'published' ||
    value === 'failed' ||
    value === 'archived'
    ? value
    : 'idea';
}

function contentStateOf(value: unknown): ContentItem['contentState'] {
  return value === 'generating' || value === 'ready' ? value : 'none';
}

function reviewStateOf(value: unknown): ContentReviewState {
  return value === 'pending' || value === 'passed' || value === 'failed'
    ? value
    : 'not_required';
}

function ruleFromRow(row: ScheduleRow | null): ContentScheduleRule {
  return normalizeContentRule({
    timezone: row?.timezone ?? undefined,
    weekdays: Array.isArray(row?.weekdays) ? row.weekdays : undefined,
    publishTime: row?.publish_time?.slice(0, 5) ?? undefined,
    leadTimeHours: row?.lead_time_hours ?? undefined,
    minLeadHours: row?.min_lead_hours ?? undefined,
    reviewDeadlineHours: row?.review_deadline_hours ?? undefined,
    maxPerWeek: row?.max_per_week ?? undefined,
    autoPublish: row?.auto_publish ?? undefined,
    requireReview: row?.require_review ?? undefined,
    pausedUntil: row?.paused_until ?? null,
  });
}

function itemFromRow(row: ItemRow, post: PostRow | null): ContentItem {
  return {
    id: text(row.id) || `db:${text(row.slug) || text(row.title)}`,
    state: stateOf(row.state),
    title: text(row.title),
    slug: text(row.slug) || null,
    lang: langOf(row.lang),
    niche: text(row.niche) || null,
    audience: text(row.audience) || null,
    keyword: text(row.keyword) || null,
    keywords: Array.isArray(row.keywords) ? row.keywords.map(String) : [],
    angle: text(row.angle) || null,
    topicCluster: text(row.topic_cluster) || null,
    mode: row.mode === 'auto' ? 'auto' : 'review',
    priority: typeof row.priority === 'number' ? row.priority : 0,
    scheduledFor: isoOrNull(row.scheduled_for),
    contentState: contentStateOf(row.content_state),
    reviewState: reviewStateOf(row.review_state),
    articleSlug: text(row.article_slug) || null,
    attempts: typeof row.attempts === 'number' ? row.attempts : 0,
    lastErrorCode: text(row.last_error_code) || null,
    lastErrorMessage: text(row.last_error_message) || null,
    createdAt: isoOrNull(row.created_at) ?? new Date(0).toISOString(),
    updatedAt: isoOrNull(row.updated_at) ?? new Date(0).toISOString(),
    publishedAt: isoOrNull(post?.published_at) ?? null,
  };
}

function postPublishedAt(post: PostRow): string {
  return (
    isoOrNull(post.published_at) ??
    isoOrNull(post.created_at) ??
    new Date(0).toISOString()
  );
}

function publishedRowsFromPosts(posts: PostRow[], now: Date): ContentPublishedRow[] {
  return posts
    .filter((post) => post.status === 'active')
    .map((post) => {
      const publishedAt = postPublishedAt(post);
      return {
        slug: text(post.slug),
        title: text(post.title),
        lang: langOf(post.lang),
        publishedAt,
        state: Date.parse(publishedAt) <= now.getTime() ? 'published' : 'scheduled',
      } as ContentPublishedRow;
    })
    .filter((post) => Boolean(post.slug && post.title));
}

/** Общая сборка payload из уже готовых элементов. */
function isOffScheduleInstant(value: string, rule: ContentScheduleRule): boolean {
  const ms = Date.parse(value);
  if (!Number.isFinite(ms)) return true;
  const local = getZonedParts(new Date(ms), rule.timezone);
  const [hour, minute] = rule.publishTime.split(':').map(Number);
  return (
    !rule.weekdays.includes(local.weekday) ||
    local.hour !== hour ||
    local.minute !== minute
  );
}

function assemblePayload(input: {
  rule: ContentScheduleRule;
  items: ContentItem[];
  published: ContentPublishedRow[];
  now: Date;
  source: ContentCenterPayload['source'];
  warning: string | null;
}): ContentCenterPayload {
  const weeks = getCalendarWeeks(input.rule, { now: input.now, weeks: 4 });

  const offSchedule = input.items.filter(
    (item) =>
      item.state === 'scheduled' &&
      item.scheduledFor !== null &&
      isOffScheduleInstant(item.scheduledFor, input.rule),
  );

  const nextScheduled = input.items
    .filter(
      (item) =>
        item.state === 'scheduled' &&
        item.scheduledFor !== null &&
        Date.parse(item.scheduledFor) >= input.now.getTime(),
    )
    .sort((left, right) => Date.parse(left.scheduledFor!) - Date.parse(right.scheduledFor!))[0];

  const nextEmpty = weeks
    .flatMap((week) => week.slots)
    .find((slot) => !slot.isTooSoon)?.startsAt;

  const published = input.published
    .filter((row) => row.state === 'published')
    .sort((left, right) => Date.parse(right.publishedAt) - Date.parse(left.publishedAt));

  const thirtyDaysAgo = input.now.getTime() - 30 * 24 * 60 * 60 * 1000;

  return {
    ok: true,
    source: input.source,
    warning: input.warning,
    rule: input.rule,
    items: input.items,
    published,
    weeks,
    offSchedule,
    stats: {
      inbox: input.items.filter((item) => item.state === 'idea' || item.state === 'queued')
        .length,
      attention: input.items.filter(
        (item) => item.state === 'failed' || item.reviewState === 'failed',
      ).length,
      published30d: published.filter((row) => Date.parse(row.publishedAt) >= thirtyDaysAgo)
        .length,
      nextAt: nextScheduled?.scheduledFor ?? nextEmpty ?? null,
    },
  };
}

async function readDb(
  client: SupabaseClient,
  now: Date,
): Promise<ContentCenterPayload> {
  const [scheduleResult, itemsResult, postsResult] = await Promise.all([
    client.from('content_schedule').select('*').eq('id', 1).maybeSingle(),
    client.from('content_items').select('*').order('created_at', { ascending: false }).limit(500),
    client
      .from('blog_posts')
      .select(
        'slug,title,lang,status,published_at,created_at,updated_at,review_status',
      )
      .order('published_at', { ascending: false })
      .limit(500),
  ]);

  if (scheduleResult.error) throw new Error(scheduleResult.error.message);
  if (itemsResult.error) throw new Error(itemsResult.error.message);
  if (postsResult.error) throw new Error(postsResult.error.message);

  const rule = ruleFromRow((scheduleResult.data ?? null) as ScheduleRow | null);
  const posts = (postsResult.data ?? []) as PostRow[];
  const postBySlug = new Map(posts.map((post) => [text(post.slug), post]));
  const items = ((itemsResult.data ?? []) as ItemRow[]).map((row) =>
    itemFromRow(row, postBySlug.get(text(row.article_slug)) ?? null),
  );

  return assemblePayload({
    rule,
    items,
    published: publishedRowsFromPosts(posts, now),
    now,
    source: 'db',
    warning: null,
  });
}

function fileItems(now: Date, rule: ContentScheduleRule): ContentItem[] {
  if (!fs.existsSync(BLOG_DIR)) return [];
  const files = fs
    .readdirSync(BLOG_DIR)
    .filter((file) => /\.mdx?$/i.test(file))
    .map((file) => ({ file, raw: fs.readFileSync(path.join(BLOG_DIR, file), 'utf8') }));
  const plan = buildContentImportPlan(files, { now, rule });

  return plan.rows.map((row) => ({
    id: `file:${row.slug}`,
    state: row.state,
    title: row.title,
    slug: row.slug,
    lang: row.lang,
    niche: null,
    audience: null,
    keyword: row.keywords[0] ?? null,
    keywords: row.keywords,
    angle: null,
    topicCluster: null,
    mode: 'review',
    priority: 0,
    scheduledFor: row.scheduledFor,
    contentState: 'ready',
    reviewState: 'passed',
    articleSlug: row.slug,
    attempts: 0,
    lastErrorCode: null,
    lastErrorMessage: null,
    createdAt: row.publishedAt,
    updatedAt: row.publishedAt,
    publishedAt: row.publishedAt,
  }));
}

async function readFallback(
  now: Date,
  client: SupabaseClient | null,
  reason: string | null,
): Promise<ContentCenterPayload> {
  const rule = normalizeContentRule();
  let posts: PostRow[] = [];
  let dbAvailable = false;

  if (client) {
    try {
      // Без published_at: fallback должен работать и до миграции 116. Дату
      // берём из created_at, как жил блог до появления колонки.
      const { data, error } = await client
        .from('blog_posts')
        .select('slug,title,lang,status,created_at,updated_at,review_status')
        .order('created_at', { ascending: false })
        .limit(500);
      if (!error && data) {
        posts = data as PostRow[];
        dbAvailable = true;
      }
    } catch {
      // Fallback остаётся файловым; предупреждение ниже объяснит почему.
    }
  }

  const files = fileItems(now, rule);
  const dbSlugs = new Set(posts.map((post) => text(post.slug)));
  const items = [
    ...posts.flatMap((post) => {
      const slug = text(post.slug);
      if (!slug) return [];
      const publishedAt = postPublishedAt(post);
      const active = post.status === 'active';
      const state: ContentItem['state'] = active
        ? Date.parse(publishedAt) <= now.getTime()
          ? 'published'
          : 'scheduled'
        : 'draft';
      return [
        {
          id: `db:${slug}`,
          state,
          title: text(post.title),
          slug,
          lang: langOf(post.lang),
          niche: null,
          audience: null,
          keyword: null,
          keywords: [],
          angle: null,
          topicCluster: null,
          mode: 'review',
          priority: 0,
          scheduledFor: active ? publishedAt : null,
          contentState: 'ready',
          reviewState:
            post.review_status === 'pass'
              ? 'passed'
              : post.review_status === 'fail'
                ? 'failed'
                : 'not_required',
          articleSlug: slug,
          attempts: 0,
          lastErrorCode: null,
          lastErrorMessage: null,
          createdAt: isoOrNull(post.created_at) ?? publishedAt,
          updatedAt: isoOrNull(post.updated_at) ?? publishedAt,
          publishedAt,
        } satisfies ContentItem,
      ];
    }),
    ...files.filter((item) => !dbSlugs.has(item.slug ?? '')),
  ];

  const published = [
    ...publishedRowsFromPosts(posts, now),
    ...files
      .filter((item) => item.state === 'published' && !dbSlugs.has(item.slug ?? ''))
      .map((item) => ({
        slug: item.slug ?? '',
        title: item.title,
        lang: item.lang,
        publishedAt: item.publishedAt ?? item.scheduledFor ?? new Date(0).toISOString(),
        state: 'published' as const,
      })),
  ];

  const warning = reason
    ? 'Миграция 116 ещё не применена — собрали экран из blog_posts и content/blog. Примените supabase/migrations/116_content_center.sql, чтобы включить очередь и слоты.'
    : dbAvailable
      ? 'Показаны blog_posts и content/blog: таблицы Контент-центра ещё не применены.'
      : 'Supabase не настроен — показаны статьи из content/blog.';

  return assemblePayload({
    rule,
    items,
    published,
    now,
    source: dbAvailable ? 'mixed' : 'files',
    warning,
  });
}

/** Основная точка входа API. Никогда не бросает: fallback лучше 500. */
export async function getContentCenterPayload(now = new Date()): Promise<ContentCenterPayload> {
  const client = serviceClient();
  if (client) {
    try {
      return await readDb(client, now);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'неизвестная ошибка';
      console.warn('[admin/content-center] DB read failed, using fallback:', message.slice(0, 200));
      return readFallback(now, client, message.slice(0, 120));
    }
  }
  return readFallback(now, null, 'Supabase не настроен');
}

/** Для тестов и отладки: локальная сетка без API. */
export function getFallbackContentCenterPayload(now = new Date()): Promise<ContentCenterPayload> {
  return readFallback(now, null, null);
}

/** Слоты для отладки: тот же движок, что у календаря. */
export function currentSlots(now = new Date()): ContentSlot[] {
  return getCalendarWeeks(normalizeContentRule(), { now, weeks: 4 }).flatMap(
    (week) => week.slots,
  );
}

/** Локальная дата слота — нужна импорту и тестам. */
export function slotDateKey(value: string): string {
  return getZonedParts(new Date(value), normalizeContentRule().timezone).dateKey;
}

/** Дата без времени → слот правила; экспорт для скриптов. */
export function importedSlot(value: string): string {
  return slotStartForDateKey(value, normalizeContentRule());
}
