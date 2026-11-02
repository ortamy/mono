'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import * as Dialog from '@radix-ui/react-dialog';
import { Bitcoin, CheckCircle2, Loader2, TriangleAlert, X } from 'lucide-react';

import { sessionToken } from '@/lib/accounts/browser';
import { intelligenceRank } from '@/lib/agents/intelligence';
import { ADDON_TITLES, type AddonLevel } from '@/lib/payments/addons';
import { CRYPTO_PAYMENT_PLANS, type CryptoPlanId } from '@/lib/payments/plans';
import { cn } from '@/lib/utils';
import { CopyButton } from './copy-button';
import { useDashboardI18n } from './i18n';

/**
 * Модалка «Оплатить криптой»: выбор тарифа, адрес кошелька, QR и ожидание сети.
 *
 * Почему своя модалка, а не переход на внешний checkout: у BlockBee нет
 * hosted-страницы. Провайдер отдаёт одноразовый адрес, и показать его — работа
 * кабинета. Заодно клиент не покидает домен: он остаётся в кабинете, а по
 * возвращении уже видит включённый тариф.
 *
 * Тарифы: внутри модалки переключатель всех трёх планов. Раньше кнопка умела
 * только «Старт», и «Рост»/«Премиум» криптой купить было нельзя — при выборе
 * плана старый счёт выбрасывается и запрашивается новый адрес: адрес выдаётся на
 * конкретный тариф и переиспользовать его для другого нельзя.
 *
 * Состояние «оплачено» определяется не вебхуком в браузере (его отправит
 * провайдер), а опросом `/api/account/me`: пока план в аккаунте остаётся `free`,
 * показываем «ждём подтверждение». Так экран не врёт, если платёж не дошёл.
 */

interface CryptoInvoice {
  address: string;
  asset: string;
  network: string;
  amountUsd: number;
  qr: string;
  expiresAt: string;
  minimumCoin: number;
  planTitle?: string;
}

type Status = 'idle' | 'loading' | 'ready' | 'error' | 'paid' | 'not-configured' | 'auth';

interface CryptoCheckoutProps {
  /** Тариф, который открывается первым; остальные доступны в переключателе. */
  defaultPlanId?: CryptoPlanId;
  className?: string;
  /** Своя подпись кнопки: в кабинете это «Подключить · $49/мес». */
  label?: string;
  /** Доступное имя, если рядом стоит название уровня. */
  ariaLabel?: string;
  /** solid — тёмная кнопка для главного CTA (кабинет, /pricing). */
  variant?: 'outline' | 'solid';
  /**
   * Режим аддона интеллекта: одна касса на конкретный уровень, без выбора
   * тарифа. Тариф при этом не меняется — сервер включает только уровень.
   */
  addonLevel?: AddonLevel;
  /** Продление: уровень уже активен, поэтому ждём сдвига срока, а не смены уровня. */
  addonRenewal?: boolean;
  /** Срок до открытия кассы: база для проверки продления. */
  addonCurrentExpiry?: string | null;
}

/** Счёт живёт 30 минут — тот же TTL, что у интента на сервере. */
const INVOICE_TTL_MINUTES = 30;

/** Как часто спрашиваем кабинет про новый тариф: платёж в TRC20 виден за секунды. */
const POLL_INTERVAL_MS = 8000;

const FALLBACK_PLAN = CRYPTO_PAYMENT_PLANS[0];

function isInvoice(value: unknown): value is CryptoInvoice {
  if (!value || typeof value !== 'object') return false;
  const payload = value as Partial<CryptoInvoice>;
  return (
    typeof payload.address === 'string' &&
    payload.address.length > 0 &&
    typeof payload.amountUsd === 'number' &&
    typeof payload.asset === 'string' &&
    typeof payload.network === 'string'
  );
}

