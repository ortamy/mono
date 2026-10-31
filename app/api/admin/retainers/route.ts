import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

import { isAdminRequest } from '@/lib/admin/auth';
import { serviceClient, supabaseConfigured } from '@/lib/store/supabase';
import type { Retainer } from '@/lib/types';

/**
 * /api/admin/retainers — ретейнеры (ежемесячная выручка, MRR) для админки.
 *
 * GET     — список ретейнеров, свежие сверху;
 * POST    — создать ретейнер;
 * PATCH   — частично обновить ретейнер по body.id;
 * DELETE  — удалить ретейнер по ?id=.
 *
 * Хранилище только Supabase: таблица `retainers` создаётся миграцией
 * supabase/migrations/034_projects_retainers.sql. Файлового fallback нет
 * намеренно — MRR это деньги, и тихо писать их в JSON рядом с процессом на
 * Render нельзя: после рестарта они бы пропали. Пока миграция не выполнена,
 * роут честно отвечает 503 с именем файла миграции.
 *
 * Формат ответа camelCase, колонки БД snake_case — маппинг в toRetainer().
 * PostgREST отдаёт numeric строкой, поэтому суммы приводятся через Number().
 * next_billing_date хранится и отдаётся строкой `YYYY-MM-DD` без часового пояса.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const NOT_CONFIGURED =
  'Supabase не настроен — выполните supabase/migrations/034_projects_retainers.sql';

/** Списки совпадают с RetainerStatus в lib/types.ts. */
const retainerStatusSchema = z.enum(['active', 'paused', 'cancelled']);

/** Дата без времени: ровно YYYY-MM-DD и существующий календарный день. */
const dateOnlySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Дата должна быть в формате YYYY-MM-DD')
  .refine((value) => {
    const date = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }, 'Некорректная дата');

/** projectId может быть null: ретейнер живёт и без привязки к проекту. */
const projectIdSchema = z.union([z.string().uuid('Некорректный id проекта'), z.null()]);

const createRetainerSchema = z.object({
  projectId: projectIdSchema.optional(),
  clientName: z
    .string()
    .trim()
    .min(1, 'Укажите клиента')
    .max(200, 'Имя клиента — не длиннее 200 символов'),
  monthlyValueUsd: z.number().min(0, 'Сумма не может быть отрицательной'),
  nextBillingDate: dateOnlySchema,
  status: retainerStatusSchema.optional(),
  notes: z.string().trim().max(2000, 'Заметки — не длиннее 2000 символов').optional(),
});

/** PATCH: все поля кроме id необязательны, наличие хотя бы одного проверяется ниже. */
const updateRetainerSchema = createRetainerSchema.partial().extend({
  id: z.string().uuid('Некорректный id ретейнера'),
});

/** Строка retainers из PostgREST. Проверка лёгкая: защищает от неожиданной схемы. */
const retainerRowSchema = z.object({
  id: z.string().uuid(),
  project_id: z.string().nullable().optional(),
  client_name: z.string(),
  monthly_value_usd: z.union([z.string(), z.number()]).nullable().optional(),
  next_billing_date: z.string(),
  status: retainerStatusSchema,
  notes: z.string().nullable().optional(),
  created_at: z.string(),
});

type RetainerRow = z.infer<typeof retainerRowSchema>;

/** Строка БД → объект API. NULL не протекает в клиент: пустая строка вместо него. */
function toRetainer(row: RetainerRow): Retainer {
  return {
    id: row.id,
    projectId: row.project_id ?? null,
    clientName: row.client_name,
    monthlyValueUsd: Number(row.monthly_value_usd ?? 0),
    nextBillingDate: row.next_billing_date,
    status: row.status,
    notes: row.notes ?? '',
    createdAt: row.created_at,
  };
}

type AdminClient = NonNullable<ReturnType<typeof serviceClient>>;

/**
 * Клиент service_role или null. Проверка `supabaseConfigured()` отделена от
 * `serviceClient()` намеренно: первая отвечает за понятный 503, вторая может
 * вернуть null только если env исчезли между вызовами.
 */
function getClient(): AdminClient | null {
  if (!supabaseConfigured()) return null;
  return serviceClient();
}

/** GET /api/admin/retainers — { ok: true, retainers: Retainer[] }. */
export async function GET(request: NextRequest) {
  if (!isAdminRequest(request)) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в админку' }, { status: 401 });
  }

  const client = getClient();
  if (!client) {
    return NextResponse.json({ ok: false, error: NOT_CONFIGURED }, { status: 503 });
  }

  try {
    const { data, error } = await client
      .from('retainers')
      .select('*')
      .order('created_at', { ascending: false });
    if (error) throw new Error(error.message);

    const retainers = z.array(retainerRowSchema).parse(data ?? []).map(toRetainer);
    const response = NextResponse.json({ ok: true, retainers });
    response.headers.set('cache-control', 'no-store');
    return response;
  } catch (error) {
    console.warn(
      '[api/admin/retainers] load failed:',
      error instanceof Error ? error.message : error,
    );
    return NextResponse.json({ ok: false, error: 'Не удалось загрузить ретейнеры' }, { status: 500 });
  }
}

