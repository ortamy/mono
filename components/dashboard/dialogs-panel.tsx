import { ArrowUpRight } from 'lucide-react';
import { CLIENT, DIALOGS, STATS, type DashboardTabId, type DialogRole } from '@/lib/dashboard-mock';
import { cn } from '@/lib/utils';
import { Card } from './ui';

interface DialogsPanelProps {
  onNavigate: (tab: DashboardTabId) => void;
}

function RoleTag({ role }: { role: DialogRole }) {
  const isAgent = role === 'agent';

  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-[12px] font-medium text-agentos-graphite">
      <span
        className={cn('h-1.5 w-1.5 rounded-full', isAgent ? 'bg-agentos-ink' : 'bg-agentos-faint')}
        aria-hidden="true"
      />
      {isAgent ? 'Агент' : 'Клиент'}
    </span>
  );
}

export function DialogsPanel({ onNavigate }: DialogsPanelProps) {
  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-agentos-line px-5 py-4 sm:px-6">
        <div>
          <h2 className="text-[15px] font-semibold tracking-[-0.2px] text-agentos-ink">Последние сообщения</h2>
          <p className="mt-1 text-[13px] leading-[1.55] text-agentos-muted">
            Пять последних сообщений из виджета на {CLIENT.domain}.
          </p>
        </div>
        <span className="font-mono text-[11px] text-agentos-faint">
          30 дней · {STATS.dialogs} сообщения
        </span>
      </div>

      {/* На узких экранах таблица превращается в список: горизонтальный скролл
          для переписки неудобен, а текст сообщений — главное в этом экране. */}
      <div className="hidden md:block">
        <table className="w-full border-collapse text-left">
          <caption className="sr-only">Последние пять сообщений из виджета</caption>
          <thead>
            <tr className="border-b border-agentos-line bg-agentos-bg/60 text-[10px] uppercase tracking-[0.1em] text-agentos-faint">
              <th scope="col" className="w-[148px] px-5 py-2.5 font-medium sm:px-6">
                Дата
              </th>
              <th scope="col" className="w-[104px] px-3 py-2.5 font-medium">
                Роль
              </th>
              <th scope="col" className="px-3 py-2.5 font-medium sm:pr-6">
                Текст
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-agentos-line">
            {DIALOGS.map((dialog) => (
              <tr key={dialog.id} className="align-top transition-colors duration-150 hover:bg-agentos-bg/70">
                <td className="whitespace-nowrap px-5 py-3.5 font-mono text-[11px] leading-[1.6] tabular-nums text-agentos-faint sm:px-6">
                  {dialog.dateLabel}
                </td>
                <td className="px-3 py-3.5">
                  <RoleTag role={dialog.role} />
                </td>
                <td className="px-3 py-3.5 pr-5 text-[13px] leading-[1.6] text-agentos-graphite sm:pr-6">
                  {dialog.text}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ul className="divide-y divide-agentos-line md:hidden">
        {DIALOGS.map((dialog) => (
          <li key={dialog.id} className="px-5 py-4">
            <div className="flex items-center justify-between gap-3">
              <RoleTag role={dialog.role} />
              <span className="font-mono text-[11px] tabular-nums text-agentos-faint">{dialog.dateLabel}</span>
            </div>
            <p className="mt-2 text-[13px] leading-[1.6] text-agentos-graphite">{dialog.text}</p>
          </li>
        ))}
      </ul>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-agentos-line px-5 py-3 sm:px-6">
        <p className="text-[11px] leading-[1.5] text-agentos-faint">
          Показаны последние 5 из {STATS.dialogs} сообщений за месяц.
        </p>
        <button
          type="button"
          onClick={() => onNavigate('knowledge')}
          className="inline-flex items-center gap-1 text-[11px] font-medium text-agentos-ink underline decoration-agentos-line underline-offset-2 transition-colors hover:decoration-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
        >
          Настроить ответы
          <ArrowUpRight size={12} strokeWidth={1.8} aria-hidden="true" />
        </button>
      </div>
    </Card>
  );
}
