import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

import { adminRequestLogin } from '@/lib/admin/auth';
import { suggestBlogTopics } from '@/lib/blog-ai';
import type { BlogLang } from '@/lib/blog-types';

/**
 * POST /api/admin/blog/suggest-topics — 5 SEO-тем под нишу и язык.
 *
 * Роут только отдаёт идеи: ни в базу, ни в блог он ничего не пишет. Админ
 * выбирает карточку в панели, и уже оттуда запускается POST
 * /api/admin/blog/generate — так модель не может сама опубликовать статью.
 *
 * `niche` и `lang` — enum'ы, а не свободный текст: подставлять произвольную
 * строку в системный промпт нельзя (prompt injection + счёт за токены).
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const schema = z.object({
  niche: z.enum(['dental', 'hotel', 'saas']),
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
    const issue = parsed.error.issues[0];
    const error =
      issue?.path[0] === 'niche'
        ? 'Неизвестная ниша: выберите dental, hotel или saas'
        : issue?.path[0] === 'lang'
          ? 'Язык: ru или en'
          : issue?.message ?? 'Проверьте параметры запроса';
    return NextResponse.json({ ok: false, error }, { status: 400 });
  }

  try {
    const topics = await suggestBlogTopics({
      niche: parsed.data.niche,
      lang: parsed.data.lang as BlogLang,
    });
    return NextResponse.json({ ok: true, topics });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Не удалось предложить темы';
    console.error('[api/admin/blog/suggest-topics]', message.slice(0, 300));
    return NextResponse.json(
      {
        ok: false,
        // Текст провайдера полезен админу («insufficient credits»), но обрезаем:
        // полный ответ OpenRouter бывает на килобайты.
        error: `Не удалось получить темы: ${message.slice(0, 200)}`,
      },
      { status: 502 },
    );
  }
}
