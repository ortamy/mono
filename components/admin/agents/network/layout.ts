import type { AgentSummary } from '@/lib/agents/types';
import type { DepartmentGroup, DepartmentId } from '@/lib/agents/departments';

/**
 * Детерминированная раскладка «Agent Network».
 *
 * Схема: Meta-Agent сверху, 7 отделов колонками, агенты — стопкой под
 * заголовком отдела. Координаты считаются без DOM: контент всегда одной ширины
 * и высоты, поэтому `fit()` не зависит от измерения 54 карточек и работает даже
 * в скрытой вкладке (после `active`).
 *
 * Почему не радиальное кольцо: при 54 карточках дуга на реальном радиусе даёт
 * ~44 px на карточку при ширине 104–130 px — карточки наезжают. Колонки дают
 * вертикальный стек без горизонтальных наложений и читаемые длинные названия.
 */

export const NETWORK_PADDING = 32;
export const NETWORK_ROOT_WIDTH = 236;
export const NETWORK_ROOT_HEIGHT = 96;
export const NETWORK_ROOT_GAP = 44;
export const NETWORK_LANE_WIDTH = 232;
export const NETWORK_LANE_GAP = 24;
export const NETWORK_HEADER_HEIGHT = 92;
export const NETWORK_HEADER_GAP = 12;
export const NETWORK_CARD_WIDTH = 220;
export const NETWORK_CARD_HEIGHT = 64;
export const NETWORK_CARD_GAP = 10;
export const NETWORK_LANE_BOTTOM = 18;
export const NETWORK_EMPTY_HEIGHT = 34;

/** Уровень детализации: точка, компактная карточка или карточка с метриками. */
export type NetworkLod = 'dot' | 'compact' | 'full';

export function networkLodFor(scale: number): NetworkLod {
  if (scale < 0.55) return 'dot';
  if (scale <= 0.85) return 'compact';
  return 'full';
}

export interface NetworkRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface NetworkAgentNode {
  agent: AgentSummary;
  rect: NetworkRect;
}

export interface NetworkDepartmentNode {
  id: DepartmentId;
  rect: NetworkRect;
  header: NetworkRect;
  agents: NetworkAgentNode[];
}

export interface NetworkRootNode {
  agent: AgentSummary | null;
  rect: NetworkRect;
}

export interface NetworkConnector {
  departmentId: DepartmentId;
  from: { x: number; y: number };
  to: { x: number; y: number };
}

export interface NetworkLayout {
  width: number;
  height: number;
  root: NetworkRootNode;
  departments: NetworkDepartmentNode[];
  connectors: NetworkConnector[];
}

export interface NetworkLayoutOptions {
  /** Свёрнутые отделы: остаётся только заголовок, агенты не рендерятся. */
  collapsed?: ReadonlySet<DepartmentId>;
}

/**
 * Собрать раскладку. `groups` уже в порядке `DEPARTMENT_ORDER`; пустые известные
 * отделы сохраняются, чтобы колонки не прыгали при фильтрации.
 */
export function buildNetworkLayout(
  groups: readonly DepartmentGroup<AgentSummary>[],
  rootAgent: AgentSummary | null,
  options: NetworkLayoutOptions = {},
): NetworkLayout {
  const columns = Math.max(1, groups.length);
  const width =
    NETWORK_PADDING * 2 +
    columns * NETWORK_LANE_WIDTH +
    Math.max(0, columns - 1) * NETWORK_LANE_GAP;
  const laneTop = NETWORK_PADDING + NETWORK_ROOT_HEIGHT + NETWORK_ROOT_GAP;

  const root: NetworkRootNode = {
    agent: rootAgent,
    rect: {
      x: (width - NETWORK_ROOT_WIDTH) / 2,
      y: NETWORK_PADDING,
      width: NETWORK_ROOT_WIDTH,
      height: NETWORK_ROOT_HEIGHT,
    },
  };

  let bottom = root.rect.y + root.rect.height;
  const departments: NetworkDepartmentNode[] = [];
  const connectors: NetworkConnector[] = [];

  groups.forEach((group, index) => {
    const x = NETWORK_PADDING + index * (NETWORK_LANE_WIDTH + NETWORK_LANE_GAP);
    const collapsed = options.collapsed?.has(group.id) ?? false;

    const laneHeight = collapsed
      ? NETWORK_HEADER_HEIGHT
      : group.agents.length === 0
        ? NETWORK_HEADER_HEIGHT + NETWORK_EMPTY_HEIGHT
        : NETWORK_HEADER_HEIGHT +
          NETWORK_HEADER_GAP +
          group.agents.length * NETWORK_CARD_HEIGHT +
          (group.agents.length - 1) * NETWORK_CARD_GAP +
          NETWORK_LANE_BOTTOM;

    const header: NetworkRect = {
      x,
      y: laneTop,
      width: NETWORK_LANE_WIDTH,
      height: NETWORK_HEADER_HEIGHT,
    };

    const agents: NetworkAgentNode[] = group.agents.map((agent, agentIndex) => ({
      agent,
      rect: {
        x: x + (NETWORK_LANE_WIDTH - NETWORK_CARD_WIDTH) / 2,
        y: header.y + NETWORK_HEADER_HEIGHT + NETWORK_HEADER_GAP + agentIndex * (NETWORK_CARD_HEIGHT + NETWORK_CARD_GAP),
        width: NETWORK_CARD_WIDTH,
        height: NETWORK_CARD_HEIGHT,
      },
    }));

    departments.push({
      id: group.id,
      rect: { x, y: laneTop, width: NETWORK_LANE_WIDTH, height: laneHeight },
      header,
      agents,
    });

    connectors.push({
      departmentId: group.id,
      from: { x: root.rect.x + root.rect.width / 2, y: root.rect.y + root.rect.height },
      to: { x: header.x + header.width / 2, y: header.y },
    });

    bottom = Math.max(bottom, laneTop + laneHeight);
  });

  return { width, height: bottom + NETWORK_PADDING, root, departments, connectors };
}

/** Кривая от Meta к заголовку отдела: одна, не 54 ребра. */
export function connectorPath(connector: NetworkConnector): string {
  const { from, to } = connector;
  const controlY = from.y + (to.y - from.y) * 0.55;
  return `M ${from.x} ${from.y} C ${from.x} ${controlY}, ${to.x} ${controlY}, ${to.x} ${to.y}`;
}
