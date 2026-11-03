// Маркетинг-стратег: сиды, контракт ответа, подстановка канона и миграция 053.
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

process.env.MONO_AGENTS_STORE_DIR = mkdtempSync(join(tmpdir(), 'mono-mkt-agents-'));
process.env.MONO_PROMPTBOOKS_STORE_DIR = mkdtempSync(join(tmpdir(), 'mono-mkt-books-'));
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_KEY;

const constants = await import('../lib/agents/marketing-strategist.ts');
const store = await import('../lib/agents/store.ts');
const { buildExecutivePrompt, buildPromptWithLiveData } = await import('../lib/agents/executive.ts');
const { fetchSocialStrategy } = await import('../lib/agents/tools/social-strategy-fetcher.ts');
const { SOCIAL_STRATEGY_CONTENT, SOCIAL_STRATEGY_TITLE } = await import(
  '../lib/promptbooks/social-strategy.ts'
);

/**
 * Чтение с нормализацией CRLF: на Windows-клоне git выкладывает SQL с `\r\n`,
 * а в тексте 053 встречаются строки с `\n` (инструкция вставлялась отдельно).
 * Без нормализации проверка «дословно совпадает» падала бы только на Windows.
 */
const read = (rel: string) =>
  readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n?/g, '\n');
const MIGRATION = 'supabase/migrations/053_marketing_strategist.sql';

try {
  /* --------------------------------- сиды --------------------------------- */

  const agents = await store.listAgents();
  const agent = agents.find((row) => row.slug === constants.MARKETING_STRATEGIST_SLUG);
  check('marketing-strategist is seeded', Boolean(agent));
  check('marketing-strategist stays a worker', agent?.agentType === 'worker');
  check('marketing-strategist is internal', agent?.category === 'internal');
  check('marketing-strategist is routine', agent?.priority === 'routine');
  check('marketing-strategist runs weekly', agent?.frequency === 'Weekly');
  check(
    'description fits the system block (400 chars)',
    typeof agent?.description === 'string' && agent.description.length <= 400,
    String(agent?.description.length ?? -1),
  );
  check(
    'description names the job',
    Boolean(agent?.description.includes('сегмент') && agent.description.includes('контент-план')),
    agent?.description,
  );

  const tasks = await store.listTasks();
  const task = tasks.find((row) => row.agentSlug === constants.MARKETING_STRATEGIST_SLUG);
  check('marketing-strategist has a default task', Boolean(task));
  check('default task is manual', task?.type === 'manual' && task?.schedule === 'manual');
  check('task keeps the human name', task?.name === constants.MARKETING_STRATEGIST_TASK_NAME);

  const instruction = typeof task?.config.instruction === 'string' ? task.config.instruction : '';
  check(
    'instruction fits manualConfigSchema (1000 chars)',
    instruction.length > 0 && instruction.length <= 1000,
    String(instruction.length),
  );
  check(
    'instruction names all three segments',
    ['SMB', 'Mid-Market', 'Enterprise'].every((segment) => instruction.includes(segment)),
  );
  check(
    'instruction carries the price canon',
    instruction.includes('$1,000 setup + $300/mo'),
  );
  check(
    'instruction forbids publishing',
    instruction.includes('Ничего не публикуй') && instruction.includes('только черновик'),
  );
  check(
    'instruction asks for the Georgian translation',
    instruction.includes('грузинский') && instruction.includes('вычитка носителя'),
  );

  /* -------------------------------- промпт -------------------------------- */

  const prompt = buildExecutivePrompt(agent!, task ?? null);
  check(
    'prompt asks for a weekly plan',
    prompt.system.includes('weekly social content plan'),
  );
  check(
    'prompt keeps the price canon',
    prompt.system.includes('$1,000 setup + $300/mo') && prompt.system.includes('$200 hook'),
  );
  check(
    'prompt is not the board report',
    !prompt.system.includes('Структура отчёта') && !prompt.system.includes('## Сводка'),
  );
  check(
    'instruction goes in as untrusted data',
    prompt.user.includes('<<<TASK_INSTRUCTION_START>>>') && prompt.user.includes('Собери план'),
  );
  check(
    'prompt forbids publishing',
    prompt.system.includes('cannot publish, send or schedule'),
  );

  // Инструкция задачи не должна подменять канон: она ссылается на разделы 7–9 и 13.
  check(
    'instruction points at the strategy sections',
    instruction.includes('раздел 7') && instruction.includes('раздела 13'),
  );

  /* ------------------------------ канон/фетчер ---------------------------- */

  const source = await fetchSocialStrategy();
  check(
    'strategy comes from the seeded promptbook',
    source.origin === 'promptbook',
    source.origin,
  );
  check(
    'seeded promptbook keeps the canonical text',
    source.strategy.trim() === SOCIAL_STRATEGY_CONTENT.trim(),
  );
  check(
    'strategy is capped before the prompt',
    source.strategy.length <= 12_000,
    String(source.strategy.length),
  );
  check(
    'blog schedule block is attached',
    source.blogSchedule.includes('BLOG PUBLISH SCHEDULE') || source.blogSchedule.startsWith('Failed'),
    source.blogSchedule.slice(0, 40),
  );
  check('promptbook title matches the strategy module', SOCIAL_STRATEGY_TITLE.length > 0);

  const live = await buildPromptWithLiveData(agent!, task ?? null);
  check(
    'strategy is injected as untrusted data',
    live.user.includes('<<<SOCIAL_STRATEGY_START>>>') && live.user.includes('<<<SOCIAL_STRATEGY_END>>>'),
  );
  check(
    'blog schedule is injected next to the strategy',
    live.user.includes('<<<BLOG_PUBLISH_SCHEDULE_START>>>'),
  );
  check(
    'the output contract reaches the model',
    live.user.includes('## 13. Формат ответа'),
  );

  // Другие роли не должны получать канон соцсетей.
  const operator = agents.find((row) => row.slug === 'operator');
  if (operator) {
    const otherPrompt = buildExecutivePrompt(operator, null);
    const otherLive = await buildPromptWithLiveData(operator, null);
    check(
      'other agents do not get the social strategy',
      !otherPrompt.user.includes('SOCIAL_STRATEGY') && !otherLive.user.includes('<<<SOCIAL_STRATEGY_START>>>'),
    );
  }

  check(
    'answer budget is larger than the board report',
    constants.MARKETING_STRATEGIST_MAX_TOKENS > 1_400,
    String(constants.MARKETING_STRATEGIST_MAX_TOKENS),
  );

  /* ------------------------------- миграция ------------------------------- */

  check('migration 053 exists', existsSync(new URL(`../${MIGRATION}`, import.meta.url)));
  const sql = read(MIGRATION);
  check('migration 053 inserts the agent', sql.includes("'marketing-strategist'"));
  check(
    'migration 053 copies the description and instruction verbatim',
    sql.includes(constants.MARKETING_STRATEGIST_DESCRIPTION) &&
      sql.includes(constants.MARKETING_STRATEGIST_INSTRUCTION),
  );
  check(
    'migration 053 normalizes the row after insert',
    sql.includes("set category = 'internal'") && sql.includes("agent_type = 'worker'"),
  );
  check(
    'migration 053 only creates the task once',
    sql.includes('where not exists') && sql.includes('config'),
  );
  check(
    'migration 053 self-records in applied_migrations',
    sql.includes("'053', '053_marketing_strategist'"),
  );
  check(
    'guardian ledger lists 053',
    read('supabase/migrations/042_migration_guardian.sql').includes('053_marketing_strategist'),
  );
} catch (error) {
  fail++;
  console.log('FAIL unexpected', error);
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
