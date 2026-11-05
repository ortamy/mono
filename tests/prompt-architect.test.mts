// «Prompt Architect» (`prompt-architect`): сид, бриф, двухфазный промпт, карта
// репозитория, бюджет контекста, миграция 076 и бэкфилл 042.
//
// Supabase в тесте не настроен: проверяется честная файловая ветка. Каталоги
// сторов — временные, иначе запуск создал бы data/agents.json и
// data/promptbooks.json в рабочем дереве.
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

process.env.MONO_AGENTS_STORE_DIR = mkdtempSync(join(tmpdir(), 'mono-prompter-agents-'));
process.env.MONO_PROMPTBOOKS_STORE_DIR = mkdtempSync(join(tmpdir(), 'mono-prompter-books-'));
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_KEY;
// Иначе `LEAD_DEVELOPER_SYNC_DOCS=0` из окружения разработчика выключил бы
// синхронизацию канона, и проверки ниже остались бы зелёными вхолостую.
delete process.env.LEAD_DEVELOPER_SYNC_DOCS;

const constants = await import('../lib/agents/prompts/prompt-architect.ts');
const registry = await import('../lib/agents/prompts/index.ts');
const store = await import('../lib/agents/store.ts');
const { buildExecutivePrompt, buildPromptWithLiveData } = await import('../lib/agents/executive.ts');
const {
  isOrchestratableAgent,
  isPromptArchitectBrief,
  NON_ORCHESTRATABLE_AGENT_SLUGS,
  PROMPT_ARCHITECT_SLUG,
} = await import('../lib/agents/types.ts');
const { buildPlanPrompt } = await import('../lib/agents/orchestrator.ts');
const { parseBriefForAgent } = await import('../lib/agents/briefs.ts');
const { stackForAgent } = await import('../lib/agents/tech-stack.ts');
const systemMap = await import('../lib/agents/system-map.ts');
const context = await import('../lib/promptbooks/context.ts');
const repoSync = await import('../lib/promptbooks/repo-sync.ts');
const promptbooks = await import('../lib/promptbooks/store.ts');

/**
 * Чтение файла с нормализацией CRLF: на Windows git выкладывает SQL с `\r\n`,
 * а константы роли в TS — с `\n`. Без нормализации сравнение «текст миграции
 * дословно совпадает с константой» падало бы только на Windows-клоне.
 */
const read = (rel: string) =>
  readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n?/g, '\n');
const MIGRATION = 'supabase/migrations/076_prompt_architect.sql';
const LEDGER = 'supabase/migrations/042_migration_guardian.sql';

