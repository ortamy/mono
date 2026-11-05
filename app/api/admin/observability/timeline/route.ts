import { NextResponse, type NextRequest } from 'next/server';

import { isAdminRequest } from '@/lib/admin/auth';
import { listAgentRunsForObservability, listAgents } from '@/lib/agents/store';
import { listTraceEvents } from '@/lib/agents/trace';

/**
 * GET /api/admin/observability/timeline — данные для админского таймлайна.
 *
 * Два режима:
 *   • без `traceId` — последние прогоны (со стоимостью из `agent_runs`) и
 *     последние события трейса;
 *   • с `traceId` — только события одного трейса (раскрытая строка).
 *
 * Почему отдельный роут, а не расширение Developer Mode SSE: таймлайн должен
 * открываться по прямой ссылке и не зависеть от живого SSE-потока. Developer
 * Mode остаётся пультом исполнения, а это — исторический журнал.
 *
 * Если миграция 092 ещё не применена, `agent_runs` отдаётся в legacy-проекции,
 * а трейс честно помечается `traceAvailable: false` — админка не падает.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function safeLimit(raw: string | null): number {
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return 30;
  return Math.min(Math.max(Math.trunc(parsed), 1), 100);
}

export async function GET(request: NextRequest) {
  if (!isAdminRequest(request)) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в админку' }, { status: 401 });
  }

  const traceId = request.nextUrl.searchParams.get('traceId');
  if (traceId && !UUID_RE.test(traceId)) {
    return NextResponse.json({ ok: false, error: 'Некорректный traceId' }, { status: 400 });
  }

  try {
    if (traceId) {
      const events = await listTraceEvents({ traceId, limit: 300 }).catch((error: unknown) => {
        console.warn(
          '[api/admin/observability] trace read failed:',
          error instanceof Error ? error.message.slice(0, 200) : 'unknown',
        );
        return [];
      });
      const response = NextResponse.json({ ok: true, traceId, events });
      response.headers.set('cache-control', 'no-store');
      return response;
    }

    const limit = safeLimit(request.nextUrl.searchParams.get('limit'));
    let traceAvailable = true;
    const [runs, agents, events] = await Promise.all([
      listAgentRunsForObservability(limit),
      listAgents(),
      listTraceEvents({ limit: Math.min(limit * 10, 400) }).catch((error: unknown) => {
        traceAvailable = false;
        console.warn(
          '[api/admin/observability] trace list failed:',
          error instanceof Error ? error.message.slice(0, 200) : 'unknown',
        );
        return [];
      }),
    ]);

    const agentById = new Map(agents.map((agent) => [agent.id, agent]));
    const response = NextResponse.json({
      ok: true,
      traceAvailable,
      runs: runs.map((run) => {
        const agent = agentById.get(run.agentId);
        return {
          ...run,
          agentName: agent?.name ?? 'Агент',
          agentSlug: agent?.slug ?? null,
        };
      }),
      events,
    });
    response.headers.set('cache-control', 'no-store');
    return response;
  } catch (error) {
    console.error(
      '[api/admin/observability]',
      error instanceof Error ? error.message.slice(0, 240) : 'unknown error',
    );
    return NextResponse.json(
      { ok: false, error: 'Не удалось прочитать телеметрию. Повторите запрос.' },
      { status: 500 },
    );
  }
}
