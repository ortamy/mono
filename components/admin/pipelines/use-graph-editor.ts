'use client';

import { useCallback, useEffect, useMemo, useReducer } from 'react';
import {
  applyEdgeChanges,
  applyNodeChanges,
  type Connection,
  type EdgeChange,
  type NodeChange,
} from '@xyflow/react';

import { compileGraph } from '@/lib/agents/graph/compile';
import {
  createAgentNode,
  createEdgeId,
  createHitlNode,
  editorToDefinition,
  graphToEditor,
  isReservedNodeId,
  isValidNodeId,
  nextNodePosition,
  type EditorEdge,
  type EditorGraphState,
  type EditorNode,
  type EditorNodeData,
  type EditorSelection,
} from '@/lib/agents/graph/editor';
import {
  DEFAULT_LIMITS,
  END_NODE_ID,
  parseGraphDefinition,
  type GraphDefinition,
  type GraphLimits,
  type GraphStatus,
} from '@/lib/agents/graph/schema';

/**
 * Состояние редактора графа: узлы, связи, выбранный элемент, dirty, ошибки.
 *
 * Один `useReducer` на страницу. React Flow получает controlled-массивы, а
 * reducer применяет `applyNodeChanges/applyEdgeChanges` и держит инварианты:
 * при удалении узла исчезают его рёбра, entry не остаётся битым, переименование
 * id каскадно обновляет рёбра. Сохранение и сеть живут в панели — хук остаётся
 * детерминированным.
 */

export interface LoadableGraph {
  id: string;
  name: string;
  version: number;
  status: GraphStatus;
  definition: GraphDefinition;
}

interface EditorState extends EditorGraphState {
  graphId: string | null;
  name: string;
  version: number | null;
  status: GraphStatus;
  selected: EditorSelection;
  dirty: boolean;
  saving: boolean;
  saveError: string;
  conflict: boolean;
}

type EditorAction =
  | { type: 'load'; graph: LoadableGraph }
  | { type: 'reset'; name: string }
  | { type: 'nodesChange'; changes: NodeChange<EditorNode>[] }
  | { type: 'edgesChange'; changes: EdgeChange<EditorEdge>[] }
  | { type: 'connect'; connection: Connection }
  | { type: 'addNode'; node: EditorNode }
  | { type: 'updateNode'; id: string; patch: Partial<EditorNodeData> }
  | { type: 'renameNode'; id: string; nextId: string }
  | { type: 'removeNode'; id: string }
  | { type: 'updateEdge'; id: string; when: EditorEdge['data']['when'] }
  | { type: 'removeEdge'; id: string }
  | { type: 'select'; selection: EditorSelection }
  | { type: 'setEntry'; id: string }
  | { type: 'setName'; name: string }
  | { type: 'saveStarted' }
  | { type: 'saveSucceeded'; graph: LoadableGraph }
  | { type: 'saveFailed'; message: string; conflict: boolean };

function initialState(): EditorState {
  return {
    graphId: null,
    name: '',
    version: null,
    status: 'draft',
    entry: null,
    limits: { ...DEFAULT_LIMITS },
    nodes: [],
    edges: [],
    selected: null,
    dirty: false,
    saving: false,
    saveError: '',
    conflict: false,
  };
}

function applyRemovedNodes(
  state: EditorState,
  removed: ReadonlySet<string>,
  nodes: EditorNode[],
): Pick<EditorState, 'edges' | 'entry' | 'selected'> {
  if (removed.size === 0) return { edges: state.edges, entry: state.entry, selected: state.selected };

  const edges = state.edges.filter(
    (edge) => !removed.has(edge.source) && !removed.has(edge.target),
  );
  let entry = state.entry;
  if (entry && removed.has(entry)) {
    entry = nodes.find((node) => node.data.kind !== 'end')?.id ?? null;
  }
  const selected =
    state.selected?.kind === 'node' && removed.has(state.selected.id)
      ? null
      : state.selected?.kind === 'edge' &&
          !edges.some((edge) => edge.id === state.selected?.id)
        ? null
        : state.selected;
  return { edges, entry, selected };
}

