import { randomUUID } from 'node:crypto';

import { logSystemEvent } from '@/lib/admin/audit';
import { recordTraceEvent } from '@/lib/agents/trace';

import type { LlmFailureKind, LlmProviderId } from './failures';

/**
 * Телеметрия отказов LLM для внутренних агентов.
 *
 * Зачем отдельный модуль: до него агентская лестница писала причину только
 * в `console.warn`, а в журнал попадал лишь `agent.run_failed` с текстом
 * «All LLM providers failed». Классификация существовала для виджета и
 * системного доктора, но не для агентов — и оператор не мог узнать ни
 * провайдера, ни HTTP-статус.
 *
 * Два носителя, потому что у них разные режимы отказа:
 *   • `admin_actions` (Supabase) — журнал для админки, ленты и доктора;
 *   • `agent_trace_events` (Supabase) с JSONL-фолбэком — работает и без базы,
 *     поэтому dev/файловый режим не становится слепым.
 *
 * `logSystemEvent` в файловый лог не пишет (высокочастотный поток не должен
 * раздувать `data/admin-actions.json`), поэтому при отсутствии Supabase
 * единственным следом остаётся трейс — и это честно: «журнала нет» не равно
 * «ошибок нет».
 */

/** Канал, из которого пришёл отказ: в корпусе ошибок это разные источники. */
export type LlmFailureChannel = 'agents' | 'task';

export interface LlmFailureRecord {
  provider: LlmProviderId;
  /** Модель, если известна: у одного провайдера их несколько. */
  model?: string;
  kind: LlmFailureKind;
  status?: number;
  /** Короткий текст ошибки; длиннее 300 символов не храним. */
  detail: string;
  /** Номер ступени лестницы, начиная с 1. */
  attempt?: number;
  channel: LlmFailureChannel;
  traceId?: string;
  runId?: string | null;
  agentSlug?: string | null;
}

/** Переход на резерв: кто обслужил запрос, если первая ступень отказала. */
export interface LlmFallbackRecord {
  from: LlmProviderId;
  to: LlmProviderId;
  fromModel?: string;
  toModel?: string;
  /** Класс отказа, из-за которого пришлось переключиться. */
  reason: LlmFailureKind;
  /** Номер ступени, на которой ответил резерв. */
  attempt?: number;
  /**
   * Ответ дан бесплатной моделью: качество ниже, платный провайдер всё ещё
   * сломан. Отдельный флаг, чтобы дашборд не смешивал это с обычным
   * переключением между платными ключами.
   */
  degraded?: boolean;
  /** Машинный источник: в журнале видно `free_fallback`, а не просто `to`. */
  source?: 'free_fallback';
  traceId?: string;
  agentSlug?: string | null;
}

/**
 * Записать переход на резервного провайдера.
 *
 * Событие нужно не для красоты: без него «мы переключились» видно только по
 * косвенным признакам (успешный прогон с другим `provider`). А `fallback`
 * означает, что дешёвый/основной провайдер сейчас сломан, — это первый сигнал
 * до того, как кончится резерв.
 */
export async function recordLlmFallback(record: LlmFallbackRecord): Promise<void> {
  console.info(
    `[llm] fallback ${record.from} -> ${record.to} (${record.reason})${record.attempt ? `, rung ${record.attempt}` : ''}`,
  );
  await logSystemEvent({
    actor: 'system',
    action: 'llm_fallback',
    entityType: 'llm',
    entityId: record.to,
    details: {
      provider: record.to,
      from: record.from,
      to: record.to,
      fromModel: record.fromModel ?? null,
      toModel: record.toModel ?? null,
      reason: record.reason,
      ...(record.attempt ? { attempt: record.attempt } : {}),
      ...(record.degraded ? { degraded: true } : {}),
      ...(record.source ? { source: record.source } : {}),
      channel: 'agents',
      traceId: record.traceId ?? null,
      agentSlug: record.agentSlug ?? null,
    },
  });
}

/** Провайдер снова отвечает после паузы или серии отказов. */
export interface LlmRecoveredRecord {
  provider: LlmProviderId;
  model?: string;
  channel: LlmFailureChannel;
  traceId?: string;
  agentSlug?: string | null;
}

/**
 * Записать восстановление. Одноразовое событие, а не состояние: строка в
 * журнале означает «в этот момент снова заработало», и по ней Watchdog может
 * закрыть инцидент, не гадая по отсутствию ошибок.
 */
export async function recordLlmRecovered(record: LlmRecoveredRecord): Promise<void> {
  console.info(`[llm] ${record.provider} recovered`);
  await logSystemEvent({
    actor: 'system',
    action: 'llm_provider_recovered',
    entityType: 'llm',
    entityId: record.provider,
    details: {
      provider: record.provider,
      model: record.model ?? null,
      channel: record.channel,
      traceId: record.traceId ?? null,
      agentSlug: record.agentSlug ?? null,
    },
  });
}

/**
 * Записать отказ. Никогда не бросает и не задерживает вызывающий код:
 * вызывающая сторона обязана делать `void recordLlmFailure(...)`.
 *
 * Возвращает промис — только чтобы тесты могли дождаться записи, а не
 * опрашивать файл. В рантайме его никто не ждёт.
 */
export async function recordLlmFailure(record: LlmFailureRecord): Promise<void> {
  const detail = record.detail.slice(0, 300);
  const status = record.status;

  const writes: Array<Promise<void>> = [
    logSystemEvent({
      actor: 'system',
      action: 'llm_error',
      entityType: 'llm',
      entityId: record.provider,
      details: {
        provider: record.provider,
        model: record.model ?? null,
        kind: record.kind,
        ...(status !== undefined ? { status } : {}),
        message: detail,
        channel: record.channel,
        ...(record.attempt ? { attempt: record.attempt } : {}),
        ...(record.kind === 'credits' ? { reason: 'out_of_credits' } : {}),
        ...(record.kind === 'rate_limit' ? { reason: 'rate_limited' } : {}),
      },
    }),
  ];

  /**
   * Трейс пишем только когда у вызова нет своего контекста: `callAgentText`
   * уже записал событие `llm_call` с провайдером и ошибкой, дублировать его
   * в том же трейсе значило бы удвоить стоимость и шум в таймлайне.
   */
  if (!record.traceId) {
    writes.push(
      recordTraceEvent({
        traceId: randomUUID(),
        name: 'llm_call',
        status: 'error',
        startTime: new Date(),
        endTime: new Date(),
        runId: record.runId ?? null,
        agentSlug: record.agentSlug ?? null,
        attributes: {
          provider: record.provider,
          model: record.model ?? null,
          kind: record.kind,
          status: status ?? null,
          attempt: record.attempt ?? null,
          channel: record.channel,
          error: detail,
        },
      }),
    );
  }

  await Promise.allSettled(writes);
}
