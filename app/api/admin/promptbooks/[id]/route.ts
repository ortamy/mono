import { NextResponse, type NextRequest } from 'next/server';
import { ZodError } from 'zod';

import { isAdminRequest } from '@/lib/admin/auth';
import { listAgents } from '@/lib/agents/store';
import * as store from '@/lib/promptbooks/store';
import { promptbookAgentsSchema, promptbookPatchSchema } from '@/lib/promptbooks/types';

/**
 * /api/admin/promptbooks/[id] — правка и удаление одного промпта.
 *
 * id приходит из пути, а не из тела: IDOR здесь не опасен (сессия уже
 * администраторская), но правило проекта — идентификатор сущности берётся из
 * адреса, а не из payload, которое клиент может переписать.
 *
 * Два вида PATCH, различаются телом:
 *   • `{ title?, category?, content? }` — текст карточки (050);
 *   • `{ agentSlugs }` — привязка ролей к файлам контекста (060), отдельным
 *     ключом, потому что это не поле промпта, а настройка доступа агентов.
 * Смешивать их в одном запросе нельзя: опечатка в `agentSlugs` вернула бы 400
 * через `.strict()` схемы привязки, а не молчаливое «ничего не изменилось».
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const UNAUTHORIZED = 'Требуется вход в админку';
const NO_STORE = { 'cache-control': 'no-store' } as const;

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

  const wantsAgents = Object.prototype.hasOwnProperty.call(body, 'agentSlugs');

  if (wantsAgents) {
    try {
      const parsed = promptbookAgentsSchema.parse(body);
      /*
       * Slug-и проверяются по фактическому ростеру: опечатка из UI (или
       * подделанный запрос) не должна создавать «мёртвую» привязку, которую
       * никто и никогда не прочитает. Сравнение — по нижнему регистру, как в
       * нормализации типа.
       */
      const known = new Set((await listAgents()).map((agent) => agent.slug.toLowerCase()));
      const unknown = parsed.agentSlugs.filter((slug) => !known.has(slug.toLowerCase()));
      if (unknown.length > 0) {
        return NextResponse.json(
          { ok: false, error: `Неизвестные агенты: ${unknown.join(', ')}` },
          { status: 400 },
        );
      }

      const promptbook = await store.setPromptbookAgents(id, parsed.agentSlugs);
      if (!promptbook) {
        return NextResponse.json({ ok: false, error: 'Промпт не найден' }, { status: 404 });
      }
      return NextResponse.json({ ok: true, promptbook }, { headers: NO_STORE });
    } catch (error) {
      if (error instanceof ZodError) {
        return NextResponse.json(
          { ok: false, error: 'Проверьте список агентов', issues: error.issues },
          { status: 400 },
        );
      }
      if (error instanceof store.PromptbookMigrationError) {
        return NextResponse.json({ ok: false, error: error.message }, { status: 409 });
      }
      console.warn(
        '[admin/promptbooks/:id] agents update failed:',
        error instanceof Error ? error.message : error,
      );
      return NextResponse.json(
        { ok: false, error: 'Не удалось сохранить привязку агентов' },
        { status: 500 },
      );
    }
  }

  try {
    const patch = promptbookPatchSchema.parse(body);
    const promptbook = await store.updatePromptbook(id, patch);
    if (!promptbook) {
      return NextResponse.json({ ok: false, error: 'Промпт не найден' }, { status: 404 });
    }
    return NextResponse.json({ ok: true, promptbook }, { headers: NO_STORE });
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
