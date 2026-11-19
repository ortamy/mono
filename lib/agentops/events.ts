import { randomUUID } from 'node:crypto';
import { z } from 'zod';

import {
  actorInputFor,
  identityFromHeaders,
  resolveClaimIdentity,
} from './identity';
import {
  AGENTOPS_DECLINE_CODES,
  AGENTOPS_LIMITS,
  type AgentOpsClaimValues,
  type AgentOpsDeclineCode,
  type AgentOpsEventRow,
  type AgentOpsNormalizedEvent,
  type AgentOpsPaymentRail,
  type AgentOpsPaymentStatus,
  type AgentOpsResolvedIdentity,
  type AgentOpsStatusClass,
} from './types';

/**
 * Нормализация событий AgentOps.
 *
 * Модуль чистый (кроме `randomUUID` для id и подсчёта байтов): сеть и БД не
 * трогаются, поэтому весь контракт приёма проверяется тестом без Supabase.
 *
 * Правила:
 *   1. Одно кривое событие не роняет батч: оно попадает в `rejected` с причиной.
 *      Молча терять данные нельзя — клиент должен видеть, что именно не так.
 *   2. `occurred_at` вне окна (старше 7 дней / позже +5 минут) — отказ, а не
 *      «подставим now»: иначе бэкдейт ломает графики, а будущее — settle rate.
 *   3. Лишние поля события не отклоняются, а отбрасываются: публичный контракт
 *      должен переживать появление новых полей в SDK.
 *   4. Identity из батча — claim (tier ≤ 1): см. `identity.ts`.
 */

/* ------------------------------- Статусы ---------------------------------- */

/** Класс статуса для денормализации. `100..599` уже гарантирован схемой. */
export function statusClassOf(statusCode: number): AgentOpsStatusClass {
  if (statusCode < 200) return '1xx';
  if (statusCode < 300) return '2xx';
  if (statusCode < 400) return '3xx';
  if (statusCode < 500) return '4xx';
  return '5xx';
}

/**
 * Класс отказа по HTTP-статусу. Свободный текст клиента сюда не попадает:
 * Pareto должен состоять из закрытого списка, иначе он превращается в список
 * сообщений библиотек.
 */
export function declineCodeForStatus(statusCode: number): AgentOpsDeclineCode | null {
  if (statusCode < 400) return null;
  if (statusCode === 401 || statusCode === 403) return 'auth_invalid';
  if (statusCode === 402) return 'payment_required';
  if (statusCode === 404) return 'not_found';
  if (statusCode === 408) return 'timeout';
  if (statusCode === 409) return 'conflict';
  if (statusCode === 429) return 'rate_limited';
  if (statusCode === 400 || statusCode === 422) return 'validation';
  if (statusCode >= 500) return 'upstream_5xx';
  return 'unknown';
}

/**
 * Явный класс клиента принимаем только из allowlist и только для отказов:
 * `error.class` при статусе 200 сделал бы «успех» отказом в Pareto.
 */
export function declineCodeOf(
  statusCode: number,
  explicit?: string | null,
): AgentOpsDeclineCode | null {
  if (statusCode < 400) return null;
  if (explicit && (AGENTOPS_DECLINE_CODES as readonly string[]).indexOf(explicit) >= 0) {
    return explicit as AgentOpsDeclineCode;
  }
  return declineCodeForStatus(statusCode);
}

/* ------------------------------- Схемы ------------------------------------ */

/*
 * Схемы не `.strict()`: zod по умолчанию отбрасывает неизвестные ключи. Для
 * публичного API это правильный компромисс — новый SDK с дополнительным полем
 * не должен получать 400, а «лишнее» не должно попадать в БД.
 */

const identitySchema = z.object({
  id: z.string().max(512).optional(),
  name: z.string().max(512).optional(),
  version: z.string().max(128).optional(),
  operator: z.string().max(512).optional(),
  framework: z.string().max(256).optional(),
  runId: z.string().max(512).optional(),
  signatureAgent: z.string().max(1024).optional(),
});

