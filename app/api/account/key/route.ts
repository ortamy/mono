import { NextResponse } from 'next/server';

import { AccountError, accountByToken, rotateApiKey } from '@/lib/accounts/server';

/**
 * Перевыпуск API-ключа из настроек кабинета.
 *
 * Ключ меняется целиком: старый скрипт на сайте компании перестанет отвечать,
 * поэтому в интерфейсе действие подтверждается и рядом лежит новый сниппет.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const header = request.headers.get('authorization') || '';
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  const account = await accountByToken(match ? match[1].trim() : null);

  if (!account) {
    return NextResponse.json({ error: 'Сессия не найдена — войдите заново' }, { status: 401 });
  }

  try {
    return NextResponse.json({ ok: true, account: await rotateApiKey(account.id) });
  } catch (error) {
    if (error instanceof AccountError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error('[api/account/key]', error instanceof Error ? error.message : error);
    return NextResponse.json({ error: 'Не удалось перевыпустить ключ' }, { status: 500 });
  }
}
