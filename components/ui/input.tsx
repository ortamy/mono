'use client';

import * as React from 'react';
import { cn } from '@/lib/utils';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  helper?: string;
}

export function Input({ className, label, error, helper, id, ...props }: InputProps) {
  // useId вызывается безусловно: иначе порядок хуков ломается, когда
  // компонент появляется с id и без него (react-hooks/rules-of-hooks).
  const generatedId = React.useId();
  const inputId = id || generatedId;
  return (
    <div className={cn('mb-4', className)}>
      {label && (
        <label
          htmlFor={inputId}
          className="mb-1.5 block text-[13px] font-medium text-agentos-ink"
        >
          {label}
        </label>
      )}
      <input
        id={inputId}
        className={cn(
          'h-11 w-full rounded-control border bg-agentos-card px-3 py-2.5 text-[14px] text-agentos-ink placeholder:text-agentos-subtle outline-none transition-colors',
          'focus:border-agentos-ink',
          error ? 'border-agentos-down' : 'border-agentos-line',
          className,
        )}
        {...props}
      />
      {error && (
        <p className="mt-1.5 text-[12px] leading-[1.5] text-agentos-down" role="alert">
          {error}
        </p>
      )}
      {helper && !error && (
        <p className="mt-1.5 text-[12px] leading-[1.5] text-agentos-faint">{helper}</p>
      )}
    </div>
  );
}