// Задачи агентов: расписания, валидация config и файловый стор.
// Supabase в тестах не настроен, поэтому проверяется fallback-ветка.
import { mkdtempSync, writeFileSync } from 'node:fs';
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
// Метрики executive-агентов читают заявки и платежи. Уводим оба стора в
// временную папку, иначе тест зависел бы от реальных data/leads.json и
// data/payments.json и падал бы при любом новом лиде на машине разработчика.
process.env.MONO_LEADS_STORE = join(dir, 'leads.json');
process.env.MONO_PAYMENTS_STORE = join(dir, 'payments.json');
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_KEY;

const { computeNextRunAt, isDue, scheduleLabel } = await import('../lib/agents/schedule.ts');
const {
  parseTaskConfig,
  createTaskSchema,
  TASK_TYPES,
  isVisualAuditAgent,
  isOrchestratableAgent,
  STUB_AGENT_SLUGS,
} = await import('../lib/agents/types.ts');
const { HANDLERS } = await import('../lib/agents/handlers.ts');
const { runDueTasks } = await import('../lib/agents/runner.ts');
const { summarizeEducationFeedback } = await import('../lib/agents/education-sync.ts');
const store = await import('../lib/agents/store.ts');
const { buildExecutivePrompt, buildPromptWithLiveData, buildVisualAuditPrompt } = await import('../lib/agents/executive.ts');
const { fetchScreenshot, parseScreenshotUrl } = await import('../lib/agents/tools/screenshot-fetcher.ts');
const { fetchBusinessMetrics } = await import('../lib/agents/tools/business-fetcher.ts');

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
  const linkedinAgent = agents.find((agent) => agent.slug === 'linkedin-scribe');
  check(
    'linkedin-scribe is seeded as a routine ghostwriter',
    linkedinAgent?.name === 'LinkedIn Ghostwriter' &&
      linkedinAgent?.priority === 'routine' &&
      linkedinAgent?.frequency === '3 times a week' &&
      Boolean(
        linkedinAgent?.description.includes('SMB') &&
          linkedinAgent?.description.includes('mid-market') &&
          linkedinAgent?.description.includes('enterprise'),
      ),
  );
  check(
    'content-scheduler is seeded as a routine editor',
    agents.find((agent) => agent.slug === 'content-scheduler')?.name === 'Контент-редактор' &&
      agents.find((agent) => agent.slug === 'content-scheduler')?.priority === 'routine' &&
      agents.find((agent) => agent.slug === 'content-scheduler')?.frequency === 'Weekly',
  );
  check(
    'visual auditors are seeded as routine agents',
    agents.find((agent) => agent.slug === 'ui-auditor')?.name === 'UI-Инспектор' &&
      agents.find((agent) => agent.slug === 'ui-auditor')?.priority === 'routine' &&
      agents.find((agent) => agent.slug === 'ui-auditor')?.frequency === 'After deploy' &&
      agents.find((agent) => agent.slug === 'ux-architect')?.name === 'UX-Архитектор' &&
      agents.find((agent) => agent.slug === 'ux-architect')?.priority === 'routine' &&
      agents.find((agent) => agent.slug === 'ux-architect')?.frequency === 'Weekly',
  );
  check(
    'only UI/UX auditors are visual',
    isVisualAuditAgent('ui-auditor') &&
      isVisualAuditAgent('ux-architect') &&
      !isVisualAuditAgent('ceo-strategist'),
  );

  const smith = agents.find((agent) => agent.slug === 'visual-prompt-smith');
  check(
    'visual-prompt-smith is seeded as an internal routine worker',
    smith?.name === 'Visual Prompt Smith' &&
      smith?.category === 'internal' &&
      smith?.agentType === 'worker' &&
      smith?.priority === 'routine' &&
      smith?.frequency === 'As needed',
    JSON.stringify(smith),
  );

  // Роль-переводчик живёт только в инструкции задачи, поэтому проверяем и
  // карточку агента, и то, что промпт действительно доходит до раннера.
  const translator = agents.find((agent) => agent.slug === 'value-translator');
  check(
    'value-translator is seeded as an internal routine worker',
    translator?.name === 'Business Value Translator' &&
      translator?.category === 'internal' &&
      translator?.agentType === 'worker' &&
      translator?.priority === 'routine' &&
      translator?.frequency === 'As needed' &&
      Boolean(translator?.description.includes('экономия времени, денег и снижение рисков')),
    JSON.stringify(translator),
  );

  // Phase 2 (миграция 075): девять ролей из заглушек стали рабочими агентами.
  // Проверяем стык, который ломается молча: карточка в сиде, отсутствие в
  // STUB_AGENT_SLUGS (иначе кнопка «Запустить» останется заблокированной) и
  // клиентские роли — вне планов оркестратора (у плана нет accountId).
  const coreRoleSlugs = [
    'video-creator',
    'video-scripter',
    'email-hunter',
    'case-study-writer',
    'invoice-collector',
    'onboarding-specialist',
    'product-manager',
    'client-hr-hunter',
    'client-aeo-auditor',
  ];
  const brokenCoreRoles = coreRoleSlugs.filter((slug) => {
    const agent = agents.find((row) => row.slug === slug);
    if (!agent) return true;
    const client = slug.startsWith('client-');
    return !(
      agent.agentType === 'worker' &&
      agent.status === 'idle' &&
      agent.category === (client ? 'client' : 'internal') &&
      (agent.priority === 'on-demand' ||
        (slug === 'client-aeo-auditor' && agent.priority === 'routine'))
    );
  });
  check('core roles are seeded as working agents', brokenCoreRoles.length === 0, brokenCoreRoles.join(','));
  check(
    'core roles are no longer stubs',
    coreRoleSlugs.every((slug) => !STUB_AGENT_SLUGS.includes(slug)),
  );
  check(
    'client core roles stay out of orchestrator plans',
    ['client-hr-hunter', 'client-aeo-auditor'].every((slug) => {
      const agent = agents.find((row) => row.slug === slug);
      return agent ? !isOrchestratableAgent(agent) : false;
    }),
  );
  check(
    'the video role is no longer announced as work in progress',
    !/В разработке \(Phase [0-9]\)/.test(
      agents.find((row) => row.slug === 'video-creator')?.description ?? '',
    ),
  );

  const seededTasks = await store.listTasks();
  check(
    'every core role has a default manual task',
    coreRoleSlugs.every((slug) => {
      const agent = agents.find((row) => row.slug === slug);
      if (!agent) return false;
      const task = seededTasks.find((row) => row.agentId === agent.id);
      return Boolean(task) && task?.type === 'manual' && task?.schedule === 'manual';
    }),
  );
  check(
    'core role instructions fit the 1000-char task limit',
    coreRoleSlugs.every((slug) => {
      const agent = agents.find((row) => row.slug === slug);
      const task = seededTasks.find((row) => row.agentId === agent?.id);
      const instruction = typeof task?.config.instruction === 'string' ? task.config.instruction : '';
      return instruction.length > 0 && instruction.length <= 1000;
    }),
  );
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
    'night-shift gets the live metrics task',
    seededTasks.some(
      (task) =>
        task.agentSlug === 'night-shift' &&
        typeof task.config.instruction === 'string' &&
        task.config.instruction.includes(
          'Проанализируй реальные метрики лидов, задач и оплат. Выдай 3 конкретных рекомендации',
        ),
    ),
  );
  check(
    'CEO task asks to analyze live metrics',
    seededTasks.some(
      (task) =>
        task.agentSlug === 'ceo-strategist' &&
        typeof task.config.instruction === 'string' &&
        task.config.instruction.includes('Проанализируй реальные метрики лидов, задач и оплат'),
    ),
  );
  check(
    'CRO agent gets the /agentic conversion audit task',
    seededTasks.some(
      (task) =>
        task.name === 'Аудит конверсии лендинга /ai-agents/clinics-hotels' &&
        typeof task.config.instruction === 'string' &&
        task.config.instruction.includes('/ai-agents/clinics-hotels'),
    ),
  );
  // Промпт роли — три бизнес-сегмента со своими CTA. Задача называется так же,
  // но теперь пост адресуется одному из сегментов, а не только CTO/CEO.
  const linkedinTask = seededTasks.find(
    (task) => task.agentSlug === 'linkedin-scribe' && typeof task.config.instruction === 'string',
  );
  const linkedinInstruction =
    linkedinTask && typeof linkedinTask.config.instruction === 'string'
      ? linkedinTask.config.instruction
      : '';
  check(
    'LinkedIn agent gets the 3-tier content strategy prompt',
    linkedinTask?.name === 'Сгенерировать пост про безопасность ИИ' &&
      linkedinInstruction.includes('SMB (Small Business / Local Clinics)') &&
      linkedinInstruction.includes('Mid-Market (Agencies, Multi-location, Hotels)') &&
      linkedinInstruction.includes('Enterprise (Corps)') &&
      linkedinInstruction.includes('getmono.site/for-small-business') &&
      linkedinInstruction.includes('getmono.site/agent-os') &&
      linkedinInstruction.includes('getmono.site/enterprise') &&
      linkedinInstruction.includes('The headline MUST be exactly ONE sentence.') &&
      linkedinInstruction.includes('Never use generic links'),
  );
  check(
    'LinkedIn prompt fits the manual instruction limit',
    linkedinInstruction.length > 0 && linkedinInstruction.length <= 1000,
    String(linkedinInstruction.length),
  );
  const schedulerSeedTask = seededTasks.find((task) => task.agentSlug === 'content-scheduler');
  check(
    'content-scheduler gets the publishing reminder task',
    Boolean(schedulerSeedTask) &&
      schedulerSeedTask?.name ===
        'Проверь график публикаций. Какие статьи выходят на этой неделе? Напомни мне подготовить посты для LinkedIn.' &&
      typeof schedulerSeedTask?.config.instruction === 'string' &&
      schedulerSeedTask?.config.instruction.includes('график публикаций'),
  );
  check(
    'content-scheduler task runs weekly with a first window',
    schedulerSeedTask?.schedule === 'weekly' &&
      Boolean(schedulerSeedTask?.nextRunAt) &&
      !isDue(schedulerSeedTask?.nextRunAt ?? null),
    `schedule=${schedulerSeedTask?.schedule} nextRunAt=${schedulerSeedTask?.nextRunAt}`,
  );
  check(
    'visual auditors get the getmono.site default tasks',
    seededTasks.some(
      (task) =>
        task.agentSlug === 'ui-auditor' &&
        task.name === 'Визуальный аудит главной страницы' &&
        typeof task.config.instruction === 'string' &&
        task.config.instruction.includes('Проведи визуальный аудит главной страницы (getmono.site)'),
    ) &&
      seededTasks.some(
        (task) =>
          task.agentSlug === 'ux-architect' &&
          task.name === 'Аудит конверсии главной страницы' &&
          typeof task.config.instruction === 'string' &&
          task.config.instruction.includes('Оцени главную страницу (getmono.site) на конверсию'),
      ),
  );

  check(
    'visual-prompt-smith gets the 3-prompt brand task',
    seededTasks.some(
      (task) =>
        task.agentSlug === 'visual-prompt-smith' &&
        task.name === 'Сгенерировать 3 промпта для бренд-визуала' &&
        task.schedule === 'manual' &&
        typeof task.config.instruction === 'string' &&
        task.config.instruction.includes('STRICT BRAND RULES') &&
        task.config.instruction.includes('Return exactly 3 prompts'),
    ),
  );

  const translatorTask = seededTasks.find((task) => task.agentSlug === 'value-translator');
  const translatorInstruction =
    translatorTask && typeof translatorTask.config.instruction === 'string'
      ? translatorTask.config.instruction
      : '';
  check(
    'value-translator gets the business-value prompt',
    translatorTask?.name === 'Перевести фичу на язык бизнеса' &&
      translatorTask?.schedule === 'manual' &&
      translatorInstruction.includes('Business Value Translator') &&
      translatorInstruction.includes('Never use technical jargon') &&
      translatorInstruction.includes('"So What?" framework') &&
      translatorInstruction.includes('More patients, Less admin work, No mistakes, Saving money') &&
      translatorInstruction.includes('3 punchy bullet points'),
    translatorTask?.name,
  );
  check(
    'value-translator prompt fits the manual instruction limit',
    translatorInstruction.length > 0 && translatorInstruction.length <= 1000,
    String(translatorInstruction.length),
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

  // Правила бренда — это и есть промпт роли: проверяем, что инструкция задачи
  // доходит до executive-раннера как TASK_INSTRUCTION, а не теряется.
  const smithTask = seededTasks.find((task) => task.agentId === smith?.id) ?? null;
  const smithPrompt = smith ? buildExecutivePrompt(smith, smithTask) : null;
  check(
    'visual-prompt-smith prompt carries the brand rules',
    Boolean(smithPrompt) &&
      smithPrompt?.system.includes('Visual Prompt Smith') &&
      smithPrompt?.user.includes('STRICT BRAND RULES') &&
      smithPrompt?.user.includes('NO TEXT') &&
      smithPrompt?.user.includes('Return exactly 3 prompts'),
  );

  // Та же проверка для переводчика фич: инструкция — это и есть промпт роли,
  // поэтому она обязана доехать до user-блока как TASK_INSTRUCTION.
  const translatorPrompt = translator
    ? buildExecutivePrompt(translator, translatorTask ?? null)
    : null;
  check(
    'value-translator prompt carries the business-value rules',
    Boolean(translatorPrompt) &&
      translatorPrompt?.system.includes('Business Value Translator') &&
      translatorPrompt?.user.includes('Never use technical jargon') &&
      translatorPrompt?.user.includes('3 punchy bullet points') &&
      translatorPrompt?.user.includes('business-focused bullet points'),
  );

  // Роль пишет английские буллеты, а не русский отчёт: без отдельной ветки
  // общий системный блок требовал бы «Пиши на русском» и `## Сводка`,
  // перебивая инструкцию задачи.
  check(
    'value-translator prompt is English bullets, not a Russian report',
    Boolean(translatorPrompt) &&
      translatorPrompt?.system.includes('Write in English') &&
      translatorPrompt?.system.includes('exactly 3 punchy bullet points') &&
      translatorPrompt?.system.includes('So What?') &&
      translatorPrompt?.system.includes('clinic owner or agency CEO') &&
      !translatorPrompt?.system.includes('Структура отчёта') &&
      !translatorPrompt?.system.includes('Пиши на русском') &&
      !translatorPrompt?.user.includes('Сгенерируй отчёт'),
  );

  // То же самое для LinkedIn Ghostwriter: инструкция задачи — это промпт роли,
  // поэтому сегментные CTA и правило про заголовок должны доходить до раннера.
  const linkedinPrompt = linkedinAgent
    ? buildExecutivePrompt(linkedinAgent, linkedinTask ?? null)
    : null;
  check(
    'linkedin-scribe prompt carries the segment-specific CTAs',
    Boolean(linkedinPrompt) &&
      linkedinPrompt?.system.includes('SMB') &&
      linkedinPrompt?.user.includes('getmono.site/agent-os') &&
      linkedinPrompt?.user.includes('getmono.site/enterprise') &&
      linkedinPrompt?.user.includes('The headline MUST be exactly ONE sentence.'),
  );
  // LinkedIn-роль пишет пост, а не отчёт: общий executive-промпт требовал
  // русский Markdown со структурой `## Сводка` и перебивал английскую
  // инструкцию. Проверяем, что для этого slug системный блок — про пост.
  check(
    'linkedin-scribe prompt is an English post, not a Russian report',
    Boolean(linkedinPrompt) &&
      linkedinPrompt?.system.includes('LinkedIn post') &&
      linkedinPrompt?.system.includes('Write in English') &&
      !linkedinPrompt?.system.includes('Структура отчёта') &&
      !linkedinPrompt?.system.includes('Пиши на русском') &&
      !linkedinPrompt?.user.includes('Сгенерируй отчёт'),
  );

  // --- Vision-промпт UI/UX-аудиторов ---------------------------------------
  const uiAuditor = agents.find((agent) => agent.slug === 'ui-auditor');
  if (!uiAuditor) throw new Error('ui-auditor is missing from the seed');
  const uiTask = seededTasks.find((task) => task.agentId === uiAuditor.id) ?? null;
  const visionPrompt = buildVisualAuditPrompt(uiAuditor, uiTask, 'https://cdn.microlink.io/shot.png');
  check(
    'vision prompt carries the screenshot url',
    visionPrompt.imageUrl === 'https://cdn.microlink.io/shot.png' &&
      visionPrompt.user.includes('Here is a screenshot of the website. Analyze it based on your role.'),
  );
  check(
    'vision prompt still names the role and task',
    visionPrompt.system.includes('UI-Инспектор') &&
      visionPrompt.user.includes('Проведи визуальный аудит главной страницы'),
  );

  const noImagePrompt = buildVisualAuditPrompt(uiAuditor, uiTask, null);
  check(
    'missing screenshot produces an honest fallback prompt',
    noImagePrompt.imageUrl === null &&
      noImagePrompt.user.includes('Визуальный аудит недоступен') &&
      noImagePrompt.user.includes('Не утверждай, что видел сайт'),
  );

  // --- Живые метрики business-fetcher --------------------------------------
  // Сначала пустые сторы: пустая таблица — не ошибка, счётчики честно нулевые.
  const emptyMetrics = await fetchBusinessMetrics();
  check(
    'metrics block has a header and a footer',
    emptyMetrics.startsWith('--- LIVE BUSINESS METRICS ---') &&
      emptyMetrics.endsWith('-----------------------------'),
  );
  check(
    'empty store reports zeroes instead of crashing',
    emptyMetrics.includes('New Leads (last 7 days): 0') &&
      emptyMetrics.includes('Payments (last 30 days): 0'),
  );
  check('empty store says there are no recent leads', emptyMetrics.includes('(no recent leads)'));
  const openTasksExpected = seededTasks.filter((row) => row.enabled).length;
  check(
    'open tasks counts enabled tasks',
    emptyMetrics.includes(`Open Tasks: ${openTasksExpected}`),
    String(openTasksExpected),
  );

  // Теперь фикстура: свежий лид, старый лид и один платёж.
  const nowIso = new Date().toISOString();
  const tenDaysAgo = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString();
  writeFileSync(
    process.env.MONO_LEADS_STORE as string,
    JSON.stringify([
      {
        id: '11111111-1111-4111-8111-111111111111',
        accountId: null,
        clientName: null,
        name: 'Test Lead',
        phone: '+995555000000',
        service: null,
        goal: null,
        visitDate: null,
        source: 'widget',
        status: 'new',
        notes: null,
        createdAt: nowIso,
      },
      {
        id: '22222222-2222-4222-8222-222222222222',
        accountId: null,
        clientName: null,
        name: 'Old Lead',
        phone: '+995555000001',
        service: null,
        goal: null,
        visitDate: null,
        source: 'landing',
        status: 'contacted',
        notes: null,
        createdAt: tenDaysAgo,
      },
    ]),
  );
  writeFileSync(
    process.env.MONO_PAYMENTS_STORE as string,
    JSON.stringify([
      {
        id: '33333333-3333-4333-8333-333333333333',
        accountId: '',
        plan: 'start',
        amount: 100,
        currency: 'GEL',
        paidAt: nowIso.slice(0, 10),
        method: 'card',
        createdAt: nowIso,
      },
    ]),
  );

  const liveMetrics = await fetchBusinessMetrics();
  check(
    'only the last 7 days of leads are counted',
    liveMetrics.includes('New Leads (last 7 days): 1'),
    liveMetrics,
  );
  check(
    'recent leads list source, date and status',
    liveMetrics.includes('- widget (') && liveMetrics.includes(', new)'),
  );
  check(
    'payments in the last 30 days are counted',
    liveMetrics.includes('Payments (last 30 days): 1'),
  );

  // --- Внедрение метрик в промпт executive-агента --------------------------
  const livePrompt = await buildPromptWithLiveData(ceo, ceoTask);
  check(
    'CEO prompt demands actual numbers only',
    livePrompt.user.includes(
      'You are generating a report based on these actual numbers. Do not invent data. If a metric is 0, state that.',
    ),
  );
  check(
    'CEO prompt carries the live metrics block',
    livePrompt.user.includes('<<<LIVE_BUSINESS_METRICS_START>>>') &&
      livePrompt.user.includes('--- LIVE BUSINESS METRICS ---'),
  );
  check(
    'metrics are user data, not part of the system rules',
    !livePrompt.system.includes('LIVE BUSINESS METRICS'),
  );

  const qa = agents.find((agent) => agent.slug === 'qa-inspector');
  if (!qa) throw new Error('qa-inspector is missing from the seed');
  const qaPrompt = await buildPromptWithLiveData(qa, null);
  check(
    'other roles do not receive business metrics',
    !qaPrompt.user.includes('LIVE BUSINESS METRICS') &&
      !qaPrompt.user.includes('actual numbers'),
  );

  // --- График публикаций у контент-редактора --------------------------------
  const scheduler = agents.find((agent) => agent.slug === 'content-scheduler');
  if (!scheduler) throw new Error('content-scheduler is missing from the seed');
  const schedulerTask = seededTasks.find((task) => task.agentId === scheduler.id) ?? null;
  const schedulerPrompt = await buildPromptWithLiveData(scheduler, schedulerTask);
  check(
    'content-scheduler prompt carries the live blog schedule',
    schedulerPrompt.user.includes('<<<BLOG_PUBLISH_SCHEDULE_START>>>') &&
      schedulerPrompt.user.includes('BLOG PUBLISH SCHEDULE'),
  );
  check(
    'blog schedule is user data, not part of the system rules',
    !schedulerPrompt.system.includes('BLOG PUBLISH SCHEDULE'),
  );
  check(
    'other roles do not receive the blog schedule',
    !qaPrompt.user.includes('BLOG PUBLISH SCHEDULE'),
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

  // --- Недельный автозапуск контент-редактора -------------------------------
  // Это единственный сид с schedule `weekly`, поэтому его запускает cron, а не
  // человек из карточки: в отчёт должен попасть живой график, иначе недельный
  // запуск — просто напоминание без дат.
  const schedulerRun = await HANDLERS['manual']({
    ...handlerTask,
    type: 'manual',
    agentSlug: 'content-scheduler',
    config: { instruction: 'Проверь график публикаций блога' },
  } as never);
  check(
    'content-scheduler run carries the live blog schedule',
    schedulerRun.markdown.includes('BLOG PUBLISH SCHEDULE') &&
      schedulerRun.summary.includes('График публикаций'),
    schedulerRun.summary,
  );
  check(
    'content-scheduler run keeps the instruction and checklist',
    schedulerRun.markdown.startsWith('# Контент-редактор: график публикаций') &&
      schedulerRun.markdown.includes('Проверь график публикаций блога') &&
      schedulerRun.markdown.includes('## Чек-лист выполнения'),
  );

  const plainRun = await HANDLERS['manual']({
    ...handlerTask,
    type: 'manual',
    config: { instruction: 'Ручная задача без агента' },
  } as never);
  check(
    'other manual tasks keep the plain checklist',
    plainRun.markdown.startsWith('# Ручная задача') &&
      !plainRun.markdown.includes('BLOG PUBLISH SCHEDULE') &&
      plainRun.summary === 'Ручная задача: инструкция и чек-лист готовы',
  );

  // --- Планировщик: недельная задача реально запускается ---------------------
  // Cron вызывает runDueTasks; задача должна быть подобрана, а окно — сдвинуто
  // на следующий понедельник. Без этого «weekly» остался бы подписью.
  if (!schedulerSeedTask) throw new Error('content-scheduler task is missing from the seed');
  await store.updateTask(schedulerSeedTask.id, { nextRunAt: '2000-01-01T00:00:00.000Z' });
  const dueResults = await runDueTasks(new Date());
  const dueRun = dueResults.find((row) => row.taskId === schedulerSeedTask.id);
  check(
    'scheduler picks up the weekly content task',
    dueRun?.status === 'success' && dueRun.summary.includes('График публикаций'),
    JSON.stringify(dueRun),
  );
  const afterRun = await store.getTask(schedulerSeedTask.id);
  check(
    'next window moves to the following Monday',
    Boolean(afterRun?.nextRunAt) &&
      new Date(afterRun?.nextRunAt as string).getTime() > Date.now() &&
      new Date(afterRun?.nextRunAt as string).getUTCDay() === 1,
    String(afterRun?.nextRunAt),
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

// --- Скриншот для vision-модели (сеть подменяется) -------------------------
// Отдельный try: этот раздел не зависит от файлового стора, поэтому падение
// здесь не должно маскировать результаты предыдущих проверок.
const originalFetch = globalThis.fetch;
try {
  let requestedUrl = '';
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    requestedUrl =
      typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    return new Response(
      JSON.stringify({
        status: 'success',
        data: { screenshot: { url: 'https://cdn.microlink.io/shot.png' } },
      }),
      { status: 200 },
    );
  }) as typeof fetch;

  const shot = await fetchScreenshot('https://getmono.site');
  check('screenshot fetcher returns the direct image url', shot === 'https://cdn.microlink.io/shot.png', shot);

  const endpoint = new URL(requestedUrl);
  check(
    'microlink request carries url, screenshot and meta params',
    endpoint.origin === 'https://api.microlink.io' &&
      endpoint.searchParams.get('url') === 'https://getmono.site' &&
      endpoint.searchParams.get('screenshot') === 'true' &&
      endpoint.searchParams.get('meta') === 'false',
    requestedUrl,
  );

  let payloadError = '';
  try {
    parseScreenshotUrl({ status: 'fail', message: 'rate limited  ' });
  } catch (error) {
    payloadError = error instanceof Error ? error.message : '';
  }
  check('microlink failure message is surfaced', payloadError.includes('rate limited'), payloadError);

  let schemeError = '';
  try {
    parseScreenshotUrl({ data: { screenshot: { url: 'javascript:alert(1)' } } });
  } catch (error) {
    schemeError = error instanceof Error ? error.message : '';
  }
  check('non-http screenshot url is rejected', schemeError.includes('недопустимой схемой'), schemeError);

  globalThis.fetch = (async () => new Response('quota', { status: 429 })) as typeof fetch;
  let httpError = '';
  try {
    await fetchScreenshot('https://getmono.site');
  } catch (error) {
    httpError = error instanceof Error ? error.message : '';
  }
  check('microlink http error is clear', httpError === 'Microlink HTTP 429', httpError);
} catch (error) {
  console.error(error);
  fail++;
} finally {
  globalThis.fetch = originalFetch;
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
