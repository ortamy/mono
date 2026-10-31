/**
 * Данные enterprise-кабинета: Control Plane, агенты и проекты.
 *
 * Модуль изоморфный и чистый: только типы и константы, никаких `window` и
 * `fetch`. Он описывает состояние, которое клиент увидит, когда его агенты
 * реально подключены к кабинету; пока подключения нет, панели показывают эти
 * значения с честной плашкой «демо-данные» (`enterprise.mockNote` в словаре).
 *
 * Почему данные лежат отдельно от словаря: цифры (нагрузка, минуты ожидания,
 * суммы ретейнера) не переводятся, а прозе в словаре нужны стабильные ключи.
 * Так русская и английская версии не разъедутся по числам — общий источник
 * один. Имена агентов — продуктовые (`Meta-Orchestrator`, `Sales Closer`),
 * поэтому тоже здесь; в словаре только локализованные роли.
 */

/** Статус агента в консоли. `waiting` — агент упёрся в HITL-гейт. */
export type EnterpriseAgentStatus = 'active' | 'idle' | 'waiting';

/** Агенты, которых enterprise-клиент видит в своём кабинете. */
export type EnterpriseAgentSlug =
  | 'meta-orchestrator'
  | 'intake-router'
  | 'sales-closer'
  | 'support-concierge'
  | 'link-keeper'
  | 'seo-scout';

export interface EnterpriseAgent {
  slug: EnterpriseAgentSlug;
  /** Продуктовое имя: не переводится. */
  name: string;
  status: EnterpriseAgentStatus;
  loadPct: number;
  tasksToday: number;
  successPct: number;
  /** Время последнего запуска, уже как подпись: кабинет не парсит TZ. */
  lastRun: string;
}

export const ENTERPRISE_AGENTS: readonly EnterpriseAgent[] = [
  {
    slug: 'meta-orchestrator',
    name: 'Meta-Orchestrator',
    status: 'active',
    loadPct: 64,
    tasksToday: 128,
    successPct: 99.4,
    lastRun: '04:52:18',
  },
  {
    slug: 'intake-router',
    name: 'Intake Router',
    status: 'active',
    loadPct: 41,
    tasksToday: 86,
    successPct: 98.9,
    lastRun: '04:52:04',
  },
  {
    slug: 'sales-closer',
    name: 'Sales Closer',
    status: 'waiting',
    loadPct: 22,
    tasksToday: 31,
    successPct: 96.7,
    lastRun: '04:49:51',
  },
  {
    slug: 'support-concierge',
    name: 'Support Concierge',
    status: 'active',
    loadPct: 57,
    tasksToday: 214,
    successPct: 99.1,
    lastRun: '04:52:11',
  },
  {
    slug: 'link-keeper',
    name: 'Link Keeper',
    status: 'idle',
    loadPct: 8,
    tasksToday: 12,
    successPct: 100,
    lastRun: '03:40:09',
  },
  {
    slug: 'seo-scout',
    name: 'SEO Scout',
    status: 'idle',
    loadPct: 5,
    tasksToday: 4,
    successPct: 100,
    lastRun: '02:15:47',
  },
];

/** Агент по слагу: словарь хранит роли по слагу, компоненты — имена. */
export function enterpriseAgent(slug: EnterpriseAgentSlug): EnterpriseAgent {
  const found = ENTERPRISE_AGENTS.find((agent) => agent.slug === slug);
  // Набор слагов — закрытый union, поэтому промах возможен только при
  // рассинхроне данных и словаря. Падать всему кабинету из-за подписи нельзя.
  return (
    found ?? {
      slug,
      name: slug,
      status: 'idle',
      loadPct: 0,
      tasksToday: 0,
      successPct: 0,
      lastRun: '—',
    }
  );
}

/** Сколько агентов сейчас работают: верхняя метрика обзора и консоли. */
export const ENTERPRISE_ACTIVE_AGENTS = ENTERPRISE_AGENTS.filter(
  (agent) => agent.status === 'active',
).length;

/** Состояние ядра (Meta-Orchestrator): верхний левый блок Control Plane. */
export const ENTERPRISE_KERNEL = {
  version: 'kernel 2.4.1',
  loadPct: 64,
  queue: 3,
  uptimePct: 99.98,
  p95Ms: 240,
  tasksToday: 475,
} as const;

/** Ресурсы и бюджет: верхний правый блок Control Plane. */
export const ENTERPRISE_RESOURCES = {
  cpuPct: 38,
  memoryPct: 52,
  tokensToday: 1_240_000,
  tokenBudget: 4_000_000,
  regions: 2,
} as const;

/** Политики, которые клиент видит в блоке Policy. Значения — не текст, а данные. */
export type EnterprisePolicyId = 'confidence' | 'writes' | 'pii' | 'budget';

export interface EnterprisePolicy {
  id: EnterprisePolicyId;
  value: string;
  enforced: boolean;
}

