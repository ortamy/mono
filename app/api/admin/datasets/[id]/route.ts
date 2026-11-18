import type { NextRequest } from 'next/server';

import { withAdmin } from '@/lib/admin/guard';
import { fail, json, storageResponse } from '@/lib/datasets/api';
import { DatasetStorageError, getDataset } from '@/lib/datasets/reports';

/**
 * GET /api/admin/datasets/[id] — детальная страница: индекс + строки сайтов.
 *
 * Страница сама Supabase не читает: миграция может быть ещё не применена, и
 * честный 503 из этого роута покажет баннер, а не белый экран.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ id: string }> };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: NextRequest, { params }: Params) {
  return withAdmin(async () => {
    const { id } = await params;
    if (!UUID_RE.test(id)) return fail('BAD_ID', 'Некорректный id датасета', 400);

    try {
      const dataset = await getDataset(id);
      if (!dataset) return fail('NOT_FOUND', 'Датасет не найден', 404);
      return json({ ok: true, dataset });
    } catch (error) {
      if (error instanceof DatasetStorageError) return storageResponse(error);
      console.error(
        '[api/admin/datasets/[id]]',
        error instanceof Error ? error.message : error,
      );
      return fail('INTERNAL', 'Не удалось загрузить датасет', 500);
    }
  })(request);
}
