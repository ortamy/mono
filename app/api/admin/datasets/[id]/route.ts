import type { NextRequest } from 'next/server';
import { z } from 'zod';

import { logAdminAction } from '@/lib/admin/audit';
import { withAdmin } from '@/lib/admin/guard';
import { fail, json, readJsonBody, storageResponse } from '@/lib/datasets/api';
import {
  DatasetStorageError,
  deleteDataset,
  getDataset,
  renameDataset,
} from '@/lib/datasets/reports';

/**
 * GET    /api/admin/datasets/[id] — детальная страница.
 * PATCH  /api/admin/datasets/[id] — переименовать нишу (слаг и файл не меняются).
 * DELETE /api/admin/datasets/[id] — удалить датасет и его строки; активный нельзя.
 *
 * Страница сама Supabase не читает: миграция может быть ещё не применена, и
 * честный 503 из этого роута покажет баннер, а не белый экран.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ id: string }> };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const renameSchema = z.object({
  niche: z.string().trim().min(1, 'Ниша не может быть пустой').max(80, 'Ниша слишком длинная'),
});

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

export async function PATCH(request: NextRequest, { params }: Params) {
  return withAdmin(async (req, login) => {
    const { id } = await params;
    if (!UUID_RE.test(id)) return fail('BAD_ID', 'Некорректный id датасета', 400);

    const body = await readJsonBody(req);
    if (!body.ok) return body.response;

    const parsed = renameSchema.safeParse(body.value);
    if (!parsed.success) {
      return fail(
        'INVALID_INPUT',
        parsed.error.issues[0]?.message ?? 'Некорректное название',
        400,
      );
    }

    try {
      const dataset = await renameDataset(id, parsed.data.niche);
      if (!dataset) return fail('NOT_FOUND', 'Датасет не найден', 404);

      void logAdminAction({
        actor: login,
        action: 'dataset_renamed',
        entityType: 'dataset',
        entityId: id,
        details: { niche: dataset.niche },
      });

      return json({ ok: true, dataset });
    } catch (error) {
      if (error instanceof DatasetStorageError) return storageResponse(error);
      console.error(
        '[api/admin/datasets/[id]] rename:',
        error instanceof Error ? error.message : error,
      );
      return fail('INTERNAL', 'Не удалось переименовать датасет', 500);
    }
  })(request);
}

export async function DELETE(request: NextRequest, { params }: Params) {
  return withAdmin(async (req, login) => {
    const { id } = await params;
    if (!UUID_RE.test(id)) return fail('BAD_ID', 'Некорректный id датасета', 400);

    try {
      const deleted = await deleteDataset(id);
      if (!deleted) return fail('NOT_FOUND', 'Датасет не найден', 404);

      void logAdminAction({
        actor: login,
        action: 'dataset_deleted',
        entityType: 'dataset',
        entityId: id,
      });

      return json({ ok: true });
    } catch (error) {
      if (error instanceof DatasetStorageError) return storageResponse(error);
      console.error(
        '[api/admin/datasets/[id]] delete:',
        error instanceof Error ? error.message : error,
      );
      return fail('INTERNAL', 'Не удалось удалить датасет', 500);
    }
  })(request);
}
