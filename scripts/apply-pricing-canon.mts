/**
 * Локальный прогон миграции 073_update_pricing_canon.
 *
 * service_role умеет ходить только в PostgREST и не выполняет произвольный SQL,
 * поэтому скрипт повторяет те же замены через JS-клиент. Пары «было => стало»
 * он читает из строки `-- replacements:` в самом SQL-файле — правила не
 * расходятся с миграцией. SQL-файл остаётся каноном для деплоя (SQL Editor /
 * supabase db push).
 *
 *   npx tsx scripts/apply-pricing-canon.mts --dry-run    # только отчёт
 *   npx tsx scripts/apply-pricing-canon.mts              # применить
 *   npx tsx scripts/apply-pricing-canon.mts --self-test  # без базы
 *
 * Env: SUPABASE_URL и SUPABASE_SERVICE_KEY (из .env.local или окружения).
 * Скрипт идемпотентен: второй прогон обновляет 0 строк.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const MIGRATION_PATH = join(
  process.cwd(),
  'supabase',
  'migrations',
  '073_update_pricing_canon.sql',
);
const MIGRATION_NAME = '073_update_pricing_canon';

function loadEnvFile(file: string): void {
  if (!existsSync(file)) return;
  const content = readFileSync(file, 'utf8');
  for (const line of content.split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!match) continue;
    const [, key, rawValue] = match;
    if (process.env[key] !== undefined) continue;
    let value = rawValue.trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    process.env[key] = value;
  }
}

loadEnvFile(join(process.cwd(), '.env.local'));

type Replacement = readonly [from: string, to: string];

/** Пары замен живут в SQL-файле, чтобы раннер и миграция не разъезжались. */
function loadReplacements(): Replacement[] {
  const sql = readFileSync(MIGRATION_PATH, 'utf8');
  const match = sql.match(/^--\s*replacements:\s*(.+)$/im);
  if (!match) throw new Error(`no "-- replacements:" line in ${MIGRATION_PATH}`);
  const pairs = match[1]
    .split(';')
    .map((pair) => pair.split('=>').map((part) => part.trim()))
    .filter((pair) => pair.length === 2 && pair[0] && pair[1]);
  if (pairs.length === 0) throw new Error('no replacement pairs parsed');
  return pairs.map(([from, to]) => [from, to] as const);
}

const replacements = loadReplacements();
const oldTokens = replacements.map(([from]) => from);

const hasOldPrice = (text: string): boolean =>
  oldTokens.some((token) => text.includes(token));

const applyReplacements = (text: string): string =>
  replacements.reduce((acc, [from, to]) => acc.split(from).join(to), text);

function selfTest(): void {
  const cases: Array<[string, string]> = [
    ['$1,000 setup + $100/mo', '$1,000 setup + $300/mo'],
    ['$1,000 setup + $100/мес', '$1,000 setup + $300/мес'],
    ['хук $200 и Enterprise от $100,000', 'хук $200 и Enterprise от $100,000'],
    ['выплата $20/mo', 'выплата $60/mo'],
    ['выплата $20/мес', 'выплата $60/мес'],
  ];
  let failed = 0;
  for (const [input, expected] of cases) {
    const actual = applyReplacements(input);
    if (actual !== expected) {
      console.error(`FAIL ${JSON.stringify(input)} -> ${JSON.stringify(actual)}`);
      failed += 1;
    } else {
      console.log(`ok   ${JSON.stringify(input)} -> ${JSON.stringify(actual)}`);
    }
  }
  const once = applyReplacements('$100/mo');
  if (applyReplacements(once) !== once) {
    console.error('FAIL replacement is not idempotent');
    failed += 1;
  } else {
    console.log('ok   replacement is idempotent');
  }
  if (failed > 0) process.exitCode = 1;
}

type PromptbookRow = { id: string; title: string; content: string };
type TaskRow = { id: string; name: string; config: unknown };

