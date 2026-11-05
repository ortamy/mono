import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

import { markAeoFulfilled, type FulfillFailure, type FulfillResult } from '@/lib/admin/funnels';
import { withAdminPost } from '@/lib/admin/guard';

/**
 * POST /api/admin/funnels/fulfill — отметить гостевой AEO-счёт выполненным.
 *
 * Единственная запись, которую делает раздел «Воронки». Тело — только id
 * сессии: сумму и статус берём из БД, а не из браузера. Человек пишется в
 * `admin_actions` (`aeo_fulfilled`), потому что «отчёт отправлен» — обещание
 * клиенту, и его автор должен быть известен.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MESSAGES: Record<FulfillFailure, { status: number; error: string }> = {
  'bad-id': { status: 400, error: 'Некорректный идентификатор счёта' },
  storage: { status: 503, error: 'Хранилище недоступно: нужен Supabase' },
  // 409, а не 404: клиентский `post` считает 404 признаком статической сборки
  // и показал бы «API недоступен» вместо «счёт не найден».
  'not-found': { status: 409, error: 'Счёт не найден' },
  'already-fulfilled': { status: 409, error: 'Этот счёт уже отмечен выполненным' },
  'wrong-status': { status: 409, error: 'Отметить выполненным можно только оплаченный счёт' },
};

function readSessionId(body: unknown): string {
  if (!body || typeof body !== 'object') return '';
  const value = (body as Record<string, unknown>).sessionId;
  return typeof value === 'string' ? value.trim() : '';
}

export const POST = withAdminPost(async (request: NextRequest, login: string) => {
  let body: unknown = null;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: 'Ожидался JSON с sessionId' },
      { status: 400, headers: { 'cache-control': 'no-store' } },
    );
  }

  const sessionId = readSessionId(body);
  if (!sessionId) {
    return NextResponse.json(
      { ok: false, error: 'Укажите sessionId' },
      { status: 400, headers: { 'cache-control': 'no-store' } },
    );
  }

  const result: FulfillResult = await markAeoFulfilled(sessionId, login);

  if (!result.ok) {
    const reason = result.reason ?? 'storage';
    const mapped = MESSAGES[reason];
    return NextResponse.json(
      { ok: false, reason, error: mapped.error },
      { status: mapped.status, headers: { 'cache-control': 'no-store' } },
    );
  }

  return NextResponse.json(
    { ok: true, fulfilledAt: result.fulfilledAt ?? null },
    { headers: { 'cache-control': 'no-store' } },
  );
});
