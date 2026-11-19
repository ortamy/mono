import type { NextRequest } from 'next/server';

import { logAdminAction } from '@/lib/admin/audit';
import { withAdmin } from '@/lib/admin/guard';
import { fail, json, storageResponse } from '@/lib/datasets/api';
import { DatasetStorageError, cancelDataset } from '@/lib/datasets/reports';

/**
 * POST /api/admin/datasets/[id]/cancel — остановить активный прогон.
 *
 * Статус становится `failed` с `error_code = canceled`: отдельное значение
 * статуса потребовало бы миграции ради одного UI-состояния. Воркер в это время
 * видит, что прогресс больше не обновляется, и выходит, не затирая собранные
 * строки. Уже завершённый датасет отменить нельзя — 409.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ id: string }> };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request: NextRequest, { params }: Params) {
  return withAdmin(async (req, login) => {
    const { id } = await params;
    if (!UUID_RE.test(id)) return fail('BAD_ID', 'Некорректный id датасета', 400);

    try {
      const dataset = await cancelDataset(id);
      if (!dataset) {
        return fail('NOT_ACTIVE', 'Датасет уже завершён или отменён', 409);
      }

      void logAdminAction({
        actor: login,
        action: 'dataset_canceled',
        entityType: 'dataset',
        entityId: id,
      });

      return json({ ok: true, dataset });
    } catch (error) {
      if (error instanceof DatasetStorageError) return storageResponse(error);
      console.error(
        '[api/admin/datasets/[id]/cancel]',
        error instanceof Error ? error.message : error,
      );
      return fail('INTERNAL', 'Не удалось отменить прогон', 500);
    }
  })(request);
}
