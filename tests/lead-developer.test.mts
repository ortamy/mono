// «Ведущий разработчик» (`lead-developer`): сиды, канон репозитория, промпт-ТЗ,
// бриф, бюджет контекста, миграция 063 и бэкфилл 042.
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

process.env.MONO_AGENTS_STORE_DIR = mkdtempSync(join(tmpdir(), 'mono-lead-dev-agents-'));
process.env.MONO_PROMPTBOOKS_STORE_DIR = mkdtempSync(join(tmpdir(), 'mono-lead-dev-books-'));
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_KEY;
// Иначе `LEAD_DEVELOPER_SYNC_DOCS=0` из окружения разработчика выключил бы
// синхронизацию канона, и проверки ниже остались бы зелёными вхолостую.
delete process.env.LEAD_DEVELOPER_SYNC_DOCS;

const constants = await import('../lib/agents/lead-developer.ts');
const store = await import('../lib/agents/store.ts');
const { buildExecutivePrompt, buildPromptWithLiveData } = await import('../lib/agents/executive.ts');
const { isOrchestratableAgent } = await import('../lib/agents/types.ts');
const { buildPlanPrompt } = await import('../lib/agents/orchestrator.ts');
const { parseBriefForAgent } = await import('../lib/agents/briefs.ts');
const context = await import('../lib/promptbooks/context.ts');
const repoContext = await import('../lib/promptbooks/repo-context.ts');
const repoSync = await import('../lib/promptbooks/repo-sync.ts');
const promptbooks = await import('../lib/promptbooks/store.ts');

/**
 * Чтение файла с нормализацией CRLF: на Windows git выкладывает SQL с `\r\n`,
 * а константы роли в TS — с `\n`. Без нормализации сравнение «текст миграции
 * дословно совпадает с константой» падало бы только на Windows-клоне.
 */
const read = (rel: string) =>
  readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n?/g, '\n');
const MIGRATION = 'supabase/migrations/063_lead_developer.sql';

/** Документ-канон для проверки бюджета: заметно длиннее одного куска. */
function bigDoc(id: string, paragraphs: number): { id: string; name: string; content: string } {
  const body = Array.from(
    { length: paragraphs },
    (_unused, index) =>
      `## Раздел ${index + 1}\n\n${'Agent Marketplace: витрина агентов и подписка. '.repeat(20)}\n\n${'Схема данных, серверные роуты и соглашения проекта. '.repeat(10)}`,
  ).join('\n\n');
  return { id, name: `${id}.md`, content: body };
}

