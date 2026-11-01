import { NextResponse, type NextRequest } from 'next/server';
import { ZodError } from 'zod';

import { isAdminRequest } from '@/lib/admin/auth';
import * as store from '@/lib/promptbooks/store';
import {
  promptbookDraftSchema,
  type PromptbookFile,
  type PromptbookStorage,
} from '@/lib/promptbooks/types';

/**
 * /api/admin/promptbooks — библиотека статических системных промптов.
 *
 * GET  — список и режим хранения (`supabase` | `file`);
 * POST — создание промпта.
 *
 * Проверка сессии стоит до работы с данными: fetch из админки идёт мимо
 * AdminGate, и без неё любой, кто знает URL, прочитал бы внутренние промпты.
 *
 * Ответы `no-store`: промпты правятся здесь же, и закэшированный список
 * показывал бы старый текст после сохранения.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const UNAUTHORIZED = 'Требуется вход в админку';

export async function GET(request: NextRequest) {
  if (!isAdminRequest(request)) {
    return NextResponse.json({ ok: false, error: UNAUTHORIZED }, { status: 401 });
  }

  try {
    const { promptbooks, storage } = await store.listPromptbooks();

    /**
     * Файлы контекста (060) читаются отдельно и мягко: сбой на них не должен
     * скрывать библиотеку промптов. `filesStorage` честно сообщает, что таблицы
     * 060 нет и файлы живут в файле, — панель покажет предупреждение.
     */
    let files: PromptbookFile[] = [];
    let filesStorage = storage;
    let filesError: string | null = null;
    try {
      const meta = await store.listPromptbookFileMeta();
      files = meta.files;
      filesStorage = meta.storage;
    } catch (filesFailure) {
      filesError = 'Не удалось прочитать файлы контекста';
      console.warn(
        '[admin/promptbooks] files list failed:',
        filesFailure instanceof Error ? filesFailure.message : filesFailure,
      );
    }

    return NextResponse.json(
      { ok: true, promptbooks, storage, files, filesStorage, filesError },
      { headers: { 'cache-control': 'no-store' } },
    );
  } catch (error) {
    console.warn(
      '[admin/promptbooks] list failed:',
      error instanceof Error ? error.message : error,
    );
    return NextResponse.json({ ok: false, error: 'Не удалось прочитать промптбуки' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  if (!isAdminRequest(request)) {
    return NextResponse.json({ ok: false, error: UNAUTHORIZED }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ ok: false, error: 'Ожидается JSON' }, { status: 400 });
  }

  try {
    const input = promptbookDraftSchema.parse(body);
    const promptbook = await store.createPromptbook({
      title: input.title,
      category: input.category ?? '',
      content: input.content,
    });
    return NextResponse.json(
      { ok: true, promptbook },
      { status: 201, headers: { 'cache-control': 'no-store' } },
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
      '[admin/promptbooks] create failed:',
      error instanceof Error ? error.message : error,
    );
    return NextResponse.json({ ok: false, error: 'Не удалось создать промпт' }, { status: 500 });
  }
}
