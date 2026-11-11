import { NextResponse, after, type NextRequest } from 'next/server';
import { z } from 'zod';

import { adminRequestLogin } from '@/lib/admin/auth';
import {
  AEO_RUN_MAX_ATTEMPTS,
  AeoStorageError,
  getAeoReport,
  getAeoReportSummary,
  isAeoReportClaimable,
} from '@/lib/admin/aeo/reports';
import { runAeoAgent } from '@/lib/admin/aeo/run';
import { checkRateLimit } from '@/lib/rate-limit';

/**
 * GET /api/aeo-agent/[id] — статус прогона и, когда он готов, сам отчёт.
 *
 * Два режима в одном роуте намеренно:
 *   • пока прогон идёт — узкая проекция `AeoReportSummary` (без `tech_report`,
 *     который весит сотни килобайт) и `progress` для карточки;
 *   • когда `completed` — полный отчёт: `clientReport` и `techReport`.
 *
 * `clientReport` отдаётся ТОЛЬКО при `completed`: на середине прогона в БД нет
 * осей и денег, а отдавать полупустой объект — значит заставлять клиент гадать,
 * что в нём `null` — «не посчитали» или «ещё считаем».
 *
 * Роут — ремонтный путь, как `/api/competitor-report`: `after()` мог не
 * выполниться (рестарт процесса), поэтому поллинг сам ставит прогон в фон, если
 * строка ещё claimable. Атомарность держит `runAeoAgent`, а не роут.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

type Params = { params: Promise<{ id: string }> };

/** Поллинг раз в 2 секунды = 30 запросов/мин; 120 — запас на несколько табов. */
const STATUS_RATE_LIMIT = { windowMs: 60_000, max: 120 };

const idSchema = z.string().uuid('Некорректный id отчёта');

function json(body: unknown, status = 200): NextResponse {
  const response = NextResponse.json(body, { status });
  response.headers.set('cache-control', 'no-store');
  return response;
}

/**
 * Дебаунс ремонта: поллинг раз в 2 секунды не должен складывать `after()` в
 * очередь. Окно — 10 секунд, на порядок меньше stale-таймаута прогона. Живёт
 * в процессе: на одном инстансе Render этого достаточно, а гонку всё равно
 * разрешает атомарный `claimAeoReport`.
 */
const repairScheduledAt = new Map<string, number>();
const REPAIR_DEBOUNCE_MS = 10_000;

/** Не ломать ответ, если `after()` недоступен: следующий поллинг попробует снова. */
function scheduleRepair(reportId: string): void {
  const now = Date.now();
  const last = repairScheduledAt.get(reportId) ?? 0;
  if (now - last < REPAIR_DEBOUNCE_MS) return;

  repairScheduledAt.set(reportId, now);

  try {
    after(async () => {
      await runAeoAgent(reportId).catch((error: unknown) => {
        console.warn(
          '[api/aeo-agent/[id]] repair failed:',
          error instanceof Error ? error.message : error,
        );
      });
    });
  } catch (error) {
    repairScheduledAt.delete(reportId);
    console.warn(
      '[api/aeo-agent/[id]] repair not scheduled:',
      error instanceof Error ? error.message : error,
    );
  }
}

function storageStatus(error: AeoStorageError): number {
  return error.code === 'unconfigured' || error.code === 'migration_required' ? 503 : 500;
}

export async function GET(request: NextRequest, { params }: Params) {
  const actor = adminRequestLogin(request);
  if (!actor) {
    return json({ ok: false, code: 'UNAUTHORIZED', error: 'Требуется вход в админку' }, 401);
  }

  const { id } = await params;
  const parsedId = idSchema.safeParse(id);
  if (!parsedId.success) {
    return json({ ok: false, code: 'BAD_ID', error: 'Некорректный id отчёта' }, 400);
  }

  const limit = await checkRateLimit(`aeo:status:${actor}`, STATUS_RATE_LIMIT);
  if (limit.limited) {
    const response = json(
      { ok: false, code: 'RATE_LIMITED', error: 'Слишком много запросов статуса' },
      429,
    );
    response.headers.set('retry-after', String(limit.retryAfter));
    return response;
  }

  try {
    const summary = await getAeoReportSummary(parsedId.data);
    if (!summary) {
      return json({ ok: false, code: 'NOT_FOUND', error: 'Отчёт не найден' }, 404);
    }

    // Прогон мог осиротеть: процесс умер между claim и финишем. Пока строка
    // claimable — ставим её в фон; `runAeoAgent` сам сделает атомарный claim,
    // поэтому два таба не запустят два скана.
    if (summary.status !== 'completed' && summary.status !== 'failed') {
      if (isAeoReportClaimable(summary, new Date(), AEO_RUN_MAX_ATTEMPTS)) {
        scheduleRepair(summary.id);
      }
    } else {
      // Строка закрыта — запись дебаунса больше не нужна.
      repairScheduledAt.delete(summary.id);
    }

    const base = {
      ok: true as const,
      reportId: summary.id,
      status: summary.status,
      progress: summary.progress,
      siteOrigin: summary.siteOrigin,
      clientLabel: summary.clientLabel,
      accountId: summary.accountId,
      orderId: summary.orderId,
      score: summary.score,
      band: summary.band,
      createdAt: summary.createdAt,
      completedAt: summary.completedAt,
      errorCode: summary.errorCode,
      errorMessage: summary.errorCode ? summary.errorMessage : null,
    };

    if (summary.status !== 'completed') {
      return json({
        ...base,
        clientReport: null,
        techReport: null,
        finops: null,
      });
    }

    const report = await getAeoReport(summary.id);
    if (!report) {
      return json({ ok: false, code: 'NOT_FOUND', error: 'Отчёт не найден' }, 404);
    }

    return json({
      ...base,
      // Балл и band берём из полной строки: summary мог быть прочитан раньше.
      score: report.score,
      band: report.band,
      clientReport: report.clientReport,
      techReport: report.techReport,
      finops: report.finops,
      tokensTotal: report.tokensTotal,
      costUsd: report.costUsd,
      notifiedAt: report.notifiedAt,
      reportVersion: report.reportVersion,
      rubricVersion: report.rubricVersion,
      // Лицо отчёта: админский PDF и клиентский экран берут его отсюда, а не
      // угадывают по названию роута.
      profile: report.profile,
    });
  } catch (error) {
    if (error instanceof AeoStorageError) {
      console.error('[api/aeo-agent/[id]] storage:', error.message);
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
        storageStatus(error),
      );
    }

    console.error(
      '[api/aeo-agent/[id]]',
      error instanceof Error ? error.message : error,
    );
    return json({ ok: false, code: 'INTERNAL', error: 'Не удалось прочитать отчёт' }, 500);
  }
}
