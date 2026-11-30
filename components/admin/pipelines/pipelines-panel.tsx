'use client';

import dynamic from 'next/dynamic';
import { AlertTriangle, Check, Plus, RefreshCw, Save } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import {
  createAdminGraph,
  fetchAdminGraph,
  fetchAdminGraphs,
  fetchPipelineAgents,
  updateAdminGraph,
  type AdminGraphAgent,
  type AdminGraphSummary,
} from '@/lib/admin/graph-client';
import { cn } from '@/lib/utils';
import { useAdminI18n } from '../i18n';
import EdgeInspector from './edge-inspector';
import NodeInspector from './node-inspector';
import NodePalette from './node-palette';
import { useGraphEditor } from './use-graph-editor';

/**
 * Вкладка «Пиплайны»: конструктор Execution Graph.
 *
 * Слева — палитра агентов и форма выбранного узла/ребра; справа — холст
 * React Flow. Состояние держит `useGraphEditor`, сеть — эта панель. Новый граф
 * сохраняется через POST, существующий — через PUT с `expectedVersion`, чтобы
 * две вкладки не перезаписали правки друг друга.
 */

const GraphEditor = dynamic(() => import('./graph-editor'), {
  ssr: false,
  loading: () => <EditorLoading />,
});

function EditorLoading() {
  const { t } = useAdminI18n();
  return (
    <div className="flex h-full min-h-[540px] items-center justify-center rounded-agentos border border-agentos-line bg-agentos-bg text-[12px] text-agentos-muted">
      {t.pipelines.loading}
    </div>
  );
}

