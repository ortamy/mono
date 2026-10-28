import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

import { isAdminRequest } from '@/lib/admin/auth';
import { listAccountsForAdmin, listRecentChatLogs } from '@/lib/accounts/server';
import type { AdminDialogRow } from '@/lib/admin/types';

/**
 * POST /api/admin/dialogs — список последних диалогов.
 *
 * Источник — `account_chat_logs` (self-serve аккаунты). У пилотных клиентов
 * журнала в базе нет: там ветка пилота пишет только в консоль, поэтому экран
 * честно покажет пустоту — это ограничение продукта, а не баг админки.
 *
 * Диалог = пара `client_id + dialog_id`. Сворачиваем строки в памяти: паттерн
 * «последние N строк, сгруппировать» для десяти клиентов дешевле и понятнее,
 * чем агрегатный SQL, а PostgREST всё равно не умеет group by.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const schema = z.object({
  limit: z.number().int().min(1).max(300).optional(),
  accountId: z.string().uuid().optional(),
});

/** Сколько строк журнала разбираем, чтобы собрать список диалогов. */
const LOG_SCAN_LIMIT = 1200;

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

  const limit = parsed.data.limit ?? 100;

  try {
    const [logs, accounts] = await Promise.all([
      listRecentChatLogs(LOG_SCAN_LIMIT),
      listAccountsForAdmin(),
    ]);
    const byId = new Map(accounts.map((account) => [account.id, account]));

    type Accumulator = {
      dialogId: string;
      accountId: string;
      startedAt: string;
      lastAt: string;
      messageCount: number;
      lastMessage: string;
      lastRole: 'user' | 'assistant';
    };

    const dialogs = new Map<string, Accumulator>();

    for (const entry of logs) {
      if (parsed.data.accountId && entry.clientId !== parsed.data.accountId) continue;

      const key = `${entry.clientId}\u0000${entry.dialogId}`;
      const existing = dialogs.get(key);

      if (!existing) {
        dialogs.set(key, {
          dialogId: entry.dialogId,
          accountId: entry.clientId,
          startedAt: entry.createdAt,
          lastAt: entry.createdAt,
          messageCount: 1,
          lastMessage: entry.message,
          lastRole: entry.role,
        });
        continue;
      }

      existing.messageCount += 1;
      if (entry.createdAt < existing.startedAt) existing.startedAt = entry.createdAt;
      // Журнал читается по убыванию даты, поэтому первая встреченная строка
      // диалога — самая свежая. Условие ниже страхует файловый стор.
      if (entry.createdAt > existing.lastAt) {
        existing.lastAt = entry.createdAt;
        existing.lastMessage = entry.message;
        existing.lastRole = entry.role;
      }
    }

    const rows: AdminDialogRow[] = Array.from(dialogs.values())
      .map((dialog) => {
        const account = byId.get(dialog.accountId);
        return {
          dialogId: dialog.dialogId,
          accountId: dialog.accountId,
          accountEmail: account?.email ?? '',
          accountName: account?.clinicName ?? '',
          startedAt: dialog.startedAt,
          lastAt: dialog.lastAt,
          messageCount: dialog.messageCount,
          lastMessage: dialog.lastMessage,
          lastRole: dialog.lastRole,
        };
      })
      .sort((left, right) => right.lastAt.localeCompare(left.lastAt))
      .slice(0, limit);

    const response = NextResponse.json({ ok: true, dialogs: rows });
    response.headers.set('cache-control', 'no-store');
    return response;
  } catch (error) {
    console.error('[api/admin/dialogs]', error instanceof Error ? error.message : error);
    return NextResponse.json({ ok: false, error: 'Не удалось прочитать диалоги' }, { status: 500 });
  }
}
