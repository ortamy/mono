import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { runCrawler, type CrawlEvent } from '@/lib/outreach/crawl';
import { checkOutreachSchema } from '@/lib/outreach/readiness';
import { storageMode } from '@/lib/store/supabase';

/**
 * CLI краулера B2B-базы (ядро — `lib/outreach/crawl.ts`).
 *
 *   npm run crawl -- --query "стоматология Тбилиси" --limit 50
 *   npm run crawl -- --limit 20 --dry-run
 *   npm run crawl -- --limit 80 --enrich-only
 *
 * Скрипт отвечает только за ввод-вывод: разобрать аргументы, проверить
 * окружение, напечатать события. Логика сбора живёт в `lib/outreach/crawl.ts`,
 * потому что её же зовёт карточка агента в админке — дублировать браузерную
 * машинерию в двух местах значило бы чинить баги дважды.
 *
 * Про отказ от плагинов «стелса». `playwright-extra` и
 * `puppeteer-extra-plugin-stealth` последний раз публиковались в 2023 (проверено
 * по npm: 4.3.6 / 2.11.2) и перехватывают внутренности Playwright, который с тех
 * пор ушёл на 1.64. Вместо них — реальный пользовательский профиль: правдоподобные
 * UA/locale/timezone и отключённый флаг автоматизации.
 *
 * Про ToS. Скрейпинг выдачи Google нарушает условия Google; в проекте это уже
 * зафиксировано в `lib/outreach/overpass.ts`. Инструмент писан под явное решение
 * владельца, но для регулярного сбора легальная альтернатива — Overpass или
 * официальный Places API.
 */

/* -------------------------------------------------------------------------- */
/* CLI                                                                        */
/* -------------------------------------------------------------------------- */

/**
 * Хелперы аргументов продублированы здесь, а не взяты из `scripts/lib/cli.mts`.
 * Причина техническая: этот файл — `.ts` и попадает под `npm run typecheck`
 * (tsconfig включает `**\/\*.ts`, но не `**\/\*.mts`), а TypeScript не резолвит
 * импорт `.mts` без `allowImportingTsExtensions`. Соседние аутрич-скрипты —
 * `.mts` и потому в typecheck не участвуют, поэтому им такой импорт сходит с рук.
 */
function loadEnvFile(file = join(process.cwd(), '.env.local')): void {
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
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

function argValue(argv: string[], name: string): string | undefined {
  const index = argv.indexOf(`--${name}`);
  if (index === -1) return undefined;
  const value = argv[index + 1];
  if (!value || value.startsWith('--')) return undefined;
  return value;
}

function hasFlag(argv: string[], name: string): boolean {
  return argv.includes(`--${name}`);
}

function numberArg(argv: string[], name: string, fallback: number, max: number): number {
  const raw = argValue(argv, name);
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed < 1) return fallback;
  return Math.min(parsed, max);
}

/* -------------------------------------------------------------------------- */
/* main                                                                       */
/* -------------------------------------------------------------------------- */

function printEvent(event: CrawlEvent): void {
  if (event.kind === 'place') console.log(`  ${event.text}`);
  else if (event.kind === 'stop') console.warn(event.text);
  else console.log(event.text);
}

async function main(): Promise<void> {
  loadEnvFile();

  const argv = process.argv.slice(2);
  const query = argValue(argv, 'query') ?? 'стоматология Тбилиси';
  const limit = numberArg(argv, 'limit', 50, 200);
  const city = argValue(argv, 'city') ?? 'Tbilisi';
  const category = argValue(argv, 'category') ?? 'dental';
  const delayMs = numberArg(argv, 'delay', 2_600, 60_000);
  const timeoutSeconds = numberArg(argv, 'timeout', 0, 3_600);
  const enrichOnly = hasFlag(argv, 'enrich-only');
  const dryRun = hasFlag(argv, 'dry-run');
  const headful = hasFlag(argv, 'headful');

  const mode = await storageMode();
  if (mode !== 'supabase' && !dryRun) {
    console.error(
      'Хранилище в файловом режиме: задайте SUPABASE_URL/SUPABASE_SERVICE_KEY в .env.local ' +
        'или добавьте --dry-run, чтобы просто посмотреть, что нашлось.',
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

  const result = await runCrawler({
    query,
    limit,
    city,
    category,
    delayMs,
    enrichOnly,
    dryRun,
    headful,
    ...(timeoutSeconds > 0 ? { deadlineAt: Date.now() + timeoutSeconds * 1_000 } : {}),
    onEvent: printEvent,
  });

  if (result.blocked || result.stats.stoppedReason === 'deadline') {
    console.error(
      `Прогон прерван (${result.blocked ?? 'дедлайн'}); уже собранное сохранено.`,
    );
    process.exitCode = 1;
  }
}

// `target: es5` в tsconfig запрещает top-level await, поэтому `main().catch`.
main().catch((error: unknown) => {
  console.error('Краулер упал:', error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
