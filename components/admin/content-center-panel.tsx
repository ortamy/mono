'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import * as Dialog from '@radix-ui/react-dialog';
import {
  ArrowUpRight,
  CalendarDays,
  CircleAlert,
  Inbox,
  RefreshCw,
  X,
} from 'lucide-react';

import { fetchAdminContentCenter } from '@/lib/admin/client';
import { blogPostPath } from '@/lib/blog-types';
import type {
  ContentCenterPayload,
  ContentItem,
  ContentSlot,
  ContentCalendarWeek,
} from '@/lib/content/types';
import { localeTag, type Language } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { ThinkingOrb } from './ThinkingOrb';
import { useAdminI18n } from './i18n';

/**
 * Контент-центр: единый экран вместо «Блога» и «Контента».
 *
 * M2 — только просмотр. Здесь нет кнопок «Сгенерировать», «Добавить» и
 * «Опубликовать»: очередь и автопубликация появятся в следующих фазах. Зато
 * видно всё, что нужно для доверия: правило, ближайший слот, что уже вышло и
 * что стоит вне расписания.
 *
 * Данные приходят одним запросом из `/api/admin/content`; тела статей в
 * админку не тянутся. Drawer показывает только метаданные и ссылку на живую
 * статью — редактор останется отдельным маршрутом в следующей фазе.
 */

type InboxFilter = 'all' | 'idea' | 'queued';

type StatusTone = 'neutral' | 'soft' | 'warn' | 'up' | 'down' | 'muted';

type StatusKey =
  | 'idea'
  | 'queued'
  | 'draft'
  | 'writing'
  | 'review'
  | 'scheduled'
  | 'ready'
  | 'published'
  | 'failed'
  | 'archived';

function statusOf(item: ContentItem): { key: StatusKey; tone: StatusTone } {
  if (item.state === 'failed') return { key: 'failed', tone: 'down' };
  if (item.reviewState === 'failed') return { key: 'review', tone: 'warn' };
  if (item.state === 'published') return { key: 'published', tone: 'up' };
  if (item.contentState === 'generating') return { key: 'writing', tone: 'soft' };
  if (item.state === 'scheduled') {
    return item.contentState === 'ready' && item.reviewState === 'passed'
      ? { key: 'ready', tone: 'up' }
      : { key: 'scheduled', tone: 'neutral' };
  }
  if (item.state === 'draft') return { key: 'draft', tone: 'soft' };
  if (item.state === 'queued') return { key: 'queued', tone: 'neutral' };
  if (item.state === 'archived') return { key: 'archived', tone: 'muted' };
  return { key: 'idea', tone: 'muted' };
}

const STATUS_CLASS: Record<StatusTone, string> = {
  neutral: 'border-agentos-line bg-agentos-card text-agentos-ink',
  soft: 'border-agentos-line bg-agentos-soft text-agentos-ink',
  warn: 'border-agentos-line bg-agentos-soft text-agentos-warn',
  up: 'border-agentos-upLine bg-agentos-upSoft text-agentos-upText',
  down: 'border-agentos-downLine bg-agentos-downSoft text-agentos-down',
  muted: 'border-agentos-line bg-agentos-bg text-agentos-subtle',
};

const STATUS_DOT: Record<StatusTone, string> = {
  neutral: 'bg-agentos-ink',
  soft: 'bg-agentos-subtle',
  warn: 'bg-agentos-warn',
  up: 'bg-agentos-up',
  down: 'bg-agentos-down',
  muted: 'bg-agentos-faint',
};

function StatusBadge({
  label,
  tone,
}: {
  label: string;
  tone: StatusTone;
}) {
  return (
    <span
      className={cn(
        'inline-flex max-w-full items-center gap-1.5 rounded-full border px-2 py-0.5 text-meta leading-[1.35]',
        STATUS_CLASS[tone],
      )}
    >
      <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', STATUS_DOT[tone])} aria-hidden="true" />
      <span className="truncate">{label}</span>
    </span>
  );
}

function dayKeyToDate(key: string): Date {
  // Дата без времени: полдень UTC, чтобы форматирование не съехало на день.
  return new Date(`${key}T12:00:00.000Z`);
}

function formatDay(key: string, lang: Language): string {
  return dayKeyToDate(key).toLocaleDateString(localeTag(lang), {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
  });
}

