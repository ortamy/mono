import type { AdminPayment } from '@/lib/admin/payments';
import type { AdminAccountRow } from '@/lib/admin/types';

/**
 * Контракт раздела «Воронки».
 *
 * Идея: воронка — это набор стадий, каждая из которых читается из одной
 * таблицы по декларативному предикату. Никакого SQL в определениях: правило —
 * данные, поэтому его можно проверить тестом без базы, а новый продукт
 * добавляется записью в массив, а не новым запросом.
 *
 * PII здесь нет по построению: наружу уходят только счётчики, деньги и коды.
 * Email используется один раз — чтобы посчитать `sha256` и склеить человека
 * между этапами; в снимок он не попадает.
 */

export type FunnelId =
  | 'aeo-audit'
  | 'widget-subscription'
  | 'marketplace-agent'
  | 'project-impl'
  | 'x402-payments';

export type FunnelWindow = 7 | 30 | 90;

/**
 * Источники, которые реально участвуют в стадиях.
 *
 * `landing-leads` в стадиях не используется: заявка с лендинга и гостевой
 * AEO-чекаут — разные воронки, а связка «лид → чекаут» по email на текущем
 * объёме даёт ноль совпадений. Лиды читаются отдельно — для сигналов
 * (`identity-gap`, `lead-source-silent`), а не как этап.
 */
export type FunnelSourceId =
  | 'aeo-sessions'
  | 'accounts'
  | 'marketplace-orders'
  | 'installed-agents'
  | 'agent-runs'
  | 'projects'
  | 'x402-payments'
  | 'x402-challenges';

export type StageOp = 'eq' | 'neq' | 'in' | 'notNull' | 'gt' | 'gte';

/**
 * Предикат стадии. Поле — ключ нормализованной строки источника (camelCase),
 * а не имя колонки БД: адаптер источника уже привёл строку к контракту.
 */
export interface StagePredicate {
  field: string;
  op: StageOp;
  value?: string | number | boolean | readonly string[];
}

export interface FunnelStageDefinition {
  /** Совпадает с ключом подписи в `lib/admin-funnels-i18n.ts`. */
  id: string;
  source: FunnelSourceId;
  /** Какие строки источника означают «дошёл до этой стадии». */
  reachedWhen: StagePredicate;
  /** Поле времени события (camelCase). */
  atField: string;
  /** Сумма в USD на этой стадии (у оплаты, у выигранного проекта). */
  moneyField?: string;
  /**
   * Сумма «в работе» у зависших строк. Нужна только там, где деньги видны до
   * успеха: неоплаченный счёт AEO — это $199 в риске, а не выручка.
   */
  stuckMoneyField?: string;
  /** Часов до «застрял»; null/undefined — SLA не задан. */
  slaHours?: number;
  /** Какие строки считаются зависшими прямо сейчас. */
  stuckWhen?: StagePredicate;
  /**
   * false — у стадии нет настоящей отметки времени (знание загружено, проект
   * выигран): медиану по ней считать нельзя, иначе она врёт.
   */
  hasRealTime?: boolean;
  /** Стадия объявлена, но писателя в системе нет (например, выдача аудита). */
  notTracked?: boolean;
  /**
   * true (по умолчанию) — дошедший до следующей стадии прошёл и эту. Для AEO
   * оплата невозможна без счёта. false — стадии не последовательны: платный
   * аккаунт мог ни разу не загрузить базу знаний, и считать его «дошедшим» —
   * значит завысить конверсию шага.
   */
  inferFromLater?: boolean;
}

export interface FunnelDefinition {
  id: FunnelId;
  kind: 'bespoke' | 'template';
  owner: 'sales' | 'delivery' | 'finance';
  identity: 'person' | 'account' | 'record' | 'wallet';
  /** Первая стадия: по ней строится когорта окна. */
  entryStageId: string;
  /** Где признаётся выручка. */
  moneyStageId: string | null;
  /** Критерий успеха: дошедшие сюда считаются купленными/выданными. */
  successStageId: string;
  windowDays: readonly FunnelWindow[];
  stages: readonly FunnelStageDefinition[];
  /**
   * Шаблон, параметризованный каталогом: одна карточка на все живые продукты,
   * разбивка — внутри. Новый продукт не требует кода.
   */
  template?: { catalog: 'marketplace-products'; kind: 'agent'; status: 'live' };
  /** Статические пробелы данных, которые нельзя вычислить из строк. */
  dataGaps: readonly string[];
}

/* -------------------------------------------------------------------------- */
/* Строки источников                                                          */
/* -------------------------------------------------------------------------- */

export interface AeoRow {
  id: string;
  email: string;
  plan: string;
  amount_usd: number;
  paid_amount_usd: number | null;
  status: string;
  created_at: string;
  paid_at: string | null;
  email_sent_at: string | null;
  fulfilled_at: string | null;
  email_last_error: string | null;
  email_attempts: number;
  address_in: string;
}

export interface OrderRow {
  id: string;
  account_id: string;
  product_id: string;
  status: string;
  amount_usd: number;
  requested_at: string;
  paid_at: string | null;
  granted_at: string | null;
  created_at: string;
  error: string | null;
}

export interface RunRow {
  account_id: string | null;
  product_id: string | null;
  status: string;
  created_at: string;
}

/**
 * Строка журнала x402-платежей (`x402_payments`, миграция 126).
 *
 * Идентичности покупателя в схеме нет: `payer` — адрес кошелька, и он может
 * отсутствовать у неуспешной попытки. Воронка использует его, когда он есть, а
 * иначе считает попытку отдельной записью — это честнее, чем выкидывать отказы.
 */
