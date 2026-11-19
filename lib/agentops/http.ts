import { NextResponse } from 'next/server';

import { AgentOpsStoreError } from './store';

/**
 * Общие ответы HTTP-контура AgentOps.
 *
 * Один маппинг ошибок на все роуты: если `MISSING_TABLE` в одном месте станет
 * 500, в другом 503, клиент не поймёт, что от него хотят. Поэтому решение
 * «какой статус» живёт здесь, а не в каждом route.ts.
 */

/** Единые заголовки: данные тенанта не кэшируются. */
export const AGENTOPS_NO_STORE = { 'cache-control': 'no-store' } as const;

export function agentOpsJson(body: unknown, status = 200): NextResponse {
  return NextResponse.json(body, { status, headers: AGENTOPS_NO_STORE });
}

/** Ошибка хранилища → статус и текст без внутренних деталей PostgREST. */
export function agentOpsErrorResponse(error: unknown): NextResponse {
  if (error instanceof AgentOpsStoreError) {
    if (error.code === 'MISSING_TABLE') {
      // Конкретное действие вместо «что-то сломалось»: применить миграцию.
      return agentOpsJson({ ok: false, error: error.message }, 503);
    }
    if (error.code === 'CONFLICT') {
      return agentOpsJson({ ok: false, error: error.message }, 409);
    }
    console.warn('[agentops] store error:', error.code, error.message);
    return agentOpsJson({ ok: false, error: error.message }, 500);
  }

  console.warn(
    '[agentops] unexpected error:',
    error instanceof Error ? error.message.slice(0, 240) : error,
  );
  return agentOpsJson({ ok: false, error: 'Внутренняя ошибка AgentOps' }, 500);
}

export function agentOpsBadRequest(message: string): NextResponse {
  return agentOpsJson({ ok: false, error: message }, 400);
}

/** Чужой проект и несуществующий неразличимы — 404 в обоих случаях. */
export function agentOpsNotFound(): NextResponse {
  return agentOpsJson({ ok: false, error: 'Проект не найден' }, 404);
}
