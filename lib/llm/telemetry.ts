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