export default function PipelinesPanel({ active }: { active: boolean }) {
  const { t } = useAdminI18n();
  const copy = t.pipelines;
  const editor = useGraphEditor();
  const [graphs, setGraphs] = useState<AdminGraphSummary[]>([]);
  const [agents, setAgents] = useState<AdminGraphAgent[]>([]);
  const [agentsReady, setAgentsReady] = useState(false);
  const [listLoading, setListLoading] = useState(true);
  const [agentsLoading, setAgentsLoading] = useState(true);
  const [graphLoading, setGraphLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const loadedRef = useRef(false);
  const loadSeq = useRef(0);

  const { state, validation } = editor;

  const loadGraph = useCallback(
    async (id: string) => {
      const seq = loadSeq.current + 1;
      loadSeq.current = seq;
      setGraphLoading(true);
      setError('');
      const result = await fetchAdminGraph(id);
      if (loadSeq.current !== seq) return false;
      if (!result.ok) {
        setError(result.error);
        setGraphLoading(false);
        return false;
      }
      editor.load(result.data.graph);
      setGraphLoading(false);
      setNotice('');
      return true;
    },
    [editor],
  );

  const loadWorkspace = useCallback(async () => {
    setListLoading(true);
    setAgentsLoading(true);
    setError('');
    const [graphsResult, agentsResult] = await Promise.all([
      fetchAdminGraphs(),
      fetchPipelineAgents(),
    ]);

    if (agentsResult.ok) {
      setAgents(
        agentsResult.data.agents.filter(
          (agent) => !agent.agentType || agent.agentType === 'worker',
        ),
      );
      setAgentsReady(true);
    } else {
      setAgentsReady(false);
    }
    setAgentsLoading(false);

    if (!graphsResult.ok) {
      setError(graphsResult.error);
      setListLoading(false);
      return;
    }

    setGraphs(graphsResult.data.graphs);
    setListLoading(false);
    if (!state.graphId && graphsResult.data.graphs[0]) {
      await loadGraph(graphsResult.data.graphs[0].id);
    }
  }, [loadGraph, state.graphId]);

  useEffect(() => {
    if (!active || loadedRef.current) return;
    loadedRef.current = true;
    void loadWorkspace();
  }, [active, loadWorkspace]);

  const agentSlugs = useMemo(() => new Set(agents.map((agent) => agent.slug)), [agents]);
  const missingAgents = useMemo(
    () =>
      agentsReady
        ? state.nodes.filter(
            (node) =>
              node.data.kind === 'agent' &&
              Boolean(node.data.agent) &&
              !agentSlugs.has(node.data.agent ?? ''),
          )
        : [],
    [agentSlugs, agentsReady, state.nodes],
  );

  const selectedNode = useMemo(() => {
    if (state.selected?.kind !== 'node') return null;
    const node = state.nodes.find((item) => item.id === state.selected?.id) ?? null;
    return node && node.data.kind !== 'end' ? node : null;
  }, [state.nodes, state.selected]);
  const selectedEdge = useMemo(
    () =>
      state.selected?.kind === 'edge'
        ? state.edges.find((edge) => edge.id === state.selected?.id) ?? null
        : null,
    [state.edges, state.selected],
  );

  const usedIds = useMemo(() => new Set(state.nodes.map((node) => node.id)), [state.nodes]);

  const handleSelectGraph = (id: string) => {
    if (id === state.graphId) return;
    if (state.dirty && !window.confirm(copy.unsavedConfirm)) return;
    void loadGraph(id);
  };

  const handleNewGraph = () => {
    if (state.dirty && !window.confirm(copy.unsavedConfirm)) return;
    editor.reset(copy.newGraphName);
    setNotice('');
    setError('');
  };

  const handleSave = async () => {
    if (!editor.canSave || state.version === null && state.graphId !== null) return;
    editor.saveStarted();
    setNotice('');
    setError('');

    const name = state.name.trim();
    const result =
      state.graphId && state.version !== null
        ? await updateAdminGraph(state.graphId, {
            name,
            definition: editor.definition,
            expectedVersion: state.version,
          })
        : await createAdminGraph({ name, definition: editor.definition });

    if (!result.ok) {
      editor.saveFailed(result.status === 409 ? copy.saveError.conflict : result.error, result.status === 409);
      return;
    }

    editor.saveSucceeded(result.data.graph);
    setGraphs((current) => [
      result.data.graph,
      ...current.filter((graph) => graph.id !== result.data.graph.id),
    ]);
    setNotice(copy.saved);
  };

  const validationErrors = editor.isEmpty
    ? [copy.validation.emptyGraph]
    : !state.entry
      ? [copy.validation.noEntry]
      : validation.errors;
  const validationWarnings = [
    ...validation.warnings,
    ...missingAgents.map((node) => copy.validation.missingAgent(node.id, node.data.agent ?? '')),
  ];
  const hasValidationIssues = validationErrors.length > 0 || validationWarnings.length > 0;

  return (
    <section className="space-y-3" aria-labelledby="admin-pipelines-heading">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-eyebrow uppercase text-agentos-subtle">Execution Graph</p>
          <h2 id="admin-pipelines-heading" className="mt-1 text-h2 text-agentos-ink">
            {copy.heading}
          </h2>
          <p className="mt-1 max-w-[720px] text-small text-agentos-muted">{copy.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleNewGraph}
            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-control border border-agentos-line bg-agentos-card px-3 text-small font-medium text-agentos-muted transition-colors hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
          >
            <Plus size={15} strokeWidth={2} aria-hidden="true" />
            {copy.newGraph}
          </button>
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={!editor.canSave}
            aria-busy={state.saving}
            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-control bg-agentos-ink px-3.5 text-small font-medium text-agentos-inverseInk transition-colors hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Save size={15} strokeWidth={2} aria-hidden="true" />
            {state.saving ? copy.saving : copy.save}
          </button>
        </div>
      </header>

      <div className="flex flex-wrap items-center gap-2 text-[11px] text-agentos-muted">
        <label className="inline-flex items-center gap-1.5">
          <span className="sr-only">{copy.nameLabel}</span>
          <input
            value={state.name}
            onChange={(event) => editor.setName(event.target.value)}
            placeholder={copy.namePlaceholder}
            aria-label={copy.nameLabel}
            className="h-8 w-[220px] rounded-control border border-agentos-line bg-agentos-card px-2 text-[11.5px] text-agentos-ink placeholder:text-agentos-subtle focus:border-agentos-ink/30 focus:outline-none focus:ring-2 focus:ring-agentos-ink/15"
          />
        </label>

        {listLoading ? (
          <span>{copy.loading}</span>
        ) : (
          <label className="inline-flex items-center gap-1.5">
            <span className="sr-only">{copy.graphLabel}</span>
            <select
              value={state.graphId ?? ''}
              onChange={(event) => handleSelectGraph(event.target.value)}
              className="h-8 max-w-[240px] rounded-control border border-agentos-line bg-agentos-card px-2 text-[11.5px] text-agentos-ink focus:outline-none focus:ring-2 focus:ring-agentos-ink/20"
            >
              {state.graphId === null ? <option value="">{copy.newGraphName}</option> : null}
              {graphs.map((graph) => (
                <option key={graph.id} value={graph.id}>
                  {graph.name} · v{graph.version}
                </option>
              ))}
            </select>
          </label>
        )}

        {state.version !== null ? <span className="font-mono text-[10px]">{copy.version(state.version)}</span> : null}
        <span className="rounded-full border border-agentos-line bg-agentos-soft px-2 py-0.5">
          {copy.status[state.status]}
        </span>
        {state.dirty ? (
          <span className="rounded-full border border-agentos-warn bg-agentos-soft px-2 py-0.5 text-agentos-ink">
            {copy.unsaved}
          </span>
        ) : state.graphId ? (
          <span className="inline-flex items-center gap-1 text-agentos-upText">
            <Check size={11} strokeWidth={2} aria-hidden="true" />
            {copy.saved}
          </span>
        ) : null}
        {notice && !state.dirty ? (
          <span role="status" aria-live="polite" className="text-agentos-upText">
            {notice}
          </span>
        ) : null}
      </div>

      {error ? (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-3 rounded-agentos border border-agentos-downLine bg-agentos-downSoft px-4 py-3 text-small text-agentos-down"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => {
              loadedRef.current = false;
              void loadWorkspace();
            }}
            className="inline-flex items-center gap-1 underline underline-offset-2 hover:text-agentos-ink"
          >
            <RefreshCw size={12} strokeWidth={2} aria-hidden="true" />
            {copy.retry}
          </button>
        </div>
      ) : null}

      {state.saveError ? (
        <p
          role="alert"
          className={cn(
            'rounded-agentos border px-4 py-3 text-small',
            state.conflict
              ? 'border-agentos-warn bg-agentos-soft text-agentos-ink'
              : 'border-agentos-downLine bg-agentos-downSoft text-agentos-down',
          )}
        >
          {state.saveError}
        </p>
      ) : null}

      <div className="grid gap-3 lg:grid-cols-[300px_minmax(0,1fr)]">
        <aside className="space-y-3">
          <NodePalette
            agents={agents}
            loading={agentsLoading}
            onAddAgent={(agent) => editor.addAgent(agent)}
            onAddHitl={() => editor.addHitl(copy.node.kindHitl)}
          />

          {selectedNode ? (
            <NodeInspector
              key={selectedNode.id}
              node={selectedNode}
              entry={state.entry}
              agents={agents}
              usedIds={usedIds}
              onChange={(patch) => editor.updateNode(selectedNode.id, patch)}
              onRename={(nextId) => editor.renameNode(selectedNode.id, nextId)}
              onSetEntry={() => editor.setEntry(selectedNode.id)}
              onDelete={() => editor.removeNode(selectedNode.id)}
            />
          ) : selectedEdge ? (
            <EdgeInspector
              key={selectedEdge.id}
              edge={selectedEdge}
              onChange={(when) => editor.updateEdge(selectedEdge.id, when)}
              onDelete={() => editor.removeEdge(selectedEdge.id)}
            />
          ) : (
            <p className="rounded-agentos border border-dashed border-agentos-line bg-agentos-card px-3 py-3 text-[11px] leading-[1.5] text-agentos-muted">
              {copy.canvas.selectHint}
            </p>
          )}

          <section
            aria-labelledby="admin-pipelines-validation"
            className="rounded-agentos border border-agentos-line bg-agentos-card"
          >
            <div className="flex items-center justify-between gap-2 border-b border-agentos-line px-3 py-2.5">
              <h3
                id="admin-pipelines-validation"
                className="text-[12px] font-medium text-agentos-ink"
              >
                {copy.validation.title}
              </h3>
              {!hasValidationIssues ? (
                <span className="inline-flex items-center gap-1 text-[10px] text-agentos-upText">
                  <Check size={11} strokeWidth={2} aria-hidden="true" />
                  {copy.validation.ok}
                </span>
              ) : null}
            </div>
            <div className="space-y-2 p-3 text-[10.5px] leading-[1.45]">
              {validationErrors.length > 0 ? (
                <div>
                  <p className="mb-1 font-medium text-agentos-down">{copy.validation.errors}</p>
                  <ul className="space-y-1 text-agentos-down">
                    {validationErrors.map((message) => (
                      <li key={message} className="flex gap-1.5">
                        <AlertTriangle size={11} strokeWidth={2} aria-hidden="true" className="mt-0.5 shrink-0" />
                        <span>{message}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {validationWarnings.length > 0 ? (
                <div>
                  <p className="mb-1 font-medium text-agentos-muted">{copy.validation.warnings}</p>
                  <ul className="space-y-1 text-agentos-muted">
                    {validationWarnings.map((message) => (
                      <li key={message} className="flex gap-1.5">
                        <AlertTriangle size={11} strokeWidth={2} aria-hidden="true" className="mt-0.5 shrink-0" />
                        <span>{message}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          </section>
        </aside>

        <div className="h-[calc(100dvh-260px)] min-h-[540px]">
          {listLoading || graphLoading ? (
            <div className="flex h-full items-center justify-center rounded-agentos border border-agentos-line bg-agentos-bg text-[12px] text-agentos-muted">
              {copy.loading}
            </div>
          ) : (
            <GraphEditor
              graphId={state.graphId}
              active={active}
              nodes={state.nodes}
              edges={state.edges}
              entry={state.entry}
              onNodesChange={editor.onNodesChange}
              onEdgesChange={editor.onEdgesChange}
              onConnect={editor.onConnect}
              onAddNode={(payload, position) => {
                if (payload.kind === 'agent') {
                  editor.addAgent(
                    { slug: payload.agentSlug, name: payload.agentName || payload.agentSlug },
                    position,
                  );
                } else {
                  editor.addHitl(copy.node.kindHitl, position);
                }
              }}
              onSelect={editor.select}
            />
          )}
        </div>
      </div>
    </section>
  );
}
