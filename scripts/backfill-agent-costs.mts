/**
 * Бэкфилл себестоимости исторических прогонов: `agent_runs.cost_usd`.
 *
 * Запуск:
 *   npx tsx scripts/backfill-agent-costs.mts                  # dry-run, ничего не пишет
 *   npx tsx scripts/backfill-agent-costs.mts --apply          # запись
 *   npx tsx scripts/backfill-agent-costs.mts --from 2026-10-01 --to 2026-11-01
 *   npm run backfill:agent-costs
 *
 * Что делает. Читает прогоны, у которых `cost_usd is null`, а `prompt_tokens`,
 * `completion_tokens` и `model` известны, считает цену через `estimateCostUsd`
 * (`lib/agents/pricing.ts`) и **только с `--apply`** записывает `cost_usd`.
 * Больше ничего не трогает: ни `output_text`, ни статусы, ни `provider`/`model` —
 * иначе скрипт стал бы вторым писателем истории.
 *
 * Идемпотентность. Критерий отбора — `cost_usd is null`, поэтому повторный
 * запуск не меняет уже посчитанные строки. Запись идёт батчами по 200 строк с
 * паузой: один прогон не должен превращаться в пачку из тысяч запросов.
 *
 * Две оговорки (отчёт `reports/PREFLIGHT_TOKEN_COST_OPTIMIZER_2026-11-05.md` §6.3),
 * которые обязательно помнить при эксплуатации:
 *   1. **Пересчёт исторических строк меняет сопоставимость.** Цены — константы
 *      «на 2026-11», поэтому старые прогоны считаются по СЕГОДНЯШНЕМУ прайсу.
 *      Для «порядка себестоимости» это допустимо; для сверки со счётом
 *      провайдера — нет, сумма не обязана совпасть с инвойсом.
 *   2. **Бэкфилл не спасает строки без `prompt_tokens`.** Аутрич-пакет, краулер
 *      и упавшие прогоны останутся без цены навсегда: это форма данных, а не баг
 *      скрипта. В отчёте такие строки должны попадать в «что не видно», а не в
 *      ноль.
 *
 * Отчёт: сколько строк посчитано, сумма в USD и отдельно модели без цены —
 * их нужно добавить в прайс, иначе они так и останутся непокрытыми.
 *
 * Аудит: после `--apply` (и только если что-то записано) пишется одна запись
 * `admin_actions` с action `finops_backfill` — по соглашению проекта.
 *
 * Режимы: Supabase (`serviceClient`), если он настроен и схема готова; иначе —
 * файловый `data/agent-runs.json` (или `MONO_AGENTS_STORE_DIR`). Env читается из
 * `.env.local`/`.env` тем же способом, что в `scripts/measure-token-budget.mts`.
 */

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

