import { NextResponse, type NextRequest } from 'next/server';
import { ZodError } from 'zod';

import { isAdminRequest } from '@/lib/admin/auth';
import * as store from '@/lib/promptbooks/store';
import { promptbookPatchSchema } from '@/lib/promptbooks/types';

/**
 * /api/admin/promptbooks/[id] — правка и удаление одного промпта.
 *
 * id приходит из пути, а не из тела: IDOR здесь не опасен (сессия уже
 * администраторская), но правило проекта — идентификатор сущности берётся из
 * адреса, а не из payload, которое клиент может переписать.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const UNAUTHORIZED = 'Требуется вход в админку';

type Params = { params: Promise<{ id: string }> };

export async function PATCH(request: NextRequest, { params }: Params) {
  if (!isAdminRequest(request)) {
    return NextResponse.json({ ok: false, error: UNAUTHORIZED }, { status: 401 });
  }

  const { id } = await params;
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ ok: false, error: 'Ожидается JSON' }, { status: 400 });
  }

  try {
    const patch = promptbookPatchSchema.parse(body);
    const promptbook = await store.updatePromptbook(id, patch);
    if (!promptbook) {
      return NextResponse.json({ ok: false, error: 'Промпт не найден' }, { status: 404 });
    }
    return NextResponse.json(
      { ok: true, promptbook },
      { headers: { 'cache-control': 'no-store' } },
    );
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json(
        { ok: false, error: 'Проверьте поля промпта', issues: error.issues },
        { status: 400 },
      );
    }
    if (error instanceof store.PromptbookConflictError) {
      return NextResponse.json({ ok: false, error: error.message }, { status: 409 });
    }
    console.warn(
      '[admin/promptbooks/:id] update failed:',
      error instanceof Error ? error.message : error,
    );
    return NextResponse.json({ ok: false, error: 'Не удалось сохранить промпт' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest, { params }: Params) {
  if (!isAdminRequest(request)) {
    return NextResponse.json({ ok: false, error: UNAUTHORIZED }, { status: 401 });
  }

  const { id } = await params;
  try {
    const deleted = await store.deletePromptbook(id);
    if (!deleted) {
      return NextResponse.json({ ok: false, error: 'Промпт не найден' }, { status: 404 });
    }
    return NextResponse.json(
      { ok: true },
      { headers: { 'cache-control': 'no-store' } },
    );
  } catch (error) {
    console.warn(
      '[admin/promptbooks/:id] delete failed:',
      error instanceof Error ? error.message : error,
    );
    return NextResponse.json({ ok: false, error: 'Не удалось удалить промпт' }, { status: 500 });
  }
}
