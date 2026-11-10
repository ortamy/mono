import { cn } from '@/lib/utils';

/**
 * Бейдж анонса: «В разработке».
 *
 * Товар уже стоит в каталоге, но продавать его нельзя: у роли ещё нет
 * рантайма, а слаги перечислены в `STUB_AGENT_SLUGS` (`lib/agents/types.ts`).
 * Поэтому бейдж нейтральный, а не сигнальный: это не ошибка и не распродажа, а
 * честная маркировка «карточка опубликована заранее». Токены, без цвета и без
 * dark-варианта — как у остальных бейджей каталога (`docs/ui/RULES.md` §2).
 */
export function StubBadge({
  label,
  className,
}: {
  label: string;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex flex-none items-center rounded-control border border-agentos-line bg-agentos-soft px-1.5 py-0.5',
        'font-mono text-meta uppercase tracking-[0.08em] text-agentos-graphite',
        className,
      )}
    >
      {label}
    </span>
  );
}
