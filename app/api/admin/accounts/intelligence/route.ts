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
  /**
   * `YYYY-MM-DD` (действует до конца дня, UTC) или ISO-дата. `null` — снять
   * срок, `undefined` — не менять (при смене уровня сохраняем прежний срок).
   */
  expiresAt: z.string().trim().max(40).nullable().optional(),
});

/** Дата из админки → ISO на конце дня. Ошибка — 400, а не молчаливый сброс. */
function normalizeExpiry(raw: string | null | undefined): { ok: true; value: string | null } | { ok: false } {
  if (raw === null) return { ok: true, value: null };
  if (raw === undefined) return { ok: true, value: null };
  const value = raw.trim();
  if (!value) return { ok: true, value: null };

  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
  const parsed = Date.parse(dateOnly ? `${value}T23:59:59.999Z` : value);
  if (Number.isNaN(parsed)) return { ok: false };
  return { ok: true, value: new Date(parsed).toISOString() };
}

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
  const expiry = normalizeExpiry(parsed.data.expiresAt);
  if (!expiry.ok) {
    return NextResponse.json(
      { ok: false, error: 'Срок действия должен быть датой YYYY-MM-DD или ISO' },
      { status: 400 },
    );
  }

  try {
    const before = await accountById(accountId);
    if (!before) {
      return NextResponse.json({ ok: false, error: 'Аккаунт не найден' }, { status: 404 });
    }

    // Явный `null` — снять срок; отсутствие поля — сохранить прежний. Сброс
    // уровня всегда обнуляет и срок: аддона больше нет.
    const expiresAt =
      level === null
        ? null
        : parsed.data.expiresAt === undefined
          ? before.intelligenceExpiresAt ?? null
          : expiry.value;

    const updated = await setIntelligenceLevel(accountId, level, expiresAt);

    await logAdminAction({
      actor,
      action: 'intelligence_level_set',
      entityType: 'account',
      entityId: accountId,
      details: {
        from: before.intelligenceLevelPurchased ?? null,
        to: level,
        expiresFrom: before.intelligenceExpiresAt ?? null,
        expiresTo: expiresAt,
      },
    });

    const response = NextResponse.json({
      ok: true,
      account: {
        id: updated.id,
        intelligenceLevel: updated.intelligenceLevel,
        intelligenceLevelPurchased: updated.intelligenceLevelPurchased ?? null,
        intelligenceExpiresAt: updated.intelligenceExpiresAt ?? null,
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
