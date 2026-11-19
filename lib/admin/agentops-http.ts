import { NextResponse } from 'next/server';

import { AgentOpsStoreError } from '@/lib/agentops/store';

/**
 * Ответы админского контура AgentOps.
 *
 * Один маппинг ошибок на три роута (обзор, запросы, паспорт, экспорт): если
 * `MISSING_TABLE` в одном месте станет 500, а в другом 503, владелец не поймёт,
 * что от него хотят.
 */

export const ADMIN_AGENTOPS_NO_STORE = { 'cache-control': 'no-store' } as const;

export function agentOpsAdminError(error: unknown): NextResponse {
  if (error instanceof AgentOpsStoreError) {
    if (error.code === 'MISSING_TABLE') {
      return NextResponse.json(
        { ok: false, error: error.message },
        { status: 503, headers: ADMIN_AGENTOPS_NO_STORE },
      );
    }
    console.warn('[agentops/admin] store error:', error.code, error.message);
    return NextResponse.json(
      { ok: false, error: error.message },
      { status: 500, headers: ADMIN_AGENTOPS_NO_STORE },
    );
  }

  console.warn(
    '[agentops/admin] unexpected error:',
    error instanceof Error ? error.message.slice(0, 240) : error,
  );
  return NextResponse.json(
    { ok: false, error: 'Не удалось прочитать события AgentOps' },
    { status: 500, headers: ADMIN_AGENTOPS_NO_STORE },
  );
}
