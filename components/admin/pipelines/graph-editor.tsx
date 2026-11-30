'use client';

import {
  Background,
  Controls,
  MarkerType,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Connection,
  type Edge,
  type EdgeChange,
  type Node,
  type NodeChange,
  type NodeTypes,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { useEffect, useMemo, type DragEvent } from 'react';

import {
  PALETTE_MIME,
  type PalettePayload,
} from '@/lib/admin/graph-client';
import {
  whenLabel,
  type EditorEdge,
  type EditorNode,
  type EditorSelection,
} from '@/lib/agents/graph/editor';
import { useAdminI18n } from '../i18n';
import {
  AgentPipelineNode,
  EndPipelineNode,
  HitlPipelineNode,
} from './graph-node';

/**
 * Холст редактора.
 *
 * React Flow загружается только в браузере: панель делает dynamic import с
 * `ssr: false`. Провайдер и внутренний `EditorCanvas` разделены, потому что
 * `useReactFlow` доступен только ниже `<ReactFlowProvider>` — именно там
 * экранные координаты drop превращаются в координаты холста.
 */

const NODE_TYPES: NodeTypes = {
  agent: AgentPipelineNode,
  hitl: HitlPipelineNode,
  end: EndPipelineNode,
};

export interface GraphEditorProps {
  graphId: string | null;
  active: boolean;
  nodes: EditorNode[];
  edges: EditorEdge[];
  entry: string | null;
  onNodesChange: (changes: NodeChange<EditorNode>[]) => void;
  onEdgesChange: (changes: EdgeChange<EditorEdge>[]) => void;
  onConnect: (connection: Connection) => void;
  onAddNode: (payload: PalettePayload, position: { x: number; y: number }) => void;
  onSelect: (selection: EditorSelection) => void;
}

export default function GraphEditor(props: GraphEditorProps) {
  return (
    <ReactFlowProvider>
      <EditorCanvas {...props} />
    </ReactFlowProvider>
  );
}

function EditorCanvas({
  graphId,
  active,
  nodes,
  edges,
  entry,
  onNodesChange,
  onEdgesChange,
  onConnect,
  onAddNode,
  onSelect,
}: GraphEditorProps) {
  const { t } = useAdminI18n();
  const copy = t.pipelines;
  const { screenToFlowPosition, fitView } = useReactFlow();
  const nodeCount = nodes.length;

  // Вкладка может быть скрыта (`hidden`) и вернуться: контейнер меняет размер,
  // поэтому fitView нужен после активации, а не только на монтировании.
  // Счётчик узлов в зависимостях — чтобы добавленный из палитры узел не оказался
  // за краем вьюпорта: на пустом холсте fitView ничего не масштабирует.
  useEffect(() => {
    if (!active || nodeCount === 0) return;
    const timer = window.setTimeout(() => {
      void fitView({ padding: 0.18, maxZoom: 1.2, duration: 180 });
    }, 80);
    return () => window.clearTimeout(timer);
  }, [active, graphId, nodeCount, fitView]);

  const renderedNodes = useMemo<Node[]>(
    () =>
      nodes.map((node) => ({
        ...node,
        data: { ...node.data, isEntry: node.id === entry },
        draggable: node.data.kind !== 'end',
        selectable: node.data.kind !== 'end',
        deletable: node.data.kind !== 'end',
      })),
    [entry, nodes],
  );

  const renderedEdges = useMemo<Edge[]>(
    () =>
      edges.map((edge) => ({
        ...edge,
        type: 'smoothstep',
        label: whenLabel(edge.data.when),
        labelStyle: { fill: 'var(--agentos-subtle)', fontSize: 9 },
        labelBgStyle: { fill: 'var(--agentos-bg)' },
        markerEnd: { type: MarkerType.ArrowClosed, color: 'var(--agentos-line)' },
        style: {
          stroke: 'var(--agentos-line)',
          strokeWidth: 1.5,
          strokeDasharray: edge.data.when ? '6 4' : undefined,
        },
      })),
    [edges],
  );

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    const raw = event.dataTransfer.getData(PALETTE_MIME) || event.dataTransfer.getData('text/plain');
    if (!raw) return;

    let payload: PalettePayload;
    try {
      payload = JSON.parse(raw) as PalettePayload;
    } catch {
      return;
    }
    if (payload.kind !== 'agent' && payload.kind !== 'hitl') return;
    if (
      payload.kind === 'agent' &&
      (typeof payload.agentSlug !== 'string' || payload.agentSlug.trim().length === 0)
    ) {
      return;
    }

    const position = screenToFlowPosition({ x: event.clientX, y: event.clientY });
    onAddNode(payload, position);
  };

  return (
    <div
      className="relative h-full w-full overflow-hidden rounded-agentos border border-agentos-line bg-agentos-bg"
      onDrop={onDrop}
      onDragOver={(event) => {
        event.preventDefault();
        event.dataTransfer.dropEffect = 'copy';
      }}
    >
      {/*
        Ключ включает число узлов: добавление/удаление пересоздаёт холст и
        применяет `fitView` уже к измеренным узлам. Иначе новый узел может
        появиться за краем вьюпорта при текущем зуме.
      */}
      <ReactFlow
        key={`${graphId ?? 'new'}-${nodeCount}`}
        nodes={renderedNodes}
        edges={renderedEdges}
        nodeTypes={NODE_TYPES}
        onNodesChange={(changes) => onNodesChange(changes as NodeChange<EditorNode>[])}
        onEdgesChange={(changes) => onEdgesChange(changes as EdgeChange<EditorEdge>[])}
        onConnect={onConnect}
        onNodeClick={(_event, node) => onSelect({ kind: 'node', id: node.id })}
        onEdgeClick={(_event, edge) => onSelect({ kind: 'edge', id: edge.id })}
        onPaneClick={() => onSelect(null)}
        isValidConnection={(connection) => connection.source !== 'end'}
        deleteKeyCode={['Backspace', 'Delete']}
        fitView
        fitViewOptions={{ padding: 0.18, maxZoom: 1.2 }}
        minZoom={0.3}
        maxZoom={1.6}
        proOptions={{ hideAttribution: true }}
        className="h-full w-full"
      >
        <Background gap={22} size={1} color="var(--agentos-line)" />
        <Controls showInteractive={false} />
        <MiniMap
          pannable
          zoomable
          nodeColor={() => 'var(--agentos-line)'}
          maskColor="var(--agentos-soft)"
          style={{ background: 'var(--agentos-bg)' }}
        />
      </ReactFlow>

      {nodes.every((node) => node.data.kind === 'end') ? (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center px-6">
          <div className="max-w-[320px] rounded-agentos border border-dashed border-agentos-line bg-agentos-card px-4 py-3 text-center">
            <p className="text-[12px] font-medium text-agentos-ink">{copy.canvas.empty}</p>
            <p className="mt-1 text-[11px] leading-[1.5] text-agentos-muted">
              {copy.canvas.emptyHint}
            </p>
          </div>
        </div>
      ) : null}
    </div>
  );
}
