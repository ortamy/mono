import type { GraphDefinition } from './schema';

/**
 * Канонический демо-граф Execution Graph: Скан → Анализ → HITL → Применение.
 *
 * Первый `GET /api/admin/graph/graphs` на пустой базе создаёт его, чтобы в
 * админке сразу было что нарисовать и запустить. Роли — реальные из каталога;
 * ветвление на решении HITL (`approve` → apply, `reject` → end) — детерминированный
 * пример условного ребра: переход зависит от решения человека, а не от модели.
 */
export const DEMO_GRAPH_NAME = 'Демо: Скан → Анализ → HITL';

export const DEMO_GRAPH_DEFINITION: GraphDefinition = {
  entry: 'scan',
  nodes: [
    {
      id: 'scan',
      kind: 'agent',
      agent: 'seo-auditor',
      task: 'Просканируй мета-теги и заголовки сайта и перечисли найденные проблемы.',
    },
    {
      id: 'analyze',
      kind: 'agent',
      agent: 'cto-architect',
      task: 'Проанализируй результат сканирования из контекста и приоритизируй проблемы.',
    },
    {
      id: 'approve',
      kind: 'hitl',
      title: 'Одобрить план исправлений',
      options: ['approve', 'reject'],
    },
    {
      id: 'apply',
      kind: 'agent',
      agent: 'cro-optimizer',
      task: 'Предложи конкретные исправления по приоритету из предыдущего анализа.',
    },
  ],
  edges: [
    { from: 'scan', to: 'analyze' },
    { from: 'analyze', to: 'approve' },
    { from: 'approve', to: 'apply', when: { path: 'approve', op: 'eq', value: 'approve' } },
    { from: 'approve', to: 'end', when: { path: 'approve', op: 'eq', value: 'reject' } },
    { from: 'apply', to: 'end' },
  ],
  limits: { maxSteps: 20, maxNodeVisits: 4 },
};
