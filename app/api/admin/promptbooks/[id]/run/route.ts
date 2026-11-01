import { NextResponse, type NextRequest } from 'next/server';
import { ZodError } from 'zod';

import { logAdminAction } from '@/lib/admin/audit';
import { adminRequestLogin } from '@/lib/admin/auth';
import { wrapUntrusted } from '@/lib/ai-guard';
import { callAgentText } from '@/lib/agents/llm';
import { buildPromptbookFileContext } from '@/lib/promptbooks/context';
import * as store from '@/lib/promptbooks/store';
import { promptbookRunSchema, type Promptbook } from '@/lib/promptbooks/types';

/**
 * POST /api/admin/promptbooks/[id]/run — выполнить сохранённый промпт.
 *
 * Тело: `{ input }` — материал, к которому применяется системный промпт.
 * Ответ: `{ output, provider }`.
 *
 * Границы доверия. Системный промпт — текст из базы, его пишет администратор,
 * поэтому он уходит в `system` как есть. Входной материал — тоже ввод
 * администратора, но он может содержать чужие тексты (описание клиента, письмо),
 * поэтому подаётся модели как данные: `wrapUntrusted('REQUEST', input)`.
 * Сканировать его `scanUserInput` незачем — эндпоинт закрыт админской сессией,
 * а не публичной формой; блокировка здесь только мешала бы работать с текстами,
 * где встречаются слова «системный промпт».
 *
 * Стоимость. Один вызов модели на нажатие кнопки: лимит длины входа (4 000) и
 * выхода (20 000 символов) не даёт случайно вставить документ и сжечь бюджет.
 * Файлы контекста карточки (060) добавляются отдельным блоком данных с
 * собственным потолком 6 000 символов — они не расширяют пользовательский
 * ввод, а заменяют его продолжение фактами из документа. В журнал пишутся
 * длины и провайдер, но не текст: материал может содержать данные клиента.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 90;

type Params = { params: Promise<{ id: string }> };

export async function POST(request: NextRequest, { params }: Params) {
  const actor = adminRequestLogin(request);
  if (!actor) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в админку' }, { status: 401 });
  }

  const { id } = await params;
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ ok: false, error: 'Ожидается JSON' }, { status: 400 });
  }

  const parsed = promptbookRunSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message || 'Проверьте материал', issues: parsed.error.issues },
      { status: 400 },
    );
  }

  let promptbook: Promptbook | null;
  try {
    promptbook = await store.getPromptbook(id);
  } catch (error) {
    console.warn(
      '[admin/promptbooks/:id/run] read failed:',
      error instanceof Error ? error.message : error,
    );
    return NextResponse.json({ ok: false, error: 'Не удалось прочитать промпт' }, { status: 500 });
  }

  if (!promptbook) {
    return NextResponse.json({ ok: false, error: 'Промпт не найден' }, { status: 404 });
  }

  const input = parsed.data.input;
  try {
    /**
     * Файлы контекста карточки (060). Они уходят отдельным блоком данных перед
     * материалом: модель видит и документ, и запрос, но не путает их с
     * системным промптом. Отбор ограничен бюджетом внутри сборщика, поэтому
     * большой файл не раздувает запрос.
     */
    const fileContext = await buildPromptbookFileContext(promptbook.id, input);
    const userBlock = [fileContext.block, wrapUntrusted('REQUEST', input)]
      .filter(Boolean)
      .join('\n\n');

    const result = await callAgentText({
      system: promptbook.content,
      user: userBlock,
      // Ниже стандартных 0.6: перевод в ценность должен быть устойчивым, а не
      // креативным — иначе два запуска дадут разные цифры и разные выводы.
      temperature: 0.4,
      maxTokens: 1200,
    });

    await logAdminAction({
      actor,
      action: 'promptbook_run',
      entityType: 'promptbook',
      entityId: promptbook.id,
      details: {
        title: promptbook.title,
        inputChars: input.length,
        // Только длины: текст файла — данные администратора, в журнал он не идёт.
        files: fileContext.files,
        fileChars: fileContext.chars,
        outputChars: result.text.length,
        provider: result.provider,
      },
    });

    return NextResponse.json(
      { ok: true, output: result.text.slice(0, 20_000), provider: result.provider },
      { headers: { 'cache-control': 'no-store' } },
    );
  } catch (error) {
    // Тело ошибки провайдеров может содержать URL и статус, но не ключ;
    // в UI уходит общий текст, подробности — в лог сервера.
    console.warn(
      '[admin/promptbooks/:id/run] failed:',
      error instanceof Error ? error.message : error,
    );
    return NextResponse.json(
      { ok: false, error: 'Модель недоступна. Проверьте баланс провайдеров и повторите.' },
      { status: 502 },
    );
  }
}
