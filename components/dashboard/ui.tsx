import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/**
 * Мелкие презентационные детали кабинета: карточка, надзаголовок, статус.
 * Живут отдельно от панелей, чтобы одинаковые отступы и радиусы не
 * расползались по четырём файлам.
 */

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <section className={cn('rounded-agentos border border-agentos-line bg-agentos-card', className)}>
      {children}
    </section>
  );
}

export function Eyebrow({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <p className={cn('text-[11px] font-medium uppercase tracking-[0.1em] text-agentos-subtle', className)}>
      {children}
    </p>
  );
}

/**
 * Статус подписки. Зелёный только у точки: текст остаётся графитовым, иначе
 * семантический цвет начинает конкурировать с акцентом интерфейса.
 *
 * Подпись обязательна: ui.tsx намеренно остаётся серверным модулем (его
 * импортируют /pricing и /partners), поэтому словарь сюда не подключается —
 * локаль передаёт вызывающая панель.
 */
export function StatusPill({ label }: { label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-agentos-line bg-agentos-bg px-2.5 py-1 text-[11px] font-medium text-agentos-graphite">
      <span className="h-1.5 w-1.5 rounded-full bg-agentos-up" aria-hidden="true" />
      {label}
    </span>
  );
}
