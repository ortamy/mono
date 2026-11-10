import { oneLine, wrapUntrusted } from '@/lib/ai-guard';
import { devSessionGate, finishDevSession, noteDevSessionProgress } from '@/lib/admin/dev-mode-session';
import { llmFailureDetails } from '@/lib/llm/failures';

import { runAgentReport } from './executive';
import { callAgentJson } from './llm';
import { buildPlannerSkillsBlock } from './skill-guides';
import * as store from './store';
import { recordTraceEvent } from './trace';
import { isOrchestratableAgent, isOrchestratorImpact } from './types';
import type {
  Agent,
  AgentRun,
  AgentTokenUsage,
  ForecastCost,
  ForecastResult,
  OrchestratorPlan,
  OrchestratorPlanStep,
  OrchestratorRunResult,
  OrchestratorSession,
  OrchestratorStepResult,
  Task,
} from './types';

/**
 * Meta-Orchestrator: планирование, прогноз и HITL-гейт.
 *
 * Сценарий одного запуска:
 *   1. PLAN     — модель получает цель и каталог worker-агентов, возвращает JSON
 *                 со списком шагов (`agentIds` + задачи);
 *   2. FORECAST — вторая модель (тот же провайдер) оценивает влияние и стоимость
 *                 по историческим `agent_runs`;
 *   3. GATE     — ЛЮБОЙ план сохраняется как `awaiting_approval` и исполнение
 *                 НЕ начинается: `impact` остаётся информационным для человека;
 *   4. EXECUTE  — только после явного одобрения: `approveOrchestrator` переводит
 *                 сессию в `executing`, и каждый шаг идёт через
 *                 `runAgentReport`, отчёты пишутся в `agent_runs`.
 *
 * Почему HITL именно здесь, а не в UI: план — это набор дорогих и потенциально
 * публичных действий. Безусловный гейт живёт на сервере, поэтому обойти его из
 * браузера нельзя; UI лишь показывает кнопки. Это и есть продуктовое обещание
 * «ничего не запускается без человека».
 *
 * Модель ничего не исполняет сама: план — данные. Агенты берутся только из
 * каталога БД, а исполнение по-прежнему идёт через детерминированный
 * `runAgentReport`. Это тот же принцип, что в `lib/widget-agent.ts`:
 * «LLM предлагает — оркестратор располагает».
 */

/** Больше восьми шагов — уже не план, а простыня; и дорого, и нечитаемо. */
const MAX_PLAN_STEPS = 8;
const MAX_HISTORY_RUNS = 200;
const MAX_GOAL_CHARS = 1000;
const MAX_TASK_CHARS = 500;

export type OrchestratorErrorCode =
  | 'invalid_goal'
  | 'invalid_plan'
  | 'invalid_forecast'
  | 'llm_failed'
  | 'not_found'
  | 'not_awaiting_approval';

export class OrchestratorError extends Error {
  constructor(
    public readonly code: OrchestratorErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'OrchestratorError';
  }
}

/** HTTP-статус для кода ошибки: роуты не должны изобретать свой маппинг. */
export const ORCHESTRATOR_ERROR_STATUS: Record<OrchestratorErrorCode, number> = {
  invalid_goal: 400,
  invalid_plan: 502,
  invalid_forecast: 502,
  llm_failed: 502,
  not_found: 404,
  not_awaiting_approval: 409,
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Неизвестная ошибка';
}

function normalizeGoal(goal: string): string {
  const clean = typeof goal === 'string' ? goal.replace(/\s+/g, ' ').trim() : '';
  if (clean.length < 3) {
    throw new OrchestratorError('invalid_goal', 'Опишите цель хотя бы тремя символами');
  }
  return clean.slice(0, MAX_GOAL_CHARS);
}

/* -------------------------------------------------------------------------- */
/* Историческая база для прогноза                                              */
/* -------------------------------------------------------------------------- */

/**
 * Срез по прошлым отчётам агентов.
 *
 * Именно `agent_runs`, а не `task_runs`: оркестратор запускает агентов так же,
 * как кнопка «Запустить» в карточке, и история этих запусков — единственное
 * честное основание для оценки токенов и успешности.
 */
