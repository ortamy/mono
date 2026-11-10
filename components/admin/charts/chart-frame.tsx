'use client';

import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

import { cn } from '@/lib/utils';

import { Card } from '../ui';

/**
 * Общая рамка трёх графиков внизу `/admin/analytics`.
 *
 * Зачем одна на всех: у карточек обязан совпадать ритм (заголовок, подзаголовок,
 * правый слот, подвал), иначе три графика рядом читаются как три разных продукта.
 * Никакой логики данных здесь нет — только разметка.
 */
export function ChartFrame({
  title,
  subtitle,
  icon: Icon,
  action,
  footnote,
  children,
  className,
}: {
  title: string;
  subtitle: string;
  icon?: LucideIcon;
  /** Правый слот шапки: переключатель или легенда. */
  action?: ReactNode;
  /** Подвал: оговорки и агрегаты. Необязателен. */
  footnote?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Card className={cn('flex min-w-0 flex-col p-5 sm:p-6', className)}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-ui font-semibold text-agentos-ink">{title}</h3>
          <p className="mt-0.5 text-meta text-agentos-muted">{subtitle}</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {action}
          {Icon ? (
            <Icon size={16} strokeWidth={1.7} className="text-agentos-subtle" aria-hidden="true" />
          ) : null}
        </div>
      </div>

      <div className="mt-4 flex min-w-0 flex-1 flex-col">{children}</div>

      {footnote ? (
        <div className="mt-3 border-t border-agentos-line pt-3 text-meta leading-relaxed text-agentos-subtle">
          {footnote}
        </div>
      ) : null}
    </Card>
  );
}

/** Пустое состояние карточки: одна честная строка, а не пустой график. */
export function ChartEmpty({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-1 py-8 text-center">
      <p className="text-small font-medium text-agentos-graphite">{title}</p>
      {hint ? (
        <p className="max-w-[280px] text-meta leading-relaxed text-agentos-subtle">{hint}</p>
      ) : null}
    </div>
  );
}
