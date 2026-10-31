import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

import { isAdminRequest } from '@/lib/admin/auth';
import { serviceClient, supabaseConfigured } from '@/lib/store/supabase';
import type { Project } from '@/lib/types';

/**
 * /api/admin/projects — пайплайн проектов агентства для админки.
 *
 * GET     — список проектов, свежие сверху;
 * POST    — создать проект;
 * PATCH   — частично обновить проект по body.id;
 * DELETE  — удалить проект по ?id=.
 *
 * Хранилище только Supabase: таблица `projects` создаётся миграцией
 * supabase/migrations/034_projects_retainers.sql. Файлового fallback нет
 * намеренно — CRM-суммы это деньги, и молча писать их в JSON рядом с процессом
 * на Render нельзя: после рестарта они бы пропали. Пока миграция не выполнена,
 * роут честно отвечает 503 с именем файла миграции.
 *
 * Формат ответа camelCase, колонки БД snake_case — маппинг в toProject().
 * PostgREST отдаёт numeric строкой, поэтому суммы приводятся через Number().
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const NOT_CONFIGURED =
  'Supabase не настроен — выполните supabase/migrations/034_projects_retainers.sql';

/** Списки совпадают с ProjectType/ProjectStatus в lib/types.ts. */
const projectTypeSchema = z.enum(['agent-os', 'custom-dev']);
const projectStatusSchema = z.enum([
  'lead',
  'discovery',
  'proposal',
  'negotiation',
  'won',
  'delivered',
  'lost',
]);

const createProjectSchema = z.object({
  clientName: z
    .string()
    .trim()
    .min(1, 'Укажите клиента')
    .max(200, 'Имя клиента — не длиннее 200 символов'),
  company: z.string().trim().max(200, 'Компания — не длиннее 200 символов').optional(),
  contact: z.string().trim().max(200, 'Контакт — не длиннее 200 символов').optional(),
  projectType: projectTypeSchema,
  totalValueUsd: z.number().min(0, 'Сумма не может быть отрицательной'),
  status: projectStatusSchema,
  notes: z.string().trim().max(2000, 'Заметки — не длиннее 2000 символов').optional(),
});

/** PATCH: все поля кроме id необязательны, наличие хотя бы одного проверяется ниже. */
const updateProjectSchema = createProjectSchema.partial().extend({
  id: z.string().uuid('Некорректный id проекта'),
});

/** Строка projects из PostgREST. Проверка лёгкая: защищает от неожиданной схемы. */
const projectRowSchema = z.object({
  id: z.string().uuid(),
  client_name: z.string(),
  company: z.string().nullable().optional(),
  contact: z.string().nullable().optional(),
  project_type: projectTypeSchema,
  total_value_usd: z.union([z.string(), z.number()]).nullable().optional(),
  status: projectStatusSchema,
  notes: z.string().nullable().optional(),
  created_at: z.string(),
});

type ProjectRow = z.infer<typeof projectRowSchema>;

/** Строка БД → объект API. NULL не протекает в клиент: пустая строка вместо него. */
function toProject(row: ProjectRow): Project {
  return {
    id: row.id,
    clientName: row.client_name,
    company: row.company ?? '',
    contact: row.contact ?? '',
    projectType: row.project_type,
    totalValueUsd: Number(row.total_value_usd ?? 0),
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

/** GET /api/admin/projects — { ok: true, projects: Project[] }. */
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
      .from('projects')
      .select('*')
      .order('created_at', { ascending: false });
    if (error) throw new Error(error.message);

    const projects = z.array(projectRowSchema).parse(data ?? []).map(toProject);
    const response = NextResponse.json({ ok: true, projects });
    response.headers.set('cache-control', 'no-store');
    return response;
  } catch (error) {
    console.warn(
      '[api/admin/projects] load failed:',
      error instanceof Error ? error.message : error,
    );
    return NextResponse.json({ ok: false, error: 'Не удалось загрузить проекты' }, { status: 500 });
  }
}

