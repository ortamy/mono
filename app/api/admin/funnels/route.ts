import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

import { buildFunnelsReport, parseFunnelWindow } from '@/lib/admin/funnels';
import { withAdmin } from '@/lib/admin/guard';

/**
 * GET /api/admin/funnels?window=7|30|90 — снимок всех воронок.
 *
 * Ответ — только агрегаты: счётчики, деньги, коды здоровья и сигналов. Email,
 * телефоны и id сессий (кроме списка на отметку выполнения) не уходят — экран
 * не должен становиться выгрузкой базы лидов.
 *
 * `no-store` обязателен: цифры меняются от платежа к платежу, а кэш браузера
 * или CDN показал бы вчерашнюю воронку как сегодняшнюю.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAdmin(async (request: NextRequest) => {
  const windowDays = parseFunnelWindow(new URL(request.url).searchParams.get('window'));
  const report = await buildFunnelsReport({ windowDays });

  const response = NextResponse.json({ ok: true, report });
  response.headers.set('cache-control', 'no-store');
  return response;
});
