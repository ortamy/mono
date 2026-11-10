import { NextResponse, type NextRequest } from 'next/server';

import { adminRequestLogin } from '@/lib/admin/auth';
import {
  AeoStorageError,
  countCompletedAeoReports,
  listAeoReportSummaries,
} from '@/lib/admin/aeo/reports';
import { checkRateLimit } from '@/lib/rate-limit';

/**
 * GET /api/aeo-agent — последние прогоны AEO-Агента.
 *
 * Нужен карточке в сетке: у неё нет своего «сайта», поэтому она показывает
 * последний прогон вообще (а не по конкретному origin) и по нему решает, что
 * рисовать — прогресс, «Открыть отчёт» или ошибку.
 *
 * Отдаём только `AeoReportSummary`: `tech_report` весит сотни килобайт, а
 * карточке нужны статус, балл и прогресс. Полный отчёт — по `/api/aeo-agent/[id]`.
 * `total` — число завершённых аудитов: стандартная метрика «Отчётов: N» на
 * карточке. Один запрос вместо двух: список и счётчик считаются здесь.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const LIST_RATE_LIMIT = { windowMs: 60_000, max: 60 };
const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 50;

function json(body: unknown, status = 200): NextResponse {
  const response = NextResponse.json(body, { status });
  response.headers.set('cache-control', 'no-store');
  return response;
}

function parseLimit(raw: string | null): number {
  const parsed = Number.parseInt(raw ?? '', 10);
  if (!Number.isFinite(parsed)) return DEFAULT_LIMIT;
  return Math.min(Math.max(parsed, 1), MAX_LIMIT);
}

export async function GET(request: NextRequest) {
  const actor = adminRequestLogin(request);
  if (!actor) {
    return json({ ok: false, code: 'UNAUTHORIZED', error: 'Требуется вход в админку' }, 401);
  }

  const limit = await checkRateLimit(`aeo:list:${actor}`, LIST_RATE_LIMIT);
  if (limit.limited) {
    const response = json(
      { ok: false, code: 'RATE_LIMITED', error: 'Слишком много запросов списка' },
      429,
    );
    response.headers.set('retry-after', String(limit.retryAfter));
    return response;
  }

  const origin = request.nextUrl.searchParams.get('origin')?.trim() ?? '';

  try {
    const reports = await listAeoReportSummaries({
      ...(origin ? { siteOrigin: origin } : {}),
      limit: parseLimit(request.nextUrl.searchParams.get('limit')),
    });
    /*
     * `total` — завершённые аудиты: карточка показывает их в стандартной
     * метрике «Ценность» (`Отчётов: N`), как `valueCount` у обычных ролей.
     * Список остаётся узким (`limit`): полный отчёт по-прежнему только по
     * `/api/aeo-agent/[id]`.
     */
    const total = await countCompletedAeoReports(origin ? { siteOrigin: origin } : {});
    return json({ ok: true, reports, total });
  } catch (error) {
    if (error instanceof AeoStorageError) {
      console.error('[api/aeo-agent] storage:', error.message);
      return json(
        {
          ok: false,
          code:
            error.code === 'migration_required'
              ? 'MIGRATION_REQUIRED'
              : error.code === 'unconfigured'
                ? 'SUPABASE_NOT_CONFIGURED'
                : 'STORAGE_ERROR',
          error:
            error.code === 'migration_required'
              ? 'Таблица отчётов не создана — выполните миграцию 101'
              : 'Хранилище отчётов недоступно',
        },
        error.code === 'query_failed' ? 500 : 503,
      );
    }

    console.error('[api/aeo-agent]', error instanceof Error ? error.message : error);
    return json({ ok: false, code: 'INTERNAL', error: 'Не удалось прочитать список' }, 500);
  }
}
