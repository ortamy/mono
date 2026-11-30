'use client';

import { Check, Trash2 } from 'lucide-react';
import { useState } from 'react';

import type { AdminGraphAgent } from '@/lib/admin/graph-client';
import {
  isReservedNodeId,
  isValidNodeId,
  type EditorNode,
} from '@/lib/agents/graph/editor';
import {
  DEFAULT_BACKOFF_MS,
  DEFAULT_MAX_ATTEMPTS,
} from '@/lib/agents/graph/schema';
import { cn } from '@/lib/utils';
import { useAdminI18n } from '../i18n';

const FIELD_CLASS =
  'h-8 w-full rounded-control border border-agentos-line bg-agentos-bg px-2 text-[11.5px] text-agentos-ink placeholder:text-agentos-subtle focus:border-agentos-ink/30 focus:outline-none focus:ring-2 focus:ring-agentos-ink/15';
const LABEL_CLASS = 'block text-[10.5px] font-medium text-agentos-muted';

/**
 * Форма выбранного узла в левой панели.
 *
 * ID редактируется локально и коммитится по blur/Enter: переименование
 * каскадно меняет рёбра и entry, поэтому нельзя дёргать его на каждый символ.
 * Остальные поля обновляют reducer сразу — так Save видит актуальное значение.
 */
