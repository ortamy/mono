import { NextResponse, type NextRequest } from 'next/server';

import { adminRequestLogin } from '@/lib/admin/auth';
import { listProspects } from '@/lib/outreach/prospects';
import { isProspectStatus, type ProspectStatus } from '@/lib/outreach/types';

/**
 * GET /api/admin/outreach/prospects — база проспектов для «Лид-менеджера».
 *
 * Фильтры серверные и намеренно небогатые: статус, кампания, лимит. Поиск по
 * имени/сайту/телефону делает панель по уже загруженным строкам — отдельный
 * `ilike`-запрос на каждое нажатие клавиши стоил бы round-trip и усложнил бы
 * экранирование PostgREST. Потолок 500 строк тот же, что у стора.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const NO_STORE = { 'cache-control': 'no-store' } as const;

export async function GET(request: NextRequest) {
  if (!adminRequestLogin(request)) {
    return NextResponse.json(
      { ok: false, error: 'Требуется вход в админку' },
      { status: 401, headers: NO_STORE },
    );
  }

  const search = request.nextUrl.searchParams;
  const statusRaw = search.get('status')?.trim() ?? '';
  if (statusRaw && !isProspectStatus(statusRaw)) {
    return NextResponse.json(
      { ok: false, error: 'Неизвестный статус проспекта' },
      { status: 400, headers: NO_STORE },
    );
  }

  const campaign = (search.get('campaign') ?? '').trim().slice(0, 80);
  const limitRaw = Number.parseInt(search.get('limit') ?? '', 10);
  const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(limitRaw, 1), 500) : 500;

  const status = statusRaw && isProspectStatus(statusRaw) ? (statusRaw as ProspectStatus) : undefined;

  try {
    const prospects = await listProspects({
      limit,
      ...(status ? { status } : {}),
      ...(campaign ? { campaign } : {}),
    });
    return NextResponse.json({ ok: true, prospects }, { headers: NO_STORE });
  } catch (error) {
    console.warn(
      '[admin/outreach/prospects] read failed:',
      error instanceof Error ? error.message.slice(0, 200) : error,
    );
    return NextResponse.json(
      { ok: false, error: 'Не удалось прочитать проспекты' },
      { status: 500, headers: NO_STORE },
    );
  }
}