function reducer(state: EditorState, action: EditorAction): EditorState {
  switch (action.type) {
    case 'load': {
      const converted = graphToEditor(action.graph.definition);
      return {
        ...initialState(),
        graphId: action.graph.id,
        name: action.graph.name,
        version: action.graph.version,
        status: action.graph.status,
        ...converted,
        dirty: false,
      };
    }

    case 'reset':
      return { ...initialState(), name: action.name };

    case 'nodesChange': {
      const nodes = applyNodeChanges(action.changes, state.nodes);
      const removed = new Set(
        action.changes.filter((change) => change.type === 'remove').map((change) => change.id),
      );
      const mutating = action.changes.some(
        (change) =>
          change.type === 'add' ||
          change.type === 'remove' ||
          change.type === 'replace' ||
          change.type === 'position',
      );
      return {
        ...state,
        ...applyRemovedNodes(state, removed, nodes),
        nodes,
        dirty: state.dirty || mutating,
      };
    }

    case 'edgesChange': {
      const edges = applyEdgeChanges(action.changes, state.edges);
      const removed = new Set(
        action.changes.filter((change) => change.type === 'remove').map((change) => change.id),
      );
      const mutating = action.changes.some(
        (change) =>
          change.type === 'add' ||
          change.type === 'remove' ||
          change.type === 'replace',
      );
      const selected =
        state.selected?.kind === 'edge' && removed.has(state.selected.id) ? null : state.selected;
      return { ...state, edges, selected, dirty: state.dirty || mutating };
    }

    case 'connect': {
      const { source, target } = action.connection;
      if (!source || !target || source === END_NODE_ID) return state;
      if (state.edges.some((edge) => edge.source === source && edge.target === target)) return state;
      const edge: EditorEdge = {
        id: createEdgeId(source, target),
        source,
        target,
        data: {},
      };
      return {
        ...state,
        edges: [...state.edges, edge],
        selected: { kind: 'edge', id: edge.id },
        dirty: true,
      };
    }

    case 'addNode': {
      if (state.nodes.some((node) => node.id === action.node.id)) return state;
      return {
        ...state,
        nodes: [...state.nodes, action.node],
        entry: state.entry ?? action.node.id,
        selected: { kind: 'node', id: action.node.id },
        dirty: true,
      };
    }

    case 'updateNode': {
      const nodes = state.nodes.map((node) =>
        node.id === action.id ? { ...node, data: { ...node.data, ...action.patch } } : node,
      );
      return { ...state, nodes, dirty: true };
    }

    case 'renameNode': {
      if (action.id === action.nextId) return state;
      if (!isValidNodeId(action.nextId) || isReservedNodeId(action.nextId)) return state;
      if (state.nodes.some((node) => node.id === action.nextId)) return state;

      const nodes = state.nodes.map((node) => {
        if (node.id !== action.id) return node;
        const label = node.data.label === action.id ? action.nextId : node.data.label;
        return { ...node, id: action.nextId, data: { ...node.data, label } };
      });
      const edges = state.edges.map((edge) => ({
        ...edge,
        source: edge.source === action.id ? action.nextId : edge.source,
        target: edge.target === action.id ? action.nextId : edge.target,
      }));
      const selected =
        state.selected?.kind === 'node' && state.selected.id === action.id
          ? { kind: 'node' as const, id: action.nextId }
          : state.selected;
      return {
        ...state,
        nodes,
        edges,
        entry: state.entry === action.id ? action.nextId : state.entry,
        selected,
        dirty: true,
      };
    }

    case 'removeNode': {
      const nodes = state.nodes.filter((node) => node.id !== action.id);
      const removed = new Set([action.id]);
      return {
        ...state,
        nodes,
        ...applyRemovedNodes(state, removed, nodes),
        dirty: true,
      };
    }

    case 'updateEdge': {
      const edges = state.edges.map((edge) =>
        edge.id === action.id
          ? { ...edge, data: { ...edge.data, when: action.when } }
          : edge,
      );
      return { ...state, edges, dirty: true };
    }

    case 'removeEdge':
      return {
        ...state,
        edges: state.edges.filter((edge) => edge.id !== action.id),
        selected:
          state.selected?.kind === 'edge' && state.selected.id === action.id
            ? null
            : state.selected,
        dirty: true,
      };

    case 'select':
      return { ...state, selected: action.selection };

    case 'setEntry':
      if (!state.nodes.some((node) => node.id === action.id)) return state;
      return { ...state, entry: action.id, dirty: true };

    case 'setName':
      return { ...state, name: action.name, dirty: true };

    case 'saveStarted':
      return { ...state, saving: true, saveError: '', conflict: false };

    case 'saveSucceeded':
      return {
        ...state,
        graphId: action.graph.id,
        name: action.graph.name,
        version: action.graph.version,
        status: action.graph.status,
        dirty: false,
        saving: false,
        saveError: '',
        conflict: false,
      };

    case 'saveFailed':
      return {
        ...state,
        saving: false,
        saveError: action.message,
        conflict: action.conflict,
      };

    default:
      return state;
  }
}

