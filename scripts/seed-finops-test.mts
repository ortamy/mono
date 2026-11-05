/**
 * Тестовый сид для FinOps-агента (`token-optimizer`): фейковые прогоны в `agent_runs`.
 *
 * Зачем. 2026-11-05 отчёт FinOps честно сказал «FINOPS_DATA пуст», и это
 * оказалось правдой по данным: в окне 30 дней было 77 прогонов, но только у 2
 * из них были `model`/`prompt_tokens`/`cost_usd` — остальные писались без
 * телеметрии (краулер, outreach, прогоны до миграции 092). На такой выборке
 * (§n < 8) отчёт не может показать ни разрезы, ни аномалии контекста.
 *
 * Что делает. Создаёт 5–10 прогонов через штатный `store.createAgentRun`:
 * разные агенты, модели, токены и `cost_usd` (цена считается тем же прайсом
 * `lib/agents/pricing.ts`, что и в проде). Строки помечены `[finops:seed]` в
 * `output_text` — `--clean` удаляет ровно их и ничего больше.
 *
 * Запуск:
 *   npx tsx scripts/seed-finops-test.mts                # 8 строк, 7 дней, хранилище авто
 *   npx tsx scripts/seed-finops-test.mts --count 10     # 10 строк (5..10)
 *   npx tsx scripts/seed-finops-test.mts --days 30      # разложить по последним 30 дням
 *   npx tsx scripts/seed-finops-test.mts --show-block   # напечатать готовый FINOPS_DATA
 *   npx tsx scripts/seed-finops-test.mts --clean        # удалить тестовые строки
 *   npx tsx scripts/seed-finops-test.mts --file         # писать в data/agent-runs.json
 *   npm run seed:finops-test
 *
 * Хранилище. По умолчанию то же, что у приложения: Supabase, если он настроен и
 * схема готова (так строки видит и агент из админки, и панель), иначе файловый
 * `data/agent-runs.json` (`MONO_AGENTS_STORE_DIR`). `--file` принудительно
 * выбирает файл — полезно, когда Supabase трогать не хочется.
 *
 * Чего скрипт не делает: не вызывает LLM, не пишет `output_text` отчёта и не
 * трогает существующие строки. Он создаёт только телеметрию для проверки
 * генерации отчёта.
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
const hasFlag = (flag: string): boolean => args.includes(flag);

function argValue(flag: string): string | null {
  const index = args.indexOf(flag);
  if (index === -1) return null;
  const value = args[index + 1];
  return value && !value.startsWith('--') ? value : null;
}

function argNumber(flag: string, fallback: number): number {
  const raw = argValue(flag);
  if (!raw) return fallback;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) {
    console.error(`${flag}: ожидается число, получено «${raw}»`);
    process.exit(1);
  }
  return parsed;
}

/** Границы из постановки: 5–10 строк — достаточно для §n и не засоряет историю. */
const COUNT_MIN = 5;
const COUNT_MAX = 10;
const requestedCount = Math.trunc(argNumber('--count', 8));
const count = Math.min(Math.max(requestedCount, COUNT_MIN), COUNT_MAX);
const spreadDays = Math.min(Math.max(Math.trunc(argNumber('--days', 7)), 1), 30);
const useFile = hasFlag('--file');
const clean = hasFlag('--clean');
const showBlock = hasFlag('--show-block');

/** Метка тестовых строк: по ней работает `--clean`, других строк он не видит. */
const SEED_MARKER = '[finops:seed]';

/**
 * Принудительный файловый режим: стор решает по env, поэтому Supabase-переменные
 * убираются ДО динамического импорта стора. Иначе `--file` молча писал бы в
 * Supabase и «локальный» прогон портил бы боевую таблицу.
 */
if (useFile) {
  delete process.env.SUPABASE_URL;
  delete process.env.SUPABASE_SERVICE_KEY;
}

const dataDir = process.env.MONO_AGENTS_STORE_DIR || join(process.cwd(), 'data');
const runsFile = join(dataDir, 'agent-runs.json');

/**
 * Шаблоны строк. Модели — из `MODEL_PRICES` (`lib/agents/pricing.ts`), иначе
 * `cost_usd` остался бы `null` и проверять было бы нечего. В наборе есть
 * 14 500 входных токенов: это абсолютная аномалия (> 10 000), на ней отчёт
 * обязан показать блок «Аномалии контекста»; остальные строки — «нормальный»
 * фон для p50/p95.
 */
interface SeedTemplate {
  agentSlug: string;
  provider: string;
  model: string;
  promptTokens: number;
  completionTokens: number;
  latencyMs: number;
  status?: 'success' | 'failed';
}

