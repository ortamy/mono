'use client';

import { useState, type FormEvent, type ReactElement } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { BadgeCheck, CircleAlert, CreditCard, X } from 'lucide-react';
import { ThinkingOrb } from './ThinkingOrb';

import { activatePlan } from '@/lib/admin/client';
import {
  ADMIN_MAX_PLAN_PERIODS,
  ADMIN_PAYMENT_METHODS,
  type AdminAccountRow,
  type PaidPlan,
  type PaymentMethod,
} from '@/lib/admin/types';
import { useAdminI18n } from './i18n';

/**
 * Модалка «Активировать Agent OS».
 *
 * После Большого взрыва продаётся один SKU — `os-base` ($29 / 30 дней,
 * миграция 107). Поэтому в форме больше нет выбора старого тарифа, валюты GEL и
 * партнёрского продукта: есть дата перевода, сумма, число периодов и способ
 * оплаты. Сервер создаёт `orders(kind='subscription')` и выдаёт доступ через
 * `grantMarketplaceOrder`.
 */

/** Сколько периодов можно оплатить одной активацией. */
const PERIOD_OPTIONS = Array.from({ length: ADMIN_MAX_PLAN_PERIODS }, (_, index) => index + 1);

/** Цена Agent OS из миграции 107. Сервер всё равно считает срок сам. */
const OS_PRICE_USD = 29;

function todayTbilisi(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tbilisi',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const pick = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  return `${pick('year')}-${pick('month')}-${pick('day')}`;
}

