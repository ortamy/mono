'use client';

import { useEffect, useState } from 'react';
import { Check, Copy, TriangleAlert } from 'lucide-react';

import type { MarketplaceCheckoutCopy } from '@/components/marketplace/copy';
import type { CryptoInvoiceDto } from '@/lib/marketplace/api-types';
import { cn } from '@/lib/utils';

/**
 * Экран криптосчёта: адрес, QR, сумма, срок.
 *
 * QR приходит с сервера готовым SVG data-URI (lib/payments/qr.ts) — клиент не
 * тянет пакет `qrcode` и не рисует белый квадрат поверх тёмной темы: белый фон
 * уже внутри картинки.
 *
 * Таймер считается от `expiresAt` сервера. Локальный обратный отсчёт — только
 * подпись; решение «счёт истёк» принимает сервер.
 */
export interface CryptoInvoicePanelProps {
  invoice: CryptoInvoiceDto;
  amountUsd: number;
  copy: MarketplaceCheckoutCopy;
}

function minutesLeft(expiresAt: string): number {
  const parsed = Date.parse(expiresAt);
  if (!Number.isFinite(parsed)) return 0;
  return Math.max(0, Math.ceil((parsed - Date.now()) / 60_000));
}

export function CryptoInvoicePanel({ invoice, amountUsd, copy }: CryptoInvoicePanelProps) {
  const [copiedAddress, setCopiedAddress] = useState<string | null>(null);
  const [minutes, setMinutes] = useState(() => minutesLeft(invoice.expiresAt));
  const copied = copiedAddress === invoice.address;

  useEffect(() => {
    const timer = window.setInterval(() => setMinutes(minutesLeft(invoice.expiresAt)), 30_000);
    return () => window.clearInterval(timer);
  }, [invoice.expiresAt]);

  async function copyAddress() {
    try {
      await navigator.clipboard.writeText(invoice.address);
      setCopiedAddress(invoice.address);
    } catch {
      // Буфер недоступен (не https / нет разрешения) — адрес всё равно виден и
      // выделяется вручную. Молчаливая ошибка здесь честнее ложного «скопировано».
      setCopiedAddress(null);
    }
  }

  return (
    <div className="space-y-4">
      <div>
        <p className="text-meta uppercase text-agentos-subtle">{copy.addressLabel}</p>
        <p className="mt-1 break-all rounded-agentos border border-agentos-line bg-agentos-bg px-3 py-2 font-mono text-small leading-[1.6] text-agentos-ink">
          {invoice.address}
        </p>
        <div className="mt-2">
          <button
            type="button"
            onClick={copyAddress}
            className="inline-flex h-9 w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-3.5 text-ui font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
          >
            {copied ? (
              <Check size={14} strokeWidth={2} aria-hidden="true" />
            ) : (
              <Copy size={14} strokeWidth={1.7} aria-hidden="true" />
            )}
            {copied ? copy.copied : copy.copyAddress}
          </button>
        </div>
      </div>

      {invoice.qr ? (
        <div className="flex justify-center rounded-agentos border border-agentos-line bg-agentos-card p-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={invoice.qr}
            alt={copy.qrAlt}
            width={200}
            height={200}
            className="h-auto w-[min(200px,38dvh)]"
          />
        </div>
      ) : null}

      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
        <div>
          <p className="text-meta uppercase text-agentos-subtle">{copy.total}</p>
          <p className="mt-0.5 text-h3 tabular-nums leading-none text-agentos-ink">
            {amountUsd.toFixed(2)} {invoice.asset}
          </p>
        </div>
        <p className="text-meta text-agentos-subtle">{invoice.network}</p>
      </div>

      <p className="text-small text-agentos-muted">{copy.waiting}</p>

      <div className="flex items-center justify-between gap-2 border-t border-agentos-line pt-3">
        <p className="text-meta text-agentos-subtle">{copy.expiresIn(minutes)}</p>
      </div>

      <p className="flex items-start gap-1.5 text-meta leading-[1.5] text-agentos-subtle">
        <TriangleAlert
          size={13}
          strokeWidth={1.7}
          aria-hidden="true"
          className={cn('mt-0.5 shrink-0 text-agentos-down')}
        />
        {copy.cryptoWarning}
      </p>
    </div>
  );
}