export const ENTERPRISE_POLICIES: readonly EnterprisePolicy[] = [
  { id: 'confidence', value: '0.82', enforced: true },
  { id: 'writes', value: 'approval', enforced: true },
  { id: 'pii', value: 'redacted', enforced: true },
  { id: 'budget', value: '$25,000', enforced: true },
];

/** Заявки на одобрение для HITL-гейта. Проза по ключу — в словаре. */
export type EnterpriseApprovalId = 'apr-2041' | 'apr-2042' | 'apr-2043';

export type EnterpriseRisk = 'low' | 'medium' | 'high';

export interface EnterpriseApproval {
  id: EnterpriseApprovalId;
  agentSlug: EnterpriseAgentSlug;
  risk: EnterpriseRisk;
  /** Сколько минут заявка ждёт человека: срок — факт, а не перевод. */
  waitedMin: number;
}

export const ENTERPRISE_APPROVALS: readonly EnterpriseApproval[] = [
  { id: 'apr-2041', agentSlug: 'sales-closer', risk: 'high', waitedMin: 14 },
  { id: 'apr-2042', agentSlug: 'support-concierge', risk: 'medium', waitedMin: 6 },
  { id: 'apr-2043', agentSlug: 'intake-router', risk: 'low', waitedMin: 2 },
];

/** Строка терминала: время, уровень и уже готовый текст лога. */
export interface EnterpriseTerminalLine {
  at: string;
  level: 'info' | 'ok' | 'warn';
  text: string;
}

/**
 * Логи терминала «их» агентов.
 *
 * Домен клиента подставляется в tenant, поэтому консоль читается как журнал
 * его собственного контура, а не как демо чужой компании. Текст логов —
 * машинный (английский): это вывод команды, а не интерфейсная подпись.
 * В пустом домене остаётся техническое имя тенанта, а не пустая строка.
 */
export function enterpriseTerminalLines(domain: string): EnterpriseTerminalLine[] {
  const tenant = domain.trim() || 'tenant.local';

  return [
    { at: '04:50:07', level: 'ok', text: `agent=client-sales tenant=${tenant} task=lead.qualify score=0.86 → ok` },
    { at: '04:50:31', level: 'info', text: 'agent=client-reception task=guest.chat channels=web,phone' },
    { at: '04:50:58', level: 'ok', text: `policy.check tenant=${tenant} budget=ok pii=redacted` },
    { at: '04:51:20', level: 'warn', text: 'hitl.gate approval=apr-2041 status=pending risk=high' },
    { at: '04:51:44', level: 'ok', text: `agent=client-reception tenant=${tenant} task=booking.create → ok 412ms` },
    { at: '04:51:57', level: 'info', text: 'kernel.dispatch agent=client-reception queue=3 priority=routine' },
    { at: '04:52:11', level: 'ok', text: `agent=client-insights tenant=${tenant} task=report.weekly → ok 1.8s` },
    { at: '04:52:18', level: 'ok', text: 'kernel.tick uptime=99.98% p95=240ms' },
  ];
}

/** Проект и ретейнер обычного enterprise-клиента. Проза — по id в словаре. */
export type EnterpriseProjectId = 'control-plane' | 'data-layer' | 'retainer-ops';

export type EnterpriseProjectPhase = 'discovery' | 'build' | 'live';

export interface EnterpriseProject {
  id: EnterpriseProjectId;
  phase: EnterpriseProjectPhase;
  progressPct: number;
  /** Ежемесячный ретейнер, USD: цифра, а не локализованная строка. */
  retainerUsd: number;
  /** Через сколько дней ближайшая веха. 0 — веха уже пройдена. */
  milestoneInDays: number;
}

export const ENTERPRISE_PROJECTS: readonly EnterpriseProject[] = [
  {
    id: 'control-plane',
    phase: 'build',
    progressPct: 72,
    retainerUsd: 12000,
    milestoneInDays: 6,
  },
  {
    id: 'data-layer',
    phase: 'discovery',
    progressPct: 24,
    retainerUsd: 8000,
    milestoneInDays: 19,
  },
  {
    id: 'retainer-ops',
    phase: 'live',
    progressPct: 100,
    retainerUsd: 6000,
    milestoneInDays: 0,
  },
];

/** Сводные цифры enterprise-обзора. */
export const ENTERPRISE_OVERVIEW = {
  tasksToday: ENTERPRISE_KERNEL.tasksToday,
  approvalsPending: ENTERPRISE_APPROVALS.length,
  agentsActive: ENTERPRISE_ACTIVE_AGENTS,
  agentsTotal: ENTERPRISE_AGENTS.length,
  automationsRun: 12_840,
  hoursSaved: 214,
  uptimePct: ENTERPRISE_KERNEL.uptimePct,
  p95Ms: ENTERPRISE_KERNEL.p95Ms,
} as const;
