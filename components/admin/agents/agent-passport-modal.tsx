'use client';

import * as Dialog from '@radix-ui/react-dialog';
import { Clock, Loader2, Play, X } from 'lucide-react';

import { isStubAgent, type AgentSummary } from '@/lib/agents/types';
import { cn } from '@/lib/utils';
import { useAdminI18n } from '../i18n';
import { PRIORITY_DOT } from './priority-dot';

/**
 * «Паспорт агента» — полная карточка роли в модалке.
 *
 * Карточка в сетке режет описание до двух строк (`line-clamp-2`): по ней видно,
 * что агент есть, но не видно, что он делает и с какой частотой его запускать.
 * Паспорт показывает роль, полное описание, частоту и приоритет, не уводя со
 * страницы.
 *
 * Кнопка запуска вызывает тот же обработчик, что и карточка (`onRun`): второй
 * путь запуска разошёлся бы с первым по блокировке двойных запросов и по
 * обновлению счётчика ценности. Закрывает паспорт и запускает агент родитель —
 * иначе поверх открытого паспорта появилась бы модалка результата.
 *
 * Radix Dialog даёт фокус-трап, закрытие по Escape и возврат фокуса на кнопку ⓘ.
 * `agent === null` — паспорт не выбран, компонент не рендерится.
 */
export default function AgentPassportModal({
  agent,
  runningId,
  onClose,
  onRun,
}: {
  agent: AgentSummary | null;
  /** id агента, который сейчас генерирует отчёт: блокирует повторный запуск. */
  runningId: string | null;
  onClose: () => void;
  onRun: (agent: AgentSummary) => void;
}) {
  const { t } = useAdminI18n();

  if (!agent) return null;

  const isRunning = runningId === agent.id;
  const isBlocked = runningId !== null;
  const isStub = isStubAgent(agent.slug);

  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-agentos-ink/40 backdrop-blur-[2px]" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 flex max-h-[calc(100dvh_-_2rem)] w-[calc(100vw-2rem)] max-w-[560px] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-agentos border border-agentos-line bg-agentos-card shadow-[0_24px_80px_rgba(10,10,10,0.20)] focus:outline-none">
          <header className="flex items-start justify-between gap-4 border-b border-agentos-line px-5 py-4">
            <div className="min-w-0">
              <p className="text-[10px] font-medium uppercase tracking-[0.14em] text-agentos-subtle">
                {t.agents.passport.title}
              </p>
              <Dialog.Title className="mt-1 truncate text-[18px] font-semibold tracking-[-0.4px] text-agentos-ink">
                {agent.name}
              </Dialog.Title>
              <Dialog.Description className="mt-1 max-w-[420px] text-[12px] leading-[1.55] text-agentos-muted">
                {t.agents.passport.subtitle}
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label={t.common.close}
                className="-mr-1 -mt-1 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-control text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
              >
                <X size={16} strokeWidth={1.8} aria-hidden="true" />
              </button>
            </Dialog.Close>
          </header>

          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
            <p className="font-mono text-[11px] text-agentos-subtle">{agent.slug}</p>

            {/* Заглушка: честная причина, почему «Запустить» выключена, а не
                молчаливый disabled без объяснения. */}
            {isStub && (
              <p
                role="note"
                className="mt-2 rounded-control border border-agentos-warn/40 bg-agentos-warn/5 px-2.5 py-1.5 text-[11.5px] leading-[1.5] text-agentos-warn"
              >
                {t.agents.stubRunHint}
              </p>
            )}

            <dl className="mt-4 space-y-4">
              <div>
                <dt className="text-[10px] uppercase tracking-[0.06em] text-agentos-subtle">
                  {t.agents.passport.roleLabel}
                </dt>
                <dd className="mt-1 text-[13px] text-agentos-ink">
                  {t.agents.passport.roleNames[agent.agentType]}
                </dd>
              </div>

              <div>
                <dt className="text-[10px] uppercase tracking-[0.06em] text-agentos-subtle">
                  {t.agents.passport.whatItDoes}
                </dt>
                <dd className="mt-1 text-[13px] leading-[1.6] text-agentos-ink">{agent.description}</dd>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <dt className="text-[10px] uppercase tracking-[0.06em] text-agentos-subtle">
                    {t.agents.passport.frequencyLabel}
                  </dt>
                  <dd className="mt-1 flex items-center gap-1.5 text-[12.5px] text-agentos-ink">
                    <Clock size={12} strokeWidth={1.8} className="shrink-0 text-agentos-faint" aria-hidden="true" />
                    <span className="truncate">{agent.frequency}</span>
                  </dd>
                </div>

                <div>
                  <dt className="text-[10px] uppercase tracking-[0.06em] text-agentos-subtle">
                    {t.agents.passport.priorityLabel}
                  </dt>
                  <dd className="mt-1 flex items-center gap-1.5 text-[12.5px] text-agentos-ink">
                    <span
                      className={cn('h-1.5 w-1.5 shrink-0 rounded-full', PRIORITY_DOT[agent.priority])}
                      aria-hidden="true"
                    />
                    <span className="truncate">{t.agents.priorityNames[agent.priority]}</span>
                  </dd>
                </div>
              </div>

              <div>
                <dt className="text-[10px] uppercase tracking-[0.06em] text-agentos-subtle">
                  {t.agents.passport.categoryLabel}
                </dt>
                <dd className="mt-1 text-[12.5px] text-agentos-ink">
                  {t.agents.categoryNames[agent.category]}
                </dd>
              </div>
            </dl>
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
                <Loader2 size={14} className="animate-spin" aria-hidden="true" />
              ) : (
                <Play size={14} strokeWidth={2.2} aria-hidden="true" />
              )}
              {isRunning ? t.agents.passport.runStarting : t.agents.passport.runButton}
            </button>
          </footer>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
