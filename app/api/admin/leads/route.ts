import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

import { isAdminRequest } from '@/lib/admin/auth';
import { listAccountsForAdmin } from '@/lib/accounts/server';
import { isDemoLead } from '@/lib/leads/demo';
import { listLeadsFiltered } from '@/lib/leads/server';
import type { AdminLeadRow } from '@/lib/admin/types';

/**
 * POST /api/admin/leads — реальные заявки из таблицы `leads`.
 *
 * До этого роута заявки в интерфейсе не показывались вовсе: вкладка «Лиды»
 * была парсером чужих сайтов, а сами заявки существовали в виде счётчика
 * «N за 24 часа» и сообщений в Telegram. Потерянную заявку обнаружить было
 * нечем — а заявка это деньги клиента.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const schema = z.object({
  status: z.enum(['new', 'contacted', 'booked', 'won', 'lost']).optional(),
  accountId: z.string().uuid().optional(),
  days: z.number().int().min(0).max(366).optional(),
  limit: z.number().int().min(1).max(2000).optional(),
});

export async function POST(request: NextRequest) {
  if (!isAdminRequest(request)) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в админку' }, { status: 401 });
  }

  let payload: unknown = {};
  try {
    payload = await request.json();
  } catch {
    payload = {};
  }

  const parsed = schema.safeParse(payload ?? {});
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Проверьте фильтры' },
      { status: 400 },
    );
  }

  try {
    const [leads, accounts] = await Promise.all([
      listLeadsFiltered(parsed.data),
      listAccountsForAdmin(),
    ]);
    const byId = new Map(accounts.map((account) => [account.id, account]));

    const rows: AdminLeadRow[] = leads.map((lead) => {
      const account = lead.accountId ? byId.get(lead.accountId) : undefined;
      return {
        id: lead.id,
        accountId: lead.accountId || null,
        accountName: account?.clinicName ?? lead.clientName ?? '',
        accountEmail: account?.email ?? '',
        name: lead.name,
        phone: lead.phone,
        service: lead.service ?? '',
        goal: lead.goal ?? '',
        visitDate: lead.visitDate ?? '',
        source: lead.source,
        isDemo: isDemoLead(lead),
        status: lead.status as AdminLeadRow['status'],
        notes: lead.notes ?? '',
        createdAt: lead.createdAt,
      };
    });

    const response = NextResponse.json({ ok: true, leads: rows });
    response.headers.set('cache-control', 'no-store');
    return response;
  } catch (error) {
    console.error('[api/admin/leads]', error instanceof Error ? error.message : error);
    return NextResponse.json({ ok: false, error: 'Не удалось прочитать заявки' }, { status: 500 });
  }
}