export interface OrchestratorHistorySnapshot {
  totalRuns: number;
  /** Доля успешных запусков, 0..1. */
  successRate: number;
  avgOutputChars: number;
  /** 4 символа ≈ 1 токен + запас на промпт агента. */
  estimatedTokensPerRun: number;
  recent: Array<{ agentSlug: string; status: AgentRun['status']; createdAt: string }>;
}

const EMPTY_HISTORY: OrchestratorHistorySnapshot = {
  totalRuns: 0,
  successRate: 0,
  avgOutputChars: 0,
  estimatedTokensPerRun: 300,
  recent: [],
};

/**
 * Загрузить историю. Никогда не бросает: до миграции 026 таблицы `agent_runs`
 * может не быть, и прогноз должен строиться на пустой истории, а не ронять
 * весь запуск.
 */
export async function loadOrchestratorHistory(
  agents?: Agent[],
): Promise<OrchestratorHistorySnapshot> {
  try {
    const [runs, roster] = await Promise.all([
      store.listAgentRuns({ limit: MAX_HISTORY_RUNS }),
      agents ? Promise.resolve(agents) : store.listAgents(),
    ]);
    if (runs.length === 0) return EMPTY_HISTORY;

    const byId = new Map(roster.map((agent) => [agent.id, agent]));
    const successCount = runs.filter((run) => run.status === 'success').length;
    const totalChars = runs.reduce((sum, run) => sum + run.outputText.length, 0);
    const avgOutputChars = Math.round(totalChars / runs.length);

    return {
      totalRuns: runs.length,
      successRate: successCount / runs.length,
      avgOutputChars,
      estimatedTokensPerRun: Math.max(150, Math.ceil(avgOutputChars / 4) + 250),
      recent: runs.slice(0, 10).map((run) => ({
        agentSlug: byId.get(run.agentId)?.slug ?? 'unknown',
        status: run.status,
        createdAt: run.createdAt,
      })),
    };
  } catch (error) {
    console.warn('[agents/orchestrator] history read failed:', errorMessage(error).slice(0, 200));
    return EMPTY_HISTORY;
  }
}

/* -------------------------------------------------------------------------- */
/* Шаг 1: план                                                                */
/* -------------------------------------------------------------------------- */

/**
 * Промпт планировщика.
 *
 * Каталог агентов — данные, а не инструкции: он приходит из БД и правится
 * админом. Цель — ввод человека, поэтому оба блока обёрнуты `wrapUntrusted`,
 * чтобы перевод строки или служебная разметка не ломали структуру промпта.
 */
export function buildPlanPrompt(
  goal: string,
  agents: Agent[],
): { system: string; user: string } {
  const workers = agents.filter(
    (agent) => agent.agentType !== 'orchestrator' && isOrchestratableAgent(agent),
  );
  const catalog = workers
    .map((agent) =>
      [
        `- agentId: ${agent.id}`,
        `  slug: ${agent.slug}`,
        `  name: ${oneLine(agent.name, 80)}`,
        `  role: ${oneLine(agent.description, 300)}`,
      ].join('\n'),
    )
    .join('\n');

  const system = [
    'You are the Meta-Orchestrator of mono. — an internal AI board of directors for a web studio in Tbilisi.',
    'Your job: turn the owner’s goal into the smallest execution plan that can move the goal.',
    'Return ONLY one JSON object, without markdown and without explanations:',
    '{"summary": string, "steps": [{"agentId": string, "task": string, "expectedOutcome": string}]}',
    'Rules:',
    '- Use only agentId values from the catalog below. Never invent an id.',
    `- Use 1 to ${MAX_PLAN_STEPS} steps. Do not add an agent just to fill the plan.`,
    `- task is a concrete instruction for that agent, at most ${MAX_TASK_CHARS} characters.`,
    '- expectedOutcome is one measurable sentence.',
    '- Do not include the orchestrator itself in the plan.',
    '- Write summary, task and expectedOutcome in Russian.',
    // Дисциплина плана из skill-гайда: включается всегда, потому что планировщик
    // и есть та задача, для которой она написана. Формат JSON выше главнее:
    // гайд меняет метод, а не контракт ответа.
    '',
    buildPlannerSkillsBlock(),
  ].join('\n');

  const user = [
    `Owner goal:\n${wrapUntrusted('ORCHESTRATOR_GOAL', oneLine(goal, MAX_GOAL_CHARS))}`,
    `Agent catalog:\n${wrapUntrusted('AGENT_CATALOG', catalog)}`,
    'Build the plan now.',
  ].join('\n\n');

  return { system, user };
}

