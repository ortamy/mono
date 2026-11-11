import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

import { logAdminAction } from '@/lib/admin/audit';
import {
  AeoStorageError,
  createAeoReport,
  findAeoReportByOrderId,
  listAeoReportOrderIds,
} from '@/lib/admin/aeo/reports';
import {
  profileForProductSlug,
  profileIdForProductSlug,
} from '@/lib/admin/aeo/profiles';
import { accountByToken } from '@/lib/accounts/server';
import { accountTokenFromRequest } from '@/lib/accounts/request-session';
import {
  findOrderById,
  listMarketplaceOrders,
  updateMarketplaceOrder,
} from '@/lib/marketplace/orders';
import { isOneTimeProduct } from '@/lib/marketplace/purchase-mode';
import type { MarketplaceOrder } from '@/lib/marketplace/types';
import {
  hasPublicHostname,
  IntegrationUrlError,
  isPrivateHostname,
} from '@/lib/integrations/url-policy';
import { normalizeAuditUrl } from '@/lib/site-facts/fetch';
import { escapeHtml, sendTelegram } from '@/lib/telegram';
import { checkRateLimit } from '@/lib/rate-limit';

/**
 * POST /api/dashboard/marketplace/aeo-request — заявка на разовый AEO-отчёт.
 *
 * После перехода на разовую покупку это не «бриф в Telegram», а создание
 * **pending-отчёта**, привязанного к оплаченному заказу:
 *   1. сессия + entitlement `aeo-auditor`;
 *   2. выбор оплаченного заказа: явный `orderId` из тела или самый старый
 *      оплаченный AEO-заказ без отчёта (повторные покупки не теряются);
 *   3. `order_id` уже использован → 403 «Вы уже использовали эту покупку»;
 *   4. сайт берётся из `orders.site_url` (а не переписывается клиентом);
 *   5. создаётся `aeo_reports` со статусом `pending`, `account_id` и `order_id`.
 *
 * Уникальность держит `aeo_reports_order_uidx`: второй отчёт по тому же заказу
 * невозможен даже при гонке. Проверка в коде нужна только для человеческого 403.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

const requestSchema = z.object({
  /** Необязателен: если сайт уже сохранён в заказе, клиент его не вводит. */
  url: z.string().trim().min(3, 'Укажите адрес сайта').max(500, 'Адрес слишком длинный').optional(),
  /** Явный заказ для повторных покупок; без него берём самый старый неиспользованный. */
  orderId: z.string().uuid('Некорректный orderId').optional(),
  /**
   * Товар, из карточки которого пришёл бриф (`aeo-auditor`, `web3-trust-audit`).
   * Без него два разовых SKU одного аккаунта могли бы перепутать заказы:
   * заявка с карточки Web3 не должна расходовать оплаченный AEO-заказ.
   */
  productSlug: z.string().trim().max(64, 'Слишком длинный slug').optional(),
  competitors: z
    .array(z.string().trim().min(1, 'Пустой адрес конкурента').max(500, 'Адрес слишком длинный'))
    .max(10, 'Слишком много конкурентов')
    .optional(),
  note: z.string().trim().max(1000, 'Комментарий слишком длинный').optional(),
});

/** Один аккаунт — не чаще пяти заявок в час: защита от повторного клика. */
const RATE_LIMIT = { windowMs: 60 * 60 * 1000, max: 5 };

const MAX_COMPETITORS = 3;

/** Статусы заказа, при которых отчёт можно создавать. */
const PAID_STATUSES: readonly string[] = ['paid', 'granted', 'fulfilled'];

/**
 * Публичный http(s)-адрес для прогона.
 *
 * `normalizeAuditUrl` (тот же, что у `/api/aeo-agent/run`) оставляет http как
 * есть: клиника может жить без сертификата, и отказывать ей на этапе заявки
 * незачем. Приватные и односоставные хосты отсекаем здесь, чтобы в отчёт и
 * Telegram не попадал мусор.
 */
