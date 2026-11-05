import { NextResponse } from 'next/server';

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
      products: products.map((product) => ({
        id: product.id,
        slug: product.slug,
        // false — карточка «скоро» или сломанный seed без runtime-роли.
        installable: Boolean(product.agentId || product.agentSlug),
        category: product.category,
        featured: product.featured,
        icon: product.icon,
        coverUrl: product.coverUrl,
        copy: product.copy,
        version: product.version,
        // Витрина ставит по этой дате бейдж NEW; без неё «новинку» пришлось бы
        // угадывать по version, а версия к дате публикации не привязана.
        createdAt: product.createdAt,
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
      })),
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