export default function ActivatePlanDialog({
  account,
  onActivated,
  trigger,
}: {
  account: AdminAccountRow;
  onActivated?: (plan: PaidPlan, telegram?: { ok: boolean; error?: string }) => void;
  /**
   * Своя кнопка-триггер. Нужна таблице клиентов: там действие — иконка с
   * `aria-label`, а не текстовая кнопка «Тариф». Тип — `ReactElement`, а не
   * `ReactNode`: Radix `asChild` клонирует ровно один элемент и падает на
   * фрагменте или строке. `onClick`, `aria-expanded` и фокус Radix добавит сам,
   * в разметке достаточно `<button type="button">`.
   */
  trigger?: ReactElement;
}) {
  const { t } = useAdminI18n();
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState(String(OS_PRICE_USD));
  const [paidAt, setPaidAt] = useState(todayTbilisi());
  const [method, setMethod] = useState<PaymentMethod>('bank_transfer');
  const [periods, setPeriods] = useState(1);
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  function reset() {
    setAmount(String(OS_PRICE_USD));
    setPaidAt(todayTbilisi());
    setMethod('bank_transfer');
    setPeriods(1);
    setNote('');
    setError('');
    setSubmitting(false);
  }

  function handleOpenChange(next: boolean) {
    if (submitting) return;
    setOpen(next);
    if (next) reset();
    else setError('');
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    const numericAmount = Number(amount.replace(',', '.'));
    if (!Number.isFinite(numericAmount) || numericAmount < 0) {
      setError(t.activatePlan.amountError);
      return;
    }
    if (!paidAt) {
      setError(t.activatePlan.dateError);
      return;
    }

    setSubmitting(true);
    setError('');

    const result = await activatePlan({
      accountId: account.id,
      amount: numericAmount,
      paidAt,
      method,
      periods,
      note: note.trim() || undefined,
    });

    if (!result.ok) {
      setError(result.error ?? t.activatePlan.submitError);
      setSubmitting(false);
      return;
    }

    setOpen(false);
    setSubmitting(false);
    // Легаси-сигнатура колбэка: родителю нужен только факт активации и Telegram.
    onActivated?.('start', result.telegram);
  }

  return (
    <Dialog.Root open={open} onOpenChange={handleOpenChange}>
      <Dialog.Trigger asChild>
        {trigger ?? (
          <button
            type="button"
            className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-2.5 text-meta font-medium text-agentos-muted transition-colors hover:border-agentos-ink hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-graphite focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
          >
            <CreditCard size={16} strokeWidth={1.8} aria-hidden="true" />
            {t.activatePlan.trigger}
          </button>
        )}
      </Dialog.Trigger>

      <Dialog.Portal>
        {/* Затемнение: Tailwind 3.4 не применяет opacity-модификатор к
            `var()`-цветам — правило не генерировалось, и диалог открывался без
            подложки. `rgba` — разрешённое исключение RULES §2 для слоя, который
            перекрывает контент; остальные диалоги админки переведены на
            `bg-[var(--mono-scrim)]`. */}
        <Dialog.Overlay className="fixed inset-0 z-50 bg-[rgba(10,10,10,0.40)]" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 max-h-[calc(100dvh_-_2rem)] w-[calc(100vw-2rem)] max-w-[480px] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-agentos border border-agentos-line bg-agentos-card p-5 shadow-[0_24px_80px_rgba(10,10,10,0.20)] focus:outline-none sm:p-6">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <Dialog.Title className="text-[17px] font-semibold tracking-[-0.4px] text-agentos-ink">
                {t.activatePlan.title}
              </Dialog.Title>
              <Dialog.Description className="mt-1 text-[12.5px] leading-[1.55] text-agentos-muted">
                {t.activatePlan.subtitle(
                  account.clinicName.trim() || account.email,
                  'Agent OS',
                )}
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label={t.activatePlan.closeAria}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-control border border-agentos-line text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-graphite"
              >
                <X size={15} strokeWidth={1.8} aria-hidden="true" />
              </button>
            </Dialog.Close>
          </div>

          <form onSubmit={handleSubmit} className="mt-5 space-y-4" noValidate>
            <div className="rounded-control border border-agentos-line bg-agentos-bg px-3 py-2.5">
              <p className="text-[12px] font-medium text-agentos-ink">Agent OS · os-base</p>
              <p className="mt-0.5 text-[11.5px] leading-[1.55] text-agentos-subtle">
                ${OS_PRICE_USD} / 30 дней · доступ к кабинету, покупке агентов и запуску
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor={`amount-${account.id}`} className="block text-[12px] font-medium text-agentos-graphite">
                  {t.activatePlan.amountLabel}
                </label>
                <input
                  id={`amount-${account.id}`}
                  type="number"
                  min="0"
                  step="1"
                  inputMode="decimal"
                  value={amount}
                  onChange={(event) => setAmount(event.target.value)}
                  disabled={submitting}
                  className="mt-1.5 h-11 w-full rounded-control border border-agentos-line bg-agentos-bg px-3 text-[13px] tabular-nums text-agentos-ink focus:border-agentos-ink focus:outline-none focus:ring-2 focus:ring-agentos-graphite disabled:opacity-60"
                />
              </div>
              <div>
                <label htmlFor={`paidAt-${account.id}`} className="block text-[12px] font-medium text-agentos-graphite">
                  {t.activatePlan.dateLabel}
                </label>
                <input
                  id={`paidAt-${account.id}`}
                  type="date"
                  value={paidAt}
                  onChange={(event) => setPaidAt(event.target.value)}
                  disabled={submitting}
                  className="mt-1.5 h-11 w-full rounded-control border border-agentos-line bg-agentos-bg px-2.5 text-[13px] text-agentos-ink focus:border-agentos-ink focus:outline-none focus:ring-2 focus:ring-agentos-graphite disabled:opacity-60"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor={`periods-${account.id}`}
                className="block text-[12px] font-medium text-agentos-graphite"
              >
                {t.ops.activate.periodsLabel}
              </label>
              <select
                id={`periods-${account.id}`}
                value={periods}
                onChange={(event) => setPeriods(Number(event.target.value))}
                disabled={submitting}
                className="mt-1.5 h-11 w-full rounded-control border border-agentos-line bg-agentos-bg px-2.5 text-[13px] tabular-nums text-agentos-ink focus:border-agentos-ink focus:outline-none focus:ring-2 focus:ring-agentos-graphite disabled:opacity-60"
              >
                {PERIOD_OPTIONS.map((value) => (
                  <option key={value} value={value}>
                    {value === 1 ? t.ops.activate.periodsOne : `${value}`}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor={`method-${account.id}`} className="block text-[12px] font-medium text-agentos-graphite">
                {t.activatePlan.methodLabel}
              </label>
              <select
                id={`method-${account.id}`}
                value={method}
                onChange={(event) => setMethod(event.target.value as PaymentMethod)}
                disabled={submitting}
                className="mt-1.5 h-11 w-full rounded-control border border-agentos-line bg-agentos-bg px-3 text-[13px] text-agentos-ink focus:border-agentos-ink focus:outline-none focus:ring-2 focus:ring-agentos-graphite disabled:opacity-60"
              >
                {ADMIN_PAYMENT_METHODS.map((item) => (
                  <option key={item.id} value={item.id}>
                    {t.paymentMethods[item.id]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor={`note-${account.id}`} className="block text-[12px] font-medium text-agentos-graphite">
                {t.activatePlan.noteLabel}{' '}
                <span className="font-normal text-agentos-subtle">{t.activatePlan.noteOptional}</span>
              </label>
              <textarea
                id={`note-${account.id}`}
                value={note}
                onChange={(event) => setNote(event.target.value)}
                disabled={submitting}
                rows={2}
                maxLength={1000}
                placeholder={t.activatePlan.notePlaceholder}
                className="mt-1.5 block w-full resize-y rounded-control border border-agentos-line bg-agentos-bg px-3 py-2.5 text-[12.5px] leading-[1.55] text-agentos-ink placeholder:text-agentos-subtle focus:border-agentos-ink focus:outline-none focus:ring-2 focus:ring-agentos-graphite disabled:opacity-60"
              />
            </div>

            <p className="rounded-control border border-agentos-line bg-agentos-bg px-3 py-2.5 text-[11.5px] leading-[1.55] text-agentos-subtle">
              {t.activatePlan.hint}
            </p>

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-control border border-agentos-downLine bg-agentos-downSoft px-3 py-2.5 text-[12px] leading-[1.55] text-agentos-down"
              >
                <CircleAlert size={16} strokeWidth={1.8} className="mt-0.5 shrink-0" aria-hidden="true" />
                <span>{t.errors.map(error)}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-control bg-agentos-ink px-4 text-[13px] font-medium text-white transition-colors hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-graphite focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card disabled:cursor-wait disabled:opacity-70"
            >
              {submitting ? (
                <>
                  <ThinkingOrb state="working" size={20} label="Загрузка" />
                  {t.activatePlan.submitting}
                </>
              ) : (
                <>
                  <BadgeCheck size={15} strokeWidth={1.8} aria-hidden="true" />
                  {t.activatePlan.submit}
                </>
              )}
            </button>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
