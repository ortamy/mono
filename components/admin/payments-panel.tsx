'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { CircleAlert, Receipt, RefreshCw } from 'lucide-react';
import { ThinkingOrb } from './ThinkingOrb';

import { fetchAdminOrders, fetchAdminX402Payments, type AdminX402PaymentsResult } from '@/lib/admin/client';
import {
  ADMIN_ORDER_STATUSES,
  type AdminOrderRow,
  type AdminOrderSummary,
  type AdminX402Status,
} from '@/lib/admin/types';
import { MARKETPLACE_TIER_LABEL } from '@/lib/marketplace/types';
import { localeTag, type Language } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { useAdminI18n } from './i18n';
import { Card } from './ui';

/**
 * Вкладка «Платежи»: единая книга заказов из таблицы `orders` (миграция 106).
 *
 * После Большого взрыва `payments`, `payment_intents` и `marketplace_orders`
 * удалены, поэтому панель больше не показывает отдельный блок «Крипто-счета»:
 * счёт BlockBee — это тот же заказ с `provider = 'blockbee'`, и он виден в
 * общем списке вместе со статусом и суммой.
 *
 * Данные приходят из /api/admin/payments отдельным запросом, а не вместе с
 * обзором: заказов за год может быть несколько сотен, и грузить их при заходе
 * на «Клиентов» незачем. Пока вкладка не открыта, запрос не уходит.
 *
 * Период переключается локальным состоянием: 0 — «всё время», и в этом случае
 * параметр `days` на сервер не передаётся вовсе, чтобы фильтр по умолчанию
 * остался за роутом.
 */

/** Периоды книги заказов в днях. 0 — «всё время» (параметр не передаётся). */
const PERIODS = [0, 30, 90] as const;

/**
 * Цвет статуса. Деньги и выдача — зелёные; заявка и счёт — янтарные (ждут
 * действия); отмена/истечение — нейтральные; возврат — красный, потому что
 * это ушедшие деньги, а не «просто закрыто».
 *
 * Один источник для строки таблицы, мобильной карточки и сводки: иначе
 * «оплачен» в шапке и в строке выглядели бы по-разному.
 */
const STATUS_TONE: Record<AdminOrderRow['status'], { pill: string; dot: string }> = {
  requested: {
    pill: 'border-agentos-warn/40 bg-agentos-warn/10 text-agentos-warn',
    dot: 'bg-agentos-warn',
  },
  pending_payment: {
    pill: 'border-agentos-warn/40 bg-agentos-warn/10 text-agentos-warn',
    dot: 'bg-agentos-warn',
  },
  paid: {
    pill: 'border-agentos-upLine bg-agentos-upSoft text-agentos-upText',
    dot: 'bg-agentos-up',
  },
  granted: {
    pill: 'border-agentos-upLine bg-agentos-upSoft text-agentos-upText',
    dot: 'bg-agentos-up',
  },
  fulfilled: {
    pill: 'border-agentos-upLine bg-agentos-upSoft text-agentos-upText',
    dot: 'bg-agentos-up',
  },
  cancelled: {
    pill: 'border-agentos-line bg-agentos-bg text-agentos-subtle',
    dot: 'bg-agentos-faint',
  },
  expired: {
    pill: 'border-agentos-line bg-agentos-bg text-agentos-subtle',
    dot: 'bg-agentos-faint',
  },
  refunded: {
    pill: 'border-agentos-downLine bg-agentos-downSoft text-agentos-down',
    dot: 'bg-agentos-down',
  },
};

/**
 * Цвет исхода x402-платежа. Успешный расчёт — деньги получены, зелёный;
 * отказ — красный: журнал нужен именно для того, чтобы видеть «агенты приходят,
 * но settle падает», а не только сумму выручки.
 */
const X402_STATUS_TONE: Record<AdminX402Status, { pill: string; dot: string }> = {
  success: {
    pill: 'border-agentos-upLine bg-agentos-upSoft text-agentos-upText',
    dot: 'bg-agentos-up',
  },
  failed: {
    pill: 'border-agentos-downLine bg-agentos-downSoft text-agentos-down',
    dot: 'bg-agentos-down',
  },
};

