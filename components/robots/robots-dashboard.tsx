'use client';

import { useMemo, useState } from 'react';
import { Activity, Bot, Timer, TriangleAlert, type LucideIcon } from 'lucide-react';

import AgentsTree from '@/components/robots/agents-tree';
import LogsFeed from '@/components/robots/logs-feed';
import RunTaskDialog from '@/components/robots/run-task-dialog';
import { AGENTS, LOGS, formatHours, savedHours, type RobotAgent, type RobotLogEntry } from '@/lib/robots-log';
import { cn } from '@/lib/utils';

/**
 * Пульт /robots как интерактивный дашборд.
 *
 * Клиентская граница одна на всю рабочую область: фильтр по агенту,
 * переключатель «только сбои» и мок-запуск задачи меняют один и тот же набор
 * записей, поэтому состояние живёт здесь, а дерево и лента остаются
 * презентационными — они получают данные и колбэки пропами.
 *
 * Данные по-прежнему статические (data/robots-log.json, GitHub Pages без
 * сервера): запуск задачи ничего не отправляет, а добавляет запись в локальный
 * список. Пометка `mock` нужна, чтобы такие строки можно было отличить от
 * реальных, когда появится трекер.
 *
 * Шапка с цифрами тоже здесь: «сэкономлено времени» считается от длины ленты,
 * а лента после мок-запуска растёт — значит, счётчик обязан пересчитаться.
 */

/** Запись ленты, дополненная полями мок-запуска. */
export interface FeedEntry extends RobotLogEntry {
  /** Текст задачи из модалки «Запустить» — печатается под действием. */
  task?: string;
  /** Запись создана в этой сессии, а не пришла из JSON. */
  mock?: boolean;
}

/** Текущее время подписью «ЧЧ:ММ» — в том же формате, что и записи в JSON. */
function nowLabel(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

export default function RobotsDashboard() {
  /** null — лента показывает всех агентов. */
  const [selectedAgentId, setSelectedAgentId] = useState<string | null>(null);
  const [errorsOnly, setErrorsOnly] = useState(false);
  const [launched, setLaunched] = useState<FeedEntry[]>([]);
  /** Агент, для которого открыта модалка запуска; null — модалка закрыта. */
  const [runTarget, setRunTarget] = useState<RobotAgent | null>(null);
  /**
   * Текст для скринридера: запись появляется в ленте, но при включённом
   * фильтре она может оказаться вне поля зрения, поэтому дублируем голосом.
   */
  const [announcement, setAnnouncement] = useState('');

  const entries = useMemo<FeedEntry[]>(() => [...launched, ...LOGS], [launched]);

  const selectedAgent = selectedAgentId
    ? AGENTS.find((agent) => agent.id === selectedAgentId) ?? null
    : null;

  const stats = useMemo(
    () => ({
      agents: AGENTS.length,
      actions: entries.length,
      errors: entries.filter((entry) => entry.status === 'error').length,
      saved: savedHours(entries.length),
    }),
    [entries],
  );

  /**
   * Клик по карточке — переключатель: повторное нажатие на выбранного агента
   * возвращает ленту ко всем записям, иначе выйти из фильтра можно было бы
   * только кнопкой «Сбросить».
   */
  function toggleAgent(agent: RobotAgent) {
    setSelectedAgentId((current) => (current === agent.id ? null : agent.id));
  }

  function resetFilters() {
    setSelectedAgentId(null);
    setErrorsOnly(false);
  }

  /**
   * Мок-запуск: запись встаёт в начало ленты (свежее сверху). Фильтр по агенту
   * переключается на запущенного, а «только сбои» снимается — иначе новая
   * строка со статусом «Успешно» просто не появилась бы на экране.
   */
  function launchTask(agent: RobotAgent, task: string) {
    const entry: FeedEntry = {
      time: nowLabel(),
      agent: agent.id,
      action: `Агент ${agent.name}: задача запущена`,
      status: 'ok',
      task,
      mock: true,
    };

    setLaunched((current) => [entry, ...current]);
    setErrorsOnly(false);
    setSelectedAgentId((current) => (current && current !== agent.id ? agent.id : current));
    setAnnouncement(`${entry.action}. Задача: ${task}`);
    setRunTarget(null);
  }

  return (
    <>
      {/* Шапка страницы: сразу цифры, затем рабочая область — дашборд не
          нуждается в большом hero, его открывают за делом. */}
      <section className="border-b border-agentos-line">
        <div className="mx-auto w-full max-w-[1280px] px-5 pb-7 pt-9 sm:px-8 sm:pb-8 sm:pt-11">
          <div className="flex flex-wrap items-end justify-between gap-6">
            <div className="min-w-0">
              <p className="text-[11px] uppercase tracking-[0.1em] text-agentos-faint">
                Внутренний пульт
              </p>
              <h1 className="mt-2 text-[30px] font-semibold leading-[1.05] tracking-[-1.4px] text-agentos-ink sm:text-[40px]">
                Команда агентов
              </h1>
              <p className="mt-3 max-w-[560px] text-[14px] leading-[1.6] text-agentos-muted">
                Supervisor раздаёт задачи, исполнители отчитываются. Слева — структура
                подчинения, справа — что происходило в последние часы.
              </p>
            </div>

            <DashboardStats stats={stats} />
          </div>
        </div>
      </section>

      <div className="mx-auto w-full max-w-[1280px] px-5 py-6 sm:px-8 lg:py-8">
        {/* Дерево слева, лента справа. Дерево липнет к верхнему краю на
            широких экранах: лента длиннее, и без этого схема уезжала бы
            вверх, пока читаешь действия. */}
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,440px)_minmax(0,1fr)]">
          <div className="lg:sticky lg:top-5">
            <AgentsTree selectedAgentId={selectedAgentId} onSelect={toggleAgent} onRun={setRunTarget} />
          </div>

          <LogsFeed
            entries={entries}
            selectedAgent={selectedAgent}
            errorsOnly={errorsOnly}
            onToggleErrorsOnly={() => setErrorsOnly((current) => !current)}
            onResetFilters={resetFilters}
          />
        </div>
      </div>

      <p className="sr-only" role="status" aria-live="polite">
        {announcement}
      </p>

      <RunTaskDialog
        agent={runTarget}
        onOpenChange={(open) => !open && setRunTarget(null)}
        onLaunch={launchTask}
      />
    </>
  );
}

