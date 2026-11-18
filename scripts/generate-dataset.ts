/**
 * CLI: микро-датасет `AEO Readiness Index for <niche>` без UI.
 *
 * Один прогон — один список URL (обычно 30 конкурентов из ниши) и два файла:
 * `dataset-<slug>.csv` для B2B-клиента и `dataset-<slug>.json` для глубокого
 * отчёта/PDF. Сеть, оценка и B2A — тот же код, что у админки и виджета
 * (`runAeoScan`), поэтому баллы в датасете и в одиночном скане совпадают.
 *
 * Запуск:
 *   npm run dataset:generate -- --niche "Стоматологии Тбилиси"
 *   npx tsx scripts/generate-dataset.ts --input urls.txt --niche "Dental" --limit 3
 *
 * Коды выхода:
 *   0 — файлы записаны (даже если часть сайтов вернула Error);
 *   1 — аргументы или входной файл;
 *   2 — ни один сайт не прочитан: файлы записаны для диагностики, но публиковать
 *       такой датасет нельзя.
 *
 * Сеть не трогается при `--dry-run`; при обычном прогоне ошибка одного сайта
 * становится строкой `Error`, а не падением всего процесса.
 */

import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { runAeoScan } from '@/lib/aeo-audit/run';
import { datasetCsv } from '@/lib/datasets/csv';
import { generateDataset } from '@/lib/datasets/generate';
import { datasetJson } from '@/lib/datasets/json';
import { parseUrlFile } from '@/lib/datasets/parse-input';
import { nicheSlug } from '@/lib/datasets/slug';
import { MIN_READABLE_FOR_INDEX, type DatasetResult } from '@/lib/datasets/types';

/*
 * Парсинг флагов повторяет `scripts/lib/cli.mts`, а не импортирует его: `.mts`
 * не резолвится `tsc` для `.ts`-файла без `allowImportingTsExtensions`, а менять
 * tsconfig ради двух функций хуже, чем 10 строк с теми же правилами.
 */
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

const USAGE = `Генератор микро-датасетов mono.

  npx tsx scripts/generate-dataset.ts --niche "Стоматологии Тбилиси" [флаги]

Флаги:
  --input <file>     список URL, по одному в строке (по умолчанию urls.txt)
  --niche <name>     ниша для заголовка и имени файла (обязателен)
  --slug <slug>      переопределить слаг имени файла (по умолчанию транслит ниши)
  --out <dir>        папка результата (по умолчанию reports/datasets)
  --concurrency <n>  1–10 параллельных сайтов (по умолчанию 5)
  --no-b2a           не проверять B2A-слой: быстрее и меньше запросов
  --retries <n>      0–3 повтора только для транспорта (по умолчанию 1)
  --limit <n>        проверить только первые n сайтов
  --dry-run          проверить вход и показать план, без сети и файлов
  -h, --help         эта справка

Коды выхода:
  0 — файлы записаны; 1 — аргументы/вход; 2 — ни один сайт не прочитан.
`;

/** Ошибка аргументов: печатаем сообщение и код выхода 1, без стека. */
class CliError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CliError';
  }
}

/**
 * Числовой флаг с проверкой диапазона. `argValue` уже отбрасывает «флаг без
 * значения», поэтому `--concurrency --dry-run` не станет числом 0.
 */
function intOption(
  argv: string[],
  name: string,
  fallback: number,
  min: number,
  max: number,
): number {
  const raw = argValue(argv, name);
  if (raw === undefined) return fallback;

  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) {
    throw new CliError(`--${name} должен быть целым числом от ${min} до ${max}.`);
  }
  return parsed;
}

/** Путь для вывода: относительно cwd, если он не уводит на другой диск. */
function prettyPath(file: string): string {
  const rel = relative(process.cwd(), file);
  return rel && !rel.startsWith('..') ? rel : file;
}

/**
 * Атомарная запись: сначала `.tmp`, затем rename. Генератор PDF/отчёта никогда
 * не должен прочитать половину JSON, если процесс упал посередине.
 */
