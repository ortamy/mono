/**
 * Контракт конкурентной разведки админки.
 *
 * Типы изоморфные: их импортирует и API (сервер), и вкладка (клиент), и
 * `lib/admin/client.ts`. Поэтому здесь нет ни `node:`, ни сети, ни Supabase.
 *
 * Тексты отчёта генерирует модель, и это единственное место проекта, где в JSON
 * живёт свободный текст: переводить его словарём нельзя, это не подпись
 * интерфейса. Словари `lib/admin-i18n.ts` отвечают за хром (кнопки, статусы,
 * категории), а `report_lang` фиксирует язык самого отчёта.
 */

/** Больше 50 досье в MVP не нужно: список читается без пагинации. */
export const COMPETITORS_MAX = 50;

/** Версия контракта JSON-отчёта. Меняется вместе с формой, не молча. */
export const COMPETITOR_REPORT_VERSION = 'competitor-report-v1';

/** Версия промпта: по ней видно, каким брифом сгенерирован отчёт. */
export const COMPETITOR_PROMPT_VERSION = 'competitor-intel-v1';

/** Сколько подтверждённых ходов максимум попадает в отчёт. */
export const COMPETITOR_MAX_TAKEAWAYS = 12;

/** Сколько страниц сверх главной читаем. Больше — уже краулер. */
export const COMPETITOR_MAX_PAGES = 3;

/** Потолки текста в промпте: главная и одна дополнительная страница. */
export const COMPETITOR_HOME_TEXT_MAX = 8_000;
export const COMPETITOR_PAGE_TEXT_MAX = 4_000;

/** Цитата короче — не доказательство, длиннее — уже копирование абзаца. */
export const COMPETITOR_MIN_QUOTE = 20;
export const COMPETITOR_MAX_QUOTE = 280;

/** Статусы прогона. `pending` — строка создана, воркер ещё не взял её. */
export const COMPETITOR_RUN_STATUSES = ['pending', 'running', 'completed', 'failed'] as const;
export type CompetitorRunStatus = (typeof COMPETITOR_RUN_STATUSES)[number];

/** Жизненный цикл досье. Не путать со статусом анализа. */
export const COMPETITOR_LIFECYCLE_STATUSES = ['active', 'paused', 'archived'] as const;
export type CompetitorLifecycleStatus = (typeof COMPETITOR_LIFECYCLE_STATUSES)[number];

/** Фазы прогона: те же коды уходят в `progress.phase` и в карточку. */
export const COMPETITOR_RUN_PHASES = ['fetch', 'pages', 'analyze', 'build'] as const;
export type CompetitorRunPhase = (typeof COMPETITOR_RUN_PHASES)[number];

/** Категории ходов. Строго этот список: UI группирует по нему. */
export const COMPETITOR_CATEGORIES = ['feature', 'content', 'seo', 'pricing', 'ux', 'gtm'] as const;
export type CompetitorCategory = (typeof COMPETITOR_CATEGORIES)[number];

export const COMPETITOR_CONFIDENCE = ['high', 'medium', 'low'] as const;
export type CompetitorConfidence = (typeof COMPETITOR_CONFIDENCE)[number];

export type CompetitorErrorCode =
  | 'site_unreadable'
  | 'llm_failed'
  | 'invalid_report'
  | 'timeout'
  | 'storage'
  | 'internal';

export const COMPETITOR_ERROR_CODES: readonly CompetitorErrorCode[] = [
  'site_unreadable',
  'llm_failed',
  'invalid_report',
  'timeout',
  'storage',
  'internal',
];

/** Ошибка прогона с машинным кодом: её ловит `run.ts` и пишет в строку. */
export class CompetitorRunError extends Error {
  readonly code: CompetitorErrorCode;

  constructor(code: CompetitorErrorCode, message: string) {
    super(message);
    this.name = 'CompetitorRunError';
    this.code = code;
  }
}

export interface CompetitorProgress {
  phase: CompetitorRunPhase;
  done: number;
  total: number;
}

export const COMPETITOR_INITIAL_PROGRESS: CompetitorProgress = {
  phase: 'fetch',
  done: 0,
  total: 2,
};

