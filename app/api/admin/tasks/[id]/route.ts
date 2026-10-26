import { NextResponse, type NextRequest } from 'next/server';
import { ZodError } from 'zod';

import { isAdminRequest } from '@/lib/admin/auth';
import { computeNextRunAt } from '@/lib/agents/schedule';
import * as store from '@/lib/agents/store';
import { parseTaskConfig, updateTaskSchema } from '@/lib/agents/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ id: string }> };

/** PATCH /api/admin/tasks/[id] — изменить задачу или включить/выключить. */
export async function PATCH(request: NextRequest, { params }: Params) {
  if (!isAdminRequest(request)) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в админку' }, { status: 401 });
  }

  const { id } = await params;
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ ok: false, error: 'Ожидается JSON' }, { status: 400 });
  }

  try {
    const patch = updateTaskSchema.parse(body);
    const current = await store.getTask(id);
    if (!current) {
      return NextResponse.json({ ok: false, error: 'Задача не найдена' }, { status: 404 });
    }

    if (patch.agentId) {
      const agent = await store.getAgent(patch.agentId);
      if (!agent) return NextResponse.json({ ok: false, error: 'Агент не найден' }, { status: 400 });
    }

    const nextType = patch.type ?? current.type;
    const nextConfig =
      patch.type !== undefined || patch.config !== undefined
        ? parseTaskConfig(nextType, patch.config ?? current.config)
        : current.config;

    const scheduleChanged = patch.schedule !== undefined && patch.schedule !== current.schedule;
    const nextRunAt = scheduleChanged
      ? computeNextRunAt(patch.schedule as typeof current.schedule, new Date())
      : undefined;

    const updated = await store.updateTask(id, {
      ...patch,
      config: nextConfig,
      ...(nextRunAt !== undefined ? { nextRunAt } : {}),
    });

    return NextResponse.json({ ok: true, task: updated });
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json(
        { ok: false, error: 'Проверьте поля задачи', issues: error.issues },
        { status: 400 },
      );
    }
    console.warn('[admin/tasks/:id] update failed:', error instanceof Error ? error.message : error);
    return NextResponse.json({ ok: false, error: 'Не удалось обновить задачу' }, { status: 500 });
  }
}

/** DELETE /api/admin/tasks/[id] — удалить задачу и её историю. */
export async function DELETE(request: NextRequest, { params }: Params) {
  if (!isAdminRequest(request)) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в админку' }, { status: 401 });
  }

  const { id } = await params;
  try {
    const removed = await store.deleteTask(id);
    if (!removed) {
      return NextResponse.json({ ok: false, error: 'Задача не найдена' }, { status: 404 });
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.warn('[admin/tasks/:id] delete failed:', error instanceof Error ? error.message : error);
    return NextResponse.json({ ok: false, error: 'Не удалось удалить задачу' }, { status: 500 });
  }
}
