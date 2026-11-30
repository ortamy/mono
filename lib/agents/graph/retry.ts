import { classifyLlmFailure, isRetryableKind, type LlmFailureKind } from '@/lib/llm/failures';

/**
 * Повтор узла графа.
 *
 * В отличие от провайдерской лестницы (`lib/agents/llm.ts`), которая повторяет
 * внутри одного вызова модели, здесь повторяется сам узел: он может состоять из
 * нескольких вызовов и побочных шагов. Классы отказа переиспользуем те же —
 * `isRetryableKind` из `lib/llm/failures` (429/5xx/пустой ответ; 402/401/403
 * повтором не лечатся).
 */

/** Итог выполнения узла, который возвращает `NodeRunner` движку. */
export interface NodeExecution {
  status: 'ok' | 'error';
  /** Частичное обновление состояния — сливается через `state.mergeState`. */
  patch: Record<string, unknown>;
  /** Человекочитаемый отчёт узла (попадает в историю). */
  report?: string;
  /** Короткий текст ошибки. */
  error?: string;
  /** Класс отказа: по нему движок решает, повторять ли узел. */
  errorKind?: LlmFailureKind;
  /** Номер попытки, проставляется движком. */
  attempt?: number;
}

/** Повторять ли узел после такого сбоя: только явные retryable-классы. */
export function isRetryableExecution(execution: NodeExecution): boolean {
  return execution.errorKind !== undefined && isRetryableKind(execution.errorKind);
}

/** Превратить выброшенную ошибку в неудачный итог (класс — из `classifyLlmFailure`). */
export function executionFromError(error: unknown): NodeExecution {
  const failure = classifyLlmFailure(error);
  return { status: 'error', patch: {}, error: failure.detail, errorKind: failure.kind };
}

/**
 * Экспоненциальный backoff без jitter: детерминирован, чтобы тесты и повторный
 * просмотр были воспроизводимы. `attemptIndex` начинается с 1 (первый повтор).
 */
export function backoffMs(baseMs: number, attemptIndex: number): number {
  const safe = Math.max(0, Math.trunc(baseMs));
  const factor = 2 ** Math.max(0, attemptIndex - 1);
  return safe * factor;
}
