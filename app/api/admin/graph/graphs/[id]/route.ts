import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

import { logAdminAction } from '@/lib/admin/audit';
import { adminRequestLogin } from '@/lib/admin/auth';
import { compileGraph } from '@/lib/agents/graph/compile';
import { GRAPH_STATUSES, parseGraphDefinition } from '@/lib/agents/graph/schema';
import { getGraph, updateGraph } from '@/lib/agents/graph/store';

/**
 * GET /api/admin/graph/graphs/[id] — одно определение для редактора.
 * PUT /api/admin/graph/graphs/[id] — сохранить правку существующего графа.
 *
 * POST /graphs создаёт новый граф, поэтому сохранение редактора идёт сюда:
 * иначе каждая кнопка «Сохранить» плодила бы дубли. `expectedVersion` —
 * оптимистичная блокировка: две вкладки не перезапишут правки друг друга,
 * вторая получит 409. Форму проверяет `parseGraphDefinition`, семантику —
 * `compileGraph`; невалидный граф в базу не попадает.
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
    const graph = await getGraph(id);
    if (!graph) {
      return NextResponse.json({ ok: false, error: 'Граф не найден' }, { status: 404 });
    }
    return NextResponse.json({ ok: true, graph }, { headers: { 'cache-control': 'no-store' } });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Не удалось прочитать граф';
    console.error('[api/admin/graph/graphs/:id] read failed:', message.slice(0, 300));
    return NextResponse.json(
      { ok: false, error: `Граф недоступен: ${message.slice(0, 200)}` },
      { status: 500 },
    );
  }
}

const updateSchema = z
  .object({
    name: z.string().trim().min(1, 'Название графа обязательно').max(120),
    status: z.enum(GRAPH_STATUSES).optional(),
    definition: z.unknown(),
    expectedVersion: z.number().int().min(1, 'Версия графа обязательна'),
  })
  .strict();

export async function PUT(request: NextRequest, { params }: Params) {
  const actor = adminRequestLogin(request);
  if (!actor) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в админку' }, { status: 401 });
  }

  const { id } = await params;

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: 'Ожидается JSON' }, { status: 400 });
  }

  const parsed = updateSchema.safeParse(payload);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Проверьте форму графа' },
      { status: 400 },
    );
  }

  try {
    const definition = parseGraphDefinition(parsed.data.definition);
    const compiled = compileGraph(definition);
    if (!compiled.ok) {
      return NextResponse.json(
        {
          ok: false,
          error: `Граф невалиден: ${compiled.errors.join('; ')}`,
          errors: compiled.errors,
        },
        { status: 422 },
      );
    }

    const graph = await updateGraph(
      id,
      {
        name: parsed.data.name,
        status: parsed.data.status,
        definition,
      },
      parsed.data.expectedVersion,
    );

    if (!graph) {
      const existing = await getGraph(id);
      if (!existing) {
        return NextResponse.json({ ok: false, error: 'Граф не найден' }, { status: 404 });
      }
      return NextResponse.json(
        {
          ok: false,
          error: 'Граф изменён в другой вкладке. Перечитайте его и повторите сохранение.',
          currentVersion: existing.version,
        },
        { status: 409 },
      );
    }

    await logAdminAction({
      actor,
      action: 'graph.updated',
      entityType: 'graph',
      entityId: graph.id,
      details: {
        name: graph.name,
        version: graph.version,
        nodes: graph.definition.nodes.length,
        edges: graph.definition.edges.length,
      },
    });

    return NextResponse.json(
      { ok: true, graph, warnings: compiled.warnings },
      { headers: { 'cache-control': 'no-store' } },
    );
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { ok: false, error: error.issues[0]?.message ?? 'Неверное определение графа' },
        { status: 400 },
      );
    }
    const message = error instanceof Error ? error.message : 'Не удалось сохранить граф';
    console.error('[api/admin/graph/graphs/:id] update failed:', message.slice(0, 300));
    return NextResponse.json(
      { ok: false, error: `Сохранение не удалось: ${message.slice(0, 200)}` },
      { status: 500 },
    );
  }
}
