import type { AccountPlan } from '@/lib/accounts/types';

import type { AnalyticsCharts } from './analytics-types';

/**
 * Модель внутренних метрик админки.
 *
 * Модуль изоморфный: типы импортирует и серверный агрегатор, и клиентские
 * панели. Поэтому здесь только данные и подписи — ни `fs`, ни `next/server`.
 */

export interface DailyMetricPoint {
  /** Локальная дата Тбилиси, YYYY-MM-DD. */
  date: string;
  value: number;
}

export interface MetricBlock {
  current: number;
  previous: number;
  /** null — сравнивать не с чем (прошлый период пуст). */
  deltaPct: number | null;
}

export interface MrrMetric extends MetricBlock {
  currency: string;
}

export interface PaidClientsMetric extends MetricBlock {
  target: number;
  free: number;
  conversionPct: number;
}

export interface FunnelStep {
  id: 'registered' | 'knowledge' | 'dialog' | 'paid';
  label: string;
  count: number;
  /** Доля от первого шага (регистрации), %. */
  sharePct: number;
  /** Потери относительно предыдущего шага, %. null для первого шага. */
  lossPct: number | null;
}

export interface PlanMetric {
  plan: AccountPlan;
  count: number;
  mrr: number;
}

export interface ApiErrorEntry {
  id: string;
  at: string;
  source: string;
  message: string;
}

export interface WidgetMetricSummary {
  opens: number;
  messages: number;
  bookingStarted: number;
  bookingCompleted: number;
  /** completed / opens, %. */
  conversionPct: number;
  /** completed / started, %. */
  startedToCompletedPct: number;
  /** supabase — widget_events; file — временный счётчик lib/widget-metrics.ts. */
  source: 'supabase' | 'file';
}

export interface ParserMetricSummary {
  sitesChecked: number;
  widgetsFound: number;
  scans: number;
  uniqueSites: number;
  byWidget: { widget: string; count: number }[];
  recent: { url: string; widget: string; foundAt: string | null }[];
}

/** Источники трафика: те же метки, что в CHECK таблицы `site_analytics`. */
export const SITE_SOURCES = [
  'direct',
  'google',
  'yandex',
  'telegram',
  'linkedin',
  'facebook',
  'instagram',
  'email',
  'other',
] as const;
export type SiteSource = (typeof SITE_SOURCES)[number];

/** Устройства: три значения CHECK-а таблицы `site_analytics.device_type`. */
export const SITE_DEVICES = ['mobile', 'desktop', 'tablet'] as const;
export type SiteDevice = (typeof SITE_DEVICES)[number];

/**
 * Строка журнала просмотров (`site_analytics`, миграция 059).
 *
 * Имена полей в camelCase: строки приходят из Supabase и сразу
 * перекладываются в эту форму, чтобы агрегатор не зависел от имён колонок.
 */
export interface SiteViewRow {
  path: string;
  referrerHost: string | null;
  source: SiteSource;
  device: SiteDevice;
  createdAt: string;
}

/** Пара «метка → число» для топов и разрезов. */
export interface SiteCountEntry<T extends string> {
  id: T;
  count: number;
}

/**
 * Трафик самого сайта: собственный счётчик вместо внешних.
 *
 * `source = 'unavailable'` — таблица ещё не создана (миграция 059 не
 * выполнена). Тогда UI показывает одну честную строку с инструкцией, а не
 * нули: «0 просмотров» и «счётчика нет» — разные новости.
 */
export interface SiteMetricSummary {
  source: 'supabase' | 'unavailable';
  totalViews: number;
  previousViews: number;
  deltaPct: number | null;
  series: DailyMetricPoint[];
  /** Топ-5 источников; остальное сведено в `restSources`/`restSourceViews`. */
  sources: SiteCountEntry<SiteSource>[];
  restSources: number;
  restSourceViews: number;
  /** Топ-5 страниц. */
  paths: SiteCountEntry<string>[];
  /** Все три устройства всегда на месте, чтобы подпись не прыгала. */
  devices: SiteCountEntry<SiteDevice>[];
}

export interface SystemMetricSummary {
  llmRequests: number;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  /** Сколько вызовов ушло на DeepSeek после отказа OpenRouter. */
  fallbacks: number;
  errors: number;
  hitlEscalations: number;
  /** Сессии, которые ждут менеджера прямо сейчас. */
  waitingNow: number;
  recentErrors: ApiErrorEntry[];
}

/** Один день B2A-потока: успешные/неуспешные попытки и фактически списанные USDC. */
export interface X402DailyPoint {
  /** Локальная дата Тбилиси, YYYY-MM-DD. */
  date: string;
  success: number;
  failed: number;
  revenueUsd: number;
}

/**
 * B2A-срез: агентские платежи в USDC через x402 (`x402_payments`, миграция 126).
 *
 * Почему отдельный блок, а не поля в KPI: у B2B и B2A разные единицы учёта.
 * MRR — это подписка в USD; здесь — pay-per-call в USDC. Складывать их в одно
 * число без подписи «≈» нельзя, поэтому контракт намеренно раздельный.
 *
 * `source: 'unavailable'` — журнал не прочитан (нет Supabase или таблицы).
 * Это не ноль: ноль означал бы «агенты не платили», а не «данных нет».
 */
