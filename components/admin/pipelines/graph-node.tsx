'use client';

import { Handle, Position, type NodeProps } from '@xyflow/react';

import type { EditorNodeData } from '@/lib/agents/graph/editor';
import { cn } from '@/lib/utils';
import { useAdminI18n } from '../i18n';

/**
 * Карточка узла Execution Graph.
 *
 * Данные приходят из `EditorNodeData`; статус прогона сюда ещё не подмешан —
 * это появится в P2. Сейчас важны вид узла (агент/HITL/end), входной бейдж,
 * выбранное состояние и точки подключения React Flow.
 */

type PipelineNodeData = EditorNodeData & { isEntry?: boolean };

function NodeCard({
  data,
  selected,
  id,
  end,
}: {
  data: PipelineNodeData;
  selected: boolean;
  id: string;
  end?: boolean;
}) {
  const { t } = useAdminI18n();
  const copy = t.pipelines;
  const isHitl = data.kind === 'hitl';
  const attempts = data.retry?.maxAttempts ?? 0;

  if (end) {
    return (
      <div className="relative w-[92px] rounded-full border border-agentos-line bg-agentos-soft px-3 py-1.5 text-center">
        <Handle
          type="target"
          position={Position.Left}
          className="!h-2 !w-2 !border-agentos-line !bg-agentos-card"
        />
        <span className="text-[10px] font-medium uppercase tracking-[0.12em] text-agentos-muted">
          {copy.canvas.end}
        </span>
      </div>
    );
  }

  return (
    <div
      className={cn(
        'relative w-[220px] rounded-[10px] border bg-agentos-card px-3 py-2 text-left shadow-sm transition-shadow',
        isHitl ? 'border-dashed border-agentos-warn' : 'border-agentos-line',
        selected && 'ring-2 ring-agentos-ink/25',
      )}
      title={data.task || data.title || id}
    >
      <Handle
        type="target"
        position={Position.Left}
        className="!h-2 !w-2 !border-agentos-line !bg-agentos-card"
      />

      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-[12px] font-medium text-agentos-ink">
          {data.label || id}
        </span>
        <span className="shrink-0 font-mono text-[9px] uppercase tracking-[0.08em] text-agentos-subtle">
          {isHitl ? copy.node.kindHitl : copy.node.kindAgent}
        </span>
      </div>

      <div className="mt-1 flex items-center justify-between gap-2">
        <span className="truncate font-mono text-[10px] text-agentos-muted">
          {isHitl ? data.title || id : data.agent || id}
        </span>
        {attempts > 1 ? (
          <span className="shrink-0 rounded-full border border-agentos-line px-1.5 py-0.5 font-mono text-[9px] text-agentos-subtle">
            ×{attempts}
          </span>
        ) : null}
      </div>

      {data.isEntry ? (
        <span className="mt-1.5 inline-flex rounded-full border border-agentos-upLine bg-agentos-upSoft px-1.5 py-0.5 text-[9px] font-medium uppercase tracking-[0.08em] text-agentos-upText">
          {copy.canvas.entry}
        </span>
      ) : null}

      <Handle
        type="source"
        position={Position.Right}
        className="!h-2 !w-2 !border-agentos-line !bg-agentos-card"
      />
    </div>
  );
}

export function AgentPipelineNode({ id, data, selected }: NodeProps) {
  return (
    <NodeCard
      id={id}
      data={data as unknown as PipelineNodeData}
      selected={Boolean(selected)}
    />
  );
}

export function HitlPipelineNode({ id, data, selected }: NodeProps) {
  return (
    <NodeCard
      id={id}
      data={data as unknown as PipelineNodeData}
      selected={Boolean(selected)}
    />
  );
}

export function EndPipelineNode({ id, data, selected }: NodeProps) {
  return (
    <NodeCard
      id={id}
      data={data as unknown as PipelineNodeData}
      selected={Boolean(selected)}
      end
    />
  );
}
