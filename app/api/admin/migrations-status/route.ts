import { NextResponse, type NextRequest } from 'next/server';

import { adminRequestLogin } from '@/lib/admin/auth';
import { getMigrationStatus } from '@/lib/agents/tools/migration-checker';

/**
 * GET /api/admin/migrations-status — состояние миграций для баннера на дашборде.
 *
 * Роут, а не server component: баннер живёт в клиентском AdminDashboard и
 * обновляется после деплоя без перезагрузки страницы. Проверка сессии здесь же,
 * как у остальных GET-роутов админки: fetch идёт мимо AdminGate.
 *
 * Ответ всегда 200 с `status.ok = false` внутри, если проверить не удалось:
 * это не ошибка сервера, а честное «не знаю», и UI показывает его отдельным
 * нейтральным состоянием. 401 остаётся 401 — кука истекла.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const actor = adminRequestLogin(request);
  if (!actor) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в админку' }, { status: 401 });
  }

  const status = await getMigrationStatus();
  return NextResponse.json(
    { ok: true, status },
    { headers: { 'cache-control': 'no-store' } },
  );
}
