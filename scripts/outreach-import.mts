import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import type { ProspectInput } from '../lib/outreach/types.ts';
import { argValue, hasFlag, loadEnvFile, numberArg } from './lib/cli.mts';

/**
 * Импорт проспектов из TSV.
 *
 *   npm run outreach:import -- --file outreach/prospects.tsv
 *   npm run outreach:import -- --file outreach/prospects.tsv --campaign csv-1
 *   npm run outreach:import -- --file outreach/prospects.tsv --local
 *
 * Формат — табы, а не запятые: проще копировать прямо из Google Sheets и не
 * писать парсер кавычек. Заголовок обязателен; понимаем русские и английские
 * варианты колонок. Строки с ошибкой не теряются молча: скрипт печатает номер
 * строки и причину.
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
const { prospectInputSchema } = await import('../lib/outreach/types.ts');
const { checkOutreachSchema } = await import('../lib/outreach/readiness.ts');

const HEADER_ALIASES: Record<string, string> = {
  company_name: 'companyName',
  company: 'companyName',
  name: 'companyName',
  clinic: 'companyName',
  website: 'website',
  site: 'website',
  url: 'website',
  phone: 'phone',
  tel: 'phone',
  phone_number: 'phone',
  instagram: 'instagram',
  ig: 'instagram',
  email: 'email',
  mail: 'email',
  city: 'city',
  locale: 'locale',
  lang: 'locale',
  language: 'locale',
  notes: 'notes',
  comment: 'notes',
  campaign: 'campaign',
  category: 'category',
};

function normalizeHeader(value: string): string {
  return value
    .replace(/^\uFEFF/, '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '_');
}

function normalizeLocale(raw: string): 'ka' | 'ru' | 'en' {
  const value = raw.trim().toLowerCase();
  if (!value) return 'ru';
  if (value.startsWith('ka') || value.includes('geo') || value.includes('груз')) return 'ka';
  if (value.startsWith('en') || value.includes('eng')) return 'en';
  if (value.startsWith('ru') || value.includes('рус')) return 'ru';
  return 'ru';
}

function unquote(value: string): string {
  const trimmed = value.trim();
  if (trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')) {
    return trimmed.slice(1, -1).replace(/""/g, '"');
  }
  return trimmed;
}

function parseTsv(content: string): { rows: Record<string, string>[]; header: string[] } {
  const lines = content
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .filter((line) => line.trim().length > 0);

  const headerLine = lines.shift();
  if (!headerLine) return { rows: [], header: [] };

  const header = headerLine.split('\t').map((cell) => normalizeHeader(unquote(cell)));
  const rows = lines.map((line) => {
    const cells = line.split('\t');
    const row: Record<string, string> = {};
    for (let index = 0; index < header.length; index += 1) {
      const key = HEADER_ALIASES[header[index]];
      if (key) row[key] = unquote(cells[index] ?? '');
    }
    return row;
  });

  return { rows, header };
}

async function main(): Promise<void> {
  if (!existsSync(file)) {
    console.error(`Файл не найден: ${file}`);
    console.error('Создайте TSV (табы, первая строка — заголовок):');
    console.error('company_name\twebsite\tphone\tinstagram\temail\tcity\tlocale');
    process.exitCode = 1;
    return;
  }

  const { rows } = parseTsv(readFileSync(file, 'utf8'));
  if (rows.length === 0) {
    console.error('В файле нет строк данных.');
    process.exitCode = 1;
    return;
  }

  const inputs: ProspectInput[] = [];
  const errors: string[] = [];

  rows.slice(0, limit).forEach((row, index) => {
    const candidate = {
      campaign: campaignArg ?? row.campaign ?? 'mvp',
      companyName: row.companyName ?? '',
      city: row.city || 'Tbilisi',
      category: row.category || 'dental',
      website: row.website || '',
      email: row.email || '',
      phone: row.phone || '',
      instagram: row.instagram || '',
      locale: normalizeLocale(row.locale || ''),
      notes: row.notes || '',
    };

    const parsed = prospectInputSchema.safeParse(candidate);
    if (!parsed.success) {
      errors.push(`строка ${index + 2}: ${parsed.error.issues[0]?.message ?? 'некорректные данные'}`);
      return;
    }
    inputs.push(parsed.data);
  });

  if (errors.length > 0) {
    console.warn(`Пропущено строк с ошибками: ${errors.length}`);
    for (const error of errors.slice(0, 20)) console.warn(`  ${error}`);
  }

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
