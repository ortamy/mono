/**
 * Контракт AEO-отчёта (админка).
 *
 * Типы изоморфные: их импортирует и API (сервер), и дашборд (клиент), поэтому
 * здесь нет ни `node:`, ни сетевых зависимостей.
 *
 * Правило формулировок — как в `lib/competitor/types.ts`: в JSON живут только
 * числа и коды (`checkId`, `axis id`, `band`). Никаких «вы теряете 15% лидов»
 * в базе: текст собирается в UI из `lib/admin-i18n.ts` по коду. Иначе один и
 * тот же отчёт нельзя перевести на второй язык и нельзя пересчитать, не
 * перезапуская скан.
 *
 * Три блока отчёта намеренно разделены:
 *   - `AeoClientReport`  — вкладка Client (оси, конкуренты, impact, plan);
 *   - `AeoTechnicalReport` — вкладка Tech Ops (ошибки, сырые ответы, citations);
 *   - `AeoFinops`        — токены и стоимость (отдельной колонкой в БД тоже).
 */

import type {
  AuditBand,
  AuditCheckId,
  AuditCheckResult,
  AuditVisibility,
} from '@/lib/aeo-audit/types';

/** Версия контракта JSON. Меняется вместе с формой ниже, не молча. */
export const AEO_REPORT_VERSION = 'aeo-report-v3';

/**
 * Лицо отчёта. Код, а не текст: RU/EN-подписи живут в `profiles.ts`.
 *
 * `aeo` — прежнее поведение (топ-3 и план из рубрики); `web3-trust` — акцент на
 * Organization/sameAs/FAQ/llms.txt; `b2a-readiness` — путь автономного покупателя:
 * Offer → Organization → Contact и блок «Machine-readable data». Балл, бенчмарк
 * и чек-лист у профилей общие.
 */
export type AeoReportProfileId = 'aeo' | 'web3-trust' | 'b2a-readiness';

/**
 * Ключ сайта для тренда и идемпотентности: `https://www.Clinic.GE/ru` → `clinic.ge`.
 *
 * Идемпотентность активного прогона держится на `site_origin`, поэтому ключ
 * должен быть один на все формы ввода — иначе «clinic.ge» и «https://www.clinic.ge»
 * запустят два скана одного сайта. Функция чистая и изоморфная: её вызывают и
 * роут (валидация), и хранилище (защита от пустого значения).
 */
export function aeoOriginKey(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';

  // Схему добавляем сами: админ вводит «clinic.ge», а не полный URL.
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;

  try {
    return new URL(withScheme).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return '';
  }
}

/** Слаг роли в админке: карточка и запуск привязаны к нему. */
export const AEO_AUDITOR_SLUG = 'client-aeo-auditor';

/** Больше трёх конкурентов не сравниваем: это перестаёт читаться на графике. */
export const AEO_MAX_COMPETITORS = 3;

/** Сколько промптов задаём моделям в пробе видимости. */
export const AEO_PROBE_PROMPT_COUNT = 5;

/** Бенчмарк ниже этой выборки не показываем — иначе это не перцентиль, а мнение. */
export const AEO_BENCHMARK_MIN_SAMPLE = 20;

/** Тренд считаем по последним N завершённым прогонам. */
export const AEO_BENCHMARK_SAMPLE = 500;

export type AeoReportStatus = 'pending' | 'running' | 'completed' | 'failed';

export const AEO_REPORT_STATUSES: readonly AeoReportStatus[] = [
  'pending',
  'running',
  'completed',
  'failed',
];

/**
 * Фазы прогона. Это же значение уходит в `progress.phase` и в карточку:
 * «Сканируем 24 параметра…», «Сравниваем с конкурентами 2/3».
 */
export type AeoRunPhase = 'site' | 'competitors' | 'probes' | 'build';

export const AEO_RUN_PHASES: readonly AeoRunPhase[] = ['site', 'competitors', 'probes', 'build'];

export interface AeoProgress {
  phase: AeoRunPhase;
  done: number;
  total: number;
}

/** Что показывать, пока `progress` ещё не записан (только что созданная строка). */
export const AEO_INITIAL_PROGRESS: AeoProgress = { phase: 'site', done: 0, total: 1 };

/**
 * Пять осей радара — проекция тех же 24 проверок, а не второй скор.
 * `overall` отчёта — это `audit.score`; оси нужны только для формы профиля.
 */