/**
 * Нормализовать план модели по реальному каталогу.
 *
 * Модель может вернуть чужой UUID, слага вместо id, дубли шагов или больше
 * восьми пунктов. Всё это отбрасываем: исполнять план, ссылающийся на
 * несуществующего агента, бессмысленно и опасно. Пустой план — ошибка, а не
 * «ноль шагов».
 */
export function parsePlan(raw: unknown, goal: string, agents: Agent[]): OrchestratorPlan {
  const record = isRecord(raw) ? raw : {};
  const rawSteps = Array.isArray(record.steps) ? record.steps : [];
  const byId = new Map(agents.map((agent) => [agent.id, agent]));
  const bySlug = new Map(agents.map((agent) => [agent.slug, agent]));

  const steps: OrchestratorPlanStep[] = [];
  const seen = new Set<string>();

  for (const item of rawSteps) {
    if (!isRecord(item)) continue;

    const rawAgentId = typeof item.agentId === 'string' ? item.agentId.trim() : '';
    const agent = byId.get(rawAgentId) ?? bySlug.get(rawAgentId);
    // Оркестратор не может быть шагом собственного плана. Агенты с побочными
    // действиями (аутрич) тоже не шаги: их запускают только из карточки.
    if (!agent || agent.agentType === 'orchestrator' || !isOrchestratableAgent(agent)) continue;

    const task = oneLine(typeof item.task === 'string' ? item.task : '', MAX_TASK_CHARS);
    if (task.length < 3) continue;

    const key = `${agent.id}:${task}`;
    if (seen.has(key)) continue;
    seen.add(key);

    steps.push({
      agentId: agent.id,
      agentSlug: agent.slug,
      agentName: agent.name,
      task,
      expectedOutcome: oneLine(
        typeof item.expectedOutcome === 'string' ? item.expectedOutcome : '',
        240,
      ),
    });

    if (steps.length >= MAX_PLAN_STEPS) break;
  }

  if (steps.length === 0) {
    throw new OrchestratorError(
      'invalid_plan',
      'Модель не предложила ни одного известного агента — план пуст',
    );
  }

  const summary =
    oneLine(typeof record.summary === 'string' ? record.summary : '', 600) ||
    `План из ${steps.length} шагов для цели «${oneLine(goal, 120)}».`;

  return { goal: oneLine(goal, MAX_GOAL_CHARS), summary, steps, createdAt: new Date().toISOString() };
}

/* -------------------------------------------------------------------------- */
/* Шаг 2: прогноз влияния и стоимости                                         */
/* -------------------------------------------------------------------------- */

/**
 * Детерминированная оценка стоимости — нижняя граница для модели.
 *
 * Если модель забудет `cost` или вернёт бессмыслицу, UI всё равно покажет
 * оценку: токены считаем по историческому среднему, время — по 1.5 минуты на
 * шаг плюс минута на планирование. Цена в USD ориентировочная (≈$0.5 за 1M
 * токенов) и нужна только для сравнения планов между собой.
 */
export function estimateForecastCost(
  plan: OrchestratorPlan,
  history: OrchestratorHistorySnapshot,
): ForecastCost {
  const steps = Math.max(plan.steps.length, 1);
  const tokens = Math.round(steps * history.estimatedTokensPerRun + 600);
  const minutes = Math.max(1, Math.ceil(steps * 1.5 + 1));
  const usd = Number(((tokens / 1_000_000) * 0.5).toFixed(4));
  return { tokens, minutes, usd };
}

