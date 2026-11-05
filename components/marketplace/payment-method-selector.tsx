'use client';

import { Bitcoin, Landmark } from 'lucide-react';

import type { MarketplaceCheckoutCopy } from '@/components/marketplace/copy';
import type { CheckoutMethodDto } from '@/lib/marketplace/api-types';
import { cn } from '@/lib/utils';

/**
 * Выбор способа оплаты: две карточки-радио.
 *
 * Крипта скрывается, если сервер не настроил BlockBee (`methods.crypto` из
 * каталога): кнопка, которая заведомо отвечает 503, хуже её отсутствия.
 * Банк доступен всегда — заказ создаётся и ждёт подтверждения админа.
 */
export interface PaymentMethodSelectorProps {
  value: CheckoutMethodDto;
  onChange: (method: CheckoutMethodDto) => void;
  copy: MarketplaceCheckoutCopy;
  cryptoEnabled: boolean;
  disabled?: boolean;
}

export function PaymentMethodSelector({
  value,
  onChange,
  copy,
  cryptoEnabled,
  disabled = false,
}: PaymentMethodSelectorProps) {
  const methods: Array<{
    id: CheckoutMethodDto;
    title: string;
    hint: string;
    icon: typeof Bitcoin;
    enabled: boolean;
  }> = [
    {
      id: 'blockbee',
      title: copy.methodCrypto,
      hint: copy.methodCryptoHint,
      icon: Bitcoin,
      enabled: cryptoEnabled,
    },
    {
      id: 'manual',
      title: copy.methodBank,
      hint: copy.methodBankHint,
      icon: Landmark,
      enabled: true,
    },
  ];

  const visible = methods.filter((method) => method.enabled);

  return (
    <div
      role="radiogroup"
      aria-label={copy.methodsTitle}
      className="grid gap-2 sm:grid-cols-2"
    >
      {visible.map((method) => {
        const active = value === method.id;
        const Icon = method.icon;
        return (
          <button
            key={method.id}
            type="button"
            role="radio"
            aria-checked={active}
            disabled={disabled}
            onClick={() => onChange(method.id)}
            className={cn(
              'flex items-start gap-2.5 rounded-agentos border p-3 text-left transition-colors',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg',
              active
                ? 'border-agentos-ink bg-agentos-bg'
                : 'border-agentos-line bg-agentos-card hover:bg-agentos-soft',
              disabled && 'cursor-not-allowed opacity-60',
            )}
          >
            <span
              className={cn(
                'mt-0.5 flex h-7 w-7 flex-none items-center justify-center rounded-control border',
                active
                  ? 'border-agentos-ink text-agentos-ink'
                  : 'border-agentos-line text-agentos-muted',
              )}
            >
              <Icon size={14} strokeWidth={1.8} aria-hidden="true" />
            </span>
            <span className="min-w-0">
              <span className="block text-ui font-medium text-agentos-ink">{method.title}</span>
              <span className="mt-0.5 block text-meta text-agentos-subtle">{method.hint}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
