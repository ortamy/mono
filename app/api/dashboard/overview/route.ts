import { NextResponse } from 'next/server';

import { accountByToken } from '@/lib/accounts/server';
import { accountTokenFromRequest } from '@/lib/accounts/request-session';
import { buildDashboardOverview } from '@/lib/dashboard-metrics';

/**
 * GET /api/dashboard/overview — сводка кабинета за 30 дней.
 *
 * Источник — только свой аккаунт: id берётся из сессии, а не из запроса.
 * Отдаёт диалоги, заявки, записи, спасённые диалоги, качество ответов,
 * очередь одобрений и агентов. Числа считает `lib/dashboard-metrics.ts`,
 * поэтому SMB-обзор, Mid-обзор и «Результаты» показывают одно и то же.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const account = await accountByToken(await accountTokenFromRequest(request));
  if (!account) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в кабинет' }, { status: 401 });
  }

  try {
    const overview = await buildDashboardOverview(account.id);
    const response = NextResponse.json({ ok: true, overview });
    response.headers.set('cache-control', 'no-store');
    return response;
  } catch (error) {
    console.warn(
      '[api/dashboard/overview] failed:',
      error instanceof Error ? error.message.slice(0, 200) : error,
    );
    return NextResponse.json({ ok: false, error: 'Не удалось собрать сводку' }, { status: 500 });
  }
}
