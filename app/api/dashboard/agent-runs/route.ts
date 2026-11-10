import { NextResponse, type NextRequest } from 'next/server';

import { accountByToken } from '@/lib/accounts/server';
import { accountTokenFromRequest } from '@/lib/accounts/request-session';
import { listAgentRuns, listAgents } from '@/lib/agents/store';

/**
 * GET /api/dashboard/agent-runs — история прогонов текущего аккаунта.
 *
 * Зачем отдельный роут, а не чтение `agent_runs` в компоненте: таблица закрыта
 * service_role, а в отчётах лежат данные клиента. Поэтому `accountId` берётся
 * только из сессии и никогда из query — иначе чужой прогон читался бы по id.
 *
 * `listAgentRuns` уже фильтрует по `account_id` на уровне PostgREST. Проверка
 * `run.accountId === account.id` остаётся вторым барьером: файловый fallback и
 * будущие изменения стора не должны протечь в кабинет.
 *
 * Отдаём полный `outputText`: это и есть результат, за который клиент заплатил.
 * Ограничение — по числу прогонов (`limit`), а не обрезкой текста, чтобы отчёт
 * не превращался в «первые 500 символов».
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 50;

function parseLimit(value: string | null): number {
  const parsed = value === null ? Number.NaN : Number(value);
  if (!Number.isFinite(parsed)) return DEFAULT_LIMIT;
  return Math.min(Math.max(Math.trunc(parsed), 1), MAX_LIMIT);
}

export async function GET(request: NextRequest) {
  const account = await accountByToken(await accountTokenFromRequest(request));
  if (!account) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в кабинет' }, { status: 401 });
  }

  const limit = parseLimit(request.nextUrl.searchParams.get('limit'));

  try {
    const [runs, agents] = await Promise.all([
      listAgentRuns({ accountId: account.id, limit }),
      // Имена агентов — необязательное украшение. Если стор ролей недоступен,
      // история всё равно отдаётся: прогон важнее подписи.
      listAgents().catch(() => []),
    ]);

    const agentById = new Map(agents.map((agent) => [agent.id, agent]));

    const history = runs
      .filter((run) => run.accountId === account.id)
      .map((run) => {
        const agent = agentById.get(run.agentId);
        return {
          id: run.id,
          agentId: run.agentId,
          agentName: agent?.name ?? 'Агент',
          agentSlug: agent?.slug ?? null,
          status: run.status,
          createdAt: run.createdAt,
          outputText: run.outputText,
          error: run.error,
          credits: run.credits ?? null,
        };
      });

    const response = NextResponse.json({ ok: true, runs: history });
    response.headers.set('cache-control', 'no-store');
    return response;
  } catch (error) {
    console.error(
      '[api/dashboard/agent-runs]',
      error instanceof Error ? error.message.slice(0, 300) : error,
    );
    return NextResponse.json(
      { ok: false, error: 'Не удалось загрузить историю прогонов' },
      { status: 500 },
    );
  }
}
