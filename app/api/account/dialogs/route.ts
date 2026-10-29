import { NextResponse } from 'next/server';

import { accountByToken, logsFor } from '@/lib/accounts/server';

/**
 * GET /api/account/dialogs — диалоги текущего клиента (P0-03, первая часть).
 *
 * До этого панель «Диалоги» показывала моки Dental House: у заявок и переписки
 * не было серверного источника. Теперь источник — `account_chat_logs`
 * собственного аккаунта, сгруппированный по `dialogId`: одна сессия посетителя
 * = один диалог, как и в счётчике лимита.
 *
 * Отдаём только сводку (последняя реплика, число сообщений, время), а не весь
 * журнал: список лёгкий, полная переписка — отдельным запросом.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function tokenFrom(request: Request): string | null {
  const header = request.headers.get('authorization') || '';
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match ? match[1].trim() : null;
}

interface DialogDto {
  id: string;
  messages: number;
  lastMessage: string;
  lastRole: 'user' | 'assistant';
  lastAt: string;
  firstAt: string;
}

function groupByDialog(logs: Awaited<ReturnType<typeof logsFor>>): DialogDto[] {
  const dialogs = new Map<string, DialogDto>();

  for (const entry of logs) {
    const current = dialogs.get(entry.dialogId);
    if (!current) {
      dialogs.set(entry.dialogId, {
        id: entry.dialogId,
        messages: 1,
        lastMessage: entry.message,
        lastRole: entry.role,
        lastAt: entry.createdAt,
        firstAt: entry.createdAt,
      });
      continue;
    }

    current.messages += 1;
    if (entry.createdAt >= current.lastAt) {
      current.lastMessage = entry.message;
      current.lastRole = entry.role;
      current.lastAt = entry.createdAt;
    }
    if (entry.createdAt < current.firstAt) current.firstAt = entry.createdAt;
  }

  return Array.from(dialogs.values())
    .sort((left, right) => right.lastAt.localeCompare(left.lastAt))
    .slice(0, 100);
}

export async function GET(request: Request) {
  const account = await accountByToken(tokenFrom(request));
  if (!account) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в кабинет' }, { status: 401 });
  }

  const logs = await logsFor(account.id, 500);
  return NextResponse.json(
    { ok: true, dialogs: groupByDialog(logs), total: new Set(logs.map((entry) => entry.dialogId)).size },
    { headers: { 'cache-control': 'no-store' } },
  );
}
