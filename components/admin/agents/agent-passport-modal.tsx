'use client';

import { useState, type KeyboardEvent } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Gauge, History, Layers, Play, X } from 'lucide-react';
import { ThinkingOrb } from '../ThinkingOrb';

import { isStubAgent, type AgentRun, type AgentSummary } from '@/lib/agents/types';
import { agentIntelligenceLevel } from '@/lib/agents/intelligence';
import { cn } from '@/lib/utils';
import { IntelligenceBadge } from '@/components/ui/intelligence-badge';

import { useAdminI18n } from '../i18n';
import { AgentGlyph } from './agent-icon';
import { PRIORITY_DOT } from './priority-dot';
import HistoryTab from './passport/history-tab';
import OverviewTab from './passport/overview-tab';
import StackTab from './passport/stack-tab';

/**
 * Вкладки паспорта. Порядок — это же порядок стрелок клавиатуры.
 *
 * Три вкладки вместо одного длинного скролла: у «что делает», «чем работает» и
 * «что делал» разные вопросы и разная плотность. Скролл на 700 px превращал бы
 * модалку в страницу, где кнопка запуска уезжает с экрана.
 *
 * Аккордеон и двухколоночная сетка отвергнуты: аккордеон прячет контекст
 * запуска за кликами, а две колонки на 720 px сжимают описание до ~45 знаков в
 * строке и не вмещают строки истории.
 */
type PassportTab = 'overview' | 'stack' | 'history';

const TAB_ORDER: readonly PassportTab[] = ['overview', 'stack', 'history'];

/**
 * «Паспорт агента» — модалка-дашборд роли: обзор, стек и история запусков.
 *
 * Зачем переписан. Раньше паспорт показывал пять текстовых полей — то же, что
 * карточка, только без обрезки описания. Админ открывал его, чтобы решить
 * «запускать или нет», и не видел ни последних запусков, ни того, чем роль
 * реально отвечает. Теперь первый экран — три показателя и регламент, вторая
 * вкладка — модель и источники данных, третья — последние пять отчётов с
 * переходом в полный текст.
 *
 * Кнопка запуска общая с карточкой (`onRun`): второй путь запуска разошёлся бы
 * по блокировке двойных запросов и по обновлению счётчика ценности. Запуск и
 * открытие исторического отчёта закрывают паспорт первыми — иначе модалка
 * результата открылась бы поверх открытой модалки, и две Radix-диалога начали
 * бы спорить за фокус и блокировку скролла.
 *
 * Radix Dialog даёт фокус-трап, закрытие по Escape и возврат фокуса на кнопку ⓘ.
 * `agent === null` — паспорт не выбран, компонент не рендерится. Состояние
 * вкладки при этом сбрасывает родитель ключом по id агента: компонент
 * смонтирован постоянно, и без ключа паспорт открывался бы там, где его закрыли.
 */