function loadEnvFile(path: string): void {
  if (!existsSync(path)) return;
  for (const raw of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const separator = line.indexOf('=');
    if (separator <= 0) continue;
    const key = line.slice(0, separator).trim();
    let value = line.slice(separator + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = value;
  }
}

loadEnvFile(join(process.cwd(), '.env.local'));
loadEnvFile(join(process.cwd(), '.env'));

const args = process.argv.slice(2);
const apply = args.includes('--apply');

function argValue(flag: string): string | null {
  const index = args.indexOf(flag);
  if (index === -1) return null;
  const value = args[index + 1];
  return value && !value.startsWith('--') ? value : null;
}

function parseBound(flag: string): string | null {
  const raw = argValue(flag);
  if (!raw) return null;
  const time = Date.parse(raw);
  if (Number.isNaN(time)) {
    console.error(`${flag}: ожидается дата (например 2026-10-01), получено «${raw}»`);
    process.exitCode = 1;
    return null;
  }
  // `--to 2026-11-01` — это «по 1 ноября включительно», а не «до полуночи».
  // Иначе последний день окна молча выпадал бы из бэкфилла.
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(raw);
  const bound = dateOnly && flag === '--to' ? time + 86_400_000 - 1 : time;
  return new Date(bound).toISOString();
}

const fromIso = parseBound('--from');
const toIso = parseBound('--to');
if (process.exitCode === 1) {
  process.exit(1);
}
/** Границы окна в миллисекундах: ISO-строки Supabase и файла сравниваем как время. */
const fromMs = fromIso ? Date.parse(fromIso) : null;
const toMs = toIso ? Date.parse(toIso) : null;

/** Батч записи. 200 — компромисс между числом round-trip'ов и размером пачки. */
const BATCH_SIZE = 200;
/**
 * Сколько UPDATE'ов держим в полёте одновременно. `cost_usd` у каждой строки
 * свой, поэтому один `.update()` на пачку не годится; 200 параллельных запросов
 * к PostgREST — это уже burst, который упирается в пулер.
 */
const WRITE_CONCURRENCY = 20;
/** Пауза между батчами: не молотим PostgREST очередью без передышки. */
const BATCH_PAUSE_MS = 150;

const { estimateCostUsd } = await import('../lib/agents/pricing.ts');

interface Candidate {
  id: string;
  model: string;
  promptTokens: number;
  completionTokens: number;
  createdAt: string;
}

interface PricedUpdate {
  id: string;
  costUsd: number;
}

interface ReadResult {
  candidates: Candidate[];
  /** Всего строк в файле или строк в выборке Supabase. */
  scanned: number;
  /** Уже с ценой: Supabase такие строки не читает вовсе (`alreadyPriced = null`). */
  alreadyPriced: number | null;
  /** `cost_usd is null`, но нет модели/токенов: восстановить нельзя. */
  missingTelemetry: number | null;
}

const AGENTS_DIR = process.env.MONO_AGENTS_STORE_DIR || join(process.cwd(), 'data');
const AGENT_RUNS_FILE = join(AGENTS_DIR, 'agent-runs.json');

function inWindow(createdAt: string): boolean {
  const time = Date.parse(createdAt);
  // Дату не разобрали: при заданном окне такую строку не трогаем — доказать
  // попадание в период нельзя.
  if (Number.isNaN(time)) return fromMs === null && toMs === null;
  if (fromMs !== null && time < fromMs) return false;
  if (toMs !== null && time > toMs) return false;
  return true;
}

/**
 * Токены — только числа. Важно: `Number(null) === 0`, поэтому `null` из JSON
 * нельзя путать с «ноль токенов», иначе строка без `usage` получила бы цену $0.
 */
function tokenValue(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? Math.trunc(value)
    : null;
}

/* -------------------------------------------------------------------------- */
/* Supabase                                                                   */
/* -------------------------------------------------------------------------- */

async function readSupabase(): Promise<ReadResult> {
  const { isSupabaseReady, serviceClient } = await import('../lib/store/supabase.ts');
  if (!(await isSupabaseReady())) {
    return { candidates: [], scanned: 0, alreadyPriced: null, missingTelemetry: null };
  }
  const client = serviceClient();
  if (!client) {
    return { candidates: [], scanned: 0, alreadyPriced: null, missingTelemetry: null };
  }

  const candidates: Candidate[] = [];
  let scanned = 0;
  let offset = 0;

  for (;;) {
    const { data, error } = await client
      .from('agent_runs')
      .select('id, model, prompt_tokens, completion_tokens, cost_usd, created_at')
      .is('cost_usd', null)
      .not('prompt_tokens', 'is', null)
      .not('completion_tokens', 'is', null)
      .not('model', 'is', null)
      .order('created_at', { ascending: true })
      .range(offset, offset + BATCH_SIZE - 1);
    if (error) throw new Error(`agent_runs read failed: ${error.message}`);

    const page = (data ?? []) as Array<Record<string, unknown>>;
    scanned += page.length;
    for (const row of page) {
      const createdAt = String(row.created_at ?? '');
      if (!inWindow(createdAt)) continue;
      const model = typeof row.model === 'string' ? row.model.trim() : '';
      const promptTokens = tokenValue(row.prompt_tokens);
      const completionTokens = tokenValue(row.completion_tokens);
      if (!model || promptTokens === null || completionTokens === null) continue;
      candidates.push({
        id: String(row.id ?? ''),
        model,
        promptTokens,
        completionTokens,
        createdAt,
      });
    }

    if (page.length < BATCH_SIZE) break;
    offset += BATCH_SIZE;
    if (offset > 20_000) {
      // Защитный потолок: 20 000 непокрытых строк — это уже повод чинить запись,
      // а не молча листать дальше.
      console.warn('Остановился на 20 000 прочитанных строк: проверьте объём вручную.');
      break;
    }
  }

  return { candidates, scanned, alreadyPriced: null, missingTelemetry: null };
}

async function writeSupabase(updates: PricedUpdate[]): Promise<void> {
  const { serviceClient } = await import('../lib/store/supabase.ts');
  const client = serviceClient();
  if (!client) throw new Error('Supabase client is not configured');

  for (let start = 0; start < updates.length; start += BATCH_SIZE) {
    const batch = updates.slice(start, start + BATCH_SIZE);
    for (let waveStart = 0; waveStart < batch.length; waveStart += WRITE_CONCURRENCY) {
      const wave = batch.slice(waveStart, waveStart + WRITE_CONCURRENCY);
      await Promise.all(
        wave.map(async (update) => {
          const { error } = await client
            .from('agent_runs')
            .update({ cost_usd: update.costUsd })
            .eq('id', update.id);
          if (error) throw new Error(`update ${update.id}: ${error.message}`);
        }),
      );
    }
    if (start + BATCH_SIZE < updates.length) {
      await new Promise((resolve) => setTimeout(resolve, BATCH_PAUSE_MS));
    }
  }
}

/* -------------------------------------------------------------------------- */
/* Файловый режим                                                             */
/* -------------------------------------------------------------------------- */

interface FileRow {
  id?: unknown;
  model?: unknown;
  promptTokens?: unknown;
  completionTokens?: unknown;
  costUsd?: unknown;
  createdAt?: unknown;
}

function readFileRows(): FileRow[] {
  if (!existsSync(AGENT_RUNS_FILE)) return [];
  // BOM снимаем: файл может быть отредактирован руками в Windows-редакторе.
  const content = readFileSync(AGENT_RUNS_FILE, 'utf8').replace(/^\uFEFF/, '');
  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch (error) {
    throw new Error(
      `файл ${AGENT_RUNS_FILE} не разобран: ${error instanceof Error ? error.message.slice(0, 160) : 'unknown'}`,
    );
  }
  if (!Array.isArray(parsed)) {
    throw new Error(`файл ${AGENT_RUNS_FILE} должен содержать массив прогонов`);
  }
  return parsed as FileRow[];
}

function readFile(): ReadResult {
  const rows = readFileRows();
  const candidates: Candidate[] = [];
  let alreadyPriced = 0;
  let missingTelemetry = 0;
  for (const row of rows) {
    const createdAt = typeof row.createdAt === 'string' ? row.createdAt : '';
    if (!inWindow(createdAt)) continue;
    if (row.costUsd !== null && row.costUsd !== undefined) {
      alreadyPriced += 1;
      continue;
    }
    const model = typeof row.model === 'string' ? row.model.trim() : '';
    const promptTokens = tokenValue(row.promptTokens);
    const completionTokens = tokenValue(row.completionTokens);
    if (!model || promptTokens === null || completionTokens === null) {
      missingTelemetry += 1;
      continue;
    }
    candidates.push({
      id: String(row.id ?? ''),
      model,
      promptTokens,
      completionTokens,
      createdAt,
    });
  }
  return { candidates, scanned: rows.length, alreadyPriced, missingTelemetry };
}

function writeFile(updates: PricedUpdate[]): void {
  const rows = readFileRows();
  const byId = new Map(updates.map((update) => [update.id, update.costUsd]));
  for (const row of rows) {
    const id = String(row.id ?? '');
    const cost = byId.get(id);
    if (cost === undefined) continue;
    // Пишем только себестоимость: остальные поля строки остаются байт-в-байт.
    row.costUsd = cost;
  }
  mkdirSync(dirname(AGENT_RUNS_FILE), { recursive: true });
  const temp = `${AGENT_RUNS_FILE}.tmp`;
  writeFileSync(temp, `${JSON.stringify(rows, null, 2)}\n`, 'utf8');
  renameSync(temp, AGENT_RUNS_FILE);
}

/* -------------------------------------------------------------------------- */
/* Расчёт и отчёт                                                             */
/* -------------------------------------------------------------------------- */

function roundUsd(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}

function usd(value: number): string {
  return value >= 1 ? `$${value.toFixed(2)}` : `$${value.toFixed(6)}`;
}

/** «1 строку / 2 строки / 5 строк» — отчёт читает человек, а не машина. */
function rowsWord(count: number): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return 'строку';
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20)) return 'строки';
  return 'строк';
}

