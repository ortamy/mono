import type { Metadata } from 'next';

import GraphViewer from '@/components/admin/agents/graph/graph-viewer';

/**
 * /admin/graph — визуализация Execution Graph.
 *
 * Живёт в группе `(panel)`, поэтому наследует AdminGate и Developer Mode.
 * В отличие от вкладок `admin-dashboard`, страница не трогает огромный shell:
 * это отдельный экран-просмотрщик графа.
 */

export const metadata: Metadata = {
  title: 'Граф исполнения',
  description: 'Детерминированный граф исполнения агентов mono: узлы, рёбра, ретраи и HITL.',
  robots: { index: false, follow: false, nocache: true },
};

export default function AdminGraphPage() {
  return <GraphViewer />;
}
