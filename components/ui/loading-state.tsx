'use client';

import { ThinkingOrb } from '@/components/admin/ThinkingOrb';
import type { OrbSize, OrbState } from '@/components/admin/ThinkingOrb';
import { cn } from '@/lib/utils';

/**
 * Текстовый статус загрузки по стандарту дизайн-системы.
 *
 * Единственный разрешённый способ показать «что-то грузится»: ThinkingOrb +
 * локализованный текст, объединённые в `role="status"` с `aria-live`. Не
 * используйте `Loader2`, `animate-spin` или голый текст «Загружаем…».
 */
export function LoadingState({
  label,
  size = 20,
  state = 'working',
  className,
}: {
  label: string;
  size?: OrbSize;
  state?: OrbState;
  className?: string;
}) {
  return (
    <span
      role="status"
      aria-live="polite"
      className={cn('inline-flex items-center gap-2 text-small text-agentos-muted', className)}
    >
      <ThinkingOrb state={state} size={size} label={label} decorative />
      <span>{label}</span>
    </span>
  );
}
