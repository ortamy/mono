import { after, type NextRequest } from 'next/server';
import { z } from 'zod';

import { logAdminAction } from '@/lib/admin/audit';
import { withAdmin } from '@/lib/admin/guard';
import { fail, json, readJsonBody, storageResponse } from '@/lib/competitors/api';
import {
  COMPETITOR_RUN_MAX_ATTEMPTS,
  CompetitorStorageError,
  deleteCompetitor,
  getCompetitorDetail,
  isCompetitorRunClaimable,
  updateCompetitor,
} from '@/lib/competitors/reports';
import { runCompetitorAnalysis } from '@/lib/competitors/run';
import { COMPETITOR_LIFECYCLE_STATUSES } from '@/lib/competitors/types';
import { checkRateLimit } from '@/lib/rate-limit';

/**
 * GET    /api/admin/competitors/[id] — досье, последний прогон и история.
 * PATCH  /api/admin/competitors/[id] — имя, сегмент, теги, заметка, статус.
 * DELETE /api/admin/competitors/[id] — удалить досье и все прогоны (cascade).
 *
 * GET — ещё и ремонтный путь: `after()` мог не выполниться (рестарт процесса),
 * поэтому поллинг сам ставит прогон в фон, если строка ещё claimable.
 * Атомарный claim внутри `runCompetitorAnalysis` не даёт двум табам запустить
 * два скана.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

type Params = { params: Promise<{ id: string }> };

const STATUS_RATE_LIMIT = { windowMs: 60_000, max: 120 };
const PATCH_RATE_LIMIT = { windowMs: 60_000, max: 60 };
const DELETE_RATE_LIMIT = { windowMs: 60_000, max: 10 };

const idSchema = z.string().uuid('Некорректный id конкурента');

const patchSchema = z.object({
  name: z.string().trim().max(120).optional(),
  segment: z.string().trim().max(80).optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(8).optional(),
  notes: z.string().trim().max(500).optional(),
  status: z.enum(COMPETITOR_LIFECYCLE_STATUSES).optional(),
});

/** Дебаунс ремонта: поллинг раз в 2 секунды не должен копить `after()`. */
const repairScheduledAt = new Map<string, number>();
const REPAIR_DEBOUNCE_MS = 10_000;

function scheduleRepair(runId: string): void {
  const now = Date.now();
  const last = repairScheduledAt.get(runId) ?? 0;
  if (now - last < REPAIR_DEBOUNCE_MS) return;
  repairScheduledAt.set(runId, now);

  try {
    after(async () => {
      await runCompetitorAnalysis(runId).catch((error: unknown) => {
        console.warn(
          '[api/admin/competitors/[id]] repair failed:',
          error instanceof Error ? error.message : error,
        );
      });
    });
  } catch (error) {
    repairScheduledAt.delete(runId);
    console.warn(
      '[api/admin/competitors/[id]] repair not scheduled:',
      error instanceof Error ? error.message : error,
    );
  }
}

export async function GET(request: NextRequest, { params }: Params) {
  return withAdmin(async (req, login) => {
    const { id } = await params;
    const parsedId = idSchema.safeParse(id);
    if (!parsedId.success) return fail('BAD_ID', 'Некорректный id конкурента', 400);

    const limit = await checkRateLimit(`competitors:status:${login}`, STATUS_RATE_LIMIT);
    if (limit.limited) {
      const response = fail('RATE_LIMITED', 'Слишком много запросов статуса', 429);
      response.headers.set('retry-after', String(limit.retryAfter));
      return response;
    }

    try {
      const detail = await getCompetitorDetail(parsedId.data);
      if (!detail) return fail('NOT_FOUND', 'Конкурент не найден', 404);

      const latest = detail.latest;
      if (latest && latest.status !== 'completed' && latest.status !== 'failed') {
        if (isCompetitorRunClaimable(latest, new Date(), COMPETITOR_RUN_MAX_ATTEMPTS)) {
          scheduleRepair(latest.id);
        }
      } else if (latest) {
        repairScheduledAt.delete(latest.id);
      }

      return json({ ok: true, ...detail });
    } catch (error) {
      if (error instanceof CompetitorStorageError) return storageResponse(error);
      console.error(
        '[api/admin/competitors/[id]] read:',
        error instanceof Error ? error.message : error,
      );
      return fail('INTERNAL', 'Не удалось прочитать конкурента', 500);
    }
  })(request);
}

export async function PATCH(request: NextRequest, { params }: Params) {
  return withAdmin(async (req, login) => {
    const { id } = await params;
    const parsedId = idSchema.safeParse(id);
    if (!parsedId.success) return fail('BAD_ID', 'Некорректный id конкурента', 400);

    const limit = await checkRateLimit(`competitors:patch:${login}`, PATCH_RATE_LIMIT);
    if (limit.limited) {
      const response = fail('RATE_LIMITED', 'Слишком часто', 429);
      response.headers.set('retry-after', String(limit.retryAfter));
      return response;
    }

    const body = await readJsonBody(req);
    if (!body.ok) return body.response;

    const parsed = patchSchema.safeParse(body.value);
    if (!parsed.success) {
      return fail(
        'BAD_REQUEST',
        parsed.error.issues[0]?.message ?? 'Некорректные данные',
        400,
      );
    }

    try {
      const competitor = await updateCompetitor(parsedId.data, parsed.data);
      if (!competitor) return fail('NOT_FOUND', 'Конкурент не найден', 404);

      if (parsed.data.status) {
        void logAdminAction({
          actor: login,
          action: parsed.data.status === 'archived' ? 'competitor_archived' : 'competitor_updated',
          entityType: 'competitor',
          entityId: competitor.id,
          details: { origin: competitor.origin, status: parsed.data.status },
        });
      }

      return json({ ok: true, competitor });
    } catch (error) {
      if (error instanceof CompetitorStorageError) return storageResponse(error);
      console.error(
        '[api/admin/competitors/[id]] patch:',
        error instanceof Error ? error.message : error,
      );
      return fail('INTERNAL', 'Не удалось обновить конкурента', 500);
    }
  })(request);
}

export async function DELETE(request: NextRequest, { params }: Params) {
  return withAdmin(async (req, login) => {
    const { id } = await params;
    const parsedId = idSchema.safeParse(id);
    if (!parsedId.success) return fail('BAD_ID', 'Некорректный id конкурента', 400);

    const limit = await checkRateLimit(`competitors:delete:${login}`, DELETE_RATE_LIMIT);
    if (limit.limited) {
      const response = fail('RATE_LIMITED', 'Слишком часто', 429);
      response.headers.set('retry-after', String(limit.retryAfter));
      return response;
    }

    try {
      const deleted = await deleteCompetitor(parsedId.data);
      if (!deleted) return fail('NOT_FOUND', 'Конкурент не найден', 404);

      void logAdminAction({
        actor: login,
        action: 'competitor_deleted',
        entityType: 'competitor',
        entityId: parsedId.data,
        details: {},
      });

      return json({ ok: true }, 200);
    } catch (error) {
      if (error instanceof CompetitorStorageError) return storageResponse(error);
      console.error(
        '[api/admin/competitors/[id]] delete:',
        error instanceof Error ? error.message : error,
      );
      return fail('INTERNAL', 'Не удалось удалить конкурента', 500);
    }
  })(request);
}
