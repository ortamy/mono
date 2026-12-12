'use client';

import { Play } from 'lucide-react';

import { isStubAgent, type AgentSummary } from '@/lib/agents/types';
import { cn } from '@/lib/utils';
import { ThinkingOrb } from '../../ThinkingOrb';
import { useAdminI18n } from '../../i18n';
import { AgentGlyph } from '../agent-icon';
import { PRIORITY_DOT } from '../priority-dot';
import { NETWORK_CARD_HEIGHT, NETWORK_CARD_WIDTH, type NetworkLod } from './layout';

/**
 * Узел агента на графе.
 *
 * Три уровня детализации: точка на обзоре (`< 0.55`), компактная карточка
 * (`0.55..0.85`) и карточка с метриками (`> 0.85`). Запуск остаётся кликом по
 * обычному `<button>`; панорамирование гасит клик в `usePanZoom`, поэтому
 * перетаскивание не запускает агента.
 */
export interface AgentNodeProps {
  agent: AgentSummary;
  lod: NetworkLod;
  left: number;
  top: number;
  runningId: string | null;
  disabledSlugs?: readonly string[];
  onRun: (agent: AgentSummary) => void;
}

function compactAgo(iso: string | null): string | null {
  if (!iso) return null;
  const timestamp = Date.parse(iso);
  if (Number.isNaN(timestamp)) return null;

  const minutes = Math.floor((Date.now() - timestamp) / 60_000);
  if (minutes < 1) return '0m';
  if (minutes < 60) return `${minutes}m`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;

  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d`;

  return `${Math.floor(days / 7)}w`;
}

function successRate(agent: AgentSummary): string {
  if (agent.runsCount === 0) return '—';
  return `${Math.round((agent.successCount / agent.runsCount) * 100)}%`;
}

export default function AgentNode({
  agent,
  lod,
  left,
  top,
  runningId,
  disabledSlugs,
  onRun,
}: AgentNodeProps) {
  const { t, lang } = useAdminI18n();
  const copy = t.agents.network;
  const isStub = (disabledSlugs?.includes(agent.slug) ?? false) || isStubAgent(agent.slug);
  const isRunning = runningId === agent.id;
  const disabled = runningId !== null || isStub;
  const title = isStub ? t.agents.stubRunHint : copy.runNode(agent.name);

  if (lod === 'dot') {
    return (
      <button
        type="button"
        onClick={() => {
          if (!disabled) onRun(agent);
        }}
        disabled={disabled}
        aria-busy={isRunning}
        aria-label={title}
        title={title}
        style={{ left, top: top + 20, width: 24, height: 24 }}
        className="absolute z-10 flex items-center justify-center rounded-full border border-agentos-line bg-agentos-card transition-colors hover:border-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 disabled:cursor-not-allowed disabled:opacity-60"
      >
        <span
          className={cn('h-2 w-2 rounded-full', PRIORITY_DOT[agent.priority], isRunning && 'motion-safe:animate-pulse')}
          aria-hidden="true"
        />
      </button>
    );
  }

  const lastRun = compactAgo(agent.lastRunAt);
  const lastRunTitle = agent.lastRunAt
    ? `${t.agents.lastRunLabel}: ${new Date(agent.lastRunAt).toLocaleString(lang === 'en' ? 'en-US' : 'ru-RU')}`
    : t.agents.neverRun;

  return (
    <button
      type="button"
      onClick={() => {
        if (!disabled) onRun(agent);
      }}
      disabled={disabled}
      aria-busy={isRunning}
      aria-label={title}
      title={title}
      style={{
        left,
        top: lod === 'compact' ? top + 8 : top,
        width: NETWORK_CARD_WIDTH,
        height: lod === 'compact' ? 48 : NETWORK_CARD_HEIGHT,
      }}
      className={cn(
        'absolute z-10 flex flex-col gap-0.5 rounded-agentos border px-2.5 py-1.5 text-left transition-colors',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 disabled:cursor-not-allowed disabled:opacity-70',
        isStub && 'border-dashed',
        isRunning
          ? 'border-agentos-neon-cyan-line bg-agentos-neon-cyan-soft'
          : 'border-agentos-line bg-agentos-card hover:border-agentos-ink hover:bg-agentos-soft',
      )}
    >
      <span className="flex min-w-0 items-center gap-1.5">
        <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px] border border-agentos-line bg-agentos-bg text-agentos-muted">
          <AgentGlyph slug={agent.slug} size={10} strokeWidth={1.7} />
        </span>
        <span className="min-w-0 flex-1 truncate text-[11px] font-medium text-agentos-ink">
          {agent.name}
        </span>
        <span
          role="img"
          aria-label={t.agents.priorityNames[agent.priority]}
          title={t.agents.priorityNames[agent.priority]}
          className={cn('h-1.5 w-1.5 shrink-0 rounded-full', PRIORITY_DOT[agent.priority])}
        />
      </span>

      {lod === 'full' ? (
        <span className="grid grid-cols-4 gap-1 font-mono text-[9px] leading-none tabular-nums">
          <NodeStat label={t.agents.runs} value={String(agent.runsCount)} />
          <NodeStat label={t.agents.value} value={String(agent.valueCount)} />
          <NodeStat label={t.agents.success} value={successRate(agent)} />
          <NodeStat
            label={copy.lastRunShort}
            value={lastRun ?? copy.never}
            title={lastRunTitle}
          />
        </span>
      ) : null}

      <span className="flex items-center justify-between gap-2">
        <StatusLabel
          running={isRunning || agent.status === 'running'}
          runningLabel={t.agents.running}
          idleLabel={t.agents.idle}
        />
        {isRunning ? (
          <ThinkingOrb state="working" size={20} label={t.agents.running} decorative />
        ) : (
          <Play size={9} strokeWidth={2.2} className="text-agentos-faint" aria-hidden="true" />
        )}
      </span>
    </button>
  );
}

function NodeStat({ label, value, title }: { label: string; value: string; title?: string }) {
  return (
    <span className="min-w-0" title={title}>
      <span className="block truncate text-[8px] uppercase tracking-[0.08em] text-agentos-subtle">
        {label}
      </span>
      <span className="block truncate text-agentos-ink">{value}</span>
    </span>
  );
}

function StatusLabel({
  running,
  runningLabel,
  idleLabel,
}: {
  running: boolean;
  runningLabel: string;
  idleLabel: string;
}) {
  return (
    <span className="inline-flex items-center gap-1 text-[9px] uppercase tracking-[0.1em] text-agentos-muted">
      <span
        className={cn('h-1 w-1 rounded-full bg-agentos-up', running && 'motion-safe:animate-pulse')}
        aria-hidden="true"
      />
      {running ? runningLabel : idleLabel}
    </span>
  );
}
