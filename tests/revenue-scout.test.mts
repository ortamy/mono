// Разведчик выручки: сиды, канон цен, бриф и миграция 062.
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

process.env.MONO_AGENTS_STORE_DIR = mkdtempSync(join(tmpdir(), 'mono-scout-agents-'));
process.env.MONO_PROMPTBOOKS_STORE_DIR = mkdtempSync(join(tmpdir(), 'mono-scout-books-'));
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_KEY;

const constants = await import('../lib/agents/revenue-scout.ts');
const store = await import('../lib/agents/store.ts');
const { buildExecutivePrompt, buildPromptWithLiveData } = await import('../lib/agents/executive.ts');
const { OFFER_LADDER } = await import('../data/offers.ts');

/**
 * Чтение с нормализацией CRLF: на Windows-клоне git выкладывает SQL с `\r\n`,
 * а блок инструкции в 062 содержит строки с `\n`. Без нормализации проверка
 * «дословно совпадает» падала бы только на Windows.
 */
const read = (rel: string) =>
  readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n?/g, '\n');
const MIGRATION = 'supabase/migrations/062_revenue_scout.sql';

try {
  /* --------------------------------- сиды --------------------------------- */

  const agents = await store.listAgents();
  const agent = agents.find((row) => row.slug === constants.REVENUE_SCOUT_SLUG);
  check('revenue-scout is seeded', Boolean(agent));
  check('revenue-scout stays a worker', agent?.agentType === 'worker');
  check('revenue-scout is internal', agent?.category === 'internal');
  check('revenue-scout is on-demand', agent?.priority === 'on-demand');
  check('revenue-scout runs as needed', agent?.frequency === 'As needed');
  check('name is the requested one', agent?.name === 'Разведчик выручки', agent?.name);
  check(
    'description fits the system role block (400 chars)',
    typeof agent?.description === 'string' && agent.description.length <= 400,
    String(agent?.description.length ?? -1),
  );
  check(
    'description names the job',
    Boolean(agent?.description.includes('рынок') && agent.description.includes('выручк')),
    agent?.description,
  );

  const tasks = await store.listTasks();
  const task = tasks.find((row) => row.agentSlug === constants.REVENUE_SCOUT_SLUG);
  check('revenue-scout has a default task', Boolean(task));
  check('default task is manual', task?.type === 'manual' && task?.schedule === 'manual');
  check('task keeps the human name', task?.name === constants.REVENUE_SCOUT_TASK_NAME);

  const instruction = typeof task?.config.instruction === 'string' ? task.config.instruction : '';
  check(
    'instruction fits manualConfigSchema (1000 chars)',
    instruction.length > 0 && instruction.length <= 1000,
    String(instruction.length),
  );
  check(
    'instruction carries the source labels',
    instruction.includes('[ВВОД]') && instruction.includes('[ОЦЕНКА]') && instruction.includes('[ДОПУЩЕНИЕ]'),
  );
  check('instruction carries the price canon', instruction.includes('$1,000 setup + $300/mo'));
  check('instruction asks for exactly three pains', instruction.includes('Ровно три боли'));
  check(
    'instruction forbids sending',
    instruction.includes('Ничего не отправляй') && instruction.includes('Markdown-черновик'),
  );

  /* ------------------------------- канон цен ------------------------------ */

  const pricing = constants.buildRevenueScoutPricingCanon();
  check(
    'pricing canon keeps every tier price from offers.ts',
    OFFER_LADDER.ru.tiers.every((tier) => pricing.includes(tier.price)),
  );
  check(
    'pricing canon keeps the SMB package contents',
    OFFER_LADDER.ru.tiers[0].features.every((feature) => pricing.includes(feature)),
  );
  check(
    'pricing canon keeps the enterprise footnote',
    pricing.includes(OFFER_LADDER.ru.footnote),
  );
  check('SMB year-1 is derived', pricing.includes('$4,600') && pricing.includes('$3,600'));
  check(
    'project tiers are not called ARR',
    pricing.includes('ARR = $0') && pricing.includes('проектные сделки'),
  );

  /* -------------------------------- промпт -------------------------------- */

  const brief = {
    industry: 'Стоматологии',
    city: 'Тбилиси',
    icpCount: 421,
    note: 'Счёт вручную по трём районам',
  };
  const prompt = buildExecutivePrompt(agent!, task ?? null, null, brief);
  check('prompt is the scout prompt', prompt.system.includes('Разведчик выручки'));
  check(
    'prompt is not the board report',
    !prompt.system.includes('Структура отчёта') && !prompt.system.includes('## Сводка'),
  );
  check(
    'prompt includes the pricing canon',
    prompt.system.includes('PRICING CANON') && prompt.system.includes('$100,000'),
  );
  check(
    'prompt requires source labels',
    prompt.system.includes('[ВВОД]') &&
      prompt.system.includes('[ДОК]') &&
      prompt.system.includes('[ОЦЕНКА]') &&
      prompt.system.includes('[ДОПУЩЕНИЕ]'),
  );
  check(
    'prompt requires ranges instead of a single estimate',
    prompt.system.includes('только диапазон') && prompt.system.includes('одно число без диапазона'),
  );
  check(
    'prompt forbids invented statistics',
    prompt.system.includes('цитировать статистику') && prompt.system.includes('по памяти'),
  );
  check(
    'prompt forbids claiming to browse maps',
    prompt.system.includes('нет доступа в интернет и к картам'),
  );
  check(
    'prompt requires the warning',
    prompt.system.includes('Проверьте цифры до отправки клиенту'),
  );
  check(
    'prompt defines the output sections',
    prompt.system.includes('## 2. ICP и объём рынка') &&
      prompt.system.includes('## 3. Потенциал выручки') &&
      prompt.system.includes('## 5. Питч под mono.'),
  );
  check(
    'brief goes in as untrusted data',
    prompt.user.includes('<<<BRIEF_START>>>') &&
      prompt.user.includes('Отрасль: Стоматологии') &&
      prompt.user.includes('Город: Тбилиси'),
  );
  check(
    'verified ICP reaches the prompt',
    prompt.user.includes('Проверенное число клиентов: 421'),
  );
  check(
    'instruction goes in as untrusted data',
    prompt.user.includes('<<<TASK_INSTRUCTION_START>>>') && prompt.user.includes('Ровно три боли'),
  );

  const noBrief = buildExecutivePrompt(agent!, task ?? null, null, null);
  check(
    'missing brief is stated honestly',
    noBrief.user.includes('Отрасль и город не заданы') &&
      noBrief.user.includes('Нужны отрасль и город'),
  );

  const live = await buildPromptWithLiveData(agent!, task ?? null, null, brief);
  check(
    'live prompt keeps the brief',
    live.user.includes('<<<BRIEF_START>>>') && live.user.includes('Город: Тбилиси'),
  );

  const operator = agents.find((row) => row.slug === 'operator');
  if (operator) {
    const otherPrompt = buildExecutivePrompt(operator, null);
    check(
      'other agents do not get the scout prompt',
      !otherPrompt.system.includes('PRICING CANON') && !otherPrompt.system.includes('Разведчик выручки'),
    );
  }

  /* ------------------------- страховка предупреждения --------------------- */

  const guarded = constants.ensureRevenueScoutWarning('# Разведка рынка\n\nТекст');
  check('warning guard prepends the disclaimer', guarded.startsWith('> ⚠️'));
  check('warning guard keeps the report', guarded.includes('# Разведка рынка'));
  check(
    'warning guard is idempotent',
    constants.ensureRevenueScoutWarning(guarded) === guarded,
  );
  check('warning guard does not invent text', constants.ensureRevenueScoutWarning('   ') === '');
  check(
    'warning text says what to verify',
    constants.REVENUE_SCOUT_WARNING.includes('LLM') &&
      constants.REVENUE_SCOUT_WARNING.includes('Проверьте цифры'),
  );

  check(
    'answer budget is larger than the board report',
    constants.REVENUE_SCOUT_MAX_TOKENS > 1_400,
    String(constants.REVENUE_SCOUT_MAX_TOKENS),
  );

  /* ------------------------------- миграция ------------------------------- */

  check('migration 062 exists', existsSync(new URL(`../${MIGRATION}`, import.meta.url)));
  const sql = read(MIGRATION);
  check('migration 062 inserts the agent', sql.includes("'revenue-scout'"));
  check(
    'migration 062 copies the description and instruction verbatim',
    sql.includes(constants.REVENUE_SCOUT_DESCRIPTION) &&
      sql.includes(constants.REVENUE_SCOUT_INSTRUCTION),
  );
  check(
    'migration 062 normalizes the row after insert',
    sql.includes("set category = 'internal'") &&
      sql.includes("priority = 'on-demand'") &&
      sql.includes("agent_type = 'worker'"),
  );
  check(
    'migration 062 seeds the manual task once',
    sql.includes('jsonb_build_object') && sql.includes('where not exists'),
  );
  check(
    'migration 062 self-records in applied_migrations',
    sql.includes("'062', '062_revenue_scout'"),
  );
  check(
    'guardian ledger lists 062',
    read('supabase/migrations/042_migration_guardian.sql').includes('062_revenue_scout'),
  );
} catch (error) {
  fail++;
  console.log('FAIL unexpected', error);
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