function price(candidates: Candidate[]): {
  updates: PricedUpdate[];
  totalUsd: number;
  unpriced: Array<{ model: string; rows: number }>;
} {
  const updates: PricedUpdate[] = [];
  const unpriced = new Map<string, number>();
  let totalUsd = 0;

  for (const candidate of candidates) {
    const cost = estimateCostUsd(candidate.model, {
      promptTokens: candidate.promptTokens,
      completionTokens: candidate.completionTokens,
    });
    if (cost === null) {
      unpriced.set(candidate.model, (unpriced.get(candidate.model) ?? 0) + 1);
      continue;
    }
    updates.push({ id: candidate.id, costUsd: cost });
    totalUsd += cost;
  }

  return {
    updates,
    totalUsd: roundUsd(totalUsd),
    unpriced: [...unpriced.entries()]
      .map(([model, rows]) => ({ model, rows }))
      .sort((left, right) => right.rows - left.rows),
  };
}

async function main(): Promise<void> {
  const { isSupabaseReady } = await import('../lib/store/supabase.ts');
  const mode: 'supabase' | 'file' = (await isSupabaseReady()) ? 'supabase' : 'file';

  console.log('Бэкфилл себестоимости agent_runs.cost_usd');
  console.log(`  режим:   ${mode === 'supabase' ? 'Supabase' : `файл ${AGENT_RUNS_FILE}`}`);
  console.log(`  запись:  ${apply ? 'ДА (--apply)' : 'нет (dry-run)'}`);
  console.log(`  окно:    ${fromIso ?? 'всё'} → ${toIso ?? 'сейчас'}`);

  const read = mode === 'supabase' ? await readSupabase() : readFile();
  const { updates, totalUsd, unpriced } = price(read.candidates);

  console.log('');
  const line = (label: string, value: string) => console.log(`  ${label.padEnd(30)}${value}`);
  if (read.alreadyPriced !== null) {
    line('строк в источнике:', String(read.scanned));
    line('уже с ценой (не трогаем):', String(read.alreadyPriced));
    line(
      'без модели/токенов:',
      `${read.missingTelemetry ?? 0} — не восстановить (аутрич, краулер, падения)`,
    );
  } else {
    line('строк в выборке запроса:', String(read.scanned));
  }
  line(
    'кандидатов без цены:',
    `${read.candidates.length} — cost_usd is null, токены и модель есть`,
  );
  line(
    apply ? 'записано:' : 'записал бы:',
    `${updates.length} ${rowsWord(updates.length)} на ${usd(totalUsd)} (${totalUsd})`,
  );
  if (updates.length < read.candidates.length) {
    const skipped = read.candidates.length - updates.length;
    line(
      'пропущено без цены:',
      `${skipped} ${rowsWord(skipped)} — модели нет в MODEL_PRICES`,
    );
  }
  if (unpriced.length > 0) {
    line('модели без цены:', String(unpriced.length));
    for (const row of unpriced) {
      console.log(`    • ${row.model} — ${row.rows} ${rowsWord(row.rows)}`);
    }
    console.log('  → добавьте модели в MODEL_PRICES (lib/agents/pricing.ts) и запустите снова.');
  }

  if (!apply) {
    console.log('\nDry-run: изменения не записаны. Для записи запустите с --apply.');
    return;
  }
  if (updates.length === 0) {
    console.log('\nНечего записывать: критерий `cost_usd is null` изменился бы у 0 строк.');
    return;
  }

  if (mode === 'supabase') {
    await writeSupabase(updates);
  } else {
    writeFile(updates);
  }
  console.log(
    `\nЗаписано ${updates.length} ${rowsWord(updates.length)}. Повторный запуск ничего не изменит.`,
  );

  const { logAdminAction } = await import('../lib/admin/audit.ts');
  await logAdminAction({
    actor: 'script:backfill-agent-costs',
    action: 'finops_backfill',
    entityType: 'agent_runs',
    details: {
      mode,
      rows: updates.length,
      totalUsd,
      unpricedModels: unpriced.map((row) => row.model),
      window: { from: fromIso, to: toIso },
      batchSize: BATCH_SIZE,
    },
  });
  console.log('Аудит: одна запись admin_actions (action=finops_backfill).');
}

try {
  await main();
} catch (error) {
  console.error(
    `\nБэкфилл не выполнен: ${error instanceof Error ? error.message : 'unknown'}`,
  );
  process.exitCode = 1;
}

export {};
