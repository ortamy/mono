import { NextResponse, type NextRequest } from 'next/server';

import { isAdminRequest } from '@/lib/admin/auth';
import * as store from '@/lib/agents/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ id: string }> };

/** Сколько строк показывает вкладка «История» в паспорте. */
const DEFAULT_LIMIT = 5;
/** Больше паспорту не нужно, а `agent_runs` индексирован по (agent_id, created_at). */
const MAX_LIMIT = 50;

/** Мусор и отсутствие значения дают дефолт, а не 400: это чтение, а не ввод формы. */
function parseLimit(raw: string | null): number {
  const parsed = Number.parseInt(raw ?? '', 10);
  if (!Number.isFinite(parsed)) return DEFAULT_LIMIT;
  return Math.min(Math.max(parsed, 1), MAX_LIMIT);
}

/**
 * GET /api/admin/agents/[id]/runs — последние прогоны агента без текста отчёта.
 *
 * Отдельный роут, а не фильтр в /audit: аудит — общая лента для всех агентов и
 * намеренно не знает про конкретную карточку. Паспорт же спрашивает «что этот
 * агент делал последним», и это единственный вопрос вкладки «История».
 *
 * Текст отчёта здесь не отдаётся: он весит десятки килобайт, а нужен только
 * после клика по строке — за ним идёт отдельный запрос по `runId`.
 */
export async function GET(request: NextRequest, { params }: Params) {
  if (!isAdminRequest(request)) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в админку' }, { status: 401 });
  }

  const { id } = await params;
  const limit = parseLimit(request.nextUrl.searchParams.get('limit'));

  try {
    const agent = await store.getAgent(id);
    if (!agent) {
      return NextResponse.json({ ok: false, error: 'Агент не найден' }, { status: 404 });
    }

    const runs = await store.listAgentRunHistory({ agentId: agent.id, limit });
    return NextResponse.json({ ok: true, runs });
  } catch (error) {
    // Наружу — только безопасный текст: сообщение Supabase содержит имена таблиц.
    console.warn(
      '[admin/agents/:id/runs] read failed:',
      error instanceof Error ? error.message : error,
    );
    return NextResponse.json({ ok: false, error: 'Не удалось прочитать историю' }, { status: 500 });
  }
}