export interface B2aMetricSummary {
  source: 'supabase' | 'unavailable';
  /**
   * Настроен ли приём x402 (`X402_PAY_TO` и валидный конфиг). `false` — роут
   * отвечает 503; это не «нет продаж», а «приём выключен». Health v2 режет
   * оценку B2A в этом случае.
   */
  configured: boolean;
  /** Окно основного среза. Сейчас всегда 30 дней. */
  windowDays: number;
  revenue24hUsd: number;
  revenue30dUsd: number;
  /** Предыдущие 30 дней — только для дельты, не для «выручки за всё время». */
  revenuePrev30dUsd: number;
  calls24h: number;
  calls30d: number;
  callsPrev30d: number;
  failed24h: number;
  failed30d: number;
  /** success / (success + failed) за 24 ч. `null` — попыток не было. */
  settleRate24hPct: number | null;
  uniquePayers30d: number;
  /** Плательщики с двумя и более успешными вызовами за 30 дней. */
  repeatPayers30d: number;
  /** Доля топ-1 плательщика в выручке, %. `null` — выручки нет. */
  topPayerSharePct: number | null;
  lastSettledAt: string | null;
  lastSettledUsd: number | null;
  lastPayer: string | null;
  lastFailedAt: string | null;
  /** Причина последнего отказа: errorReason фасилитатора или handler_failed. */
  lastErrorReason: string | null;
  /** Bazaar: сколько платежей с объявленным расширением и без. */
  bazaar: {
    declared: number;
    absent: number;
    /** declared / (declared + absent), %. `null` — платежей не было. */
    declaredPct: number | null;
  };
  /** Парето ошибок по классам (facilitator/handler/settlement/…). */
  errors: { errorClass: string; count: number }[];
  /** 402-челленджи paid-POST за 30 дней: «увидел цену». */
  challenges30d: number;
  /** Из них с подписью: агент попытался заплатить. */
  signedChallenges30d: number;
  /** GET-discovery за 30 дней: индексаторы/сканеры, не покупатели. */
  discoveryChallenges30d: number;
  /** success calls / paid challenges, %. `null` — челленджей не было. */
  challengeToSettlePct: number | null;
  /** Uptime paid_api за 24 ч из независимых проб. `null` — проб нет. */
  availability24hPct: number | null;
  lastProbeAt: string | null;
  /** Медиана и p95 времени ответа платного роута за 30 дней. `null` — нет данных. */
  latencyP50Ms: number | null;
  latencyP95Ms: number | null;
  /** Последние пробы: чек-лист Bazaar/402index. `null` — пробы не проводились. */
  probes: {
    paidApiOk: boolean | null;
    openapiOk: boolean | null;
    wellKnownOk: boolean | null;
  };
  /** Ровно `windowDays` точек; дни без событий — нули, а не пропуски. */
  daily: X402DailyPoint[];
  /** Сколько строк журнала прочитано: подпись честности выборки. */
  rowsRead: number;
  /** true — выборка упёрлась в лимит, цифры могут быть занижены. */
  truncated: boolean;
}

/**
 * Полоса здоровья продукта.
 *
 * Цвет — только подсказка: рядом всегда стоит текстовая подпись, потому что
 * оценка не должна читаться одним цветом (доступность и скриншоты).
 */
export const HEALTH_BANDS = ['critical', 'watch', 'stable', 'strong'] as const;
export type HealthBand = (typeof HEALTH_BANDS)[number];

/**
 * Компоненты B2B. Ops-контур вынесен в отдельную группу: ошибки API/LLM — не
 * «здоровье продаж», и смешивать их с выручкой в одном ряду нельзя.
 *
 * `retention` появился в v2: раньше просрочка и истечение жили только в
 * подписях, а на итоговый балл не влияли.
 */
export const HEALTH_COMPONENT_IDS = [
  'revenue',
  'conversion',
  'retention',
  'engagement',
  'growth',
] as const;
export type HealthComponentId = (typeof HEALTH_COMPONENT_IDS)[number];

export interface HealthComponentScore {
  id: HealthComponentId;
  /** 0–100. При нехватке данных — нейтральные 50 и `insufficientData`. */
  score: number;
  /** Вес компонента внутри B2B, сумма весов = 100. */
  weight: number;
  /** true — сравнивать не с чем (пустой период, пустая база). */
  insufficientData: boolean;
}

/** Три группы итоговой оценки. */
export const HEALTH_GROUP_IDS = ['b2b', 'b2a', 'ops'] as const;
export type HealthGroupId = (typeof HEALTH_GROUP_IDS)[number];

export interface HealthGroupScore {
  id: HealthGroupId;
  score: number;
  /** Вес группы в итоге, сумма = 100. */
  weight: number;
  insufficientData: boolean;
}

