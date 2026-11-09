import { NextResponse } from 'next/server';

import { listCatalog } from '@/lib/marketplace/catalog';
import { toCatalogProductDto } from '@/lib/marketplace/dto';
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
      products: products.map(toCatalogProductDto),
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
