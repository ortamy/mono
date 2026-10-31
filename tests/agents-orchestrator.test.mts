// Meta-Orchestrator: план, прогноз, HITL-гейт, исполнение и файловый стор.
// Supabase и LLM в тестах не нужны: план/прогноз подменяются через deps, а
// отчёты агентов — через runStep. Так проверяется наша логика, а не сеть.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const dir = mkdtempSync(join(tmpdir(), 'mono-orchestrator-'));
process.env.MONO_AGENTS_STORE_DIR = dir;
process.env.MONO_LEADS_STORE = join(dir, 'leads.json');
process.env.MONO_PAYMENTS_STORE = join(dir, 'payments.json');
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_KEY;
// Иначе случайный ключ в окружении разработчика отправил бы тест в реальную сеть.
delete process.env.OPENROUTER_API_KEY;
delete process.env.DEEPSEEK_API_KEY;

const store = await import('../lib/agents/store.ts');
const orchestrator = await import('../lib/agents/orchestrator.ts');
const { extractJsonObject } = await import('../lib/agents/llm.ts');
const { isAgentType } = await import('../lib/agents/types.ts');

try {
  // --- Роль оркестратора в каталоге -----------------------------------------
  const agents = await store.listAgents();
  const metaAgent = agents.find((agent) => agent.slug === 'meta-agent');
  if (!metaAgent) throw new Error('meta-agent is missing from the seed');

  check(
    'meta-agent is seeded as an orchestrator',
    metaAgent.agentType === 'orchestrator',
    String(metaAgent.agentType),
  );
  check(
    'all other agents are workers',
    agents.filter((agent) => agent.slug !== 'meta-agent').every((agent) => agent.agentType === 'worker'),
  );
  check('agent_type guard accepts known values', isAgentType('worker') && isAgentType('orchestrator'));
  check('agent_type guard rejects unknown values', !isAgentType('supervisor'));

  // --- История для прогноза -------------------------------------------------
  const emptyHistory = await orchestrator.loadOrchestratorHistory(agents);
  check(
    'empty history is safe for the forecast',
    emptyHistory.totalRuns === 0 && emptyHistory.estimatedTokensPerRun > 0,
  );

  // --- Промпт плана ---------------------------------------------------------
  const worker = agents.find((agent) => agent.slug === 'cro-optimizer');
  if (!worker) throw new Error('cro-optimizer is missing from the seed');

  const planPrompt = orchestrator.buildPlanPrompt('Поднять конверсию лендинга /agentic', agents);
  check('plan prompt lists a worker agent id', planPrompt.user.includes(worker.id));
  check('plan prompt takes the goal as untrusted data', planPrompt.user.includes('<<<ORCHESTRATOR_GOAL_START>>>'));
  check(
    'plan prompt never offers the orchestrator as a step',
    !planPrompt.user.includes(metaAgent.id),
  );
  const hunter = agents.find((agent) => agent.slug === 'outreach-hunter');
  check(
    'plan prompt never offers the outreach pipeline as a step',
    Boolean(hunter) && !planPrompt.user.includes(hunter!.id),
  );
  check(
    'plan prompt asks for JSON only',
    planPrompt.system.includes('Return ONLY one JSON object') && planPrompt.system.includes('steps'),
  );

  // --- Нормализация плана ---------------------------------------------------
  const rawPlan = {
    summary: 'Проверить лендинг и найти узкие места',
    steps: [
      { agentId: worker.id, task: 'Аудит конверсии /agentic', expectedOutcome: '+1% к конверсии' },
      { agentId: 'not-a-real-agent', task: 'Сделать что-то', expectedOutcome: '' },
      { agentId: metaAgent.id, task: 'Запустить самого себя', expectedOutcome: '' },
      { agentId: hunter?.id ?? 'missing-hunter', task: 'Запустить аутрич шагом', expectedOutcome: '' },
      { agentId: worker.slug, task: 'A/B тест заголовка', expectedOutcome: '+0.5% к CTR' },
      { agentId: worker.id, task: 'Аудит конверсии /agentic', expectedOutcome: 'дубль' },
    ],
  };
  const plan = orchestrator.parsePlan(rawPlan, 'Поднять конверсию', agents);
  check('plan drops unknown agent ids and duplicates', plan.steps.length === 2, String(plan.steps.length));
  check(
    'plan drops the outreach pipeline',
    Boolean(hunter) && plan.steps.every((step) => step.agentId !== hunter!.id),
  );
  check(
    'plan resolves a slug to the real agent id',
    plan.steps.some((step) => step.agentId === worker.id && step.task === 'A/B тест заголовка'),
  );
  check(
    'plan never includes the orchestrator',
    plan.steps.every((step) => step.agentId !== metaAgent.id),
  );

  let emptyPlanCode = '';
  try {
    orchestrator.parsePlan({ steps: [] }, 'Пустая цель', agents);
  } catch (error) {
    emptyPlanCode = error instanceof orchestrator.OrchestratorError ? error.code : 'unknown';
  }
  check('empty plan fails with invalid_plan', emptyPlanCode === 'invalid_plan', emptyPlanCode);

  // --- Прогноз --------------------------------------------------------------
  const estimate = orchestrator.estimateForecastCost(plan, emptyHistory);
  check('cost estimate is positive', estimate.tokens > 0 && estimate.minutes > 0);

  const forecast = orchestrator.parseForecast(
    {
      impact: 'high',
      impactSummary: 'Может изменить публичный оффер и цену',
      expectedConversionLift: '+2%',
      cost: { tokens: 5000, minutes: 12, usd: 0.02 },
      risks: ['Публичные обещания', 'Расход токенов'],
      basis: 'История: 0 запусков — оценка консервативная',
    },
    plan,
    emptyHistory,
  );
  check('high impact requires human approval', forecast.requiresApproval && orchestrator.shouldRequireApproval(forecast));
  check('forecast keeps the model cost', forecast.cost.tokens === 5000 && forecast.cost.minutes === 12);
  check('forecast keeps risks and the basis', forecast.risks.length === 2 && forecast.basis.length > 0);

  const lowForecast = orchestrator.parseForecast(
    {
      impact: 'low',
      impactSummary: 'Только анализ, без публичных изменений',
      expectedConversionLift: '—',
      risks: [],
      basis: 'Пустая история — консервативная оценка',
    },
    plan,
    emptyHistory,
  );
  check(
    'every forecast requires approval, even low impact',
    lowForecast.requiresApproval &&
      orchestrator.shouldRequireApproval(lowForecast) &&
      orchestrator.shouldRequireApproval({ ...forecast, impact: 'low', requiresApproval: false }),
  );

  let badForecastCode = '';
  try {
    orchestrator.parseForecast({ impact: 'catastrophic' }, plan, emptyHistory);
  } catch (error) {
    badForecastCode = error instanceof orchestrator.OrchestratorError ? error.code : 'unknown';
  }
  check('invalid impact fails with invalid_forecast', badForecastCode === 'invalid_forecast');

  // --- HITL-гейт: любой план ждёт человека ----------------------------------
  let highStepCalls = 0;
  const high = await orchestrator.runOrchestrator('Поднять конверсию лендинга', {
    generatePlan: async () => plan,
    generateForecast: async () => forecast,
    runStep: async () => {
      highStepCalls += 1;
      return { text: 'не должно выполниться' };
    },
  });
  check(
    'high impact stops at the HITL gate',
    high.requiresApproval === true &&
      high.executed === false &&
      highStepCalls === 0 &&
      high.results.length === 0,
  );
  check('awaiting session is persisted', high.session.status === 'awaiting_approval');

  const stored = await store.getOrchestratorSession(high.session.id);
  check(
    'session survives a reload with plan and forecast',
    stored?.plan.steps.length === plan.steps.length && stored?.forecast.impact === 'high',
  );

  // --- Одобрение: claim → фоновое исполнение и запись в agent_runs ----------
  let approvedStepCalls = 0;
  const claimed = await orchestrator.approveOrchestrator(high.session.id);
  check(
    'approve only claims the session and returns at once',
    claimed.executed === true &&
      claimed.session.status === 'executing' &&
      claimed.results.length === 0 &&
      approvedStepCalls === 0,
  );
  const claimedStored = await store.getOrchestratorSession(high.session.id);
  check(
    'claimed session is persisted as executing with a clean progress',
    claimedStored?.status === 'executing' &&
      claimedStored.currentStep === 0 &&
      claimedStored.results.length === 0,
  );

  // Читаем сессию из стора изнутри второго шага: первый уже должен быть
  // записан. Это проверяет, что прогресс идёт по одному агенту, а не в конце.
  let midflight: { currentStep: number; reports: number } | null = null;
  const approved = await orchestrator.runOrchestratorSteps(high.session.id, {
    runStep: async () => {
      if (approvedStepCalls === 1) {
        const snapshot = await store.getOrchestratorSession(high.session.id);
        midflight = {
          currentStep: snapshot?.currentStep ?? -1,
          reports: snapshot?.results.length ?? -1,
        };
      }
      approvedStepCalls += 1;
      return { text: '## Отчёт\n\nТестовый отчёт агента' };
    },
  });
  check(
    'progress is persisted after each finished agent',
    midflight?.currentStep === 1 && midflight?.reports === 1,
    JSON.stringify(midflight),
  );
  check(
    'approve executes every plan step',
    approvedStepCalls === plan.steps.length,
    String(approvedStepCalls),
  );
  check('approved session is completed', approved.session.status === 'completed');
  check(
    'final session stores current_step and all results',
    approved.session.currentStep === plan.steps.length &&
      approved.session.results.length === plan.steps.length,
  );

  const runsAfterApprove = await store.listAgentRuns({ limit: 50 });
  check(
    'each approved step is written to agent_runs',
    runsAfterApprove.filter((run) => run.status === 'success').length === plan.steps.length,
  );
  check(
    'approved reports are non-empty',
    approved.results.every((result) => result.status === 'success' && result.report.includes('Отчёт')),
  );

  let doubleApproveCode = '';
  try {
    await orchestrator.approveOrchestrator(high.session.id);
  } catch (error) {
    doubleApproveCode = error instanceof orchestrator.OrchestratorError ? error.code : 'unknown';
  }
  check('double approve is rejected', doubleApproveCode === 'not_awaiting_approval', doubleApproveCode);

  // --- Отклонение -----------------------------------------------------------
  const pending = await store.createOrchestratorSession({
    goal: 'Отклонить этот план',
    status: 'awaiting_approval',
    plan,
    forecast,
  });
  const rejected = await orchestrator.rejectOrchestrator(pending.id);
  check('reject closes the session', rejected.status === 'rejected');
  check(
    'rejected session is persisted',
    (await store.getOrchestratorSession(pending.id))?.status === 'rejected',
  );

  let rejectAgainCode = '';
  try {
    await orchestrator.rejectOrchestrator(pending.id);
  } catch (error) {
    rejectAgainCode = error instanceof orchestrator.OrchestratorError ? error.code : 'unknown';
  }
  check('rejecting twice is rejected', rejectAgainCode === 'not_awaiting_approval', rejectAgainCode);

  // --- Низкое влияние тоже ждёт одобрения -----------------------------------
  let lowStepCalls = 0;
  const lowPending = await orchestrator.runOrchestrator('Провести аудит без изменений', {
    generatePlan: async () => plan,
    generateForecast: async () => lowForecast,
    runStep: async () => {
      lowStepCalls += 1;
      return { text: 'не должно выполниться до одобрения' };
    },
  });
  check(
    'low impact also stops at the HITL gate',
    lowPending.requiresApproval === true &&
      lowPending.executed === false &&
      lowStepCalls === 0 &&
      lowPending.results.length === 0,
    String(lowStepCalls),
  );
  check(
    'low impact session is persisted as awaiting_approval',
    lowPending.session.status === 'awaiting_approval' &&
      (await store.getOrchestratorSession(lowPending.session.id))?.status === 'awaiting_approval',
  );

  let lowApprovedCalls = 0;
  await orchestrator.approveOrchestrator(lowPending.session.id);
  check(
    'approving a low-impact session only claims it',
    (await store.getOrchestratorSession(lowPending.session.id))?.status === 'executing' &&
      lowApprovedCalls === 0,
  );

  const lowApproved = await orchestrator.runOrchestratorSteps(lowPending.session.id, {
    runStep: async () => {
      lowApprovedCalls += 1;
      return { text: '## Аудит\n\nОтчёт без изменений' };
    },
  });
  check(
    'approving a low-impact session executes every step',
    lowApprovedCalls === plan.steps.length && lowApproved.session.status === 'completed',
    String(lowApprovedCalls),
  );
  const runsAfterLow = await store.listAgentRuns({ limit: 100 });
  check(
    'approving a low-impact session writes agent_runs',
    runsAfterLow.filter((run) => run.status === 'success').length === plan.steps.length * 2,
  );

  const historyAfter = await orchestrator.loadOrchestratorHistory(agents);
  check(
    'history is built from real agent_runs',
    historyAfter.totalRuns >= plan.steps.length * 2 && historyAfter.successRate > 0,
    String(historyAfter.totalRuns),
  );

  // --- Частичный сбой не отменяет остальные шаги (после одобрения) ----------
  let partialCalls = 0;
  const partialPending = await orchestrator.runOrchestrator('План с падением первого шага', {
    generatePlan: async () => plan,
    generateForecast: async () => lowForecast,
    runStep: async () => {
      partialCalls += 1;
      throw new Error('не должно выполниться до одобрения');
    },
  });
  check(
    'a plan with failing steps still waits for approval',
    partialPending.session.status === 'awaiting_approval' && partialCalls === 0,
    String(partialCalls),
  );

  await orchestrator.approveOrchestrator(partialPending.session.id);
  const partial = await orchestrator.runOrchestratorSteps(partialPending.session.id, {
    runStep: async () => {
      partialCalls += 1;
      if (partialCalls === 1) throw new Error('llm down');
      return { text: 'второй шаг жив' };
    },
  });
  check(
    'a failed step does not abort the plan',
    partialCalls === plan.steps.length && partial.results.some((result) => result.status === 'failed'),
  );
  check(
    'a partial failure still stores every step result',
    partial.session.currentStep === plan.steps.length &&
      partial.session.results.length === plan.steps.length,
  );
  check('partially successful session is completed', partial.session.status === 'completed');
  check(
    'failed step is stored as a failed agent_run',
    (await store.listAgentRuns({ limit: 100 })).some(
      (run) => run.status === 'failed' && run.error === 'llm down',
    ),
  );

  // --- JSON-экстрактор ------------------------------------------------------
  const extracted = extractJsonObject('Вот план:\n```json\n{"steps":[]}\n```\nГотово.');
  check(
    'json extractor survives fences and prose',
    typeof extracted === 'object' && extracted !== null && Array.isArray((extracted as { steps?: unknown }).steps),
  );
  let extractorThrew = false;
  try {
    extractJsonObject('без JSON');
  } catch {
    extractorThrew = true;
  }
  check('json extractor rejects prose-only output', extractorThrew);

  // --- Список сессий --------------------------------------------------------
  const sessions = await store.listOrchestratorSessions(10);
  check('sessions are listed newest first', sessions.length >= 3 && sessions[0].createdAt >= sessions[sessions.length - 1].createdAt);
} catch (error) {
  console.error(error);
  fail++;
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
