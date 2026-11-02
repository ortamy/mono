import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

import { adminRequestLogin } from '@/lib/admin/auth';
import { logAdminAction } from '@/lib/admin/audit';
import { AccountError, accountById, setIntelligenceLevel } from '@/lib/accounts/server';

/**
 * POST /api/admin/accounts/intelligence — выдать или снять уровень интеллекта.
 *
 * Отдельный роут, а не поле в активации тарифа: тариф — это подписка со сроком,
 * уровень — аддон к глубине анализа. Смешав их в одном PATCH, админ, продавая
 * Mindful, случайно продлевал бы подписку на месяц.
 *
 * Уровень — денежная сущность: клиент не может поставить его себе сам, поэтому
 * роут живёт под админской кукой, а не под сессией кабинета. `level = null`
 * сбрасывает аддон и возвращает уровень, выведенный из сегмента кабинета.
 *
 * Платёж здесь не создаётся: в Phase A аддон продаётся по счёту, как контракты
 * Agent OS, а книга выручки ведётся отдельно. Когда появится self-serve SKU,
 * сюда добавится paymentId — но не раньше, чем в каталоге появится аддон.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const schema = z.object({
  accountId: z.string().uuid('Некорректный id аккаунта'),
  level: z.enum(['standard', 'mindful', 'super-smart']).nullable(),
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
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Проверьте данные уровня' },
      { status: 400 },
    );
  }

  const { accountId } = parsed.data;
  const level = parsed.data.level;

  try {
    const before = await accountById(accountId);
    if (!before) {
      return NextResponse.json({ ok: false, error: 'Аккаунт не найден' }, { status: 404 });
    }

    const updated = await setIntelligenceLevel(accountId, level);

    await logAdminAction({
      actor,
      action: 'intelligence_level_set',
      entityType: 'account',
      entityId: accountId,
      details: {
        from: before.intelligenceLevelPurchased ?? null,
        to: level,
      },
    });

    const response = NextResponse.json({
      ok: true,
      account: {
        id: updated.id,
        intelligenceLevel: updated.intelligenceLevel,
        intelligenceLevelPurchased: updated.intelligenceLevelPurchased ?? null,
      },
    });
    response.headers.set('cache-control', 'no-store');
    return response;
  } catch (error) {
    if (error instanceof AccountError) {
      return NextResponse.json({ ok: false, error: error.message }, { status: error.status });
    }
    console.error(
      '[api/admin/intelligence]',
      error instanceof Error ? error.message : error,
    );
    return NextResponse.json(
      { ok: false, error: 'Не удалось обновить уровень интеллекта' },
      { status: 500 },
    );
  }
}
