import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { checkRateLimit } from '@/lib/rate-limit';
import { serviceClient } from '@/lib/store/supabase';

/**
 * Подписка на письма mono. из подвала сайта.
 *
 * Клиент присылает только email. Запись идёт с service_role в таблицу
 * newsletter_subscribers (миграция 012_newsletter.sql), поэтому браузер не
 * получает доступа к базе и не может прочитать чужие адреса.
 *
 * Rate limit мягкий: 3 попытки за 10 минут на IP. Он защищает от перебора и
 * случайных повторных кликов, но не мешает подписаться с одного устройства
 * нескольким адресам.
 */

export const runtime = 'nodejs';

const schema = z.object({
  email: z.email('Проверьте адрес — в нём опечатка.').max(254),
});

const RATE_LIMIT = { windowMs: 10 * 60 * 1000, max: 3 };

function ipOf(req: NextRequest): string {
  const forwarded = req.headers.get('x-forwarded-for');
  return forwarded?.split(',')[0]?.trim() || req.headers.get('x-real-ip') || 'unknown';
}

export async function POST(req: NextRequest) {
  const ip = ipOf(req);
  const limit = await checkRateLimit(`newsletter:${ip}`, RATE_LIMIT);
  if (limit.limited) {
    return NextResponse.json(
      { ok: false, error: 'Слишком много попыток. Попробуйте через несколько минут.' },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfter) } },
    );
  }

  let payload: unknown;
  try {
    payload = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: 'Некорректный запрос.' }, { status: 400 });
  }

  const parsed = schema.safeParse(payload);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Проверьте email.' },
      { status: 400 },
    );
  }

  const client = serviceClient();
  if (!client) {
    console.error('[newsletter] SUPABASE_URL / SUPABASE_SERVICE_KEY не заданы');
    return NextResponse.json(
      { ok: false, error: 'Сервис подписки временно недоступен.' },
      { status: 503 },
    );
  }

  // Повторный адрес не считается ошибкой: человек мог забыть, что уже подписан.
  // upsert с ignoreDuplicates оставляет первую запись и её дату без изменений.
  const { error } = await client
    .from('newsletter_subscribers')
    .upsert({ email: parsed.data.email, source: 'footer' }, { onConflict: 'email', ignoreDuplicates: true });

  if (error) {
    console.error('[newsletter] insert failed:', error.message);
    return NextResponse.json(
      { ok: false, error: 'Не удалось оформить подписку. Попробуйте позже.' },
      { status: 503 },
    );
  }

  return NextResponse.json({ ok: true });
}
