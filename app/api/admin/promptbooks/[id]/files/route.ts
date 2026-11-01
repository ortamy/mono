import { NextResponse, type NextRequest } from 'next/server';
import { TextDecoder } from 'node:util';

import { logAdminAction } from '@/lib/admin/audit';
import { adminRequestLogin } from '@/lib/admin/auth';
import * as store from '@/lib/promptbooks/store';
import {
  PROMPTBOOK_FILE_MAX_BYTES,
  PROMPTBOOK_FILE_TEXT_MAX,
  mimeForFileName,
  normalizeFileName,
} from '@/lib/promptbooks/types';

/**
 * POST /api/admin/promptbooks/[id]/files — загрузить документ контекста (060).
 *
 * Тело — `multipart/form-data` с одним полем `file`. Ответ:
 * `{ ok: true, file }` с метаданными (без текста).
 *
 * Почему multipart, а не base64 в JSON: base64 раздувает тело на треть, а
 * браузер умеет отдавать `File` без ручного кодирования. Один файл за запрос —
 * граница ошибки: неподдержанный формат не отменяет уже загруженные файлы.
 *
 * Читается только текст (UTF-8). PDF/DOCX отклоняются с понятной инструкцией,
 * а не «500»: парсеров в проекте нет, и тихо сохранять бинарь нельзя.
 *
 * Сессия проверяется до чтения тела: без куки роут не должен даже принимать
 * 4 МБ. В журнал пишутся имя, длины и размер — но не текст документа.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const UNAUTHORIZED = 'Требуется вход в админку';

const NO_STORE = { 'cache-control': 'no-store' } as const;

function fail(error: string, status: number, headers: Record<string, string> = NO_STORE) {
  return NextResponse.json({ ok: false, error }, { status, headers });
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const actor = adminRequestLogin(request);
  if (!actor) return fail(UNAUTHORIZED, 401);

  const { id } = await params;

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return fail('Ожидается multipart/form-data с полем file', 400);
  }

  const upload = form.get('file');
  if (
    !upload ||
    typeof upload !== 'object' ||
    typeof (upload as Blob).arrayBuffer !== 'function'
  ) {
    return fail('Выберите файл для загрузки', 400);
  }

  const file = upload as Blob & { name?: string };
  if (typeof file.size === 'number' && file.size > PROMPTBOOK_FILE_MAX_BYTES) {
    return fail(
      `Файл больше ${Math.round(PROMPTBOOK_FILE_MAX_BYTES / (1024 * 1024))} МБ — уменьшите документ или разбейте его на части`,
      413,
    );
  }

  const name = normalizeFileName(file.name);
  if (!name) return fail('Не удалось прочитать имя файла', 400);

  const mime = mimeForFileName(name);
  if (!mime) {
    return fail(
      'Формат не поддержан. Загрузите .md, .txt, .csv, .json, .yml или .yaml — PDF и DOCX пока не читаются.',
      415,
    );
  }

  let content: string;
  try {
    const buffer = Buffer.from(await file.arrayBuffer());
    if (buffer.includes(0)) {
      return fail(
        'Похоже, это бинарный файл. Поддерживается только текст в UTF-8: .md, .txt, .csv, .json, .yml, .yaml.',
        415,
      );
    }
    content = new TextDecoder('utf-8', { fatal: true })
      .decode(buffer)
      .replace(/\r\n?/g, '\n')
      .trim();
  } catch {
    return fail(
      'Файл не читается как UTF-8. Пересохраните его в UTF-8 (.md, .txt, .csv, .json, .yml, .yaml).',
      415,
    );
  }

  if (!content) return fail('Файл пуст', 400);
  if (content.length > PROMPTBOOK_FILE_TEXT_MAX) {
    return fail(
      `Текст длиннее ${PROMPTBOOK_FILE_TEXT_MAX} символов. Разбейте документ на части — в промпт всё равно попадает только выборка.`,
      413,
    );
  }

  try {
    const promptbook = await store.getPromptbook(id);
    if (!promptbook) return fail('Промпт не найден', 404);

    const created = await store.createPromptbookFile(id, {
      name,
      mime,
      sizeBytes: file.size,
      content,
    });
    if (!created) return fail('Не удалось сохранить файл', 400);

    await logAdminAction({
      actor,
      action: 'promptbook_file_upload',
      entityType: 'promptbook',
      entityId: id,
      details: {
        title: promptbook.title,
        name: created.name,
        chars: created.chars,
        sizeBytes: created.sizeBytes,
      },
    });

    return NextResponse.json({ ok: true, file: created }, { status: 201, headers: NO_STORE });
  } catch (error) {
    if (error instanceof store.PromptbookFileConflictError) {
      return fail(error.message, 409);
    }
    if (error instanceof store.PromptbookFileLimitError) {
      return fail(error.message, 409);
    }
    console.warn(
      '[admin/promptbooks/:id/files] upload failed:',
      error instanceof Error ? error.message.slice(0, 200) : error,
    );
    return fail('Не удалось сохранить файл', 500);
  }
}
