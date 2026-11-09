import { after, type NextRequest } from 'next/server';
import { z } from 'zod';

import { logAdminAction } from '@/lib/admin/audit';
import { withAdmin } from '@/lib/admin/guard';
import { fail, json, storageResponse } from '@/lib/competitors/api';
import {
  CompetitorStorageError,
  createRun,
  getCompetitor,
} from '@/lib/competitors/reports';
import { runCompetitorAnalysis } from '@/lib/competitors/run';
import { checkRateLimit } from '@/lib/rate-limit';

/**
 * POST /api/admin/competitors/[id]/run — повторный анализ конкурента.
 *
 * Создаёт новую append-only строку и уходит: сам прогон живёт в `after()`.
 * Если активный прогон уже есть, partial unique даёт 23505, и мы отвечаем 409
 * с его `runId` — второй скан не жжёт токены.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

type Params = { params: Promise<{ id: string }> };

const RUN_RATE_LIMIT = { windowMs: 60_000, max: 6 };

const idSchema = z.string().uuid('Некорректный id конкурента');
const bodySchema = z.object({ lang: z.enum(['ru', 'en']).optional() });

function scheduleRun(runId: string): void {
  try {
    after(async () => {
      await runCompetitorAnalysis(runId).catch((error: unknown) => {
        console.warn(
          '[api/admin/competitors/[id]/run] background run failed:',
          error instanceof Error ? error.message : error,
        );
      });
    });
  } catch (error) {
    console.warn(
      '[api/admin/competitors/[id]/run] run not scheduled, polling will repair:',
      error instanceof Error ? error.message : error,
    );
  }
}

export async function POST(request: NextRequest, { params }: Params) {
  return withAdmin(async (req, login) => {
    const { id } = await params;
    const parsedId = idSchema.safeParse(id);
    if (!parsedId.success) return fail('BAD_ID', 'Некорректный id конкурента', 400);

    const limit = await checkRateLimit(`competitors:run:${login}`, RUN_RATE_LIMIT);
    if (limit.limited) {
      const response = fail('RATE_LIMITED', 'Слишком часто: дождитесь окончания прогона', 429);
      response.headers.set('retry-after', String(limit.retryAfter));
      return response;
    }

    let lang: 'ru' | 'en' = 'ru';
    const raw = await req.text().catch(() => '');
    if (raw.trim().length > 0) {
      try {
        const parsed = bodySchema.safeParse(JSON.parse(raw) as unknown);
        if (parsed.success && parsed.data.lang) lang = parsed.data.lang;
      } catch {
        // Язык — необязательное поле: битое тело не должно отменять запуск.
      }
    }

    try {
      const competitor = await getCompetitor(parsedId.data);
      if (!competitor) return fail('NOT_FOUND', 'Конкурент не найден', 404);

      const { run, deduped } = await createRun({
        competitorId: competitor.id,
        lang,
        createdBy: login,
      });

      if (deduped) {
        return json(
          {
            ok: false,
            code: 'RUN_IN_PROGRESS',
            error: 'Анализ этого конкурента уже идёт',
            runId: run.id,
            status: run.status,
          },
          409,
        );
      }

      scheduleRun(run.id);

      void logAdminAction({
        actor: login,
        action: 'competitor_run_started',
        entityType: 'competitor_report',
        entityId: run.id,
        details: { origin: competitor.origin, competitorId: competitor.id, lang },
      });

      return json({ ok: true, runId: run.id, status: run.status }, 202);
    } catch (error) {
      if (error instanceof CompetitorStorageError) return storageResponse(error);
      console.error(
        '[api/admin/competitors/[id]/run]',
        error instanceof Error ? error.message : error,
      );
      return fail('INTERNAL', 'Не удалось запустить анализ', 500);
    }
  })(request);
}
