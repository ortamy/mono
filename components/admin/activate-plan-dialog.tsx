'use client';

import { useState, type FormEvent } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { BadgeCheck, CircleAlert, CreditCard, Loader2, X } from 'lucide-react';

import { activatePlan } from '@/lib/admin/client';
import {
  ADMIN_PAID_PLANS,
  ADMIN_PAYMENT_METHODS,
  type AdminAccountRow,
  type PaidPlan,
  type PaymentMethod,
} from '@/lib/admin/types';
import { useAdminI18n } from './i18n';

/**
 * Модалка «Активировать тариф».
 *
 * Через неё проходит единственный платёжный сценарий: выбрать тариф, сумму,
 * дату и способ оплаты. Сервер меняет plan, пишет payments и audit log и
 * отправляет уведомление в Telegram. После успеха родитель обновляет обзор,
 * чтобы новая строка статуса появилась без перезагрузки страницы.
 */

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
}: {
  account: AdminAccountRow;
  onActivated?: (plan: PaidPlan, telegram?: { ok: boolean; error?: string }) => void;
}) {
  const { t } = useAdminI18n();
  const [open, setOpen] = useState(false);
  const defaultPlan: PaidPlan = account.plan === 'free' ? 'start' : account.plan;
  const [plan, setPlan] = useState<PaidPlan>(defaultPlan);
  const [amount, setAmount] = useState(String(ADMIN_PAID_PLANS.find((item) => item.id === defaultPlan)?.amount ?? 100));
  const [paidAt, setPaidAt] = useState(todayTbilisi());
  const [method, setMethod] = useState<PaymentMethod>('bank_transfer');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  function reset() {
    setPlan(defaultPlan);
    setAmount(String(ADMIN_PAID_PLANS.find((item) => item.id === defaultPlan)?.amount ?? 100));
    setPaidAt(todayTbilisi());
    setMethod('bank_transfer');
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
        <button
          type="button"
          className="inline-flex h-8 items-center gap-1.5 rounded-control border border-agentos-line bg-agentos-card px-2.5 text-[11.5px] font-medium text-agentos-muted transition-colors hover:border-agentos-ink/30 hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
        >
          <CreditCard size={13} strokeWidth={1.8} aria-hidden="true" />
          {t.activatePlan.trigger}
        </button>
      </Dialog.Trigger>

      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-agentos-ink/40" />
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
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-control border border-agentos-line text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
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
                className="mt-1.5 h-11 w-full rounded-control border border-agentos-line bg-agentos-bg px-3 text-[13px] text-agentos-ink focus:border-agentos-ink/40 focus:outline-none focus:ring-2 focus:ring-agentos-ink/10 disabled:opacity-60"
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
                  className="mt-1.5 h-11 w-full rounded-control border border-agentos-line bg-agentos-bg px-3 text-[13px] tabular-nums text-agentos-ink focus:border-agentos-ink/40 focus:outline-none focus:ring-2 focus:ring-agentos-ink/10 disabled:opacity-60"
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
                  className="mt-1.5 h-11 w-full rounded-control border border-agentos-line bg-agentos-bg px-2.5 text-[13px] text-agentos-ink focus:border-agentos-ink/40 focus:outline-none focus:ring-2 focus:ring-agentos-ink/10 disabled:opacity-60"
                />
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
                className="mt-1.5 h-11 w-full rounded-control border border-agentos-line bg-agentos-bg px-3 text-[13px] text-agentos-ink focus:border-agentos-ink/40 focus:outline-none focus:ring-2 focus:ring-agentos-ink/10 disabled:opacity-60"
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
                className="mt-1.5 block w-full resize-y rounded-control border border-agentos-line bg-agentos-bg px-3 py-2.5 text-[12.5px] leading-[1.55] text-agentos-ink placeholder:text-agentos-faint focus:border-agentos-ink/40 focus:outline-none focus:ring-2 focus:ring-agentos-ink/10 disabled:opacity-60"
              />
            </div>

            <p className="rounded-control border border-agentos-line bg-agentos-bg px-3 py-2.5 text-[11.5px] leading-[1.55] text-agentos-subtle">
              {t.activatePlan.hint}
            </p>

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-control border border-agentos-down/30 bg-agentos-down/5 px-3 py-2.5 text-[12px] leading-[1.55] text-agentos-down"
              >
                <CircleAlert size={14} strokeWidth={1.8} className="mt-0.5 shrink-0" aria-hidden="true" />
                <span>{t.errors.map(error)}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-control bg-agentos-ink px-4 text-[13px] font-medium text-white transition-colors hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card disabled:cursor-wait disabled:opacity-70"
            >
              {submitting ? (
                <>
                  <Loader2 size={15} strokeWidth={2} className="animate-spin" aria-hidden="true" />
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
