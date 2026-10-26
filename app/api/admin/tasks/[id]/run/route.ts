import { NextResponse, type NextRequest } from 'next/server';

import { isAdminRequest } from '@/lib/admin/auth';
import { runTask, TaskRunError } from '@/lib/agents/runner';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 120;

type Params = { params: Promise<{ id: string }> };

/** POST /api/admin/tasks/[id]/run — ручной запуск задачи. */
export async function POST(request: NextRequest, { params }: Params) {
  if (!isAdminRequest(request)) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в админку' }, { status: 401 });
  }

  const { id } = await params;
  try {
    const run = await runTask(id, 'manual');
    return NextResponse.json({ ok: true, run });
  } catch (error) {
    if (error instanceof TaskRunError) {
      const status = error.code === 'not_found' ? 404 : error.code === 'already_running' ? 409 : 400;
      return NextResponse.json({ ok: false, error: error.message }, { status });
    }
    console.warn('[admin/tasks/:id/run] failed:', error instanceof Error ? error.message : error);
    return NextResponse.json({ ok: false, error: 'Не удалось запустить задачу' }, { status: 500 });
  }
}
