import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

import { adminRequestLogin } from '@/lib/admin/auth';
import { getOrchestratorSession } from '@/lib/agents/store';

/**
 * GET /api/admin/agents/orchestrate/status?sessionId=... — прогресс исполнения.
 *
 * После асинхронного одобрения модалка оркестратора опрашивает этот роут раз в
 * две секунды, пока `status === 'executing'`. Ответ намеренно узкий: только
 * статус, прогресс и уже готовые отчёты. План и прогноз клиент получил при
 * планировании, а тянуть их снова каждые 2 секунды незачем.
 *
 * `currentStep` — число ЗАВЕРШЁННЫХ шагов (0 = первый агент ещё думает). UI
 * рисует прогресс-бар «шаг currentStep+1 из totalSteps» и карточки: шаги с
 * индексом < currentStep имеют результат, ровно currentStep — выполняется.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const querySchema = z.object({
  sessionId: z.string().uuid('Некорректный id сессии'),
});

export async function GET(request: NextRequest) {
  const actor = adminRequestLogin(request);
  if (!actor) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в админку' }, { status: 401 });
  }

  const parsed = querySchema.safeParse({
    sessionId: request.nextUrl.searchParams.get('sessionId') ?? '',
  });
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Проверьте sessionId' },
      { status: 400 },
    );
  }

  try {
    const session = await getOrchestratorSession(parsed.data.sessionId);
    if (!session) {
      return NextResponse.json({ ok: false, error: 'Сессия оркестратора не найдена' }, { status: 404 });
    }

    return NextResponse.json(
      {
        ok: true,
        status: session.status,
        currentStep: session.currentStep,
        totalSteps: session.plan.steps.length,
        results: session.results,
      },
      {
        // Прогресс нельзя кэшировать: прокси и браузер не должны показывать
        // вчерашнюю карточку «думает».
        headers: { 'cache-control': 'no-store' },
      },
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Не удалось прочитать статус';
    console.error('[api/admin/agents/orchestrate/status]', message.slice(0, 300));
    return NextResponse.json(
      { ok: false, error: `Статус недоступен: ${message.slice(0, 200)}` },
      { status: 500 },
    );
  }
}