try {
  /* --------------------------------- сиды --------------------------------- */

  const agents = await store.listAgents();
  const agent = agents.find((row) => row.slug === PROMPT_ARCHITECT_SLUG);
  check('prompt-architect is seeded', Boolean(agent));
  check('prompt-architect stays a worker', agent?.agentType === 'worker');
  check('prompt-architect is internal', agent?.category === 'internal');
  check('prompt-architect is on-demand', agent?.priority === 'on-demand');
  check('prompt-architect runs as needed', agent?.frequency === 'As needed');
  check('name is the requested one', agent?.name === constants.PROMPT_ARCHITECT_NAME, agent?.name);
  check(
    'description fits the system role block (400 chars)',
    typeof agent?.description === 'string' && agent.description.length <= 400,
    String(agent?.description?.length ?? -1),
  );
  check(
    'description names the job and the push',
    Boolean(
      agent?.description.includes('двухфазный') &&
        agent.description.includes('git push origin main'),
    ),
    agent?.description,
  );

  const tasks = await store.listTasks();
  const task = tasks.find((row) => row.agentSlug === PROMPT_ARCHITECT_SLUG);
  check('prompt-architect has a default task', Boolean(task));
  check('default task is manual', task?.type === 'manual' && task?.schedule === 'manual');
  check('task keeps the human name', task?.name === constants.PROMPT_ARCHITECT_TASK_NAME);

  const instruction = typeof task?.config.instruction === 'string' ? task.config.instruction : '';
  check(
    'instruction fits manualConfigSchema (1000 chars)',
    instruction.length > 0 && instruction.length <= 1000,
    String(instruction.length),
  );
  check('instruction names the next migration', instruction.includes('076'));
  check(
    'instruction names the final push',
    instruction.includes('git push origin main'),
  );
  check(
    'instruction forbids writing code and applying migrations',
    instruction.includes('Не пиши код') && instruction.includes('не применяй миграции'),
  );

  /* ------------------------------- реестр ролей ---------------------------- */

  check('registry exposes the prompt spec', Boolean(registry.rolePromptFor(PROMPT_ARCHITECT_SLUG)));
  check('registry exposes the seed', Boolean(registry.roleSeedFor(PROMPT_ARCHITECT_SLUG)));
  const spec = registry.ROLE_PROMPTS[PROMPT_ARCHITECT_SLUG];
  check(
    'answer budget is larger than the board report',
    (spec?.maxTokens ?? 0) >= 4800,
    String(spec?.maxTokens ?? -1),
  );
  check(
    'temperature is below the report default',
    (spec?.temperature ?? 1) < 0.6,
    String(spec?.temperature ?? -1),
  );

  /* -------------------------------- промпт -------------------------------- */

  const brief = {
    idea: 'Хочу, чтобы владелец клиники сам подключал виджет и платил картой без менеджера',
    constraints: 'без новых зависимостей и без правок биллинга',
  };
  const prompt = buildExecutivePrompt(agent!, task ?? null, null, brief);
  check('prompt is the prompt-architect prompt', prompt.system.includes('Prompt Architect'));
  check('prompt keeps the shared format anchor', prompt.system.includes('Формат ответа'));
  check(
    'prompt is not the board report',
    !prompt.system.includes('Структура отчёта: `## Сводка`') &&
      !prompt.system.includes('Максимум ~450 слов'),
  );
  const missingSections = constants.PROMPT_ARCHITECT_REQUIRED_SECTIONS.filter(
    (section: string) => !prompt.system.includes(section),
  );
  check('prompt defines every required section', missingSections.length === 0, missingSections.join(','));
  check(
    'prompt names both phases verbatim',
    prompt.system.includes('## PHASE 1 — INVESTIGATION') &&
      prompt.system.includes('## PHASE 2 — EXECUTION'),
  );
  check(
    'prompt ends the contract with the plain push command',
    prompt.system.includes('git push origin main'),
  );
  check('prompt names the next migration', prompt.system.includes('076'));
  check(
    'prompt names the migration ledger trap',
    prompt.system.includes('042_migration_guardian'),
  );
  check(
    'prompt names the untrusted data blocks',
    prompt.system.includes('KNOWLEDGE_FILE') && prompt.system.includes('SYSTEM_MAP'),
  );
  check('prompt keeps the untrusted-data rule', prompt.system.includes('wrapUntrusted'));
  check(
    'prompt distinguishes the role from lead-developer',
    prompt.system.includes('lead-developer'),
  );
  check(
    'brief goes in as untrusted data',
    prompt.user.includes('<<<BRIEF_START>>>') &&
      prompt.user.includes(brief.idea) &&
      prompt.user.includes(brief.constraints),
  );
  check(
    'instruction goes in as untrusted data',
    prompt.user.includes('<<<TASK_INSTRUCTION_START>>>') &&
      prompt.user.includes('Двухфазный промпт'),
  );

  const noBrief = buildExecutivePrompt(agent!, task ?? null, null, null);
  check(
    'missing brief is stated honestly',
    noBrief.user.includes('<<<BRIEF_START>>>') && noBrief.user.includes('Бриф не задан'),
  );
  check(
    'wrong-shaped brief is ignored',
    !buildExecutivePrompt(agent!, task ?? null, null, {
      featureRequest: 'Разработать Agent Marketplace — витрина агентов',
    }).user.includes('Запрос на фичу'),
  );

  /* --------------------------- страховка полноты -------------------------- */

  const incomplete = '# DSH Prompt: Витрина\n\n## PHASE 1 — INVESTIGATION\nПрочитать канон.';
  const guarded = constants.ensurePromptArchitectSections(incomplete);
  check('section guard prepends the warning', guarded.startsWith('> ⚠️ Промпт неполный'));
  check(
    'section guard names the missing sections',
    guarded.includes('## PHASE 2') && guarded.includes('git push origin main'),
  );
  check('section guard keeps the report', guarded.includes(incomplete));
  check(
    'section guard is idempotent',
    constants.ensurePromptArchitectSections(guarded) === guarded,
  );
  const complete = [
    '# DSH Prompt: Витрина',
    ...constants.PROMPT_ARCHITECT_REQUIRED_SECTIONS,
    'Текст промпта.',
  ].join('\n\n');
  check(
    'section guard keeps a complete prompt untouched',
    constants.ensurePromptArchitectSections(complete) === complete,
  );
  check('section guard does not invent text', constants.ensurePromptArchitectSections('   ') === '');

  /* --------------------------------- брифы -------------------------------- */

  const okBrief = parseBriefForAgent(PROMPT_ARCHITECT_SLUG, brief);
  check('idea brief parses for its slug', okBrief.ok === true);
  check(
    'parsed brief keeps the idea',
    okBrief.ok && okBrief.brief?.idea === brief.idea,
  );
  check(
    'the brief type-guard accepts the same shape',
    isPromptArchitectBrief(brief),
  );
  const shortBrief = parseBriefForAgent(PROMPT_ARCHITECT_SLUG, { idea: 'кнопка' });
  check('short idea is rejected', shortBrief.ok === false, shortBrief.ok ? '' : shortBrief.error);
  const leadBrief = parseBriefForAgent(PROMPT_ARCHITECT_SLUG, {
    featureRequest: 'Разработать Agent Marketplace — витрина агентов и подписка',
  });
  check('lead-developer brief is rejected for prompt-architect', leadBrief.ok === false);
  const scoutBrief = parseBriefForAgent(PROMPT_ARCHITECT_SLUG, {
    industry: 'Стоматологии',
    city: 'Тбилиси',
  });
  check('scout brief is rejected for prompt-architect', scoutBrief.ok === false);
  const wrongSlug = parseBriefForAgent('lead-developer', brief);
  check('idea brief is rejected for lead-developer', wrongSlug.ok === false);
  const noBriefParse = parseBriefForAgent(PROMPT_ARCHITECT_SLUG, null);
  check(
    'absent brief is not an error',
    noBriefParse.ok === true && noBriefParse.brief === null,
  );

  /* ----------------------------- модалка брифа --------------------------- */

  const MODAL = 'components/admin/agents/prompt-architect-brief-modal.tsx';
  check('brief modal exists', existsSync(new URL(`../${MODAL}`, import.meta.url)));
  const modal = existsSync(new URL(`../${MODAL}`, import.meta.url)) ? read(MODAL) : '';
  check(
    'modal imports only types from the shared agent types',
    modal.includes("import type { AgentSummary, PromptArchitectBrief } from '@/lib/agents/types';"),
  );
  check(
    'modal never pulls the server role module into the bundle',
    !/from\s+'@\/lib\/ai-agents\/prompts/.test(modal) && !/from\s+'node:/.test(modal),
  );
  check(
    'modal caps both fields at the server limits',
    modal.includes('maxLength={2000}') && modal.includes('maxLength={500}'),
  );
  check(
    'modal refuses an idea shorter than the schema minimum',
    modal.includes('trimmedIdea.length < 10') && modal.includes('copy.invalid'),
  );
  check(
    'modal sends optional constraints only when filled',
    modal.includes('...(constraints.trim() ? { constraints: constraints.trim() } : {})'),
  );
  check(
    'modal takes its copy from the admin dictionary',
    modal.includes('t.agents.promptArchitect'),
  );
  check(
    'modal has no emoji',
    !/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(modal),
  );

  const adminI18n = read('lib/admin-i18n.ts');
  check(
    'admin dictionary declares the role copy in the interface and both locales',
    (adminI18n.match(/promptArchitect: \{/g) ?? []).length === 3,
    String((adminI18n.match(/promptArchitect: \{/g) ?? []).length),
  );
  check(
    'both locales ship the same idea and constraints labels',
    (adminI18n.match(/ideaLabel: /g) ?? []).length >= 3 &&
      (adminI18n.match(/constraintsLabel: /g) ?? []).length >= 3,
  );

  /* ------------------------------ оркестратор ----------------------------- */

  check(
    'prompt-architect is listed as non-orchestratable',
    (NON_ORCHESTRATABLE_AGENT_SLUGS as readonly string[]).includes(PROMPT_ARCHITECT_SLUG),
  );
  check('prompt-architect is not orchestratable', agent ? !isOrchestratableAgent(agent) : false);
  const planPrompt = buildPlanPrompt('Построить витрину агентов', agents);
  check(
    'plan prompt never offers prompt-architect as a step',
    Boolean(agent) &&
      !planPrompt.user.includes(agent!.id) &&
      !planPrompt.user.includes(PROMPT_ARCHITECT_SLUG),
  );

  /* --------------------------- стек и бюджет контекста -------------------- */

  const stack = stackForAgent(PROMPT_ARCHITECT_SLUG);
  check(
    'passport shows the canon files as the source',
    stack.tools.includes('knowledge-files') && stack.model === 'text' && stack.output === 'report',
    stack.tools.join(','),
  );
  const budget = context.budgetForAgentSlug(PROMPT_ARCHITECT_SLUG);
  check(
    'prompt-architect has its own wide context budget',
    budget.maxChars === constants.PROMPT_ARCHITECT_CONTEXT_MAX_CHARS &&
      budget.chunksPerFile === constants.PROMPT_ARCHITECT_CHUNKS_PER_FILE,
    `${budget.maxChars}/${budget.chunksPerFile}`,
  );
  check(
    'context budget is larger than lead-developer',
    budget.maxChars > context.budgetForAgentSlug('lead-developer').maxChars,
    String(budget.maxChars),
  );
  check(
    'other roles keep the shared context budget',
    context.budgetForAgentSlug('operator').maxChars === context.FILE_CONTEXT_MAX_CHARS,
  );

  /* ------------------------------ карта репозитория ------------------------ */

  const sample = [
    '# Канон',
    '## 1. Карта системы',
    'Пути: lib/agents/store.ts и lib/promptbooks/context.ts.',
    '## 2. Схема данных',
    'Роут app/api/admin/agents/run/route.ts, панель components/admin/agents-panel.tsx.',
    'Чужие слова: openai/gpt-4o и myapp/zzz.ts.',
  ].join('\n');
  const parts = systemMap.parseSystemMap(sample);
  check('map keeps section headings', parts.headings.length === 2, parts.headings.join(' | '));
  check(
    'map collects paths from the canon',
    parts.paths.includes('lib/agents/store.ts') &&
      parts.paths.includes('app/api/admin/agents/run/route.ts') &&
      parts.paths.includes('components/admin/agents-panel.tsx'),
    parts.paths.join(','),
  );
  check(
    'map ignores foreign path-like words',
    !parts.paths.some((path: string) => path.startsWith('openai/') || path.startsWith('app/zzz')),
    parts.paths.join(','),
  );
  check('map paths are unique and sorted', parts.paths.join(',') === [...new Set(parts.paths)].sort().join(','));

  const map = systemMap.extractSystemMap(sample);
  check(
    'map renders sections and path inventory',
    map.includes('### Разделы канона') && map.includes('### Пути, упомянутые в каноне'),
  );
  const longCanon = [
    '## 1. Раздел',
    ...Array.from({ length: 60 }, (_unused, index) => `lib/module-${index}/file.ts`),
  ].join('\n');
  const tightMap = systemMap.extractSystemMap(longCanon, 400);
  check(
    'map tells the model when it was truncated',
    tightMap.includes('Карта обрезана'),
    String(tightMap.length),
  );
  check('empty map renders nothing', systemMap.renderSystemMapBlock('') === '');
  check(
    'map goes in as untrusted data',
    systemMap.renderSystemMapBlock('lib/a.ts').includes('<<<SYSTEM_MAP_START>>>'),
  );

  const realMap = systemMap.buildSystemMap();
  check(
    'real repository map is not empty',
    realMap.length > 1_000 && realMap.includes('### Разделы канона'),
    String(realMap.length),
  );
  check(
    'real repository map knows the key layers',
    realMap.includes('lib/agents/') && realMap.includes('app/api/'),
  );

  /* ------------------------- промпт с живым контекстом --------------------- */

  repoSync.resetRepoDocSyncCache();
  const live = await buildPromptWithLiveData(agent!, task ?? null, null, brief);
  check('live prompt keeps the idea brief', live.user.includes('<<<BRIEF_START>>>'));
  check(
    'live prompt carries the canonical files',
    live.user.includes('<<<KNOWLEDGE_FILE_START>>>') &&
      live.user.includes('ARCHITECTURE.md'),
  );
  check(
    'live prompt reports the knowledge telemetry',
    typeof live.knowledge === 'object' && (live.knowledge?.files ?? 0) >= 1,
    String(live.knowledge?.files ?? -1),
  );
  check(
    'live prompt prefixes the repository map',
    live.user.includes('<<<SYSTEM_MAP_START>>>') &&
      live.user.indexOf('<<<SYSTEM_MAP_START>>>') <
        live.user.indexOf('<<<KNOWLEDGE_FILE_START>>>'),
  );
  check(
    'live prompt stays inside the role context budget',
    (live.knowledge?.chars ?? 0) <= constants.PROMPT_ARCHITECT_CONTEXT_MAX_CHARS,
    String(live.knowledge?.chars ?? -1),
  );

  const canonCards = await promptbooks.listPromptbooksForAgent(PROMPT_ARCHITECT_SLUG);
  check(
    'the role is bound to the canonical promptbook card',
    canonCards.some((card: { agentSlugs: string[] }) =>
      card.agentSlugs.includes(PROMPT_ARCHITECT_SLUG),
    ),
    canonCards.map((card: { title: string }) => card.title).join(','),
  );

  /* -------------------------------- миграция ------------------------------ */

  const migrationExists = existsSync(new URL(`../${MIGRATION}`, import.meta.url));
  check('migration 076 exists', migrationExists);
  const sql = migrationExists ? read(MIGRATION) : '';
  check('migration 076 inserts the agent', sql.includes(`'${PROMPT_ARCHITECT_SLUG}'`));
  check(
    'migration 076 copies the name, description and instruction verbatim',
    sql.includes(constants.PROMPT_ARCHITECT_NAME) &&
      sql.includes(constants.PROMPT_ARCHITECT_DESCRIPTION) &&
      sql.includes(constants.PROMPT_ARCHITECT_TASK_NAME) &&
      sql.includes(constants.PROMPT_ARCHITECT_INSTRUCTION),
  );
  check(
    'migration 076 normalizes the row after insert',
    sql.includes("category = 'internal'") &&
      sql.includes("priority = 'on-demand'") &&
      sql.includes("agent_type = 'worker'"),
  );
  check(
    'migration 076 seeds the manual task once',
    sql.includes('jsonb_build_object') && sql.includes('where not exists'),
  );
  check(
    'migration 076 binds the role to the existing canon card',
    sql.includes("array['prompt-architect']") && !sql.includes('insert into public.promptbooks'),
  );
  check(
    'migration 076 self-records in applied_migrations',
    sql.includes("'076', '076_prompt_architect'"),
  );
  check(
    'guardian ledger lists 076',
    read(LEDGER).includes("('076', '076_prompt_architect')"),
  );
} catch (error) {
  fail++;
  console.log('FAIL unexpected', error);
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
