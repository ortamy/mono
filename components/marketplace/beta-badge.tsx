import { cn } from '@/lib/utils';

/**
 * Бейдж раннего доступа.
 *
 * Тихо-янтарный, а не сигнальный: товар продаётся, поэтому бейдж — честная
 * маркировка, а не «ошибка». Рамка и текст — из токенов, заливка — фон
 * страницы: opacity-модификаторы на CSS-переменных здесь не работают, а
 * яркая плашка спорила бы с кнопкой покупки (docs/ui/RULES.md §2).
 */
export function BetaBadge({
  label,
  className,
}: {
  label: string;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex flex-none items-center rounded-control border border-agentos-warn bg-agentos-bg px-1.5 py-0.5',
        'font-mono text-meta uppercase tracking-[0.08em] text-agentos-warn',
        className,
      )}
    >
      {label}
    </span>
  );
}
