import { TextDecoder } from 'node:util';

import { NextResponse, type NextRequest } from 'next/server';

import { logAdminAction } from '@/lib/admin/audit';
import { adminRequestLogin } from '@/lib/admin/auth';
import { parseProspectImport } from '@/lib/outreach/import';
import { upsertProspects } from '@/lib/outreach/prospects';
import { checkOutreachSchema } from '@/lib/outreach/readiness';
import { storageMode } from '@/lib/store/supabase';

/**
 * POST /api/admin/outreach/import — загрузка CSV/TSV/JSON в `outreach_prospects`.
 *
 * Тело — `multipart/form-data` с полем `file`. Разбор общий с CLI
 * (`lib/outreach/import.ts`), запись — `upsertProspects`: совпадение по
 * `dedupe_key` обновляет контакты, но не воскрешает `suppressed` и не сдвигает
 * `created_at` (см. комментарий в сторе).
 *
 * Границы заданы здесь, а не в парсере: 2 МБ и 1000 строк — это про запрос и
 * память, а не про формат. Сессия проверяется до чтения тела: без куки роут не
 * должен принимать даже два мегабайта. В аудит уходят имя файла, формат и
 * счётчики, но не контакты.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_FILE_BYTES = 2 * 1024 * 1024;
const MAX_ROWS = 1000;
const ALLOWED_EXTENSIONS = new Set(['csv', 'tsv', 'tab', 'json']);
const NO_STORE = { 'cache-control': 'no-store' } as const;

function fail(error: string, status: number) {
  return NextResponse.json({ ok: false, error }, { status, headers: NO_STORE });
}

function extensionOf(fileName: string): string {
  const match = /\.([a-z0-9]+)$/i.exec(fileName.trim());
  return match ? match[1].toLowerCase() : '';
}

export async function POST(request: NextRequest) {
  const actor = adminRequestLogin(request);
  if (!actor) return fail('Требуется вход в админку', 401);

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return fail('Ожидается multipart/form-data с полем file', 400);
  }

  const upload = form.get('file');
  if (!upload || typeof upload !== 'object' || typeof (upload as Blob).arrayBuffer !== 'function') {
    return fail('Выберите файл CSV, TSV или JSON', 400);
  }

  const file = upload as Blob & { name?: string };
  const fileName = (file.name ?? '').trim();
  const extension = extensionOf(fileName);
  if (!ALLOWED_EXTENSIONS.has(extension)) {
    return fail('Поддерживаются только .csv, .tsv и .json', 415);
  }
  if (typeof file.size === 'number' && file.size > MAX_FILE_BYTES) {
    return fail(`Файл больше ${Math.round(MAX_FILE_BYTES / (1024 * 1024))} МБ`, 413);
  }
  if (file.size === 0) return fail('Файл пуст', 400);

  let content: string;
  try {
    const buffer = Buffer.from(await file.arrayBuffer());
    if (buffer.includes(0)) {
      return fail('Похоже, это бинарный файл. Нужен текст в UTF-8: .csv, .tsv или .json', 415);
    }
    content = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    return fail('Файл не читается как UTF-8. Пересохраните его в UTF-8', 415);
  }

  let parsed;
  try {
    parsed = parseProspectImport(fileName, content, { maxRows: MAX_ROWS });
  } catch (error) {
    return fail(error instanceof Error ? error.message : 'Не удалось разобрать файл', 400);
  }

  if (parsed.inputs.length === 0) {
    const first = parsed.errors[0];
    return fail(
      first
        ? `Нет валидных строк. Строка ${first.line}: ${first.message}`
        : 'Нет валидных строк для импорта',
      400,
    );
  }

  const mode = await storageMode();
  if (mode === 'supabase') {
    const schema = await checkOutreachSchema({ needDedupe: false });
    if (!schema.ok) {
      return fail(`Схема аутрича не готова: ${schema.problems.join('; ')}`, 503);
    }
  }

  try {
    const result = await upsertProspects(parsed.inputs);

    await logAdminAction({
      actor,
      action: 'outreach.import',
      entityType: 'outreach_prospect',
      details: {
        fileName: fileName.slice(0, 160),
        format: parsed.format,
        bytes: file.size,
        inserted: result.inserted,
        updated: result.updated,
        skipped: result.skipped,
        total: result.total,
        errorRows: parsed.errors.length,
      },
    });

    return NextResponse.json(
      {
        ok: true,
        mode,
        result: {
          ...result,
          format: parsed.format,
          truncated: parsed.truncated,
          errors: parsed.errors.slice(0, 50),
        },
      },
      { headers: NO_STORE },
    );
  } catch (error) {
    console.warn(
      '[admin/outreach/import] failed:',
      error instanceof Error ? error.message.slice(0, 200) : error,
    );
    return fail('Не удалось сохранить проспекты', 500);
  }
}
