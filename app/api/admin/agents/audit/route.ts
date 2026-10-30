import { NextResponse, type NextRequest } from 'next/server';

import { isAdminRequest } from '@/lib/admin/auth';
import { listAgentAuditLog } from '@/lib/agents/audit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;

/** `?limit=` необязателен: мусор и отсутствие значения дают дефолт, а не 400. */
function parseLimit(raw: string | null): number {
  const parsed = Number.parseInt(raw ?? '', 10);
  if (!Number.isFinite(parsed)) return DEFAULT_LIMIT;
  return Math.min(Math.max(parsed, 1), MAX_LIMIT);
}

/** GET /api/admin/agents/audit — журнал запусков агентов (`agent_runs`). */
export async function GET(request: NextRequest) {
  if (!isAdminRequest(request)) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в админку' }, { status: 401 });
  }

  const limit = parseLimit(request.nextUrl.searchParams.get('limit'));

  try {
    const entries = await listAgentAuditLog(limit);
    return NextResponse.json({ ok: true, entries });
  } catch (error) {
    // Наружу — только безопасный текст: сообщение Supabase может содержать
    // имена таблиц и детали конфигурации.
    console.warn('[admin/agents/audit] read failed:', error instanceof Error ? error.message : error);
    return NextResponse.json({ ok: false, error: 'Не удалось прочитать журнал аудита' }, { status: 500 });
  }
}
