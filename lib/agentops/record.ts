import { randomUUID } from 'node:crypto';

import { serviceClient } from '@/lib/store/supabase';
import { atomicAmountToUsd, decodeSettlementReceipt, hashX402Ip } from '@/lib/x402/payments';

import {
  buildAgentOpsEvent,
  declineCodeForStatus,
  type AgentOpsPaymentDraft,
} from './events';
import { identityFromHeaders, resolveClaimIdentity } from './identity';
import { insertAgentOpsEvents, upsertAgentOpsActors } from './store';
import type { AgentOpsNormalizedEvent } from './types';

/**
 * Догфуд AgentOps: наш платный x402-роут пишет события в `agentops_events`.
 *
 * Зачем. Пока нет ни одного клиента, единственный честный источник данных для
 * дашборда — собственный API. Это одновременно и проверка схемы на живом
 * трафике, и демо, которое можно показать покупателю.
 *
 * Правила:
 *   1. Запись никогда не влияет на ответ. Ошибка — `console.warn`, не throw.
 *   2. Факт оплаты берётся из `PAYMENT-RESPONSE` (его поставил фасилитатор),
 *      а не из тела или заголовков клиента.
 *   3. `ip_hash`, а не IP; `User-Agent` актора не создаёт (см. identity.ts).
 *   4. GET-discovery не пишем: индексаторы — не покупатели.
 */

/** Проект-догфуд создаётся миграцией 131. */
export const MONO_AGENTOPS_PROJECT_SLUG = 'mono-main';

const PROJECT_CACHE_TTL_MS = 5 * 60_000;
/** Негативный кэш короче: после применения миграции не ждать пять минут. */
const PROJECT_MISS_TTL_MS = 60_000;
const WARN_INTERVAL_MS = 5 * 60_000;

let cachedProjectId: string | null = null;
let cachedProjectAt = 0;
let lastWarnAt = 0;

export interface AgentOpsRecordMeta {
  /** Сколько занял обработчик: p50/p95 в дашборде. */
  latencyMs?: number;
  /** Один id на запрос: связка события с платежом и челленджем. */
  requestId?: string;
  /** Для тестов: детерминированный id и время. */
  eventId?: string;
  now?: Date;
}

function traceIdFromTraceparent(value: string | null): string | null {
  if (!value) return null;
  const parts = value.trim().split('-');
  if (parts.length < 4) return null;
  const trace = (parts[1] ?? '').toLowerCase();
  return /^[0-9a-f]{32}$/.test(trace) ? trace : null;
}

function clientIpHash(request: Request): string | null {
  const forwarded = request.headers.get('x-forwarded-for');
  const ip = forwarded ? forwarded.split(',')[0]?.trim() : request.headers.get('x-real-ip');
  return hashX402Ip(ip?.trim() || null);
}

/**
 * Пара «запрос → ответ» → нормализованное событие. Чистая функция: БД и сеть
 * не трогает, поэтому проверяется тестом. `null` — запись не нужна (discovery).
 */
export function agentOpsEventFromExchange(
  request: Request,
  response: Response,
  projectId: string,
  meta: AgentOpsRecordMeta = {},
): AgentOpsNormalizedEvent | null {
  const method = request.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return null;

  const url = new URL(request.url);
  const now = meta.now ?? new Date();
  const receipt = decodeSettlementReceipt(
    response.headers.get('payment-response') ?? response.headers.get('x-payment-response'),
  );

  let payment: AgentOpsPaymentDraft | null = null;
  if (receipt) {
    payment = {
      rail: 'x402',
      status: receipt.success ? 'settled' : 'failed',
      amountUsd: atomicAmountToUsd(receipt.amount),
      asset: 'USDC',
      network: receipt.network ?? null,
      txHash: receipt.transaction ?? null,
      payer: receipt.payer ?? null,
    };
  } else if (response.status === 402) {
    // «Увидел цену и ушёл»: верх воронки. Денег нет, поэтому settled не ставим.
    payment = {
      rail: 'x402',
      status: 'required',
      amountUsd: null,
      asset: 'USDC',
      network: null,
      txHash: null,
      payer: null,
    };
  }

  const identity = resolveClaimIdentity(identityFromHeaders(request.headers));

  return buildAgentOpsEvent({
    projectId,
    eventId: meta.eventId ?? randomUUID(),
    occurredAt: now,
    receivedAt: now,
    route: url.pathname,
    method,
    statusCode: response.status,
    latencyMs: meta.latencyMs ?? null,
    identity,
    userAgent: request.headers.get('user-agent'),
    ipHash: clientIpHash(request),
    country: request.headers.get('x-vercel-ip-country') ?? request.headers.get('cf-ipcountry'),
    requestId: meta.requestId ?? null,
    traceId: traceIdFromTraceparent(request.headers.get('traceparent')),
    sessionId: null,
    payment,
    declineCode: declineCodeForStatus(response.status),
    errorDetail: receipt && !receipt.success ? receipt.errorReason ?? null : null,
    costUsd: null,
    meta: null,
  });
}

async function monoAgentOpsProjectId(): Promise<string | null> {
  if (cachedProjectId) {
    if (Date.now() - cachedProjectAt < PROJECT_CACHE_TTL_MS) return cachedProjectId;
  } else if (cachedProjectAt > 0 && Date.now() - cachedProjectAt < PROJECT_MISS_TTL_MS) {
    // Недавно не нашли: не дёргать БД на каждый запрос до применения миграции.
    return null;
  }

  const client = serviceClient();
  if (!client) return null;

  const { data, error } = await client
    .from('agentops_projects')
    .select('id')
    .eq('slug', MONO_AGENTOPS_PROJECT_SLUG)
    .abortSignal(AbortSignal.timeout(1_500))
    .maybeSingle();

  if (error || !data || typeof (data as { id?: unknown }).id !== 'string') {
    cachedProjectId = null;
    cachedProjectAt = Date.now();
    return null;
  }

  cachedProjectId = (data as { id: string }).id;
  cachedProjectAt = Date.now();
  return cachedProjectId;
}

function warnThrottled(message: string): void {
  const now = Date.now();
  if (now - lastWarnAt < WARN_INTERVAL_MS) return;
  lastWarnAt = now;
  console.warn('[agentops/record]', message);
}

/**
 * Записать событие догфуда. Никогда не бросает и не влияет на ответ:
 * оплаченный ответ важнее строки телеметрии.
 */
export async function recordMonoAgentOpsEvent(
  request: Request,
  response: Response,
  meta: AgentOpsRecordMeta = {},
): Promise<void> {
  try {
    const projectId = await monoAgentOpsProjectId();
    if (!projectId) return;

    const event = agentOpsEventFromExchange(request, response, projectId, meta);
    if (!event) return;

    let actorId: string | null = null;
    if (event.actor) {
      const ids = await upsertAgentOpsActors([event.actor]);
      actorId = ids[event.actor.identity_key] ?? null;
    }

    await insertAgentOpsEvents([{ ...event.row, agent_actor_id: actorId }]);
  } catch (error) {
    warnThrottled(
      error instanceof Error ? error.message.slice(0, 200) : 'record failed',
    );
  }
}
