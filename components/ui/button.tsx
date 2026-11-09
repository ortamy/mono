'use client';

import * as React from 'react';
import { cn } from '@/lib/utils';
import { ThinkingOrb } from '@/components/admin/ThinkingOrb';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'outline';
  size?: 'sm' | 'md' | 'lg';
  isLoading?: boolean;
}

const variants = {
  primary: 'bg-agentos-ink text-white hover:bg-agentos-graphite',
  secondary: 'bg-agentos-soft text-agentos-ink hover:bg-agentos-card',
  ghost: 'text-agentos-ink hover:bg-agentos-soft',
  outline: 'border border-agentos-line text-agentos-ink hover:bg-agentos-soft',
};

const sizes = {
  sm: 'h-9 px-3 text-[13px]',
  md: 'h-11 px-5 text-[14px]',
  lg: 'h-14 px-8 text-base min-w-[240px]',
};

export function Button({
  className,
  variant = 'primary',
  size = 'md',
  isLoading = false,
  children,
  disabled,
  ...props
}: ButtonProps) {
  return (
    <button
      type="button"
      disabled={disabled || isLoading}
      className={cn(
        'inline-flex items-center justify-center whitespace-nowrap rounded-control font-medium transition-colors disabled:opacity-60 disabled:pointer-events-none',
        variants[variant],
        sizes[size],
        className,
      )}
      {...props}
    >
      {isLoading && (
        <>
          <span role="status" aria-live="polite" className="sr-only">
            Загрузка
          </span>
          <ThinkingOrb state="working" size={20} label="Загрузка" decorative />
        </>
      )}
      {children}
    </button>
  );
}