/** POST /api/admin/projects — создать проект, 201 { ok: true, project }. */
export async function POST(request: NextRequest) {
  if (!isAdminRequest(request)) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в админку' }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ ok: false, error: 'Ожидается JSON' }, { status: 400 });
  }

  const parsed = createProjectSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Проверьте поля проекта' },
      { status: 400 },
    );
  }

  const client = getClient();
  if (!client) {
    return NextResponse.json({ ok: false, error: NOT_CONFIGURED }, { status: 503 });
  }

  try {
    const { data, error } = await client
      .from('projects')
      .insert({
        client_name: parsed.data.clientName,
        company: parsed.data.company ?? '',
        contact: parsed.data.contact ?? '',
        project_type: parsed.data.projectType,
        total_value_usd: parsed.data.totalValueUsd,
        status: parsed.data.status,
        notes: parsed.data.notes ?? '',
      })
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    if (!data) throw new Error('insert returned no row');

    return NextResponse.json({ ok: true, project: toProject(projectRowSchema.parse(data)) }, { status: 201 });
  } catch (error) {
    console.warn(
      '[api/admin/projects] create failed:',
      error instanceof Error ? error.message : error,
    );
    return NextResponse.json({ ok: false, error: 'Не удалось создать проект' }, { status: 500 });
  }
}

/** PATCH /api/admin/projects — обновить только переданные поля. */
export async function PATCH(request: NextRequest) {
  if (!isAdminRequest(request)) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в админку' }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ ok: false, error: 'Ожидается JSON' }, { status: 400 });
  }

  const parsed = updateProjectSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Проверьте поля проекта' },
      { status: 400 },
    );
  }

  const { id, ...fields } = parsed.data;

  // Пустой PATCH — не ошибка базы, а ошибка клиента: обновлять нечего.
  const patch: Record<string, unknown> = {};
  if (fields.clientName !== undefined) patch.client_name = fields.clientName;
  if (fields.company !== undefined) patch.company = fields.company;
  if (fields.contact !== undefined) patch.contact = fields.contact;
  if (fields.projectType !== undefined) patch.project_type = fields.projectType;
  if (fields.totalValueUsd !== undefined) patch.total_value_usd = fields.totalValueUsd;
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
      .from('projects')
      .update(patch)
      .eq('id', id)
      .select('*')
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) {
      return NextResponse.json({ ok: false, error: 'Проект не найден' }, { status: 404 });
    }

    return NextResponse.json({ ok: true, project: toProject(projectRowSchema.parse(data)) });
  } catch (error) {
    console.warn(
      '[api/admin/projects] update failed:',
      error instanceof Error ? error.message : error,
    );
    return NextResponse.json({ ok: false, error: 'Не удалось обновить проект' }, { status: 500 });
  }
}

/** DELETE /api/admin/projects?id=<uuid> — удалить проект. */
export async function DELETE(request: NextRequest) {
  if (!isAdminRequest(request)) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в админку' }, { status: 401 });
  }

  const id = request.nextUrl.searchParams.get('id') ?? '';
  if (!id) {
    return NextResponse.json({ ok: false, error: 'Укажите id проекта' }, { status: 400 });
  }
  if (!z.string().uuid().safeParse(id).success) {
    return NextResponse.json({ ok: false, error: 'Некорректный id проекта' }, { status: 400 });
  }

  const client = getClient();
  if (!client) {
    return NextResponse.json({ ok: false, error: NOT_CONFIGURED }, { status: 503 });
  }

  try {
    // select('id') возвращает удалённые строки: пустой массив = такой проект уже
    // удалён (или id чужой), и это честный 404, а не успех.
    const { data, error } = await client.from('projects').delete().eq('id', id).select('id');
    if (error) throw new Error(error.message);
    if (!data || data.length === 0) {
      return NextResponse.json({ ok: false, error: 'Проект не найден' }, { status: 404 });
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.warn(
      '[api/admin/projects] delete failed:',
      error instanceof Error ? error.message : error,
    );
    return NextResponse.json({ ok: false, error: 'Не удалось удалить проект' }, { status: 500 });
  }
}
