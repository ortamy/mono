import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

import { adminRequestLogin } from '@/lib/admin/auth';
import { draftBlogPost } from '@/lib/blog-ai';

/**
 * POST /api/admin/blog/generate — черновик статьи по теме.
 *
 * Роут только отдаёт текст: в базу ничего не пишет. Сохранение — отдельный
 * POST /api/admin/blog, чтобы редактор мог поправить AI-текст до публикации.
 * Это же защищает от мусора в блоге: модель ошибается, человек проверяет.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const schema = z.object({
  topic: z.string().trim().min(3, 'Опишите тему хотя бы тремя символами').max(300),
  audience: z.string().trim().max(200).optional(),
  keywords: z.array(z.string().trim().max(80)).max(8).optional(),
  /** Главный запрос из SEO-стратега: H1, первый абзац и один H2 строятся под него. */
  keyword: z.string().trim().min(2).max(90).optional(),
  /** Язык статьи: ru — для Грузии, en — для западного рынка. */
  lang: z.enum(['ru', 'en']).default('ru'),
});

export async function POST(request: NextRequest) {
  const actor = adminRequestLogin(request);
  if (!actor) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в админку' }, { status: 401 });
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: 'Ожидается JSON' }, { status: 400 });
  }

  const parsed = schema.safeParse(payload);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Проверьте тему статьи' },
      { status: 400 },
    );
  }

  try {
    const draft = await draftBlogPost(parsed.data);
    return NextResponse.json({ ok: true, draft });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Не удалось сгенерировать статью';
    console.error('[api/admin/blog/generate]', message.slice(0, 300));
    return NextResponse.json(
      {
        ok: false,
        // Текст провайдера полезен админу (например, «insufficient credits»),
        // но обрезаем: полный ответ OpenRouter бывает на килобайты.
        error: `Генерация не удалась: ${message.slice(0, 200)}`,
      },
      { status: 502 },
    );
  }
}
