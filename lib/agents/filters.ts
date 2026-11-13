import { isStubAgent, type AgentSummary } from './types';

/**
 * Фильтры каталога агентов в админке.
 *
 * Поиск и обе оси дополнительных фильтров вынесены из панели чистыми
 * функциями: их проверяет `tests/agents-filter.test.mts`, а `agents-panel.tsx`
 * остаётся про разметку, состояние и запуск. Иначе правила «что считается
 * активным» и «что считается триггером Daily» пришлось бы вычитывать из JSX,
 * где их не видно ни тесту, ни ревьюеру.
 *
 * Все функции терпимы к пустому и «грязному» входу: поиск обрезает пробелы,
 * `frequency` из базы сравнивается без учёта регистра. `As needed` — это
 * человекочитаемая строка из сида, а не enum, поэтому варианты написания
 * (`As needed` / `as-needed`) считаются одним триггером.
 */

/**
 * Статус в панели объединяет две оси, которые в модели живут раздельно:
 * жизненный цикл роли (`isStubAgent`) и её занятость (`AgentStatus`).
 *
 *   • active      — рантайм есть: роль не заглушка;
 *   • development — заглушка из `STUB_AGENT_SLUGS`, кнопка запуска закрыта;
 *   • free        — агент не выполняется прямо сейчас;
 *   • busy        — прогон в полёте (`status === 'running'`).
 *
 * `active` и `free` поэтому пересекаются: это правда о разных осях, а не
 * ошибка. Группа складывается по OR, и выбор обеих опций не сужает список.
 */
export const AGENT_STATUS_FILTERS = ['active', 'development', 'free', 'busy'] as const;
export type AgentStatusFilter = (typeof AGENT_STATUS_FILTERS)[number];

/**
 * Триггер запуска. Пара значений намеренно узкая: в панели нужны только
 * ежедневные роли и роли «как потребуется», остальные частоты (`Weekly`,
 * `After deploy`, `Nightly`) остаются видны в карточке, но не дробят фильтр.
 */
export const AGENT_TRIGGER_FILTERS = ['daily', 'as-needed'] as const;
export type AgentTriggerFilter = (typeof AGENT_TRIGGER_FILTERS)[number];

type SearchableAgent = Pick<AgentSummary, 'name' | 'slug' | 'description'>;
type StatusAgent = Pick<AgentSummary, 'slug' | 'status'>;
type FrequencyAgent = Pick<AgentSummary, 'frequency'>;

/** Поиск по названию, слагу и описанию — регистронезависимо, в реальном времени. */
export function matchesAgentSearch(agent: SearchableAgent, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  return (
    agent.name.toLowerCase().includes(needle) ||
    agent.slug.toLowerCase().includes(needle) ||
    agent.description.toLowerCase().includes(needle)
  );
}

/** Совпадает ли агент с одним выбранным статусом. */
export function matchesAgentStatus(agent: StatusAgent, status: AgentStatusFilter): boolean {
  switch (status) {
    case 'active':
      return !isStubAgent(agent.slug);
    case 'development':
      return isStubAgent(agent.slug);
    case 'free':
      return agent.status !== 'running';
    case 'busy':
      return agent.status === 'running';
    default:
      return false;
  }
}

/** Совпадает ли частота агента с одним выбранным триггером. */
export function matchesAgentTrigger(agent: FrequencyAgent, trigger: AgentTriggerFilter): boolean {
  const frequency = agent.frequency.trim().toLowerCase();
  if (trigger === 'daily') return frequency === 'daily';
  return frequency === 'as needed' || frequency === 'as-needed';
}
