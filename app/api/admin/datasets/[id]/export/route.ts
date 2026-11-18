import type { NextRequest } from 'next/server';

import { logAdminAction } from '@/lib/admin/audit';
import { withAdmin } from '@/lib/admin/guard';
import { fail, storageResponse } from '@/lib/datasets/api';
import { datasetCsv } from '@/lib/datasets/csv';
import { datasetJson } from '@/lib/datasets/json';
import { DatasetStorageError, getDataset } from '@/lib/datasets/reports';
import { summarizeDataset } from '@/lib/datasets/summary';
import type { DatasetResult } from '@/lib/datasets/types';

/**
 * GET /api/admin/datasets/[id]/export?format=csv|json
 *
 * Файл собирается на лету из `dataset_sites` теми же функциями, что и CLI:
 * CSV получает BOM и CRLF, JSON — полный `meta`/`summary`/проверки для PDF.
 * На диске Fly ничего не остаётся, Supabase Storage не нужен.
 *
 * Экспорт разрешён только для завершённого прогона: у `running` нет `meta` и
 * итоговой сводки, а «пустой индекс» хуже честной 409.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ id: string }> };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function fileName(slug: string, format: 'csv' | 'json'): string {
  const safe = (slug || 'niche').replace(/[^a-z0-9-]+/gi, '-');
  return `dataset-${safe}.${format}`;
}

export async function GET(request: NextRequest, { params }: Params) {
  return withAdmin(async (req, login) => {
    const { id } = await params;
    if (!UUID_RE.test(id)) return fail('BAD_ID', 'Некорректный id датасета', 400);

    const url = new URL(req.url);
    const format = url.searchParams.get('format') === 'json' ? 'json' : 'csv';

    try {
      const detail = await getDataset(id);
      if (!detail) return fail('NOT_FOUND', 'Датасет не найден', 404);
      if (detail.status !== 'completed' || !detail.meta) {
        return fail('NOT_READY', 'Датасет ещё собирается: экспорт будет после завершения', 409);
      }

      const result: DatasetResult = {
        meta: detail.meta,
        summary: detail.summary ?? summarizeDataset(detail.sites),
        sites: detail.sites,
        skipped: [],
        warnings: [],
      };

      const body = format === 'csv' ? datasetCsv(result.sites) : datasetJson(result);
      const contentType =
        format === 'csv' ? 'text/csv; charset=utf-8' : 'application/json; charset=utf-8';

      void logAdminAction({
        actor: login,
        action: 'dataset_exported',
        entityType: 'dataset',
        entityId: detail.id,
        details: { format, niche: detail.niche },
      });

      return new Response(body, {
        status: 200,
        headers: {
          'content-type': contentType,
          'content-disposition': `attachment; filename="${fileName(detail.slug, format)}"`,
          'cache-control': 'no-store',
        },
      });
    } catch (error) {
      if (error instanceof DatasetStorageError) return storageResponse(error);
      console.error(
        '[api/admin/datasets/[id]/export]',
        error instanceof Error ? error.message : error,
      );
      return fail('INTERNAL', 'Не удалось собрать файл датасета', 500);
    }
  })(request);
}