/** POST /api/admin/retainers — создать ретейнер, 201 { ok: true, retainer }. */
export async function POST(request: NextRequest) {
  if (!isAdminRequest(request)) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в админку' }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ ok: false, error: 'Ожидается JSON' }, { status: 400 });
  }

  const parsed = createRetainerSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Проверьте поля ретейнера' },
      { status: 400 },
    );
  }

  const client = getClient();
  if (!client) {
    return NextResponse.json({ ok: false, error: NOT_CONFIGURED }, { status: 503 });
  }

  try {
    const { data, error } = await client
      .from('retainers')
      .insert({
        project_id: parsed.data.projectId ?? null,
        client_name: parsed.data.clientName,
        monthly_value_usd: parsed.data.monthlyValueUsd,
        next_billing_date: parsed.data.nextBillingDate,
        status: parsed.data.status ?? 'active',
        notes: parsed.data.notes ?? '',
      })
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    if (!data) throw new Error('insert returned no row');

    return NextResponse.json(
      { ok: true, retainer: toRetainer(retainerRowSchema.parse(data)) },
      { status: 201 },
    );
  } catch (error) {
    console.warn(
      '[api/admin/retainers] create failed:',
      error instanceof Error ? error.message : error,
    );
    return NextResponse.json({ ok: false, error: 'Не удалось создать ретейнер' }, { status: 500 });
  }
}

/** PATCH /api/admin/retainers — обновить только переданные поля. */
export async function PATCH(request: NextRequest) {
  if (!isAdminRequest(request)) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в админку' }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ ok: false, error: 'Ожидается JSON' }, { status: 400 });
  }

  const parsed = updateRetainerSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Проверьте поля ретейнера' },
      { status: 400 },
    );
  }

  const { id, ...fields } = parsed.data;

  // Пустой PATCH — не ошибка базы, а ошибка клиента: обновлять нечего.
  const patch: Record<string, unknown> = {};
  if (fields.projectId !== undefined) patch.project_id = fields.projectId;
  if (fields.clientName !== undefined) patch.client_name = fields.clientName;
  if (fields.monthlyValueUsd !== undefined) patch.monthly_value_usd = fields.monthlyValueUsd;
  if (fields.nextBillingDate !== undefined) patch.next_billing_date = fields.nextBillingDate;
  if (fields.status !== undefined) patch.status = fields.status;
  if (fields.notes !== undefined) patch.notes = fields.notes;

  if (Object.keys(patch).length === 0) {
    return NextResponse.json({ ok: false, error: 'Нет полей для обновления' }, { status: 400 });
  }

  const client = getClient();
  if (!client) {
    return NextResponse.json({ ok: false, error: NOT_CONFIGURED }, { status: 503 });
  }

  try {
    const { data, error } = await client
      .from('retainers')
      .update(patch)
      .eq('id', id)
      .select('*')
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) {
      return NextResponse.json({ ok: false, error: 'Ретейнер не найден' }, { status: 404 });
    }

    return NextResponse.json({ ok: true, retainer: toRetainer(retainerRowSchema.parse(data)) });
  } catch (error) {
    console.warn(
      '[api/admin/retainers] update failed:',
      error instanceof Error ? error.message : error,
    );
    return NextResponse.json({ ok: false, error: 'Не удалось обновить ретейнер' }, { status: 500 });
  }
}

/** DELETE /api/admin/retainers?id=<uuid> — удалить ретейнер. */
export async function DELETE(request: NextRequest) {
  if (!isAdminRequest(request)) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в админку' }, { status: 401 });
  }

  const id = request.nextUrl.searchParams.get('id') ?? '';
  if (!id) {
    return NextResponse.json({ ok: false, error: 'Укажите id ретейнера' }, { status: 400 });
  }
  if (!z.string().uuid().safeParse(id).success) {
    return NextResponse.json({ ok: false, error: 'Некорректный id ретейнера' }, { status: 400 });
  }

  const client = getClient();
  if (!client) {
    return NextResponse.json({ ok: false, error: NOT_CONFIGURED }, { status: 503 });
  }

  try {
    // select('id') возвращает удалённые строки: пустой массив = такой ретейнер
    // уже удалён (или id чужой), и это честный 404, а не успех.
    const { data, error } = await client.from('retainers').delete().eq('id', id).select('id');
    if (error) throw new Error(error.message);
    if (!data || data.length === 0) {
      return NextResponse.json({ ok: false, error: 'Ретейнер не найден' }, { status: 404 });
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.warn(
      '[api/admin/retainers] delete failed:',
      error instanceof Error ? error.message : error,
    );
    return NextResponse.json({ ok: false, error: 'Не удалось удалить ретейнер' }, { status: 500 });
  }
}
