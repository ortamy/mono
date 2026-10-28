import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

import { adminRequestLogin, isAdminRequest } from '@/lib/admin/auth';
import { getEducationDocs } from '@/lib/education';
import { createServiceClient } from '@/utils/supabase/client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /api/admin/education/feedback — оценка раздела «Обучения».
 *
 * Только админ: инструкции внутренние, а отметка «не помогло» влияет на то,
 * что команда правит в первую очередь. Раздел и slug проверяются по реальному
 * контенту, поэтому в базу нельзя записать произвольные id.
 *
 * GET нет намеренно: отчёты читаются SQL-запросом или агентом, а клиенту
 * статистика не нужна. POST-only роут переживает статический экспорт (там он
 * просто не публикуется), а страница честно показывает ошибку.
 */

const FeedbackSchema = z.object({
  docSlug: z.string().trim().min(1).max(120),
  sectionId: z.string().trim().min(1).max(120),
  helpful: z.boolean(),
  comment: z.string().trim().max(1000).optional(),
});

export async function POST(request: NextRequest) {
  if (!isAdminRequest(request)) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в админку' }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ ok: false, error: 'Ожидается JSON' }, { status: 400 });
  }

  const parsed = FeedbackSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: 'Проверьте поля оценки', issues: parsed.error.issues },
      { status: 400 },
    );
  }

  const { docSlug, sectionId, helpful, comment } = parsed.data;

  const exists = getEducationDocs().some(
    (doc) => doc.slug === docSlug && doc.sections.some((section) => section.id === sectionId),
  );
  if (!exists) {
    return NextResponse.json({ ok: false, error: 'Раздел не найден' }, { status: 400 });
  }

  let supabase: ReturnType<typeof createServiceClient>;
  try {
    supabase = createServiceClient();
  } catch (error) {
    console.warn(
      '[admin/education/feedback] Supabase client failed:',
      error instanceof Error ? error.message : error,
    );
    return NextResponse.json(
      { ok: false, error: 'База не настроена — оценка недоступна' },
      { status: 503 },
    );
  }

  const { error } = await supabase.from('education_feedback').insert({
    doc_slug: docSlug,
    section_id: sectionId,
    helpful,
    comment: comment || null,
    created_by: adminRequestLogin(request) ?? 'admin',
  });

  if (error) {
    console.warn('[admin/education/feedback] insert failed:', error.message);
    const missingTable = error.code === '42P01' || error.code === 'PGRST205';
    return NextResponse.json(
      {
        ok: false,
        error: missingTable
          ? 'Таблица education_feedback не создана — примените миграцию 016'
          : 'Не удалось сохранить оценку',
      },
      { status: 500 },
    );
  }

  return NextResponse.json({ ok: true }, { status: 201 });
}
