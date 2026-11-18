import { createHash } from 'node:crypto';

import { after, type NextRequest } from 'next/server';
import { z } from 'zod';

import { logAdminAction } from '@/lib/admin/audit';
import { withAdmin } from '@/lib/admin/guard';
import { runDatasetGeneration } from '@/lib/datasets/admin-run';
import { fail, json, readJsonBody, storageResponse } from '@/lib/datasets/api';
import { parseUrlFile } from '@/lib/datasets/parse-input';
import {
  DatasetStorageError,
  createDataset,
  failDataset,
  listDatasets,
} from '@/lib/datasets/reports';
import { nicheSlug } from '@/lib/datasets/slug';
import { checkRateLimit } from '@/lib/rate-limit';

/**
 * GET  /api/admin/datasets — последние прогоны для списка.
 * POST /api/admin/datasets — новый микро-датасет.
 *
 * POST только ставит строку в `pending` и уходит: скан живёт в `after()`, UI
 * опрашивает прогресс. Один активный прогон глобально — это partial unique в
 * миграции 129; второй insert получает 23505 и 409, а не второй скан.
 *
 * Вход валидируется тем же `parseUrlFile`, что у CLI: дубли, комментарии,
 * `http://` и пути возвращаются в ответе, чтобы модалка показала их до запуска.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

const CREATE_RATE_LIMIT = { windowMs: 60_000, max: 3 };
const MAX_URLS = 500;

const createSchema = z.object({
  niche: z.string().trim().min(1, 'Укажите нишу').max(80, 'Ниша слишком длинная'),
  urls: z
    .string()
    .min(1, 'Вставьте хотя бы один URL')
    .max(200_000, 'Слишком длинный список URL'),
  b2a: z.boolean().optional(),
  concurrency: z.number().int().min(1).max(10).optional(),
});

function scheduleRun(datasetId: string): void {
  try {
    after(async () => {
      await runDatasetGeneration(datasetId).catch((error: unknown) => {
        console.warn(
          '[api/admin/datasets] background run failed:',
          error instanceof Error ? error.message : error,
        );
      });
    });
  } catch (error) {
    console.warn(
      '[api/admin/datasets] run not scheduled, closing pending row:',
      error instanceof Error ? error.message : error,
    );
    void failDataset(datasetId, {
      code: 'internal',
      message: 'не удалось поставить прогон в очередь',
      attempts: 0,
    });
  }
}

export async function GET(request: NextRequest) {
  return withAdmin(async () => {
    try {
      const datasets = await listDatasets(50);
      return json({ ok: true, datasets });
    } catch (error) {
      if (error instanceof DatasetStorageError) return storageResponse(error);
      console.error(
        '[api/admin/datasets] list:',
        error instanceof Error ? error.message : error,
      );
      return fail('INTERNAL', 'Не удалось загрузить датасеты', 500);
    }
  })(request);
}

export async function POST(request: NextRequest) {
  return withAdmin(async (req, login) => {
    const limit = await checkRateLimit(`datasets:create:${login}`, CREATE_RATE_LIMIT);
    if (limit.limited) {
      const response = fail('RATE_LIMITED', 'Слишком часто: дождитесь текущего прогона', 429);
      response.headers.set('retry-after', String(limit.retryAfter));
      return response;
    }

    const body = await readJsonBody(req);
    if (!body.ok) return body.response;

    const parsed = createSchema.safeParse(body.value);
    if (!parsed.success) {
      return fail(
        'INVALID_INPUT',
        parsed.error.issues[0]?.message ?? 'Некорректные данные датасета',
        400,
      );
    }

    const file = parseUrlFile(parsed.data.urls);
    if (file.entries.length === 0) {
      return fail('NO_URLS', 'В списке нет ни одного URL', 400);
    }
    if (file.entries.length > MAX_URLS) {
      return fail('TOO_MANY_URLS', `В MVP — не больше ${MAX_URLS} сайтов на датасет`, 400);
    }

    const niche = parsed.data.niche.trim();
    const inputHash = createHash('sha256').update(parsed.data.urls, 'utf8').digest('hex');

    try {
      const dataset = await createDataset({
        niche,
        slug: nicheSlug(niche),
        inputText: parsed.data.urls,
        inputHash,
        totalUrls: file.entries.length,
        b2a: parsed.data.b2a ?? true,
        concurrency: parsed.data.concurrency ?? 5,
        createdBy: login,
      });

      scheduleRun(dataset.id);

      void logAdminAction({
        actor: login,
        action: 'dataset_created',
        entityType: 'dataset',
        entityId: dataset.id,
        details: {
          niche,
          urls: file.entries.length,
          b2a: dataset.b2a,
          concurrency: dataset.concurrency,
        },
      });

      return json(
        {
          ok: true,
          dataset,
          warnings: file.warnings,
          skipped: file.skipped,
        },
        202,
      );
    } catch (error) {
      if (error instanceof DatasetStorageError) return storageResponse(error);
      console.error(
        '[api/admin/datasets] create:',
        error instanceof Error ? error.message : error,
      );
      return fail('INTERNAL', 'Не удалось создать датасет', 500);
    }
  })(request);
}
