/**
 * AgentOps: словарь платформы B2A.
 *
 * Здесь только типы и константы — ни сети, ни БД, ни React. Модуль импортируют
 * и ingest-роут, и серверный догфуд-рекордер, и (в Phase 1) дашборд, поэтому
 * любая логика отсюда обязана быть чистой.
 *
 * Главный инвариант, который нельзя размывать: `identity_tier` — это уровень
 * ДОКАЗАННОГО доверия, а не «насколько красивое имя прислал клиент».
 * Ingest с провода не поднимает его выше 1 (claim). Всё, что выше, ставит
 * серверный код, который сам видел подпись/кошелёк/принципала.
 */

/** Префикс боевого ключа ingest. Формат публичен: SDK проверяет его локально. */
export const AGENTOPS_INGEST_KEY_PREFIX = 'aops_live_';

/**
 * Лимиты приёма. Держим их в одном месте: SDK, доки и валидация ссылаются на
 * одну цифру, иначе «в доке 100, а сервер режет на 50».
 */
export const AGENTOPS_LIMITS = {
  /** Максимум событий в одном POST /v1/events. */
  maxBatchEvents: 100,
  /** Максимум тела батча в байтах. */
  maxBodyBytes: 256 * 1024,
  /** Максимум одного события в байтах (сериализованный JSON). */
  maxEventBytes: 16 * 1024,
  /** Насколько событие может быть в прошлом. */
  maxLookbackDays: 7,
  /** Насколько `occurred_at` может опережать серверное время. */
  maxFutureSkewSeconds: 300,
  /** Максимум `meta` в байтах: это не хранилище логов. */
  maxMetaBytes: 4096,
  /** Сколько проектов можно создать на аккаунт до появления биллинга. */
  maxProjectsPerAccount: 5,
  /** Батчей в минуту на один ключ ingest. */
  ingestRequestsPerMinute: 120,
} as const;

/**
 * Публичный контракт identity v1.
 *
 * `max` — не «рекомендация», а серверный лимит: всё длиннее обрезается, чтобы
 * один клиент не раздувал строки и JSONB. Порядок важен: сверху — самые
 * сильные признаки, по нему же строится `identity_key`.
 */
export const AGENTOPS_IDENTITY_HEADERS = [
  { header: 'x-agent-id', field: 'id', max: 128 },
  { header: 'x-agent-name', field: 'name', max: 80 },
  { header: 'x-agent-operator', field: 'operator', max: 120 },
  { header: 'x-agent-version', field: 'version', max: 32 },
  { header: 'x-agent-framework', field: 'framework', max: 64 },
  { header: 'x-agent-run-id', field: 'run_id', max: 128 },
] as const;

/** 0 — нет identity, 1 — claim, 2 — кошелёк, 3 — подпись, 4 — first-party. */
export type AgentOpsIdentityTier = 0 | 1 | 2 | 3 | 4;

export type AgentOpsIdentitySource =
  | 'none'
  | 'claim'
  | 'signature_unverified'
  | 'wallet'
  | 'first_party'
  | 'inferred';

export type AgentOpsStatusClass = '1xx' | '2xx' | '3xx' | '4xx' | '5xx';

export type AgentOpsPaymentRail = 'x402' | 'none';

export type AgentOpsPaymentStatus = 'settled' | 'failed' | 'required' | 'none';

/**
 * Нормализованные причины отказа. Закрытый список: Pareto не должен состоять
 * из сотни вариантов свободного текста от разных библиотек.
 */
export const AGENTOPS_DECLINE_CODES = [
  'auth_invalid',
  'payment_required',
  'insufficient_funds',
  'invalid_signature',
  'expired_authorization',
  'rate_limited',
  'validation',
  'not_found',
  'conflict',
  'upstream_5xx',
  'timeout',
  'policy_blocked',
  'client_canceled',
  'unknown',
] as const;

export type AgentOpsDeclineCode = (typeof AGENTOPS_DECLINE_CODES)[number];

export type AgentOpsProjectKind = 'first_party' | 'tenant';
export type AgentOpsProjectStatus = 'active' | 'paused' | 'archived';
export type AgentOpsEnvironment = 'production' | 'staging' | 'development';

/** DTO проекта для API. Наружу — camelCase, в БД — snake_case. */
export interface AgentOpsProject {
  id: string;
  accountId: string | null;
  slug: string;
  name: string;
  kind: AgentOpsProjectKind;
  environment: AgentOpsEnvironment;
  status: AgentOpsProjectStatus;
  retentionDays: number;
  samplingRate: number;
  createdAt: string;
  updatedAt: string;
}

/** Identity-claim агента после санитайза. Пустые поля отсутствуют. */
export interface AgentOpsClaimValues {
  id?: string;
  name?: string;
  version?: string;
  operator?: string;
  framework?: string;
  runId?: string;
  /** Хост из `Signature-Agent`: claim до проверки подписи. */
  signatureAgent?: string;
}

/** Разрешённая identity события: то, что реально попадает в строку. */
export interface AgentOpsResolvedIdentity {
  tier: AgentOpsIdentityTier;
  source: AgentOpsIdentitySource;
  actorKey: string | null;
  displayName: string;
  claimedName: string | null;
  operator: string | null;
  framework: string | null;
  /** Allowlist-поля для `raw_claims`; ничего сверх контракта. */
  claims: Record<string, string>;
}

/** Вход в upsert актора: одна строка на `identity_key` внутри проекта. */
export interface AgentOpsActorInput {
  project_id: string;
  identity_key: string;
  display_name: string;
  claimed_name: string | null;
  operator: string | null;
  framework: string | null;
  trust_tier: number;
  identity_source: AgentOpsIdentitySource;
  first_seen_at: string;
  last_seen_at: string;
}

/**
 * Строка `agentops_events`. Snake_case — это контракт БД, а не «стиль»:
 * Supabase-js вставляет ровно эти ключи.
 */
export interface AgentOpsEventRow {
  project_id: string;
  event_id: string;
  occurred_at: string;
  received_at: string;
  route: string;
  method: string;
  status_code: number;
  status_class: AgentOpsStatusClass;
  latency_ms: number | null;
  agent_actor_id: string | null;
  identity_tier: AgentOpsIdentityTier;
  identity_source: AgentOpsIdentitySource;
  raw_claims: Record<string, string> | null;
  user_agent: string | null;
  ip_hash: string | null;
  country: string | null;
  request_id: string | null;
  trace_id: string | null;
  session_id: string | null;
  payment_rail: AgentOpsPaymentRail;
  payment_status: AgentOpsPaymentStatus;
  amount_usd: number | null;
  asset: string | null;
  network: string | null;
  tx_hash: string | null;
  payer: string | null;
  decline_code: AgentOpsDeclineCode | null;
  error_detail: string | null;
  cost_usd: number | null;
  meta: Record<string, unknown> | null;
}

/** Результат нормализации одного события: строка + актор (если есть identity). */
export interface AgentOpsNormalizedEvent {
  row: AgentOpsEventRow;
  actor: AgentOpsActorInput | null;
}