export type AeoAxisId = 'readability' | 'trust' | 'depth' | 'technical' | 'mentions';

export const AEO_AXIS_IDS: readonly AeoAxisId[] = [
  'readability',
  'trust',
  'depth',
  'technical',
  'mentions',
];

/**
 * Точка радара. `weight` — вес группы категорий (сумма 100 для четырёх
 * детерминированных осей); у `mentions` вес `null`: она вне рубрики.
 *
 * `you`/`benchmark` — `null`, когда считать нечего: сайт не прочитан или выборка
 * бенчмарка меньше `AEO_BENCHMARK_MIN_SAMPLE`. Ноль здесь был бы враньём.
 */
export interface AeoAxis {
  id: AeoAxisId;
  you: number | null;
  benchmark: number | null;
  weight: number | null;
}

/** Строка бар-чарта: свой сайт всегда первый, `isOwn: true`. */
export interface AeoCompetitorBar {
  url: string;
  /** Балл по той же рубрике. `null` — конкурент не прочитан. */
  score: number | null;
  band: AuditBand | null;
  isOwn: boolean;
}

export interface AeoBenchmark {
  p75: number;
  median: number;
  sampleSize: number;
}

/** Сколько токенов и денег ушло на шаг. `phase` — тот же код, что в прогрессе. */
export interface AeoFinopsStep {
  phase: AeoRunPhase;
  tokens: number;
  costUsd: number;
  durationMs: number;
}

export interface AeoFinops {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  costUsd: number;
  steps: AeoFinopsStep[];
}

export interface AeoImpactAssumptions {
  /** Сколько визитов в месяц приходит из ответов ИИ. */
  aiReferredVisits: number;
  /** Конверсия сайта в лид, 0..1. */
  conversion: number;
  /** Средний чек сделки, $. */
  avgDealUsd: number;
}

/**
 * Одна денежная связка: проверка → баллы → диапазон $.
 *
 * `usdMonth` — диапазон, а не точка: любая одна цифра здесь была бы выдумкой.
 * `null` — данных для оценки нет (нет бенчмарка или нет допущений).
 */
export interface AeoImpactItem {
  checkId: AuditCheckId;
  /** Сколько баллов вернёт исправление. */
  points: number;
  usdMonth: { low: number; high: number } | null;
}

export interface AeoImpact {
  /** Разрыв с бенчмарком в баллах: `score - benchmark.median`. */
  benchmarkGap: number | null;
  /**
   * Оценка по всему разрыву, а не сумма `items`.
   *
   * `items` — атрибуция только топ-3 проблем (см. `audit.topIssues`), поэтому
   * их сумма всегда ≤ `headlineUsd`: деньги за остальные проверки не приписаны
   * никому, а не потеряны.
   */
  headlineUsd: { low: number; high: number } | null;
  items: AeoImpactItem[];
  assumptions: AeoImpactAssumptions;
  /**
   * Против чего считали деньги: `p75` нашей базы, лучший прочитанный конкурент
   * или абсолютный потенциал (все провалы исправлены). UI обязан подписать это
   * рядом с суммой — иначе «$2 500» висит без базы сравнения.
   */
  target: { score: number; source: 'benchmark' | 'competitor' | 'absolute' } | null;
  /** `true`, если считать деньги не на чем (нет бенчмарка). UI честно молчит. */
  insufficientData: boolean;
}

/**
 * Готовый артефакт правки. Агент отдаёт патч, а не совет «сделайте FAQ».
 * Код кладём текстом: его копируют в проект клиента как есть.
 */
export type AeoFixArtifact =
  | { kind: 'llms_txt'; content: string }
  | { kind: 'jsonld'; schemaType: string; content: string }
  | { kind: 'meta'; content: string };

/**
 * Готовый файл, привязанный к проверке. В отличие от `actionPlan[].fix`
 * (только топ-5), `clientReport.artifacts` содержит все применимые файлы:
 * иначе FAQPage с низким весом не попадал бы в handoff.
 */
export interface AeoArtifact {
  checkId: AuditCheckId;
  artifact: AeoFixArtifact;
}

export interface AeoActionItem {
  checkId: AuditCheckId;
  /** 1 — правка файла, 2 — правка шаблона, 3 — контент/структура. */
  effort: 1 | 2 | 3;
  /** Сколько баллов вернёт исправление — по нему сортировка. */
  points: number;
  fix: AeoFixArtifact | null;
}