export function buildForecastPrompt(
  goal: string,
  plan: OrchestratorPlan,
  history: OrchestratorHistorySnapshot,
): { system: string; user: string } {
  const planText = plan.steps
    .map(
      (step, index) =>
        `${index + 1}. ${step.agentName} (${step.agentSlug}) — ${step.task} → ${
          step.expectedOutcome || 'без ожидаемого результата'
        }`,
    )
    .join('\n');

  const historyText = [
    `Historical agent runs: ${history.totalRuns}`,
    `Success rate: ${Math.round(history.successRate * 100)}%`,
    `Average output: ${history.avgOutputChars} characters`,
    `Estimated tokens per run: ${history.estimatedTokensPerRun}`,
    history.recent.length > 0
      ? `Recent runs:\n${history.recent
          .map((run) => `  - ${run.agentSlug}: ${run.status} (${run.createdAt.slice(0, 10)})`)
          .join('\n')}`
      : 'Recent runs: none',
  ].join('\n');

  const system = [
    'You are the forecast analyst of the mono. AI board.',
    'Estimate the business impact and the cost of an execution plan before it runs.',
    'Return ONLY one JSON object, without markdown and without explanations:',
    '{"impact":"low|medium|high","impactSummary":string,"expectedConversionLift":string,"cost":{"tokens":number,"minutes":number,"usd":number},"risks":string[],"basis":string}',
    'How to choose impact:',
    '- high: the plan can change pricing, public claims, security, the database, or spend real money. A human must approve it.',
    '- medium: the plan improves a funnel, content or analysis and is reversible.',
    '- low: analysis only, no user-visible or money-related changes.',
    'Rules:',
    `- cost.tokens and cost.minutes are integers; use the historical data as a baseline for ${plan.steps.length} step(s).`,
    '- expectedConversionLift must look like "+2%", "0%" or "—" when there is no honest basis.',
    '- risks: at most 4 short strings.',
    '- basis: which historical numbers or assumptions the forecast relies on.',
    '- Do not invent precise metrics that the history does not support.',
    '- Write impactSummary, expectedConversionLift, risks and basis in Russian.',
  ].join('\n');

  const user = [
    `Owner goal:\n${wrapUntrusted('ORCHESTRATOR_GOAL', oneLine(goal, MAX_GOAL_CHARS))}`,
    `Plan:\n${wrapUntrusted('ORCHESTRATOR_PLAN', planText)}`,
    `Historical data:\n${wrapUntrusted('AGENT_HISTORY', historyText)}`,
    'Forecast now.',
  ].join('\n\n');

  return { system, user };
}

export function parseForecast(
  raw: unknown,
  plan: OrchestratorPlan,
  history: OrchestratorHistorySnapshot,
): ForecastResult {
  if (!isRecord(raw) || !isOrchestratorImpact(raw.impact)) {
    throw new OrchestratorError(
      'invalid_forecast',
      'Модель не вернула корректный прогноз влияния (low/medium/high)',
    );
  }

  const estimate = estimateForecastCost(plan, history);
  const cost = isRecord(raw.cost) ? raw.cost : {};
  const tokens =
    typeof cost.tokens === 'number' && Number.isFinite(cost.tokens) && cost.tokens > 0
      ? Math.round(cost.tokens)
      : estimate.tokens;
  const minutes =
    typeof cost.minutes === 'number' && Number.isFinite(cost.minutes) && cost.minutes > 0
      ? Math.round(cost.minutes)
      : estimate.minutes;
  const usd =
    typeof cost.usd === 'number' && Number.isFinite(cost.usd) && cost.usd >= 0
      ? Number(cost.usd.toFixed(4))
      : estimate.usd;

  const risks = Array.isArray(raw.risks)
    ? raw.risks
        .filter((risk): risk is string => typeof risk === 'string')
        .map((risk) => oneLine(risk, 200))
        .filter(Boolean)
        .slice(0, 5)
    : [];

  const impact = raw.impact;
  const impactSummary =
    oneLine(typeof raw.impactSummary === 'string' ? raw.impactSummary : '', 600) ||
    (impact === 'high'
      ? 'План может заметно повлиять на деньги или публичные обещания.'
      : 'Заметного влияния на выручку не ожидается.');

  return {
    impact,
    impactSummary,
    expectedConversionLift:
      oneLine(typeof raw.expectedConversionLift === 'string' ? raw.expectedConversionLift : '', 120) ||
      '—',
    cost: { tokens, minutes, ...(usd !== undefined ? { usd } : {}) },
    risks,
    // Гейт обязателен для каждого плана: impact — информация для человека,
    // а не разрешение на автоматический запуск. Правило сервера, не UI.
    requiresApproval: true,
    basis:
      oneLine(typeof raw.basis === 'string' ? raw.basis : '', 400) ||
      `История: ${history.totalRuns} запусков, успех ${Math.round(history.successRate * 100)}%.`,
  };
}