export interface X402Row {
  id: string;
  status: string;
  amount: number;
  asset: string;
  tx_hash: string | null;
  payer: string | null;
  error_reason: string | null;
  created_at: string;
  /** Связка с 402-челленджем; null у строк до 128. */
  request_id: string | null;
}

/** Строка `x402_challenges`: верх воронки «увидел цену → заплатил». */
export interface X402ChallengeRow {
  id: string;
  kind: string;
  has_signature: boolean;
  request_id: string | null;
  created_at: string;
}

export interface ProjectRow {
  id: string;
  status: string;
  total_value_usd: number;
  created_at: string;
}

export interface LeadRow {
  id: string;
  email: string | null;
  account_id: string | null;
  source: string;
  status: string;
  created_at: string;
  segment: string | null;
  payload: Record<string, unknown> | null;
}

export interface ProductRow {
  id: string;
  slug: string;
  kind: string;
  status: string;
  name: string;
}

/**
 * Минимальная проекция подписочного счёта.
 *
 * Читается прямым запросом, а не через `listIntentsForAdmin`: тот глотает
 * ошибку и отдаёт пустой массив, из-за чего health показывал бы зелёный при
 * упавшем чтении. Здесь ошибка попадает в `warnings`.
 */
export interface IntentRow {
  id: string;
  status: string;
  created_at: string;
  settled_at: string | null;
  amount_usd: number;
}

/** Всё, что прочитано из БД за один проход. */
export interface FunnelSources {
  aeo: AeoRow[];
  accounts: AdminAccountRow[];
  orders: OrderRow[];
  runs: RunRow[];
  projects: ProjectRow[];
  leads: LeadRow[];
  intents: IntentRow[];
  payments: AdminPayment[];
  products: ProductRow[];
  /** Журнал x402: агентский поток. Пустой массив — таблицы нет/не читалась. */
  x402: X402Row[];
  /** 402-челленджи: верх воронки. Пусто до миграции 128. */
  x402Challenges: X402ChallengeRow[];
  storage: 'supabase' | 'file';
  emailConfigured: boolean;
  blockbeeConfigured: boolean;
  /** Ошибки чтения: воронка не должна врать, если часть источников не открылась. */
  warnings: string[];
}

/* -------------------------------------------------------------------------- */
/* Снимок                                                                     */
/* -------------------------------------------------------------------------- */

export interface FunnelStageView {
  id: string;
  count: number;
  /** Доля от входа, %. */
  sharePct: number;
  lossCount: number | null;
  lossPct: number | null;
  /** Медиана времени от предыдущей стадии, часы. */
  medianHours: number | null;
  moneyUsd: number | null;
  /** Сколько строк висит дольше SLA. */
  stuck: number;
  notTracked: boolean;
}

export interface FunnelBottleneck {
  /** `stage:<id>` — стабильный id для React-ключа и теста. */
  id: string;
  stageId: string;
  /** Сколько не дошли до стадии (шт.) и какая это доля потери. */
  lossCount: number;
  lossPct: number;
  /** Деньги, которые стоят в этой потере; null — денег на стадии нет. */
  moneyUsd: number | null;
  medianHours: number | null;
  stuck: number;
}

export type HealthStatus = 'ok' | 'warn' | 'down' | 'unknown';
export type HealthCheckId = 'blockbee' | 'resend' | 'supabase' | 'cron-email';

export interface FunnelHealthCheck {
  id: HealthCheckId;
  status: HealthStatus;
  /** Код причины: текст собирает UI, сервер не знает языка. */
  reason: string;
  params: Record<string, string | number>;
}

export type InsightSeverity = 'critical' | 'warning' | 'info';

export interface FunnelInsight {
  id: string;
  code: string;
  severity: InsightSeverity;
  /** null — сигнал общий для всех воронок (например, доля лидов без email). */
  funnelId: FunnelId | null;
  params: Record<string, string | number>;
  moneyUsd: number | null;
  /** Куда ведёт действие в админке. */
  actionTab: 'funnels' | 'payments' | 'leads' | 'projects' | 'agents';
}

export interface PendingFulfillment {
  sessionId: string;
  paidAtIso: string;
  amountUsd: number;
}

export interface ProductBreakdown {
  productId: string;
  name: string;
  entries: number;
  success: number;
}

export interface FunnelSnapshot {
  id: FunnelId;
  windowDays: FunnelWindow;
  fromIso: string;
  toIso: string;
  entries: number;
  /** Строки, которые не удалось привязать к человеку/аккаунту. */
  unlinked: number;
  stages: FunnelStageView[];
  successCount: number;
  successPct: number;
  /** Выручка на денежной стадии. */
  moneyStageUsd: number;
  /** Выручка, дошедшая до успеха. */
  moneySuccessUsd: number;
  /** Признанные, но не выданные деньги. */
  moneyInFlightUsd: number;
  bottlenecks: FunnelBottleneck[];
  health: FunnelHealthCheck[];
  insights: FunnelInsight[];
  dataGaps: string[];
  pendingFulfillment: PendingFulfillment[];
  /** Всего оплаченных без выдачи; список выше урезан — UI пишет «ещё N». */
  pendingFulfillmentTotal: number;
  products: ProductBreakdown[];
  /** Всего продуктов с заказами; список выше урезан. */
  productsTotal: number;
}

export interface FunnelsReport {
  generatedAtIso: string;
  windowDays: FunnelWindow;
  storage: 'supabase' | 'file';
  funnels: FunnelSnapshot[];
  insights: FunnelInsight[];
  warnings: string[];
}
