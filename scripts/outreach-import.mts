import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { parseProspectImport } from '../lib/outreach/import.ts';
import { argValue, hasFlag, loadEnvFile, numberArg } from './lib/cli.mts';

/**
 * Импорт проспектов из CSV/TSV/JSON.
 *
 *   npm run outreach:import -- --file outreach/prospects.tsv
 *   npm run outreach:import -- --file outreach/prospects.csv --campaign csv-1
 *   npm run outreach:import -- --file outreach/prospects.json --local
 *
 * Разбор файла живёт в `lib/outreach/import.ts` — том же модуле, что у
 * админского роута `/api/admin/outreach/import`. Поэтому колонки, кавычки,
 * разделители и русские псевдонимы заголовков не расходятся между CLI и UI.
 * Заголовок обязателен. Строки с ошибкой не теряются молча: скрипт печатает
 * номер строки и причину.
 *
 * `--local` разрешает файловый стор: он нужен для preview и тестов, но на проде
 * черновики из `data/` админка не увидит, поэтому без флага файловый режим —
 * это ошибка, а не «тихо сработало».
 */

loadEnvFile();

const argv = process.argv.slice(2);
const local = hasFlag(argv, 'local');
const fileArg = argValue(argv, 'file') ?? 'outreach/prospects.tsv';
const campaignArg = argValue(argv, 'campaign');
const limit = numberArg(argv, 'limit', 500, 500);
const file = resolve(process.cwd(), fileArg);

// `--local` — это действительно локально: иначе настроенный Supabase всё равно
// перехватит запись, и проверка «только файловый стор» станет бессмысленной.
if (local) {
  delete process.env.SUPABASE_URL;
  delete process.env.SUPABASE_SERVICE_KEY;
}

const { storageMode } = await import('../lib/store/supabase.ts');
const { createProspects } = await import('../lib/outreach/prospects.ts');
const { checkOutreachSchema } = await import('../lib/outreach/readiness.ts');

async function main(): Promise<void> {
  if (!existsSync(file)) {
    console.error(`Файл не найден: ${file}`);
    console.error('Создайте TSV (табы, первая строка — заголовок):');
    console.error('company_name\twebsite\tphone\tinstagram\temail\tcity\tlocale');
    process.exitCode = 1;
    return;
  }

  let parsedFile;
  try {
    parsedFile = parseProspectImport(fileArg, readFileSync(file, 'utf8'), {
      campaign: campaignArg,
      maxRows: limit,
    });
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'Не удалось разобрать файл');
    process.exitCode = 1;
    return;
  }

  if (parsedFile.totalRows === 0) {
    console.error('В файле нет строк данных.');
    process.exitCode = 1;
    return;
  }

  if (parsedFile.truncated) {
    console.warn(`В файле больше ${limit} строк: импортируем первые ${limit}.`);
  }

  if (parsedFile.errors.length > 0) {
    console.warn(`Пропущено строк с ошибками: ${parsedFile.errors.length}`);
    for (const error of parsedFile.errors.slice(0, 20)) {
      console.warn(`  строка ${error.line}: ${error.message}`);
    }
  }

  const inputs = parsedFile.inputs;

  if (inputs.length === 0) {
    console.error('Нечего импортировать.');
    process.exitCode = 1;
    return;
  }

  const mode = await storageMode();
  if (mode !== 'supabase' && !local) {
    console.error(
      'Хранилище в файловом режиме: админка на проде эти строки не увидит. ' +
        'Задайте SUPABASE_URL/SUPABASE_SERVICE_KEY в .env.local или добавьте --local для локальной проверки.',
    );
    process.exitCode = 1;
    return;
  }

  if (mode === 'supabase') {
    const schema = await checkOutreachSchema({ needDedupe: false });
    if (!schema.ok) {
      console.error('Схема не готова:');
      for (const problem of schema.problems) console.error(`  ${problem}`);
      process.exitCode = 1;
      return;
    }
  }

  const result = await createProspects(inputs);
  console.log(
    `Проспекты (${mode}): вставлено ${result.inserted}, дублей ${result.skipped}, всего ${result.total}.`,
  );
}

await main();
