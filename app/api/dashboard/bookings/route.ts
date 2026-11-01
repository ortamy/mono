import { NextResponse } from 'next/server';

import { accountByToken } from '@/lib/accounts/server';
import { accountTokenFromRequest } from '@/lib/accounts/request-session';
import { bookingOwnerKey, listBookingsForOwner } from '@/lib/bookings';

/**
 * GET /api/dashboard/bookings — подтверждённые записи текущего клиента.
 *
 * `bookings` (миграция 024) пишется виджетом, но до этого роута прочитать её
 * из кабинета было нечем: список «кто записан» существовал только в Telegram.
 * Отдаём только свой `owner_key` (`account:<id>`), персональные данные — их
 * же клиенты, не чужие.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const account = await accountByToken(await accountTokenFromRequest(request));
  if (!account) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в кабинет' }, { status: 401 });
  }

  const url = new URL(request.url);
  const rawLimit = Number(url.searchParams.get('limit') ?? 100);
  const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(Math.trunc(rawLimit), 1), 500) : 100;

  try {
    const bookings = await listBookingsForOwner(bookingOwnerKey({ accountId: account.id }), limit);
    const now = Date.now();

    return NextResponse.json(
      {
        ok: true,
        bookings: bookings.map((booking) => ({
          id: booking.id,
          clientName: booking.clientName,
          phone: booking.phone,
          service: booking.service,
          startTime: booking.startTime,
          endTime: booking.endTime,
          status: booking.status,
          createdAt: booking.createdAt,
          upcoming: Date.parse(booking.startTime) >= now,
        })),
      },
      { headers: { 'cache-control': 'no-store' } },
    );
  } catch (error) {
    console.warn(
      '[api/dashboard/bookings] failed:',
      error instanceof Error ? error.message.slice(0, 200) : error,
    );
    return NextResponse.json({ ok: false, error: 'Не удалось загрузить записи' }, { status: 500 });
  }
}
