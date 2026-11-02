import { NextResponse, type NextRequest } from 'next/server';

import { isAdminRequest } from '@/lib/admin/auth';
import * as store from '@/lib/agents/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ id: string; runId: string }> };

/**
 * GET /api/admin/agents/[id]/runs/[runId] — один полный отчёт для модалки.
 *
 * Путь вложен в агента намеренно: прогон принадлежит роли, и проверка
 * `run.agentId === id` не даёт открыть отчёт чужого агента по угаданному id.
 * Для админки это не граница доступа (она одна), а защита от ссылок, которые
 * паспорт не мог построить.
 *
 * `output_text` отдаётся целиком: модалка результата умеет Markdown, печать и
 * оценку, и обрезанный текст сломал бы отчёт посреди раздела.
 */
export async function GET(request: NextRequest, { params }: Params) {
  if (!isAdminRequest(request)) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в админку' }, { status: 401 });
  }

  const { id, runId } = await params;

  try {
    const run = await store.getAgentRun(runId);
    // Один ответ на «нет прогона» и «прогон другого агента»: разные тексты
    // подсказывали бы, какие id существуют.
    if (!run || run.agentId !== id) {
      return NextResponse.json({ ok: false, error: 'Отчёт не найден' }, { status: 404 });
    }

    return NextResponse.json({ ok: true, run });
  } catch (error) {
    console.warn(
      '[admin/agents/:id/runs/:runId] read failed:',
      error instanceof Error ? error.message : error,
    );
    return NextResponse.json({ ok: false, error: 'Не удалось прочитать отчёт' }, { status: 500 });
  }
}