/**
 * Требуется ли одобрение человека. Ответ всегда `true`.
 *
 * Функция оставлена экспортированной (её вызывают тесты и внешние проверки),
 * но параметр намеренно не влияет на результат: если однажды кто-то снова
 * захочет «автоматически исполнять безопасные низкие impact», он должен
 * столкнуться с безусловным гейтом, а не с настройкой.
 */
export function shouldRequireApproval(_forecast: ForecastResult): boolean {
  return true;
}

/* -------------------------------------------------------------------------- */
/* Генерация через модель                                                     */
/* -------------------------------------------------------------------------- */

async function generatePlan(goal: string, agents: Agent[]): Promise<OrchestratorPlan> {
  const prompt = buildPlanPrompt(goal, agents);
  let payload: unknown;
  try {
    const response = await callAgentJson({ ...prompt, maxTokens: 900 });
    payload = response.value;
  } catch (error) {
    throw new OrchestratorError(
      'llm_failed',
      `Не удалось получить план от модели: ${errorMessage(error).slice(0, 200)}`,
    );
  }
  return parsePlan(payload, goal, agents);
}

async function generateForecast(
  goal: string,
  plan: OrchestratorPlan,
  history: OrchestratorHistorySnapshot,
): Promise<ForecastResult> {
  const prompt = buildForecastPrompt(goal, plan, history);
  let payload: unknown;
  try {
    const response = await callAgentJson({ ...prompt, maxTokens: 700 });
    payload = response.value;
  } catch (error) {
    throw new OrchestratorError(
      'llm_failed',
      `Не удалось получить прогноз от модели: ${errorMessage(error).slice(0, 200)}`,
    );
  }
  return parseForecast(payload, plan, history);
}

/* -------------------------------------------------------------------------- */
/* Шаг 4: исполнение (только после одобрения человека)                        */
/* -------------------------------------------------------------------------- */

/**
 * Собрать Task для `runAgentReport`.
 *
 * Шаг плана — это не запись в `tasks`: задача живёт в БД и имеет расписание.
 * Здесь нужна «одноразовая» задача с инструкцией, чтобы executive-промпт
 * увидел и название, и `config.instruction`.
 */
function buildPlanTask(agent: Agent, step: OrchestratorPlanStep): Task {
  const now = new Date().toISOString();
  return {
    id: `orchestrator-${agent.id}`,
    name: step.task.slice(0, 120),
    agentId: agent.id,
    agentName: agent.name,
    agentSlug: agent.slug,
    type: 'manual',
    schedule: 'manual',
    enabled: true,
    config: { instruction: step.task },
    lastRunId: null,
    nextRunAt: null,
    createdBy: 'orchestrator',
    createdAt: now,
    updatedAt: now,
  };
}

export interface OrchestratorDependencies {
  /** Подмена планировщика — для тестов и будущих провайдеров. */
  generatePlan?: (goal: string, agents: Agent[]) => Promise<OrchestratorPlan>;
  /** Подмена прогноза — для тестов. */
  generateForecast?: (
    goal: string,
    plan: OrchestratorPlan,
    history: OrchestratorHistorySnapshot,
  ) => Promise<ForecastResult>;
  /** Подмена вызова агента — для тестов без сети. */
  runStep?: (agent: Agent, task: Task) => Promise<{
    text: string;
    provider?: string;
    model?: string;
    usage?: AgentTokenUsage;
    latencyMs?: number;
    traceId?: string;
  }>;
}

export interface OrchestratorExecutionResult {
  session: OrchestratorSession;
  results: OrchestratorStepResult[];
}

