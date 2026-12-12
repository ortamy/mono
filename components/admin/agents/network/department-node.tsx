'use client';

import { ChevronDown } from 'lucide-react';

import { departmentFacts } from '@/lib/agents/departments';
import type { AgentSummary } from '@/lib/agents/types';
import { cn } from '@/lib/utils';
import { useAdminI18n } from '../../i18n';
import AgentNode from './agent-node';
import { DepartmentGlyph } from './department-icon';
import { NETWORK_HEADER_HEIGHT, type NetworkDepartmentNode, type NetworkLod } from './layout';

/**
 * Колонка отдела: заголовок с фактами и стопка агентов.
 *
 * Заголовок — не карточка в карточке: это единственный бордер секции и
 * вертикальная шина, к которой визуально примыкают карточки. Счётчики —
 * честные факты из `AgentSummary`, а не composite health score.
 */
export interface DepartmentNodeProps {
  node: NetworkDepartmentNode;
  label: string;
  active: boolean;
  collapsed: boolean;
  lod: NetworkLod;
  runningId: string | null;
  disabledSlugs?: readonly string[];
  onRun: (agent: AgentSummary) => void;
  onFocus: () => void;
  onToggle: () => void;
}

export default function DepartmentNode({
  node,
  label,
  active,
  collapsed,
  lod,
  runningId,
  disabledSlugs,
  onRun,
  onFocus,
  onToggle,
}: DepartmentNodeProps) {
  const { t } = useAdminI18n();
  const copy = t.agents.network;
  const facts = departmentFacts(
    node.agents.map((entry) => entry.agent),
    runningId,
  );

  const factLines: string[] = [];
  if (facts.critical > 0) factLines.push(copy.criticalCount(facts.critical));
  if (facts.running > 0) factLines.push(copy.runningCount(facts.running));
  if (facts.failed > 0) factLines.push(copy.failedCount(facts.failed));
  if (facts.noRuns > 0) factLines.push(copy.noRunsCount(facts.noRuns));

  return (
    <section
      aria-label={label}
      style={{
        left: node.rect.x,
        top: node.rect.y,
        width: node.rect.width,
        height: node.rect.height,
      }}
      className={cn(
        'absolute rounded-agentos border-l',
        active ? 'border-l-agentos-ink' : 'border-l-agentos-line',
      )}
    >
      <div
        style={{ height: NETWORK_HEADER_HEIGHT }}
        className={cn(
          'flex flex-col gap-1 rounded-agentos border bg-agentos-card px-2.5 py-2',
          active ? 'border-agentos-ink' : 'border-agentos-line',
        )}
      >
        <div className="flex items-start gap-1">
          <button
            type="button"
            onClick={onFocus}
            aria-label={copy.focusDepartment(label)}
            className="flex min-w-0 flex-1 items-start gap-1.5 rounded-control text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
          >
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-control border border-agentos-line bg-agentos-bg text-agentos-muted">
              <DepartmentGlyph id={node.id} size={13} strokeWidth={1.7} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[12px] font-semibold tracking-[-0.2px] text-agentos-ink">
                {label}
              </span>
              <span className="mt-0.5 block truncate font-mono text-[9.5px] tabular-nums text-agentos-subtle">
                {copy.departmentCount(facts.total)}
              </span>
            </span>
          </button>

          <button
            type="button"
            onClick={onToggle}
            aria-expanded={!collapsed}
            aria-label={collapsed ? copy.expand : copy.collapse}
            title={collapsed ? copy.expand : copy.collapse}
            className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-control text-agentos-subtle transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
          >
            <ChevronDown
              size={14}
              strokeWidth={1.8}
              aria-hidden="true"
              className={cn('transition-transform', collapsed && '-rotate-90')}
            />
          </button>
        </div>

        <p
          className={cn(
            'flex flex-wrap gap-x-2 gap-y-0.5 text-[9.5px] leading-[1.35] text-agentos-muted',
            lod === 'dot' && 'hidden',
          )}
        >
          {factLines.map((line) => (
            <span key={line}>{line}</span>
          ))}
        </p>
      </div>

      {!collapsed &&
        node.agents.map(({ agent, rect }) => (
          <AgentNode
            key={agent.id}
            agent={agent}
            lod={lod}
            left={rect.x - node.rect.x}
            top={rect.y - node.rect.y}
            runningId={runningId}
            disabledSlugs={disabledSlugs}
            onRun={onRun}
          />
        ))}

      {!collapsed && node.agents.length === 0 ? (
        <p className="px-2 pt-2 text-[10px] leading-[1.4] text-agentos-subtle">
          {copy.emptyDepartment}
        </p>
      ) : null}
    </section>
  );
}
