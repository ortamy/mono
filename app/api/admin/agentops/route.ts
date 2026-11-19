import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

import { withAdmin } from '@/lib/admin/guard';
import {
  AGENTOPS_ADMIN_WINDOWS,
  loadAgentOpsAdminOverview,
} from '@/lib/admin/agentops';
import { AgentOpsStoreError } from '@/lib/agentops/store';

/**
 * POST /api/admin/agentops — данные дашборда AgentOps для админки.
 *
 * Почему POST, а не GET: фильтры (период, проект) приходят телом, как у
 * `/api/admin/payments` и `/api/admin/x402-payments`. Заодно это исключает
 * случайное кэширование дорогого агрегата браузером/CDN.
 *
 * Окно ограничено закрытым списком: «за всё время» на сырых событиях — это
 * полный скан таблицы, а не метрика.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const NO_STORE = { 'cache-control': 'no-store' } as const;

const bodySchema = z.object({
  days: z.number().int().optional(),
  projectSlug: z.string().trim().max(63).optional(),
});

export const POST = withAdmin(async (request: NextRequest) => {
  let payload: unknown = {};
  try {
    payload = await request.json();
  } catch {
    payload = {};
  }

  const parsed = bodySchema.safeParse(payload ?? {});
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Проверьте фильтры' },
      { status: 400, headers: NO_STORE },
    );
  }

  const requested = parsed.data.days ?? 30;
  const days =
    (AGENTOPS_ADMIN_WINDOWS as readonly number[]).indexOf(requested) >= 0 ? requested : 30;

  try {
    const overview = await loadAgentOpsAdminOverview({
      days,
      projectSlug: parsed.data.projectSlug,
    });
    return NextResponse.json({ ok: true, overview }, { headers: NO_STORE });
  } catch (error) {
    if (error instanceof AgentOpsStoreError && error.code === 'MISSING_TABLE') {
      // Конкретное действие вместо «что-то сломалось»: применить миграцию.
      return NextResponse.json(
        { ok: false, error: error.message },
        { status: 503, headers: NO_STORE },
      );
    }
    console.error(
      '[api/admin/agentops]',
      error instanceof Error ? error.message.slice(0, 240) : error,
    );
    return NextResponse.json(
      { ok: false, error: 'Не удалось прочитать события AgentOps' },
      { status: 500, headers: NO_STORE },
    );
  }
});