export default function AgentPassportModal({
  agent,
  runningId,
  onClose,
  onRun,
  onOpenRun,
}: {
  agent: AgentSummary | null;
  /** id агента, который сейчас генерирует отчёт: блокирует повторный запуск. */
  runningId: string | null;
  onClose: () => void;
  onRun: (agent: AgentSummary) => void;
  /** Исторический отчёт: паспорт закрывается, родитель открывает модалку отчёта. */
  onOpenRun: (agent: AgentSummary, run: AgentRun) => void;
}) {
  const { t } = useAdminI18n();
  const [tab, setTab] = useState<PassportTab>('overview');

  if (!agent) return null;

  const copy = t.agents.passport;
  const isRunning = runningId === agent.id;
  const isBlocked = runningId !== null;
  const isStub = isStubAgent(agent.slug);

  const tabs: Array<{ id: PassportTab; icon: typeof Gauge; label: string }> = [
    { id: 'overview', icon: Gauge, label: copy.tabs.overview },
    { id: 'stack', icon: Layers, label: copy.tabs.stack },
    { id: 'history', icon: History, label: copy.tabs.history },
  ];

  /**
   * Клавиатура вкладок: стрелки, Home и End.
   *
   * Roving tabIndex: в порядке табуляции стоит только активная вкладка, поэтому
   * Tab из шапки попадает в содержимое, а не перебирает три подписи. Это же
   * правило уже действует на подвкладках панели агентов.
   */
  function handleTabKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const index = TAB_ORDER.indexOf(tab);
    let next = index;

    if (event.key === 'ArrowRight') next = (index + 1) % TAB_ORDER.length;
    else if (event.key === 'ArrowLeft') next = (index - 1 + TAB_ORDER.length) % TAB_ORDER.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = TAB_ORDER.length - 1;
    else return;

    event.preventDefault();
    const nextTab = TAB_ORDER[next];
    setTab(nextTab);
    document.getElementById(`admin-passport-tab-${nextTab}`)?.focus();
  }

  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-[var(--mono-scrim)] backdrop-blur-[2px]" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 flex max-h-[calc(100dvh_-_2rem)] w-[calc(100vw-2rem)] max-w-[720px] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-agentos border border-agentos-line bg-agentos-card shadow-[0_24px_80px_rgba(10,10,10,0.20)] focus:outline-none">
          <header className="flex items-start justify-between gap-4 border-b border-agentos-line px-5 py-4">
            <div className="flex min-w-0 items-start gap-3">
              <span
                className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] border border-agentos-line bg-agentos-soft text-agentos-ink"
                aria-hidden="true"
              >
                <AgentGlyph slug={agent.slug} size={17} />
              </span>
              <div className="min-w-0">
                <p className="text-[10px] font-medium uppercase tracking-[0.14em] text-agentos-subtle">
                  {copy.title}
                </p>
                <Dialog.Title className="mt-1 truncate text-[18px] font-semibold tracking-[-0.4px] text-agentos-ink">
                  {agent.name}
                </Dialog.Title>
                <Dialog.Description className="mt-0.5 max-w-[440px] text-[12px] leading-[1.55] text-agentos-muted">
                  {copy.subtitle}
                </Dialog.Description>
                <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-[11px] text-agentos-subtle">
                  <span className="truncate">{agent.slug}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-sans">{t.agents.categoryNames[agent.category]}</span>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 font-sans">
                    <span
                      className={cn(
                        'h-1.5 w-1.5 shrink-0 rounded-full',
                        PRIORITY_DOT[agent.priority],
                      )}
                      aria-hidden="true"
                    />
                    {t.agents.priorityNames[agent.priority]}
                  </span>
                  <span aria-hidden="true">·</span>
                  <IntelligenceBadge level={agentIntelligenceLevel(agent.slug)} size="sm" />
                </p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <span
                className={cn(
                  'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-agentos-line px-2 py-0.5 text-[10px] font-medium',
                  isRunning ? 'bg-agentos-bg text-agentos-ink' : 'bg-agentos-soft text-agentos-muted',
                )}
              >
                <span
                  className={cn(
                    'h-1.5 w-1.5 shrink-0 rounded-full',
                    isRunning ? 'animate-pulse bg-agentos-up' : 'bg-agentos-faint',
                  )}
                  aria-hidden="true"
                />
                {isRunning ? t.agents.running : t.agents.idle}
              </span>
              <Dialog.Close asChild>
                <button
                  type="button"
                  aria-label={t.common.close}
                  className="-mr-1 -mt-1 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-control text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
                >
                  <X size={16} strokeWidth={1.8} aria-hidden="true" />
                </button>
              </Dialog.Close>
            </div>
          </header>

          <div
            role="tablist"
            aria-label={copy.tabs.label}
            onKeyDown={handleTabKeyDown}
            className="flex items-center gap-4 border-b border-agentos-line px-5"
          >
            {tabs.map(({ id, icon: TabIcon, label }) => {
              const active = id === tab;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  id={`admin-passport-tab-${id}`}
                  aria-selected={active}
                  aria-controls={`admin-passport-panel-${id}`}
                  tabIndex={active ? 0 : -1}
                  onClick={() => setTab(id)}
                  className={cn(
                    '-mb-px inline-flex h-10 items-center gap-1.5 whitespace-nowrap border-b-2 px-0.5 text-[12px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card',
                    active
                      ? 'border-agentos-ink text-agentos-ink'
                      : 'border-transparent text-agentos-muted hover:border-agentos-line hover:text-agentos-ink',
                  )}
                >
                  <TabIcon size={14} strokeWidth={1.8} aria-hidden="true" />
                  {label}
                </button>
              );
            })}
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
            {/* Панели остаются в DOM и переключаются атрибутом `hidden`: иначе
                `aria-controls` неактивных вкладок указывал бы на несуществующий
                элемент. История монтируется лениво — запрос уходит при первом
                открытии вкладки, а не при каждом открытии паспорта. */}
            <div
              role="tabpanel"
              id="admin-passport-panel-overview"
              aria-labelledby="admin-passport-tab-overview"
              hidden={tab !== 'overview'}
            >
              <OverviewTab agent={agent} />
            </div>
            <div
              role="tabpanel"
              id="admin-passport-panel-stack"
              aria-labelledby="admin-passport-tab-stack"
              hidden={tab !== 'stack'}
            >
              <StackTab agent={agent} />
            </div>
            <div
              role="tabpanel"
              id="admin-passport-panel-history"
              aria-labelledby="admin-passport-tab-history"
              hidden={tab !== 'history'}
            >
              {tab === 'history' ? (
                <HistoryTab agentId={agent.id} onOpenRun={(run) => onOpenRun(agent, run)} />
              ) : null}
            </div>
          </div>

          <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-agentos-line px-5 py-3">
            <Dialog.Close asChild>
              <button
                type="button"
                className="inline-flex h-9 items-center justify-center whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-3 text-[12px] font-medium text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
              >
                {t.common.close}
              </button>
            </Dialog.Close>
            <button
              type="button"
              onClick={() => onRun(agent)}
              disabled={isBlocked || isStub}
              aria-busy={isRunning}
              title={isStub ? t.agents.stubRunHint : undefined}
              className="inline-flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-control bg-agentos-ink px-3.5 text-[12px] font-medium text-agentos-inverseInk transition-colors hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isRunning ? (
                <ThinkingOrb state="working" size={20} label="Загрузка" />
              ) : (
                <Play size={14} strokeWidth={2.2} aria-hidden="true" />
              )}
              {isRunning ? copy.runStarting : copy.runButton}
            </button>
          </footer>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
