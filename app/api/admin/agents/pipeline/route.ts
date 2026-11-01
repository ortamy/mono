import { NextResponse, type NextRequest } from 'next/server';

import { isAdminRequest } from '@/lib/admin/auth';
import { loadHunterPipeline } from '@/lib/agents/pipeline';
import { checkOutreachSchema } from '@/lib/outreach/readiness';
import { supabaseConfigured } from '@/lib/store/supabase';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET /api/admin/agents/pipeline — снимок пайплайна Hunter для вкладки «Пайплайн».
 *
 * Read-only: таблицы не меняются, модель не вызывается. Поэтому в отличие от
 * `POST /api/admin/agents/run` здесь нет ни лока, ни дедлайна — это обычное
 * чтение, которое панель повторяет кнопкой «Обновить».
 *
 * Проверка схемы аутрича нужна только в Supabase: без миграции 044 запрос к
 * `outreach_prospects` упал бы 500-й с текстом PostgREST. В файловом режиме
 * проверять нечего — проспекты читаются из `data/outreach-prospects.json`, и
 * панель честно показывает то, что там лежит.
 */
export async function GET(request: NextRequest) {
  if (!isAdminRequest(request)) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в админку' }, { status: 401 });
  }

  try {
    if (supabaseConfigured()) {
      const schema = await checkOutreachSchema({ needDedupe: true });
      if (!schema.ok) {
        return NextResponse.json(
          { ok: false, error: `Схема аутрича не готова: ${schema.problems.join('; ')}` },
          { status: 503 },
        );
      }
    }

    const snapshot = await loadHunterPipeline();
    return NextResponse.json({ ok: true, snapshot });
  } catch (error) {
    // Наружу — только безопасный текст: сообщение Supabase содержит имена таблиц.
    console.warn(
      '[admin/agents/pipeline] read failed:',
      error instanceof Error ? error.message : error,
    );
    return NextResponse.json(
      { ok: false, error: 'Не удалось прочитать пайплайн' },
      { status: 500 },
    );
  }
}