const paymentSchema = z.object({
  rail: z.enum(['x402', 'none']).optional(),
  status: z.enum(['settled', 'failed', 'required', 'none']).optional(),
  amountUsd: z.number().min(0).max(1_000_000_000).optional(),
  asset: z.string().max(32).optional(),
  network: z.string().max(64).optional(),
  txHash: z.string().max(256).optional(),
  payer: z.string().max(128).optional(),
});

const errorSchema = z.object({
  class: z.enum(AGENTOPS_DECLINE_CODES).optional(),
  detail: z.string().max(4000).optional(),
});

const eventSchema = z.object({
  id: z.string().max(256).optional(),
  occurredAt: z.string().max(40).optional(),
  route: z.string().max(1000).optional(),
  method: z.string().max(24).optional(),
  status: z.number().int().min(100).max(599).optional(),
  latencyMs: z.number().int().min(0).max(600_000).optional(),
  requestId: z.string().max(256).optional(),
  traceId: z.string().max(64).optional(),
  sessionId: z.string().max(256).optional(),
  userAgent: z.string().max(1000).optional(),
  country: z.string().max(8).optional(),
  identity: identitySchema.optional(),
  payment: paymentSchema.optional(),
  error: errorSchema.optional(),
  costUsd: z.number().min(0).max(1_000_000_000).optional(),
  meta: z.record(z.string(), z.unknown()).optional(),
});

const batchSchema = z.object({
  events: z.array(z.unknown()).min(1).max(AGENTOPS_LIMITS.maxBatchEvents),
});

/* --------------------------- Санитайз строк -------------------------------- */

const METHOD_RE = /^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)$/;
const EVENT_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$/;
const TRACE_ID_RE = /^[0-9a-f]{16,64}$/i;
const ASSET_RE = /^[A-Za-z0-9.-]{1,16}$/;
const NETWORK_RE = /^[A-Za-z0-9:._-]{1,64}$/;
const TX_HASH_RE = /^[A-Za-z0-9:_-]{8,128}$/;
const PAYER_RE = /^[A-Za-z0-9:_-]{8,66}$/;

/** Печатная строка без управляющих символов и с лимитом. `null` — пусто. */
function cleanText(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null;
  const text = value
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!text) return null;
  return text.slice(0, max);
}

/**
 * Путь без query и фрагмента. Query часто содержит PII (email в параметрах
 * поиска), а в топах маршрутов он всё равно бесполезен.
 */