async function writeAtomic(file: string, content: string): Promise<void> {
  const tmp = `${file}.tmp`;
  try {
    await writeFile(tmp, content, 'utf8');
    await rename(tmp, file);
  } catch (error) {
    await rm(tmp, { force: true }).catch(() => {
      /* временный файл уже удалён или недоступен — не мешает исходной ошибке */
    });
    throw error;
  }
}

function printWarnings(
  warnings: Array<{ line: number; raw: string; message: string }>,
): void {
  const limit = 20;
  for (const warning of warnings.slice(0, limit)) {
    console.warn(`  строка ${warning.line}: ${warning.message} (${warning.raw})`);
  }
  if (warnings.length > limit) {
    console.warn(`  … и ещё ${warnings.length - limit} предупреждений`);
  }
}

const BAND_ORDER = ['critical', 'watch', 'stable', 'strong'] as const;

function scoreText(value: number | null): string {
  return value === null ? '—' : String(value);
}

function printSummary(result: DatasetResult): void {
  const { summary, meta } = result;

  console.log('');
  console.log(
    `Итог: ${summary.ok}/${summary.sites} читаемых · ${summary.unreadable} unreadable · ` +
      `${summary.jsRendered} js_rendered · ${summary.errors} error`,
  );
  console.log(
    `Score: средний ${scoreText(summary.score.average)} · медиана ${scoreText(summary.score.median)} · ` +
      `min ${scoreText(summary.score.min)} · max ${scoreText(summary.score.max)}`,
  );
  console.log(
    `Полосы: ${BAND_ORDER.map((band) => `${band} ${summary.bands[band]}`).join(' · ')}`,
  );
  console.log(
    `Missing llms.txt: ${summary.missingLlmsTxt}/${summary.measured.llmsTxt} · ` +
      `JSON-LD: ${summary.missingJsonLd}/${summary.measured.jsonLd} · ` +
      `B2A Ready: ${summary.b2aReady}/${summary.measured.b2a} (порог ${meta.thresholds.b2aReady})`,
  );

  if (summary.topLostChecks.length > 0) {
    console.log(
      `Больше всего теряют: ${summary.topLostChecks
        .map((check) => `${check.id} ${check.points} (${check.sites})`)
        .join(' · ')}`,
    );
  }
  if (summary.cappedSites > 0) {
    console.log(
      `Ограничены cap-ом (noindex/блокировка): ${summary.cappedSites} — в отчёте это надо раскрыть.`,
    );
  }
  if (summary.ok < MIN_READABLE_FOR_INDEX) {
    console.warn(
      `Выборка меньше ${MIN_READABLE_FOR_INDEX} читаемых сайтов: индекс публиковать рано.`,
    );
  }
}

