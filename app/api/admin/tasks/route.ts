import { NextResponse, type NextRequest } from 'next/server';
import { ZodError } from 'zod';

import { isAdminRequest } from '@/lib/admin/auth';
import { computeNextRunAt } from '@/lib/agents/schedule';
import * as store from '@/lib/agents/store';
import { createTaskSchema, parseTaskConfig } from '@/lib/agents/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /api/admin/tasks — список задач и агентов для формы. */
export async function GET(request: NextRequest) {
  if (!isAdminRequest(request)) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в админку' }, { status: 401 });
  }
  try {
    const [tasks, agents] = await Promise.all([store.listTasks(), store.listAgents()]);
    return NextResponse.json({ ok: true, tasks, agents });
  } catch (error) {
    console.warn('[admin/tasks] list failed:', error instanceof Error ? error.message : error);
    return NextResponse.json({ ok: false, error: 'Не удалось прочитать задачи' }, { status: 500 });
  }
}

/** POST /api/admin/tasks — создать задачу. */
export async function POST(request: NextRequest) {
  if (!isAdminRequest(request)) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в админку' }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ ok: false, error: 'Ожидается JSON' }, { status: 400 });
  }

  try {
    const input = createTaskSchema.parse(body);
    const agent = await store.getAgent(input.agentId);
    if (!agent) {
      return NextResponse.json({ ok: false, error: 'Агент не найден' }, { status: 400 });
    }

    const config = parseTaskConfig(input.type, input.config);
    const task = await store.createTask({
      ...input,
      config,
      createdBy: 'admin',
    });
    const nextRunAt = computeNextRunAt(task.schedule, new Date());
    const saved = nextRunAt ? await store.updateTask(task.id, { nextRunAt }) : task;

    return NextResponse.json({ ok: true, task: saved ?? task }, { status: 201 });
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json(
        { ok: false, error: 'Проверьте поля задачи', issues: error.issues },
        { status: 400 },
      );
    }
    console.warn('[admin/tasks] create failed:', error instanceof Error ? error.message : error);
    return NextResponse.json({ ok: false, error: 'Не удалось создать задачу' }, { status: 500 });
  }
}