export function normalizeRoute(raw: string | null | undefined): string {
  const value = (raw ?? '').trim();
  if (!value) return '';
  const path = value.split(/[?#]/, 1)[0].trim();
  if (!path) return '';
  const withSlash = path.charAt(0) === '/' ? path : `/${path}`;
  return withSlash.slice(0, 500);
}

function roundMoney(value: number): number {
  return Math.round(value * 1e6) / 1e6;
}

function jsonBytes(value: unknown): number {
  return Buffer.byteLength(JSON.stringify(value) ?? '', 'utf8');
}

/* ------------------------------ Построение -------------------------------- */

export interface AgentOpsPaymentDraft {
  rail: AgentOpsPaymentRail;
  status: AgentOpsPaymentStatus;
  amountUsd?: number | null;
  asset?: string | null;
  network?: string | null;
  txHash?: string | null;
  payer?: string | null;
}

/**
 * Вход построения строки. Отдельный тип (а не «сырое событие»), потому что тот
 * же builder использует серверный рекордер: у него identity уже разрешена, а
 * `ip_hash` известен, хотя с провода эти поля не принимаются.
 */
export interface AgentOpsEventDraft {
  projectId: string;
  eventId: string;
  occurredAt: Date;
  receivedAt: Date;
  route: string;
  method: string;
  statusCode: number;
  latencyMs?: number | null;
  identity: AgentOpsResolvedIdentity;
  userAgent?: string | null;
  ipHash?: string | null;
  country?: string | null;
  requestId?: string | null;
  traceId?: string | null;
  sessionId?: string | null;
  payment?: AgentOpsPaymentDraft | null;
  declineCode?: AgentOpsDeclineCode | null;
  errorDetail?: string | null;
  costUsd?: number | null;
  meta?: Record<string, unknown> | null;
}

/**
 * Чистое построение строки `agentops_events` + актора.
 *
 * Все строки подрезаются под CHECK-и миграции 130: лучше потерять хвост
 * описания, чем получить 23514 и потерять событие целиком.
 */
export function buildAgentOpsEvent(draft: AgentOpsEventDraft): AgentOpsNormalizedEvent {
  const statusCode = draft.statusCode;
  const payment = draft.payment ?? null;

  const occurredAt = draft.occurredAt.toISOString();

  const row: AgentOpsEventRow = {
    project_id: draft.projectId,
    event_id: draft.eventId,
    occurred_at: occurredAt,
    received_at: draft.receivedAt.toISOString(),
    route: draft.route.slice(0, 500),
    method: draft.method.slice(0, 12),
    status_code: statusCode,
    status_class: statusClassOf(statusCode),
    latency_ms:
      typeof draft.latencyMs === 'number' && Number.isFinite(draft.latencyMs)
        ? Math.max(0, Math.min(600_000, Math.round(draft.latencyMs)))
        : null,
    agent_actor_id: null,
    identity_tier: draft.identity.tier,
    identity_source: draft.identity.source,
    raw_claims:
      Object.keys(draft.identity.claims).length > 0 ? draft.identity.claims : null,
    user_agent: cleanText(draft.userAgent, 300),
    ip_hash: cleanText(draft.ipHash, 64),
    country: draft.country ? draft.country.toUpperCase().slice(0, 2) : null,
    request_id: cleanText(draft.requestId, 128),
    trace_id: cleanText(draft.traceId, 64),
    session_id: cleanText(draft.sessionId, 128),
    payment_rail: payment ? payment.rail : 'none',
    payment_status: payment ? payment.status : 'none',
    amount_usd:
      payment && typeof payment.amountUsd === 'number' && Number.isFinite(payment.amountUsd)
        ? roundMoney(Math.max(0, payment.amountUsd))
        : null,
    asset: payment ? cleanText(payment.asset, 16) : null,
    network: payment ? cleanText(payment.network, 64) : null,
    tx_hash: payment ? cleanText(payment.txHash, 128) : null,
    payer: payment ? cleanText(payment.payer, 66) : null,
    decline_code: draft.declineCode ?? null,
    error_detail: cleanText(draft.errorDetail, 500),
    cost_usd:
      typeof draft.costUsd === 'number' && Number.isFinite(draft.costUsd)
        ? roundMoney(Math.max(0, draft.costUsd))
        : null,
    meta: draft.meta ?? null,
  };

  return {
    row,
    actor: actorInputFor(draft.projectId, draft.identity, occurredAt),
  };
}

/* --------------------------- Нормализация батча ---------------------------- */

export interface AgentOpsBatchContext {
  projectId: string;
  /** Для тестов и рекордера: «сейчас» можно зафиксировать. */
  now?: Date;
  /** Заголовки запроса: X-Agent-* работают и без тела identity. */
  headers?: Headers;
}

export interface AgentOpsBatchRejection {
  index: number;
  reason: string;
}

export interface AgentOpsBatchResult {
  /** Непусто — батч структурно неверен и должен стать 400, а не 202. */
  batchError: string | null;
  accepted: AgentOpsNormalizedEvent[];
  rejected: AgentOpsBatchRejection[];
}

const STATUS_BY_DEFAULT = 200;
const METHOD_BY_DEFAULT = 'POST';

/** Слияние claim'ов: тело события приоритетнее заголовка, поле — по полю. */
function mergeClaims(
  headerClaims: AgentOpsClaimValues,
  bodyClaims: AgentOpsClaimValues,
): AgentOpsClaimValues {
  const merged: AgentOpsClaimValues = {
    id: bodyClaims.id ?? headerClaims.id,
    name: bodyClaims.name ?? headerClaims.name,
    version: bodyClaims.version ?? headerClaims.version,
    operator: bodyClaims.operator ?? headerClaims.operator,
    framework: bodyClaims.framework ?? headerClaims.framework,
    runId: bodyClaims.runId ?? headerClaims.runId,
    signatureAgent: bodyClaims.signatureAgent ?? headerClaims.signatureAgent,
  };

  if (!merged.id) delete merged.id;
  if (!merged.name) delete merged.name;
  if (!merged.version) delete merged.version;
  if (!merged.operator) delete merged.operator;
  if (!merged.framework) delete merged.framework;
  if (!merged.runId) delete merged.runId;
  if (!merged.signatureAgent) delete merged.signatureAgent;

  return merged;
}

/** Тело identity → claim'ы с теми же лимитами, что у заголовков. */
function toBodyClaims(identity: AgentOpsClaimValues | undefined): AgentOpsClaimValues {
  if (!identity) return {};
  const out: AgentOpsClaimValues = {};
  const id = cleanText(identity.id, 128);
  const name = cleanText(identity.name, 80);
  const version = cleanText(identity.version, 32);
  const operator = cleanText(identity.operator, 120);
  const framework = cleanText(identity.framework, 64);
  const runId = cleanText(identity.runId, 128);
  const signatureAgent = cleanText(identity.signatureAgent, 160);
  if (id) out.id = id;
  if (name) out.name = name;
  if (version) out.version = version;
  if (operator) out.operator = operator;
  if (framework) out.framework = framework;
  if (runId) out.runId = runId;
  if (signatureAgent) out.signatureAgent = signatureAgent;
  return out;
}

type SingleResult =
  | { ok: true; event: AgentOpsNormalizedEvent }
  | { ok: false; reason: string };

function normalizeSingle(
  raw: unknown,
  ctx: {
    projectId: string;
    now: Date;
    headerClaims: AgentOpsClaimValues;
    seenIds: Record<string, true>;
  },
): SingleResult {
  const parsed = eventSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, reason: 'invalid_shape' };
  const input = parsed.data;

  if (jsonBytes(raw) > AGENTOPS_LIMITS.maxEventBytes) {
    return { ok: false, reason: 'event_too_large' };
  }

  /* --- id и время --- */
  const providedId = input.id ? cleanText(input.id, 96) : null;
  if (input.id && (!providedId || !EVENT_ID_RE.test(providedId))) {
    return { ok: false, reason: 'invalid_event_id' };
  }
  const eventId = providedId ?? `evt_${randomUUID()}`;
  if (ctx.seenIds[eventId]) return { ok: false, reason: 'duplicate_event_id' };

  const nowMs = ctx.now.getTime();
  const occurredMs = input.occurredAt ? Date.parse(input.occurredAt) : nowMs;
  if (!Number.isFinite(occurredMs)) return { ok: false, reason: 'invalid_occurred_at' };
  if (occurredMs > nowMs + AGENTOPS_LIMITS.maxFutureSkewSeconds * 1000) {
    return { ok: false, reason: 'occurred_at_in_future' };
  }
  if (occurredMs < nowMs - AGENTOPS_LIMITS.maxLookbackDays * 24 * 60 * 60 * 1000) {
    return { ok: false, reason: 'occurred_at_too_old' };
  }

  /* --- маршрут и метод --- */
  const rawPath = (input.route ?? '').trim().split(/[?#]/, 1)[0].trim();
  if (rawPath.length > 500) return { ok: false, reason: 'route_too_long' };
  const route = normalizeRoute(input.route);

  const method = (input.method ?? METHOD_BY_DEFAULT).toUpperCase();
  if (!METHOD_RE.test(method)) return { ok: false, reason: 'invalid_method' };

  const statusCode = input.status ?? STATUS_BY_DEFAULT;

  /* --- identity --- */
  const identity = resolveClaimIdentity(
    mergeClaims(ctx.headerClaims, toBodyClaims(input.identity)),
  );

  /* --- платёж --- */
  let payment: AgentOpsPaymentDraft | null = null;
  const rawPayment = input.payment;
  if (rawPayment) {
    const status: AgentOpsPaymentStatus = rawPayment.status ?? 'none';
    const rail: AgentOpsPaymentRail =
      rawPayment.rail ?? (status === 'settled' || status === 'failed' ? 'x402' : 'none');
    const asset = rawPayment.asset ? cleanText(rawPayment.asset, 16) : null;
    const network = rawPayment.network ? cleanText(rawPayment.network, 64) : null;
    const txHash = rawPayment.txHash ? cleanText(rawPayment.txHash, 128) : null;
    const payer = rawPayment.payer ? cleanText(rawPayment.payer, 66) : null;

    payment = {
      rail,
      status,
      amountUsd: rawPayment.amountUsd ?? null,
      // Невалидное значение поля обнуляется, а не убивает всё событие:
      // деньги и статус важнее формата tx-хеша.
      asset: asset && ASSET_RE.test(asset) ? asset.toUpperCase() : null,
      network: network && NETWORK_RE.test(network) ? network : null,
      txHash: txHash && TX_HASH_RE.test(txHash) ? txHash : null,
      payer: payer && PAYER_RE.test(payer) ? payer : null,
    };
  }

  /* --- ошибка и meta --- */
  const declineCode = declineCodeOf(statusCode, input.error?.class ?? null);
  const errorDetail = input.error?.detail ? cleanText(input.error.detail, 500) : null;

  let meta: Record<string, unknown> | null = null;
  if (input.meta) {
    if (jsonBytes(input.meta) > AGENTOPS_LIMITS.maxMetaBytes) {
      return { ok: false, reason: 'meta_too_large' };
    }
    meta = input.meta;
  }

  /* --- необязательные поля: невалидное обнуляется, событие остаётся --- */
  const cleanedCountry = input.country ? cleanText(input.country, 8) : null;
  const country =
    cleanedCountry && /^[A-Za-z]{2}$/.test(cleanedCountry)
      ? cleanedCountry.toUpperCase()
      : null;

  const cleanedTrace = input.traceId ? cleanText(input.traceId, 64) : null;
  const traceId =
    cleanedTrace && TRACE_ID_RE.test(cleanedTrace) ? cleanedTrace.toLowerCase() : null;

  ctx.seenIds[eventId] = true;

  return {
    ok: true,
    event: buildAgentOpsEvent({
      projectId: ctx.projectId,
      eventId,
      occurredAt: new Date(occurredMs),
      receivedAt: ctx.now,
      route,
      method,
      statusCode,
      latencyMs: input.latencyMs ?? null,
      identity,
      userAgent: input.userAgent ?? null,
      ipHash: null,
      country,
      requestId: input.requestId ?? null,
      traceId,
      sessionId: input.sessionId ?? null,
      payment,
      declineCode,
      errorDetail,
      costUsd: input.costUsd ?? null,
      meta,
    }),
  };
}

/**
 * Разбор тела `POST /v1/events`.
 *
 * `batchError` — структурная ошибка всего тела (нет `events`, больше лимита).
 * Иначе события разбираются по одному: валидные принимаются, остальные
 * возвращаются с причинами.
 */
export function normalizeAgentOpsBatch(
  payload: unknown,
  ctx: AgentOpsBatchContext,
): AgentOpsBatchResult {
  const parsed = batchSchema.safeParse(payload);
  if (!parsed.success) {
    return {
      batchError: `Ожидается {"events": [...]} до ${AGENTOPS_LIMITS.maxBatchEvents} событий`,
      accepted: [],
      rejected: [],
    };
  }

  const now = ctx.now ?? new Date();
  const headerClaims = ctx.headers ? identityFromHeaders(ctx.headers) : {};
  const seenIds: Record<string, true> = {};
  const accepted: AgentOpsNormalizedEvent[] = [];
  const rejected: AgentOpsBatchRejection[] = [];

  const events = parsed.data.events;
  for (let index = 0; index < events.length; index += 1) {
    const result = normalizeSingle(events[index], {
      projectId: ctx.projectId,
      now,
      headerClaims,
      seenIds,
    });
    if (result.ok) accepted.push(result.event);
    else rejected.push({ index, reason: result.reason });
  }

  return { batchError: null, accepted, rejected };
}

/**
 * Сэмплирование. Ошибки и любые платежи НЕ сэмплируются: это сигналы, за
 * которые платят. Успешные бесплатные вызовы — по тарифу проекта.
 *
 * `random` передаётся параметром, чтобы тест проверял границы без «повезло».
 */
export function shouldSampleAgentOpsEvent(
  row: Pick<AgentOpsEventRow, 'status_class' | 'payment_status'>,
  samplingRate: number,
  random: number,
): boolean {
  if (samplingRate >= 1) return true;
  if (samplingRate <= 0) return false;
  if (row.payment_status !== 'none') return true;
  if (row.status_class === '4xx' || row.status_class === '5xx') return true;
  return random < samplingRate;
}
