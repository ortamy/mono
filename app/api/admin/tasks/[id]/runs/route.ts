import { NextResponse, type NextRequest } from 'next/server';

import { isAdminRequest } from '@/lib/admin/auth';
import * as store from '@/lib/agents/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ id: string }> };

/** GET /api/admin/tasks/[id]/runs — история выполнений задачи. */
export async function GET(request: NextRequest, { params }: Params) {
  if (!isAdminRequest(request)) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в админку' }, { status: 401 });
  }

  const { id } = await params;
  const limitParam = Number(request.nextUrl.searchParams.get('limit') || '20');
  const limit = Number.isFinite(limitParam) ? limitParam : 20;

  try {
    const runs = await store.listRuns({ taskId: id, limit });
    return NextResponse.json({ ok: true, runs });
  } catch (error) {
    console.warn('[admin/tasks/:id/runs] read failed:', error instanceof Error ? error.message : error);
    return NextResponse.json({ ok: false, error: 'Не удалось прочитать историю' }, { status: 500 });
  }
}
