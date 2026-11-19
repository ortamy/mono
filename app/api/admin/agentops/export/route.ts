import { NextResponse, type NextRequest } from 'next/server';

import { withAdmin } from '@/lib/admin/guard';
import {
  loadAgentOpsAdminOverview,
  loadAgentOpsAdminRequests,
  normalizeAdminWindow,
} from '@/lib/admin/agentops';
import {
  agentOpsCsvFilename,
  buildAgentOpsDailyCsv,
  buildAgentOpsEventsCsv,
  type AgentOpsCsvMeta,
} from '@/lib/admin/agentops-csv';
import { ADMIN_AGENTOPS_NO_STORE, agentOpsAdminError } from '@/lib/admin/agentops-http';

/**
 * GET /api/admin/agentops/export — CSV для бизнеса.
 *
 * Синхронно, а не фоновой задачей: сводка — это сотни строк, а события окна
 * ограничены 20 000 чтением. PDF с рендером — отдельный шаг (Phase 3), здесь
 * его нет намеренно: клиент не должен ждать Chromium.
 *
 * Ссылка открывается обычной навигацией браузера, поэтому авторизация — та же
 * HttpOnly-кука админки, что у панели. `scope=summary` — дни и итоги,
 * `scope=events` — сырые запросы с теми же фильтрами, что в списке.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_EXPORT_ROWS = 20_000;

function csvResponse(csv: string, meta: AgentOpsCsvMeta, scope: string): NextResponse {
  return new NextResponse(csv, {
    status: 200,
    headers: {
      ...ADMIN_AGENTOPS_NO_STORE,
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="${agentOpsCsvFilename(meta, scope)}"`,
    },
  });
}

export const GET = withAdmin(async (request: NextRequest) => {
  const url = new URL(request.url);
  const scope = url.searchParams.get('scope') === 'events' ? 'events' : 'summary';
  const days = normalizeAdminWindow(Number(url.searchParams.get('days') ?? 30));
  const projectSlug = url.searchParams.get('project') ?? undefined;

  const metaBase = {
    windowDays: days,
    generatedAt: new Date().toISOString(),
  };

  try {
    if (scope === 'summary') {
      const overview = await loadAgentOpsAdminOverview({ days, projectSlug });
      if (overview.source === 'unavailable') {
        return NextResponse.json(
          { ok: false, error: 'Хранилище AgentOps недоступно: проверьте SUPABASE_* и миграции 130/131' },
          { status: 503, headers: ADMIN_AGENTOPS_NO_STORE },
        );
      }
      if (!overview.project) {
        return NextResponse.json(
          { ok: false, error: 'Проект AgentOps не найден' },
          { status: 404, headers: ADMIN_AGENTOPS_NO_STORE },
        );
      }

      const meta: AgentOpsCsvMeta = {
        ...metaBase,
        projectSlug: overview.project.slug,
        projectName: overview.project.name,
      };
      return csvResponse(buildAgentOpsDailyCsv(overview, meta), meta, 'summary');
    }

    const page = await loadAgentOpsAdminRequests({
      days,
      projectSlug,
      agentKey: url.searchParams.get('agent') ?? undefined,
      statusClass: url.searchParams.get('status') ?? undefined,
      declineCode: url.searchParams.get('decline') ?? undefined,
      route: url.searchParams.get('route') ?? undefined,
      limit: MAX_EXPORT_ROWS,
      offset: 0,
    });

    if (page.source === 'unavailable') {
      return NextResponse.json(
        { ok: false, error: 'Хранилище AgentOps недоступно: проверьте SUPABASE_* и миграции 130/131' },
        { status: 503, headers: ADMIN_AGENTOPS_NO_STORE },
      );
    }
    if (!page.project) {
      return NextResponse.json(
        { ok: false, error: 'Проект AgentOps не найден' },
        { status: 404, headers: ADMIN_AGENTOPS_NO_STORE },
      );
    }

    const meta: AgentOpsCsvMeta = {
      ...metaBase,
      projectSlug: page.project.slug,
      projectName: page.project.name,
    };
    return csvResponse(buildAgentOpsEventsCsv(page.rows, meta), meta, 'events');
  } catch (error) {
    return agentOpsAdminError(error);
  }
});
