import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

import { isAdminRequest } from '@/lib/admin/auth';
import { logsFor } from '@/lib/accounts/server';
import type { AdminChatMessage } from '@/lib/admin/types';

/**
 * POST /api/admin/dialogs/thread — расшифровка одного диалога.
 *
 * `logsFor` отдаёт хвост журнала клиента (до 500 последних строк) по
 * возрастанию времени — из него и собирается разговор. Отдельный роут, а не
 * фильтр на клиенте: держать все сообщения всех диалогов в браузере админки
 * незачем, и это ровно тот случай, когда «просто отфильтруй в памяти» кончается
 * мегабайтами JSON.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const schema = z.object({
  accountId: z.string().uuid('Некорректный id аккаунта'),
  dialogId: z.string().min(1, 'Некорректный диалог').max(200),
});

export async function POST(request: NextRequest) {
  if (!isAdminRequest(request)) {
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

  try {
    const entries = await logsFor(parsed.data.accountId, 500);
    const messages: AdminChatMessage[] = entries
      .filter((entry) => entry.dialogId === parsed.data.dialogId)
      .map((entry) => ({
        id: entry.id,
        role: entry.role,
        message: entry.message,
        createdAt: entry.createdAt,
      }));

    const response = NextResponse.json({ ok: true, messages });
    response.headers.set('cache-control', 'no-store');
    return response;
  } catch (error) {
    console.error('[api/admin/dialogs/thread]', error instanceof Error ? error.message : error);
    return NextResponse.json({ ok: false, error: 'Не удалось прочитать диалог' }, { status: 500 });
  }
}
