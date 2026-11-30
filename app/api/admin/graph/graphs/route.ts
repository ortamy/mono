import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

import { logAdminAction } from '@/lib/admin/audit';
import { adminRequestLogin } from '@/lib/admin/auth';
import { compileGraph } from '@/lib/agents/graph/compile';
import { DEMO_GRAPH_DEFINITION, DEMO_GRAPH_NAME } from '@/lib/agents/graph/demo';
import { parseGraphDefinition } from '@/lib/agents/graph/schema';
import { createGraph, listGraphs } from '@/lib/agents/graph/store';

/**
 * GET  /api/admin/graph/graphs — определения графов (свежие сверху).
 * POST /api/admin/graph/graphs — сохранить новое определение.
 *
 * GET на пустой базе сеет канонический демо-граф: без него вкладке нечего
 * рисовать, а «пустой экран» — плохой первый опыт. POST валидирует форму
 * (`parseGraphDefinition`) и семантику (`compileGraph`) до записи, поэтому
 * невалидный граф не попадёт в базу.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const actor = adminRequestLogin(request);
  if (!actor) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в админку' }, { status: 401 });
  }

  try {
    let graphs = await listGraphs(50);
    if (graphs.length === 0) {
      const demo = await createGraph({
        name: DEMO_GRAPH_NAME,
        status: 'live',
        definition: DEMO_GRAPH_DEFINITION,
      });
      graphs = [demo];
    }
    return NextResponse.json(
      { ok: true, graphs },
      { headers: { 'cache-control': 'no-store' } },
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Не удалось прочитать графы';
    console.error('[api/admin/graph/graphs] read failed:', message.slice(0, 300));
    return NextResponse.json(
      { ok: false, error: `Графы недоступны: ${message.slice(0, 200)}` },
      { status: 500 },
    );
  }
}

const createSchema = z.object({
  name: z.string().trim().min(1, 'Название графа обязательно').max(120),
  definition: z.unknown(),
});

export async function POST(request: NextRequest) {
  const actor = adminRequestLogin(request);
  if (!actor) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в админку' }, { status: 401 });
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: 'Ожидается JSON' }, { status: 400 });
  }

  const parsed = createSchema.safeParse(payload);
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
        { ok: false, error: `Граф невалиден: ${compiled.errors.join('; ')}`, errors: compiled.errors },
        { status: 422 },
      );
    }

    const graph = await createGraph({ name: parsed.data.name, definition });
    await logAdminAction({
      actor,
      action: 'graph.created',
      entityType: 'graph',
      entityId: graph.id,
      details: { name: graph.name, nodes: graph.definition.nodes.length },
    });

    return NextResponse.json({ ok: true, graph });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { ok: false, error: error.issues[0]?.message ?? 'Неверное определение графа' },
        { status: 400 },
      );
    }
    const message = error instanceof Error ? error.message : 'Не удалось сохранить граф';
    console.error('[api/admin/graph/graphs] create failed:', message.slice(0, 300));
    return NextResponse.json(
      { ok: false, error: `Сохранение не удалось: ${message.slice(0, 200)}` },
      { status: 500 },
    );
  }
}
