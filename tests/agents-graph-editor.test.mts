// P1: чистый адаптер редактора — раскладка, виртуальный end, сериализация
// строгой схемы и разбор значений условий. React Flow и DOM не нужны.
import {
  createAgentNode,
  createEdgeId,
  createHitlNode,
  editorToDefinition,
  formatWhenValue,
  graphToEditor,
  isReservedNodeId,
  isValidNodeId,
  parseWhenValue,
  uniqueNodeId,
  whenLabel,
  type EditorEdge,
  type EditorNode,
} from '../lib/agents/graph/editor.ts';
import { compileGraph } from '../lib/agents/graph/compile.ts';
import { DEFAULT_LIMITS, type GraphDefinition } from '../lib/agents/graph/schema.ts';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

try {
  const definition: GraphDefinition = {
    entry: 'scan',
    nodes: [
      { id: 'scan', kind: 'agent', agent: 'seo-auditor', task: 'Scan', position: { x: 10, y: 20 } },
      { id: 'approve', kind: 'hitl', title: 'Approve', options: ['approve', 'reject'] },
    ],
    edges: [
      { from: 'scan', to: 'approve' },
      { from: 'approve', to: 'end', when: { path: 'approve', op: 'eq', value: 'approve' } },
    ],
    limits: { maxSteps: 20, maxNodeVisits: 4 },
  };

  const converted = graphToEditor(definition);
  check('graphToEditor keeps saved position', converted.nodes[0].position.x === 10 && converted.nodes[0].position.y === 20);
  check('graphToEditor adds the virtual end node', converted.nodes.some((node) => node.id === 'end'));
  check('graphToEditor keeps the entry', converted.entry === 'scan');
  check('graphToEditor keeps limits', converted.limits.maxSteps === 20 && converted.limits.maxNodeVisits === 4);
  check('graphToEditor maps conditional edges', converted.edges[1].data.when?.value === 'approve');

  const legacy = graphToEditor({
    entry: 'a',
    nodes: [
      { id: 'a', kind: 'agent', agent: 'x' },
      { id: 'b', kind: 'agent', agent: 'y' },
    ],
    edges: [{ from: 'a', to: 'b' }],
    limits: { ...DEFAULT_LIMITS },
  });
  check(
    'legacy graphs get a deterministic BFS layout',
    legacy.nodes.find((node) => node.id === 'a')?.position.x === 0 &&
      legacy.nodes.find((node) => node.id === 'b')?.position.x === 280,
  );

  const nodes: EditorNode[] = [
    {
      id: 'scan',
      type: 'agent',
      position: { x: 1, y: 2 },
      data: { kind: 'agent', agent: 'seo-auditor', task: 'Scan', label: 'Scan' },
    },
    {
      id: 'approve',
      type: 'hitl',
      position: { x: 4, y: 5 },
      data: { kind: 'hitl', title: 'Approve', options: ['approve'], label: 'Approve' },
    },
    {
      id: 'end',
      type: 'end',
      position: { x: 8, y: 9 },
      data: { kind: 'end', label: 'end' },
    },
  ];
  const edges: EditorEdge[] = [
    { id: 'e1', source: 'scan', target: 'approve', data: {} },
    {
      id: 'e2',
      source: 'approve',
      target: 'end',
      data: { when: { path: 'approve', op: 'eq', value: 'approve' } },
    },
    { id: 'e3', source: 'scan', target: 'missing', data: {} },
  ];

  const serialized = editorToDefinition(nodes, edges, 'scan', { ...DEFAULT_LIMITS });
  check('editorToDefinition drops the virtual end node', !serialized.nodes.some((node) => node.id === 'end'));
  check('editorToDefinition keeps the end edge', serialized.edges.some((edge) => edge.to === 'end'));
  check('editorToDefinition drops dangling edges', !serialized.edges.some((edge) => edge.to === 'missing'));
  check('editorToDefinition keeps condition and position', Boolean(serialized.edges[1].when) && serialized.nodes[0].position?.x === 1);
  check('editorToDefinition compiles', compileGraph(serialized).ok);

  const runtimeNode = {
    ...nodes[0],
    measured: { width: 220 },
    selected: true,
    data: { ...nodes[0].data, isEntry: true },
  } as unknown as EditorNode;
  const strict = editorToDefinition([runtimeNode], [], 'scan', { ...DEFAULT_LIMITS });
  const keys = Object.keys(strict.nodes[0] as unknown as Record<string, unknown>);
  check(
    'serialization drops React Flow runtime fields',
    !keys.includes('measured') && !keys.includes('selected') && !keys.includes('isEntry'),
    keys.join(','),
  );

  check('uniqueNodeId appends a suffix', uniqueNodeId('seo-auditor', new Set(['seo-auditor'])) === 'seo-auditor-2');
  check('uniqueNodeId never produces end', uniqueNodeId('end', new Set()) === 'end-2');
  check('uniqueNodeId never produces input', uniqueNodeId('input', new Set()) === 'input-2');
  check('reserved ids are rejected', isReservedNodeId('input') && isReservedNodeId('__graph') && isReservedNodeId('end'));
  check('node id syntax is checked', isValidNodeId('scan_1') && !isValidNodeId('скан') && !isValidNodeId('a b'));

  const agentNode = createAgentNode({ slug: 'cro-optimizer', name: 'CRO' }, { x: 0, y: 0 }, new Set());
  check('createAgentNode uses the slug as id', agentNode.id === 'cro-optimizer' && agentNode.data.agent === 'cro-optimizer');
  const hitlNode = createHitlNode('Approve', { x: 0, y: 0 }, new Set(['approval']));
  check('createHitlNode avoids id collisions', hitlNode.id === 'approval-2' && hitlNode.data.kind === 'hitl');

  check('parseWhenValue keeps a plain string', parseWhenValue('error') === 'error');
  check('parseWhenValue parses a number', parseWhenValue('42') === 42);
  check('parseWhenValue parses booleans', parseWhenValue('true') === true);
  check('parseWhenValue keeps a quoted numeric string', parseWhenValue('"42"') === '42');
  check('parseWhenValue parses JSON', JSON.stringify(parseWhenValue('{"a":1}')) === '{"a":1}');
  check('formatWhenValue renders objects', formatWhenValue({ a: 1 }) === '{"a":1}' && formatWhenValue('x') === 'x');
  check('whenLabel renders operator and value', whenLabel({ path: 'status', op: 'eq', value: 'error' }) === 'status eq error');
  check('whenLabel omits the value for exists', whenLabel({ path: 'status', op: 'exists' }) === 'status exists');

  const firstEdge = createEdgeId('a', 'b');
  const secondEdge = createEdgeId('a', 'b');
  check('parallel edges get unique ids', firstEdge !== secondEdge);
} catch (error) {
  console.error(error);
  fail++;
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
