'use client';

/**
 * Панель над печатным отчётом: «К отчёту» и повторный вызов печати.
 *
 * На бумагу не попадает (`print:hidden`). Нужна на случай, если браузер
 * заблокировал автоматический `window.print()` или пользователь закрыл диалог
 * и хочет распечатать ещё раз — без перезагрузки страницы.
 */

import Link from 'next/link';
import { ArrowLeft, Printer } from 'lucide-react';

const QUIET =
  'inline-flex h-9 items-center gap-1.5 rounded-control border border-agentos-line bg-agentos-card px-3 text-small text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30';

const PRIMARY =
  'inline-flex h-9 items-center gap-1.5 rounded-control bg-agentos-ink px-3 text-small font-medium text-agentos-inverseInk transition-colors hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30';

export interface AeoPrintToolbarProps {
  reportId: string;
}

export default function AeoPrintToolbar({ reportId }: AeoPrintToolbarProps) {
  return (
    <div className="mx-auto flex w-full max-w-[860px] items-center justify-between gap-3 px-6 pt-6 print:hidden">
      <Link href={`/admin/agents/aeo/${reportId}`} className={QUIET}>
        <ArrowLeft size={16} aria-hidden="true" />
        К отчёту
      </Link>
      <button type="button" onClick={() => window.print()} className={PRIMARY}>
        <Printer size={16} aria-hidden="true" />
        Печать
      </button>
    </div>
  );
}
