import { createElement } from 'react';
import {
  Briefcase,
  Code2,
  Layers,
  Megaphone,
  ShieldCheck,
  TrendingUp,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react';

import type { DepartmentId } from '@/lib/agents/departments';

/**
 * Иконка отдела. Одна на `DepartmentId`, без семи новых цветов: отдел читается
 * по позиции и подписи, а цвет остаётся за статусом (up/warn/down).
 */
export const DEPARTMENT_ICONS: Record<DepartmentId, LucideIcon> = {
  strategy: Briefcase,
  growth: TrendingUp,
  content: Megaphone,
  sales: Users,
  engineering: Code2,
  security: ShieldCheck,
  finance: Wallet,
  other: Layers,
};

/**
 * Глиф отдела для JSX. `createElement` с элементом константной карты — тот же
 * приём, что в `agent-icon.ts`: динамический `const Icon = …` в рендере правило
 * `react-hooks/static-components` считает созданием компонента.
 */
export function DepartmentGlyph({
  id,
  size = 13,
  strokeWidth = 1.7,
  className,
}: {
  id: DepartmentId;
  size?: number;
  strokeWidth?: number;
  className?: string;
}) {
  return createElement(DEPARTMENT_ICONS[id], {
    size,
    strokeWidth,
    className,
    'aria-hidden': true,
  });
}