/** Ось `mentions` снимается пробой; если проба выключена — её нет. */
export interface AeoProbeMeta {
  enabled: boolean;
  /** Модели пробы, как их зовёт провайдер: «gpt-4.1», «perplexity/sonar». */
  models: string[];
  prompts: number;
  at: string;
}

export interface AeoReportMeta {
  rubricVersion: string;
  /** Когда снимали сайт. Дата в шапке клиентского отчёта. */
  checkedAt: string;
  requestedUrl: string;
  finalUrl: string;
  /** HTTP последнего ответа сайта; `null` — сайт не прочитан. */
  httpStatus: number | null;
  /** `null` — выборка меньше порога, показывать перцентиль нечестно. */
  benchmark: AeoBenchmark | null;
  /** `null` — проба не запускалась (флаг выключен или нет ключа). */
  probe: AeoProbeMeta | null;
  /**
   * Потолок балла: закрытые AI-краулеры или `noindex` (рубрика, 49).
   * Нужен UI, чтобы объяснить, почему общий балл низкий, а оси высокие —
   * радар масштабируется этим же значением.
   */
  cap: number | null;
}

/** Вкладка Client. Всё, что нужно дашборду и PDF, без единого текстового вердикта. */
export interface AeoClientReport {
  meta: AeoReportMeta;
  score: number | null;
  band: AuditBand | null;
  deltaVsBenchmark: number | null;
  axes: AeoAxis[];
  competitors: AeoCompetitorBar[];
  impact: AeoImpact;
  actionPlan: AeoActionItem[];
  /**
   * Share of Voice: пять реальных запросов и ответы AI-поисковика.
   *
   * Добавлено в `aeo-report-v3`. Форма совпадает с публичным сканером
   * (`AuditVisibility`), поэтому UI может переиспользовать один блок. `null` —
   * пробу не запускали или ни один ответ не получен; это не «0 упоминаний».
   * Опционально: отчёты v1/v2 читаются и печатаются без этого поля.
   */
  visibility?: AuditVisibility | null;
  /**
   * Все применимые файлы правок: `llms.txt`, meta, Organization/FAQPage.
   * Добавлено в `aeo-report-v3`; старые отчёты читаются без поля.
   */
  artifacts?: AeoArtifact[];
  /**
   * Все 24 проверки с evidence. Добавлено в `aeo-report-v2`: без них клиентский
   * PDF не может показать чек-лист, а `techReport` содержит только ошибки
   * ресурсов и сырые ответы LLM, которые клиенту отдавать нельзя.
   * Опционально: отчёты v1 читаются и печатаются без этого блока.
   */
  checks?: AuditCheckResult[];
  /**
   * Лицо отчёта. Опционально: отчёты, собранные до появления профилей,
   * читаются как `aeo` (`profileById` возвращает безопасный дефолт).
   */
  profile?: AeoReportProfileId;
}

/**
 * Проверка, которую не удалось выполнить. Отдельно от `topIssues`: это не
 * «плохо на сайте», это «мы не смогли посмотреть» — разные сообщения клиенту.
 */
export interface AeoFailedCheck {
  checkId: AuditCheckId | 'site_fetch';
  httpStatus: number | null;
  /** Машинный код: `forbidden`, `timeout`, `parse_error: …`. Не для клиента. */
  error: string;
  /**
   * `null` — длительность не измерялась. Ноль здесь был бы утверждением
   * «ответ мгновенный», а мы этого не мерили.
   */
  durationMs: number | null;
}

/** Один вопрос к модели и что она ответила. Сырьё для Tech Ops. */
export interface AeoProbeRun {
  /** Стабильный код промпта (`local_top3`, `how_to_choose`, …), не текст. */
  promptId: string;
  /** Текст, который реально отправили. Нужен, чтобы прогон был воспроизводим. */
  prompt: string;
  model: string;
  /**
   * `true` — клиент упомянут; `false` — модель ответила и не упомянула;
   * `null` — ответа нет (ошибка/таймаут). `null` нельзя показывать как «нет».
   */
  found: boolean | null;
  /** Позиция в ответе, если упомянут; `null` — не упомянут или не считали. */
  rank: number | null;
  /** Ссылки, которые модель привела. Пустой массив — цитат нет. */
  citations: string[];
  /** Обрезанный ответ: полный может быть 10+ КБ, для диагностики хватает. */
  answer: string;
  httpStatus: number | null;
  durationMs: number;
  promptTokens: number;
  completionTokens: number;
  tokens: number;
  costUsd: number;
  /** Машинный код ошибки провайдера, если `found === null`. */
  error: string | null;
}

