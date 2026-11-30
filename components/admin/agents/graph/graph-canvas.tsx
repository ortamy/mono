'use client';

import { useMemo } from 'react';
import {
  Background,
  Controls,
  MiniMap,
  Position,
  ReactFlow,
  type Edge,
  type Node,
  type NodeProps,
  type NodeTypes,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';

import { cn } from '@/lib/utils';
import type { GraphDefinition } from '@/lib/agents/graph/schema';

/**
 * Канвас Execution Graph на React Flow.
 *
 * Раскладка — послойная (BFS от entry по X, соседи уровня по Y), без внешнего
 * layout-пакета: графов у нас единицы, и детерминированная раскладка важнее
 * автоматической эстетики. Статус узла берётся из снимка прогона: пройденное
 * ребро анимируется, активный узел подсвечивается неоновой рамкой, HITL —
 * пунктирная карточка.
 */

/** Минимальный снимок прогона, который нужен канвасу (без серверных типов). */
export interface RunSnapshot {
  id: string;
  status: string;
  currentNodeId: string | null;
  history: Array<{ nodeId: string; status: 'ok' | 'error' }>;
  pendingInterrupt: { nodeId: string; title: string; options: string[] } | null;
  error: string | null;
}

type NodeStatus = 'pending' | 'running' | 'done' | 'failed' | 'interrupted';

interface GraphNodeData {
  label: string;
  subtitle: string;
  status: NodeStatus;
}

const STATUS_CLASS: Record<NodeStatus, string> = {
  pending: 'border-agentos-line bg-agentos-card text-agentos-muted',
  running: 'border-agentos-neon-cyan-line bg-agentos-neon-cyan-soft text-agentos-ink',
  done: 'border-agentos-upLine bg-agentos-upSoft text-agentos-ink',
  failed: 'border-agentos-downLine bg-agentos-downSoft text-agentos-ink',
  interrupted: 'border-agentos-warn bg-agentos-soft text-agentos-ink',
};

const STATUS_LABEL: Record<NodeStatus, string> = {
  pending: 'ожидает',
  running: 'работает',
  done: 'готово',
  failed: 'ошибка',
  interrupted: 'решение',
};

function GraphNodeCard({ data, hitl }: { data: GraphNodeData; hitl: boolean }) {
  return (
    <div
      className={cn(
        'w-[210px] rounded-[10px] border px-3 py-2 text-left shadow-sm',
        hitl && 'border-dashed',
        STATUS_CLASS[data.status],
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-[12px] font-medium">{data.label}</span>
        <span className="shrink-0 font-mono text-[9px] uppercase tracking-[0.08em] opacity-70">
          {hitl ? 'HITL' : STATUS_LABEL[data.status]}
        </span>
      </div>
      <p className="mt-0.5 truncate font-mono text-[10px] opacity-70">{data.subtitle}</p>
    </div>
  );
}

function AgentGraphNode({ data }: NodeProps) {
  return <GraphNodeCard data={data as unknown as GraphNodeData} hitl={false} />;
}

function HitlGraphNode({ data }: NodeProps) {
  return <GraphNodeCard data={data as unknown as GraphNodeData} hitl={true} />;
}

const NODE_TYPES: NodeTypes = { agent: AgentGraphNode, hitl: HitlGraphNode };

function computePositions(definition: GraphDefinition): Map<string, { x: number; y: number }> {
  const levels = new Map<string, number>();
  const visited = new Set<string>();
  const outgoing = new Map<string, string[]>();
  for (const edge of definition.edges) {
    const list = outgoing.get(edge.from) ?? [];
    list.push(edge.to);
    outgoing.set(edge.from, list);
  }

  const queue: Array<{ id: string; depth: number }> = [{ id: definition.entry, depth: 0 }];
  while (queue.length > 0) {
    const { id, depth } = queue.shift() as { id: string; depth: number };
    if (visited.has(id)) continue;
    visited.add(id);
    levels.set(id, depth);
    for (const to of outgoing.get(id) ?? []) {
      if (to === 'end') continue;
      queue.push({ id: to, depth: depth + 1 });
    }
  }

  const byLevel = new Map<number, string[]>();
  for (const node of definition.nodes) {
    const level = levels.get(node.id) ?? 0;
    const list = byLevel.get(level) ?? [];
    list.push(node.id);
    byLevel.set(level, list);
  }

  const positions = new Map<string, { x: number; y: number }>();
  byLevel.forEach((ids, level) => {
    ids.forEach((id, index) => {
      positions.set(id, { x: level * 280, y: index * 120 - (ids.length - 1) * 60 });
    });
  });
  return positions;
}

function statusForNode(nodeId: string, run: RunSnapshot | null): NodeStatus {
  if (!run) return 'pending';
  if (run.history.some((entry) => entry.nodeId === nodeId && entry.status === 'error')) return 'failed';
  if (run.history.some((entry) => entry.nodeId === nodeId)) return 'done';
  if (nodeId === run.currentNodeId) {
    if (run.status === 'interrupted') return 'interrupted';
    if (run.status === 'running' || run.status === 'queued') return 'running';
  }
  return 'pending';
}

export default function GraphCanvas({
  definition,
  run,
}: {
  definition: GraphDefinition;
  run: RunSnapshot | null;
}) {
  const { nodes, edges } = useMemo(() => {
    const positions = computePositions(definition);
    const executed = new Set((run?.history ?? []).map((entry) => entry.nodeId));

    const rfNodes: Node[] = definition.nodes.map((node) => ({
      id: node.id,
      type: node.kind === 'hitl' ? 'hitl' : 'agent',
      position: positions.get(node.id) ?? { x: 0, y: 0 },
      sourcePosition: Position.Right,
      targetPosition: Position.Left,
      draggable: false,
      data: {
        label: node.title ?? node.agent ?? node.id,
        subtitle:
          node.kind === 'hitl'
            ? (node.options?.join(' / ') ?? 'approve / reject')
            : `${node.agent ?? ''} · ${node.id}`,
        status: statusForNode(node.id, run),
      },
    }));

    const rfEdges: Edge[] = definition.edges.map((edge, index) => {
      const traversed = executed.has(edge.from);
      return {
        id: `${edge.from}-${edge.to}-${index}`,
        source: edge.from,
        target: edge.to,
        animated: traversed,
        style: {
          stroke: traversed ? 'var(--agentos-ink)' : 'var(--agentos-line)',
          strokeDasharray: edge.when ? '6 4' : undefined,
          strokeWidth: traversed ? 2 : 1.5,
        },
        label: edge.when
          ? `${edge.when.path} ${edge.when.op} ${edge.when.value === undefined ? '' : String(edge.when.value)}`.trim()
          : undefined,
        labelStyle: { fill: 'var(--agentos-subtle)', fontSize: 9 },
        labelBgStyle: { fill: 'var(--agentos-bg)' },
      };
    });

    return { nodes: rfNodes, edges: rfEdges };
  }, [definition, run]);

  return (
    <div className="h-[calc(100vh-300px)] min-h-[420px] w-full overflow-hidden rounded-agentos border border-agentos-line bg-agentos-bg">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={NODE_TYPES}
        fitView
        minZoom={0.35}
        maxZoom={1.6}
        nodesDraggable={false}
        nodesConnectable={false}
        proOptions={{ hideAttribution: true }}
      >
        <Background gap={22} size={1} color="var(--agentos-line)" />
        <Controls showInteractive={false} />
        <MiniMap pannable zoomable />
      </ReactFlow>
    </div>
  );
}
