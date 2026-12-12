import type { AgentPriority, AgentStatus } from './types';

/**
 * Отделы графа «Agent Network».
 *
 * Зачем отдельная карта, а не колонка в `public.agents`. Ростер заводится
 * сидом и миграциями, а не админом; `category` — это граница тенанта
 * (`internal`/`client`), а не оргструктура. Поэтому отдел живёт изоморфной
 * картой рядом с кодом, как `order.ts` и `tech-stack.ts`: её читают клиентский
 * граф и тест на дрейф, а миграция для этого не нужна.
 *
 * Незнакомый слаг не теряется: `departmentFor` возвращает `other`, пока роль
 * не вписали в карту. Так новая миграция не исчезает из графа молча.
 */
export const DEPARTMENT_IDS = [
  'strategy',
  'growth',
  'content',
  'sales',
  'engineering',
  'security',
  'finance',
] as const;

export type DepartmentId = (typeof DEPARTMENT_IDS)[number] | 'other';

/** Порядок колонок: от стратегии к деньгам, `other` — последним. */
export const DEPARTMENT_ORDER: readonly DepartmentId[] = [...DEPARTMENT_IDS, 'other'];

/**
 * Слаг → отдел. Покрывает всех worker-агентов из `SEED_AGENTS` и миграций
 * (включая анонсы `growth-advisor`, `legal-doc-analyzer`,
 * `omnichannel-support`, `outbound-sales-hunter`).
 *
 * `meta-agent` здесь нет намеренно: это корень графа (`agentType ===
 * 'orchestrator'`), а не отдел.
 */
export const AGENT_DEPARTMENTS: Record<string, DepartmentId> = {
  /* Стратегия и память */
  'ceo-strategist': 'strategy',
  operator: 'strategy',
  'night-shift': 'strategy',
  'knowledge-keeper': 'strategy',
  'customer-insights': 'strategy',
  'pet-project-validator': 'strategy',
  'value-translator': 'strategy',

  /* Рост и лиды */
  'seo-auditor': 'growth',
  'competitor-scout': 'growth',
  'cro-optimizer': 'growth',
  'revenue-scout': 'growth',
  'email-hunter': 'growth',
  'outreach-hunter': 'growth',
  'outreach-copywriter': 'growth',
  crawler: 'growth',
  'growth-advisor': 'growth',
  'client-aeo-auditor': 'growth',

  /* Контент и бренд */
  'marketing-strategist': 'content',
  'linkedin-scribe': 'content',
  'content-scheduler': 'content',
  'case-study-writer': 'content',
  'video-creator': 'content',
  'video-scripter': 'content',
  'visual-prompt-smith': 'content',

  /* Клиенты и продажи */
  'sales-closer': 'sales',
  'onboarding-specialist': 'sales',
  'client-onboarder': 'sales',
  'support-concierge': 'sales',
  'client-reception': 'sales',
  'client-sales': 'sales',
  'client-insights': 'sales',
  'client-hr-hunter': 'sales',
  'client-concierge': 'sales',
  'omnichannel-support': 'sales',
  'outbound-sales-hunter': 'sales',

  /* Продукт и инженерия */
  'cto-architect': 'engineering',
  'link-keeper': 'engineering',
  'ui-auditor': 'engineering',
  'ux-architect': 'engineering',
  'product-manager': 'engineering',
  'lead-developer': 'engineering',
  'prompt-architect': 'engineering',
  'ax-designer': 'engineering',

  /* Безопасность и риск */
  'legal-compliance': 'security',
  'qa-inspector': 'security',
  'security-auditor': 'security',
  'migration-guardian': 'security',
  'system-doctor': 'security',
  'eval-agent': 'security',
  'legal-doc-analyzer': 'security',

  /* Финансы и аналитика */
  'finance-controller': 'finance',
  'invoice-collector': 'finance',
  'token-optimizer': 'finance',
  'ai-financial-analyst': 'finance',
  'revenue-guardian': 'finance',
};

/** Отдел по слагу; неизвестная роль честно попадает в `other`. */
export function departmentFor(slug: string): DepartmentId {
  return AGENT_DEPARTMENTS[slug] ?? 'other';
}

export interface DepartmentGroup<T> {
  id: DepartmentId;
  agents: T[];
}

/**
 * Разложить агентов по отделам, сохраняя порядок внутри отдела.
 *
 * Возвращает все 7 известных отделов даже пустыми: колонки не должны прыгать
 * при фильтрации. `other` появляется только если в нём действительно есть
 * агенты — пустая колонка «Прочее» на экране была бы шумом.
 */
export function groupAgentsByDepartment<T extends { slug: string }>(
  agents: readonly T[],
): DepartmentGroup<T>[] {
  const buckets = new Map<DepartmentId, T[]>();
  for (const id of DEPARTMENT_ORDER) buckets.set(id, []);

  for (const agent of agents) {
    const id = departmentFor(agent.slug);
    const bucket = buckets.get(id);
    if (bucket) bucket.push(agent);
  }

  return DEPARTMENT_ORDER.map((id) => ({ id, agents: buckets.get(id) ?? [] })).filter(
    (group) => group.id !== 'other' || group.agents.length > 0,
  );
}

/**
 * Минимальная форма агента для фактов отдела.
 *
 * Именно `Pick`-совместимая форма, а не `AgentSummary`: тесту не нужно
 * собирать весь summary, а графу достаточно полей, которые он показывает.
 */
export interface DepartmentFactAgent {
  id: string;
  priority: AgentPriority;
  status: AgentStatus;
  lastRunAt: string | null;
  runsCount: number;
  valueCount: number;
  recentRuns: readonly { status: string }[];
}

/** Честные факты отдела: без composite health score и выдуманных процентов. */
export interface DepartmentFacts {
  total: number;
  critical: number;
  running: number;
  /** У скольких агентов последний запуск завершился ошибкой. */
  failed: number;
  /** Сколько агентов ещё не запускались: ни task-run, ни отчёта из карточки. */
  noRuns: number;
}

export function departmentFacts(
  agents: readonly DepartmentFactAgent[],
  runningId: string | null = null,
): DepartmentFacts {
  let critical = 0;
  let running = 0;
  let failed = 0;
  let noRuns = 0;

  for (const agent of agents) {
    if (agent.priority === 'critical') critical += 1;
    if (agent.status === 'running' || agent.id === runningId) running += 1;
    if (agent.recentRuns[0]?.status === 'failed') failed += 1;
    if (!agent.lastRunAt && agent.runsCount === 0 && agent.valueCount === 0) noRuns += 1;
  }

  return { total: agents.length, critical, running, failed, noRuns };
}