async function main(argv: string[]): Promise<number> {
  if (hasFlag(argv, 'help') || argv.includes('-h')) {
    console.log(USAGE);
    return 0;
  }

  const input = argValue(argv, 'input') ?? 'urls.txt';
  const niche = argValue(argv, 'niche');
  if (!niche) {
    throw new CliError('Не задана ниша. Пример: --niche "Стоматологии Тбилиси".');
  }

  const outDir = argValue(argv, 'out') ?? 'reports/datasets';
  const slug = nicheSlug(argValue(argv, 'slug') ?? niche);
  const concurrency = intOption(argv, 'concurrency', 5, 1, 10);
  const retries = intOption(argv, 'retries', 1, 0, 3);
  // 0 — без ограничения; поэтому отдельный fallback, а не `intOption(…, 0)`.
  const limit = argValue(argv, 'limit') === undefined ? 0 : intOption(argv, 'limit', 1, 1, 5_000);
  const b2a = !hasFlag(argv, 'no-b2a');
  const dryRun = hasFlag(argv, 'dry-run');

  let rawInput: string;
  try {
    rawInput = await readFile(input, 'utf8');
  } catch {
    throw new CliError(`Не прочитал входной файл: ${input}.`);
  }

  const parsed = parseUrlFile(rawInput);
  if (parsed.entries.length === 0) {
    throw new CliError(`Во входном файле ${input} нет ни одного URL.`);
  }

  const planned = limit > 0 ? Math.min(limit, parsed.entries.length) : parsed.entries.length;
  const outputBase = join(outDir, `dataset-${slug}`);

  console.log(
    `Вход: ${input} · URL: ${parsed.entries.length}` +
      (planned !== parsed.entries.length ? ` · будет проверено: ${planned}` : '') +
      (parsed.skipped.length > 0 ? ` · пропущено: ${parsed.skipped.length}` : ''),
  );
  console.log(
    `Режим: ${dryRun ? 'dry-run' : 'скан'} · конкурентность ${concurrency} · ` +
      `B2A ${b2a ? 'вкл' : 'выкл'} · ретраи ${retries}`,
  );
  if (parsed.warnings.length > 0) {
    console.warn('Предупреждения по входу:');
    printWarnings(parsed.warnings);
  }

  if (dryRun) {
    console.log(
      `Будут записаны: ${prettyPath(`${outputBase}.csv`)}, ${prettyPath(`${outputBase}.json`)}`,
    );
    console.log('dry-run: сеть и файлы не трогали.');
    return 0;
  }

  // Папку готовим до скана: не хотим узнать о правах/диске после 30 сайтов.
  await mkdir(outDir, { recursive: true });

  const inputHash = createHash('sha256').update(rawInput, 'utf8').digest('hex');

  const result = await generateDataset({
    niche,
    rawInput,
    inputFile: input,
    slug,
    inputHash,
    concurrency,
    b2a,
    retries,
    limit: limit > 0 ? limit : undefined,
    scan: (url, options) => runAeoScan(url, { b2a: options.b2a }),
    onSiteDone: (row, done, total) => {
      const label = row.finalUrl ?? row.inputUrl;
      const seconds = (row.durationMs / 1000).toFixed(1);
      const status = row.status === 'ok' ? `${row.score ?? 'n/a'}/100` : row.status;
      const b2aScore = row.b2a?.score;
      const b2aPart = typeof b2aScore === 'number' ? ` · B2A ${b2aScore}` : '';
      const band = row.status === 'ok' && row.band ? ` (${row.band})` : '';
      console.log(
        `[${String(done).padStart(String(total).length)}/${total}] ${label} — ${status}${band}${b2aPart} · ${seconds}s`,
      );
      if (row.status !== 'ok') {
        console.error(`   ${row.errorCode ?? 'error'}: ${row.errorMessage ?? 'причина неизвестна'}`);
      }
    },
  });

  const csvPath = `${outputBase}.csv`;
  const jsonPath = `${outputBase}.json`;
  await writeAtomic(csvPath, datasetCsv(result.sites));
  await writeAtomic(jsonPath, datasetJson(result));

  printSummary(result);
  console.log(`CSV:  ${prettyPath(csvPath)}`);
  console.log(`JSON: ${prettyPath(jsonPath)}`);

  if (result.summary.ok === 0) {
    console.error(
      'Ни один сайт не прочитан: файлы записаны для диагностики, но публиковать их нельзя.',
    );
    return 2;
  }

  return 0;
}

const invokedDirectly = (() => {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return resolve(entry) === fileURLToPath(import.meta.url);
  } catch {
    return false;
  }
})();

if (invokedDirectly) {
  main(process.argv.slice(2))
    .then((code) => {
      process.exitCode = code;
    })
    .catch((error: unknown) => {
      if (error instanceof CliError) {
        console.error(`Ошибка: ${error.message}`);
        console.error('Справка: npx tsx scripts/generate-dataset.ts --help');
        process.exitCode = 1;
        return;
      }
      console.error(
        '[generate-dataset] ошибка:',
        error instanceof Error ? error.message : error,
      );
      process.exitCode = 1;
    });
}
