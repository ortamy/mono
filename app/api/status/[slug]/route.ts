import { NextResponse } from 'next/server';

import { loadAgentOpsStatus } from '@/lib/status/agentops-status';

/**
 * GET /api/status/[slug] — публичный DTO страницы статуса.
 *
 * Только агрегаты: компоненты, uptime, серия по дням, инциденты. Ни кошельков,
 * ни транзакций, ни внутренних id — это проверяется тестом.
 *
 * Кеш короткий: страницу можно показывать пользователям, но данные должны
 * обновляться быстрее, чем раз в ночь. `stale-while-revalidate` не даёт CDN
 * ждать БД на каждом запросе.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;
  const status = await loadAgentOpsStatus(slug);

  if (!status) {
    return NextResponse.json(
      { ok: false, error: 'Status page not found' },
      { status: 404, headers: { 'cache-control': 'no-store' } },
    );
  }

  return NextResponse.json(status, {
    status: 200,
    headers: {
      'cache-control': 'public, s-maxage=30, stale-while-revalidate=300',
    },
  });
}