try {
  /* --------------------------------- сиды --------------------------------- */

  const agents = await store.listAgents();
  const agent = agents.find((row) => row.slug === constants.LEAD_DEVELOPER_SLUG);
  check('lead-developer is seeded', Boolean(agent));
  check('lead-developer stays a worker', agent?.agentType === 'worker');
  check('lead-developer is internal', agent?.category === 'internal');
  check('lead-developer is on-demand', agent?.priority === 'on-demand');
  check('lead-developer runs as needed', agent?.frequency === 'As needed');
  check('name is the requested one', agent?.name === 'Ведущий разработчик', agent?.name);
  check(
    'description fits the system role block (400 chars)',
    typeof agent?.description === 'string' && agent.description.length <= 400,
    String(agent?.description?.length ?? -1),
  );
  check(
    'description names the job',
    Boolean(
      agent?.description.includes('техническое задание') && agent.description.includes('DSH'),
    ),
    agent?.description,
  );

  const tasks = await store.listTasks();
  const task = tasks.find((row) => row.agentSlug === constants.LEAD_DEVELOPER_SLUG);
  check('lead-developer has a default task', Boolean(task));
  check('default task is manual', task?.type === 'manual' && task?.schedule === 'manual');
  check('task keeps the human name', task?.name === constants.LEAD_DEVELOPER_TASK_NAME);

  const instruction = typeof task?.config.instruction === 'string' ? task.config.instruction : '';
  check(
    'instruction fits manualConfigSchema (1000 chars)',
    instruction.length > 0 && instruction.length <= 1000,
    String(instruction.length),
  );
  check('instruction names the next migration', instruction.includes('064'));
  check('instruction names the marketplace backlog', instruction.includes('Agent Marketplace'));
  check(
    'instruction forbids writing code and applying migrations',
    instruction.includes('Не пиши код') && instruction.includes('не применяй миграции'),
  );

  /* ------------------------ синхронизация канона -------------------------- */

  repoContext.REPO_DOCS.forEach((doc: { name: string; path: string }) => {
    check(
      `repo doc ${doc.name} exists at ${doc.path}`,
      existsSync(new URL(`../${doc.path}`, import.meta.url)),
    );
  });

  repoSync.resetRepoDocSyncCache();
  const sync = await repoSync.syncRepoDocsToPromptbook({ force: true });
  check('repo doc sync succeeds', sync.ok === true, sync.error ?? '');
  check('repo doc sync found the canon card', Boolean(sync.cardId));
  const architecture = sync.files.find((file: { name: string }) => file.name === 'ARCHITECTURE.md');
  const handoff = sync.files.find((file: { name: string }) => file.name === 'HANDOFF.md');
  check('sync creates ARCHITECTURE.md', architecture?.action === 'created', architecture?.action);
  check('sync creates HANDOFF.md', handoff?.action === 'created', handoff?.action);
  check(
    'sync reports real character counts',
    typeof architecture?.chars === 'number' && architecture.chars > 10_000,
    String(architecture?.chars),
  );

  repoSync.resetRepoDocSyncCache();
  const secondSync = await repoSync.syncRepoDocsToPromptbook({ force: true });
  check('second sync succeeds', secondSync.ok === true, secondSync.error ?? '');
  check(
    'second sync writes nothing',
    secondSync.files.every((file: { action: string }) => file.action === 'unchanged'),
    secondSync.files.map((file: { action: string }) => file.action).join(','),
  );

  const agentContext = await context.buildAgentFileContext('lead-developer', 'Agent Marketplace');
  check(
    'agent context reads the synced canon',
    agentContext.block.includes('ARCHITECTURE.md') && agentContext.block.includes('HANDOFF.md'),
    `${agentContext.files} files / ${agentContext.chars} chars`,
  );
  check('agent context is untrusted data', agentContext.block.includes('<<<KNOWLEDGE_FILE_START>>>'));
  check(
    'agent context uses the widened budget',
    agentContext.chars > 6_000,
    String(agentContext.chars),
  );

  const cardId = sync.cardId as string;
  const files = await promptbooks.getPromptbookFilesWithContent([cardId]);
  const firstFile = files.find((file) => file.name === 'ARCHITECTURE.md');
  check('canon card keeps file records', files.length >= 2, String(files.length));
  if (firstFile) {
    const updated = await promptbooks.updatePromptbookFile(cardId, firstFile.id, {
      content: '# Обновлённый канон\n\nAgent Marketplace: витрина агентов.',
    });
    check('updatePromptbookFile returns the record', Boolean(updated));
    const after = await promptbooks.getPromptbookFilesWithContent([cardId]);
    const changed = after.find((file) => file.name === 'ARCHITECTURE.md');
    check(
      'updated content is readable back',
      Boolean(changed?.content.includes('Обновлённый канон')),
      String(changed?.content.length ?? -1),
    );
  }

  /* ---------------------------- карточка промптбука ------------------------ */

  const cards = await promptbooks.listPromptbooksForAgent(constants.LEAD_DEVELOPER_SLUG);
  const canonCard = cards.find(
    (card: { title: string }) => card.title === repoContext.REPO_CONTEXT_TITLE,
  );
  check('lead-developer has the canon promptbook card', Boolean(canonCard), cards.map((card: { title: string }) => card.title).join(','));
  check(
    'canon card is bound to the role',
    Boolean(canonCard?.agentSlugs.includes(constants.LEAD_DEVELOPER_SLUG)),
    (canonCard?.agentSlugs ?? []).join(','),
  );

  /* -------------------------------- промпт -------------------------------- */

  const brief = {
    featureRequest: 'Разработать Agent Marketplace — витрина агентов и подписка',
    constraints: 'без новых зависимостей',
  };
  const prompt = buildExecutivePrompt(agent!, task ?? null, null, brief);
  check('prompt is the lead-developer prompt', prompt.system.includes('Lead Developer'));
  check(
    'prompt is not the board report',
    !prompt.system.includes('Структура отчёта: `## Сводка`') &&
      !prompt.system.includes('Максимум ~450 слов'),
  );
  const missingSections = constants.LEAD_DEVELOPER_REQUIRED_SECTIONS.filter(
    (section: string) => !prompt.system.includes(section),
  );
  check(
    'prompt defines every required section',
    missingSections.length === 0,
    missingSections.join(','),
  );
  check(
    'prompt keeps the format anchors',
    prompt.system.includes('## 4. Файлы') &&
      prompt.system.includes('## 5. Миграции') &&
      prompt.system.includes('## 6. API') &&
      prompt.system.includes('## 7. UI') &&
      prompt.system.includes('## 10. Критерии приёмки') &&
      prompt.system.includes('## 12. Phase 2 Backlog'),
  );
  check(
    'prompt carries the marketplace backlog item',
    prompt.system.includes('Разработать Agent Marketplace (Phase 5 Vision)'),
  );
  check('prompt names the next migration', prompt.system.includes('064'));
  check(
    'prompt names the migration ledger trap',
    prompt.system.includes('042_migration_guardian'),
  );
  check('prompt addresses DSH', prompt.system.includes('DSH'));
  check('prompt keeps the untrusted-data rule', prompt.system.includes('wrapUntrusted'));
  check(
    'prompt distinguishes the role from cto-architect',
    prompt.system.includes('cto-architect'),
  );
  check(
    'brief goes in as untrusted data',
    prompt.user.includes('<<<BRIEF_START>>>') &&
      prompt.user.includes(brief.featureRequest) &&
      prompt.user.includes(brief.constraints),
  );
  check(
    'instruction goes in as untrusted data',
    prompt.user.includes('<<<TASK_INSTRUCTION_START>>>') &&
      prompt.user.includes('Следующий номер миграции — 064'),
  );

  const noBrief = buildExecutivePrompt(agent!, task ?? null, null, null);
  check(
    'missing brief is stated honestly',
    noBrief.user.includes('<<<BRIEF_START>>>') && noBrief.user.includes('Бриф не задан'),
  );
  check(
    'lead-developer ignores a brief of the wrong shape',
    !buildExecutivePrompt(agent!, task ?? null, null, {
      industry: 'Стоматологии',
      city: 'Тбилиси',
    }).user.includes('Запрос на фичу:'),
  );

  const live = await buildPromptWithLiveData(agent!, task ?? null, null, brief);
  check('live prompt keeps the brief', live.user.includes('<<<BRIEF_START>>>'));
  check(
    'live prompt reports the knowledge telemetry',
    typeof live.knowledge === 'object' && (live.knowledge?.files ?? 0) >= 1,
    String(live.knowledge?.files ?? -1),
  );

  const operator = agents.find((row) => row.slug === 'operator');
  if (operator) {
    const otherPrompt = buildExecutivePrompt(operator, null);
    check(
      'other agents do not get the spec prompt',
      !otherPrompt.system.includes('Phase 2 Backlog') &&
        !otherPrompt.system.includes('## 10. Критерии приёмки'),
    );
  }

  /* --------------------------- страховка полноты -------------------------- */

  const incomplete = '# ТЗ: Витрина\n\n## 1. Задача и результат\nПостроить витрину агентов.';
  const guarded = constants.ensureLeadDeveloperSections(incomplete);
  check('section guard prepends the warning', guarded.startsWith('> ⚠️ ТЗ неполное'));
  check(
    'section guard names the missing sections',
    guarded.includes('Миграции') && guarded.includes('Критерии приёмки'),
  );
  check('section guard keeps the report', guarded.includes(incomplete));
  check(
    'section guard is idempotent',
    constants.ensureLeadDeveloperSections(guarded) === guarded,
  );
  const complete = [
    '# ТЗ: Витрина',
    ...constants.LEAD_DEVELOPER_REQUIRED_SECTIONS,
    'Текст задания.',
  ].join('\n\n');
  check(
    'section guard keeps a complete spec untouched',
    constants.ensureLeadDeveloperSections(complete) === complete,
  );
  check('section guard does not invent text', constants.ensureLeadDeveloperSections('   ') === '');

  /* ------------------------------- константы ------------------------------ */

  check(
    'answer budget is larger than the board report',
    constants.LEAD_DEVELOPER_MAX_TOKENS > 3000,
    String(constants.LEAD_DEVELOPER_MAX_TOKENS),
  );
  check(
    'temperature is below the report default',
    constants.LEAD_DEVELOPER_TEMPERATURE < 0.6,
    String(constants.LEAD_DEVELOPER_TEMPERATURE),
  );
  check(
    'context budget is larger than the shared one',
    constants.LEAD_DEVELOPER_CONTEXT_MAX_CHARS > context.FILE_CONTEXT_MAX_CHARS,
    String(constants.LEAD_DEVELOPER_CONTEXT_MAX_CHARS),
  );
  check(
    'chunks per file are above the shared limit',
    constants.LEAD_DEVELOPER_CHUNKS_PER_FILE > context.FILE_CHUNKS_PER_FILE,
    String(constants.LEAD_DEVELOPER_CHUNKS_PER_FILE),
  );
  check(
    'next migration is named',
    constants.LEAD_DEVELOPER_NEXT_MIGRATION === '064',
    constants.LEAD_DEVELOPER_NEXT_MIGRATION,
  );
  check(
    'backlog contains the marketplace gate',
    constants.buildPhase2Backlog().includes('Agent Marketplace') &&
      constants.LEAD_DEVELOPER_BACKLOG.length > 0,
  );

  /* --------------------------------- брифы -------------------------------- */

  const okBrief = parseBriefForAgent('lead-developer', brief);
  check('lead brief parses for its slug', okBrief.ok === true);
  check(
    'parsed brief keeps the request',
    okBrief.ok && okBrief.brief?.featureRequest === brief.featureRequest,
  );
  const shortBrief = parseBriefForAgent('lead-developer', { featureRequest: 'кнопка' });
  check('short request is rejected', shortBrief.ok === false, shortBrief.ok ? '' : shortBrief.error);
  const wrongSlug = parseBriefForAgent('revenue-scout', brief);
  check(
    'lead brief is rejected for revenue-scout',
    wrongSlug.ok === false,
    wrongSlug.ok ? '' : wrongSlug.error,
  );
  const wrongShape = parseBriefForAgent('lead-developer', {
    industry: 'Стоматологии',
    city: 'Тбилиси',
  });
  check('scout brief is rejected for lead-developer', wrongShape.ok === false);
  const noBriefParse = parseBriefForAgent('lead-developer', null);
  check(
    'absent brief is not an error',
    noBriefParse.ok === true && noBriefParse.brief === null,
  );

  /* ------------------------------ оркестратор ----------------------------- */

  check('lead-developer is not orchestratable', agent ? !isOrchestratableAgent(agent) : false);
  const planPrompt = buildPlanPrompt('Построить витрину агентов', agents);
  check(
    'plan prompt never offers lead-developer as a step',
    Boolean(agent) &&
      !planPrompt.user.includes(agent!.id) &&
      !planPrompt.user.includes('lead-developer'),
  );

  /* -------------------------- бюджет контекста ---------------------------- */

  const docs = [bigDoc('ARCHITECTURE', 14), bigDoc('HANDOFF', 14)];
  const defaultContext = context.selectFileContext(docs, 'Agent Marketplace');
  const wideContext = context.selectFileContext(docs, 'Agent Marketplace', 24_000, 12);
  check(
    'default context respects the shared budget',
    defaultContext.chars <= 6_000,
    String(defaultContext.chars),
  );
  check('wide context selects more characters', wideContext.chars > 7_200, String(wideContext.chars));
  check('wide context keeps both documents', wideContext.files === 2, String(wideContext.files));
  check(
    'wide context selects more chunks',
    wideContext.chunks > defaultContext.chunks,
    `${defaultContext.chunks} → ${wideContext.chunks}`,
  );
  const leadBudget = context.budgetForAgentSlug('lead-developer');
  check(
    'lead-developer has its own context budget',
    leadBudget.maxChars === 24_000 && leadBudget.chunksPerFile === 12,
    `${leadBudget.maxChars}/${leadBudget.chunksPerFile}`,
  );
  const otherBudget = context.budgetForAgentSlug('operator');
  check(
    'other roles keep the shared context budget',
    otherBudget.maxChars === 6_000 && otherBudget.chunksPerFile === 3,
    `${otherBudget.maxChars}/${otherBudget.chunksPerFile}`,
  );

  /* ------------------------------- миграция ------------------------------- */

  const migrationExists = existsSync(new URL(`../${MIGRATION}`, import.meta.url));
  check('migration 063 exists', migrationExists);
  const sql = migrationExists ? read(MIGRATION) : '';
  check('migration 063 inserts the agent', sql.includes("'lead-developer'"));
  check(
    'migration 063 copies the name, description and instruction verbatim',
    sql.includes(constants.LEAD_DEVELOPER_NAME) &&
      sql.includes(constants.LEAD_DEVELOPER_DESCRIPTION) &&
      sql.includes(constants.LEAD_DEVELOPER_INSTRUCTION),
  );
  check(
    'migration 063 normalizes the row after insert',
    sql.includes("category = 'internal'") &&
      sql.includes("priority = 'on-demand'") &&
      sql.includes("agent_type = 'worker'"),
  );
  check(
    'migration 063 seeds the manual task once',
    sql.includes('jsonb_build_object') && sql.includes('where not exists'),
  );
  check(
    'migration 063 seeds the canon promptbook card',
    sql.includes(repoContext.REPO_CONTEXT_TITLE) &&
      sql.includes(repoContext.REPO_CONTEXT_CONTENT) &&
      sql.includes("array['lead-developer']"),
  );
  check(
    'migration 063 self-records in applied_migrations',
    sql.includes("'063', '063_lead_developer'"),
  );
  check(
    'guardian ledger lists 063',
    read('supabase/migrations/042_migration_guardian.sql').includes("'063_lead_developer'"),
  );
} catch (error) {
  fail++;
  console.log('FAIL unexpected', error);
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