export function CryptoCheckout({
  defaultPlanId,
  className,
  label,
  ariaLabel,
  variant = 'outline',
  addonLevel,
  addonRenewal = false,
  addonCurrentExpiry = null,
}: CryptoCheckoutProps) {
  const { t } = useDashboardI18n();
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<Status>('idle');
  const [invoice, setInvoice] = useState<CryptoInvoice | null>(null);
  const [error, setError] = useState('');
  const [selectedId, setSelectedId] = useState<CryptoPlanId>(
    defaultPlanId ?? FALLBACK_PLAN?.id ?? 'start',
  );

  const plan = CRYPTO_PAYMENT_PLANS.find((item) => item.id === selectedId) ?? FALLBACK_PLAN;

  /**
   * Запрос счёта. Отдельная функция, потому что нужна и на открытии, и при смене
   * тарифа, и по кнопке «попробовать ещё раз».
   */
  const createInvoice = useCallback(
    async (signal?: AbortSignal) => {
      const token = sessionToken();
      if (!token) {
        // Без сессии /api/payments/blockbee/create отвечает 401: показываем
        // вход, а не «не удалось создать счёт» — это разные проблемы.
        setStatus('auth');
        return;
      }

      setStatus('loading');
      setError('');

      try {
        const response = await fetch('/api/payments/blockbee/create', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ planId: addonLevel ?? selectedId }),
          signal,
        });

        const payload: unknown = await response.json().catch(() => null);

        if (response.status === 503) {
          setStatus('not-configured');
          return;
        }

        if (!response.ok || !isInvoice(payload)) {
          setStatus('error');
          setError(
            payload && typeof payload === 'object' && typeof (payload as { error?: unknown }).error === 'string'
              ? String((payload as { error: string }).error)
              : t.crypto.error,
          );
          return;
        }

        setInvoice(payload);
        setStatus('ready');
      } catch (fetchError) {
        // AbortError — это закрытая модалка или смена тарифа, а не сбой.
        if (fetchError instanceof DOMException && fetchError.name === 'AbortError') return;
        setStatus('error');
        setError(t.crypto.error);
      }
    },
    // t.crypto.error меняется вместе с языком кабинета, но счёт перезапрашивать
    // из-за этого не нужно — поэтому в зависимостях только тариф.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [selectedId, addonLevel],
  );

  useEffect(() => {
    if (!open) return;

    const controller = new AbortController();
    void createInvoice(controller.signal);

    return () => controller.abort();
  }, [open, createInvoice]);

  /**
   * Опрос аккаунта, пока модалка открыта и счёт не оплачен.
   *
   * Плановый статус приходит только с сервера: браузер не должен верить ни
   * вебхуку, ни тем более собственному таймеру.
   */
  useEffect(() => {
    if (!open || status !== 'ready') return;

    let cancelled = false;

    const tick = async () => {
      const token = sessionToken();
      if (!token) return;

      try {
        const response = await fetch('/api/account/me', {
          headers: { authorization: `Bearer ${token}` },
          cache: 'no-store',
        });
        if (!response.ok) return;

        const payload: unknown = await response.json().catch(() => null);
        const account =
          payload && typeof payload === 'object'
            ? (payload as {
                account?: {
                  plan?: unknown;
                  intelligenceLevel?: unknown;
                  intelligenceExpiresAt?: unknown;
                };
              }).account
            : null;

        if (addonLevel) {
          const level = account?.intelligenceLevel;
          if (addonRenewal) {
            const before =
              typeof addonCurrentExpiry === 'string' ? Date.parse(addonCurrentExpiry) : Number.NaN;
            const after =
              typeof account?.intelligenceExpiresAt === 'string'
                ? Date.parse(account.intelligenceExpiresAt)
                : Number.NaN;
            if (
              !cancelled &&
              Number.isFinite(before) &&
              Number.isFinite(after) &&
              after > before
            ) {
              setStatus('paid');
            }
            return;
          }

          if (
            !cancelled &&
            typeof level === 'string' &&
            (level === 'mindful' || level === 'super-smart' || level === 'standard') &&
            intelligenceRank(level) >= intelligenceRank(addonLevel)
          ) {
            setStatus('paid');
          }
          return;
        }

        const currentPlan = account && typeof account.plan === 'string' ? account.plan : 'free';

        if (!cancelled && currentPlan !== 'free') {
          setStatus('paid');
        }
      } catch {
        // Сеть моргнула — следующий тик попробует снова.
      }
    };

    void tick();
    const timer = window.setInterval(tick, POLL_INTERVAL_MS);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [open, status, addonLevel, addonRenewal, addonCurrentExpiry]);

  function handleOpenChange(next: boolean) {
    setOpen(next);
    if (!next) {
      // Закрыли — начинаем с чистого листа: старый адрес одноразовый.
      setStatus('idle');
      setInvoice(null);
      setError('');
    }
  }

  function selectPlan(id: CryptoPlanId) {
    if (id === selectedId) return;
    // Адрес выдан на конкретный тариф: при смене плана старый счёт недействителен,
    // и запрашивается новый (эффект выше отреагирует на смену selectedId).
    setSelectedId(id);
    setInvoice(null);
    setError('');
  }

  const minutesLeft = invoice
    ? Math.max(1, Math.round((Date.parse(invoice.expiresAt) - Date.now()) / 60_000))
    : INVOICE_TTL_MINUTES;
  const planTitleLabel =
    invoice?.planTitle ?? (addonLevel ? ADDON_TITLES[addonLevel] : plan?.title ?? '');

  return (
    <Dialog.Root open={open} onOpenChange={handleOpenChange}>
      <Dialog.Trigger asChild>
        <button
          type="button"
          aria-label={ariaLabel}
          className={cn(
            'inline-flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-control px-3.5 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card',
            variant === 'solid'
              ? 'bg-agentos-ink text-white hover:bg-agentos-graphite'
              : 'border border-agentos-line bg-agentos-card text-agentos-ink hover:bg-agentos-soft',
            className,
          )}
        >
          <Bitcoin size={14} strokeWidth={1.8} aria-hidden="true" />
          {label ?? (addonLevel ? t.crypto.addonButton : t.crypto.button)}
        </button>
      </Dialog.Trigger>

      <Dialog.Portal>
        {/*
          Overlay с паддингами и `dvh`, а не `vh`: на мобильных браузерах `vh`
          включает уезжающую адресную строку, и модалка вылезала за экран.
          Контент — колонка: шапка и сумма фиксированы, тело прокручивается,
          поэтому длинная модалка больше не обрезается сверху и снизу.
        */}
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px]" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 flex max-h-[calc(100dvh-2rem)] w-[min(92vw,440px)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-[12px] border border-agentos-line bg-agentos-card shadow-xl focus:outline-none">
          <div className="flex shrink-0 items-start justify-between gap-3 border-b border-agentos-line px-5 py-4">
            <div className="min-w-0">
              <Dialog.Title className="text-[15px] font-semibold tracking-[-0.2px] text-agentos-ink">
                {addonLevel ? t.crypto.addonTitle : t.crypto.title}
              </Dialog.Title>
              <Dialog.Description className="mt-1 text-[12px] leading-[1.5] text-agentos-muted">
                {addonLevel
                  ? t.crypto.addonSubtitle(planTitleLabel)
                  : t.crypto.subtitle(plan?.title ?? '', plan ? `$${plan.amount}` : '')}
              </Dialog.Description>
            </div>
            <Dialog.Close
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-control text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
              aria-label={t.crypto.close}
            >
              <X size={16} strokeWidth={1.8} aria-hidden="true" />
            </Dialog.Close>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4">
            {/* Переключатель тарифов: до оплаты — всегда, после — не нужен. */}
            {!addonLevel && status !== 'paid' ? (
              <div className="mb-3.5">
                <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-agentos-subtle">
                  {t.crypto.planLabel}
                </p>
                <div
                  role="radiogroup"
                  aria-label={t.crypto.planLabel}
                  className="mt-1.5 grid grid-cols-3 gap-1.5"
                >
                  {CRYPTO_PAYMENT_PLANS.map((item) => {
                    const active = item.id === selectedId;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => selectPlan(item.id)}
                        className={cn(
                          'flex flex-col items-center justify-center rounded-[8px] border px-2 py-2 text-[12px] transition-colors',
                          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30',
                          active
                            ? 'border-agentos-ink bg-agentos-ink text-white'
                            : 'border-agentos-line bg-agentos-card text-agentos-graphite hover:bg-agentos-soft',
                        )}
                      >
                        <span className="font-medium leading-tight">{item.title}</span>
                        <span
                          className={cn(
                            'mt-0.5 tabular-nums leading-tight',
                            active ? 'text-white/80' : 'text-agentos-subtle',
                          )}
                        >
                          {`$${item.amount}`}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}

            {status === 'loading' || status === 'idle' ? (
              <p className="flex items-center gap-2 py-8 text-[13px] text-agentos-muted">
                <Loader2 size={16} strokeWidth={1.8} className="animate-spin" aria-hidden="true" />
                {t.crypto.polling}
              </p>
            ) : null}

            {status === 'paid' ? (
              <div className="flex items-start gap-2.5 rounded-[8px] border border-agentos-line bg-agentos-bg px-3.5 py-3">
                <CheckCircle2 size={16} strokeWidth={1.8} className="mt-0.5 shrink-0 text-agentos-upText" aria-hidden="true" />
                <p className="text-[13px] leading-[1.5] text-agentos-graphite">
                  {addonLevel ? t.crypto.addonPaid : t.crypto.paid}
                </p>
              </div>
            ) : null}

            {status === 'not-configured' ? (
              <p className="flex items-start gap-2 rounded-[8px] border border-agentos-line bg-agentos-bg px-3.5 py-3 text-[13px] leading-[1.5] text-agentos-graphite">
                <TriangleAlert size={15} strokeWidth={1.7} className="mt-0.5 shrink-0 text-agentos-down" aria-hidden="true" />
                {t.crypto.notConfigured}
              </p>
            ) : null}

            {status === 'auth' ? (
              <div className="space-y-3">
                <p className="flex items-start gap-2 rounded-[8px] border border-agentos-line bg-agentos-bg px-3.5 py-3 text-[13px] leading-[1.5] text-agentos-graphite">
                  <TriangleAlert size={15} strokeWidth={1.7} className="mt-0.5 shrink-0 text-agentos-down" aria-hidden="true" />
                  {t.crypto.loginTitle}
                </p>
                <Link
                  href="/login"
                  className="inline-flex h-9 items-center rounded-control bg-agentos-ink px-3.5 text-[13px] font-medium text-white transition-colors hover:bg-agentos-graphite"
                >
                  {t.crypto.loginCta}
                </Link>
              </div>
            ) : null}

            {status === 'error' ? (
              <div className="space-y-3">
                <p className="flex items-start gap-2 rounded-[8px] border border-agentos-line bg-agentos-bg px-3.5 py-3 text-[13px] leading-[1.5] text-agentos-graphite">
                  <TriangleAlert size={15} strokeWidth={1.7} className="mt-0.5 shrink-0 text-agentos-down" aria-hidden="true" />
                  {error || t.crypto.error}
                </p>
                <button
                  type="button"
                  onClick={() => void createInvoice()}
                  className="inline-flex h-9 items-center rounded-control bg-agentos-ink px-3.5 text-[13px] font-medium text-white transition-colors hover:bg-agentos-graphite"
                >
                  {t.crypto.button}
                </button>
              </div>
            ) : null}

            {status === 'ready' && invoice ? (
              <div className="space-y-3.5">
                <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
                  <div>
                    <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-agentos-subtle">
                      {t.crypto.amountLabel}
                    </p>
                    <p className="mt-0.5 text-[22px] font-semibold tabular-nums leading-none tracking-[-0.4px] text-agentos-ink">
                      {invoice.amountUsd.toFixed(2)} {invoice.asset}
                    </p>
                  </div>
                  <p className="text-[11px] leading-[1.5] text-agentos-subtle">{invoice.network}</p>
                </div>

                {invoice.qr ? (
                  <div className="flex justify-center rounded-[8px] border border-agentos-line bg-white p-3">
                    {/* Размер ограничен и по ширине, и по высоте экрана: на низком
                        ноутбуке QR не выдавливает адрес и кнопку за пределы окна.
                        eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={invoice.qr}
                      alt={t.crypto.qrAlt}
                      width={200}
                      height={200}
                      className="h-auto w-[min(200px,38dvh)]"
                    />
                  </div>
                ) : null}

                <div>
                  <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-agentos-subtle">
                    {t.crypto.addressLabel}
                  </p>
                  <p className="mt-1 break-all rounded-[8px] border border-agentos-line bg-agentos-bg px-3 py-2 font-mono text-[12px] leading-[1.6] text-agentos-ink">
                    {invoice.address}
                  </p>
                  <div className="mt-2">
                    <CopyButton
                      value={invoice.address}
                      label={t.crypto.copy}
                      copiedLabel={t.crypto.copied}
                      block
                    />
                  </div>
                </div>

                <p className="text-[12px] leading-[1.55] text-agentos-muted">{t.crypto.waiting}</p>
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-agentos-line pt-3">
                  <p className="text-[11px] text-agentos-subtle">{t.crypto.expire(minutesLeft)}</p>
                  <p className="text-[11px] text-agentos-subtle">{t.crypto.polling}</p>
                </div>
                <p className="flex items-start gap-1.5 text-[11px] leading-[1.5] text-agentos-subtle">
                  <TriangleAlert size={13} strokeWidth={1.7} className="mt-0.5 shrink-0 text-agentos-down" aria-hidden="true" />
                  {t.crypto.warning}
                </p>
              </div>
            ) : null}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
