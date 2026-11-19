'use client';

import Link from 'next/link';
import { ArrowLeft, Printer } from 'lucide-react';

/**
 * Панель над печатным отчётом AgentOps.
 *
 * На бумагу не попадает (`print:hidden`): в PDF нужен документ, а не кнопки.
 * Повторная печать без перезагрузки — на случай, если браузер заблокировал
 * автоматический вызов или пользователь закрыл диалог.
 */
export function AgentOpsPrintToolbar({ backHref }: { backHref: string }) {
  return (
    <div className="mx-auto flex w-full max-w-[860px] items-center justify-between gap-3 px-6 pt-6 print:hidden">
      <Link
        href={backHref}
        className="inline-flex h-9 items-center gap-1.5 rounded-control border border-agentos-line bg-agentos-card px-3 text-small text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
      >
        <ArrowLeft size={16} aria-hidden="true" />
        Назад
      </Link>
      <button
        type="button"
        onClick={() => window.print()}
        className="inline-flex h-9 items-center gap-1.5 rounded-control bg-agentos-ink px-3 text-small font-medium text-agentos-inverseInk transition-colors hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
      >
        <Printer size={16} aria-hidden="true" />
        Печать
      </button>
    </div>
  );
}
