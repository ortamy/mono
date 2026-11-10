/**
 * Контент-центр: типы очереди, правила и слотов.
 *
 * Модуль чистый: без `node:*`, Supabase и React. Его можно импортировать и в
 * серверные роуты, и в клиентскую панель, и в тесты. Именно поэтому здесь нет
 * ни `fs`, ни доступа к базе — только контракты.
 */

/** Состояние рабочего элемента. Публикация живёт в `blog_posts`. */
export type ContentItemState =
  | 'idea'
  | 'queued'
  | 'draft'
  | 'scheduled'
  | 'published'
  | 'failed'
  | 'archived';

/** Язык статьи: от него зависит публичный адрес /blog или /en/blog. */
export type ContentLanguage = 'ru' | 'en';

/** Есть ли текст и в каком он состоянии. Ортогонально `state`. */
export type ContentContentState = 'none' | 'generating' | 'ready';

/** Прошёл ли элемент проверку. Ортогонально `state`. */
export type ContentReviewState = 'not_required' | 'pending' | 'passed' | 'failed';

/** Режим: автоматическая публикация или черновик на проверку. */
export type ContentMode = 'auto' | 'review';

/** Одна строка очереди — ровно то, что нужно календарю и инбоксу. */
export interface ContentItem {
  id: string;
  state: ContentItemState;
  title: string;
  slug: string | null;
  lang: ContentLanguage;
  niche: string | null;
  audience: string | null;
  keyword: string | null;
  keywords: string[];
  angle: string | null;
  topicCluster: string | null;
  mode: ContentMode;
  priority: number;
  /** Целевой слот в UTC (ISO). null — элемент ещё не получил слот. */
  scheduledFor: string | null;
  contentState: ContentContentState;
  reviewState: ContentReviewState;
  /** Slug статьи в blog_posts, если текст уже создан. */
  articleSlug: string | null;
  attempts: number;
  lastErrorCode: string | null;
  lastErrorMessage: string | null;
  createdAt: string;
  updatedAt: string;
  /** Публичная дата из blog_posts, если статья уже вышла/запланирована. */
  publishedAt: string | null;
}

/** Правило публикации. Singleton `content_schedule.id = 1`. */
export interface ContentScheduleRule {
  timezone: string;
  /** ISO-дни: 1=Пн … 7=Вс. */
  weekdays: number[];
  /** Локальное время `HH:MM` в `timezone`. */
  publishTime: string;
  leadTimeHours: number;
  minLeadHours: number;
  reviewDeadlineHours: number;
  maxPerWeek: number;
  autoPublish: boolean;
  requireReview: boolean;
  pausedUntil: string | null;
}

/** Один слот календаря. */
export interface ContentSlot {
  /** UTC-инстант начала слота (ISO). */
  startsAt: string;
  /** Локальная дата `YYYY-MM-DD` в timezone правила. */
  localDate: string;
  /** Локальное время `HH:MM`. */
  localTime: string;
  /** ISO-день: 1=Пн … 7=Вс. */
  weekday: number;
  /** Локальный понедельник недели `YYYY-MM-DD`. */
  weekStart: string;
  /** 1-based номер недели в построенной сетке. */
  weekIndex: number;
  /** Слот уже прошёл (или наступил ровно сейчас). */
  isPast: boolean;
  /** Слот слишком близко: раньше `now + minLeadHours`. */
  isTooSoon: boolean;
}

/** Неделя календаря: понедельник + слоты. */
export interface ContentCalendarWeek {
  weekStart: string;
  weekIndex: number;
  slots: ContentSlot[];
}

/** Строка статьи, уже опубликованной/запланированной в blog_posts. */
export interface ContentPublishedRow {
  slug: string;
  title: string;
  lang: ContentLanguage;
  publishedAt: string;
  state: 'scheduled' | 'published';
}

/** Ответ API /api/admin/content. */
export interface ContentCenterPayload {
  ok: true;
  /** Откуда данные: БД, гибрид или файлы. UI показывает честный бейдж. */
  source: 'db' | 'mixed' | 'files';
  /** Предупреждение для баннера (миграция не применена / БД недоступна). */
  warning: string | null;
  rule: ContentScheduleRule;
  items: ContentItem[];
  published: ContentPublishedRow[];
  weeks: ContentCalendarWeek[];
  /** Элементы со слотом вне правила (исторические даты). */
  offSchedule: ContentItem[];
  stats: {
    inbox: number;
    attention: number;
    published30d: number;
    nextAt: string | null;
  };
}

/** Ответ при недоступном API (статический экспорт). */
export interface ContentCenterUnavailable {
  ok: false;
  unavailable: true;
  error: string;
}