function publicSite(raw: string): string {
  const normalized = normalizeAuditUrl(raw);
  const url = new URL(normalized);
  if (isPrivateHostname(url.hostname)) {
    throw new IntegrationUrlError('Внутренние адреса и частные сети запрещены.', 'private_host');
  }
  if (!hasPublicHostname(url.hostname)) {
    throw new IntegrationUrlError('Нужен домен, например clinic.ge.', 'invalid_host');
  }
  url.hash = '';
  return url.toString();
}

function originOf(url: string): string {
  try {
    return new URL(url).origin;
  } catch {
    return url;
  }
}

/**
 * Разовый аудит: AEO-аудитор или Web3 Trust Audit. Источник — общий список
 * `ONE_TIME_PRODUCT_SLUGS`, а не сравнение слага в каждом роуте.
 */
function isOneTimeOrder(order: MarketplaceOrder): boolean {
  return isOneTimeProduct(order.skuId);
}

/**
 * Заказ именно того товара, с карточки которого пришёл бриф.
 *
 * Без `productSlug` (старый клиент) пропускаем любой разовый заказ: поведение
 * до появления второго SKU должно остаться прежним.
 */
function matchesProduct(order: MarketplaceOrder, productSlug: string | undefined): boolean {
  if (!productSlug) return true;
  return order.skuId === productSlug;
}

function isPaidOrder(order: MarketplaceOrder): boolean {
  return PAID_STATUSES.includes(order.status);
}

/**
 * Самый старый оплаченный заказ нужного разового SKU, по которому ещё нет
 * отчёта.
 *
 * `listMarketplaceOrders` отдаёт новые первыми; сортируем по возрастанию,
 * чтобы повторные покупки использовались по очереди, а не «последняя всегда».
 */
async function findOldestUnusedOrder(
  accountId: string,
  productSlug?: string,
): Promise<{
  order: MarketplaceOrder | null;
  hadPaidOrders: boolean;
}> {
  const orders = await listMarketplaceOrders({ accountId, limit: 200 });
  const candidates = orders
    .filter(
      (order) =>
        isOneTimeOrder(order) && isPaidOrder(order) && matchesProduct(order, productSlug),
    )
    .sort((left, right) => left.createdAt.localeCompare(right.createdAt));

  if (candidates.length === 0) return { order: null, hadPaidOrders: false };

  const used = new Set(await listAeoReportOrderIds(accountId));
  return {
    order: candidates.find((order) => !used.has(order.id)) ?? null,
    hadPaidOrders: true,
  };
}

function json(body: unknown, status = 200): NextResponse {
  const response = NextResponse.json(body, { status });
  response.headers.set('cache-control', 'no-store');
  return response;
}

function storageStatus(error: AeoStorageError): number {
  if (error.code === 'invalid_input') return 400;
  if (error.code === 'unconfigured' || error.code === 'migration_required') return 503;
  return 500;
}

