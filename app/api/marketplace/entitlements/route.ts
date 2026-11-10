import { NextResponse, type NextRequest } from 'next/server';

import { accountByToken } from '@/lib/accounts/server';
import { accountTokenFromRequest } from '@/lib/accounts/request-session';
import { listCatalog } from '@/lib/marketplace/catalog';
import { capabilitiesFor } from '@/lib/marketplace/capabilities';
import { listInstalls } from '@/lib/marketplace/entitlements';
import { getOsCredits } from '@/lib/marketplace/subscriptions';
import { installIsUsable } from '@/lib/marketplace/types';

/**
 * GET /api/marketplace/entitlements — «Мои агенты» для кабинета.
 *
 * Отдаём только данные своего аккаунта: accountId берётся из сессии. Внутренние
 * поля runtime-роли (agent_id, prompt) не уходят — клиенту нужен продукт, тариф,
 * срок и лимиты.
 *
 * Истёкшая установка остаётся в ответе с `usable: false`: клиент должен видеть,
 * что доступ был и закончился, а не пустой экран.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const account = await accountByToken(await accountTokenFromRequest(request));
  if (!account) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в кабинет' }, { status: 401 });
  }

  try {
    const [installs, catalog, credits] = await Promise.all([
      listInstalls(account.id),
      listCatalog({ includeDraft: true, includeInactive: true }),
      getOsCredits(account.id).catch(() => null),
    ]);
    const byId = new Map(catalog.map((product) => [product.id, product]));

    const agents = installs
      // Agent OS — не «агент»: у него своя карточка на /pricing и в биллинге.
      .filter((install) => install.kind !== 'os')
      .map((install) => {
        const product = byId.get(install.productId);
        if (!product) return null;
        const tier = product.tiers.find((item) => item.tier === install.tier);
        if (!tier) return null;
        return { install, product, tier };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);

    /*
     * Квота теперь одна на аккаунт — общий пул Agent OS (1000/мес), а не
     * счётчик каждого агента. Поэтому `usage` одинаков для всех карточек;
     * лимит пула приходит из `getOsCredits`, а не из тарифа агента.
     */
    const usage = credits
      ? {
          usedRuns: credits.used,
          limitRuns: credits.limit,
          periodStart: credits.periodDate,
        }
      : null;

    const withUsage = agents.map(({ install, product, tier }) => ({
      product: {
        id: product.id,
        slug: product.slug,
        category: product.category,
        icon: product.icon,
        copy: product.copy,
        version: product.version,
        status: product.status,
        deliveryMode: product.deliveryMode,
        kind: product.kind,
      },
      tier: {
        tier: tier.tier,
        title: tier.title,
        termDays: tier.termDays,
        features: tier.features,
        limits: tier.limits,
      },
      status: install.status,
      source: install.source,
      startedAt: install.startedAt,
      expiresAt: install.expiresAt,
      usable: installIsUsable(install),
      capabilities: capabilitiesFor(install.tier),
      usage,
    }));

    const response = NextResponse.json({ ok: true, agents: withUsage });
    response.headers.set('cache-control', 'no-store');
    return response;
  } catch (error) {
    console.error(
      '[api/marketplace/entitlements]',
      error instanceof Error ? error.message : error,
    );
    return NextResponse.json(
      { ok: false, error: 'Не удалось прочитать подключённых агентов' },
      { status: 500 },
    );
  }
}