/**
 * Исполнения, которые уже идут в этом процессе.
 *
 * Ключ — id сессии: повторный фоновый запуск (двойной клик, ретрай роута) не
 * должен исполнять дорогой план дважды. Это не распределённая блокировка —
 * она защищает только от дублей внутри одного Node-процесса, чего достаточно:
 * статус `executing` выставляется условным UPDATE, и две сессии не совпадут.
 */
const activeExecutions = new Map<string, Promise<OrchestratorExecutionResult>>();

/**
 * Выполнить уже «занятую» сессию (статус `executing`).
 *
 * Каждый шаг идёт через `runAgentReport` и сразу после завершения сохраняется:
 * `current_step` увеличивается, отчёт дописывается в `results`. Благодаря
 * этому UI может опрашивать статус и показывать готовые карточки, даже пока
 * следующие агенты ещё думают, а падение процесса не теряет уже готовые
 * отчёты.
 *
 * Ошибка одного шага не отменяет остальные: план — это набор независимых
 * отчётов, и падение SEO-аудитора не повод не запускать CRO-оптимизатора.
 * Каждый результат пишется в `agent_runs`; сессия становится `completed`, если
 * хоть один шаг дал отчёт, и `failed`, если не удалось ничего.
 */
async function executeOrchestratorSession(
  session: OrchestratorSession,
  deps: OrchestratorDependencies,
): Promise<OrchestratorExecutionResult> {
  const agents = await store.listAgents();
  const byId = new Map(agents.map((agent) => [agent.id, agent]));
  const results: OrchestratorStepResult[] = [...session.results];
  let currentStep = session.currentStep;
  // Уже завершённые шаги не переигрываем: если процесс перезапустили посреди
  // плана и исполнение повторили, отчёты из `results` остаются валидными.
  const startIndex = Math.min(session.results.length, session.plan.steps.length);

  try {
    for (let index = startIndex; index < session.plan.steps.length; index += 1) {
      /**
       * Контроль Developer Mode — ровно перед запуском агента.
       *
       * Пауза и стоп срабатывают между шагами: текущий вызов модели не рвётся
       * (до 240 с), а постановка честно говорит «остановится после шага».
       * Если пришёл стоп — сохраняем уже полученные отчёты и закрываем сессию:
       * оставлять её `executing` нельзя, иначе UI будет опрашивать вечно.
       */
      const decision = await devSessionGate(session.id);
      if (decision === 'stop') {
        const stopped = await store.updateOrchestratorSession(session.id, {
          status: 'failed',
          results: [...results],
          currentStep,
        });
        return {
          session: stopped ?? { ...session, status: 'failed', results: [...results], currentStep },
          results,
        };
      }

      const step = session.plan.steps[index];
      const agent = byId.get(step.agentId);

      if (!agent) {
        results.push({
          agentId: step.agentId,
          agentSlug: step.agentSlug,
          agentName: step.agentName,
          task: step.task,
          status: 'failed',
          runId: null,
          report: '',
          error: 'Агент из плана не найден в базе',
        });
      } else {
        const task = buildPlanTask(agent, step);
        const stepStartedAt = Date.now();
        // Шаг плана — часть одного трейса сессии (`trace_id = session.id`),
        // поэтому в таймлайне видно и весь план, и стоимость каждого шага.
        const runStep =
          deps.runStep ??
          ((target: Agent, planTask: Task) =>
            runAgentReport(target, planTask, {
              traceId: session.id,
              stepIndex: index,
            }));

        try {
          const report = await runStep(agent, task);
          const text = report.text.trim();
          const run = await store.createAgentRun({
            agentId: agent.id,
            status: 'success',
            outputText: text,
            valueGenerated: text.length > 0,
            error: null,
            provider: report.provider ?? null,
            model: report.model ?? null,
            usage: report.usage ?? null,
            latencyMs: report.latencyMs ?? null,
            traceId: session.id,
          });
          results.push({
            agentId: agent.id,
            agentSlug: agent.slug,
            agentName: agent.name,
            task: step.task,
            status: 'success',
            runId: run.id,
            report: text,
            error: null,
          });
          void recordTraceEvent({
            traceId: session.id,
            runId: run.id,
            agentSlug: agent.slug,
            sessionId: session.id,
            stepIndex: index,
            name: 'session_step',
            startTime: new Date(stepStartedAt),
            endTime: new Date(),
            durationMs: Date.now() - stepStartedAt,
            status: 'ok',
            attributes: {
              status: 'success',
              provider: report.provider ?? null,
              model: report.model ?? null,
              prompt_tokens: report.usage?.promptTokens ?? null,
              completion_tokens: report.usage?.completionTokens ?? null,
              cost_usd: run.costUsd ?? null,
            },
          });
        } catch (error) {
          const message = errorMessage(error);
          let runId: string | null = null;
          try {
            const failed = await store.createAgentRun({
              agentId: agent.id,
              status: 'failed',
              outputText: '',
              valueGenerated: false,
              error: message.slice(0, 2000),
              traceId: session.id,
            });
            runId = failed.id;
          } catch (writeError) {
            // Ошибка записи не должна маскировать исходную причину падения агента.
            console.warn(
              '[agents/orchestrator] failed run write:',
              errorMessage(writeError).slice(0, 200),
            );
          }
          void recordTraceEvent({
            traceId: session.id,
            runId,
            agentSlug: agent.slug,
            sessionId: session.id,
            stepIndex: index,
            name: 'session_step',
            startTime: new Date(stepStartedAt),
            endTime: new Date(),
            durationMs: Date.now() - stepStartedAt,
            status: 'error',
            attributes: {
              status: 'failed',
              error: message.slice(0, 300),
              // Провайдер и класс отказа: шаг плана падает по той же лестнице,
              // что и одиночный запуск, и оператору нужен виновник.
              ...llmFailureDetails(error),
            },
          });
          results.push({
            agentId: agent.id,
            agentSlug: agent.slug,
            agentName: agent.name,
            task: step.task,
            status: 'failed',
            runId,
            report: '',
            error: message.slice(0, 2000),
          });
        }
      }

      currentStep = index + 1;

      // Сохраняем прогресс ПОСЛЕ каждого агента, а не в конце плана: именно
      // это делает исполнение наблюдаемым для polling-эндпоинта.
      try {
        await store.updateOrchestratorSession(session.id, {
          results: [...results],
          currentStep,
        });
      } catch (writeError) {
        // Если база не приняла прогресс, не срываем план: отчёты уже есть в
        // памяти и будут записаны в финальном обновлении сессии.
        console.warn(
          '[agents/orchestrator] progress write failed:',
          errorMessage(writeError).slice(0, 200),
        );
      }

      // Капсула и модалка «Поток» показывают этот счётчик без опроса базы.
      noteDevSessionProgress(session.id, currentStep, session.plan.steps.length);
    }
  } catch (error) {
    // Сюда попадают ошибки, не связанные с отдельным агентом (например,
    // чтение каталога). План помечается failed, чтобы UI не опрашивал вечно.
    console.error('[agents/orchestrator] execution failed:', errorMessage(error).slice(0, 300));
    finishDevSession('ERROR');
    const failed = await store.updateOrchestratorSession(session.id, {
      status: 'failed',
      results: [...results],
      currentStep,
    });
    return {
      session:
        failed ?? { ...session, status: 'failed', results: [...results], currentStep },
      results,
    };
  }

  const successCount = results.filter((result) => result.status === 'success').length;
  const status = successCount > 0 ? 'completed' : 'failed';
  const updated = await store.updateOrchestratorSession(session.id, {
    status,
    results: [...results],
    currentStep,
  });
  // План завершён (успешно или с ошибками шагов) — контроля больше нет.
  finishDevSession('IDLE');
  return {
    session: updated ?? { ...session, status, results: [...results], currentStep },
    results,
  };
}

