'use client';

import { useCallback, useMemo, useState } from 'react';
import { Maximize2, Minus, Plus, Waypoints } from 'lucide-react';

import { groupAgentsByDepartment, type DepartmentId } from '@/lib/agents/departments';
import type { AgentSummary } from '@/lib/agents/types';
import { cn } from '@/lib/utils';
import { ThinkingOrb } from '../../ThinkingOrb';
import { useAdminI18n } from '../../i18n';
import DepartmentNode from './department-node';
import {
  buildNetworkLayout,
  connectorPath,
  NETWORK_ROOT_HEIGHT,
  NETWORK_ROOT_WIDTH,
  type NetworkRect,
} from './layout';
import { usePanZoom } from './use-pan-zoom';

/**
 * Канвас «Agent Network»: Meta-Agent сверху, отделы колонками, агенты стопкой.
 *
 * Зум/пан живут в `usePanZoom`; здесь только разметка и контролы. Карточки не
 * анимируются framer-motion: 54 узла с entrance-анимацией дали бы jank, а
 * единственное движение — орб у активного агента и подсветка его отдела.
 */
export interface NetworkCanvasProps {
  agents: AgentSummary[];
  orchestrator: AgentSummary | null;
  runningId: string | null;
  onRun: (agent: AgentSummary) => void;
  disabledSlugs?: readonly string[];
  active: boolean;
}

