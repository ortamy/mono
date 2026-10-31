import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

import { adminRequestLogin } from '@/lib/admin/auth';
import { logAdminAction } from '@/lib/admin/audit';
import { listAccountsForAdmin } from '@/lib/accounts/server';
import { isDemoLead } from '@/lib/leads/demo';
import { updateLead } from '@/lib/leads/server';
import { LeadError } from '@/lib/leads/errors';
import type { AdminLeadRow } from '@/lib/admin/types';

/**
 * POST /api/admin/leads/update — правка заявки (статус и заметка).
 *
 * Статус — то, что превращает список заявок в рабочий инструмент: без него
 * нельзя отличить «перезвонили и записали» от «ещё не трогали». Каждое
 * изменение пишется в audit log: если клиент спросит «кто потерял заявку»,
 * ответ должен быть.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const schema = z
  .object({
    id: z.string().uuid('Некорректный id заявки'),
    status: z.enum(['new', 'contacted', 'booked', 'won', 'lost']).optional(),
    notes: z.string().max(2000).optional(),
  })
  .refine((value) => value.status !== undefined || value.notes !== undefined, {
    message: 'Нечего сохранять',
  });

export async function POST(request: NextRequest) {
  const actor = adminRequestLogin(request);
  if (!actor) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в админку' }, { status: 401 });
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: 'Ожидается JSON' }, { status: 400 });
  }

  const parsed = schema.safeParse(payload);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Проверьте данные' },
      { status: 400 },
    );
  }

  const { id, status, notes } = parsed.data;

  try {
    const lead = await updateLead(id, { status, notes });

    await logAdminAction({
      actor,
      action: 'lead_updated',
      entityType: 'lead',
      entityId: id,
      details: {
        status: status ?? null,
        notesChanged: notes !== undefined,
      },
    });

    const accounts = await listAccountsForAdmin();
    const account = lead.accountId ? accounts.find((row) => row.id === lead.accountId) : undefined;

    const row: AdminLeadRow = {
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

    const response = NextResponse.json({ ok: true, lead: row });
    response.headers.set('cache-control', 'no-store');
    return response;
  } catch (error) {
    if (error instanceof LeadError) {
      return NextResponse.json({ ok: false, error: error.message }, { status: error.status });
    }
    console.error('[api/admin/leads/update]', error instanceof Error ? error.message : error);
    return NextResponse.json({ ok: false, error: 'Не удалось сохранить заявку' }, { status: 500 });
  }
}
