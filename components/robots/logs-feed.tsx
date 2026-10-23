import { CircleAlert, CircleCheck, Clock } from 'lucide-react';
import { AGENT_BY_ID, LOGS, LOG_STATS, type RobotLogEntry } from '@/lib/robots-log';
import { cn } from '@/lib/utils';

/**
 * Лента последних действий агентов.
 *
 * Строка — список, а не <table>: на телефоне четыре колонки не помещаются, и
 * таблица либо вылезала бы за карточку, либо требовала горизонтального скролла.
 * Один и тот же <li> перестраивается: до xl это две строки (время · агент ·
 * статус, ниже действие), от xl — четыре колонки таблицы. Обёртка с
 * `xl:contents` на широком экране растворяется, и её дети становятся ячейками
 * сетки, поэтому разметка остаётся одной, без дублирования строки.
 *
 * Порог именно xl, а не md: в двухколоночной раскладке страница включается с
 * lg, но лента получает ~500px, и четыре колонки в них превращают каждое
 * действие в столбик из четырёх строк. До xl строке честнее оставаться
 * двухстрочной.
 *
 * Логи приходят уже отсортированными от свежего к старому (lib/robots-log.ts).
 */

/**
 * Статус. Цвет несёт только иконка: подпись остаётся графитовой, как в бейджах
 * кабинета (components/dashboard/ui.tsx). Иначе лента пестреет и семантика
 * начинает конкурировать с акцентом интерфейса.
 */
const STATUS_META = {
  ok: { label: 'Успешно', Icon: CircleCheck, icon: 'text-agentos-up' },
  error: { label: 'Сбой', Icon: CircleAlert, icon: 'text-agentos-down' },
} as const;

export default function LogsFeed() {
  return (
    <section
      aria-labelledby="logs-title"
      className="flex min-w-0 flex-col rounded-agentos border border-agentos-line bg-agentos-card"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-agentos-line px-5 py-4">
        <div className="min-w-0">
          {/* tracking сбрасываем явно: глобальное `h1,h2` в globals.css задаёт
              -2.5px, и на 14px подпись слипается в одно слово. */}
          <h2
            id="logs-title"
            className="text-[14px] font-medium leading-tight tracking-[-0.2px] text-agentos-ink"
          >
            Лента действий
          </h2>
          <p className="mt-1 text-[11px] leading-tight text-agentos-faint">
            {LOG_STATS.actions} записей, из них {LOG_STATS.errors} со сбоем
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-agentos-line bg-agentos-bg px-2.5 py-1 text-[11px] text-agentos-muted">
          <Clock size={11} strokeWidth={1.8} aria-hidden="true" />
          сегодня
        </span>
      </div>

      {/* Заголовок колонок — только там, где строка действительно табличная. */}
      <div
        aria-hidden="true"
        className="hidden grid-cols-[56px_120px_1fr_104px] gap-4 border-b border-agentos-line px-5 py-2 text-[10px] uppercase tracking-[0.1em] text-agentos-faint xl:grid"
      >
        <span>Время</span>
        <span>Агент</span>
        <span>Действие</span>
        <span className="text-right">Статус</span>
      </div>

      <ol className="min-w-0 flex-1">
        {LOGS.map((entry, index) => (
          <LogRow key={`${entry.time}-${entry.agent}-${index}`} entry={entry} />
        ))}
      </ol>
    </section>
  );
}

function LogRow({ entry }: { entry: RobotLogEntry }) {
  const agent = AGENT_BY_ID.get(entry.agent);
  const status = STATUS_META[entry.status] ?? STATUS_META.ok;
  const StatusIcon = status.Icon;

  return (
    <li className="border-b border-agentos-line/70 px-5 py-3 last:border-b-0 xl:grid xl:grid-cols-[56px_120px_1fr_104px] xl:items-center xl:gap-4">
      <div className="flex items-baseline gap-2.5 xl:contents">
        <span className="shrink-0 text-[11px] tabular-nums leading-none text-agentos-faint xl:order-1 xl:text-[12px]">
          {entry.time}
        </span>

        <span className="min-w-0 text-[12px] font-medium leading-none text-agentos-ink xl:order-2 xl:truncate">
          {agent?.name ?? entry.agent}
        </span>

        <span className="ml-auto inline-flex shrink-0 items-center gap-1.5 text-[11px] leading-none text-agentos-graphite xl:order-4 xl:ml-0 xl:justify-end">
          <StatusIcon size={13} strokeWidth={1.9} aria-hidden="true" className={cn('shrink-0', status.icon)} />
          {status.label}
        </span>
      </div>

      <p className="mt-1.5 min-w-0 text-[13px] leading-[1.45] text-agentos-muted xl:order-3 xl:mt-0">
        {entry.action}
      </p>
    </li>
  );
}
