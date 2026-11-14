import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

import { isAdminRequest } from '@/lib/admin/auth';
import { ADMIN_X402_STATUSES } from '@/lib/admin/types';
import { listX402Payments, X402PaymentStoreError } from '@/lib/admin/x402-payments';

/**
 * POST /api/admin/x402-payments — журнал x402-платежей для вкладки «Платежи».
 *
 * Отдельный роут, а не часть `/api/admin/payments`: книга заказов (`orders`) и
 * журнал агентских платежей (`x402_payments`, миграция 126) — разные источники
 * правды, и падение одного не должно гасить другой. Период приходит тем же
 * `days`, что и у заказов, чтобы кнопка «Обновить» и переключатель периода
 * обновляли оба блока одним действием.
 *
 * Ответ — только DTO из `lib/admin/x402-payments`: ни ключей, ни текстов
 * ошибок Supabase наружу не отдаём.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const schema = z.object({
  /** 0 — всё время. Ограничено сверху: больше года админке не нужно. */
  days: z.number().int().min(0).max(366).optional(),
  limit: z.number().int().min(1).max(500).optional(),
  status: z.enum(ADMIN_X402_STATUSES).optional(),
});

export async function POST(request: NextRequest) {
  // Guard первым: до чтения тела, фильтров и Supabase. Иначе забытый guard
  // отдаёт журнал агентских платежей любому, кто знает URL.
  if (!isAdminRequest(request)) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в админку' }, { status: 401 });
  }

  let payload: unknown = {};
  try {
    payload = await request.json();
  } catch {
    payload = {};
  }

  const parsed = schema.safeParse(payload ?? {});
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Проверьте фильтры' },
      { status: 400 },
    );
  }

  try {
    const result = await listX402Payments(parsed.data);

    const response = NextResponse.json({
      ok: true,
      payments: result.payments,
      summary: result.summary,
      available: result.available,
    });
    response.headers.set('cache-control', 'no-store');
    return response;
  } catch (error) {
    if (error instanceof X402PaymentStoreError) {
      // MISSING_TABLE — не 500 «что-то сломалось», а конкретное действие:
      // применить миграцию 126. UI покажет текст как есть.
      console.error('[api/admin/x402-payments]', error.message);
      const response = NextResponse.json(
        { ok: false, error: error.message },
        { status: error.code === 'MISSING_TABLE' ? 503 : 500 },
      );
      response.headers.set('cache-control', 'no-store');
      return response;
    }

    console.error(
      '[api/admin/x402-payments]',
      error instanceof Error ? error.message : error,
    );
    const response = NextResponse.json(
      { ok: false, error: 'Не удалось прочитать журнал x402' },
      { status: 500 },
    );
    response.headers.set('cache-control', 'no-store');
    return response;
  }
}
