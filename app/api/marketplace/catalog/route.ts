import { NextResponse } from 'next/server';

import { bundleSavings } from '@/lib/marketplace/bundle';
import { listCatalog } from '@/lib/marketplace/catalog';
import { blockbeeConfigured } from '@/lib/payments/blockbee';

/**
 * GET /api/marketplace/catalog — публичный каталог.
 *
 * Отдаём только `live` продукты и активные тарифы: черновики и снятые с
 * продажи тарифы не должны утекать в клиентский JSON. Цены — часть публичного
 * оффера, поэтому они здесь есть; внутренние промпты и agent_id не отдаём.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const products = await listCatalog();
    const response = NextResponse.json({
      ok: true,
      /*
       * Доступность методов считает сервер. Иначе витрина показала бы «крипту»
       * на инстансе без ключа BlockBee и предложила кнопку, которая отвечает
       * 503. Банк доступен всегда: заказ создаётся и ждёт подтверждения админа
       * даже без заданных реквизитов.
       */
      methods: { crypto: blockbeeConfigured(), bank: true },
      products: products.map((product) => {
        const standardTier = product.tiers.find((tier) => tier.tier === 'standard') ?? null;
        const savings =
          product.kind === 'bundle'
            ? bundleSavings(product.bundleItems ?? [], standardTier?.priceUsd ?? 0)
            : null;

        return {
          id: product.id,
          slug: product.slug,
          // false — карточка «скоро» или сломанный seed без runtime-роли.
          // Связка исполняется компонентами, поэтому runtime-роли у неё нет,
          // но продавать её можно.
          installable: Boolean(product.agentId || product.agentSlug || product.kind === 'bundle'),
          category: product.category,
          featured: product.featured,
          icon: product.icon,
          coverUrl: product.coverUrl,
          copy: product.copy,
          version: product.version,
          // Витрина ставит по этой дате бейдж NEW; без неё «новинку» пришлось бы
          // угадывать по version, а версия к дате публикации не привязана.
          createdAt: product.createdAt,
          kind: product.kind,
          deliveryMode: product.deliveryMode,
          sortOrder: product.sortOrder,
          /*
           * Состав и экономия — только для связки и только если экономия
           * положительная. Отрицательная «выгода» не должна попасть в JSON.
           */
          bundle:
            product.kind === 'bundle' && savings
              ? {
                  items: (product.bundleItems ?? []).map((item) => ({
                    slug: item.slug,
                    name: item.name,
                    category: item.category,
                    icon: item.icon,
                    priceUsd: item.priceUsd,
                    position: item.position,
                  })),
                  listTotalUsd: savings.listTotalUsd,
                  saveUsd: savings.saveUsd,
                  savePercent: savings.savePercent,
                }
              : null,
          tiers: product.tiers.map((tier) => ({
            tier: tier.tier,
            title: tier.title,
            priceUsd: tier.priceUsd,
            currency: tier.currency,
            termDays: tier.termDays,
            features: tier.features,
            // Лимиты отдаём целиком: карточка тарифа печатает их списком, и
            // урезанный набор заставлял бы модалку врать о тарифе.
            limits: {
              runsPerMonth: tier.limits.runsPerMonth,
              safetyRunsPerDay: tier.limits.safetyRunsPerDay,
              maxPagesPerRun: tier.limits.maxPagesPerRun,
              maxOutputTokens: tier.limits.maxOutputTokens,
              artifacts: tier.limits.artifacts,
              modes: tier.limits.modes,
            },
          })),
        };
      }),
    });
    // Каталог меняется редко; короткий кэш снимает нагрузку с БД на витрине.
    response.headers.set('cache-control', 'public, s-maxage=60, stale-while-revalidate=300');
    return response;
  } catch (error) {
    console.error(
      '[api/marketplace/catalog]',
      error instanceof Error ? error.message : error,
    );
    return NextResponse.json({ ok: false, error: 'Не удалось прочитать каталог' }, { status: 500 });
  }
}
