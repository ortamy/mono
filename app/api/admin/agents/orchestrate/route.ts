import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

import { logAdminAction } from '@/lib/admin/audit';
import { adminRequestLogin } from '@/lib/admin/auth';
import {
  ORCHESTRATOR_ERROR_STATUS,
  OrchestratorError,
  runOrchestrator,
} from '@/lib/agents/orchestrator';

/**
 * POST /api/admin/agents/orchestrate — Meta-Orchestrator: план + прогноз.
 *
 * Роут намеренно НЕ исполняет план: он только строит `plan` и `forecast`.
 * Сессия всегда сохраняется как `awaiting_approval`, `executed = false`,
 * `results = []`; запуск агентов возможен лишь через `/orchestrate/approve`
 * после явного решения человека. Автоматического исполнения «безопасных»
 * планов больше нет — это продуктовое обещание, а не настройка.
 *
 * Синхронный, как и `/agents/run`: один вызов может занять до нескольких минут
 * (два вызова модели), поэтому `maxDuration` поднят.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

const schema = z.object({
  goal: z
    .string()
    .trim()
    .min(3, 'Опишите цель хотя бы тремя символами')
    .max(1000, 'Цель слишком длинная'),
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

  const parsed = schema.safeParse(payload);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Проверьте формулировку цели' },
      { status: 400 },
    );
  }

  try {
    const result = await runOrchestrator(parsed.data.goal);

    await logAdminAction({
      actor,
      // План всегда останавливается на гейте, поэтому и действие всегда одно:
      // исполнение пишется отдельной записью в `/orchestrate/approve`.
      action: 'orchestrator.awaiting_approval',
      entityType: 'orchestrator_session',
      entityId: result.session.id,
      details: {
        goal: result.session.goal,
        status: result.session.status,
        impact: result.session.forecast.impact,
        steps: result.session.plan.steps.length,
        executed: result.executed,
        succeeded: result.results.filter((step) => step.status === 'success').length,
      },
    });

    return NextResponse.json({
      ok: true,
      // Дублируем plan/forecast на верхнем уровне: контракт роута обещает
      // «goal → plan + forecast», и клиенту не нужно помнить про вложенность.
      plan: result.session.plan,
      forecast: result.session.forecast,
      ...result,
    });
  } catch (error) {
    if (error instanceof OrchestratorError) {
      return NextResponse.json(
        { ok: false, error: error.message },
        { status: ORCHESTRATOR_ERROR_STATUS[error.code] },
      );
    }

    const message = error instanceof Error ? error.message : 'Не удалось построить план';
    console.error('[api/admin/agents/orchestrate]', message.slice(0, 300));
    return NextResponse.json(
      { ok: false, error: `Оркестратор не справился: ${message.slice(0, 200)}` },
      { status: 500 },
    );
  }
}
