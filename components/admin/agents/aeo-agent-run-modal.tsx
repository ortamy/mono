'use client';

/**
 * Модалка запуска AEO-Агента.
 *
 * Раньше форма жила внутри карточки и разворачивалась инлайн: карточка
 * растягивалась, высота строки сетки прыгала, а соседние агенты открывали
 * Radix-модалку. Теперь путь один для всех: кнопка на карточке открывает
 * диалог, форма уходит в портал и не влияет на сетку.
 *
 * Валидация — три уровня, и это осознанно:
 *   1. Здесь, до запроса: `assertPublicHttpUrl` из `url-policy` (изоморфный,
 *      без `node:dns`). `semrush` не станет запросом к API — чип сразу красный.
 *   2. На сервере: та же синхронная политика; сайт → 400 с `field:'url'`,
 *      конкуренты → `skipped` и запуск продолжается.
 *   3. На исполнении: `fetchSiteSnapshot` проверяет DNS и приватные адреса на
 *      каждом хопе. Это настоящая SSRF-граница, клиентская проверка — только
 *      быстрый фидбек.
 *
 * Ошибки сервера приходят с `field`, поэтому рисуются под конкретным полем, а
 * не одной строкой внизу, где непонятно, что именно не так.
 */

import * as Dialog from '@radix-ui/react-dialog';
import { Play, X } from 'lucide-react';
import { useState, type FormEvent, type KeyboardEvent } from 'react';

import {
  AEO_MAX_COMPETITORS,
  aeoOriginKey,
  type AeoCompetitorSkipReason,
  type AeoRunField,
  type AeoRunSkippedCompetitor,
} from '@/lib/admin/aeo/types';
import { assertPublicHttpUrl, IntegrationUrlError } from '@/lib/integrations/url-policy';
import { isOneTimeProduct } from '@/lib/marketplace/purchase-mode';
import { cn } from '@/lib/utils';

import { ThinkingOrb } from '../ThinkingOrb';
import { useAdminI18n } from '../i18n';

/** Те же границы, что у роута: сервер режет по ним повторно. */
const MAX_URL = 500;

interface CompetitorChip {
  /** Нормализованный адрес: его и отправим, если чип валиден. */
  value: string;
  /** Что показываем на чипе: хост без схемы. */
  label: string;
  /** `null` — чип валиден; иначе причина, по которой он блокирует запуск. */
  reason: AeoCompetitorSkipReason | null;
}

function normalizeCandidate(raw: string): string {
  const value = raw.trim();
  if (!value) return '';
  // Как и серверный `normalizeAuditUrl`: «clinic.ge» — это https://clinic.ge.
  return /^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : `https://${value}`;
}

/** Проверка адреса без сети: та же функция, что у сервера. */
function checkUrl(raw: string): { value: string; reason: AeoCompetitorSkipReason | null } {
  const candidate = normalizeCandidate(raw);
  if (!candidate) return { value: '', reason: 'invalid_url' };

  try {
    return { value: assertPublicHttpUrl(candidate).toString(), reason: null };
  } catch (error) {
    if (error instanceof IntegrationUrlError) {
      if (error.code === 'private_host') return { value: candidate, reason: 'private_host' };
      if (error.code === 'invalid_host') return { value: candidate, reason: 'invalid_host' };
    }
    return { value: candidate, reason: 'invalid_url' };
  }
}

export interface AeoAgentRunModalProps {
  isOpen: boolean;
  onClose: () => void;
  agentId: string;
  /**
   * Повторный аудит: подставляем сайт и клиента из последнего прогона.
   * Конкурентов намеренно не заполняем — в summary их нет, а тянуть отчёт
   * ради опционального поля дороже, чем ввести заново.
   */
  defaultValues?: { url?: string; clientLabel?: string };
  /** Вызывается с id созданного/уже идущего отчёта. */
  onSuccess: (reportId: string) => void;
}

