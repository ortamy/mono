// Задачи агентов: расписания, валидация config и файловый стор.
// Supabase в тестах не настроен, поэтому проверяется fallback-ветка.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const dir = mkdtempSync(join(tmpdir(), 'mono-agents-'));
process.env.MONO_AGENTS_STORE_DIR = dir;
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_KEY;

const { computeNextRunAt, isDue, scheduleLabel } = await import('../lib/agents/schedule.ts');
const { parseTaskConfig, createTaskSchema, TASK_TYPES } = await import('../lib/agents/types.ts');
const { HANDLERS } = await import('../lib/agents/handlers.ts');
const { summarizeEducationFeedback } = await import('../lib/agents/education-sync.ts');
const store = await import('../lib/agents/store.ts');
const { buildExecutivePrompt } = await import('../lib/agents/executive.ts');

try {
  // --- Расписания -----------------------------------------------------------
  check('manual has no next run', computeNextRunAt('manual') === null);
  const nightly = computeNextRunAt('nightly', new Date('2026-10-27T01:00:00Z'));
  check('nightly lands at 02:00 UTC', nightly === '2026-10-27T02:00:00.000Z', String(nightly));
  check('nightly is in the future', new Date(nightly as string).getTime() > new Date('2026-10-27T01:00:00Z').getTime());
  const weekly = computeNextRunAt('weekly', new Date('2026-10-27T03:00:00Z')); // вторник
  check('weekly lands on Monday 02:00 UTC', weekly === '2026-11-02T02:00:00.000Z', String(weekly));
  check('isDue false for future', !isDue('2999-01-01T00:00:00Z'));
  check('isDue true for past', isDue('2000-01-01T00:00:00Z'));
  check('isDue false for null', !isDue(null));
  check('schedule labels are human', scheduleLabel('nightly') === 'Каждую ночь');

  // --- Конфиги --------------------------------------------------------------
  const draft = parseTaskConfig('content-draft', { topic: 'Ночные заявки клиники', count: 2 });
  check('content-draft config parses', draft.topic === 'Ночные заявки клиники' && draft.count === 2);
  check('content-draft defaults audience', typeof draft.audience === 'string' && draft.audience.length > 0);
  let draftRejected = false;
  try {
    parseTaskConfig('content-draft', { topic: 'ok' });
  } catch {
    draftRejected = true;
  }
  check('content-draft rejects short topic', draftRejected);

  const seo = parseTaskConfig('seo-audit', { paths: ['/', '/web'] });
  check('seo-audit config parses', Array.isArray(seo.paths) && (seo.paths as string[]).length === 2);

  let manualRejected = false;
  try {
    parseTaskConfig('manual', {});
  } catch {
    manualRejected = true;
  }
  check('manual requires instruction', manualRejected);

  check('createTaskSchema rejects bad uuid', !createTaskSchema.safeParse({
    name: 'Ночной аудит',
    agentId: 'not-a-uuid',
    type: 'seo-audit',
  }).success);

  // --- Реестр обработчиков --------------------------------------------------
  check('every task type has a handler', TASK_TYPES.every((type) => typeof HANDLERS[type] === 'function'));

  const educationConfig = parseTaskConfig('education-sync', {}) as { maxAgeDays?: number };
  check('education-sync config defaults to 90 days', educationConfig.maxAgeDays === 90);

  // --- Файловый стор ---------------------------------------------------------
  const agents = await store.listAgents();
  check('file store seeds agents', agents.length >= 5, String(agents.length));
  check('seed includes night-shift', agents.some((agent) => agent.slug === 'night-shift'));

  const csuiteSlugs = ['ceo-strategist', 'cto-architect', 'sales-closer', 'qa-inspector', 'finance-controller', 'cro-optimizer'];
  check(
    'seed includes C-suite agents',
    csuiteSlugs.every((slug) => agents.some((agent) => agent.slug === slug)),
  );
  check(
    'C-suite agents keep exact names',
    agents.find((agent) => agent.slug === 'ceo-strategist')?.name === 'CEO-стратег' &&
      agents.find((agent) => agent.slug === 'finance-controller')?.name === 'Финконтролер' &&
      agents.find((agent) => agent.slug === 'cro-optimizer')?.name === 'CRO-Оптимизатор',
  );

  // --- Приоритеты и рекомендуемая частота (миграция 028) --------------------
  check(
    'every agent has a priority and a frequency hint',
    agents.every(
      (agent) =>
        ['critical', 'routine', 'on-demand'].includes(agent.priority) &&
        typeof agent.frequency === 'string' &&
        agent.frequency.length > 0,
    ),
  );
  check(
    'critical agents match the requested settings',
    agents.find((agent) => agent.slug === 'cto-architect')?.priority === 'critical' &&
      agents.find((agent) => agent.slug === 'cto-architect')?.frequency === 'After deploy' &&
      agents.find((agent) => agent.slug === 'qa-inspector')?.frequency === 'Daily' &&
      agents.find((agent) => agent.slug === 'sales-closer')?.priority === 'critical',
  );
  check(
    'routine agents match the requested settings',
    agents.find((agent) => agent.slug === 'ceo-strategist')?.priority === 'routine' &&
      agents.find((agent) => agent.slug === 'ceo-strategist')?.frequency === 'Weekly' &&
      agents.find((agent) => agent.slug === 'finance-controller')?.priority === 'routine' &&
      agents.find((agent) => agent.slug === 'night-shift')?.frequency === 'Nightly',
  );
  check(
    'meta-agent and security-auditor are seeded with priorities',
    agents.find((agent) => agent.slug === 'meta-agent')?.priority === 'on-demand' &&
      agents.find((agent) => agent.slug === 'meta-agent')?.frequency === 'As needed' &&
      agents.find((agent) => agent.slug === 'security-auditor')?.priority === 'critical' &&
      agents.find((agent) => agent.slug === 'security-auditor')?.frequency === 'After commit',
  );
  check(
    'linkedin-scribe is seeded as a routine ghostwriter',
    agents.find((agent) => agent.slug === 'linkedin-scribe')?.name === 'LinkedIn Ghostwriter' &&
      agents.find((agent) => agent.slug === 'linkedin-scribe')?.priority === 'routine' &&
      agents.find((agent) => agent.slug === 'linkedin-scribe')?.frequency === '3 times a week',
  );

  const seededTasks = await store.listTasks();
  check(
    'every C-suite agent has a default task',
    csuiteSlugs.every((slug) => {
      const agent = agents.find((row) => row.slug === slug);
      return Boolean(agent) && seededTasks.some((task) => task.agentId === agent?.id);
    }),
  );
  check(
    'default task matches the requested name',
    seededTasks.some((task) => task.name === 'Сгенерировать ежедневный отчет по метрикам'),
  );
  check(
    'CRO agent gets the /agentic conversion audit task',
    seededTasks.some(
      (task) =>
        task.name === 'Аудит конверсии лендинга /agentic' &&
        typeof task.config.instruction === 'string' &&
        task.config.instruction.includes('/agentic'),
    ),
  );
  check(
    'LinkedIn agent gets the AI safety post task',
    seededTasks.some(
      (task) =>
        task.name === 'Сгенерировать пост про безопасность ИИ' &&
        typeof task.config.instruction === 'string' &&
        task.config.instruction.includes('Human-in-the-Loop'),
    ),
  );

  // --- Agent Command Center: промпт и история отчётов -----------------------
  const ceo = agents.find((agent) => agent.slug === 'ceo-strategist');
  if (!ceo) throw new Error('ceo-strategist is missing from the seed');
  const ceoTask = seededTasks.find((task) => task.agentId === ceo.id) ?? null;
  const executivePrompt = buildExecutivePrompt(ceo, ceoTask);
  check(
    'executive prompt names the agent and role',
    executivePrompt.system.includes('CEO-стратег') && executivePrompt.system.includes('AI executive'),
  );
  check(
    'executive prompt uses the default task instruction',
    executivePrompt.user.includes('Сгенерировать ежедневный отчет по метрикам'),
  );

  const agentRun = await store.createAgentRun({
    agentId: ceo.id,
    status: 'success',
    outputText: '# Отчёт\n\nТест',
    valueGenerated: true,
  });
  check('agent run is stored', agentRun.valueGenerated && agentRun.outputText.includes('Отчёт'));
  const agentRuns = await store.listAgentRuns({ agentId: ceo.id });
  check('agent run is listed', agentRuns.length === 1 && agentRuns[0].id === agentRun.id);
  const failedAgentRun = await store.createAgentRun({
    agentId: ceo.id,
    status: 'failed',
    outputText: '',
    valueGenerated: false,
    error: 'timeout',
  });
  const afterFailure = await store.listAgentRuns({ agentId: ceo.id });
  check(
    'failed agent run keeps the error',
    afterFailure.some((row) => row.id === failedAgentRun.id && row.error === 'timeout'),
  );

  const task = await store.createTask({
    name: 'Ночной SEO-аудит',
    agentId: agents[0].id,
    type: 'seo-audit',
    schedule: 'nightly',
    enabled: true,
    config: {},
  });
  check('task created', Boolean(task.id) && task.name === 'Ночной SEO-аудит');

  const listed = await store.listTasks();
  check('task is listed', listed.some((row) => row.id === task.id));

  const updated = await store.updateTask(task.id, { enabled: false });
  check('task toggles', updated?.enabled === false);

  const run = await store.createRun({ taskId: task.id, agentId: task.agentId, triggeredBy: 'manual' });
  check('run starts as running', run.status === 'running');
  check('running run is found', (await store.findRunningRun(task.id))?.id === run.id);

  const finished = await store.finishRun(run.id, 'success', 'готово', '# Отчёт', null);
  check('run finishes', finished?.status === 'success' && finished?.resultMd === '# Отчёт');
  check('finished run is not running', (await store.findRunningRun(task.id)) === null);

  const runs = await store.listRuns({ taskId: task.id });
  check('run history returns the run', runs.length === 1 && runs[0].id === run.id);

  await store.updateTask(task.id, { nextRunAt: '2000-01-01T00:00:00.000Z' });
  const due = await store.listDueTasks(new Date());
  check('disabled task is not due', !due.some((row) => row.id === task.id));

  await store.updateTask(task.id, { enabled: true });
  const dueAgain = await store.listDueTasks(new Date());
  check('enabled overdue task is due', dueAgain.some((row) => row.id === task.id));

  const removed = await store.deleteTask(task.id);
  check('task deletes', removed === true);
  check('deleted task is gone', (await store.getTask(task.id)) === null);
  check('runs are deleted with the task', (await store.listRuns({ taskId: task.id })).length === 0);

  // --- Обработчик SEO-аудита на реальном app/ ------------------------------
  const handlerTask = {
    ...task,
    id: 'handler-task',
    config: {},
  };
  const result = await HANDLERS['seo-audit'](handlerTask as never);
  check('seo-audit handler returns markdown', result.markdown.includes('SEO-аудит страниц app/'));
  check('seo-audit handler checks real pages', result.markdown.includes('/blog'));

  // --- Хранитель знаний: отчёт об актуальности «Обучения» -------------------
  const educationResult = await HANDLERS['education-sync']({
    ...handlerTask,
    type: 'education-sync',
    config: {},
  } as never);
  check(
    'education-sync returns freshness report',
    educationResult.markdown.includes('Обучение: отчёт об актуальности'),
  );
  check(
    'education-sync lists materials as a checklist',
    educationResult.markdown.includes('## ТЗ на обновление') &&
      educationResult.markdown.includes('content/education/'),
  );
  check(
    'education-sync summary mentions materials',
    educationResult.summary.includes('Обучение:'),
  );

  // --- Сводка обратной связи по обучению ------------------------------------
  const feedbackSummary = summarizeEducationFeedback([
    {
      doc_slug: 'troubleshooting',
      section_id: 'troubleshooting-1',
      helpful: false,
      comment: 'устарело',
      created_at: '2026-10-28T00:00:00Z',
    },
    {
      doc_slug: 'troubleshooting',
      section_id: 'troubleshooting-1',
      helpful: false,
      comment: null,
      created_at: '2026-10-27T00:00:00Z',
    },
    {
      doc_slug: 'service-render',
      section_id: 'service-render-1',
      helpful: true,
      comment: null,
      created_at: '2026-10-26T00:00:00Z',
    },
  ]);
  check(
    'feedback summary counts votes',
    feedbackSummary.helpful === 1 && feedbackSummary.unhelpful === 2,
  );
  check(
    'feedback summary groups by section',
    feedbackSummary.sections[0]?.sectionId === 'troubleshooting-1' &&
      feedbackSummary.sections[0]?.count === 2,
  );
  check(
    'feedback summary keeps comments',
    feedbackSummary.sections[0]?.comments.includes('устарело') === true,
  );
} catch (error) {
  console.error(error);
  fail++;
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
