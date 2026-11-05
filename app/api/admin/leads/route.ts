import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

import { isAdminRequest } from '@/lib/admin/auth';
import { listAccountsForAdmin } from '@/lib/accounts/server';
import { toAdminLeadRow, productOptionOf } from '@/lib/admin/lead-row';
import { listCatalog } from '@/lib/marketplace/catalog';
import { LEAD_SEGMENTS } from '@/lib/leads/segments';
import { listLeadsFiltered } from '@/lib/leads/server';
import type { AdminLeadProductOption, AdminLeadRow } from '@/lib/admin/types';

/**
 * POST /api/admin/leads — реальные заявки из таблицы `leads`.
 *
 * До этого роута заявки в интерфейсе не показывались вовсе: вкладка «Лиды»
 * была парсером чужих сайтов, а сами заявки существовали в виде счётчика
 * «N за 24 часа» и сообщений в Telegram. Потерянную заявку обнаружить было
 * нечем — а заявка это деньги клиента.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const schema = z.object({
  status: z.enum(['new', 'contacted', 'booked', 'won', 'lost']).optional(),
  /** Фильтр по сегменту (090). `unknown` — валидный сегмент, не «нет фильтра». */
  segment: z.enum(LEAD_SEGMENTS).optional(),
  /** Фильтр «все лиды на агента» (090). */
  productId: z.string().uuid().optional(),
  accountId: z.string().uuid().optional(),
  days: z.number().int().min(0).max(366).optional(),
  limit: z.number().int().min(1).max(2000).optional(),
});

export async function POST(request: NextRequest) {
  if (!isAdminRequest(request)) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в админку' }, { status: 401 });
  }

  let payload: unknown = {};
  try {
    payload = await request.json();
  } catch {
    payload = {};
  }

  const parsed = schema.safeParse(payload ?? {});
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Проверьте фильтры' },
      { status: 400 },
    );
  }

  try {
    // Каталог нужен и для имён в таблице, и для опций фильтра. Падение каталога
    // не должно скрывать заявки: имена останутся пустыми, slug — из атрибуции.
    const [leads, accounts, catalog] = await Promise.all([
      listLeadsFiltered(parsed.data),
      listAccountsForAdmin(),
      listCatalog({ includeDraft: true, includeInactive: true }).catch(() => []),
    ]);
    const byId = new Map(accounts.map((account) => [account.id, account]));
    const products: AdminLeadProductOption[] = catalog.map(productOptionOf);
    const productById = new Map(products.map((product) => [product.id, product]));

    const rows: AdminLeadRow[] = leads.map((lead) => {
      const account = lead.accountId ? byId.get(lead.accountId) : undefined;
      const product = lead.productId ? productById.get(lead.productId) : undefined;
      return toAdminLeadRow(lead, account, product);
    });

    const response = NextResponse.json({ ok: true, leads: rows, products });
    response.headers.set('cache-control', 'no-store');
    return response;
  } catch (error) {
    console.error('[api/admin/leads]', error instanceof Error ? error.message : error);
    return NextResponse.json({ ok: false, error: 'Не удалось прочитать заявки' }, { status: 500 });
  }
}
