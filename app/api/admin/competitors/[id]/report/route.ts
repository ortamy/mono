import { type NextRequest } from 'next/server';
import { z } from 'zod';

import { withAdmin } from '@/lib/admin/guard';
import { fail, json, storageResponse } from '@/lib/competitors/api';
import {
  CompetitorStorageError,
  getCompetitor,
  getRun,
  latestCompletedRun,
} from '@/lib/competitors/reports';
import { checkRateLimit } from '@/lib/rate-limit';

/**
 * GET /api/admin/competitors/[id]/report[?runId=…] — полный JSON-отчёт.
 *
 * По умолчанию отдаёт последний завершённый прогон; `runId` нужен для истории
 * (в MVP UI его не использует, но контракт уже готов). Сырой ответ модели сюда
 * не попадает: он лежит в Tech и весит десятки килобайт.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ id: string }> };

const REPORT_RATE_LIMIT = { windowMs: 60_000, max: 60 };

const idSchema = z.string().uuid('Некорректный id конкурента');
const runIdSchema = z.string().uuid('Некорректный id прогона');

export async function GET(request: NextRequest, { params }: Params) {
  return withAdmin(async (req, login) => {
    const { id } = await params;
    const parsedId = idSchema.safeParse(id);
    if (!parsedId.success) return fail('BAD_ID', 'Некорректный id конкурента', 400);

    const limit = await checkRateLimit(`competitors:report:${login}`, REPORT_RATE_LIMIT);
    if (limit.limited) {
      const response = fail('RATE_LIMITED', 'Слишком много запросов', 429);
      response.headers.set('retry-after', String(limit.retryAfter));
      return response;
    }

    const runIdRaw = req.nextUrl.searchParams.get('runId');
    let runId: string | null = null;
    if (runIdRaw) {
      const parsedRun = runIdSchema.safeParse(runIdRaw);
      if (!parsedRun.success) return fail('BAD_RUN_ID', 'Некорректный id прогона', 400);
      runId = parsedRun.data;
    }

    try {
      const competitor = await getCompetitor(parsedId.data);
      if (!competitor) return fail('NOT_FOUND', 'Конкурент не найден', 404);

      const run = runId ? await getRun(runId) : await latestCompletedRun(competitor.id);
      if (!run || run.competitorId !== competitor.id) {
        return fail('REPORT_NOT_READY', 'Отчёт ещё не готов', 404);
      }
      if (run.status !== 'completed' || !run.report) {
        return fail('REPORT_NOT_READY', 'Отчёт ещё не готов', 404);
      }

      const tech = run.techReport as {
        provider?: unknown;
        model?: unknown;
        proposed?: unknown;
        dropped?: unknown;
      };

      return json({
        ok: true,
        runId: run.id,
        report: run.report,
        meta: {
          score: run.score,
          band: run.band,
          lang: run.reportLang,
          createdAt: run.createdAt,
          completedAt: run.completedAt,
          tokensTotal: run.tokensTotal,
          costUsd: run.costUsd,
          promptVersion: run.promptVersion,
          reportVersion: run.reportVersion,
          model: typeof tech.model === 'string' ? tech.model : '',
          provider: typeof tech.provider === 'string' ? tech.provider : '',
          proposed: typeof tech.proposed === 'number' ? tech.proposed : null,
          dropped: typeof tech.dropped === 'number' ? tech.dropped : null,
        },
        facts: run.facts,
      });
    } catch (error) {
      if (error instanceof CompetitorStorageError) return storageResponse(error);
      console.error(
        '[api/admin/competitors/[id]/report]',
        error instanceof Error ? error.message : error,
      );
      return fail('INTERNAL', 'Не удалось прочитать отчёт', 500);
    }
  })(request);
}
