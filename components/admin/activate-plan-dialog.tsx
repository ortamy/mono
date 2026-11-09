'use client';

import { useState, type FormEvent, type ReactElement } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { BadgeCheck, CircleAlert, CreditCard, X } from 'lucide-react';
import { ThinkingOrb } from './ThinkingOrb';

import { nextPlanExpiry } from '@/lib/accounts/lifecycle';
import { activatePlan } from '@/lib/admin/client';
import {
  ADMIN_MAX_PLAN_PERIODS,
  ADMIN_PAID_PLANS,
  ADMIN_PAYMENT_CURRENCIES,
  ADMIN_PAYMENT_METHODS,
  type AdminAccountRow,
  type PaidPlan,
  type PaymentCurrency,
  type PaymentMethod,
} from '@/lib/admin/types';
import { PARTNER_PRODUCT_OPTIONS, type PartnerProduct } from '@/lib/partners/products';
import { localeTag, type Language } from '@/lib/i18n';
import { useAdminI18n } from './i18n';

/**
 * Модалка «Активировать тариф».
 *
 * Через неё проходит единственный платёжный сценарий: выбрать тариф, сумму,
 * дату, валюту, число периодов и способ оплаты. Сервер меняет plan, пишет
 * payments и audit log и отправляет уведомление в Telegram. После успеха
 * родитель обновляет обзор, чтобы новая строка статуса появилась без
 * перезагрузки страницы.
 *
 * «Оплачено до» считается здесь же — тем же правилом, что и на сервере
 * (`nextPlanExpiry`: от большего из «дата оплаты» и текущего срока), чтобы
 * администратор видел результат до нажатия кнопки и не спорил с базой.
 */

/** Сколько периодов можно оплатить одной активацией. */
const PERIOD_OPTIONS = Array.from({ length: ADMIN_MAX_PLAN_PERIODS }, (_, index) => index + 1);

/**
 * Дата срока для превью. Считаем в UTC: и `paidAt` (дата без времени), и
 * `plan_expires_at` в базе — это UTC-полночь, поэтому показ в локальной зоне
 * сдвигал бы день на границе суток.
 */
function previewDate(iso: string, lang: Language): string {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return iso;
  return new Date(ms).toLocaleDateString(localeTag(lang), {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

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
  const { lang, t } = useAdminI18n();
  const [open, setOpen] = useState(false);
  const defaultPlan: PaidPlan = account.plan === 'free' ? 'start' : account.plan;
  const [plan, setPlan] = useState<PaidPlan>(defaultPlan);
  const [amount, setAmount] = useState(String(ADMIN_PAID_PLANS.find((item) => item.id === defaultPlan)?.amount ?? 49));
  const [paidAt, setPaidAt] = useState(todayTbilisi());
  const [method, setMethod] = useState<PaymentMethod>('bank_transfer');
  const [currency, setCurrency] = useState<PaymentCurrency>('USD');
  const [product, setProduct] = useState<PartnerProduct | 'none'>('none');
  const [periods, setPeriods] = useState(1);
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const previewIso = nextPlanExpiry(account.planExpiresAt, paidAt, periods);

  function reset() {
    setPlan(defaultPlan);
    setAmount(String(ADMIN_PAID_PLANS.find((item) => item.id === defaultPlan)?.amount ?? 49));
    setPaidAt(todayTbilisi());
    setMethod('bank_transfer');
    setCurrency('USD');
    setProduct('none');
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

  function pickPlan(next: PaidPlan) {
    setPlan(next);
    const preset = ADMIN_PAID_PLANS.find((item) => item.id === next)?.amount;
    if (preset !== undefined) setAmount(String(preset));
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
      plan,
      amount: numericAmount,
      paidAt,
      method,
      currency,
      periods,
      product: product === 'none' ? undefined : product,
      note: note.trim() || undefined,
    });

    if (!result.ok) {
      setError(result.error ?? t.activatePlan.submitError);
      setSubmitting(false);
      return;
    }

    setOpen(false);
    setSubmitting(false);
    onActivated?.(plan, result.telegram);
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
                  account.plan === 'free' ? t.plans.free : t.plans[account.plan],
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
            <div>
              <label htmlFor={`plan-${account.id}`} className="block text-[12px] font-medium text-agentos-graphite">
                {t.activatePlan.planLabel}
              </label>
              <select
                id={`plan-${account.id}`}
                value={plan}
                onChange={(event) => pickPlan(event.target.value as PaidPlan)}
                disabled={submitting}
                className="mt-1.5 h-11 w-full rounded-control border border-agentos-line bg-agentos-bg px-3 text-[13px] text-agentos-ink focus:border-agentos-ink focus:outline-none focus:ring-2 focus:ring-agentos-graphite disabled:opacity-60"
              >
                {ADMIN_PAID_PLANS.map((item) => (
                  <option key={item.id} value={item.id}>
                    {t.activatePlan.planOption(t.plans[item.id], item.amount)}
                  </option>
                ))}
              </select>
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
                htmlFor={`product-${account.id}`}
                className="block text-[12px] font-medium text-agentos-graphite"
              >
                {t.activatePlan.productLabel}{' '}
                <span className="font-normal text-agentos-subtle">{t.activatePlan.noteOptional}</span>
              </label>
              <select
                id={`product-${account.id}`}
                value={product}
                onChange={(event) => setProduct(event.target.value as PartnerProduct | 'none')}
                disabled={submitting}
                className="mt-1.5 h-11 w-full rounded-control border border-agentos-line bg-agentos-bg px-3 text-[13px] text-agentos-ink focus:border-agentos-ink focus:outline-none focus:ring-2 focus:ring-agentos-graphite disabled:opacity-60"
              >
                <option value="none">{t.activatePlan.productNone}</option>
                {PARTNER_PRODUCT_OPTIONS.map((option) => (
                  <option key={option.id} value={option.id}>
                    {t.activatePlan.productOption(option.label, option.rate)}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor={`currency-${account.id}`}
                  className="block text-[12px] font-medium text-agentos-graphite"
                >
                  {t.ops.activate.currencyLabel}
                </label>
                <select
                  id={`currency-${account.id}`}
                  value={currency}
                  onChange={(event) => setCurrency(event.target.value as PaymentCurrency)}
                  disabled={submitting}
                  className="mt-1.5 h-11 w-full rounded-control border border-agentos-line bg-agentos-bg px-2.5 text-[13px] font-mono text-agentos-ink focus:border-agentos-ink focus:outline-none focus:ring-2 focus:ring-agentos-graphite disabled:opacity-60"
                >
                  {ADMIN_PAYMENT_CURRENCIES.map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </select>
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

            {previewIso && (
              <p className="rounded-control border border-agentos-graphite bg-agentos-soft px-3 py-2.5 text-[11.5px] font-medium leading-[1.55] text-agentos-ink">
                {t.ops.activate.periodPreview(previewDate(previewIso, lang))}
              </p>
            )}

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