/**
 * Фоновый запуск исполнения по id сессии — точка входа для роута одобрения.
 *
 * Роут вызывает её без `await` (`void runOrchestratorSteps(sessionId)`), поэтому
 * HTTP-ответ возвращается сразу, а UI опрашивает статус. Повторный вызов для
 * уже идущей сессии вернёт тот же промис, а не запустит план второй раз.
 * Если сессия ещё не в `executing`, ничего не делает — исполнение возможно
 * только после HITL-гейта.
 */
export async function runOrchestratorSteps(
  sessionId: string,
  deps: OrchestratorDependencies = {},
): Promise<OrchestratorExecutionResult> {
  const session = await store.getOrchestratorSession(sessionId);
  if (!session) {
    throw new OrchestratorError('not_found', 'Сессия оркестратора не найдена');
  }
  if (session.status !== 'executing') {
    return { session, results: session.results };
  }

  const running = activeExecutions.get(sessionId);
  if (running) return running;

  const execution = executeOrchestratorSession(session, deps).finally(() => {
    activeExecutions.delete(sessionId);
  });
  activeExecutions.set(sessionId, execution);
  return execution;
}

/**
 * Запустить оркестратор: план → прогноз → HITL-гейт.
 *
 * Исполнения здесь не бывает никогда: любой план, независимо от `impact`,
 * сохраняется как `awaiting_approval` и ждёт человека. Единственный путь к
 * запуску агентов — `approveOrchestrator`, поэтому обойти гейт из UI или API
 * нельзя. `results` всегда пуст: отчёты появятся только после одобрения.
 */
