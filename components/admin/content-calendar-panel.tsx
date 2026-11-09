'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight, CalendarDays, CircleAlert, RefreshCw } from 'lucide-react';
import { ThinkingOrb } from './ThinkingOrb';

import { fetchAdminContentCalendar } from '@/lib/admin/client';
import type { ContentCalendarEntry } from '@/lib/admin/content-calendar';
import { localeTag, type Language } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { useAdminI18n } from './i18n';

/**
 * «Контент»: календарь публикаций блога.
 *
 * Сверху — четыре недели сеткой: в каждой карточке вторник и четверг, потому что
 * статьи выходят только в эти дни. Ближайшая публикация отмечена зелёной
 * точкой, остальные слоты без точки: акцент должен быть один. Если
 * запланированных статей нет, вместо сетки показывается пустое состояние.
 *
 * Снизу — последние десять вышедших статей со ссылкой на живую страницу:
 * календарь отвечает на «что выйдет», а этот список — на «что уже вышло».
 *
 * Данные приходят из защищённого /api/admin/content-calendar только когда
 * вкладка открыта. Дата и сетка недель считаются в браузере, поэтому SSR не
 * рендерит календарь и расхождение часовых поясов сервера и клиента не даёт
 * hydration mismatch.
 */

/** Сколько недель вперёд показывает сетка. */
const WEEKS = 4;

/** Сколько вышедших статей показываем: остальное — шум для «свежего» взгляда. */
const PUBLISHED_LIMIT = 10;

/**
 * Дата из frontmatter — день без времени. Собираем через локальные компоненты:
 * `new Date('2026-11-03')` — это UTC-полночь, и в часовом поясе западнее UTC
 * она схлопнулась бы во 2 ноября.
 */
function parseDay(iso: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso.trim());
  if (match) {
    const [, year, month, day] = match;
    return new Date(Number(year), Number(month) - 1, Number(day));
  }
  const time = Date.parse(iso);
  return Number.isNaN(time) ? null : new Date(time);
}

