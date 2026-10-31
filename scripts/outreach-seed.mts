import type { ProspectInput } from '../lib/outreach/types.ts';
import { argValue, hasFlag, loadEnvFile, numberArg } from './lib/cli.mts';

/**
 * Seed проспектов из OpenStreetMap Overpass API (бесплатно, без ключа).
 *
 *   npm run outreach:seed -- --city Tbilisi --limit 50
 *   npm run outreach:seed -- --local --limit 10
 *
 * Это именно seed: у части клиник нет сайта/телефона, и такие строки потом
 * отсеет запуск аутрича из карточки агента. Перед боевой отправкой список
 * стоит просмотреть: OSM — открытая база, но полнота данных в Тбилиси не
 * гарантирована.
 *
 * `--local` — файловый стор (preview/отладка). Без него требуется Supabase и
 * применённая миграция 044.
 */

loadEnvFile();

const argv = process.argv.slice(2);
const city = argValue(argv, 'city') ?? 'Tbilisi';
const campaign = argValue(argv, 'campaign') ?? `overpass-${city.toLowerCase().replace(/\s+/g, '-')}`;
const limit = numberArg(argv, 'limit', 50, 200);
const local = hasFlag(argv, 'local');

// `--local` — это действительно локально: иначе настроенный Supabase всё равно
// перехватит запись, и preview окажется в чужой базе.
if (local) {
  delete process.env.SUPABASE_URL;
  delete process.env.SUPABASE_SERVICE_KEY;
}

const { storageMode } = await import('../lib/store/supabase.ts');
const { fetchOverpassProspects } = await import('../lib/outreach/overpass.ts');
const { createProspects } = await import('../lib/outreach/prospects.ts');
const { checkOutreachSchema } = await import('../lib/outreach/readiness.ts');

async function main(): Promise<void> {
  const mode = await storageMode();
  if (mode !== 'supabase' && !local) {
    console.error(
      'Хранилище в файловом режиме: задайте SUPABASE_URL/SUPABASE_SERVICE_KEY или добавьте --local.',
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

  let prospects: ProspectInput[];
  try {
    prospects = await fetchOverpassProspects({ city, limit, campaign });
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'Overpass недоступен');
    process.exitCode = 1;
    return;
  }

  const withContact = prospects.filter((row) => row.phone || row.instagram || row.email || row.website);
  console.log(
    `Overpass (${city}): найдено ${prospects.length}, с контактом или сайтом ${withContact.length}.`,
  );

  if (prospects.length === 0) {
    console.warn('Пусто: попробуйте другой город или проверьте доступ к overpass-api.de.');
    return;
  }

  const result = await createProspects(prospects);
  console.log(
    `Проспекты (${mode}): вставлено ${result.inserted}, дублей ${result.skipped}, всего ${result.total}.`,
  );
}

await main();