export default function NetworkCanvas({
  agents,
  orchestrator,
  runningId,
  onRun,
  disabledSlugs,
  active,
}: NetworkCanvasProps) {
  const { t } = useAdminI18n();
  const copy = t.agents.network;
  const [collapsed, setCollapsed] = useState<Set<DepartmentId>>(() => new Set());

  const groups = useMemo(() => groupAgentsByDepartment(agents), [agents]);
  const layout = useMemo(
    () => buildNetworkLayout(groups, orchestrator, { collapsed }),
    [collapsed, groups, orchestrator],
  );

  const {
    viewportRef,
    contentRef,
    percent,
    lod,
    isPanning,
    fit,
    fitTo,
    zoomIn,
    zoomOut,
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerCancel,
    onClickCapture,
  } = usePanZoom({
    contentWidth: layout.width,
    contentHeight: layout.height,
    active,
  });

  const activeDepartmentId = useMemo(() => {
    if (!runningId) return null;
    return (
      layout.departments.find((department) =>
        department.agents.some((entry) => entry.agent.id === runningId),
      )?.id ?? null
    );
  }, [layout.departments, runningId]);

  const toggleDepartment = useCallback((id: DepartmentId) => {
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  return (
    <div
      ref={viewportRef}
      role="group"
      aria-label={copy.label}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      onClickCapture={onClickCapture}
      style={{ touchAction: 'none' }}
      className={cn(
        'relative h-[calc(100vh-250px)] min-h-[500px] w-full overflow-hidden rounded-agentos border border-agentos-line bg-agentos-bg',
        isPanning ? 'cursor-grabbing' : 'cursor-grab',
      )}
    >
      <div
        ref={contentRef}
        className="absolute left-0 top-0 select-none"
        style={{
          width: layout.width,
          height: layout.height,
          transform: 'translate3d(0px, 0px, 0) scale(1)',
          transformOrigin: 'top left',
          willChange: 'transform',
          backgroundImage:
            'radial-gradient(circle, var(--agentos-line) 1px, transparent 1px)',
          backgroundSize: '24px 24px',
        }}
      >
        <svg
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          width={layout.width}
          height={layout.height}
          viewBox={`0 0 ${layout.width} ${layout.height}`}
          fill="none"
        >
          {layout.connectors.map((connector) => (
            <path
              key={connector.departmentId}
              d={connectorPath(connector)}
              strokeWidth={1.5}
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
              className={
                connector.departmentId === activeDepartmentId
                  ? 'stroke-agentos-ink'
                  : 'stroke-agentos-line'
              }
            />
          ))}
        </svg>

        <MetaNode
          agent={orchestrator}
          rect={layout.root.rect}
          runningId={runningId}
          onRun={onRun}
        />

        {layout.departments.map((department) => (
          <DepartmentNode
            key={department.id}
            node={department}
            label={copy.departments[department.id]}
            active={department.id === activeDepartmentId}
            collapsed={collapsed.has(department.id)}
            lod={lod}
            runningId={runningId}
            disabledSlugs={disabledSlugs}
            onRun={onRun}
            onFocus={() => fitTo(department.rect)}
            onToggle={() => toggleDepartment(department.id)}
          />
        ))}
      </div>

      <div className="pointer-events-none absolute bottom-3 left-3 hidden text-[10px] leading-[1.4] text-agentos-subtle sm:block">
        {copy.panHint}
      </div>

      <div className="absolute bottom-3 right-3 z-20 inline-flex items-center gap-0.5 rounded-full border border-agentos-line bg-agentos-card p-0.5 shadow-sm">
        <button
          type="button"
          onClick={zoomOut}
          aria-label={copy.zoomOut}
          title={copy.zoomOut}
          className="inline-flex h-7 w-7 items-center justify-center rounded-full text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
        >
          <Minus size={14} strokeWidth={1.8} aria-hidden="true" />
        </button>
        <span
          aria-live="polite"
          className="w-10 text-center font-mono text-[10px] tabular-nums text-agentos-muted"
        >
          {copy.zoomLevel(percent)}
        </span>
        <button
          type="button"
          onClick={zoomIn}
          aria-label={copy.zoomIn}
          title={copy.zoomIn}
          className="inline-flex h-7 w-7 items-center justify-center rounded-full text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
        >
          <Plus size={14} strokeWidth={1.8} aria-hidden="true" />
        </button>
        <span className="mx-0.5 h-4 w-px bg-agentos-line" aria-hidden="true" />
        <button
          type="button"
          onClick={fit}
          aria-label={copy.fit}
          title={copy.fit}
          className="inline-flex h-7 items-center gap-1 rounded-full px-2 text-[10.5px] text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
        >
          <Maximize2 size={12} strokeWidth={1.8} aria-hidden="true" />
          {copy.fit}
        </button>
      </div>
    </div>
  );
}

function MetaNode({
  agent,
  rect,
  runningId,
  onRun,
}: {
  agent: AgentSummary | null;
  rect: NetworkRect;
  runningId: string | null;
  onRun: (agent: AgentSummary) => void;
}) {
  const { t } = useAdminI18n();
  const copy = t.agents.network;
  const busy = runningId !== null;
  const isRunning = agent !== null && runningId === agent.id;

  return (
    <button
      type="button"
      onClick={() => {
        if (agent && !busy) onRun(agent);
      }}
      disabled={!agent || busy}
      aria-busy={isRunning}
      aria-label={agent ? copy.runNode(agent.name) : copy.orchestratorFallback}
      style={{
        left: rect.x,
        top: rect.y,
        width: NETWORK_ROOT_WIDTH,
        height: NETWORK_ROOT_HEIGHT,
      }}
      className="absolute z-20 flex flex-col justify-between rounded-agentos border border-agentos-neon-cyan-line bg-agentos-card p-3 text-left transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 disabled:cursor-not-allowed disabled:opacity-80"
    >
      <span className="flex items-center gap-2">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-control border border-agentos-neon-cyan-line bg-agentos-neon-cyan-soft text-agentos-neon-cyan">
          <Waypoints size={14} strokeWidth={1.7} aria-hidden="true" />
        </span>
        <span className="min-w-0">
          <span className="block text-[9px] uppercase tracking-[0.14em] text-agentos-neon-cyan">
            {copy.orchestrator}
          </span>
          <span className="block truncate text-[12.5px] font-semibold tracking-[-0.2px] text-agentos-ink">
            {agent?.name ?? copy.orchestratorFallback}
          </span>
        </span>
      </span>

      <span className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1 text-[9px] uppercase tracking-[0.1em] text-agentos-muted">
          <span
            className={cn(
              'h-1 w-1 rounded-full bg-agentos-up',
              (isRunning || agent?.status === 'running') && 'motion-safe:animate-pulse',
            )}
            aria-hidden="true"
          />
          {isRunning || agent?.status === 'running' ? t.agents.running : t.agents.idle}
        </span>
        {isRunning ? (
          <ThinkingOrb state="working" size={20} label={t.agents.running} decorative />
        ) : (
          <span className="font-mono text-[9.5px] tabular-nums text-agentos-faint">
            {agent ? t.agents.reports(agent.valueCount) : ''}
          </span>
        )}
      </span>
    </button>
  );
}
