import type { AgentPriority } from '@/lib/agents/types';

/**
 * Цвет точки важности: critical — красный, routine — янтарный, on-demand — серый.
 *
 * Точку рисуют две поверхности: карточка агента в сетке и «паспорт агента».
 * Поэтому карта живёт отдельным модулем, а не константой в `agents-panel.tsx`:
 * две копии разъехались бы после первой смены семантических токенов.
 */
export const PRIORITY_DOT: Record<AgentPriority, string> = {
  critical: 'bg-agentos-down',
  routine: 'bg-agentos-warn',
  'on-demand': 'bg-agentos-faint',
};
