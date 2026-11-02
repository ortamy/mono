import { NextResponse, type NextRequest } from 'next/server';

import { accountByToken } from '@/lib/accounts/server';
import { accountTokenFromRequest } from '@/lib/accounts/request-session';
import { featureUnlocked } from '@/lib/agents/intelligence';
import { readArtifacts } from '@/lib/intelligence/artifacts';

/**
 * GET /api/dashboard/intelligence — клиентские артефакты уровня интеллекта.
 *
 * Tenant-scoping: аккаунт берётся из сессии, `accountId` из запроса не читается
 * вовсе. Гейт по уровню — на сервере: если Mindful не оплачен, наблюдения
 * аудита не уходят даже в ответе (не только прячутся в UI). Конкурентные
 * заметки — Super Smart.
 *
 * Ответ всегда содержит `level` и `locked`, чтобы кабинет показал апселл, а не
 * пустую карточку: отсутствие артефакта и отсутствие права — разные вещи.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const account = await accountByToken(await accountTokenFromRequest(request));
  if (!account) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в кабинет' }, { status: 401 });
  }

  const level = account.intelligenceLevel ?? 'standard';
  const visualUnlocked = featureUnlocked(level, 'visual-audit');
  const competitorsUnlocked = featureUnlocked(level, 'competitor-analysis');

  try {
    const artifacts = await readArtifacts(account.id);
    const response = NextResponse.json({
      ok: true,
      level,
      available: artifacts.available,
      visualAudit: visualUnlocked ? artifacts.visualAudit : null,
      competitors: competitorsUnlocked ? artifacts.competitors : [],
      updatedAt: artifacts.updatedAt,
      locked: {
        visualAudit: !visualUnlocked,
        competitors: !competitorsUnlocked,
      },
    });
    response.headers.set('cache-control', 'no-store');
    return response;
  } catch (error) {
    console.warn(
      '[api/dashboard/intelligence] read failed:',
      error instanceof Error ? error.message.slice(0, 200) : error,
    );
    return NextResponse.json(
      { ok: false, error: 'Не удалось загрузить материалы аудита' },
      { status: 500 },
    );
  }
}
