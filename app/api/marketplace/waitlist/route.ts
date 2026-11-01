import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { checkRateLimit } from '@/lib/rate-limit';
import { serviceClient } from '@/lib/store/supabase';

/**
 * Лист ожидания Agent Marketplace.
 *
 * Публичная форма собирает только email: имя и телефон здесь не нужны, поэтому
 * заявка пишется не в `landing_leads` (там `name`/`phone` обязательны и живёт
 * воронка продаж), а в отдельную `marketplace_waitlist` (миграция 061).
 *
 * Безопасность: публичный write-роут без авторизации по дизайну, поэтому вход
 * ограничен zod-схемой (email ≤ 254), rate-limit по IP и service_role на
 * сервере. RLS в таблице включён без политик — снаружи она недоступна.
 * Повторный email не ошибка: upsert с ignoreDuplicates оставляет первую запись.
 */

export const runtime = 'nodejs';

const schema = z.object({
  email: z.email('Проверьте адрес — в нём опечатка.').max(254),
  // Локаль страницы, с которой пришла заявка: помогает разделить RU/EN-воронки.
  locale: z.enum(['ru', 'en']).optional().default('ru'),
});

/** Мягкий лимит: один IP — не чаще 5 заявок в 10 минут. */
const RATE_LIMIT = { windowMs: 10 * 60 * 1000, max: 5 };

function ipOf(req: NextRequest): string {
  const forwarded = req.headers.get('x-forwarded-for');
  return forwarded?.split(',')[0]?.trim() || req.headers.get('x-real-ip') || 'unknown';
}

export async function POST(req: NextRequest) {
  const ip = ipOf(req);
  const limit = await checkRateLimit(`marketplace-waitlist:${ip}`, RATE_LIMIT);
  if (limit.limited) {
    return NextResponse.json(
      { ok: false, error: 'Слишком много попыток. Попробуйте позже.' },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfter) } },
    );
  }

  let payload: unknown;
  try {
    payload = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: 'Некорректный JSON' }, { status: 400 });
  }

  const parsed = schema.safeParse(payload);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return NextResponse.json(
      { ok: false, error: first?.message ?? 'Проверьте email' },
      { status: 400 },
    );
  }

  const client = serviceClient();
  if (!client) {
    console.error('[marketplace/waitlist] SUPABASE_URL / SUPABASE_SERVICE_KEY не заданы');
    return NextResponse.json(
      { ok: false, error: 'Сервис листа ожидания временно недоступен.' },
      { status: 503 },
    );
  }

  // Email нормализуем в нижний регистр, чтобы `Foo@x.com` и `foo@x.com` не
  // создавали две строки: unique-констрейнт в таблице — на `email`.
  const { error } = await client
    .from('marketplace_waitlist')
    .upsert(
      { email: parsed.data.email.toLowerCase(), locale: parsed.data.locale, source: 'marketplace_landing' },
      { onConflict: 'email', ignoreDuplicates: true },
    );

  if (error) {
    console.error('[marketplace/waitlist] insert failed:', error.message);
    return NextResponse.json(
      { ok: false, error: 'Не удалось записать. Попробуйте позже.' },
      { status: 503 },
    );
  }

  return NextResponse.json({ ok: true });
}
