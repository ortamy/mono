import { NextResponse } from 'next/server';

import { accountByToken } from '@/lib/accounts/server';
import { listLeadsFiltered } from '@/lib/leads/server';

/**
 * GET /api/account/leads — заявки текущего клиента (P0-03, первая часть).
 *
 * Панель «Лиды» до этого рендерила мок Dental House. Источник — та же
 * `landing_leads`, что теперь читает админка; фильтр по `account_id` не даёт
 * увидеть чужие заявки.
 *
 * Персональные данные отдаём только владельцу аккаунта по Bearer-токену:
 * публичного доступа к списку нет.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function tokenFrom(request: Request): string | null {
  const header = request.headers.get('authorization') || '';
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match ? match[1].trim() : null;
}

export async function GET(request: Request) {
  const account = await accountByToken(tokenFrom(request));
  if (!account) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в кабинет' }, { status: 401 });
  }

  const leads = await listLeadsFiltered({ accountId: account.id, limit: 200 });
  return NextResponse.json(
    {
      ok: true,
      leads: leads.map((lead) => ({
        id: lead.id,
        name: lead.name,
        phone: lead.phone,
        goal: lead.goal,
        source: lead.source,
        status: lead.status,
        createdAt: lead.createdAt,
      })),
    },
    { headers: { 'cache-control': 'no-store' } },
  );
}
