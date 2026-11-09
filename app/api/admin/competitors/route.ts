import { after, type NextRequest } from 'next/server';
import { z } from 'zod';

import { logAdminAction } from '@/lib/admin/audit';
import { withAdmin } from '@/lib/admin/guard';
import {
  countCompetitors,
  createCompetitor,
  createRun,
  listCompetitorCards,
  CompetitorStorageError,
} from '@/lib/competitors/reports';
import { runCompetitorAnalysis } from '@/lib/competitors/run';
import { competitorOriginKey, normalizeCompetitorUrl, COMPETITORS_MAX } from '@/lib/competitors/types';
import { fail, json, readJsonBody, storageResponse } from '@/lib/competitors/api';
import { assertPublicHttpUrl, IntegrationUrlError } from '@/lib/integrations/url-policy';
import { checkRateLimit } from '@/lib/rate-limit';

/**
 * GET  /api/admin/competitors — карточки: досье + последний прогон.
 * POST /api/admin/competitors — добавить конкурента и запустить первый анализ.
 *
 * POST только создаёт строки и уходит: прогон — это 4 сетевых запроса и
 * LLM-вызов, держать на них HTTP-ответ нельзя. Прогресс клиент читает из
 * GET /api/admin/competitors/[id].
 *
 * Идемпотентность двойная:
 *   • `competitors.origin` unique — повторное добавление отдаёт 409 с id;
 *   • partial unique на активный прогон — повторный запуск отдаёт 409 с runId.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

const LIST_RATE_LIMIT = { windowMs: 60_000, max: 60 };
const ADD_RATE_LIMIT = { windowMs: 60_000, max: 6 };

const addSchema = z.object({
  url: z.string().trim().min(3, 'Укажите адрес сайта').max(500, 'Слишком длинный адрес'),
  name: z.string().trim().max(120, 'Слишком длинное имя').optional(),
  segment: z.string().trim().max(80, 'Слишком длинный сегмент').optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(8, 'Не больше 8 тегов').optional(),
  notes: z.string().trim().max(500, 'Заметка длиннее 500 символов').optional(),
  lang: z.enum(['ru', 'en']).optional(),
});

function scheduleRun(runId: string): void {
  try {
    after(async () => {
      await runCompetitorAnalysis(runId).catch((error: unknown) => {
        console.warn(
          '[api/admin/competitors] background run failed:',
          error instanceof Error ? error.message : error,
        );
      });
    });
  } catch (error) {
    // Планировщик не должен ломать ответ: строку подберёт GET-поллинг.
    console.warn(
      '[api/admin/competitors] run not scheduled, polling will repair:',
      error instanceof Error ? error.message : error,
    );
  }
}

export const GET = withAdmin(async (_request, login) => {
  const limit = await checkRateLimit(`competitors:list:${login}`, LIST_RATE_LIMIT);
  if (limit.limited) {
    const response = fail('RATE_LIMITED', 'Слишком часто: подождите минуту', 429);
    response.headers.set('retry-after', String(limit.retryAfter));
    return response;
  }

  try {
    const competitors = await listCompetitorCards();
    return json({ ok: true, competitors });
  } catch (error) {
    if (error instanceof CompetitorStorageError) return storageResponse(error);
    console.error(
      '[api/admin/competitors] list:',
      error instanceof Error ? error.message : error,
    );
    return fail('INTERNAL', 'Не удалось прочитать конкурентов', 500);
  }
});

export const POST = withAdmin(async (request: NextRequest, login) => {
  const limit = await checkRateLimit(`competitors:add:${login}`, ADD_RATE_LIMIT);
  if (limit.limited) {
    const response = fail('RATE_LIMITED', 'Слишком часто: подождите минуту', 429);
    response.headers.set('retry-after', String(limit.retryAfter));
    return response;
  }

  const body = await readJsonBody(request);
  if (!body.ok) return body.response;

  const parsed = addSchema.safeParse(body.value);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const field = typeof issue?.path[0] === 'string' ? String(issue.path[0]) : undefined;
    return json(
      {
        ok: false,
        code: 'BAD_REQUEST',
        ...(field ? { field, fields: { [field]: issue?.message ?? 'Некорректные данные' } } : {}),
        error: issue?.message ?? 'Некорректные данные',
      },
      400,
    );
  }

  let canonicalUrl: string;
  try {
    const normalized = normalizeCompetitorUrl(parsed.data.url);
    if (!normalized) throw new IntegrationUrlError('Не удалось разобрать адрес сайта.');
    canonicalUrl = assertPublicHttpUrl(normalized).toString();
  } catch (error) {
    const message =
      error instanceof IntegrationUrlError ? error.message : 'Некорректный адрес сайта';
    return json(
      { ok: false, code: 'BAD_URL', field: 'url', fields: { url: message }, error: message },
      400,
    );
  }

  const origin = competitorOriginKey(canonicalUrl);
  if (!origin) return fail('BAD_URL', 'Не удалось выделить домен', 400);

  try {
    if ((await countCompetitors()) >= COMPETITORS_MAX) {
      return fail(
        'LIMIT_REACHED',
        `В MVP можно добавить не больше ${COMPETITORS_MAX} конкурентов`,
        409,
      );
    }

    const { competitor, deduped } = await createCompetitor({
      url: canonicalUrl,
      origin,
      name: parsed.data.name,
      segment: parsed.data.segment,
      tags: parsed.data.tags,
      notes: parsed.data.notes,
      createdBy: login,
    });

    if (deduped) {
      return json(
        {
          ok: false,
          code: 'DUPLICATE',
          error: 'Этот конкурент уже добавлен',
          competitorId: competitor.id,
        },
        409,
      );
    }

    const { run, deduped: runDeduped } = await createRun({
      competitorId: competitor.id,
      lang: parsed.data.lang ?? 'ru',
      createdBy: login,
    });

    if (runDeduped) {
      return json(
        {
          ok: false,
          code: 'RUN_IN_PROGRESS',
          error: 'Анализ этого конкурента уже идёт',
          competitorId: competitor.id,
          runId: run.id,
        },
        409,
      );
    }

    scheduleRun(run.id);

    void logAdminAction({
      actor: login,
      action: 'competitor_added',
      entityType: 'competitor',
      entityId: competitor.id,
      details: { origin, runId: run.id, lang: run.reportLang },
    });

    return json(
      {
        ok: true,
        competitor,
        runId: run.id,
        status: run.status,
      },
      201,
    );
  } catch (error) {
    if (error instanceof CompetitorStorageError) return storageResponse(error);
    console.error(
      '[api/admin/competitors] add:',
      error instanceof Error ? error.message : error,
    );
    return fail('INTERNAL', 'Не удалось добавить конкурента', 500);
  }
});
