import { NextResponse, type NextRequest } from 'next/server';

import { isAdminRequest } from '@/lib/admin/auth';
import type { AgentDraft, FinopsReportActionPayload } from '@/lib/agents/action-types';
import { listActionDrafts, listAgents } from '@/lib/agents/store';
import type { Agent } from '@/lib/agents/types';
import {
  clampFinopsWindowDays,
  fetchCostOptimizerDigest,
} from '@/lib/agents/tools/cost-fetcher';
import { COST_OPTIMIZER_SLUG } from '@/lib/agents/prompts/cost-optimizer';
import { FINOPS_MAX_BLOAT_ROWS } from '@/lib/finops/derive';
import type { AdminFinopsData, FinopsReportView } from '@/lib/finops/api-types';
import { storageMode } from '@/lib/store/supabase';

/**
 * GET /api/admin/finops — снимок для панели FinOps.
 *
 * Источники те же, что у роли `token-optimizer`: `fetchCostOptimizerDigest`
 * (агентная телеметрия `agent_runs`) и `action_queue` (последний черновик
 * отчёта `publish_finops_report`). Считает сервер, панель ничего не досчитывает:
 * в отчёте о деньгах арифметика модели недопустима.
 *
 * Окно — 30 дней по умолчанию, `?windowDays=` нормализуется до 1..90. Дни
 * считаются по Тбилиси внутри дайджеста, чтобы совпадать с остальной
 * аналитикой.
 *
 * Ошибка чтения — 500 JSON, а не исключение: панель показывает баннер и не
 * роняет страницу трейсов, которая живёт рядом.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Слаг роли берётся из её промпта, чтобы id не разошёлся с сидом. */
const TOKEN_OPTIMIZER_SLUG = COST_OPTIMIZER_SLUG;

/**
 * Проекция черновика в то, что показывает панель.
 *
 * Защита от старых строк: `action_queue` живёт дольше схемы, а стор отдаёт
 * payload без zod-валидации (только проверяет тип действия и статус). Поэтому
 * обязательные поля проверяются руками: битый черновик пропускается, а не
 * роняет весь роут.
 */
function toReportView(draft: AgentDraft): FinopsReportView | null {
  if (draft.actionType !== 'publish_finops_report') return null;
  if (draft.payload.kind !== 'publish_finops_report') return null;
  if (draft.status !== 'pending' && draft.status !== 'approved') return null;

  const payload = draft.payload as Partial<FinopsReportActionPayload> & {
    kind: 'publish_finops_report';
  };
  if (typeof payload.report !== 'string') return null;
  if (typeof payload.windowDays !== 'number') return null;
  if (typeof payload.anomalyCount !== 'number') return null;
  if (!payload.totals || typeof payload.totals.totalUsd !== 'number') return null;
  if (!Array.isArray(payload.suggestions)) return null;

  return {
    draftId: draft.id,
    status: draft.status,
    createdAt: draft.createdAt,
    windowDays: payload.windowDays,
    totalUsd: payload.totals.totalUsd,
    anomalyCount: payload.anomalyCount,
    suggestionCount: payload.suggestions.length,
    text: payload.report,
  };
}

/**
 * Новейший отчёт с приоритетом ожидающего решения.
 *
 * `listActionDrafts` отдаёт черновики свежими сверху, но в окне 100 строк
 * смешаны все статусы и типы. Поэтому сортируем сами: человеку важнее
 * незакрытое решение, чем архив. Если ожидающего нет — берём последний
 * одобренный, чтобы панель не теряла текст после решения.
 */
function latestReport(drafts: AgentDraft[]): FinopsReportView | null {
  const reports = drafts
    .map(toReportView)
    .filter((report): report is FinopsReportView => report !== null)
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt));

  return reports.find((report) => report.status === 'pending') ?? reports[0] ?? null;
}

/** Короткая причина для лога: полный объект ошибки в панель не уходит. */
function shortError(error: unknown): string {
  return error instanceof Error ? error.message.slice(0, 200) : 'unknown error';
}

export async function GET(request: NextRequest) {
  if (!isAdminRequest(request)) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в админку' }, { status: 401 });
  }

  const windowDays = clampFinopsWindowDays(request.nextUrl.searchParams.get('windowDays'));

  try {
    /**
     * Главный источник — дайджест `agent_runs`. Список агентов и очередь
     * решений вспомогательные: их сбой раньше отдавал 500 и прятал цифры,
     * из-за чего панель выглядела как «данных нет», даже когда телеметрия
     * читалась. Теперь снимок цифр отдаётся всегда, а деградация видна в логе.
     */
    const [digest, agents, drafts] = await Promise.all([
      fetchCostOptimizerDigest({ windowDays }),
      listAgents().catch((error: unknown) => {
        console.warn('[api/admin/finops] agents read failed:', shortError(error));
        return [] as Agent[];
      }),
      listActionDrafts({ limit: 100 }).catch((error: unknown) => {
        console.warn('[api/admin/finops] action queue read failed:', shortError(error));
        return [] as AgentDraft[];
      }),
    ]);

    const agentRow = agents.find((agent) => agent.slug === TOKEN_OPTIMIZER_SLUG) ?? null;
    const topAgents = [...digest.byAgent]
      .sort((left, right) => right.totalUsd - left.totalUsd)
      .slice(0, 5);

    /**
     * Пустой дайджест должен быть объясним: панель показывает не только «нет
     * прогонов», но и какое хранилище читали. Без этого «пусто» одинаково
     * выглядит для реально пустой таблицы и для файлового fallback.
     */
    const notes = [...digest.notes];
    if (digest.totals.runs === 0) {
      const mode = await storageMode().catch(() => 'unknown');
      notes.unshift(
        `Диагностика: окно ${digest.windowDays} дн., хранилище ${mode}, источник agent_runs.` +
          ' Если прогоны были, проверьте миграции 092/094; тестовые строки создаёт scripts/seed-finops-test.mts.',
      );
    }

    const data: AdminFinopsData = {
      windowDays: digest.windowDays,
      generatedAt: digest.generatedAt,
      agent: agentRow
        ? { id: agentRow.id, name: agentRow.name, slug: agentRow.slug }
        : null,
      totals: digest.totals,
      coverage: digest.coverage,
      topAgents,
      models: digest.byModel,
      daily: digest.daily,
      anomalies: {
        count: digest.bloat.count,
        n: digest.bloat.n,
        median: digest.bloat.median,
        p95: digest.bloat.p95,
        // Показываем тот порог, который реально сработал: относительный, если
        // выборки хватило, иначе абсолютный.
        threshold: digest.bloat.relativeThreshold ?? digest.bloat.absoluteThreshold,
        insufficient: digest.bloat.insufficient,
        rows: digest.bloat.rows.slice(0, FINOPS_MAX_BLOAT_ROWS),
      },
      suggestions: digest.suggestions,
      notes,
      insufficientData: digest.insufficientData,
      report: latestReport(drafts),
    };

    const response = NextResponse.json({ ok: true, ...data });
    response.headers.set('cache-control', 'no-store');
    return response;
  } catch (error) {
    console.error(
      '[api/admin/finops]',
      error instanceof Error ? error.message.slice(0, 240) : 'unknown error',
    );
    return NextResponse.json(
      { ok: false, error: 'Не удалось прочитать данные FinOps. Повторите запрос.' },
      { status: 500 },
    );
  }
}