async function main(): Promise<void> {
  if (process.argv.includes('--self-test')) {
    console.log(`rules: ${replacements.map(([from, to]) => `${from} => ${to}`).join('; ')}`);
    selfTest();
    return;
  }

  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_KEY;
  if (!url || !key) {
    console.error('Set SUPABASE_URL and SUPABASE_SERVICE_KEY (or .env.local).');
    process.exitCode = 1;
    return;
  }

  const dryRun = process.argv.includes('--dry-run');
  const { createClient } = await import('@supabase/supabase-js');
  const supabase = createClient(url, key, { auth: { persistSession: false } });

  // ── promptbooks ───────────────────────────────────────────────────────────
  const { data: booksData, error: booksError } = await supabase
    .from('promptbooks')
    .select('id,title,content');
  if (booksError) throw booksError;

  let bookChanges = 0;
  for (const book of (booksData ?? []) as PromptbookRow[]) {
    if (typeof book.content !== 'string' || !hasOldPrice(book.content)) continue;
    const content = applyReplacements(book.content);
    if (content === book.content) continue;
    bookChanges += 1;
    if (dryRun) {
      console.log(`[dry] promptbook: ${book.title}`);
      continue;
    }
    const { error } = await supabase
      .from('promptbooks')
      .update({ content })
      .eq('id', book.id);
    if (error) throw error;
    console.log(`updated promptbook: ${book.title}`);
  }

  // ── tasks ─────────────────────────────────────────────────────────────────
  const { data: tasksData, error: tasksError } = await supabase
    .from('tasks')
    .select('id,name,config');
  if (tasksError) throw tasksError;

  let taskChanges = 0;
  for (const task of (tasksData ?? []) as TaskRow[]) {
    const config = task.config;
    if (!config || typeof config !== 'object' || Array.isArray(config)) continue;
    const fields = config as Record<string, unknown>;
    const instruction = typeof fields.instruction === 'string' ? fields.instruction : '';
    if (!instruction || !hasOldPrice(instruction)) continue;
    const nextInstruction = applyReplacements(instruction);
    if (nextInstruction === instruction) continue;
    taskChanges += 1;
    if (dryRun) {
      console.log(`[dry] task: ${task.name}`);
      continue;
    }
    const { error } = await supabase
      .from('tasks')
      .update({ config: { ...fields, instruction: nextInstruction } })
      .eq('id', task.id);
    if (error) throw error;
    console.log(`updated task: ${task.name}`);
  }

  console.log(
    `${dryRun ? 'Would update' : 'Updated'}: ${bookChanges} promptbook(s), ${taskChanges} task(s).`,
  );
  if (dryRun) return;

  // Журнал миграций: сервисная роль может писать в applied_migrations.
  const { error: ledgerError } = await supabase
    .from('applied_migrations')
    .upsert(
      { version: '073', name: MIGRATION_NAME },
      { onConflict: 'version', ignoreDuplicates: true },
    );
  if (ledgerError) {
    console.warn(`applied_migrations not updated: ${ledgerError.message}`);
  }

  // ── проверка ──────────────────────────────────────────────────────────────
  const { data: booksAfter } = await supabase.from('promptbooks').select('id,content');
  const { data: tasksAfter } = await supabase.from('tasks').select('id,config');
  const remainingBooks = ((booksAfter ?? []) as PromptbookRow[]).filter(
    (row) => typeof row.content === 'string' && hasOldPrice(row.content),
  );
  const remainingTasks = (tasksAfter ?? []).filter((row) => {
    const config = row.config;
    if (!config || typeof config !== 'object' || Array.isArray(config)) return false;
    const instruction = (config as Record<string, unknown>).instruction;
    return typeof instruction === 'string' && hasOldPrice(instruction);
  });
  if (remainingBooks.length > 0 || remainingTasks.length > 0) {
    console.error(
      `Old prices remain: ${remainingBooks.length} promptbook(s), ${remainingTasks.length} task(s).`,
    );
    process.exitCode = 1;
    return;
  }
  console.log('OK: no old SMB price tokens left in promptbooks/tasks.');
}

await main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
