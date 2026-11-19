import { createHash } from 'node:crypto';

import { after, type NextRequest } from 'next/server';

import { logAdminAction } from '@/lib/admin/audit';
import { withAdmin } from '@/lib/admin/guard';
import { fail, json, storageResponse } from '@/lib/datasets/api';
import { runDatasetGeneration } from '@/lib/datasets/admin-run';
import {
  DatasetStorageError,
  createDataset,
  getRetrySource,
} from '@/lib/datasets/reports';
import { checkRateLimit } from '@/lib/rate-limit';

/**
 * POST /api/admin/datasets/[id]/retry — новый датасет только из строк Error.
 *
 * Почему новый прогон, а не перезапись строк: история неизменяема, а старый
 * датасет остаётся доказательством того, что было. `js_rendered` и `unreadable`
 * в повтор не входят — их не исправит повторный HTTP-запрос.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

type Params = { params: Promise<{ id: string }> };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const RETRY_RATE_LIMIT = { windowMs: 60_000, max: 3 };

function scheduleRun(datasetId: string): void {
  try {
    after(async () => {
      await runDatasetGeneration(datasetId).catch((error: unknown) => {
        console.warn(
          '[api/admin/datasets/[id]/retry] background run failed:',
          error instanceof Error ? error.message : error,
        );
      });
    });
  } catch (error) {
    console.warn(
      '[api/admin/datasets/[id]/retry] run not scheduled:',
      error instanceof Error ? error.message : error,
    );
  }
}

export async function POST(request: NextRequest, { params }: Params) {
  return withAdmin(async (req, login) => {
    const { id } = await params;
    if (!UUID_RE.test(id)) return fail('BAD_ID', 'Некорректный id датасета', 400);

    const limit = await checkRateLimit(`datasets:retry:${login}`, RETRY_RATE_LIMIT);
    if (limit.limited) {
      const response = fail('RATE_LIMITED', 'Слишком часто: дождитесь текущего прогона', 429);
      response.headers.set('retry-after', String(limit.retryAfter));
      return response;
    }

    try {
      const source = await getRetrySource(id);
      if (!source) return fail('NOT_FOUND', 'Датасет не найден', 404);

      const inputText = source.urls.join('\n');
      const inputHash = createHash('sha256').update(inputText, 'utf8').digest('hex');

      const dataset = await createDataset({
        niche: source.niche,
        slug: source.slug,
        inputText,
        inputHash,
        totalUrls: source.urls.length,
        b2a: source.b2a,
        concurrency: source.concurrency,
        createdBy: login,
      });

      scheduleRun(dataset.id);

      void logAdminAction({
        actor: login,
        action: 'dataset_retry_started',
        entityType: 'dataset',
        entityId: dataset.id,
        details: { retryOf: id, urls: source.urls.length },
      });

      return json({ ok: true, dataset }, 202);
    } catch (error) {
      if (error instanceof DatasetStorageError) return storageResponse(error);
      console.error(
        '[api/admin/datasets/[id]/retry]',
        error instanceof Error ? error.message : error,
      );
      return fail('INTERNAL', 'Не удалось запустить повтор ошибок', 500);
    }
  })(request);
}
