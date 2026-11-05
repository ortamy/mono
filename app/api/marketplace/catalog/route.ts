import { NextResponse } from 'next/server';

import { listCatalog } from '@/lib/marketplace/catalog';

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
      products: products.map((product) => ({
        id: product.id,
        slug: product.slug,
        category: product.category,
        featured: product.featured,
        icon: product.icon,
        coverUrl: product.coverUrl,
        copy: product.copy,
        version: product.version,
        tiers: product.tiers.map((tier) => ({
          tier: tier.tier,
          title: tier.title,
          priceUsd: tier.priceUsd,
          currency: tier.currency,
          termDays: tier.termDays,
          features: tier.features,
          limits: {
            runsPerMonth: tier.limits.runsPerMonth,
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
