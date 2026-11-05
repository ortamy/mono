'use client';

import { useState } from 'react';
import { Check, X } from 'lucide-react';

import type { MarketplaceCheckoutCopy } from '@/components/marketplace/copy';
import { cn } from '@/lib/utils';

/**
 * Промокод: свёрнутая ссылка и поле.
 *
 * Валидации на клиенте нет: `onApply` — это запрос на сервер, который вернул
 * либо скидку, либо отказ. Поэтому в компоненте нет списка кодов и нет арифметики
 * — только состояние «применён/не применён».
 */
export interface AppliedPromo {
  code: string;
  percent: number;
}

export interface PromoCodeFieldProps {
  copy: MarketplaceCheckoutCopy;
  applied: AppliedPromo | null;
  pending: boolean;
  error: string | null;
  disabled?: boolean;
  onApply: (code: string) => void;
  onRemove: () => void;
}

export function PromoCodeField({
  copy,
  applied,
  pending,
  error,
  disabled = false,
  onApply,
  onRemove,
}: PromoCodeFieldProps) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState('');

  if (applied) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-agentos border border-agentos-line bg-agentos-bg px-3 py-2">
        <span className="inline-flex items-center gap-1.5 text-small text-agentos-ink">
          <Check size={14} strokeWidth={2} aria-hidden="true" />
          {copy.promoApplied(applied.code, applied.percent)}
        </span>
        <button
          type="button"
          onClick={onRemove}
          disabled={disabled}
          className="inline-flex items-center gap-1 whitespace-nowrap rounded-control px-1.5 py-0.5 text-meta text-agentos-muted transition-colors hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <X size={12} strokeWidth={1.8} aria-hidden="true" />
          {copy.promoRemove}
        </button>
      </div>
    );
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        disabled={disabled}
        className="inline-flex text-small text-agentos-muted underline underline-offset-4 transition-colors hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {copy.promoLink}
      </button>
    );
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (!pending && value.trim()) onApply(value);
      }}
      className="space-y-2"
    >
      <label className="block">
        <span className="mb-1 block text-meta uppercase text-agentos-subtle">{copy.promoLabel}</span>
        <span className="flex gap-2">
          <input
            type="text"
            value={value}
            onChange={(event) => setValue(event.target.value)}
            placeholder={copy.promoPlaceholder}
            autoComplete="off"
            disabled={disabled || pending}
            className="h-10 w-full rounded-control border border-agentos-line bg-agentos-bg px-3 font-mono text-ui uppercase text-agentos-ink placeholder:uppercase placeholder:text-agentos-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
          />
          <button
            type="submit"
            disabled={disabled || pending || !value.trim()}
            className={cn(
              'inline-flex h-10 shrink-0 items-center justify-center whitespace-nowrap rounded-control bg-agentos-ink px-3.5 text-ui font-medium text-agentos-inverseInk transition-opacity hover:opacity-85',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg',
              'disabled:cursor-not-allowed disabled:opacity-60',
            )}
          >
            {copy.promoApply}
          </button>
        </span>
      </label>

      {error ? (
        <p role="alert" className="text-meta text-agentos-ink">
          {error}
        </p>
      ) : null}
    </form>
  );
}
