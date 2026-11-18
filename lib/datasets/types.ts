/**
 * Контракт микро-датасета: одна строка CSV и один блок JSON на сайт.
 *
 * Модуль изоморфный: ни сети, ни `node:`, ни `next/*`. Сеть подаётся снаружи
 * функцией `ScanSite`, поэтому `lib/datasets/` проверяется тестами без интернета,
 * а CLI остаётся тонким слоем ввода-вывода.
 *
 * Почему `facts` — проекция, а не `SiteFacts`: внутри фактов лежат `llmsTxt.text`,
 * `robots.text` и `sitemap.text` — до 200–400 КБ чужого контента на сайт. Дамп
 * целиком раздул бы файл и притащил в продаваемый датасет чужие тексты, поэтому
 * в JSON попадает только то, что нужно отчёту: заголовки, мета, JSON-LD-сводка,
 * наличие файлов.
 */

import type { B2aReport } from '@/lib/aeo-audit/b2a';
import type { AuditBand, AuditCheckId, AuditResponse } from '@/lib/aeo-audit/types';
import type { CompanyNameMatch } from '@/lib/site-facts/company-name';
import type {
  SiteFaqPair,
  SiteHeading,
  SiteOrganization,
} from '@/lib/site-facts/types';

/** Версия схемы JSON. Меняется только вместе с формой файла. */
export const DATASET_SCHEMA_VERSION = 'micro-dataset-v1' as const;

/** Порог `B2A Ready = Yes`: полосы `stable`/`strong` (score ≥ 60). */
export const B2A_READY_THRESHOLD = 60;

/** Меньше читаемых сайтов — выборка слишком мала для «индекса». */
export const MIN_READABLE_FOR_INDEX = 10;

/**
 * Почему строки нет в датасете или почему у неё нет балла.
 *
 * `error` в CSV — только транспорт/HTTP: `input_error` и `internal` тоже дают
 * `Error` в колонке Total Score, но в JSON различимы по `errorCode`.
 */
export type DatasetErrorCode =
  | 'input_error'
  | 'transport'
  | 'http_error'
  | 'unreadable'
  | 'js_rendered'
  | 'internal';

/** Статус строки — отдельная колонка CSV, чтобы Excel мог сортировать. */
export type DatasetStatus = 'ok' | 'unreadable' | 'js_rendered' | 'error';

export interface DatasetInputEntry {
  /** 1-based номер строки в файле — для диагностики. */
  line: number;
  /** Строка как была в файле, после trim. */
  raw: string;
}

export type DatasetSkipReason = 'comment' | 'duplicate';

export interface DatasetInputSkip {
  line: number;
  raw: string;
  reason: DatasetSkipReason;
}

export interface DatasetInputWarning {
  line: number;
  raw: string;
  message: string;
}

export interface ParsedUrlFile {
  entries: DatasetInputEntry[];
  skipped: DatasetInputSkip[];
  warnings: DatasetInputWarning[];
}

/** Проекция `SiteFacts` без сырых `.text`-полей. */
export interface DatasetFactsProjection {
  origin: string;
  fetchedAt: string;
  status: number;
  ok: boolean;
  title: string;
  description: string;
  siteName: string;
  h1: string;
  h1Count: number;
  headings: SiteHeading[];
  lang: string;
  canonical: string;
  wordCount: number;
  images: { total: number; withAlt: number };
  jsonLd: {
    blocks: number;
    types: string[];
    invalidBlocks: number;
    hasFaqPage: boolean;
    hasSameAs: boolean;
    organization: SiteOrganization | null;
    faqPairs: SiteFaqPair[];
  };
  llmsTxt: { ok: boolean; status: number; chars: number };
  robots: { ok: boolean; status: number; sitemapLine: boolean; blockedBots: string[] };
  sitemap: { ok: boolean; status: number; urls: number };
  noindex: boolean;
  reviewsSignal: boolean;
  contactLinks: number;
  socialLinks: number;
  jsRendered: boolean;
  truncated: boolean;
}

export interface DatasetSiteResult {
  /** 1-based строка входного файла. */
  line: number;
  inputUrl: string;
  requestedUrl: string | null;
  finalUrl: string | null;
  status: DatasetStatus;
  errorCode: DatasetErrorCode | null;
  errorMessage: string | null;
  company: CompanyNameMatch | null;
  /** Общий AEO-балл (24 проверки) или `null`, если сайт не читается. */
  score: number | null;
  band: AuditBand | null;
  /** Полный ответ аудита: 24 проверки, категории, топ-проблемы, meta. */
  audit: AuditResponse | null;
  /** B2A-слой отдельно: 5 проверок и свой score. */
  b2a: B2aReport | null;
  facts: DatasetFactsProjection | null;
  durationMs: number;
}

export interface DatasetMeta {
  schemaVersion: typeof DATASET_SCHEMA_VERSION;
  niche: string;
  slug: string;
  /** Заголовок будущего отчёта: `AEO Readiness Index for <niche>`. */
  title: string;
  generatedAt: string;
  inputFile: string;
  /** sha256 входного файла; `null`, если хэш не передали. */
  inputHash: string | null;
  versions: {
    aeo: string;
    b2a: string;
    dataset: typeof DATASET_SCHEMA_VERSION;
  };
  options: {
    concurrency: number;
    b2a: boolean;
    retries: number;
  };
  thresholds: {
    b2aReady: number;
    minReadableForIndex: number;
  };
  sample: {
    urls: number;
    readable: number;
    unreadable: number;
    jsRendered: number;
    errored: number;
    skipped: number;
  };
}

export interface DatasetSummary {
  sites: number;
  ok: number;
  unreadable: number;
  jsRendered: number;
  errors: number;
  /** Средние только по читаемым сайтам: `Error` не должен занижать нишу. */
  score: {
    average: number | null;
    median: number | null;
    min: number | null;
    max: number | null;
  };
  bands: Record<AuditBand, number>;
  /** Сколько сайтов из измеренных не имеют llms.txt / JSON-LD. */
  missingLlmsTxt: number;
  missingJsonLd: number;
  b2aReady: number;
  /** Знаменатели для долей: «Yes 3 из 12», а не «3 из 30». */
  measured: {
    llmsTxt: number;
    jsonLd: number;
    b2a: number;
  };
  /** Где ниша теряет больше всего баллов: сумма по читаемым сайтам. */
  topLostChecks: Array<{
    id: AuditCheckId;
    sites: number;
    points: number;
  }>;
  /** Сайты, чей балл ограничен cap-ом (noindex или блокировка краулеров). */
  cappedSites: number;
}

export interface DatasetResult {
  meta: DatasetMeta;
  summary: DatasetSummary;
  sites: DatasetSiteResult[];
  skipped: DatasetInputSkip[];
  warnings: DatasetInputWarning[];
}
