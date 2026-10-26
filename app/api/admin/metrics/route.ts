import { NextResponse, type NextRequest } from 'next/server';

import { isAdminRequest } from '@/lib/admin/auth';
import { buildAdminMetrics } from '@/lib/admin/metrics';

/**
 * POST /api/admin/metrics — агрегированный срез внутренней аналитики.
 *
 * Один защищённый запрос вместо N запросов из браузера: MRR, конверсия,
 * диалоги, HITL, фолбэки LLM, парсер и события виджета. Supabase читается
 * service_role-ключом только на сервере; ни один ключ в ответ не попадает.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  if (!isAdminRequest(request)) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в админку' }, { status: 401 });
  }

  const response = NextResponse.json({ ok: true, metrics: await buildAdminMetrics() });
  response.headers.set('cache-control', 'no-store');
  return response;
}
