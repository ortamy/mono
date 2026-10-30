import { NextResponse, type NextRequest } from 'next/server';

import { logAdminAction } from '@/lib/admin/audit';
import { adminRequestLogin } from '@/lib/admin/auth';
import { seedDemoData } from '@/lib/agents/demo-seed';

/**
 * POST /api/admin/agents/seed-demo — заполнить админку демо-данными.
 *
 * Зачем роут, а не только скрипт: кнопку «Заполнить демо-данными» в журнале
 * аудита должен уметь нажать человек, у которого есть доступ к админке, но
 * нет терминала. Поэтому операция доступна из UI.
 *
 * Почему это не открыто в проде по умолчанию: демо-строки попадают в реальные
 * `agent_runs` и `landing_leads`. Включается только в dev-сборке или явным
 * `NEXT_PUBLIC_DEMO_SEED=1` — тогда владелец осознанно показывает витрину
 * клиенту на задеплоенном инстансе.
 *
 * Роут админский: без сессии 401, попытка записи логируется в admin_actions.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

function demoSeedEnabled(): boolean {
  return process.env.NODE_ENV !== 'production' || process.env.NEXT_PUBLIC_DEMO_SEED === '1';
}

export async function POST(request: NextRequest) {
  const actor = adminRequestLogin(request);
  if (!actor) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в админку' }, { status: 401 });
  }

  if (!demoSeedEnabled()) {
    return NextResponse.json(
      {
        ok: false,
        disabled: true,
        error: 'Демо-данные отключены: задайте NEXT_PUBLIC_DEMO_SEED=1, чтобы включить.',
      },
      { status: 403 },
    );
  }

  try {
    const result = await seedDemoData();

    await logAdminAction({
      actor,
      action: 'demo.seed',
      entityType: 'demo',
      details: {
        agentRuns: result.agentRuns,
        leads: result.leads,
      },
    });

    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Не удалось добавить демо-данные';
    console.error('[api/admin/agents/seed-demo]', message.slice(0, 300));
    return NextResponse.json(
      { ok: false, error: `Демо-данные не добавлены: ${message.slice(0, 200)}` },
      { status: 500 },
    );
  }
}