export default function NodeInspector({
  node,
  entry,
  agents,
  usedIds,
  onChange,
  onRename,
  onSetEntry,
  onDelete,
}: {
  node: EditorNode;
  entry: string | null;
  agents: AdminGraphAgent[];
  usedIds: ReadonlySet<string>;
  onChange: (patch: Partial<EditorNode['data']>) => void;
  onRename: (nextId: string) => void;
  onSetEntry: () => void;
  onDelete: () => void;
}) {
  const { t } = useAdminI18n();
  const copy = t.pipelines.node;
  const [idDraft, setIdDraft] = useState(node.id);
  const [optionsDraft, setOptionsDraft] = useState((node.data.options ?? []).join(', '));

  const taken = idDraft !== node.id && usedIds.has(idDraft);
  const idValid =
    isValidNodeId(idDraft) && !isReservedNodeId(idDraft) && !taken;
  const idError = taken
    ? copy.idTaken
    : !isValidNodeId(idDraft) || isReservedNodeId(idDraft)
      ? copy.idHint
      : '';

  const commitId = () => {
    if (idDraft === node.id) return;
    if (idValid) onRename(idDraft);
    else setIdDraft(node.id);
  };

  const isHitl = node.data.kind === 'hitl';
  const attempts = node.data.retry?.maxAttempts ?? DEFAULT_MAX_ATTEMPTS;
  const backoff = node.data.retry?.backoffMs ?? DEFAULT_BACKOFF_MS;

  const currentAgent = node.data.agent ?? '';
  const agentMissing =
    currentAgent.length > 0 && !agents.some((agent) => agent.slug === currentAgent);

  return (
    <section
      aria-labelledby="admin-pipelines-node"
      className="rounded-agentos border border-agentos-line bg-agentos-card"
    >
      <div className="flex items-center justify-between gap-2 border-b border-agentos-line px-3 py-2.5">
        <h3 id="admin-pipelines-node" className="text-[12px] font-medium text-agentos-ink">
          {copy.title}
        </h3>
        <span className="rounded-full border border-agentos-line px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.08em] text-agentos-subtle">
          {isHitl ? copy.kindHitl : copy.kindAgent}
        </span>
      </div>

      <div className="space-y-2.5 p-3">
        <label className="block">
          <span className={LABEL_CLASS}>{copy.idLabel}</span>
          <input
            value={idDraft}
            onChange={(event) => setIdDraft(event.target.value)}
            onBlur={commitId}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                commitId();
              }
              if (event.key === 'Escape') {
                setIdDraft(node.id);
              }
            }}
            aria-invalid={idDraft !== node.id && !idValid}
            className={cn(
              FIELD_CLASS,
              'mt-1 font-mono',
              idDraft !== node.id && !idValid && 'border-agentos-downLine',
            )}
          />
          <span
            className={cn(
              'mt-1 block text-[9.5px] leading-[1.4]',
              idDraft !== node.id && !idValid ? 'text-agentos-down' : 'text-agentos-subtle',
            )}
          >
            {idError || copy.idHint}
          </span>
        </label>

        {isHitl ? (
          <>
            <label className="block">
              <span className={LABEL_CLASS}>{copy.titleLabel}</span>
              <input
                value={node.data.title ?? ''}
                onChange={(event) =>
                  onChange({
                    title: event.target.value,
                    label: event.target.value || node.id,
                  })
                }
                placeholder={copy.titlePlaceholder}
                className={cn(FIELD_CLASS, 'mt-1')}
              />
            </label>

            <label className="block">
              <span className={LABEL_CLASS}>{copy.optionsLabel}</span>
              <input
                value={optionsDraft}
                onChange={(event) => {
                  setOptionsDraft(event.target.value);
                  onChange({
                    options: event.target.value
                      .split(',')
                      .map((option) => option.trim())
                      .filter(Boolean)
                      .slice(0, 10),
                  });
                }}
                placeholder={copy.optionsPlaceholder}
                className={cn(FIELD_CLASS, 'mt-1')}
              />
              <span className="mt-1 block text-[9.5px] text-agentos-subtle">{copy.optionsHint}</span>
            </label>
          </>
        ) : (
          <>
            <label className="block">
              <span className={LABEL_CLASS}>{copy.agentLabel}</span>
              <select
                value={currentAgent}
                onChange={(event) => {
                  const agent = agents.find((item) => item.slug === event.target.value);
                  onChange({
                    agent: event.target.value,
                    label: agent?.name ?? event.target.value,
                  });
                }}
                className={cn(FIELD_CLASS, 'mt-1')}
              >
                <option value="">{copy.agentPlaceholder}</option>
                {agentMissing ? (
                  <option value={currentAgent}>{currentAgent} ({copy.agentMissing})</option>
                ) : null}
                {agents.map((agent) => (
                  <option key={agent.slug} value={agent.slug}>
                    {agent.name} · {agent.slug}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className={LABEL_CLASS}>{copy.taskLabel}</span>
              <textarea
                value={node.data.task ?? ''}
                onChange={(event) => onChange({ task: event.target.value })}
                placeholder={copy.taskPlaceholder}
                maxLength={2000}
                rows={4}
                className="mt-1 w-full resize-y rounded-control border border-agentos-line bg-agentos-bg px-2 py-1.5 text-[11.5px] leading-[1.5] text-agentos-ink placeholder:text-agentos-subtle focus:border-agentos-ink/30 focus:outline-none focus:ring-2 focus:ring-agentos-ink/15"
              />
            </label>
          </>
        )}

        <div>
          <p className={LABEL_CLASS}>{copy.retryLabel}</p>
          <div className="mt-1 grid grid-cols-[1fr_1fr] gap-2">
            <label className="block">
              <span className="block text-[9.5px] text-agentos-subtle">{copy.attemptsLabel}</span>
              <input
                type="number"
                min={1}
                max={10}
                value={attempts}
                onChange={(event) => {
                  const value = Number(event.target.value);
                  const maxAttempts = Number.isFinite(value)
                    ? Math.min(10, Math.max(1, Math.trunc(value)))
                    : DEFAULT_MAX_ATTEMPTS;
                  onChange({ retry: { maxAttempts, backoffMs: backoff } });
                }}
                aria-describedby="admin-pipelines-attempts-hint"
                className={cn(FIELD_CLASS, 'mt-0.5')}
              />
            </label>
            <label className="block">
              <span className="block text-[9.5px] text-agentos-subtle">{copy.backoffLabel}</span>
              <input
                type="number"
                min={0}
                max={60_000}
                step={100}
                value={backoff}
                onChange={(event) => {
                  const value = Number(event.target.value);
                  const backoffMs = Number.isFinite(value)
                    ? Math.min(60_000, Math.max(0, Math.trunc(value)))
                    : DEFAULT_BACKOFF_MS;
                  onChange({ retry: { maxAttempts: attempts, backoffMs } });
                }}
                className={cn(FIELD_CLASS, 'mt-0.5')}
              />
            </label>
          </div>
          <span id="admin-pipelines-attempts-hint" className="mt-1 block text-[9.5px] text-agentos-subtle">
            {copy.attemptsHint} · {copy.backoffHint}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-0.5">
          <button
            type="button"
            onClick={onSetEntry}
            disabled={entry === node.id}
            className={cn(
              'inline-flex h-7 items-center gap-1 rounded-control border px-2 text-[10.5px] font-medium transition-colors',
              entry === node.id
                ? 'cursor-default border-agentos-upLine bg-agentos-upSoft text-agentos-upText'
                : 'border-agentos-line bg-agentos-card text-agentos-muted hover:text-agentos-ink',
            )}
          >
            <Check size={12} strokeWidth={2} aria-hidden="true" />
            {entry === node.id ? copy.entryActive : copy.entryButton}
          </button>

          <button
            type="button"
            onClick={() => {
              if (window.confirm(copy.deleteConfirm)) onDelete();
            }}
            className="inline-flex h-7 items-center gap-1 rounded-control border border-agentos-line px-2 text-[10.5px] font-medium text-agentos-muted transition-colors hover:border-agentos-downLine hover:text-agentos-down"
          >
            <Trash2 size={12} strokeWidth={1.9} aria-hidden="true" />
            {copy.delete}
          </button>
        </div>
      </div>
    </section>
  );
}