/**
 * Счётчики дашборда.
 *
 * Четыре карточки в ряд держатся от sm; на 375px «СЭКОНОМЛЕНО ВРЕМЕНИ» с
 * иконкой не влезает в четверть строки, поэтому на телефоне сетка 2×2, а на
 * широком экране — 4×1. Границы ячеек считаются по индексу, а не по порядку в
 * DOM: при 2×2 разделители должны идти и по вертикали, и по горизонтали.
 *
 * Блок не `shrink-0`: его ширина по содержимому (776px) больше доступной на
 * 768px, и запрет сжатия выталкивал страницу в горизонтальный скролл. Колонки
 * объявлены как minmax(0, 1fr), поэтому подписи переносятся, а не расширяют
 * сетку; ниже lg блок занимает всю строку и делит её поровну.
 */
function DashboardStats({ stats }: { stats: { agents: number; actions: number; errors: number; saved: number } }) {
  const items: { label: string; value: string; Icon: LucideIcon }[] = [
    { label: 'Агентов', value: String(stats.agents), Icon: Bot },
    { label: 'Действий', value: String(stats.actions), Icon: Activity },
    { label: 'Со сбоем', value: String(stats.errors), Icon: TriangleAlert },
    { label: 'Сэкономлено времени', value: formatHours(stats.saved), Icon: Timer },
  ];

  return (
    <dl className="grid w-full min-w-0 grid-cols-2 rounded-agentos border border-agentos-line bg-agentos-card sm:grid-cols-4 lg:w-auto">
      {items.map((item, index) => {
        const Icon = item.Icon;
        return (
          <div
            key={item.label}
            className={cn(
              'min-w-0 px-3 py-2.5 sm:px-4 sm:py-3',
              index % 2 === 1 && 'border-l border-agentos-line',
              index >= 2 && 'border-t border-agentos-line sm:border-t-0',
              index > 0 && 'sm:border-l sm:border-agentos-line',
            )}
          >
            <dt className="flex items-start gap-1 text-[9px] uppercase leading-[1.25] tracking-[0.06em] text-agentos-faint sm:gap-1.5 sm:text-[10px]">
              <Icon size={10} strokeWidth={1.9} aria-hidden="true" className="mt-[1px] shrink-0" />
              {item.label}
            </dt>
            <dd className="mt-1.5 text-[20px] font-semibold leading-none tracking-[-0.6px] tabular-nums text-agentos-ink sm:text-[22px]">
              {item.value}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