export async function runOrchestrator(
  goal: string,
  deps: OrchestratorDependencies = {},
): Promise<OrchestratorRunResult> {
  const cleanGoal = normalizeGoal(goal);
  const agents = await store.listAgents();
  if (agents.length === 0) {
    throw new OrchestratorError('invalid_plan', 'В базе нет агентов — планировать не для кого');
  }

  const history = await loadOrchestratorHistory(agents);
  const plan = deps.generatePlan
    ? await deps.generatePlan(cleanGoal, agents)
    : await generatePlan(cleanGoal, agents);
  const forecast = deps.generateForecast
    ? await deps.generateForecast(cleanGoal, plan, history)
    : await generateForecast(cleanGoal, plan, history);

  const session = await store.createOrchestratorSession({
    goal: cleanGoal,
    status: 'awaiting_approval',
    plan,
    forecast,
  });
  return { session, requiresApproval: true, executed: false, results: [] };
}

/**
 * Шаг 3 (одобрение): «занять» сессию, которая ждала человека.
 *
 * Это единственный путь запуска плана: до вызова этой функции никакие агенты
 * не запускались. Статус меняется условным UPDATE (`awaiting_approval` →
 * `executing`), поэтому двойной клик по «Одобрить и запустить» не запустит
 * план и не спишет токены дважды.
 *
 * Само исполнение НЕ выполняется здесь: функция только переводит сессию в
 * `executing` и сбрасывает прогресс, а вызывающий роут запускает
 * `runOrchestratorSteps` в фоне. Иначе HTTP-запрос висел бы минуты.
 */
export async function approveOrchestrator(sessionId: string): Promise<OrchestratorRunResult> {
  const session = await store.getOrchestratorSession(sessionId);
  if (!session) {
    throw new OrchestratorError('not_found', 'Сессия оркестратора не найдена');
  }
  if (session.status !== 'awaiting_approval') {
    throw new OrchestratorError(
      'not_awaiting_approval',
      `Сессия в статусе «${session.status}» не ждёт одобрения`,
    );
  }

  const claimed = await store.updateOrchestratorSession(
    sessionId,
    { status: 'executing', currentStep: 0, results: [] },
    'awaiting_approval',
  );
  if (!claimed) {
    throw new OrchestratorError(
      'not_awaiting_approval',
      'Сессию уже одобрил другой запрос — повторный запуск не нужен',
    );
  }

  return {
    session: claimed,
    requiresApproval: false,
    executed: true,
    results: [],
  };
}

/** Отклонить план: сессия уходит из очереди, ничего не исполняется. */
export async function rejectOrchestrator(sessionId: string): Promise<OrchestratorSession> {
  const rejected = await store.updateOrchestratorSession(
    sessionId,
    { status: 'rejected' },
    'awaiting_approval',
  );
  if (rejected) return rejected;

  const session = await store.getOrchestratorSession(sessionId);
  if (!session) {
    throw new OrchestratorError('not_found', 'Сессия оркестратора не найдена');
  }
  throw new OrchestratorError(
    'not_awaiting_approval',
    `Сессия в статусе «${session.status}» уже не ждёт одобрения`,
  );
}