export async function POST(request: NextRequest) {
  const account = await accountByToken(await accountTokenFromRequest(request));
  if (!account) {
    return json({ ok: false, error: 'Требуется вход в кабинет' }, 401);
  }

  // Блокировка аккаунта закрывает и заявки: иначе заблокированный клиент
  // продолжал бы создавать работу студии.
  if (account.blocked) {
    return json(
      { ok: false, error: 'Аккаунт заблокирован администратором', code: 'blocked' },
      403,
    );
  }

  const limit = await checkRateLimit(`aeo-request:${account.id}`, RATE_LIMIT);
  if (limit.limited) {
    return json(
      { ok: false, error: 'Слишком много заявок подряд — попробуйте позже' },
      429,
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    return json(
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Проверьте заявку' },
      400,
    );
  }

  try {
    /*
     * 1. Заказ. Явный orderId проверяем на владельца/SKU/оплату; без него
     *    выбираем самый старый оплаченный и ещё не использованный.
     */
    let order: MarketplaceOrder | null = null;

    if (parsed.data.orderId) {
      const found = await findOrderById(parsed.data.orderId);
      if (!found || found.accountId !== account.id) {
        return json(
          { ok: false, code: 'order-not-found', error: 'Заказ не найден' },
          404,
        );
      }
      if (!isOneTimeOrder(found) || !matchesProduct(found, parsed.data.productSlug)) {
        return json(
          {
            ok: false,
            code: 'order-not-aeo',
            error: 'Этот заказ не на аудит',
          },
          400,
        );
      }
      if (!isPaidOrder(found)) {
        return json(
          {
            ok: false,
            code: 'order-not-paid',
            error: 'Заказ ещё не оплачен',
          },
          403,
        );
      }
      order = found;
    } else {
      const resolved = await findOldestUnusedOrder(account.id, parsed.data.productSlug);
      if (!resolved.order) {
        return json(
          {
            ok: false,
            code: resolved.hadPaidOrders ? 'order-used' : 'no-order',
            error: resolved.hadPaidOrders
              ? 'Вы уже использовали эту покупку'
              : 'Нет оплаченного заказа на аудит',
          },
          403,
        );
      }
      order = resolved.order;
    }

    /*
     * 2. Один заказ = один отчёт. Проверка до вставки — человеческий 403 с
     *    reportId; гонку всё равно режет UNIQUE-индекс.
     */
    const existing = await findAeoReportByOrderId(order.id);
    if (existing) {
      return json(
        {
          ok: false,
          code: 'order-used',
          error: 'Вы уже использовали эту покупку',
          reportId: existing.id,
        },
        403,
      );
    }

    /*
     * 3. Сайт: оплаченный заказ сильнее тела запроса. Клиент не должен
     *    сканировать другой сайт под чужим/старым заказом.
     */
    const rawSite = order.siteUrl?.trim() || parsed.data.url?.trim() || '';
    if (!rawSite) {
      return json(
        {
          ok: false,
          code: 'url-required',
          field: 'url',
          error: 'Укажите сайт: в заказе он не сохранён',
        },
        400,
      );
    }

    let siteUrl: string;
    try {
      siteUrl = publicSite(rawSite);
    } catch (error) {
      const message =
        error instanceof IntegrationUrlError ? error.message : 'Некорректный адрес сайта';
      return json({ ok: false, code: 'bad-url', field: 'url', error: message }, 400);
    }

    const siteOrigin = originOf(siteUrl);
    const seen = new Set<string>([siteOrigin]);
    const competitors: string[] = [];
    const skipped: Array<{ input: string; reason: string }> = [];

    for (const raw of parsed.data.competitors ?? []) {
      try {
        const normalized = publicSite(raw);
        const origin = originOf(normalized);
        if (origin === siteOrigin) {
          skipped.push({ input: raw, reason: 'own_site' });
          continue;
        }
        if (seen.has(origin)) {
          skipped.push({ input: raw, reason: 'duplicate' });
          continue;
        }
        if (competitors.length >= MAX_COMPETITORS) {
          skipped.push({ input: raw, reason: 'limit' });
          continue;
        }
        seen.add(origin);
        competitors.push(normalized);
      } catch {
        skipped.push({ input: raw, reason: 'invalid_url' });
      }
    }

    /*
     * 4. Сайт из тела мог прийти для старого заказа без site_url. Дозаписываем
     *    его в заказ, чтобы админ и уведомление видели тот же адрес. Ошибка
     *    записи не отменяет отчёт: site_url уже есть в самом отчёте.
     */
    if (!order.siteUrl) {
      await updateMarketplaceOrder(order.id, { siteUrl }).catch((error: unknown) => {
        console.warn(
          '[api/dashboard/marketplace/aeo-request] order site_url update failed:',
          error instanceof Error ? error.message.slice(0, 200) : error,
        );
      });
    }

    const company = account.clinicName.trim() || account.email;

    /*
     * 5. Создаём pending-отчёт. `createAeoReport` сам проверяет order_id и
     *    дедупит по заказу; `deduped` здесь означает только гонку. Профиль
     *    отчёта — из оплаченного товара: заявка с карточки Web3 не должна
     *    получить AEO-лицо.
     */
    const profile = profileForProductSlug(order.skuId);
    const created = await createAeoReport({
      siteUrl,
      siteOrigin,
      clientLabel: company,
      competitorUrls: competitors,
      accountId: account.id,
      orderId: order.id,
      profile: profileIdForProductSlug(order.skuId),
      createdBy: 'client',
    });

    if (created.deduped) {
      return json(
        {
          ok: false,
          code: 'order-used',
          error: 'Вы уже использовали эту покупку',
          reportId: created.report.id,
        },
        403,
      );
    }

    const reportId = created.report.id;

    /*
     * 6. Уведомление студии — best-effort. Отчёт уже создан, поэтому Telegram
     *    или audit log не могут «потерять» заявку и не дают 503.
     */
    const lines = [
      `🧭 <b>Заявка на ${escapeHtml(profile.name.ru)}</b>`,
      `Аккаунт: <b>${escapeHtml(company)}</b> · ${escapeHtml(account.email)}`,
      `Сайт: ${escapeHtml(siteUrl)}`,
      competitors.length > 0
        ? `Конкуренты (${competitors.length}): ${competitors.map(escapeHtml).join(', ')}`
        : 'Конкуренты: не указаны',
      `Заказ: <code>${escapeHtml(order.id)}</code>`,
      `Отчёт: <code>${escapeHtml(reportId)}</code>`,
      parsed.data.note ? `Комментарий: ${escapeHtml(parsed.data.note.trim())}` : 'Комментарий: —',
    ];

    const [telegram, logged] = await Promise.allSettled([
      sendTelegram(lines.join('\n')),
      logAdminAction({
        actor: 'client',
        action: 'aeo.request',
        entityType: 'account',
        entityId: account.id,
        details: {
          // Товар, который реально оплачен: без этого второй разовый SKU
          // записывался бы в аудит как AEO.
          productSlug: order.skuId ?? profile.productSlugs[0] ?? 'aeo-auditor',
          orderId: order.id,
          reportId,
          siteUrl,
          competitors,
          skipped,
          note: parsed.data.note?.trim() ?? '',
          accountEmail: account.email,
        },
      }),
    ]);

    const notified = telegram.status === 'fulfilled' && telegram.value.ok;
    const saved = logged.status === 'fulfilled';
    if (!notified) {
      console.warn(
        '[api/marketplace/aeo-request] telegram not sent:',
        telegram.status === 'rejected' ? telegram.reason : telegram.value,
      );
    }
    if (!saved) {
      console.warn(
        '[api/marketplace/aeo-request] audit log not saved:',
        logged.status === 'rejected' ? logged.reason : 'unknown',
      );
    }

    return json({
      ok: true,
      reportId,
      orderId: order.id,
      siteUrl,
      notified,
      skipped,
    });
  } catch (error) {
    if (error instanceof AeoStorageError) {
      console.error('[api/marketplace/aeo-request] storage:', error.message);
      return json(
        {
          ok: false,
          code:
            error.code === 'migration_required'
              ? 'MIGRATION_REQUIRED'
              : error.code === 'unconfigured'
                ? 'SUPABASE_NOT_CONFIGURED'
                : 'STORAGE_ERROR',
          error:
            error.code === 'migration_required'
              ? 'Таблица отчётов не создана — примените миграции 101 и 119'
              : 'Хранилище отчётов недоступно',
        },
        storageStatus(error),
      );
    }

    console.error(
      '[api/marketplace/aeo-request]',
      error instanceof Error ? error.message : error,
    );
    return json({ ok: false, error: 'Не удалось создать заявку' }, 500);
  }
}