export interface AeoTechnicalReport {
  failedChecks: AeoFailedCheck[];
  probes: AeoProbeRun[];
}

export type AeoErrorCode =
  | 'site_unreadable'
  | 'probe_failed'
  | 'storage'
  | 'timeout'
  | 'internal';

/** Точка тренда: один завершённый прогон. `date` — `YYYY-MM-DD` (UTC). */
export interface AeoHistoryPoint {
  date: string;
  score: number;
}

/* -------------------------------------------------------------------------- */
/* Контракт запуска (POST /api/aeo-agent/run)                                 */
/* -------------------------------------------------------------------------- */

/** Поле формы запуска: по нему клиент рисует ошибку под конкретным инпутом. */
export type AeoRunField = 'url' | 'competitors' | 'clientLabel' | 'orderId';

export const AEO_RUN_FIELDS: readonly AeoRunField[] = [
  'url',
  'competitors',
  'clientLabel',
  'orderId',
];

/** Сколько конкурентов вообще принимаем на вход (валидными оставляем 3). */
export const AEO_MAX_COMPETITOR_INPUTS = 10;

/**
 * Почему конкурент не попал в прогон. `limit` — валидный, но сверх трёх;
 * остальные причины означают, что адрес не годится.
 */
export type AeoCompetitorSkipReason =
  | 'invalid_url'
  | 'invalid_host'
  | 'private_host'
  | 'own_site'
  | 'duplicate'
  | 'limit';

export interface AeoRunSkippedCompetitor {
  /** Как ввёл админ — чтобы в интерфейсе было видно, что именно пропущено. */
  input: string;
  reason: AeoCompetitorSkipReason;
}

/**
 * Полная строка `aeo_reports` в camelCase.
 */
export interface AeoReport {
  id: string;
  siteUrl: string;
  siteOrigin: string;
  clientLabel: string;
  /** Аккаунт-владелец. NULL — студийный прогон «с улицы». */
  accountId: string | null;
  /** Оплаченный заказ. NULL — студийный прогон; UNIQUE по непустому значению. */
  orderId: string | null;
  /** Когда клиенту ушло письмо «отчёт готов». NULL — не отправляли. */
  notifiedAt: string | null;
  status: AeoReportStatus;
  score: number | null;
  band: AuditBand | null;
  rubricVersion: string;
  reportVersion: string;
  /** Лицо отчёта: `aeo`, `web3-trust` или `b2a-readiness`. Старые строки читаются как `aeo`. */
  profile: AeoReportProfileId;
  competitorUrls: string[];
  clientReport: AeoClientReport | null;
  techReport: AeoTechnicalReport | null;
  finops: AeoFinops;
  progress: AeoProgress;
  tokensTotal: number;
  costUsd: number;
  attempts: number;
  errorCode: AeoErrorCode | null;
  errorMessage: string | null;
  createdBy: string;
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
}

/**
 * Узкая проекция для списков и поллинга.
 *
 * Полная строка тянет `tech_report` (сырые ответы LLM) — в списке отчётов и в
 * опросе статуса это лишние сотни килобайт на каждый тик.
 */
export interface AeoReportSummary {
  id: string;
  siteOrigin: string;
  clientLabel: string;
  /** Аккаунт-владелец. NULL — студийный прогон. */
  accountId: string | null;
  /** Оплаченный заказ. NULL — студийный прогон. */
  orderId: string | null;
  /**
   * Лицо отчёта. Нужно карточке «Мои агенты», чтобы не открыть чужой отчёт:
   * у аккаунта может быть несколько разовых аудитов (AEO / Web3 / B2A).
   */
  profile: AeoReportProfileId;
  status: AeoReportStatus;
  score: number | null;
  band: AuditBand | null;
  progress: AeoProgress;
  /**
   * Нужны поллингу для перехвата зависшего прогона: без них нельзя решить,
   * можно ли взять строку в работу (`isAeoReportClaimable`).
   */
  attempts: number;
  startedAt: string | null;
  createdAt: string;
  completedAt: string | null;
  errorCode: AeoErrorCode | null;
  errorMessage: string | null;
}