export interface UseGraphEditorResult {
  state: EditorState;
  definition: GraphDefinition;
  validation: { ok: boolean; errors: string[]; warnings: string[] };
  canSave: boolean;
  isEmpty: boolean;
  load: (graph: LoadableGraph) => void;
  reset: (name: string) => void;
  onNodesChange: (changes: NodeChange<EditorNode>[]) => void;
  onEdgesChange: (changes: EdgeChange<EditorEdge>[]) => void;
  onConnect: (connection: Connection) => void;
  addAgent: (agent: { slug: string; name: string }, position?: { x: number; y: number }) => void;
  addHitl: (title: string, position?: { x: number; y: number }) => void;
  updateNode: (id: string, patch: Partial<EditorNodeData>) => void;
  renameNode: (id: string, nextId: string) => void;
  removeNode: (id: string) => void;
  updateEdge: (id: string, when: EditorEdge['data']['when']) => void;
  removeEdge: (id: string) => void;
  select: (selection: EditorSelection) => void;
  setEntry: (id: string) => void;
  setName: (name: string) => void;
  saveStarted: () => void;
  saveSucceeded: (graph: LoadableGraph) => void;
  saveFailed: (message: string, conflict: boolean) => void;
}

export function useGraphEditor(): UseGraphEditorResult {
  const [state, dispatch] = useReducer(reducer, undefined, initialState);

  const definition = useMemo(
    () => editorToDefinition(state.nodes, state.edges, state.entry, state.limits),
    [state.nodes, state.edges, state.entry, state.limits],
  );

  const domainNodeCount = state.nodes.filter((node) => node.data.kind !== 'end').length;

  const validation = useMemo(() => {
    if (domainNodeCount === 0 || !state.entry) {
      return { ok: false, errors: [], warnings: [] };
    }
    try {
      const parsed = parseGraphDefinition(definition);
      return compileGraph(parsed);
    } catch (error) {
      return {
        ok: false,
        errors: [error instanceof Error ? error.message : 'Invalid graph'],
        warnings: [],
      };
    }
  }, [definition, domainNodeCount, state.entry]);

  useEffect(() => {
    if (!state.dirty) return;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [state.dirty]);

  const load = useCallback((graph: LoadableGraph) => dispatch({ type: 'load', graph }), []);
  const reset = useCallback((name: string) => dispatch({ type: 'reset', name }), []);
  const onNodesChange = useCallback(
    (changes: NodeChange<EditorNode>[]) => dispatch({ type: 'nodesChange', changes }),
    [],
  );
  const onEdgesChange = useCallback(
    (changes: EdgeChange<EditorEdge>[]) => dispatch({ type: 'edgesChange', changes }),
    [],
  );
  const onConnect = useCallback(
    (connection: Connection) => dispatch({ type: 'connect', connection }),
    [],
  );
  const addAgent = useCallback(
    (agent: { slug: string; name: string }, position?: { x: number; y: number }) => {
      dispatch({
        type: 'addNode',
        node: createAgentNode(
          agent,
          position ?? nextNodePosition(state.nodes),
          new Set(state.nodes.map((node) => node.id)),
        ),
      });
    },
    [state.nodes],
  );
  const addHitl = useCallback(
    (title: string, position?: { x: number; y: number }) => {
      dispatch({
        type: 'addNode',
        node: createHitlNode(
          title,
          position ?? nextNodePosition(state.nodes),
          new Set(state.nodes.map((node) => node.id)),
        ),
      });
    },
    [state.nodes],
  );
  const updateNode = useCallback(
    (id: string, patch: Partial<EditorNodeData>) => dispatch({ type: 'updateNode', id, patch }),
    [],
  );
  const renameNode = useCallback(
    (id: string, nextId: string) => dispatch({ type: 'renameNode', id, nextId }),
    [],
  );
  const removeNode = useCallback((id: string) => dispatch({ type: 'removeNode', id }), []);
  const updateEdge = useCallback(
    (id: string, when: EditorEdge['data']['when']) => dispatch({ type: 'updateEdge', id, when }),
    [],
  );
  const removeEdge = useCallback((id: string) => dispatch({ type: 'removeEdge', id }), []);
  const select = useCallback(
    (selection: EditorSelection) => dispatch({ type: 'select', selection }),
    [],
  );
  const setEntry = useCallback((id: string) => dispatch({ type: 'setEntry', id }), []);
  const setName = useCallback((name: string) => dispatch({ type: 'setName', name }), []);
  const saveStarted = useCallback(() => dispatch({ type: 'saveStarted' }), []);
  const saveSucceeded = useCallback(
    (graph: LoadableGraph) => dispatch({ type: 'saveSucceeded', graph }),
    [],
  );
  const saveFailed = useCallback(
    (message: string, conflict: boolean) => dispatch({ type: 'saveFailed', message, conflict }),
    [],
  );

  return {
    state,
    definition,
    validation,
    canSave:
      state.dirty &&
      !state.saving &&
      state.name.trim().length > 0 &&
      domainNodeCount > 0 &&
      Boolean(state.entry) &&
      validation.ok,
    isEmpty: domainNodeCount === 0,
    load,
    reset,
    onNodesChange,
    onEdgesChange,
    onConnect,
    addAgent,
    addHitl,
    updateNode,
    renameNode,
    removeNode,
    updateEdge,
    removeEdge,
    select,
    setEntry,
    setName,
    saveStarted,
    saveSucceeded,
    saveFailed,
  };
}
