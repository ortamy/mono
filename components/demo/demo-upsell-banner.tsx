import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';

import { cn } from '@/lib/utils';

/**
 * Плашка на демо-сайте: «вам нужен такой же ИИ-сотрудник?»
 *
 * Демо — чужой сайт со своей айдентикой, но плашка принадлежит mono., поэтому
 * она собрана на agentos-токенах: переключается вместе с темой сайта и не
 * спорит ни с одной палитрой демо (светлой, тёплой, синей). Ставится между
 * контентом демо и его подвалом — это последний экран, а не часть макета
 * клиента.
 *
 * `href` приходит из lib/demo-upsell.ts: у dental-house, hotel и legal свои
 * коммерческие лендинги, остальные демо ведут на /ai-agents. Подпись ссылки —
 * два слова, по правилу UI §1 (docs/ui/RULES.md).
 */
export default function DemoUpsellBanner({
  href,
  className,
}: {
  /** Коммерческий лендинг, куда ведёт «Узнать подробнее». */
  href: string;
  className?: string;
}) {
  return (
    <aside
      aria-label="Предложение AI-сотрудника"
      className={cn(
        'border-t border-agentos-line bg-agentos-soft px-5 py-4 text-center sm:px-8',
        className,
      )}
    >
      <p className="text-caption text-agentos-muted">
        Вам нужен такой же ИИ-сотрудник?{' '}
        <Link
          href={href}
          className="inline-flex items-center gap-1 rounded-[2px] font-medium text-agentos-ink underline decoration-agentos-line underline-offset-4 transition-colors hover:decoration-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-soft"
        >
          Узнать подробнее
          <ArrowUpRight size={13} strokeWidth={1.8} aria-hidden="true" />
        </Link>
      </p>
    </aside>
  );
}
