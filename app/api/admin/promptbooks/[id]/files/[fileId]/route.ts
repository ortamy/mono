import { NextResponse, type NextRequest } from 'next/server';

import { logAdminAction } from '@/lib/admin/audit';
import { adminRequestLogin } from '@/lib/admin/auth';
import * as store from '@/lib/promptbooks/store';

/**
 * DELETE /api/admin/promptbooks/[id]/files/[fileId] — открепить документ (060).
 *
 * Файл принадлежит карточке, поэтому оба id обязательны: удаление только по
 * id файла позволило бы снести документ чужой карточки запросом с подменённым
 * путём. Ответ `{ ok: true }`; 404 — файла нет или он из другой карточки.
 *
 * Журнал хранит имя и длину, но не текст: документ может содержать данные
 * клиента.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const UNAUTHORIZED = 'Требуется вход в админку';
const NO_STORE = { 'cache-control': 'no-store' } as const;

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; fileId: string }> },
) {
  const actor = adminRequestLogin(request);
  if (!actor) {
    return NextResponse.json({ ok: false, error: UNAUTHORIZED }, { status: 401, headers: NO_STORE });
  }

  const { id, fileId } = await params;

  try {
    const deleted = await store.deletePromptbookFile(id, fileId);
    if (!deleted) {
      return NextResponse.json(
        { ok: false, error: 'Файл не найден' },
        { status: 404, headers: NO_STORE },
      );
    }

    await logAdminAction({
      actor,
      action: 'promptbook_file_delete',
      entityType: 'promptbook',
      entityId: id,
      details: { name: deleted.name, chars: deleted.chars },
    });

    return NextResponse.json({ ok: true }, { headers: NO_STORE });
  } catch (error) {
    console.warn(
      '[admin/promptbooks/:id/files/:fileId] delete failed:',
      error instanceof Error ? error.message.slice(0, 200) : error,
    );
    return NextResponse.json(
      { ok: false, error: 'Не удалось удалить файл' },
      { status: 500, headers: NO_STORE },
    );
  }
}
