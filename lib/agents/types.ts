import { z } from 'zod';

/**
 * Доменные типы задач и агентов админки.
 *
 * Одна задача — это «что запускать», один запуск — «что получилось».
 * Агент — исполнитель: он не хранит логику, логика в обработчике типа задачи.
 */

export const TASK_TYPES = [
  'content-draft',
  'seo-audit',
  'link-check',
  'competitor-research',
  'education-sync',
  'manual',
] as const;
export type TaskType = (typeof TASK_TYPES)[number];

export const TASK_SCHEDULES = ['manual', 'nightly', 'weekly'] as const;
export type TaskSchedule = (typeof TASK_SCHEDULES)[number];

export const RUN_STATUSES = ['queued', 'running', 'success', 'failed', 'timeout'] as const;
export type RunStatus = (typeof RUN_STATUSES)[number];

export type AgentStatus = 'idle' | 'running';

/**
 * Важность агента для «совета директоров»:
 *   • critical  — без него система теряет деньги или безопасность;
 *   • routine   — плановая работа, можно отложить;
 *   • on-demand — запускается по запросу, когда появилась задача.
 */
export const AGENT_PRIORITIES = ['critical', 'routine', 'on-demand'] as const;
export type AgentPriority = (typeof AGENT_PRIORITIES)[number];

export const DEFAULT_AGENT_PRIORITY: AgentPriority = 'routine';
export const DEFAULT_AGENT_FREQUENCY = 'As needed';

export interface Agent {
  id: string;
  slug: string;
  name: string;
  description: string;
  status: AgentStatus;
  /** Насколько агент важен для ежедневной работы совета. */
  priority: AgentPriority;
  /** Рекомендуемая частота запуска: 'Daily', 'Weekly', 'After deploy'… */
  frequency: string;
  createdAt: string;
}

export function isAgentPriority(value: unknown): value is AgentPriority {
  return typeof value === 'string' && (AGENT_PRIORITIES as readonly string[]).includes(value);
}

export interface Task {
  id: string;
  name: string;
  agentId: string;
  /** Заполняется join-ом для списка; в БД отдельной колонки нет. */
  agentName?: string;
  agentSlug?: string;
  type: TaskType;
  schedule: TaskSchedule;
  enabled: boolean;
  config: Record<string, unknown>;
  lastRunId: string | null;
  nextRunAt: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface TaskRun {
  id: string;
  taskId: string;
  agentId: string;
  taskName?: string;
  agentName?: string;
  status: RunStatus;
  triggeredBy: 'manual' | 'schedule';
  startedAt: string;
  finishedAt: string | null;
  summary: string;
  resultMd: string;
  error: string | null;
  createdAt: string;
}

/**
 * Отчёт, сгенерированный моделью прямо из карточки агента.
 *
 * Отдельно от `TaskRun`: задача — это расписание и обработчик, а здесь агент
 * отвечает как executive-роль. `valueGenerated` — успешный непустой отчёт:
 * именно из него считается «ценность» в карточке.
 */
export interface AgentRun {
  id: string;
  agentId: string;
  status: 'running' | 'success' | 'failed' | 'timeout';
  outputText: string;
  valueGenerated: boolean;
  error: string | null;
  createdAt: string;
}

export interface AgentSummary extends Agent {
  tasksCount: number;
  runsCount: number;
  successCount: number;
  lastRunAt: string | null;
  recentRuns: TaskRun[];
  /** Сколько отчётов агент сгенерировал из карточки (value_generated = true). */
  valueCount: number;
}

export interface CreateTaskInput {
  name: string;
  agentId: string;
  type: TaskType;
  schedule: TaskSchedule;
  enabled: boolean;
  config: Record<string, unknown>;
  createdBy?: string;
}

export interface UpdateTaskInput {
  name?: string;
  agentId?: string;
  type?: TaskType;
  schedule?: TaskSchedule;
  enabled?: boolean;
  config?: Record<string, unknown>;
  lastRunId?: string | null;
  nextRunAt?: string | null;
}

/* -------------------------------------------------------------------------- */
/* Схемы конфигурации по типу задачи                                          */
/* -------------------------------------------------------------------------- */

export const contentDraftConfigSchema = z.object({
  topic: z.string().trim().min(3).max(200),
  audience: z.string().trim().min(2).max(120).default('бизнесы Тбилиси'),
  count: z.number().int().min(1).max(5).default(1),
  tone: z.string().trim().max(80).optional(),
});

export const seoAuditConfigSchema = z.object({
  paths: z.array(z.string().trim().min(1)).max(60).optional(),
});

export const linkCheckConfigSchema = z.object({
  scope: z.array(z.enum(['app', 'components'])).max(2).optional(),
});

export const competitorResearchConfigSchema = z.object({
  urls: z.array(z.string().trim().max(500)).max(10).default([]),
  notes: z.string().trim().max(4000).default(''),
});

export const manualConfigSchema = z.object({
  instruction: z.string().trim().min(3).max(1000),
});

/** Отчёт об актуальности раздела «Обучение»: порог проверки в днях. */
export const educationSyncConfigSchema = z.object({
  maxAgeDays: z.number().int().min(30).max(365).default(90),
});

export const TASK_CONFIG_SCHEMAS = {
  'content-draft': contentDraftConfigSchema,
  'seo-audit': seoAuditConfigSchema,
  'link-check': linkCheckConfigSchema,
  'competitor-research': competitorResearchConfigSchema,
  'education-sync': educationSyncConfigSchema,
  manual: manualConfigSchema,
} as const;

export type TaskConfigMap = {
  'content-draft': z.infer<typeof contentDraftConfigSchema>;
  'seo-audit': z.infer<typeof seoAuditConfigSchema>;
  'link-check': z.infer<typeof linkCheckConfigSchema>;
  'competitor-research': z.infer<typeof competitorResearchConfigSchema>;
  'education-sync': z.infer<typeof educationSyncConfigSchema>;
  manual: z.infer<typeof manualConfigSchema>;
};

/** Проверка и нормализация config: возвращает безопасный объект или бросает. */
export function parseTaskConfig(type: TaskType, config: unknown): Record<string, unknown> {
  const schema = TASK_CONFIG_SCHEMAS[type];
  return schema.parse(config ?? {}) as Record<string, unknown>;
}

export const createTaskSchema = z.object({
  name: z.string().trim().min(3).max(120),
  agentId: z.string().uuid(),
  type: z.enum(TASK_TYPES),
  schedule: z.enum(TASK_SCHEDULES).default('manual'),
  enabled: z.boolean().default(true),
  config: z.record(z.string(), z.unknown()).default({}),
});

export const updateTaskSchema = z
  .object({
    name: z.string().trim().min(3).max(120).optional(),
    agentId: z.string().uuid().optional(),
    type: z.enum(TASK_TYPES).optional(),
    schedule: z.enum(TASK_SCHEDULES).optional(),
    enabled: z.boolean().optional(),
    config: z.record(z.string(), z.unknown()).optional(),
  })
  .strict();

export function isTaskType(value: string): value is TaskType {
  return (TASK_TYPES as readonly string[]).includes(value);
}

export function isTaskSchedule(value: string): value is TaskSchedule {
  return (TASK_SCHEDULES as readonly string[]).includes(value);
}
