import { NextResponse, type NextRequest } from 'next/server';

import { adminRequestLogin } from '@/lib/admin/auth';
import { getGraphRun } from '@/lib/agents/graph/store';

/**
 * GET /api/admin/graph/runs/[id] — снимок прогона для polling.
 *
 * После `/approve` или `/resume` исполнение идёт фоном, поэтому UI (и тесты)
 * читают состояние отсюда: статус, текущий узел, `pendingInterrupt`, ошибка и
 * накопленное состояние графа. Кэшировать нельзя — иначе клиент увидит
 * вчерашний «running».
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, { params }: Params) {
  const actor = adminRequestLogin(request);
  if (!actor) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в админку' }, { status: 401 });
  }

  const { id } = await params;

  try {
    const run = await getGraphRun(id);
    if (!run) {
      return NextResponse.json({ ok: false, error: 'Прогон графа не найден' }, { status: 404 });
    }
    return NextResponse.json(
      { ok: true, run },
      { headers: { 'cache-control': 'no-store' } },
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Не удалось прочитать прогон';
    console.error('[api/admin/graph/runs/:id] read failed:', message.slice(0, 300));
    return NextResponse.json(
      { ok: false, error: `Снимок недоступен: ${message.slice(0, 200)}` },
      { status: 500 },
    );
  }
}