const TEMPLATES: readonly SeedTemplate[] = [
  // 1. FinOps сам себя тоже считает — строка как у настоящего прогона роли.
  { agentSlug: 'token-optimizer', provider: 'deepseek', model: 'deepseek-chat', promptTokens: 3_400, completionTokens: 900, latencyMs: 7_400 },
  // 2. Абсолютная аномалия контекста: > FINOPS_BLOAT_ABSOLUTE_TOKENS (10 000).
  { agentSlug: 'cro-optimizer', provider: 'deepseek', model: 'deepseek-chat', promptTokens: 14_500, completionTokens: 2_300, latencyMs: 18_200 },
  // 3. Дорогая модель: даёт кандидата на даунгрейд до deepseek-flash.
  { agentSlug: 'seo-auditor', provider: 'openrouter', model: 'gpt-4o', promptTokens: 5_200, completionTokens: 1_500, latencyMs: 9_900 },
  // 4. Вторая дорогая модель, другой агент — в топе по расходу.
  { agentSlug: 'client-aeo-auditor', provider: 'openrouter', model: 'claude-3.5-sonnet', promptTokens: 4_100, completionTokens: 1_200, latencyMs: 11_300 },
  // 5–8. Дешёвый фон: разные модели, разные размеры контекста.
  { agentSlug: 'email-hunter', provider: 'deepseek', model: 'deepseek-flash', promptTokens: 1_800, completionTokens: 600, latencyMs: 4_100 },
  { agentSlug: 'marketing-strategist', provider: 'openrouter', model: 'gpt-4o-mini', promptTokens: 2_600, completionTokens: 1_100, latencyMs: 6_200 },
  { agentSlug: 'system-doctor', provider: 'deepseek', model: 'deepseek-reasoner', promptTokens: 2_100, completionTokens: 1_700, latencyMs: 14_800 },
  { agentSlug: 'client-reception', provider: 'openrouter', model: 'gemini-3-flash-preview', promptTokens: 1_200, completionTokens: 400, latencyMs: 3_400 },
  // 9–10. Резерв на `--count 9/10`: ещё один дорогой путь и ещё один большой вход.
  { agentSlug: 'lead-developer', provider: 'vibecode', model: 'gpt-6-sol', promptTokens: 9_800, completionTokens: 4_200, latencyMs: 26_500 },
  { agentSlug: 'revenue-scout', provider: 'openrouter', model: 'gpt-4o', promptTokens: 6_800, completionTokens: 1_900, latencyMs: 10_700 },
];

interface SeededRun {
  id: string;
  createdAt: string;
}

/** Записать `created_at` после вставки: `createAgentRun` всегда ставит «сейчас». */
async function backdateSupabase(id: string, createdAt: string): Promise<void> {
  const { serviceClient } = await import('../lib/store/supabase.ts');
  const client = serviceClient();
  if (!client) throw new Error('Supabase client is not configured');
  const { error } = await client.from('agent_runs').update({ created_at: createdAt }).eq('id', id);
  if (error) throw new Error(`backdate failed: ${error.message}`);
}

function readFileRuns(): Record<string, unknown>[] {
  try {
    if (!existsSync(runsFile)) return [];
    const parsed: unknown = JSON.parse(readFileSync(runsFile, 'utf8'));
    return Array.isArray(parsed) ? (parsed as Record<string, unknown>[]) : [];
  } catch {
    return [];
  }
}

function writeFileRuns(rows: Record<string, unknown>[]): void {
  mkdirSync(dirname(runsFile), { recursive: true });
  const temp = `${runsFile}.tmp`;
  writeFileSync(temp, `${JSON.stringify(rows, null, 2)}\n`, 'utf8');
  renameSync(temp, runsFile);
}

function backdateFile(id: string, createdAt: string): void {
  writeFileRuns(
    readFileRuns().map((row) => (row.id === id ? { ...row, createdAt } : row)),
  );
}

async function removeSeededSupabase(): Promise<number> {
  const { serviceClient } = await import('../lib/store/supabase.ts');
  const client = serviceClient();
  if (!client) throw new Error('Supabase client is not configured');
  const { data, error } = await client
    .from('agent_runs')
    .delete()
    .like('output_text', `${SEED_MARKER}%`)
    .select('id');
  if (error) throw new Error(`clean failed: ${error.message}`);
  return (data ?? []).length;
}

function removeSeededFile(): number {
  const rows = readFileRuns();
  const kept = rows.filter(
    (row) => !(typeof row.outputText === 'string' && row.outputText.startsWith(SEED_MARKER)),
  );
  writeFileRuns(kept);
  return rows.length - kept.length;
}