/** Страница транзакции в обозревателе Base: сеть x402-расчётов. */
const BASESCAN_TX = 'https://basescan.org/tx/';

/**
 * Разбор даты из БД. `YYYY-MM-DD` разбираем как полдень локального времени:
 * полночь UTC в отрицательных часовых поясах показала бы предыдущий день.
 * Полный ISO (`created_at`) идёт как есть.
 */
function toTime(value: string): number | null {
  const text = value.length === 10 ? `${value}T12:00:00` : value;
  const ms = Date.parse(text);
  return Number.isFinite(ms) ? ms : null;
}

function dayLabel(value: string, lang: Language): string {
  const ms = toTime(value);
  if (ms === null) return value;
  return new Date(ms).toLocaleDateString(localeTag(lang), {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function amountLabel(value: number, lang: Language): string {
  return value.toLocaleString(localeTag(lang), {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
}

/**
 * USDC с двумя знаками после запятой: у денег «1» должно читаться как «1.00»,
 * иначе сумма агентского расчёта выглядит как счётчик, а не как выручка.
 * `amountLabel` намеренно не переиспользуется — там минимум знаков 0.
 */
function usdcLabel(value: number, lang: Language): string {
  return value.toLocaleString(localeTag(lang), {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

/** Короткий хвост адреса/хэша; полный текст остаётся в `title`. */
function shortHex(value: string): string {
  if (value.length <= 16) return value;
  return `${value.slice(0, 8)}…${value.slice(-6)}`;
}

export function PaymentsPanel({ active }: { active: boolean }) {
  const { lang, t } = useAdminI18n();
  const [days, setDays] = useState<number>(0);
  const [orders, setOrders] = useState<AdminOrderRow[] | null>(null);
  const [summary, setSummary] = useState<AdminOrderSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  /** Журнал x402: null — ещё не загружали, дальше — результат последнего запроса. */
  const [x402, setX402] = useState<AdminX402PaymentsResult | null>(null);
  const loadedRef = useRef(false);
  const requestRef = useRef(0);

  /**
   * Один проход загрузки обновляет оба блока — заказы и журнал x402. Два
   * запроса идут параллельно, но `requestRef` поднимается один раз на проход:
   * иначе ответы одного прохода считались бы устаревшими относительно друг
   * друга, и блоки показывали бы разные периоды.
   */
  const load = useCallback(async (daysValue: number, mode: 'initial' | 'refresh') => {
    requestRef.current += 1;
    const requestId = requestRef.current;

    if (mode === 'initial') setLoading(true);
    else setRefreshing(true);
    setError('');

    const params = daysValue > 0 ? { days: daysValue } : {};
    const [ordersResult, x402Result] = await Promise.all([
      fetchAdminOrders(params),
      fetchAdminX402Payments(params),
    ]);

    // Пока запросы летели, период могли переключить: устаревший ответ не должен
    // перебить свежий. Проверка одна на пару — блоки остаются синхронными.
    if (requestRef.current !== requestId) return;

    if (ordersResult.ok) {
      setOrders(ordersResult.orders);
      setSummary(ordersResult.summary);
      loadedRef.current = true;
    } else {
      setError(ordersResult.error);
    }

    setX402(x402Result);

    setLoading(false);
    setRefreshing(false);
  }, []);

  useEffect(() => {
    if (!active) return;
    void load(days, loadedRef.current ? 'refresh' : 'initial');
  }, [active, days, load]);

  const rows = orders ?? [];
  const firstLoad = orders === null;

  return (
    <section aria-labelledby="admin-heading-payments">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="admin-heading-payments" className="text-[17px] font-semibold tracking-[-0.4px] text-agentos-ink">
            {t.ops.payments.heading}
          </h2>
          <p className="mt-1 max-w-[640px] text-[12.5px] leading-[1.6] text-agentos-muted">
            {t.ops.payments.subtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label={t.ops.payments.periodAria}
            className="inline-flex items-center gap-0.5 rounded-control border border-agentos-line bg-agentos-card p-0.5"
          >
            {PERIODS.map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={days === value}
                onClick={() => setDays(value)}
                className={cn(
                  'inline-flex h-7 items-center whitespace-nowrap rounded-[4px] px-2.5 text-[11.5px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30',
                  days === value
                    ? 'bg-agentos-soft text-agentos-ink'
                    : 'text-agentos-muted hover:text-agentos-ink',
                )}
              >
                {value === 0
                  ? t.ops.payments.periodAll
                  : value === 30
                    ? t.ops.payments.period30
                    : t.ops.payments.period90}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => void load(days, orders === null ? 'initial' : 'refresh')}
            disabled={refreshing || loading}
            className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-2.5 text-[11.5px] font-medium text-agentos-muted transition-colors hover:border-agentos-ink/30 hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg disabled:opacity-60"
          >
            {refreshing ? (
              <ThinkingOrb state="working" size={20} label="Загрузка" decorative />
            ) : (
              <RefreshCw size={12} strokeWidth={1.8} aria-hidden="true" />
            )}
            {t.common.refresh}
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-agentos border border-agentos-down/30 bg-agentos-down/5 px-4 py-3 text-[12px] leading-[1.55] text-agentos-down"
        >
          <span className="flex items-start gap-2">
            <CircleAlert size={14} strokeWidth={1.8} className="mt-0.5 shrink-0" aria-hidden="true" />
            {t.errors.map(error)}
          </span>
          <button
            type="button"
            onClick={() => void load(days, orders === null ? 'initial' : 'refresh')}
            className="rounded-[3px] font-medium underline underline-offset-2 hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-down/30"
          >
            {t.common.retry}
          </button>
        </div>
      )}

      {summary && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="inline-flex h-8 items-center rounded-full border border-agentos-line bg-agentos-card px-2.5 text-[11px] tabular-nums text-agentos-muted">
            {t.ops.payments.countLabel(summary.count)}
          </span>
          <span className="inline-flex h-8 items-center rounded-full border border-agentos-upLine bg-agentos-upSoft px-2.5 text-[11px] font-medium tabular-nums text-agentos-upText">
            {t.ops.payments.paidLabel(`$${amountLabel(summary.paidUsd, lang)}`)}
          </span>
          <span className="inline-flex h-8 items-center rounded-full border border-agentos-warn/40 bg-agentos-warn/10 px-2.5 text-[11px] font-medium tabular-nums text-agentos-warn">
            {t.ops.payments.openLabel(summary.openCount)}
          </span>

          {/* Статусы с нулём не показываем: в спокойный день шапка не должна
              превращаться в список из восьми одинаковых нулей. */}
          {ADMIN_ORDER_STATUSES.filter((status) => summary.byStatus[status] > 0).map((status) => (
            <span
              key={status}
              className={cn(
                'inline-flex h-8 items-center gap-1.5 rounded-full border px-2.5 text-[11px] font-medium tabular-nums',
                STATUS_TONE[status].pill,
              )}
            >
              <span className={cn('h-1.5 w-1.5 rounded-full', STATUS_TONE[status].dot)} aria-hidden="true" />
              {t.ops.payments.statuses[status]}
              <span>{summary.byStatus[status]}</span>
            </span>
          ))}
        </div>
      )}

      {loading && orders === null ? (
        <Card className="mt-4 overflow-hidden">
          <PaymentsSkeleton />
        </Card>
      ) : firstLoad ? null : rows.length === 0 ? (
        <Card className="mt-4 overflow-hidden">
          <EmptyState title={t.ops.payments.empty} description={t.ops.payments.emptyHint} />
        </Card>
      ) : (
        <Card className="mt-4 overflow-hidden">
          <div className="hidden overflow-x-auto sm:block">
            <table className="w-full min-w-[1040px] border-collapse text-left">
              <caption className="sr-only">{t.ops.payments.heading}</caption>
              <thead>
                <tr className="border-b border-agentos-line bg-agentos-bg/60">
                  <Th>{t.ops.payments.thDate}</Th>
                  <Th>{t.ops.payments.thClient}</Th>
                  <Th>{t.ops.payments.thProduct}</Th>
                  <Th className="text-right">{t.ops.payments.thAmount}</Th>
                  <Th>{t.ops.payments.thStatus}</Th>
                  <Th>{t.ops.payments.thProvider}</Th>
                  <Th>{t.ops.payments.thNote}</Th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr
                    key={row.id}
                    className="border-b border-agentos-line/80 align-top last:border-0 hover:bg-agentos-soft/40"
                  >
                    <td className="whitespace-nowrap px-4 py-3.5 text-[11.5px] tabular-nums text-agentos-graphite sm:px-5">
                      {dayLabel(row.createdAt, lang)}
                    </td>
                    <td className="px-4 py-3.5 sm:px-5">
                      <p className="break-all text-[12.5px] font-medium leading-[1.5] text-agentos-ink">
                        {row.accountEmail || '—'}
                      </p>
                      {row.accountName.trim() && (
                        <p className="mt-0.5 text-[10.5px] text-agentos-subtle">{row.accountName}</p>
                      )}
                    </td>
                    <td className="px-4 py-3.5 sm:px-5">
                      <p className="max-w-[260px] break-words text-[12.5px] font-medium leading-[1.5] text-agentos-ink">
                        {row.productTitle || row.skuId}
                      </p>
                      <p className="mt-0.5 text-[10.5px] leading-[1.5] text-agentos-subtle">
                        {t.ops.payments.kinds[row.kind]}
                        {row.tier ? ` · ${MARKETPLACE_TIER_LABEL[row.tier]}` : ''}
                        {row.grantExpiresAt
                          ? ` · ${t.ops.payments.grantUntil(dayLabel(row.grantExpiresAt, lang))}`
                          : ''}
                      </p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-right sm:px-5">
                      <span className="text-[13px] font-medium tabular-nums text-agentos-ink">
                        {amountLabel(row.amountUsd, lang)}
                      </span>
                      <span className="ml-1 font-mono text-[10px] uppercase text-agentos-subtle">
                        {row.currency}
                      </span>
                      {row.discountUsd > 0 && (
                        <p className="mt-0.5 text-[10.5px] tabular-nums text-agentos-subtle">
                          −{amountLabel(row.discountUsd, lang)}
                          {row.promoCode ? ` · ${row.promoCode}` : ''}
                        </p>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 sm:px-5">
                      <OrderStatusBadge row={row} label={t.ops.payments.statuses[row.status]} />
                    </td>
                    <td className="px-4 py-3.5 sm:px-5">
                      <p className="whitespace-nowrap text-[11.5px] text-agentos-graphite">
                        {t.ops.payments.providers[row.provider]}
                      </p>
                      {row.providerRef && (
                        <p
                          className="mt-0.5 max-w-[180px] truncate font-mono text-[10px] text-agentos-subtle"
                          title={row.providerRef}
                        >
                          {row.providerRef}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3.5 sm:px-5">
                      <p
                        className="max-w-[220px] truncate text-[11.5px] leading-[1.5] text-agentos-muted"
                        title={row.note.trim() || undefined}
                      >
                        {row.note.trim() || '—'}
                      </p>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* На телефоне семь колонок не помещаются: строка раскладывается
              карточкой, чтобы клиент, сумма и статус были видны без прокрутки. */}
          <ul className="divide-y divide-agentos-line sm:hidden">
            {rows.map((row) => (
              <li key={row.id} className="px-4 py-3.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="break-all text-[12.5px] font-medium leading-[1.5] text-agentos-ink">
                      {row.accountEmail || '—'}
                    </p>
                    {row.accountName.trim() && (
                      <p className="mt-0.5 text-[10.5px] text-agentos-subtle">{row.accountName}</p>
                    )}
                  </div>
                  <p className="shrink-0 whitespace-nowrap text-right text-[13px] font-medium tabular-nums text-agentos-ink">
                    {amountLabel(row.amountUsd, lang)}
                    <span className="ml-1 font-mono text-[10px] uppercase text-agentos-subtle">{row.currency}</span>
                  </p>
                </div>

                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <OrderStatusBadge row={row} label={t.ops.payments.statuses[row.status]} />
                  <span className="text-[10.5px] text-agentos-subtle">
                    {t.ops.payments.kinds[row.kind]}
                    {row.tier ? ` · ${MARKETPLACE_TIER_LABEL[row.tier]}` : ''}
                  </span>
                </div>

                <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2.5">
                  <div>
                    <dt className="text-[10px] uppercase tracking-[0.1em] text-agentos-subtle">
                      {t.ops.payments.thDate}
                    </dt>
                    <dd className="mt-0.5 text-[12px] tabular-nums leading-[1.5] text-agentos-graphite">
                      {dayLabel(row.createdAt, lang)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[10px] uppercase tracking-[0.1em] text-agentos-subtle">
                      {t.ops.payments.thProduct}
                    </dt>
                    <dd className="mt-0.5 break-words text-[12px] leading-[1.5] text-agentos-graphite">
                      {row.productTitle || row.skuId}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[10px] uppercase tracking-[0.1em] text-agentos-subtle">
                      {t.ops.payments.thProvider}
                    </dt>
                    <dd className="mt-0.5 text-[12px] leading-[1.5] text-agentos-graphite">
                      {t.ops.payments.providers[row.provider]}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[10px] uppercase tracking-[0.1em] text-agentos-subtle">
                      {t.ops.payments.thStatus}
                    </dt>
                    <dd className="mt-0.5 text-[12px] leading-[1.5] text-agentos-graphite">
                      {t.ops.payments.statuses[row.status]}
                    </dd>
                  </div>
                </dl>

                {row.note.trim() && (
                  <p className="mt-2 break-words text-[11.5px] leading-[1.5] text-agentos-muted">{row.note}</p>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}

      {/* Журнал x402 — отдельная книга агентских расчётов в USDC. Заказы
          (`orders`) и журнал (`x402_payments`) не смешиваются: у них разные
          статусы и разная семантика суммы — у `failed` в `amount` объявленная
          цена, а не списание. Поэтому у блока свой заголовок и свои чипы. */}
      <section aria-labelledby="admin-heading-x402" className="mt-8">
        <h3
          id="admin-heading-x402"
          className="text-[15px] font-semibold tracking-[-0.3px] text-agentos-ink"
        >
          {t.ops.payments.x402Heading}
        </h3>
        <p className="mt-1 max-w-[640px] text-[12px] leading-[1.6] text-agentos-muted">
          {t.ops.payments.x402Subtitle}
        </p>

        {x402 === null ? (
          <Card className="mt-3 overflow-hidden">
            <PaymentsSkeleton />
          </Card>
        ) : !x402.ok ? (
          <Card className="mt-3 overflow-hidden">
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 text-[12px] leading-[1.55] text-agentos-down sm:px-5"
            >
              <span className="flex items-start gap-2">
                <CircleAlert size={14} strokeWidth={1.8} className="mt-0.5 shrink-0" aria-hidden="true" />
                {t.errors.map(x402.error)}
              </span>
              <button
                type="button"
                onClick={() => void load(days, orders === null ? 'initial' : 'refresh')}
                className="whitespace-nowrap rounded-[3px] font-medium underline underline-offset-2 hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-down/30"
              >
                {t.common.retry}
              </button>
            </div>
          </Card>
        ) : !x402.available ? (
          <Card className="mt-3 overflow-hidden">
            <div className="flex items-start gap-2 px-4 py-4 text-[12px] leading-[1.6] text-agentos-muted sm:px-5">
              <CircleAlert size={14} strokeWidth={1.8} className="mt-0.5 shrink-0" aria-hidden="true" />
              {t.ops.payments.x402Unavailable}
            </div>
          </Card>
        ) : x402.payments.length === 0 ? (
          <Card className="mt-3 overflow-hidden">
            <EmptyState title={t.ops.payments.x402Empty} description={t.ops.payments.x402EmptyHint} />
          </Card>
        ) : (
          <>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="inline-flex h-8 items-center rounded-full border border-agentos-line bg-agentos-card px-2.5 text-[11px] tabular-nums text-agentos-muted">
                {t.ops.payments.x402CountLabel(x402.summary.count)}
              </span>
              <span className="inline-flex h-8 items-center rounded-full border border-agentos-upLine bg-agentos-upSoft px-2.5 text-[11px] font-medium tabular-nums text-agentos-upText">
                {t.ops.payments.x402RevenueLabel(`$${usdcLabel(x402.summary.revenueUsd, lang)}`)}
              </span>
              <span
                className={cn(
                  'inline-flex h-8 items-center rounded-full border px-2.5 text-[11px] font-medium tabular-nums',
                  x402.summary.failedCount > 0
                    ? 'border-agentos-downLine bg-agentos-downSoft text-agentos-down'
                    : 'border-agentos-line bg-agentos-card text-agentos-muted',
                )}
              >
                {t.ops.payments.x402FailedLabel(x402.summary.failedCount)}
              </span>
            </div>

            <Card className="mt-3 overflow-hidden">
              <div className="hidden overflow-x-auto sm:block">
                <table className="w-full min-w-[880px] border-collapse text-left">
                  <caption className="sr-only">{t.ops.payments.x402Heading}</caption>
                  <thead>
                    <tr className="border-b border-agentos-line bg-agentos-bg/60">
                      <Th>{t.ops.payments.x402ThDate}</Th>
                      <Th>{t.ops.payments.x402ThStatus}</Th>
                      <Th className="text-right">{t.ops.payments.x402ThAmount}</Th>
                      <Th>{t.ops.payments.x402ThPayer}</Th>
                      <Th>{t.ops.payments.x402ThTx}</Th>
                      <Th>{t.ops.payments.x402ErrorLabel}</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {x402.payments.map((row) => (
                      <tr
                        key={row.id}
                        className="border-b border-agentos-line/80 align-top last:border-0 hover:bg-agentos-soft/40"
                      >
                        <td className="whitespace-nowrap px-4 py-3 text-[11.5px] tabular-nums text-agentos-graphite sm:px-5">
                          {dayLabel(row.createdAt, lang)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 sm:px-5">
                          <X402StatusBadge
                            status={row.status}
                            label={t.ops.payments.x402Statuses[row.status]}
                          />
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right sm:px-5">
                          <span className="text-[12.5px] font-medium tabular-nums text-agentos-ink">
                            ${usdcLabel(row.amount, lang)}
                          </span>
                          <span className="ml-1 font-mono text-[10px] uppercase text-agentos-subtle">
                            {row.asset}
                          </span>
                        </td>
                        <td className="px-4 py-3 sm:px-5">
                          {row.payer ? (
                            <span
                              className="block max-w-[160px] truncate font-mono text-[10.5px] text-agentos-graphite"
                              title={row.payer}
                            >
                              {row.payer}
                            </span>
                          ) : (
                            <span className="text-[11.5px] text-agentos-subtle">
                              {t.ops.payments.x402PayerUnknown}
                            </span>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 sm:px-5">
                          <X402TxLink
                            txHash={row.txHash}
                            label={t.ops.payments.x402TxUnknown}
                          />
                        </td>
                        <td className="px-4 py-3 sm:px-5">
                          {row.errorReason ? (
                            <p
                              className="max-w-[200px] truncate text-[11px] leading-[1.5] text-agentos-muted"
                              title={row.errorReason}
                            >
                              {row.errorReason}
                            </p>
                          ) : (
                            <span className="text-[11.5px] text-agentos-subtle">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* На телефоне шесть колонок не помещаются: строка — карточка,
                  адрес и хэш переносятся, а не вылезают за экран. */}
              <ul className="divide-y divide-agentos-line sm:hidden">
                {x402.payments.map((row) => (
                  <li key={row.id} className="px-4 py-3.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-[11.5px] tabular-nums text-agentos-muted">
                          {dayLabel(row.createdAt, lang)}
                        </p>
                        <p
                          className="mt-0.5 break-all font-mono text-[10.5px] leading-[1.5] text-agentos-graphite"
                          title={row.payer ?? undefined}
                        >
                          {row.payer ?? t.ops.payments.x402PayerUnknown}
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="whitespace-nowrap text-[13px] font-medium tabular-nums text-agentos-ink">
                          ${usdcLabel(row.amount, lang)}
                          <span className="ml-1 font-mono text-[10px] uppercase text-agentos-subtle">
                            {row.asset}
                          </span>
                        </p>
                        <div className="mt-1 flex justify-end">
                          <X402StatusBadge
                            status={row.status}
                            label={t.ops.payments.x402Statuses[row.status]}
                          />
                        </div>
                      </div>
                    </div>

                    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                      <X402TxLink txHash={row.txHash} label={t.ops.payments.x402TxUnknown} />
                      {row.errorReason && (
                        <p
                          className="min-w-0 max-w-full break-words text-[11px] leading-[1.5] text-agentos-muted"
                          title={row.errorReason}
                        >
                          {t.ops.payments.x402ErrorLabel}: {row.errorReason}
                        </p>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          </>
        )}
      </section>
    </section>
  );
}

function OrderStatusBadge({ row, label }: { row: AdminOrderRow; label: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-medium',
        STATUS_TONE[row.status].pill,
      )}
    >
      <span className={cn('h-1.5 w-1.5 rounded-full', STATUS_TONE[row.status].dot)} aria-hidden="true" />
      {label}
    </span>
  );
}

function X402StatusBadge({ status, label }: { status: AdminX402Status; label: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-medium',
        X402_STATUS_TONE[status].pill,
      )}
    >
      <span className={cn('h-1.5 w-1.5 rounded-full', X402_STATUS_TONE[status].dot)} aria-hidden="true" />
      {label}
    </span>
  );
}

/**
 * Ссылка на транзакцию в BaseScan. Хэша нет у `failed`: попытка не дошла до
 * сети, поэтому вместо битой ссылки — текстовая подпись.
 */
function X402TxLink({ txHash, label }: { txHash: string | null; label: string }) {
  if (!txHash) {
    return <span className="text-[11px] text-agentos-subtle">{label}</span>;
  }

  return (
    <a
      href={`${BASESCAN_TX}${txHash}`}
      target="_blank"
      rel="noopener noreferrer"
      title={txHash}
      className="inline-flex max-w-full items-center font-mono text-[10.5px] text-agentos-graphite underline decoration-agentos-line underline-offset-2 transition-colors hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
    >
      {shortHex(txHash)}
    </a>
  );
}

function Th({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <th
      scope="col"
      className={cn(
        'px-4 py-2.5 text-[10px] font-medium uppercase tracking-[0.12em] text-agentos-subtle sm:px-5',
        className,
      )}
    >
      {children}
    </th>
  );
}

function PaymentsSkeleton() {
  return (
    <div className="divide-y divide-agentos-line" aria-hidden="true">
      {Array.from({ length: 5 }).map((_, index) => (
        <div key={index} className="flex items-center gap-6 px-4 py-4 sm:px-5">
          <div className="h-3.5 w-20 animate-pulse rounded bg-agentos-soft" />
          <div className="h-3.5 w-48 animate-pulse rounded bg-agentos-soft" />
          <div className="h-5 w-16 animate-pulse rounded-full bg-agentos-soft" />
          <div className="ml-auto h-3.5 w-14 animate-pulse rounded bg-agentos-soft" />
          <div className="h-3.5 w-20 animate-pulse rounded bg-agentos-soft" />
        </div>
      ))}
    </div>
  );
}

function EmptyState({ title, description }: { title: string; description: string }) {
  return (
    <div className="px-6 py-14 text-center sm:py-16">
      <span
        className="mx-auto flex h-11 w-11 items-center justify-center rounded-agentos border border-agentos-line bg-agentos-bg text-agentos-muted"
        aria-hidden="true"
      >
        <Receipt size={18} strokeWidth={1.6} />
      </span>
      <p className="mt-4 text-[14px] font-medium text-agentos-ink">{title}</p>
      <p className="mx-auto mt-1.5 max-w-[380px] text-[12.5px] leading-[1.6] text-agentos-muted">{description}</p>
    </div>
  );
}
