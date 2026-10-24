import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** Карточка админки. Палитра и радиусы те же, что в кабинете клиента. */
export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <section className={cn('rounded-agentos border border-agentos-line bg-agentos-card', className)}>
      {children}
    </section>
  );
}