type FieldErrors = Partial<Record<AeoRunField, string>>;

/**
 * Результат lookup по order_id. `found` блокирует URL, если заказ уже знает
 * сайт: админ не должен случайно просканировать другой сайт под этим заказом.
 */
type OrderLookup =
  | { status: 'idle' | 'loading' }
  | {
      status: 'found';
      accountEmail: string;
      accountName: string;
      siteUrl: string | null;
      orderStatus: string;
    }
  | { status: 'error'; message: string };

export default function AeoAgentRunModal({
  isOpen,
  onClose,
  agentId,
  defaultValues,
  onSuccess,
}: AeoAgentRunModalProps) {
  const { t } = useAdminI18n();
  const copy = t.agents.aeo;

  const [orderId, setOrderId] = useState('');
  const [orderLookup, setOrderLookup] = useState<OrderLookup>({ status: 'idle' });
  const [url, setUrl] = useState(defaultValues?.url ?? '');
  const [competitorInput, setCompetitorInput] = useState('');
  const [chips, setChips] = useState<CompetitorChip[]>([]);
  const [clientLabel, setClientLabel] = useState(defaultValues?.clientLabel ?? '');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const site = checkUrl(url);
  const siteReady = site.reason === null;
  const blockedChip = chips.find((chip) => chip.reason !== null) ?? null;
  const orderReady = !orderId.trim() || orderLookup.status === 'found';
  const canSubmit = siteReady && blockedChip === null && orderReady && !submitting;
  /** Заказ с сохранённым сайтом сильнее формы: сканируем ровно оплаченный сайт. */
  const orderSiteLocked = orderLookup.status === 'found' && Boolean(orderLookup.siteUrl);

  const ORDER_ID_RE =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  async function lookupOrder(raw: string): Promise<void> {
    const value = raw.trim();
    if (!value) {
      setOrderLookup({ status: 'idle' });
      return;
    }

    if (!ORDER_ID_RE.test(value)) {
      setOrderLookup({ status: 'error', message: copy.orderIdNotFound });
      return;
    }

    setOrderLookup({ status: 'loading' });
    setErrors((previous) => ({ ...previous, orderId: '' }));

    try {
      const response = await fetch(
        `/api/admin/marketplace/orders/${encodeURIComponent(value)}/`,
        { cache: 'no-store', headers: { accept: 'application/json' } },
      );
      const payload = (await response.json().catch(() => null)) as
        | {
            ok?: boolean;
            error?: string;
            order?: {
              id?: string;
              skuId?: string | null;
              status?: string;
              siteUrl?: string | null;
            };
            account?: { email?: string; clinicName?: string } | null;
          }
        | null;

      if (!response.ok || !payload?.ok || !payload.order?.id) {
        setOrderLookup({
          status: 'error',
          message: payload?.error || copy.orderIdNotFound,
        });
        return;
      }

      // Разовый аудит — AEO или Web3 Trust: список один, второй SKU не требует
      // правки модалки. Профиль отчёта сервер возьмёт из skuId заказа.
      if (!isOneTimeProduct(payload.order.skuId)) {
        setOrderLookup({ status: 'error', message: copy.orderIdNotAeo });
        return;
      }

      if (!['paid', 'granted', 'fulfilled'].includes(payload.order.status ?? '')) {
        setOrderLookup({ status: 'error', message: copy.orderIdNotPaid });
        return;
      }

      const siteUrl = payload.order.siteUrl ?? null;
      const accountName = payload.account?.clinicName?.trim() || payload.account?.email || '';

      setOrderLookup({
        status: 'found',
        accountEmail: payload.account?.email ?? '',
        accountName,
        siteUrl,
        orderStatus: payload.order.status ?? '',
      });

      if (siteUrl) setUrl(siteUrl);
      if (!clientLabel.trim() && accountName) setClientLabel(accountName);
    } catch {
      setOrderLookup({ status: 'error', message: copy.orderIdNotFound });
    }
  }

  function reasonText(reason: AeoCompetitorSkipReason): string {
    switch (reason) {
      case 'private_host':
        return copy.competitorsPrivate;
      case 'own_site':
        return copy.competitorsOwnSite;
      case 'duplicate':
        return copy.competitorsDuplicate;
      case 'limit':
        return copy.competitorsLimit;
      default:
        return copy.competitorsInvalid;
    }
  }

  function siteErrorText(reason: AeoCompetitorSkipReason): string {
    if (reason === 'private_host') return copy.urlPrivate;
    if (reason === 'invalid_url') return copy.urlHttps;
    return copy.urlInvalid;
  }

  function resolveChip(
    previous: readonly CompetitorChip[],
    raw: string,
    siteOrigin: string,
  ): { chip: CompetitorChip | null; error: string } {
    const checked = checkUrl(raw);
    const origin = aeoOriginKey(checked.value);
    const label = origin || checked.value;

    if (checked.reason !== null) {
      return {
        chip: { value: checked.value, label, reason: checked.reason },
        error: reasonText(checked.reason),
      };
    }

    if (siteOrigin && origin === siteOrigin) {
      return {
        chip: { value: checked.value, label, reason: 'own_site' },
        error: copy.competitorsOwnSite,
      };
    }

    const duplicate = previous.some(
      (chip) => chip.reason === null && aeoOriginKey(chip.value) === origin,
    );
    if (duplicate) {
      return {
        chip: { value: checked.value, label, reason: 'duplicate' },
        error: copy.competitorsDuplicate,
      };
    }

    if (previous.filter((chip) => chip.reason === null).length >= AEO_MAX_COMPETITORS) {
      return { chip: null, error: copy.competitorsLimit };
    }

    return { chip: { value: checked.value, label, reason: null }, error: '' };
  }

  /**
   * Добавление пачки адресов (Enter, вставка `a.ge, b.ge`). Считаем локально,
   * а не через `setChips(prev => …)`: внутри updater нельзя показывать ошибки
   * (он вызывается дважды в StrictMode), а лимит и дубли нужно считать по
   * состоянию, которое ещё не применилось.
   */
  function addCompetitors(rawInputs: readonly string[]) {
    const siteOrigin = siteReady ? aeoOriginKey(site.value) : '';
    let next = chips;
    let error = '';

    for (const raw of rawInputs) {
      const value = raw.trim();
      if (!value) continue;
      const result = resolveChip(next, value, siteOrigin);
      if (result.chip) next = [...next, result.chip];
      if (result.error) error = result.error;
    }

    setChips(next);
    if (error) setErrors((previous) => ({ ...previous, competitors: error }));
    else if (next.length !== chips.length) setErrors((previous) => ({ ...previous, competitors: '' }));
  }

  function addCompetitor(raw: string) {
    addCompetitors([raw]);
  }

  function removeChip(value: string) {
    const next = chips.filter((chip) => chip.value !== value);
    setChips(next);
    if (!next.some((chip) => chip.reason !== null)) {
      setErrors((previous) => ({ ...previous, competitors: '' }));
    }
  }

  /**
   * Ввод конкурентов: Enter, точка с запятой и запятая добавляют чип. Вставка
   * `a.ge, b.ge` одним куском тоже разбирается — иначе админ удивится, что
   * вторая строка не попала.
   */
  function handleCompetitorChange(value: string) {
    if (!/[;,;\n]/.test(value)) {
      setCompetitorInput(value);
      return;
    }

    const parts = value.split(/[;,;\n]+/);
    const tail = parts.pop() ?? '';
    parts.forEach((part) => addCompetitor(part));
    setCompetitorInput(tail);
  }

  function handleCompetitorKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    addCompetitor(competitorInput);
    setCompetitorInput('');
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    if (orderId.trim() && orderLookup.status !== 'found') {
      setErrors({
        orderId:
          orderLookup.status === 'error'
            ? orderLookup.message
            : copy.orderIdLookupRequired,
      });
      return;
    }

    if (!siteReady) {
      setErrors({ url: siteErrorText(site.reason ?? 'invalid_url') });
      return;
    }

    // Конкурент, набранный, но не подтверждённый Enter: пользователь мог
    // сразу нажать «Запустить». Не теряем ввод — досчитываем его здесь.
    let effectiveChips = chips;
    if (competitorInput.trim()) {
      const result = resolveChip(chips, competitorInput, aeoOriginKey(site.value));
      if (result.chip) effectiveChips = [...chips, result.chip];
      setChips(effectiveChips);
      setCompetitorInput('');
      if (result.error) {
        setErrors((previous) => ({ ...previous, competitors: result.error }));
        return;
      }
    }

    const blocked = effectiveChips.find((chip) => chip.reason !== null) ?? null;
    if (blocked) {
      setErrors({ competitors: reasonText(blocked.reason as AeoCompetitorSkipReason) });
      return;
    }

    setSubmitting(true);
    setErrors({});
    setFormError('');

    try {
      const response = await fetch('/api/aeo-agent/run', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          url: site.value,
          competitors: effectiveChips
            .filter((chip) => chip.reason === null)
            .map((chip) => chip.value),
          ...(clientLabel.trim() ? { clientLabel: clientLabel.trim() } : {}),
          ...(orderId.trim() ? { orderId: orderId.trim() } : {}),
        }),
      });

      const payload = (await response.json().catch(() => null)) as
        | {
            reportId?: string;
            error?: string;
            field?: AeoRunField;
            fields?: Partial<Record<AeoRunField, string>>;
            skipped?: AeoRunSkippedCompetitor[];
          }
        | null;

      // 409 — прогон по этому сайту уже идёт: другой вход в тот же отчёт.
      if ((response.ok || response.status === 409) && payload?.reportId) {
        onSuccess(payload.reportId);
        return;
      }

      const message = payload?.error || copy.launchFailed;
      if (payload?.fields && Object.keys(payload.fields).length > 0) {
        setErrors(payload.fields);
      } else if (payload?.field) {
        setErrors({ [payload.field]: message });
      } else {
        setFormError(message);
      }
    } catch {
      setFormError(copy.launchFailed);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog.Root
      open={isOpen}
      onOpenChange={(open) => {
        if (!open && !submitting) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-[var(--mono-scrim)] backdrop-blur-[2px]" />
        <Dialog.Content
          data-agent-id={agentId}
          className="fixed left-1/2 top-1/2 z-50 flex max-h-[calc(100dvh_-_2rem)] w-[calc(100vw-2rem)] max-w-[520px] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-agentos border border-agentos-line bg-agentos-card shadow-lift focus:outline-none"
        >
          <header className="flex items-start justify-between gap-4 border-b border-agentos-line px-5 py-4">
            <div className="min-w-0">
              <p className="text-eyebrow uppercase text-agentos-subtle">{copy.title}</p>
              <Dialog.Title className="mt-1 text-h3 text-agentos-ink">
                {copy.runTitle}
              </Dialog.Title>
              <Dialog.Description className="mt-1 max-w-[420px] text-small text-agentos-muted">
                {copy.description}
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label={t.common.close}
                className="-mr-1 -mt-1 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-control text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
              >
                <X size={16} strokeWidth={1.8} aria-hidden="true" />
              </button>
            </Dialog.Close>
          </header>

          <form onSubmit={handleSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
              <div>
                <label
                  htmlFor="aeo-run-order"
                  className="text-caption font-medium text-agentos-muted"
                >
                  {copy.orderIdLabel}
                </label>
                <input
                  id="aeo-run-order"
                  value={orderId}
                  onChange={(event) => {
                    setOrderId(event.target.value);
                    setOrderLookup({ status: 'idle' });
                    setErrors((previous) => ({ ...previous, orderId: '' }));
                  }}
                  onBlur={() => {
                    if (orderId.trim()) void lookupOrder(orderId);
                  }}
                  onKeyDown={(event) => {
                    if (event.key !== 'Enter') return;
                    event.preventDefault();
                    void lookupOrder(orderId);
                  }}
                  placeholder={copy.orderIdPlaceholder}
                  maxLength={64}
                  aria-invalid={Boolean(errors.orderId)}
                  aria-describedby={errors.orderId ? 'aeo-run-order-error' : 'aeo-run-order-hint'}
                  className="mt-1.5 h-10 w-full rounded-control border border-agentos-line bg-agentos-bg px-3 font-mono text-small text-agentos-ink placeholder:text-agentos-subtle focus:border-agentos-ink/40 focus:outline-none focus:ring-2 focus:ring-agentos-ink/10"
                />
                {errors.orderId ? (
                  <p id="aeo-run-order-error" role="alert" className="mt-1 text-meta text-agentos-downText">
                    {errors.orderId}
                  </p>
                ) : orderLookup.status === 'loading' ? (
                  <p id="aeo-run-order-hint" className="mt-1 text-meta text-agentos-subtle">
                    {copy.orderIdResolving}
                  </p>
                ) : orderLookup.status === 'found' ? (
                  <div
                    id="aeo-run-order-hint"
                    className="mt-1.5 rounded-control border border-agentos-line bg-agentos-bg px-3 py-2 text-meta text-agentos-muted"
                  >
                    <p className="text-agentos-ink">
                      {orderLookup.accountName || copy.orderIdNoAccount}
                    </p>
                    <p>{orderLookup.accountEmail || copy.orderIdNoEmail}</p>
                    <p className="mt-0.5">
                      {copy.orderIdStatus(orderLookup.orderStatus)} ·{' '}
                      {orderLookup.siteUrl || copy.orderIdNoSite}
                    </p>
                  </div>
                ) : orderLookup.status === 'error' ? (
                  <p id="aeo-run-order-hint" role="alert" className="mt-1 text-meta text-agentos-downText">
                    {orderLookup.message}
                  </p>
                ) : (
                  <p id="aeo-run-order-hint" className="mt-1 text-meta text-agentos-subtle">
                    {copy.orderIdHint}
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="aeo-run-url" className="text-caption font-medium text-agentos-muted">
                  {copy.urlLabel}
                </label>
                <input
                  id="aeo-run-url"
                  value={url}
                  onChange={(event) => {
                    setUrl(event.target.value);
                    setErrors((previous) => ({ ...previous, url: '' }));
                  }}
                  onBlur={() => {
                    if (url.trim() && !siteReady) {
                      setErrors((previous) => ({ ...previous, url: siteErrorText(site.reason ?? 'invalid_url') }));
                    }
                  }}
                  placeholder={copy.urlPlaceholder}
                  maxLength={MAX_URL}
                  inputMode="url"
                  autoComplete="url"
                  autoFocus
                  disabled={orderSiteLocked}
                  aria-invalid={Boolean(errors.url)}
                  aria-describedby={errors.url ? 'aeo-run-url-error' : undefined}
                  className="mt-1.5 h-10 w-full rounded-control border border-agentos-line bg-agentos-bg px-3 text-small text-agentos-ink placeholder:text-agentos-subtle focus:border-agentos-ink/40 focus:outline-none focus:ring-2 focus:ring-agentos-ink/10 disabled:cursor-not-allowed disabled:opacity-60"
                />
                {errors.url ? (
                  <p id="aeo-run-url-error" role="alert" className="mt-1 text-meta text-agentos-downText">
                    {errors.url}
                  </p>
                ) : orderSiteLocked ? (
                  <p className="mt-1 text-meta text-agentos-subtle">{copy.orderIdSiteLocked}</p>
                ) : null}
              </div>

              <fieldset>
                <legend className="text-caption font-medium text-agentos-muted">
                  {copy.competitorsLabel}
                </legend>

                {chips.length > 0 ? (
                  <ul className="mt-1.5 flex flex-wrap gap-1.5" aria-label={copy.competitorsLabel}>
                    {chips.map((chip, index) => (
                      <li key={`${chip.value}-${chip.reason ?? 'ok'}-${index}`}>
                        <span
                          className={cn(
                            'inline-flex max-w-full items-center gap-1 rounded-full border px-2 py-1 text-meta',
                            chip.reason === null
                              ? 'border-agentos-line bg-agentos-bg text-agentos-muted'
                              : 'border-agentos-downLine bg-agentos-downSoft text-agentos-downText',
                          )}
                          title={chip.reason ? reasonText(chip.reason) : chip.value}
                        >
                          <span className="truncate">{chip.label}</span>
                          <button
                            type="button"
                            onClick={() => removeChip(chip.value)}
                            aria-label={copy.competitorsRemove(chip.label)}
                            className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
                          >
                            <X size={12} aria-hidden="true" />
                          </button>
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : null}

                <input
                  id="aeo-run-competitors"
                  value={competitorInput}
                  onChange={(event) => handleCompetitorChange(event.target.value)}
                  onKeyDown={handleCompetitorKeyDown}
                  placeholder={copy.competitorsPlaceholder}
                  aria-invalid={Boolean(errors.competitors)}
                  aria-describedby={errors.competitors ? 'aeo-run-competitors-error' : 'aeo-run-competitors-hint'}
                  className="mt-1.5 h-10 w-full rounded-control border border-agentos-line bg-agentos-bg px-3 text-small text-agentos-ink placeholder:text-agentos-subtle focus:border-agentos-ink/40 focus:outline-none focus:ring-2 focus:ring-agentos-ink/10"
                />
                {errors.competitors ? (
                  <p
                    id="aeo-run-competitors-error"
                    role="alert"
                    className="mt-1 text-meta text-agentos-downText"
                  >
                    {errors.competitors}
                  </p>
                ) : (
                  <p id="aeo-run-competitors-hint" className="mt-1 text-meta text-agentos-subtle">
                    {copy.competitorsHint}
                  </p>
                )}
              </fieldset>

              <div>
                <label
                  htmlFor="aeo-run-client"
                  className="text-caption font-medium text-agentos-muted"
                >
                  {copy.clientLabel}
                </label>
                <input
                  id="aeo-run-client"
                  value={clientLabel}
                  onChange={(event) => setClientLabel(event.target.value)}
                  placeholder={copy.clientPlaceholder}
                  maxLength={120}
                  className="mt-1.5 h-10 w-full rounded-control border border-agentos-line bg-agentos-bg px-3 text-small text-agentos-ink placeholder:text-agentos-subtle focus:border-agentos-ink/40 focus:outline-none focus:ring-2 focus:ring-agentos-ink/10"
                />
              </div>

              {formError ? (
                <p role="alert" className="break-words text-small text-agentos-downText">
                  {formError}
                </p>
              ) : null}
            </div>

            <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-agentos-line px-5 py-3">
              <Dialog.Close asChild>
                <button
                  type="button"
                  disabled={submitting}
                  className="inline-flex h-9 items-center justify-center whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-3 text-small font-medium text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {copy.cancel}
                </button>
              </Dialog.Close>
              <button
                type="submit"
                disabled={!canSubmit}
                aria-busy={submitting}
                className="inline-flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-control bg-agentos-ink px-3.5 text-small font-medium text-agentos-inverseInk transition-colors hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting ? (
                  <ThinkingOrb
                    state="searching"
                    size={20}
                    label={copy.scanning24}
                    decorative
                  />
                ) : (
                  <Play size={16} strokeWidth={2.2} aria-hidden="true" />
                )}
                {copy.submit}
              </button>
            </footer>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