/** Досье. `origin` — ключ идемпотентности, `url` — канонический адрес. */
export interface Competitor {
  id: string;
  url: string;
  origin: string;
  name: string;
  segment: string;
  tags: string[];
  notes: string;
  status: CompetitorLifecycleStatus;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface CompetitorPageFact {
  url: string;
  status: number;
  chars: number;
  error: string | null;
}

/** Снимок прочитанного. Хранится в `competitor_reports.facts`. */
export interface CompetitorFacts {
  title: string;
  description: string;
  h1: string;
  headings: string[];
  pages: CompetitorPageFact[];
  jsonLdTypes: string[];
  llmsTxt: boolean;
  robotsBlocked: string[];
  sitemapUrls: number;
  wordCount: number;
  lang: string;
  httpStatus: number;
  noindex: boolean;
  fetchedAt: string;
}

/** Один ход: что у конкурента, почему нам и как повторить. */
export interface CompetitorTakeaway {
  /** `t1…t12` присваивает сервер после сортировки. */
  id: string;
  category: CompetitorCategory;
  title: string;
  what: string;
  why: string;
  how: string;
  evidence: {
    /** Точная цитата из прочитанной страницы, 20–280 символов. */
    quote: string;
    /** URL страницы, из которой взята цитата. */
    url: string;
  };
  effort: 1 | 2 | 3;
  impact: 1 | 2 | 3;
  confidence: CompetitorConfidence;
  /** `true`, если цитата найдена в тексте прочитанной страницы. */
  verified: boolean;
}

export interface CompetitorDoNotCopy {
  what: string;
  why: string;
}

export interface CompetitorPositioning {
  audience: string;
  theirEdge: string;
  ourAngle: string;
}

/** Контракт `competitor-report-v1`. */
export interface CompetitorReport {
  version: string;
  lang: 'ru' | 'en';
  generatedAt: string;
  summary: string;
  positioning: CompetitorPositioning;
  takeaways: CompetitorTakeaway[];
  doNotCopy: CompetitorDoNotCopy[];
  limitations: string[];
  counts: Record<CompetitorCategory, number>;
}

export interface CompetitorFinopsStep {
  phase: CompetitorRunPhase;
  tokens: number;
  costUsd: number;
  durationMs: number;
}

export interface CompetitorFinops {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  costUsd: number;
  steps: CompetitorFinopsStep[];
}

/** Узкая проекция для списка и поллинга: без отчёта и сырого ответа LLM. */
export interface CompetitorRunSummary {
  id: string;
  competitorId: string;
  status: CompetitorRunStatus;
  reportLang: 'ru' | 'en';
  score: number | null;
  band: string | null;
  takeawaysCount: number;
  progress: CompetitorProgress;
  attempts: number;
  startedAt: string | null;
  createdAt: string;
  completedAt: string | null;
  errorCode: CompetitorErrorCode | null;
  errorMessage: string | null;
}

/** Полная строка `competitor_reports`. */
export interface CompetitorRun extends CompetitorRunSummary {
  report: CompetitorReport | null;
  facts: CompetitorFacts | null;
  techReport: Record<string, unknown>;
  finops: CompetitorFinops;
  tokensTotal: number;
  costUsd: number;
  promptVersion: string;
  reportVersion: string;
  rubricVersion: string;
  createdBy: string;
}

/** Карточка списка: досье + последний прогон (может быть `null`). */
export interface CompetitorCard {
  competitor: Competitor;
  latest: CompetitorRunSummary | null;
}

/** Полный ответ страницы конкурента. */
export interface CompetitorDetail {
  competitor: Competitor;
  latest: CompetitorRunSummary | null;
  history: CompetitorRunSummary[];
}

/**
 * Ключ конкурента: `https://www.Competitor.GE/ru` → `competitor.ge`.
 *
 * Функция чистая и изоморфная: её вызывают и роут (валидация), и хранилище
 * (защита от пустого origin). Схему добавляем сами: админ вводит домен.
 */
export function competitorOriginKey(rawUrl: string): string {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return '';

  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;

  try {
    return new URL(withScheme).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return '';
  }
}

/**
 * Канонический адрес сайта: `competitor.ge/pricing` → `https://competitor.ge/`.
 *
 * Анализ всегда читает главную и sitemap, поэтому путь в досье не храним:
 * иначе `competitor.ge` и `competitor.ge/pricing` стали бы двумя карточками.
 * `null` — это не адрес сайта (javascript:, data:, мусор).
 */
export function normalizeCompetitorUrl(rawUrl: string): string | null {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed || trimmed.length > 500) return null;

  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;

  try {
    const url = new URL(withScheme);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    if (!url.hostname) return null;
    // Публичный `http://` всё равно не пройдёт `assertFetchableUrl`, поэтому
    // канонизируем в https: иначе досье хранило бы заведомо нерабочий адрес.
    return `https://${url.host}/`;
  } catch {
    return null;
  }
}

/** Что показывать в списке: имя, иначе домен. */
export function competitorDisplayName(competitor: Pick<Competitor, 'name' | 'origin'>): string {
  return competitor.name.trim() || competitor.origin;
}
