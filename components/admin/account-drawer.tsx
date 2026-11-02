'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import * as Dialog from '@radix-ui/react-dialog';
import { Ban, BookOpen, CircleAlert, CreditCard, Loader2, ShieldCheck, X } from 'lucide-react';

import { blockAccount, fetchAdminDialogs, fetchAdminLeads, fetchAdminPayments } from '@/lib/admin/client';
import {
  ADMIN_STATUS_META,
  type AdminAccountRow,
  type AdminDialogRow,
  type AdminLeadRow,
  type AdminPaymentRow,
} from '@/lib/admin/types';
import { localeTag, type Language } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { IntelligenceBadge } from '@/components/ui/intelligence-badge';
import { useAdminI18n } from './i18n';

/**
 * Карточка клиента: срок подписки, платежи и блокировка в одном месте.
 *
 * Открывается из таблицы «Клиенты» поверх неё (панель справа), а не отдельной
 * страницей: администратору нужно сравнить карточку с соседними строками и не
 * потерять фильтр. Платежи грузятся отдельным запросом по `accountId` — в
 * общем срезе их нет.
 */

/** Дата без времени из БД (`YYYY-MM-DD`) — полдень локального времени. */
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

export function AccountDrawer({
  row,
  onClose,
  onChanged,
}: {
  row: AdminAccountRow;
  onClose: () => void;
  onChanged: () => void;
}) {
  const { lang, t } = useAdminI18n();
  const [payments, setPayments] = useState<AdminPaymentRow[] | null>(null);
  const [paymentsError, setPaymentsError] = useState('');
  const [paymentsLoading, setPaymentsLoading] = useState(true);
  // Активность клиента: заявки и диалоги того же аккаунта. Нужны в карточке,
  // потому что вопрос «этот клиент вообще пользуется продуктом?» решается
  // здесь, а не переходом на две другие вкладки с ручным фильтром.
  const [leads, setLeads] = useState<AdminLeadRow[] | null>(null);
  const [dialogs, setDialogs] = useState<AdminDialogRow[] | null>(null);
  const [blocked, setBlocked] = useState(row.blocked);
  const [blockedReason, setBlockedReason] = useState(row.blockedReason ?? '');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [blockError, setBlockError] = useState('');
  const [levelBusy, setLevelBusy] = useState(false);
  const [levelError, setLevelError] = useState('');
  const [notice, setNotice] = useState('');
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    // Панель перемонтируется на другого клиента (см. `key` в clients-panel).
    // Запрос стартует асинхронно: состояние обновляется уже после ответа,
    // поэтому каскадного рендера эффект не вызывает.
    let cancelled = false;

    void (async () => {
      const result = await fetchAdminPayments({ accountId: row.id });
      if (cancelled) return;

      if (result.ok) {
        // В карточке нужны последние десять записей, а не вся книга.
        setPayments(result.payments.slice(0, 10));
      } else {
        setPaymentsError(result.error);
      }

      setPaymentsLoading(false);
    })();

    void (async () => {
      // Фильтр по клиенту — на сервере: иначе лимит «5 последних» отрезал бы
      // записи раньше, чем мы отберём нужного клиента, и карточка показывала бы
      // пусто при живых заявках.
      const [leadsResult, dialogsResult] = await Promise.all([
        fetchAdminLeads({ accountId: row.id, limit: 5 }),
        fetchAdminDialogs({ accountId: row.id, limit: 5 }),
      ]);
      if (cancelled) return;

      if (leadsResult.ok) setLeads(leadsResult.leads.slice(0, 5));
      if (dialogsResult.ok) setDialogs(dialogsResult.dialogs.slice(0, 5));
    })();

    return () => {
      cancelled = true;
    };
  }, [row.id, reloadToken]);

  function reloadPayments() {
    setPaymentsLoading(true);
    setPaymentsError('');
    setReloadToken((token) => token + 1);
  }

  /**
   * Уровень интеллекта — отдельная админская операция, а не поле тарифа.
   * Пустое значение снимает аддон: клиент возвращается к уровню сегмента.
   */
  async function changeIntelligence(next: string) {
    if (levelBusy) return;
    setLevelBusy(true);
    setLevelError('');
    setNotice('');

    try {
      const response = await fetch('/api/admin/accounts/intelligence', {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ accountId: row.id, level: next || null }),
      });
      const payload: unknown = await response.json().catch(() => null);

      if (!response.ok) {
        const message =
          payload &&
          typeof payload === 'object' &&
          typeof (payload as { error?: unknown }).error === 'string'
            ? (payload as { error: string }).error
            : '';
        setLevelError(message || t.ops.account.intelligenceFailed);
        return;
      }

      setNotice(t.ops.account.intelligenceSaved);
      onChanged();
    } catch {
      setLevelError(t.ops.account.intelligenceFailed);
    } finally {
      setLevelBusy(false);
    }
  }

  async function changeBlock(next: boolean) {
    if (busy) return;
    setBusy(true);
    setBlockError('');
    setNotice('');

    const result = await blockAccount({
      accountId: row.id,
      blocked: next,
      reason: next ? reason.trim() || undefined : undefined,
    });

    if (!result.ok) {
      setBlockError(result.error || t.ops.account.blockError);
      setBusy(false);
      return;
    }

    setBlocked(next);
    setBlockedReason(next ? reason.trim() : '');
    if (!next) setReason('');
    setNotice(next ? t.ops.account.blockedNotice : t.ops.account.unblocked);
    setBusy(false);
    onChanged();
  }

  const paidUntil = row.paidUntil ?? null;
  const derived = Boolean(row.paidUntilDerived);
  const lastPayment =
    row.lastPaymentAmount !== null && row.lastPaymentCurrency
      ? `${amountLabel(row.lastPaymentAmount, lang)} ${row.lastPaymentCurrency}`
      : '';

  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-agentos-ink/40" />
        <Dialog.Content className="fixed inset-y-0 right-0 z-50 flex w-[calc(100vw-1.5rem)] max-w-[460px] flex-col overflow-hidden border-l border-agentos-line bg-agentos-card shadow-[0_24px_80px_rgba(10,10,10,0.20)] focus:outline-none">
          <div className="flex items-start justify-between gap-4 border-b border-agentos-line px-5 py-4">
            <div className="min-w-0">
              <Dialog.Title className="text-[15px] font-semibold tracking-[-0.3px] text-agentos-ink">
                {t.ops.account.title}
              </Dialog.Title>
              <Dialog.Description className="mt-0.5 text-[11.5px] leading-[1.5] text-agentos-muted">
                {t.ops.account.subtitle}
              </Dialog.Description>
              <p className="mt-2 break-all font-mono text-[11.5px] text-agentos-ink">{row.email}</p>
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label={t.ops.account.close}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-control border border-agentos-line text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
              >
                <X size={15} strokeWidth={1.8} aria-hidden="true" />
              </button>
            </Dialog.Close>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={row.status} />
              <span className="inline-flex items-center rounded-full border border-agentos-line bg-agentos-bg px-2 py-0.5 text-[11px] font-medium text-agentos-graphite">
                {t.plans[row.plan]}
              </span>
              <IntelligenceBadge level={row.intelligenceLevel} size="sm" />
              {/* Отдельной подписи у «базы знаний» в словаре нет: значение
                  (загружена / нет) читается рядом с иконкой книги. */}
              <span className="inline-flex items-center gap-1.5 rounded-full border border-agentos-line bg-agentos-bg px-2 py-0.5 text-[11px] text-agentos-muted">
                <BookOpen size={12} strokeWidth={1.8} aria-hidden="true" />
                {row.knowledgeLoaded ? t.ops.account.knowledgeYes : t.ops.account.knowledgeNo}
              </span>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-2">
              <label
                htmlFor="account-intelligence-level"
                className="text-[11px] font-medium text-agentos-graphite"
              >
                {t.ops.account.intelligenceLabel}
              </label>
              <select
                id="account-intelligence-level"
                value={row.intelligenceLevelPurchased ?? ''}
                onChange={(event) => void changeIntelligence(event.target.value)}
                disabled={levelBusy}
                className="h-8 rounded-control border border-agentos-line bg-agentos-bg px-2 text-[12px] text-agentos-ink outline-none transition-colors focus:border-agentos-ink disabled:opacity-60"
              >
                <option value="">{t.ops.account.intelligenceAuto}</option>
                <option value="standard">Standard</option>
                <option value="mindful">Mindful</option>
                <option value="super-smart">Super Smart</option>
              </select>
              {levelBusy && (
                <Loader2 size={13} className="animate-spin text-agentos-muted" aria-hidden="true" />
              )}
            </div>
            <p className="mt-1 text-[11px] leading-[1.5] text-agentos-subtle">
              {t.ops.account.intelligenceHint}
            </p>
            {levelError && (
              <p role="alert" className="mt-1 text-[11px] leading-[1.5] text-agentos-down">
                {levelError}
              </p>
            )}

            {blocked && (
              <p
                role="status"
                className="mt-3 flex items-start gap-2 rounded-agentos border border-agentos-down/40 bg-agentos-down/10 px-3 py-2.5 text-[11.5px] leading-[1.55] text-agentos-down"
              >
                <ShieldCheck size={14} strokeWidth={1.8} className="mt-0.5 shrink-0" aria-hidden="true" />
                {t.ops.account.blockedBanner(blockedReason.trim() || '—')}
              </p>
            )}

            <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3.5">
              <Field label={t.clients.clinic}>
                <span className="break-words">{row.clinicName.trim() || '—'}</span>
              </Field>
              <Field label={t.clients.domain}>
                <span className="break-all">{row.domain.trim() || '—'}</span>
              </Field>
              <Field label={t.ops.account.createdLabel}>
                <span className="tabular-nums">{dayLabel(row.createdAt, lang)}</span>
              </Field>
              <Field label={t.ops.account.dialogsLabel}>
                <span className="tabular-nums">
                  {row.dialogsUsed}
                  {row.plan === 'free' && (
                    <span className="text-agentos-subtle"> / {row.dialogLimit}</span>
                  )}
                </span>
              </Field>
              <Field label={t.ops.account.paidUntil}>
                {paidUntil ? (
                  <span
                    className="tabular-nums"
                    title={t.ops.account.periodInfo(dayLabel(paidUntil, lang))}
                  >
                    {dayLabel(paidUntil, lang)}
                    {derived && (
                      <>
                        <span aria-hidden="true"> *</span>
                        <span className="mt-0.5 block text-[10.5px] font-normal text-agentos-subtle">
                          {t.ops.account.paidUntilDerived}
                        </span>
                      </>
                    )}
                  </span>
                ) : (
                  <span className="text-agentos-subtle">{t.ops.account.noPaidUntil}</span>
                )}
              </Field>
              <Field label={t.ops.account.lastPayment}>
                {lastPayment ? (
                  <span className="tabular-nums">{lastPayment}</span>
                ) : (
                  <span className="text-agentos-subtle">{t.ops.account.lastPaymentNone}</span>
                )}
              </Field>
            </dl>

            <section aria-labelledby="admin-account-payments" className="mt-6">
              <div className="flex items-center justify-between gap-3">
                <h3
                  id="admin-account-payments"
                  className="text-[12.5px] font-medium text-agentos-ink"
                >
                  {t.ops.account.paymentsTitle}
                </h3>
                {paymentsError && (
                  <button
                    type="button"
                    onClick={reloadPayments}
                    className="text-[11px] font-medium text-agentos-muted underline underline-offset-2 hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
                  >
                    {t.common.retry}
                  </button>
                )}
              </div>

              {paymentsLoading ? (
                <div className="mt-2.5 space-y-2" aria-hidden="true">
                  {Array.from({ length: 3 }).map((_, index) => (
                    <div key={index} className="h-9 animate-pulse rounded-control bg-agentos-soft" />
                  ))}
                </div>
              ) : paymentsError ? (
                <p role="alert" className="mt-2.5 text-[11.5px] leading-[1.55] text-agentos-down">
                  {t.errors.map(paymentsError)}
                </p>
              ) : !payments || payments.length === 0 ? (
                <p className="mt-2.5 text-[11.5px] text-agentos-subtle">{t.ops.account.paymentsEmpty}</p>
              ) : (
                <ul className="mt-2.5 divide-y divide-agentos-line rounded-agentos border border-agentos-line">
                  {payments.map((payment) => (
                    <li key={payment.id} className="flex items-start justify-between gap-3 px-3 py-2.5">
                      <div className="min-w-0">
                        <p className="text-[11.5px] tabular-nums text-agentos-graphite">
                          {dayLabel(payment.paidAt, lang)}
                        </p>
                        <p className="mt-0.5 truncate text-[10.5px] text-agentos-subtle">
                          {t.paymentMethods[payment.method]}
                          {' · '}
                          <span className="font-mono">{payment.provider || t.ops.payments.manualProvider}</span>
                        </p>
                      </div>
                      <p className="shrink-0 whitespace-nowrap text-right text-[12px] font-medium tabular-nums text-agentos-ink">
                        {amountLabel(payment.amount, lang)}
                        <span className="ml-1 font-mono text-[10px] uppercase text-agentos-subtle">
                          {payment.currency}
                        </span>
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section aria-labelledby="admin-account-block" className="mt-6">
              <h3 id="admin-account-block" className="text-[12.5px] font-medium text-agentos-ink">
                <div>
                <h4 className="text-[11px] font-medium uppercase tracking-[0.1em] text-agentos-subtle">
                  {t.ops.account.clientLeads}
                </h4>
                {leads === null ? null : leads.length === 0 ? (
                  <p className="mt-2 text-[11.5px] text-agentos-subtle">{t.ops.account.clientLeadsEmpty}</p>
                ) : (
                  <ul className="mt-2 space-y-1.5">
                    {leads.map((lead) => (
                      <li key={lead.id} className="flex items-start justify-between gap-2 text-[11.5px]">
                        <span className="min-w-0">
                          <span className="block truncate font-medium text-agentos-graphite">{lead.name}</span>
                          <span className="block truncate text-[10.5px] text-agentos-subtle">
                            {lead.phone}
                            {lead.service ? ` · ${lead.service}` : ''}
                          </span>
                        </span>
                        <span className="shrink-0 text-[10.5px] text-agentos-subtle">
                          {t.ops.leads.statuses[lead.status]}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div>
                <h4 className="text-[11px] font-medium uppercase tracking-[0.1em] text-agentos-subtle">
                  {t.ops.account.clientDialogs}
                </h4>
                {dialogs === null ? null : dialogs.length === 0 ? (
                  <p className="mt-2 text-[11.5px] text-agentos-subtle">{t.ops.account.clientDialogsEmpty}</p>
                ) : (
                  <ul className="mt-2 space-y-1.5">
                    {dialogs.map((dialog) => (
                      <li key={dialog.dialogId} className="text-[11.5px]">
                        <span className="flex items-center justify-between gap-2">
                          <span className="text-[10.5px] text-agentos-subtle">
                            {dialog.startedAt.slice(0, 10)}
                          </span>
                          <span className="shrink-0 text-[10.5px] text-agentos-subtle">
                            {t.ops.dialogs.messagesCount(dialog.messageCount)}
                          </span>
                        </span>
                        <span className="mt-0.5 line-clamp-2 block text-agentos-graphite">
                          {dialog.lastMessage}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {t.ops.account.blockTitle}
              </h3>

              {blocked ? (
                <div className="mt-2.5 rounded-agentos border border-agentos-line bg-agentos-bg/60 px-3 py-3">
                  <p className="flex items-start gap-2 text-[11.5px] leading-[1.55] text-agentos-down">
                    <Ban size={13} strokeWidth={1.8} className="mt-0.5 shrink-0" aria-hidden="true" />
                    {t.ops.account.blockedBanner(blockedReason.trim() || '—')}
                  </p>
                  <button
                    type="button"
                    onClick={() => void changeBlock(false)}
                    disabled={busy}
                    className="mt-2.5 inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-2.5 text-[11.5px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 disabled:opacity-60"
                  >
                    {busy ? (
                      <Loader2 size={12} strokeWidth={2} className="animate-spin" aria-hidden="true" />
                    ) : (
                      <ShieldCheck size={12} strokeWidth={1.8} aria-hidden="true" />
                    )}
                    {t.ops.account.unblockTrigger}
                  </button>
                </div>
              ) : (
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    void changeBlock(true);
                  }}
                  className="mt-2.5 rounded-agentos border border-agentos-line bg-agentos-bg/60 px-3 py-3"
                >
                  <label
                    htmlFor={`block-reason-${row.id}`}
                    className="block text-[11.5px] font-medium text-agentos-graphite"
                  >
                    {t.ops.account.blockReasonLabel}
                  </label>
                  <input
                    id={`block-reason-${row.id}`}
                    type="text"
                    value={reason}
                    onChange={(event) => setReason(event.target.value)}
                    disabled={busy}
                    maxLength={200}
                    placeholder={t.ops.account.blockReasonPlaceholder}
                    className="mt-1.5 h-9 w-full rounded-control border border-agentos-line bg-agentos-card px-2.5 text-[12px] text-agentos-ink placeholder:text-agentos-faint focus:border-agentos-ink/40 focus:outline-none focus:ring-2 focus:ring-agentos-ink/10 disabled:opacity-60"
                  />
                  <button
                    type="submit"
                    disabled={busy}
                    className="mt-2.5 inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-control border border-agentos-down/40 bg-agentos-down/10 px-2.5 text-[11.5px] font-medium text-agentos-down transition-colors hover:bg-agentos-down/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-down/30 disabled:opacity-60"
                  >
                    {busy ? (
                      <Loader2 size={12} strokeWidth={2} className="animate-spin" aria-hidden="true" />
                    ) : (
                      <Ban size={12} strokeWidth={1.8} aria-hidden="true" />
                    )}
                    {t.ops.account.blockTrigger}
                  </button>
                </form>
              )}

              {blockError && (
                <p
                  role="alert"
                  className="mt-2 flex items-start gap-2 text-[11.5px] leading-[1.55] text-agentos-down"
                >
                  <CircleAlert size={13} strokeWidth={1.8} className="mt-0.5 shrink-0" aria-hidden="true" />
                  {t.errors.map(blockError)}
                </p>
              )}

              {notice && (
                <p role="status" className="mt-2 text-[11.5px] leading-[1.55] text-agentos-upText">
                  {notice}
                </p>
              )}
            </section>
          </div>

          <div className="flex items-center justify-between gap-2 border-t border-agentos-line px-5 py-3">
            <Link
              href="/dashboard"
              className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-control bg-agentos-ink px-3 text-[11.5px] font-medium text-white transition-colors hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
            >
              <CreditCard size={13} strokeWidth={1.8} aria-hidden="true" />
              {t.ops.account.openInDashboard}
            </Link>
            <Dialog.Close asChild>
              <button
                type="button"
                className="inline-flex h-8 items-center whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-3 text-[11.5px] font-medium text-agentos-muted transition-colors hover:border-agentos-ink/30 hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
              >
                {t.ops.account.close}
              </button>
            </Dialog.Close>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[10px] uppercase tracking-[0.1em] text-agentos-subtle">{label}</dt>
      <dd className="mt-0.5 text-[12px] leading-[1.5] text-agentos-graphite">{children}</dd>
    </div>
  );
}

function StatusBadge({ status }: { status: AdminAccountRow['status'] }) {
  const { t } = useAdminI18n();
  const meta = ADMIN_STATUS_META[status];

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-medium',
        meta.pill,
      )}
    >
      <span className={cn('h-1.5 w-1.5 rounded-full', meta.dot)} aria-hidden="true" />
      {t.statuses[status]}
    </span>
  );
}
