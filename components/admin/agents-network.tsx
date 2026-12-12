'use client';

import { Play } from 'lucide-react';

import type { AgentPriority, AgentSummary } from '@/lib/agents/types';
import { cn } from '@/lib/utils';
import NetworkCanvas from './agents/network/network-canvas';
import { PRIORITY_DOT } from './agents/priority-dot';
import { useAdminI18n } from './i18n';

/**
 * «Agent Network» — второй режим вкладки «Агенты»: иерархия вместо сетки.
 *
 * Meta-Agent сверху, 7 отделов колонками, worker-агенты стопкой под заголовком
 * отдела. Зум/пан и LOD живут в `NetworkCanvas`/`usePanZoom`; здесь остаётся
 * только шапка, легенда и публичный контракт компонента.
 *
 * Клик по узлу запускает того же агента, что и кнопка в карточке. Прогон,
 * ошибки и модалка отчёта живут в родителе — граф только представление,
 * поэтому два режима используют один обработчик и один `runningId`.
 */

type GraphViewProps = {
  /** Worker-агенты графа — уже отфильтрованные по приоритету. */
  agents: AgentSummary[];
  /** Оркестратор в корне; null — в базе нет агента-планировщика. */
  orchestrator: AgentSummary | null;
  /** Какой агент сейчас генерирует отчёт (спиннер и блокировка кнопок). */
  runningId: string | null;
  /** Запуск агента: тот же обработчик, что у кнопки в сетке. */
  onRun: (agent: AgentSummary) => void;
  /**
   * Роли-заглушки: узел рисуется (роль видна в совете), но запуск выключен.
   * Список приходит из `STUB_AGENT_SLUGS`, чтобы граф и карточка не разошлись.
   */
  disabledSlugs?: readonly string[];
  /** Вкладка «Агенты» видима: по этому флагу канвас делает fit после hidden. */
  active?: boolean;
};

const PRIORITY_ORDER: AgentPriority[] = ['critical', 'routine', 'on-demand'];

export default function AgentsNetwork({
  agents,
  orchestrator,
  runningId,
  onRun,
  disabledSlugs,
  active = true,
}: GraphViewProps) {
  const { t } = useAdminI18n();
  const copy = t.agents.network;

  return (
    <div className="overflow-hidden rounded-agentos border border-agentos-line bg-agentos-bg">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-agentos-line px-3 py-2 sm:px-4">
        <p className="inline-flex items-center gap-2 text-[10px] uppercase tracking-[0.14em] text-agentos-muted">
          <span
            className="h-1 w-1 rounded-full bg-agentos-neon-cyan motion-safe:animate-pulse"
            aria-hidden="true"
          />
          {copy.label}
        </p>
        <p className="text-[11px] tabular-nums text-agentos-subtle">
          {copy.agentsCount(agents.length)}
        </p>
      </div>

      <NetworkCanvas
        agents={agents}
        orchestrator={orchestrator}
        runningId={runningId}
        onRun={onRun}
        disabledSlugs={disabledSlugs}
        active={active}
      />

      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-agentos-line px-3 py-2 sm:px-4">
        <div className="flex flex-wrap items-center gap-3">
          {PRIORITY_ORDER.map((priority) => (
            <span
              key={priority}
              className="inline-flex items-center gap-1.5 text-[10.5px] text-agentos-muted"
            >
              <span
                className={cn('h-1.5 w-1.5 rounded-full', PRIORITY_DOT[priority])}
                aria-hidden="true"
              />
              {t.agents.priorityNames[priority]}
            </span>
          ))}
        </div>
        <span className="inline-flex items-center gap-1.5 text-[10.5px] text-agentos-subtle">
          <Play size={10} strokeWidth={2.2} aria-hidden="true" />
          {copy.runHint}
        </span>
      </div>
    </div>
  );
}