function dayKey(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

/** Понедельник недели, в которую попадает `now`. Неделя начинается с понедельника. */
function weekStart(now: Date): Date {
  const date = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const offset = (date.getDay() + 6) % 7;
  date.setDate(date.getDate() - offset);
  return date;
}

/**
 * Первая неделя сетки — «следующие четыре недели», а не «текущая и три после».
 *
 * Если в текущей неделе уже не осталось дней публикации (сегодня пятница,
 * суббота или воскресенье), начинаем со следующего понедельника: иначе первая
 * карточка показывала бы прошедшие вторник и четверг как «Свободно».
 */
function firstCalendarWeek(now: Date): Date {
  const monday = weekStart(now);
  const thursday = addDays(monday, 3);
  thursday.setHours(23, 59, 59, 999);
  return now.getTime() > thursday.getTime() ? addDays(monday, 7) : monday;
}

function addDays(date: Date, days: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

function formatDay(date: Date, lang: Language): string {
  return date.toLocaleDateString(localeTag(lang), { day: 'numeric', month: 'short' });
}

/** Адрес живой статьи: язык берём из frontmatter, а не угадываем. */
function sitePath(entry: ContentCalendarEntry): string {
  return entry.lang === 'en' ? `/en/blog/${entry.slug}` : `/blog/${entry.slug}`;
}

export default function ContentCalendarPanel({ active }: { active: boolean }) {
  const { lang, t } = useAdminI18n();
  const [published, setPublished] = useState<ContentCalendarEntry[] | null>(null);
  const [scheduled, setScheduled] = useState<ContentCalendarEntry[] | null>(null);
  // true сразу: панель открывается только на /admin/content, и до ответа API
  // лучше показать загрузку, чем на миг пустой календарь.
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [unavailable, setUnavailable] = useState(false);
  const loadedRef = useRef(false);

  const load = useCallback(async (mode: 'initial' | 'refresh') => {
    if (mode === 'initial') setLoading(true);
    else setRefreshing(true);
    setError('');
    setUnavailable(false);

    const result = await fetchAdminContentCalendar();

    if (result.ok) {
      setPublished(result.published);
      setScheduled(result.scheduled);
      setLoading(false);
      setRefreshing(false);
      return;
    }

    setUnavailable(Boolean(result.unavailable));
    setError(result.error);
    setLoading(false);
    setRefreshing(false);
  }, []);

  useEffect(() => {
    if (!active || loadedRef.current) return;
    loadedRef.current = true;
    void load('initial');
  }, [active, load]);

  const scheduledRows = scheduled ?? [];
  const publishedRows = published ?? [];
  const nextPost = scheduledRows[0];

  const weeks = (() => {
    const monday = firstCalendarWeek(new Date());
    return Array.from({ length: WEEKS }, (_, index) => {
      const start = addDays(monday, index * 7);
      const end = addDays(start, 6);
      return {
        index: index + 1,
        start,
        end,
        // 1 — вторник, 3 — четверг: единственные дни публикации.
        slots: [1, 3].map((offset) => addDays(start, offset)),
      };
    });
  })();

  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);

  const byDay = new Map<string, ContentCalendarEntry>();
  for (const entry of scheduledRows) {
    const day = parseDay(entry.date);
    if (day) byDay.set(dayKey(day), entry);
  }

  const shownSlugs = new Set<string>();
  for (const week of weeks) {
    for (const day of week.slots) {
      const entry = byDay.get(dayKey(day));
      if (entry) shownSlugs.add(entry.slug);
    }
  }
  const moreCount = scheduledRows.length - shownSlugs.size;

  return (
    <section aria-labelledby="admin-heading-content-calendar">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2
            id="admin-heading-content-calendar"
            className="text-[17px] font-semibold tracking-[-0.4px] text-agentos-ink"
          >
            {t.contentCalendar.nextFourWeeks}
          </h2>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] leading-[1.6] text-agentos-muted">
            <span>{t.contentCalendar.nextFourWeeksHint}</span>
            <span className="inline-flex items-center gap-1.5 text-[11px] text-agentos-subtle">
              <span className="h-1.5 w-1.5 rounded-full bg-agentos-up" aria-hidden="true" />
              {t.contentCalendar.nextLegend}
            </span>
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            loadedRef.current = true;
            void load('refresh');
          }}
          disabled={refreshing || loading}
          className="inline-flex h-8 items-center gap-1.5 rounded-control border border-agentos-line bg-agentos-card px-2.5 text-[11.5px] font-medium text-agentos-muted transition-colors hover:border-agentos-ink/30 hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg disabled:opacity-60"
        >
          {refreshing ? (
              <ThinkingOrb state="working" size={20} label="Загрузка" decorative />
            ) : (
              <RefreshCw size={12} strokeWidth={1.8} aria-hidden="true" />
            )}
          {t.common.refresh}
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-agentos border border-agentos-down/30 bg-agentos-down/5 px-4 py-3 text-[12px] leading-[1.55] text-agentos-down"
        >
          <span className="flex items-start gap-2">
            <CircleAlert size={14} strokeWidth={1.8} className="mt-0.5 shrink-0" aria-hidden="true" />
            {unavailable ? t.contentCalendar.unavailable : error}
          </span>
          <button
            type="button"
            onClick={() => void load('initial')}
            className="rounded-[3px] font-medium underline underline-offset-2 hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-down/30"
          >
            {t.common.retry}
          </button>
        </div>
      )}

      {loading ? (
        <div className="flex items-center gap-2 rounded-agentos border border-agentos-line bg-agentos-card px-4 py-10 text-[13px] text-agentos-muted">
          <ThinkingOrb state="working" size={20} label="Загрузка" />
          {t.contentCalendar.loading}
        </div>
      ) : scheduledRows.length === 0 ? (
        <div className="flex items-start gap-3 rounded-agentos border border-agentos-line bg-agentos-card px-4 py-8 sm:px-6">
          <span
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-control bg-agentos-soft text-agentos-muted"
            aria-hidden="true"
          >
            <CalendarDays size={16} strokeWidth={1.7} />
          </span>
          <div>
            <p className="text-[13px] font-medium text-agentos-ink">
              {t.contentCalendar.scheduledEmptyTitle}
            </p>
            <p className="mt-1 max-w-[560px] text-[12px] leading-[1.6] text-agentos-muted">
              {t.contentCalendar.scheduledEmptyText}
            </p>
          </div>
        </div>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {weeks.map((week) => (
              <article
                key={week.index}
                className="rounded-agentos border border-agentos-line bg-agentos-card p-4"
              >
                <header className="border-b border-agentos-line pb-3">
                  <p className="text-[10px] font-medium uppercase tracking-[0.14em] text-agentos-subtle">
                    {t.contentCalendar.weekLabel(week.index)}
                  </p>
                  <p className="mt-1 text-[13px] font-medium text-agentos-ink">
                    {t.contentCalendar.weekRange(
                      formatDay(week.start, lang),
                      formatDay(week.end, lang),
                    )}
                  </p>
                </header>

                <ul className="mt-3 space-y-3">
                  {week.slots.map((day, slotIndex) => {
                    const entry = byDay.get(dayKey(day));
                    const isNext = Boolean(entry && nextPost && entry.slug === nextPost.slug);

                    return (
                      <li
                        key={slotIndex}
                        className="grid grid-cols-[42px_minmax(0,1fr)] gap-2.5"
                      >
                        <div>
                          <p className="text-[10px] font-medium uppercase tracking-[0.12em] text-agentos-subtle">
                            {slotIndex === 0 ? t.contentCalendar.tuesday : t.contentCalendar.thursday}
                          </p>
                          <p className="mt-0.5 text-[11px] tabular-nums text-agentos-muted">
                            {formatDay(day, lang)}
                          </p>
                        </div>

                        <div className="min-w-0">
                          {entry ? (
                            <div className="flex items-start gap-2">
                              {isNext && (
                                <span
                                  className="mt-[6px] h-1.5 w-1.5 shrink-0 rounded-full bg-agentos-up"
                                  aria-hidden="true"
                                />
                              )}
                              <div className="min-w-0">
                                <p
                                  className={cn(
                                    'text-[12.5px] leading-[1.45] text-agentos-ink',
                                    isNext && 'font-medium',
                                  )}
                                >
                                  {entry.title}
                                </p>
                                {isNext && (
                                  <p className="mt-0.5 text-[10.5px] text-agentos-upText">
                                    {t.contentCalendar.nextPost}
                                  </p>
                                )}
                                {entry.status === 'needs_revision' && (
                                  <p className="mt-0.5 text-[10.5px] text-agentos-warn">
                                    {t.contentCalendar.revisionBadge}
                                  </p>
                                )}
                              </div>
                            </div>
                          ) : day < todayStart ? (
                            // Прошедший слот текущей недели — не «свободен», он уже прошёл.
                            <p className="pt-1 text-[12px] text-agentos-faint" aria-hidden="true">
                              —
                            </p>
                          ) : (
                            <p className="pt-1 text-[12px] text-agentos-faint">
                              {t.contentCalendar.free}
                            </p>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </article>
            ))}
          </div>

          {moreCount > 0 && (
            <p className="mt-3 text-[11.5px] text-agentos-subtle">
              {t.contentCalendar.moreScheduled(moreCount)}
            </p>
          )}
        </>
      )}

      <section aria-labelledby="admin-heading-content-published" className="mt-8">
        <div className="mb-3">
          <h2
            id="admin-heading-content-published"
            className="text-[17px] font-semibold tracking-[-0.4px] text-agentos-ink"
          >
            {t.contentCalendar.publishedHeading}
          </h2>
          <p className="mt-1 max-w-[640px] text-[12.5px] leading-[1.6] text-agentos-muted">
            {t.contentCalendar.publishedHint}
          </p>
        </div>

        {publishedRows.length === 0 ? (
          <div className="flex items-start gap-3 rounded-agentos border border-agentos-line bg-agentos-card px-4 py-8 sm:px-6">
            <span
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-control bg-agentos-soft text-agentos-muted"
              aria-hidden="true"
            >
              <CalendarDays size={16} strokeWidth={1.7} />
            </span>
            <p className="text-[13px] text-agentos-ink">{t.contentCalendar.publishedEmpty}</p>
          </div>
        ) : (
          <div className="overflow-hidden rounded-agentos border border-agentos-line bg-agentos-card">
            <ul className="divide-y divide-agentos-line">
              {publishedRows.slice(0, PUBLISHED_LIMIT).map((entry) => {
                const day = parseDay(entry.date);

                return (
                  <li
                    key={entry.slug}
                    className="flex items-center justify-between gap-4 px-4 py-3"
                  >
                    <div className="min-w-0">
                      <Link
                        href={sitePath(entry)}
                        target="_blank"
                        rel="noreferrer"
                        title={t.contentCalendar.openOnSite}
                        className="group inline-flex max-w-full items-center gap-1.5 text-[13px] text-agentos-ink transition-colors hover:text-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
                      >
                        <span className="truncate">{entry.title}</span>
                        <ArrowUpRight
                          size={12}
                          strokeWidth={1.7}
                          aria-hidden="true"
                          className="shrink-0 text-agentos-subtle transition-colors group-hover:text-agentos-ink"
                        />
                      </Link>
                      <p className="mt-1 text-[11px] text-agentos-subtle">
                        {day ? formatDay(day, lang) : entry.date}
                        {' · '}
                        {entry.lang === 'en' ? t.contentCalendar.langEn : t.contentCalendar.langRu}
                      </p>
                    </div>

                    {entry.status === 'needs_revision' && (
                      <span className="shrink-0 rounded-full border border-agentos-line bg-agentos-bg px-2 py-0.5 text-[10.5px] text-agentos-warn">
                        {t.contentCalendar.revisionBadge}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {publishedRows.length > PUBLISHED_LIMIT && (
          <p className="mt-2 text-[11.5px] text-agentos-subtle">
            {t.contentCalendar.olderHidden(publishedRows.length - PUBLISHED_LIMIT)}
          </p>
        )}
      </section>
    </section>
  );
}
