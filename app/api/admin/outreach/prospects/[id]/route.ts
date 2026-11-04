import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

import { logAdminAction } from '@/lib/admin/audit';
import { adminRequestLogin } from '@/lib/admin/auth';
import {
  deleteProspect,
  getProspect,
  updateProspect,
  type ProspectPatch,
} from '@/lib/outreach/prospects';
import { PROSPECT_LOCALES, PROSPECT_STATUSES } from '@/lib/outreach/types';

/**
 * PUT/DELETE /api/admin/outreach/prospects/[id] — ручная правка и удаление.
 *
 * `dedupe_key` не пересчитывается: ключ — идентичность строки, и смена телефона
 * с сайтом могла бы столкнуться с уникальным индексом (044). Если оператор
 * исправил домен, строка остаётся той же записью с прежней историей черновиков.
 *
 * Zod-схема только для полей, которые видит оператор; `site_title`,
 * `site_description`, `enriched_at` и `dedupe_key` из тела игнорируются —
 * `.strict()` вернёт 400 на попытку их прислать, а не молча проглотит.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const NO_STORE = { 'cache-control': 'no-store' } as const;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const editSchema = z
  .object({
    campaign: z.string().trim().min(1).max(80).optional(),
    companyName: z.string().trim().min(1, 'Нужно название компании').max(200).optional(),
    city: z.string().trim().min(1).max(80).optional(),
    category: z.string().trim().min(1).max(60).optional(),
    website: z.string().trim().max(500).optional(),
    email: z.string().trim().max(254).optional(),
    phone: z.string().trim().max(60).optional(),
    instagram: z.string().trim().max(120).optional(),
    locale: z.enum(PROSPECT_LOCALES).optional(),
    notes: z.string().trim().max(1000).optional(),
    status: z.enum(PROSPECT_STATUSES).optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: 'Нет полей для изменения',
  });

function fail(error: string, status: number) {
  return NextResponse.json({ ok: false, error }, { status, headers: NO_STORE });
}

function readId(params: Promise<{ id: string }>): Promise<string | null> {
  return params.then((value) => (UUID_PATTERN.test(value.id) ? value.id : null));
}

export async function PUT(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const actor = adminRequestLogin(request);
  if (!actor) return fail('Требуется вход в админку', 401);

  const id = await readId(context.params);
  if (!id) return fail('Некорректный id проспекта', 400);

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return fail('Ожидается JSON', 400);
  }

  const parsed = editSchema.safeParse(payload);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? 'Проверьте поля проспекта', 400);
  }

  try {
    const prospect = await updateProspect(id, parsed.data as ProspectPatch);
    if (!prospect) return fail('Проспект не найден', 404);

    await logAdminAction({
      actor,
      action: 'outreach.prospect_update',
      entityType: 'outreach_prospect',
      entityId: id,
      details: {
        companyName: prospect.companyName,
        fields: Object.keys(parsed.data),
        status: prospect.status,
      },
    });

    return NextResponse.json({ ok: true, prospect }, { headers: NO_STORE });
  } catch (error) {
    console.warn(
      '[admin/outreach/prospects/:id] update failed:',
      error instanceof Error ? error.message.slice(0, 200) : error,
    );
    return fail('Не удалось сохранить проспект', 500);
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const actor = adminRequestLogin(request);
  if (!actor) return fail('Требуется вход в админку', 401);

  const id = await readId(context.params);
  if (!id) return fail('Некорректный id проспекта', 400);

  try {
    const current = await getProspect(id);
    if (!current) return fail('Проспект не найден', 404);

    const removed = await deleteProspect(id);
    if (!removed) return fail('Проспект не найден', 404);

    await logAdminAction({
      actor,
      action: 'outreach.prospect_delete',
      entityType: 'outreach_prospect',
      entityId: id,
      details: {
        companyName: current.companyName,
        status: current.status,
        // Черновики уходят каскадом по FK (миграция 044) — фиксируем факт.
        cascadeDrafts: true,
      },
    });

    return NextResponse.json({ ok: true }, { headers: NO_STORE });
  } catch (error) {
    console.warn(
      '[admin/outreach/prospects/:id] delete failed:',
      error instanceof Error ? error.message.slice(0, 200) : error,
    );
    return fail('Не удалось удалить проспект', 500);
  }
}
