import { NextResponse } from 'next/server';
import { z } from 'zod';

import { accountByToken } from '@/lib/accounts/server';
import { fetchBusySlots } from '@/lib/integrations/calendar';
import { deliverLeadWebhook } from '@/lib/integrations/webhook';

/**
 * Проверка интеграций из кабинета.
 *
 * Два действия, обе — только для владельца сессии:
 *   - webhook-test: отправить тестовую заявку на сохранённый URL и показать
 *     статус ответа. Без этого «сохранено» ничего не доказывает: клиент не
 *     видит, доходит ли запрос;
 *   - ics-check: скачать календарь и вернуть, сколько занятых интервалов
 *     удалось прочитать. Кнопка «Проверить календарь» в панели.
 *
 * URL берётся из аккаунта, а не из тела запроса: иначе роут стал бы открытым
 * SSRF-прокси «сходи куда скажу» от имени авторизованного пользователя.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function tokenFrom(request: Request): string | null {
  const header = request.headers.get('authorization') || '';
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match ? match[1].trim() : null;
}

const bodySchema = z.object({
  action: z.enum(['webhook-test', 'ics-check']),
});

export async function POST(request: Request) {
  const account = await accountByToken(tokenFrom(request));
  if (!account) {
    return NextResponse.json({ error: 'Сессия не найдена — войдите заново' }, { status: 401 });
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: 'Ожидается JSON' }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(payload);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Неизвестное действие' }, { status: 400 });
  }

  if (parsed.data.action === 'webhook-test') {
    if (!account.webhookUrl) {
      return NextResponse.json({ error: 'Сначала сохраните URL вебхука' }, { status: 400 });
    }

    const today = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Tbilisi',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());

    const delivery = await deliverLeadWebhook(account.webhookUrl, {
      name: 'Тестовая заявка',
      phone: '+995 000 000 000',
      date: today,
      time: '12:00',
      service: 'Проверка интеграции mono.',
    });

    return NextResponse.json({
      ok: delivery.ok,
      status: delivery.status ?? null,
      error: delivery.error ?? null,
    });
  }

  if (!account.icsUrl) {
    return NextResponse.json({ error: 'Сначала сохраните ссылку на календарь' }, { status: 400 });
  }

  const busy = await fetchBusySlots(account.icsUrl, { force: true, days: 14 });
  if (!busy.ok) {
    return NextResponse.json({ ok: false, error: busy.error ?? 'Не удалось прочитать календарь' }, { status: 200 });
  }

  const busyDays = Object.entries(busy.byDate)
    .slice(0, 5)
    .map(([date, ranges]) => ({ date, ranges }));

  return NextResponse.json({
    ok: true,
    events: busy.events,
    occurrences: busy.occurrences,
    busyDayCount: Object.keys(busy.byDate).length,
    busyDays,
  });
}