/** Итоговая сводка: сразу видно, что сид действительно попал в окно фетчера. */
async function printDigestSummary(): Promise<void> {
  const costFetcher = await import('../lib/agents/tools/cost-fetcher.ts');
  costFetcher.clearFinopsDigestCache();
  const digest = await costFetcher.fetchCostOptimizerDigest();
  console.log(
    `\nДайджест за ${digest.windowDays} дн.: прогонов ${digest.totals.runs},` +
      ` с ценой ${digest.totals.pricedRuns} (${digest.coverage.pricedPct}%),` +
      ` расход $${digest.totals.totalUsd.toFixed(6)}, аномалий ${digest.bloat.count}.`,
  );
  console.log(
    'Модели: ' +
      digest.byModel.map((row) => `${row.model} (${row.runs}, $${row.totalUsd.toFixed(6)})`).join(', '),
  );

  if (showBlock) {
    console.log('\n--- FINOPS_DATA (тот же текст уходит в промпт роли) ---');
    console.log(costFetcher.formatFinopsDigest(digest));
  }
}

async function main(): Promise<void> {
  const { isSupabaseReady } = await import('../lib/store/supabase.ts');
  const store = await import('../lib/agents/store.ts');
  const pricing = await import('../lib/agents/pricing.ts');

  const mode = (await isSupabaseReady()) ? 'supabase' : 'file';

  if (clean) {
    const removed = mode === 'supabase' ? await removeSeededSupabase() : removeSeededFile();
    console.log(`Удалено тестовых строк (${SEED_MARKER}) в ${mode}: ${removed}.`);
    await printDigestSummary();
    return;
  }

  console.log(`Хранилище: ${mode}${mode === 'file' ? ` (${runsFile})` : ''}.`);
  console.log(
    `Создаю ${count} тестовых прогонов (${SEED_MARKER}) за последние ${spreadDays} дн.` +
      ' Это фейковая телеметрия для проверки отчёта, не реальные расходы.',
  );

  const agents = await store.listAgents();
  if (agents.length === 0) {
    throw new Error('Список агентов пуст: сначала выполните миграцию 008 или создайте data/agents.json.');
  }
  const bySlug = new Map(agents.map((agent) => [agent.slug, agent]));
  const fallback = agents[0];

  const seeded: SeededRun[] = [];
  const now = Date.now();

  for (let index = 0; index < count; index += 1) {
    const template = TEMPLATES[index % TEMPLATES.length];
    const agent = bySlug.get(template.agentSlug) ?? fallback;
    const usage = {
      promptTokens: template.promptTokens,
      completionTokens: template.completionTokens,
    };
    const estimate = pricing.estimateCostUsd(template.model, usage);
    if (estimate === null) {
      console.warn(
        `! ${template.model} нет в прайсе MODEL_PRICES: cost_usd будет null. Добавьте модель в lib/agents/pricing.ts.`,
      );
    }

    /**
     * Пишем штатным `createAgentRun`: он сам считает `cost_usd` по прайсу и
     * сам выбирает Supabase/файл. Поэтому сид проверяет ровно тот же путь
     * записи, которым ходят настоящие прогоны.
     */
    const run = await store.createAgentRun({
      agentId: agent.id,
      status: template.status ?? 'success',
      outputText:
        `${SEED_MARKER} Тестовый прогон для FinOps-отчёта: модель ${template.model}.` +
        ' Создан scripts/seed-finops-test.mts; удаляется флагом --clean.',
      valueGenerated: true,
      provider: template.provider,
      model: template.model,
      usage,
      latencyMs: template.latencyMs,
    });

    // Разносим строки по дням, иначе блок «По дням» в отчёте — одна точка.
    const daysAgo = index % spreadDays;
    const createdAt = new Date(now - daysAgo * 86_400_000 - index * 37 * 60_000).toISOString();
    if (mode === 'supabase') {
      await backdateSupabase(run.id, createdAt);
    } else {
      backdateFile(run.id, createdAt);
    }
    seeded.push({ id: run.id, createdAt });
    console.log(
      `+ ${agent.slug.padEnd(22)} ${template.model.padEnd(24)}` +
        ` in=${String(template.promptTokens).padStart(6)} out=${String(template.completionTokens).padStart(5)}` +
        ` cost=$${(run.costUsd ?? 0).toFixed(6)} ${createdAt.slice(0, 10)}`,
    );
  }

  await printDigestSummary();
  console.log(
    `\nГотово: ${seeded.length} строк в ${mode}.` +
      ` Удалить: npx tsx scripts/seed-finops-test.mts --clean${useFile ? ' --file' : ''}`,
  );
}

try {
  await main();
} catch (error) {
  console.error('Сид FinOps не выполнен:', error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