function formatDateTime(value: string, lang: Language, timezone: string): string {
  const ms = Date.parse(value);
  if (!Number.isFinite(ms)) return '—';
  return new Date(ms).toLocaleString(localeTag(lang), {
    timeZone: timezone,
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function weekdayLabel(localDate: string, lang: Language): string {
  return dayKeyToDate(localDate)
    .toLocaleDateString(localeTag(lang), { timeZone: 'UTC', weekday: 'short' })
    .toUpperCase();
}

function ruleWeekdayLabel(day: number, lang: Language): string {
  // 2 ноября 2026 — понедельник; прибавляем ISO-день.
  const monday = Date.parse('2026-11-02T12:00:00.000Z');
  return new Date(monday + (day - 1) * 86_400_000)
    .toLocaleDateString(localeTag(lang), { timeZone: 'UTC', weekday: 'short' })
    .toUpperCase();
}

function timezoneLabel(timezone: string, lang: Language): string {
  if (timezone === 'Asia/Tbilisi') return lang === 'ru' ? 'Тбилиси' : 'Tbilisi';
  return timezone;
}

function formatRange(weekStart: string, lang: Language): string {
  const start = dayKeyToDate(weekStart);
  const end = new Date(start.getTime() + 6 * 86_400_000);
  return `${formatDay(weekStart, lang)} — ${end.toLocaleDateString(localeTag(lang), {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
  })}`;
}

function itemHref(item: ContentItem): string | null {
  if (!item.articleSlug) return null;
  if (item.state !== 'published' && !item.publishedAt) return null;
  return blogPostPath(item.articleSlug, item.lang);
}

export default function ContentCenterPanel({ active }: { active: boolean }) {
  const { lang, t } = useAdminI18n();
  const copy = t.contentCenter;
  const [payload, setPayload] = useState<ContentCenterPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [unavailable, setUnavailable] = useState(false);
  const [filter, setFilter] = useState<InboxFilter>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const loadedRef = useRef(false);

  const load = useCallback(async (mode: 'initial' | 'refresh') => {
    if (mode === 'initial') setLoading(true);
    else setRefreshing(true);
    setError('');
    setUnavailable(false);

    const result = await fetchAdminContentCenter();
    if (result.ok) {
      setPayload(result);
      setError('');
    } else {
      setUnavailable(Boolean(result.unavailable));
      setError(result.error);
    }
    setLoading(false);
    setRefreshing(false);
  }, []);

  useEffect(() => {
    if (!active || loadedRef.current) return;
    loadedRef.current = true;
    void load('initial');
  }, [active, load]);

  const inbox = useMemo(() => {
    if (!payload) return [];
    return payload.items
      .filter((item) => item.state === 'idea' || item.state === 'queued')
      .sort((left, right) => {
        if (right.priority !== left.priority) return right.priority - left.priority;
        return Date.parse(left.createdAt) - Date.parse(right.createdAt);
      });
  }, [payload]);

  const filteredInbox = useMemo(() => {
    if (filter === 'all') return inbox;
    return inbox.filter((item) => item.state === filter);
  }, [filter, inbox]);

  const itemsBySlot = useMemo(() => {
    const map = new Map<number, ContentItem[]>();
    for (const item of payload?.items ?? []) {
      if (!item.scheduledFor) continue;
      const ms = Date.parse(item.scheduledFor);
      if (!Number.isFinite(ms)) continue;
      const list = map.get(ms);
      if (list) list.push(item);
      else map.set(ms, [item]);
    }
    return map;
  }, [payload]);

  const nextMs = payload?.stats.nextAt ? Date.parse(payload.stats.nextAt) : null;
  const selected = payload?.items.find((item) => item.id === selectedId) ?? null;

  const nextLabel = payload?.stats.nextAt
    ? formatDateTime(payload.stats.nextAt, lang, payload.rule.timezone)
    : copy.stats.noNext;

  const ruleDays = payload
    ? payload.rule.weekdays.map((day) => ruleWeekdayLabel(day, lang)).join(' · ')
    : '';

  return (
    <section aria-labelledby="admin-content-center-heading">
      <header className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2
            id="admin-content-center-heading"
            className="text-h3 font-semibold tracking-[-0.4px] text-agentos-ink"
          >
            {copy.heading}
          </h2>
          <p className="mt-1 max-w-[720px] text-small leading-[1.6] text-agentos-muted">
            {copy.subtitle}
          </p>

          {payload && (
            <div className="mt-2.5 flex flex-wrap items-center gap-2 text-meta text-agentos-subtle">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-agentos-line bg-agentos-card px-2.5 py-1">
                <CalendarDays size={12} strokeWidth={1.8} aria-hidden="true" />
                {copy.ruleSummary(
                  ruleDays,
                  payload.rule.publishTime,
                  timezoneLabel(payload.rule.timezone, lang),
                )}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-agentos-line bg-agentos-card px-2.5 py-1">
                <span
                  className={cn(
                    'h-1.5 w-1.5 rounded-full',
                    payload.rule.autoPublish ? 'bg-agentos-up' : 'bg-agentos-faint',
                  )}
                  aria-hidden="true"
                />
                {payload.rule.autoPublish ? copy.autoOn : copy.autoOff}
              </span>
              <span className="inline-flex items-center rounded-full border border-agentos-line bg-agentos-bg px-2.5 py-1 text-agentos-muted">
                {copy.readOnly}
              </span>
              <span className="inline-flex items-center rounded-full border border-agentos-line bg-agentos-bg px-2.5 py-1">
                {copy.sources[payload.source]}
              </span>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => {
            loadedRef.current = true;
            void load('refresh');
          }}
          disabled={refreshing || loading}
          className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-2.5 text-caption font-medium text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg disabled:opacity-60"
        >
          {refreshing ? (
            <ThinkingOrb state="working" size={20} label={copy.loading} decorative />
          ) : (
            <RefreshCw size={12} strokeWidth={1.8} aria-hidden="true" />
          )}
          {copy.refresh}
        </button>
      </header>

      {payload?.warning && (
        <div
          role="status"
          className="mb-4 flex items-start gap-2 rounded-agentos border border-agentos-line bg-agentos-soft px-3.5 py-2.5 text-caption leading-[1.55] text-agentos-muted"
        >
          <CircleAlert size={14} strokeWidth={1.8} className="mt-0.5 shrink-0 text-agentos-warn" aria-hidden="true" />
          <span>{payload.warning}</span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-agentos border border-agentos-downLine bg-agentos-downSoft px-4 py-3 text-caption leading-[1.55] text-agentos-down"
        >
          <span className="flex items-start gap-2">
            <CircleAlert size={14} strokeWidth={1.8} className="mt-0.5 shrink-0" aria-hidden="true" />
            {unavailable ? copy.unavailable : error}
          </span>
          <button
            type="button"
            onClick={() => void load('initial')}
            className="rounded-[3px] font-medium underline underline-offset-2 hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-down/30"
          >
            {copy.retry}
          </button>
        </div>
      )}

      {loading ? (
        <div className="flex items-center gap-2 rounded-agentos border border-agentos-line bg-agentos-card px-4 py-10 text-small text-agentos-muted">
          <ThinkingOrb state="working" size={20} label={copy.loading} />
          {copy.loading}
        </div>
      ) : payload ? (
        <>
          <dl className="grid grid-cols-2 border-y border-agentos-line sm:grid-cols-4">
            <div className="border-r border-agentos-line px-3 py-3 last:border-r-0 sm:px-4">
              <dt className="text-meta uppercase tracking-[0.08em] text-agentos-subtle">
                {copy.stats.inbox}
              </dt>
              <dd className="mt-1 text-metric tabular-nums text-agentos-ink">{payload.stats.inbox}</dd>
            </div>
            <div className="border-r border-agentos-line px-3 py-3 last:border-r-0 sm:px-4">
              <dt className="text-meta uppercase tracking-[0.08em] text-agentos-subtle">
                {copy.stats.next}
              </dt>
              <dd className="mt-1 truncate text-small font-medium tabular-nums text-agentos-ink">
                {nextLabel}
              </dd>
            </div>
            <div className="border-r border-agentos-line px-3 py-3 last:border-r-0 sm:px-4">
              <dt className="text-meta uppercase tracking-[0.08em] text-agentos-subtle">
                {copy.stats.published30d}
              </dt>
              <dd className="mt-1 text-metric tabular-nums text-agentos-ink">
                {payload.stats.published30d}
              </dd>
            </div>
            <div className="px-3 py-3 sm:px-4">
              <dt className="text-meta uppercase tracking-[0.08em] text-agentos-subtle">
                {copy.stats.attention}
              </dt>
              <dd
                className={cn(
                  'mt-1 text-metric tabular-nums',
                  payload.stats.attention > 0 ? 'text-agentos-down' : 'text-agentos-ink',
                )}
              >
                {payload.stats.attention}
              </dd>
            </div>
          </dl>

          <section aria-labelledby="admin-content-inbox" className="mt-6">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h3
                  id="admin-content-inbox"
                  className="text-h3 font-semibold tracking-[-0.3px] text-agentos-ink"
                >
                  {copy.inbox.heading}
                </h3>
                <p className="mt-1 max-w-[640px] text-caption leading-[1.55] text-agentos-muted">
                  {copy.inbox.hint}
                </p>
              </div>

              <div className="flex flex-wrap gap-1.5" role="group" aria-label={copy.inbox.heading}>
                {(
                  [
                    ['all', copy.inbox.all],
                    ['idea', copy.inbox.ideas],
                    ['queued', copy.inbox.queued],
                  ] as const
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={filter === value}
                    onClick={() => setFilter(value)}
                    className={cn(
                      'inline-flex h-7 items-center whitespace-nowrap rounded-full border px-2.5 text-meta transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg',
                      filter === value
                        ? 'border-agentos-ink bg-agentos-ink text-agentos-inverseInk'
                        : 'border-agentos-line bg-agentos-card text-agentos-muted hover:bg-agentos-soft hover:text-agentos-ink',
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {filteredInbox.length === 0 ? (
              <div className="mt-3 flex items-start gap-3 rounded-agentos border border-agentos-line bg-agentos-card px-4 py-8 sm:px-5">
                <span
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-control bg-agentos-soft text-agentos-muted"
                  aria-hidden="true"
                >
                  <Inbox size={16} strokeWidth={1.7} />
                </span>
                <div>
                  <p className="text-small font-medium text-agentos-ink">{copy.inbox.emptyTitle}</p>
                  <p className="mt-1 max-w-[560px] text-caption leading-[1.6] text-agentos-muted">
                    {copy.inbox.emptyText}
                  </p>
                </div>
              </div>
            ) : (
              <ul className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {filteredInbox.map((item) => (
                  <InboxCard
                    key={item.id}
                    item={item}
                    lang={lang}
                    timezone={payload.rule.timezone}
                    label={copy.statuses[statusOf(item).key]}
                    tone={statusOf(item).tone}
                    onOpen={() => setSelectedId(item.id)}
                  />
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="admin-content-calendar" className="mt-8">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h3
                  id="admin-content-calendar"
                  className="text-h3 font-semibold tracking-[-0.3px] text-agentos-ink"
                >
                  {copy.calendar.heading}
                </h3>
                <p className="mt-1 max-w-[640px] text-caption leading-[1.55] text-agentos-muted">
                  {copy.calendar.hint}
                </p>
              </div>
              <div className="flex items-center gap-3 text-meta text-agentos-subtle">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-1.5 w-1.5 rounded-full bg-agentos-up" aria-hidden="true" />
                  {copy.calendar.legendNext}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-1.5 w-1.5 rounded-full bg-agentos-faint" aria-hidden="true" />
                  {copy.calendar.legendFree}
                </span>
              </div>
            </div>

            {payload.weeks.length === 0 ? (
              <div className="mt-3 rounded-agentos border border-agentos-line bg-agentos-card px-4 py-8">
                <p className="text-small font-medium text-agentos-ink">{copy.calendar.emptyTitle}</p>
                <p className="mt-1 text-caption text-agentos-muted">{copy.calendar.emptyText}</p>
              </div>
            ) : (
              <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {payload.weeks.map((week) => (
                  <CalendarWeekCard
                    key={week.weekStart}
                    week={week}
                    lang={lang}
                    copy={copy}
                    itemsBySlot={itemsBySlot}
                    nextMs={nextMs}
                    onOpen={setSelectedId}
                  />
                ))}
              </div>
            )}
          </section>

          {payload.offSchedule.length > 0 && (
            <section aria-labelledby="admin-content-off-schedule" className="mt-8">
              <h3
                id="admin-content-off-schedule"
                className="text-h3 font-semibold tracking-[-0.3px] text-agentos-ink"
              >
                {copy.calendar.offScheduleHeading}
              </h3>
              <p className="mt-1 max-w-[680px] text-caption leading-[1.55] text-agentos-muted">
                {copy.calendar.offScheduleHint}
              </p>
              <ul className="mt-3 divide-y divide-agentos-line overflow-hidden rounded-agentos border border-agentos-line bg-agentos-card">
                {payload.offSchedule.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(item.id)}
                      className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-inset"
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-small font-medium text-agentos-ink">
                          {item.title}
                        </span>
                        <span className="mt-0.5 block text-meta text-agentos-subtle">
                          {item.scheduledFor
                            ? formatDateTime(item.scheduledFor, lang, payload.rule.timezone)
                            : copy.drawer.noSlot}
                        </span>
                      </span>
                      <StatusBadge
                        label={copy.statuses[statusOf(item).key]}
                        tone={statusOf(item).tone}
                      />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section aria-labelledby="admin-content-published" className="mt-8">
            <h3
              id="admin-content-published"
              className="text-h3 font-semibold tracking-[-0.3px] text-agentos-ink"
            >
              {copy.published.heading}
            </h3>

            {payload.published.length === 0 ? (
              <div className="mt-3 rounded-agentos border border-agentos-line bg-agentos-card px-4 py-6 text-small text-agentos-muted">
                {copy.published.empty}
              </div>
            ) : (
              <div className="mt-3 overflow-hidden rounded-agentos border border-agentos-line bg-agentos-card">
                <ul className="divide-y divide-agentos-line">
                  {payload.published.slice(0, 10).map((post) => (
                    <li key={`${post.lang}:${post.slug}`} className="flex items-center justify-between gap-4 px-4 py-3">
                      <div className="min-w-0">
                        <Link
                          href={blogPostPath(post.slug, post.lang)}
                          target="_blank"
                          rel="noreferrer"
                          className="group inline-flex max-w-full items-center gap-1.5 text-small text-agentos-ink transition-colors hover:text-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
                        >
                          <span className="truncate">{post.title}</span>
                          <ArrowUpRight
                            size={12}
                            strokeWidth={1.7}
                            aria-hidden="true"
                            className="shrink-0 text-agentos-subtle transition-colors group-hover:text-agentos-ink"
                          />
                        </Link>
                        <p className="mt-1 text-meta text-agentos-subtle">
                          {formatDateTime(post.publishedAt, lang, payload.rule.timezone)}
                          {' · '}
                          {post.lang === 'en' ? 'EN' : 'RU'}
                        </p>
                      </div>
                      <span className="shrink-0 rounded-full border border-agentos-line bg-agentos-bg px-2 py-0.5 text-meta text-agentos-muted">
                        {copy.statuses.published}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        </>
      ) : null}

      <ItemDrawer
        item={selected}
        lang={lang}
        timezone={payload?.rule.timezone ?? 'Asia/Tbilisi'}
        copy={copy}
        onClose={() => setSelectedId(null)}
      />
    </section>
  );
}

function InboxCard({
  item,
  lang,
  timezone,
  label,
  tone,
  onOpen,
}: {
  item: ContentItem;
  lang: Language;
  timezone: string;
  label: string;
  tone: StatusTone;
  onOpen: () => void;
}) {
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        aria-label={`${label}: ${item.title}`}
        className="group flex h-full w-full flex-col rounded-agentos border border-agentos-line bg-agentos-card p-3 text-left transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
      >
        <span className="flex items-center justify-between gap-2">
          <StatusBadge label={label} tone={tone} />
          <span className="inline-flex h-5 shrink-0 items-center rounded-full border border-agentos-line px-1.5 text-meta text-agentos-muted">
            {item.lang === 'en' ? 'EN' : 'RU'}
          </span>
        </span>
        <span className="mt-2 line-clamp-2 text-small font-medium leading-[1.45] text-agentos-ink">
          {item.title}
        </span>
        <span className="mt-1 line-clamp-1 text-meta text-agentos-subtle">
          {item.keyword || item.keywords[0] || item.niche || '—'}
        </span>
        <span className="mt-auto flex items-center justify-between gap-2 pt-3 text-meta text-agentos-subtle">
          <span>
            {new Date(item.createdAt).toLocaleDateString(localeTag(lang), {
              timeZone: timezone,
              day: '2-digit',
              month: 'short',
            })}
          </span>
          {item.priority > 0 && <span className="text-agentos-warn">P{item.priority}</span>}
        </span>
      </button>
    </li>
  );
}

function CalendarWeekCard({
  week,
  lang,
  copy,
  itemsBySlot,
  nextMs,
  onOpen,
}: {
  week: ContentCalendarWeek;
  lang: Language;
  copy: ReturnType<typeof useAdminI18n>['t']['contentCenter'];
  itemsBySlot: Map<number, ContentItem[]>;
  nextMs: number | null;
  onOpen: (id: string) => void;
}) {
  return (
    <article className="flex h-full flex-col rounded-agentos border border-agentos-line bg-agentos-card p-4">
      <header className="border-b border-agentos-line pb-3">
        <p className="text-meta font-medium uppercase tracking-[0.14em] text-agentos-subtle">
          {copy.calendar.weekLabel(week.weekIndex)}
        </p>
        <p className="mt-1 text-small font-medium text-agentos-ink">{formatRange(week.weekStart, lang)}</p>
      </header>

      <ul className="mt-3 space-y-3">
        {week.slots.map((slot) => (
          <CalendarSlotRow
            key={slot.startsAt}
            slot={slot}
            lang={lang}
            copy={copy}
            items={itemsBySlot.get(Date.parse(slot.startsAt)) ?? []}
            isNext={nextMs !== null && Date.parse(slot.startsAt) === nextMs}
            onOpen={onOpen}
          />
        ))}
      </ul>
    </article>
  );
}

function CalendarSlotRow({
  slot,
  lang,
  copy,
  items,
  isNext,
  onOpen,
}: {
  slot: ContentSlot;
  lang: Language;
  copy: ReturnType<typeof useAdminI18n>['t']['contentCenter'];
  items: ContentItem[];
  isNext: boolean;
  onOpen: (id: string) => void;
}) {
  const entry = items[0];
  const showNext = Boolean(entry) && isNext;

  return (
    <li className="grid grid-cols-[44px_minmax(0,1fr)] gap-2.5">
      <div>
        <p className="text-meta font-medium uppercase tracking-[0.12em] text-agentos-subtle">
          {weekdayLabel(slot.localDate, lang)}
        </p>
        <p className="mt-0.5 text-meta tabular-nums text-agentos-muted">{formatDay(slot.localDate, lang)}</p>
      </div>

      <div className="min-w-0">
        {entry ? (
          <div className="flex items-start gap-2">
            {showNext && (
              <span className="mt-[6px] h-1.5 w-1.5 shrink-0 rounded-full bg-agentos-up" aria-hidden="true" />
            )}
            <div className="min-w-0">
              <button
                type="button"
                onClick={() => onOpen(entry.id)}
                className="block max-w-full text-left text-caption leading-[1.45] text-agentos-ink transition-colors hover:text-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
              >
                <span className="line-clamp-2">{entry.title}</span>
              </button>
              {showNext && (
                <p className="mt-0.5 text-meta text-agentos-upText">{copy.calendar.next}</p>
              )}
              {!showNext && entry.state === 'published' && (
                <p className="mt-0.5 text-meta text-agentos-subtle">
                  {copy.statuses.published}
                </p>
              )}
              {entry.reviewState === 'failed' && (
                <p className="mt-0.5 text-meta text-agentos-warn">
                  {copy.statuses.review}
                </p>
              )}
              {items.length > 1 && (
                <p className="mt-0.5 text-meta text-agentos-subtle">
                  +{items.length - 1}
                </p>
              )}
            </div>
          </div>
        ) : slot.isPast || slot.isTooSoon ? (
          <p className="pt-1 text-caption text-agentos-faint" aria-hidden="true">
            —
          </p>
        ) : (
          <p className="pt-1 text-caption text-agentos-subtle">{copy.calendar.free}</p>
        )}
      </div>
    </li>
  );
}

function ItemDrawer({
  item,
  lang,
  timezone,
  copy,
  onClose,
}: {
  item: ContentItem | null;
  lang: Language;
  timezone: string;
  copy: ReturnType<typeof useAdminI18n>['t']['contentCenter'];
  onClose: () => void;
}) {
  const href = item ? itemHref(item) : null;
  const status = item ? statusOf(item) : null;

  return (
    <Dialog.Root
      open={Boolean(item)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-[var(--mono-scrim)]" />
        <Dialog.Content className="fixed inset-y-0 right-0 z-50 flex w-[calc(100vw-1.5rem)] max-w-[520px] flex-col overflow-hidden border-l border-agentos-line bg-agentos-card shadow-lift focus:outline-none">
          <div className="flex items-start justify-between gap-4 border-b border-agentos-line px-5 py-4">
            <div className="min-w-0">
              <Dialog.Title className="text-h3 font-semibold tracking-[-0.3px] text-agentos-ink">
                {copy.drawer.title}
              </Dialog.Title>
              <Dialog.Description className="mt-0.5 line-clamp-2 text-caption leading-[1.5] text-agentos-muted">
                {item?.title ?? ''}
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label={copy.drawer.close}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-control border border-agentos-line text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
              >
                <X size={15} strokeWidth={1.8} aria-hidden="true" />
              </button>
            </Dialog.Close>
          </div>

          {item && status && (
            <div className="flex-1 overflow-y-auto px-5 py-4">
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge label={copy.statuses[status.key]} tone={status.tone} />
                <span className="inline-flex h-5 items-center rounded-full border border-agentos-line px-1.5 text-meta text-agentos-muted">
                  {item.lang === 'en' ? 'EN' : 'RU'}
                </span>
              </div>

              <dl className="mt-4 divide-y divide-agentos-line border-y border-agentos-line">
                <DrawerField label={copy.drawer.schedule}>
                  {item.scheduledFor
                    ? formatDateTime(item.scheduledFor, lang, timezone)
                    : copy.drawer.noSlot}
                </DrawerField>
                <DrawerField label={copy.drawer.created}>
                  {formatDateTime(item.createdAt, lang, timezone)}
                </DrawerField>
                {item.publishedAt && (
                  <DrawerField label={copy.statuses.published}>
                    {formatDateTime(item.publishedAt, lang, timezone)}
                  </DrawerField>
                )}
                {item.keyword && <DrawerField label={copy.drawer.keyword}>{item.keyword}</DrawerField>}
                {item.keywords.length > 0 && (
                  <DrawerField label={copy.drawer.keywords}>
                    {item.keywords.join(', ')}
                  </DrawerField>
                )}
                {item.articleSlug && (
                  <DrawerField label={copy.drawer.article}>
                    <span className="font-mono text-caption text-agentos-ink">{item.articleSlug}</span>
                  </DrawerField>
                )}
              </dl>

              {item.lastErrorMessage && (
                <div className="mt-4 rounded-agentos border border-agentos-downLine bg-agentos-downSoft px-3 py-2.5 text-caption leading-[1.55] text-agentos-down">
                  {item.lastErrorCode ? `${item.lastErrorCode}: ` : ''}
                  {item.lastErrorMessage}
                </div>
              )}

              <div className="mt-4 rounded-agentos border border-agentos-line bg-agentos-bg px-3.5 py-3">
                <p className="text-meta uppercase tracking-[0.08em] text-agentos-subtle">
                  {copy.drawer.why}
                </p>
                <p className="mt-1 text-caption leading-[1.6] text-agentos-muted">
                  {copy.drawer.whyText}
                </p>
              </div>
            </div>
          )}

          <div className="flex items-center justify-between gap-3 border-t border-agentos-line px-5 py-3">
            <span className="text-meta text-agentos-subtle">
              {item?.state === 'published' ? copy.statuses.published : copy.drawer.notPublished}
            </span>
            {href ? (
              <Link
                href={href}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-bg px-2.5 text-caption font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
              >
                {copy.drawer.open}
                <ArrowUpRight size={12} strokeWidth={1.7} aria-hidden="true" />
              </Link>
            ) : (
              <Dialog.Close asChild>
                <button
                  type="button"
                  className="inline-flex h-8 items-center whitespace-nowrap rounded-control border border-agentos-line bg-agentos-bg px-2.5 text-caption font-medium text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
                >
                  {copy.drawer.close}
                </button>
              </Dialog.Close>
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function DrawerField({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="grid grid-cols-[140px_minmax(0,1fr)] gap-3 py-2.5">
      <dt className="text-meta uppercase tracking-[0.06em] text-agentos-subtle">{label}</dt>
      <dd className="min-w-0 break-words text-caption text-agentos-ink">{children}</dd>
    </div>
  );
}
