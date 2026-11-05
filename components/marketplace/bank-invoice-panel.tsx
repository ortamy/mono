'use client';

import type { MarketplaceCheckoutCopy } from '@/components/marketplace/copy';
import type { BankInvoiceDto } from '@/lib/marketplace/api-types';

/**
 * Экран ручного банковского счёта.
 *
 * Если реквизиты не заданы в env, панель не выдумывает IBAN, а честно говорит,
 * что их пришлёт менеджер: заказ уже создан и виден админу. Клиент получает
 * номер заказа — по нему он и платит, когда реквизиты придут.
 */
export interface BankInvoicePanelProps {
  invoice: BankInvoiceDto;
  amountUsd: number;
  copy: MarketplaceCheckoutCopy;
}

export function BankInvoicePanel({ invoice, amountUsd, copy }: BankInvoicePanelProps) {
  const requisites = invoice.requisites;

  return (
    <div className="space-y-4">
      <div>
        <p className="text-meta uppercase text-agentos-subtle">{copy.total}</p>
        <p className="mt-0.5 text-h3 tabular-nums leading-none text-agentos-ink">
          ${amountUsd.toFixed(2)}
        </p>
      </div>

      <dl className="space-y-2 rounded-agentos border border-agentos-line bg-agentos-bg p-3 text-small">
        <div className="flex items-start justify-between gap-3">
          <dt className="text-agentos-muted">{copy.bankReference}</dt>
          <dd className="font-mono text-agentos-ink">{invoice.reference}</dd>
        </div>

        {requisites ? (
          <>
            <div className="flex items-start justify-between gap-3">
              <dt className="text-agentos-muted">{copy.bankRecipient}</dt>
              <dd className="text-right text-agentos-ink">{requisites.recipient}</dd>
            </div>
            {requisites.bank ? (
              <div className="flex items-start justify-between gap-3">
                <dt className="text-agentos-muted">{copy.bankName}</dt>
                <dd className="text-right text-agentos-ink">{requisites.bank}</dd>
              </div>
            ) : null}
            <div className="flex items-start justify-between gap-3">
              <dt className="text-agentos-muted">{copy.bankIban}</dt>
              <dd className="break-all text-right font-mono text-agentos-ink">{requisites.iban}</dd>
            </div>
            {requisites.swift ? (
              <div className="flex items-start justify-between gap-3">
                <dt className="text-agentos-muted">{copy.bankSwift}</dt>
                <dd className="text-right font-mono text-agentos-ink">{requisites.swift}</dd>
              </div>
            ) : null}
          </>
        ) : null}
      </dl>

      <p className="text-small leading-[1.55] text-agentos-muted">
        {requisites ? copy.bankPurpose(invoice.reference) : copy.bankNoRequisites}
      </p>

      <p className="text-small leading-[1.55] text-agentos-muted">{copy.bankWaiting}</p>
    </div>
  );
}