/** Жёсткое ограничение: потолок, который нельзя превысить ростом других групп. */
export type HealthCapId = 'x402-disabled' | 'settle-rate' | 'no-settle-72h';

export interface HealthCap {
  id: HealthCapId;
  /** Потолок B2A (и итога — для x402-disabled). */
  limit: number;
  applied: boolean;
}

/**
 * Детерминированная оценка здоровья продукта.
 *
 * Считается на сервере в `buildAdminMetrics` и приходит клиенту вместе с
 * остальными метриками: отдельного запроса и LLM на каждый рендер нет.
 */
export interface HealthScore {
  /** Итог 0–100. */
  score: number;
  band: HealthBand;
  /** Версия формулы; см. `lib/admin/health-config.ts`. */
  version: number;
  /** Детализация B2B: из этих компонентов собирается группа b2b. */
  components: HealthComponentScore[];
  /** Три группы: B2B, B2A и Ops. */
  groups: HealthGroupScore[];
  /** Сработавшие жёсткие ограничения: их нужно показать текстом. */
  caps: HealthCap[];
  /** Настроен ли приём x402. false — B2A-оценка ограничена, даже если данных нет. */
  b2aConfigured: boolean;
  /** Платные аккаунты с действующим сроком (без просроченных). */
  billablePaidClients: number;
  /** Цель по платным клиентам на момент расчёта. */
  paidTarget: number;
  totalAccounts: number;
  /** Платные аккаунты с истёкшим сроком: они уже не приносят MRR. */
  expiredAccounts: number;
  /** Платные аккаунты, у которых срок кончается в ближайшие 7 дней. */
  expiringAccounts: number;
  /** Активная конверсия free → paid: billable paid / все аккаунты, %. */
  activePaidConversionPct: number;
  /** Аккаунты с диалогом за 30 дней / все аккаунты, %. */
  activeRatioPct: number;
  /**
   * true — часть данных неполная (файловый fallback, пустые периоды,
   * предупреждения). UI обязан показать это явно, а не выдавать оценку за
   * точную.
   */
  lowConfidence: boolean;
}

export interface AdminMetrics {
  generatedAt: string;
  rangeDays: number;
  storageMode: 'supabase' | 'file';
  /**
   * Сколько демо/тестовых заявок не попало в цифры. Нужно только для честной
   * подписи в интерфейсе: исключение не должно выглядеть как «данные пропали».
   * В health score это число не входит и предупреждением не считается.
   */
  excludedDemoLeads: number;
  /**
   * Детерминированная оценка здоровья. Живёт рядом с KPI, а не в отдельной
   * таблице: пересчитывается из тех же данных и не требует LLM.
   */
  health: HealthScore;
  kpi: {
    mrr: MrrMetric;
    paidClients: PaidClientsMetric;
    leads: MetricBlock;
    dialogs: MetricBlock;
    registrations: MetricBlock;
    /**
     * Аккаунты, у которых был хотя бы один диалог за окно.
     *
     * Отдельно от `paidClients`: платный аккаунт без диалогов — это деньги,
     * которые скоро закончатся, а «активные» показывают, пользуются ли
     * продуктом вообще.
     */
    activeAccounts: MetricBlock;
  };
  series: {
    registrations: DailyMetricPoint[];
    dialogs: DailyMetricPoint[];
    leads: DailyMetricPoint[];
  };
  funnel: FunnelStep[];
  /**
   * Разрез по тарифам. После миграции 105 проданных тарифов `start/growth/
   * enterprise` нет: единственный SKU — `os-base`, поэтому вся платная масса
   * (и весь MRR) живёт в слоте `start`, а `growth`/`enterprise` нулевые.
   * Поле сохранено, чтобы не ломать контракт панелей.
   */
  plans: PlanMetric[];
  /**
   * Фактически полученное по книге заказов (`orders`) за окно.
   *
   * Отдельно от MRR, потому что это разные величины: MRR — сколько платят в
   * месяц по живым подпискам, а здесь — сколько денег реально пришло (включая
   * разовые покупки агентов и связок). Сложить USD и GEL в одно число нельзя,
   * поэтому массив, а не скаляр; сейчас валюта одна — USD.
   */
  revenue: {
    payments: number;
    byCurrency: { currency: string; amount: number }[];
  };
  /**
   * Три глубоких графика нижней части вкладки: деньги по агентам, спрос по
   * нишам, маржа AI. Считаются из `orders`/`agent_runs`/`aeo_reports`, а не из
   * удалённых `payments` (миграция 105).
   */
  analytics: AnalyticsCharts;
  widget: WidgetMetricSummary;
  /** Трафик сайта: свой счётчик (миграция 059), без внешних сервисов. */
  site: SiteMetricSummary;
  parser: ParserMetricSummary;
  system: SystemMetricSummary;
  /**
   * Агентский поток: x402-платежи в USDC. Не входит в `kpi.mrr` и в
   * `revenue` намеренно — это другой рельс с другой единицей учёта.
   */
  b2a: B2aMetricSummary;
  /** Некритичные проблемы: нет миграции, упал запрос, файловый fallback. */
  warnings: string[];
}
