import type { NicheId } from '@/lib/analytics/niches';

/**
 * Модель трёх графиков нижней части `/admin/analytics`.
 *
 * Модуль изоморфный: типы импортирует и серверный агрегатор (`lib/admin/analytics.ts`),
 * и клиентские графики (`components/admin/charts/*`). Здесь только данные —
 * ни `fs`, ни `next/server`, ни Supabase.
 *
 * Деньги везде в USD: `orders.currency` имеет CHECK `'USD'` (106:90), а `cost_usd`
 * в `agent_runs`/`aeo_reports` — уже доллары по прайсу, не счёт провайдера.
 */

/**
 * Состояние источника данных. Это не «ноль», а разные новости:
 *   • `supabase` — прочитали, данные есть;
 *   • `empty` — прочитали, данных нет (честное пустое состояние);
 *   • `sparse` — данных мало для выводов (спрос по нишам);
 *   • `unavailable` — прочитать не удалось (нет таблицы/доступа/режим файлов).
 */
export type ChartSource = 'supabase' | 'empty' | 'sparse' | 'unavailable';

/** Вид продажи в `orders.kind`; подписка вынесена отдельно и в строки не попадает. */
export type ProductOrderKind = 'agent' | 'bundle' | 'service';

/** Строка «Деньги по агентам»: один товар каталога. */
export interface ProductRevenueRow {
  /** `product_id`; при потере FK — `sku:<slug>`, чтобы строка не исчезла. */
  id: string;
  slug: string;
  /** Подписи из `marketplace_products.copy`; null — UI берёт slug. */
  nameRu: string | null;
  nameEn: string | null;
  kind: ProductOrderKind;
  revenueUsd: number;
  orderCount: number;
  runCount: number;
  successRunCount: number;
}

export interface RevenueByProductChart {
  windowDays: number;
  source: ChartSource;
  currency: 'USD';
  /** Сумма выручки по товарам (без подписки): база для процентов и осей. */
  totalUsd: number;
  orderCount: number;
  /** Топ-6 по выручке; порядок фиксирован, чтобы скриншоты не «прыгали». */
  rows: ProductRevenueRow[];
  /**
   * Всё, что не попало в топ — чтобы проценты сходились в обоих режимах
   * (выручка и запуски считаются по одним и тем же строкам).
   */
  rest: { count: number; revenueUsd: number; runCount: number } | null;
  /**
   * Подписка Agent OS отдельно: это доступ, а не агент. Смешивать в одном
   * миксе нельзя — иначе одна строка `os-base` перевесит всех агентов.
   */
  subscription: { revenueUsd: number; orderCount: number } | null;
}

/** Один сектор доната. */
export interface NicheSlice {
  id: NicheId;
  count: number;
  sharePct: number;
}

export interface DemandByNicheChart {
  windowDays: number;
  source: ChartSource;
  /** Сколько сканов попало в окно. */
  scans: number;
  /** Сколько уникальных сайтов за окно (подпись карточки). */
  uniqueSites: number;
  /** Доля сканов, которым удалось определить нишу, %. */
  classifiedPct: number;
  /** Топ-5 ниш по убыванию + «не определено» последним. */
  slices: NicheSlice[];
  /** Ниши, не попавшие в топ. */
  rest: { count: number } | null;
  /** Версия словаря: распределения разных версий нельзя сравнивать молча. */
  heuristicVersion: number;
}

export interface MarginDay {
  /** `YYYY-MM-DD`, календарь Тбилиси. */
  date: string;
  revenueUsd: number;
  costUsd: number;
}

export interface ProductMarginRow {
  id: string;
  slug: string;
  nameRu: string | null;
  nameEn: string | null;
  revenueUsd: number;
  costUsd: number;
  marginUsd: number;
  /** `null` при нулевой выручке: процент без знаменателя не существует. */
  marginPct: number | null;
}

/** Что заведомо не попадает в расход: у этих контуров нет `cost_usd`. */
export type UnpricedSurface = 'widget' | 'outreach' | 'crawler' | 'failed_runs';

export interface MarginChart {
  windowDays: number;
  source: ChartSource;
  /** Ровно `windowDays` точек; дни без событий — нули, а не пропуски. */
  series: MarginDay[];
  totals: { revenueUsd: number; costUsd: number; marginUsd: number; marginPct: number | null };
  coverage: {
    runs: number;
    pricedRuns: number;
    /** `pricedRuns / runs`, %. Рядом с любой суммой расхода. */
    pricedPct: number;
    scans: number;
    unpricedSurfaces: UnpricedSurface[];
  };
  /** Топ-5 товаров по модулю маржи — ответ на «где мы в минусе». */
  byProduct: ProductMarginRow[];
  /** Расход прогонов без товара (админские запуски) и выручка без товара. */
  unattributed: { revenueUsd: number; costUsd: number };
}

export interface AnalyticsCharts {
  revenueByProduct: RevenueByProductChart;
  demandByNiche: DemandByNicheChart;
  margin: MarginChart;
}

/**
 * Срез подписок для верхних KPI. Считается из `subscriptions` (106), а не из
 * удалённых `accounts.plan*`: после Большого взрыва (105) этих колонок нет.
 */
export interface SubscriptionMetricsSlice {
  /** MRR сейчас: живые платные периоды × цена `os-base`. */
  mrrUsd: number;
  /** MRR на начало текущего месяца: периоды, покрывавшие эту дату. */
  previousMrrUsd: number;
  /** Аккаунты с живым платным периодом (`active`/`past_due`). */
  paidClients: number;
  /** Аккаунты когда-либо оплатившие заказ — шаг «Оплата» воронки. */
  everPaidClients: number;
  /** Платные периоды истекли: деньги уже не приходят. */
  expiredClients: number;
  /** Платные периоды кончаются в ближайшие 7 дней. */
  expiringClients: number;
  /** Цена месяца Agent OS, которую реально взяли из каталога. */
  osBasePriceUsd: number;
  /** true — цену взяли из каталога; false — константа-фолбэк. */
  priceFromCatalog: boolean;
}
