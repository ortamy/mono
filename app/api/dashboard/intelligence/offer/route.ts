import { NextResponse, type NextRequest } from 'next/server';

import { accountByToken } from '@/lib/accounts/server';
import { accountTokenFromRequest } from '@/lib/accounts/request-session';
import { addonProducts } from '@/lib/payments/addons';
import { canBuyAddon } from '@/lib/payments/intelligence-activate';

/**
 * GET /api/dashboard/intelligence/offer — что из аддона можно купить.
 *
 * Цены живут в env, а не в клиентском бандле: их нельзя «подсмотреть» в JS и
 * нельзя забыть обновить вторую копию. Сервер решает и доступность уровня:
 * купить Mindful при активном Super Smart нельзя, а уровень, который уже дал
 * тариф, не продаётся повторно.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const account = await accountByToken(await accountTokenFromRequest(request));
  if (!account) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в кабинет' }, { status: 401 });
  }

  const products = addonProducts();

  const response = NextResponse.json({
    ok: true,
    available: products.length > 0,
    currentLevel: account.intelligenceLevel ?? 'standard',
    purchasedLevel: account.intelligenceLevelPurchased ?? null,
    expiresAt: account.intelligenceExpiresAt ?? null,
    levels: products.map((product) => {
      const check = canBuyAddon(account, product.level);
      return {
        level: product.level,
        title: product.title,
        priceUsd: product.amount,
        termDays: product.termDays,
        canBuy: check.allowed,
        renewal: check.renewal === true,
        reason: check.reason ?? null,
      };
    }),
  });
  response.headers.set('cache-control', 'no-store');
  return response;
}
