// Observability 092: прайс моделей, разбор usage и форма события трейса.
//
// Тест без Supabase и без сети: проверяет чистые функции, которые определяют,
// что именно попадёт в `agent_runs.cost_usd` и `agent_trace_events`.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** Исходник как текст: тест ловит расхождение прайса и лестницы провайдеров. */
const read = (path: string): string =>
  readFileSync(new URL(path, import.meta.url), 'utf8');

const dir = mkdtempSync(join(tmpdir(), 'mono-observability-'));
process.env.MONO_AGENT_TRACE_STORE = join(dir, 'traces.jsonl');
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_KEY;

const pricing = await import('../lib/agents/pricing.ts');
const llm = await import('../lib/agents/llm.ts');
const trace = await import('../lib/agents/trace.ts');

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

try {
  /* ------------------------------- pricing --------------------------------- */

  check(
    'normalizeModelName strips provider and :free',
    pricing.normalizeModelName('deepseek/deepseek-chat') === 'deepseek-chat' &&
      pricing.normalizeModelName('recursive/flint-v1.0:free') === 'flint-v1.0',
  );

  check(
    'deepseek-chat full million in+out = $1.37',
    pricing.estimateCostUsd('deepseek/deepseek-chat', {
      promptTokens: 1_000_000,
      completionTokens: 1_000_000,
    }) === 1.37,
  );

  check(
    'gpt-4o full million in+out = $12.50',
    pricing.estimateCostUsd('openai/gpt-4o', {
      promptTokens: 1_000_000,
      completionTokens: 1_000_000,
    }) === 12.5,
  );

  check(
    'free model costs exactly zero',
    pricing.estimateCostUsd('recursive/flint-v1.0:free', {
      promptTokens: 10_000,
      completionTokens: 10_000,
    }) === 0,
  );

  check(
    'unknown model -> null, not zero',
    pricing.estimateCostUsd('totally-unknown-model', {
      promptTokens: 100,
      completionTokens: 100,
    }) === null,
  );

  check(
    'gpt-4o-mini is not mistaken for gpt-4o',
    pricing.modelPrice('gpt-4o-mini')?.inputPerMillion === 0.15,
  );

  /* --------------------- покрытие прайса лестницей ------------------------ */

  /*
   * Прогон на модели без цены молча даёт `cost_usd = NULL`, и отчёт о
   * себестоимости начинает врать в сторону «дешёво». Поэтому каждая модель,
   * которую лестница может выбрать по умолчанию, обязана иметь цену.
   */
  const LADDER_DEFAULT_MODELS = [
    'deepseek/deepseek-chat', // OPENROUTER_MODEL, llm.ts
    'openai/gpt-4o', // OPENROUTER_VISION_MODEL
    'deepseek-chat', // DEEPSEEK_MODEL
    'openai/gpt-4o-mini', // AGENTS_FALLBACK_MODEL
    'gpt-4o-mini', // OPENAI_DEFAULT_MODEL, openai-compatible.ts
    'gpt-6-sol', // VIBECODE_DEFAULT_MODEL
    'gemini-3-flash-preview', // VIBECODE_DEFAULT_VISION_MODEL
    'deepseek-flash', // действующее имя DeepSeek (прайс 2026-11)
  ];
  const ladderUnpriced = LADDER_DEFAULT_MODELS.filter(
    (model) => pricing.modelPrice(model) === null,
  );
  check(
    'every default model of the provider ladder has a price',
    ladderUnpriced.length === 0,
    ladderUnpriced.join(', '),
  );

  /*
   * Проверка на дрейф: дефолт поменяли в коде, а в прайс не добавили. Читаем
   * исходники, потому что константы лестницы не экспортируются, а дублировать
   * их в тесте значило бы проверять копию, а не код.
   */
  const sources = [
    read('../lib/agents/llm.ts'),
    read('../lib/llm/openai-compatible.ts'),
  ].join('\n');
  const modelLiterals = [...sources.matchAll(/(?:process\.env\.[A-Z0-9_]+ \|\| |DEFAULT_MODEL = )'([^']+)'/g)]
    .map((match) => match[1])
    .filter((value) => !value.startsWith('http'));
  const sourceUnpriced = [...new Set(modelLiterals)].filter(
    (model) => pricing.modelPrice(model) === null,
  );
  check(
    'no model default in the sources is left unpriced',
    sourceUnpriced.length === 0,
    sourceUnpriced.join(', '),
  );

  check(
    'deepseek/flash resolves like the bare name',
    pricing.modelPrice('deepseek/deepseek-flash')?.inputPerMillion ===
      pricing.modelPrice('deepseek-flash')?.inputPerMillion,
  );

  check(
    'legacy deepseek-v4-flash alias bills as flash',
    pricing.modelPrice('deepseek-v4-flash')?.outputPerMillion === 0.6 &&
      pricing.modelPrice('deepseek-v4-flash-vision-exp')?.outputPerMillion === 0.6,
  );

  /*
   * Инвариант рекомендаций: флэш обязан быть дешевле чата, иначе
   * `suggest_model_downgrade` покажет отрицательную экономию и потеряет смысл.
   */
  const flash = pricing.modelPrice('deepseek-flash');
  const chat = pricing.modelPrice('deepseek-chat');
  check(
    'flash is cheaper than chat on both directions',
    Boolean(
      flash &&
        chat &&
        flash.inputPerMillion < chat.inputPerMillion &&
        flash.outputPerMillion < chat.outputPerMillion,
    ),
  );

  check(
    'cost is rounded to six decimals',
    pricing.estimateCostUsd('deepseek-chat', { promptTokens: 1, completionTokens: 1 }) === 0.000001,
  );

  /* --------------------------------- usage --------------------------------- */

  check(
    'parseTokenUsage reads OpenAI usage',
    JSON.stringify(llm.parseTokenUsage({ usage: { prompt_tokens: 12, completion_tokens: 7 } })) ===
      JSON.stringify({ promptTokens: 12, completionTokens: 7 }),
  );

  check(
    'parseTokenUsage accepts input/output aliases',
    JSON.stringify(llm.parseTokenUsage({ usage: { input_tokens: 3, output_tokens: 4 } })) ===
      JSON.stringify({ promptTokens: 3, completionTokens: 4 }),
  );

  check('parseTokenUsage returns undefined when usage absent', llm.parseTokenUsage({}) === undefined);

  /* --------------------------------- trace --------------------------------- */

  const row = trace.buildTraceRow(
    {
      traceId: '11111111-1111-4111-8111-111111111111',
      name: 'llm_call',
      agentSlug: 'client-aeo-auditor',
      startTime: new Date('2026-11-05T10:00:00.000Z'),
      endTime: new Date('2026-11-05T10:00:01.250Z'),
      status: 'ok',
      attributes: {
        provider: 'openrouter',
        model: 'deepseek/deepseek-chat',
        cost_usd: 0.001234,
        prompt: 'x'.repeat(5_000),
      },
    },
    new Date('2026-11-05T10:00:01.250Z'),
  );

  check('trace row keeps trace_id and name', row.trace_id === '11111111-1111-4111-8111-111111111111' && row.name === 'llm_call');
  check('trace row computes duration from times', row.duration_ms === 1_250);
  check('trace row truncates long attribute strings', String(row.attributes.prompt).length <= 501);
  check(
    'trace row keeps cost as number',
    row.attributes.cost_usd === 0.001234,
  );

  const huge = trace.compactTraceAttributes({ payload: 'y'.repeat(30_000) });
  check(
    'huge attribute string is capped at the source',
    String(huge.payload).length <= 501 && JSON.stringify(huge).length <= 12_000,
  );

  // Много длинных ключей: после построчной обрезки объект всё ещё больше лимита,
  // поэтому включается режим preview с явным флагом.
  const many = Object.fromEntries(
    Array.from({ length: 100 }, (_, index) => [`key_${index}`, 'z'.repeat(500)]),
  );
  const manyCompact = trace.compactTraceAttributes(many);
  check(
    'oversized attribute map becomes a bounded preview',
    manyCompact.truncated === true && String(manyCompact.preview).length <= 12_000,
  );

  check(
    'formatCostUsd renders six decimals',
    pricing.formatCostUsd(0.0012) === '$0.001200' && pricing.formatCostUsd(null) === '—',
  );

  /* ------------------------- cost persistence ------------------------------ */
  // Файловый режим — та же функция `createAgentRun`, что пишет строку в
  // Supabase. Проверяем, что стоимость считается при записи, а не в UI.
  process.env.MONO_AGENTS_STORE_DIR = dir;
  const store = await import('../lib/agents/store.ts');
  const run = await store.createAgentRun({
    agentId: '11111111-1111-4111-8111-111111111111',
    status: 'success',
    outputText: 'тестовый отчёт',
    valueGenerated: true,
    provider: 'openrouter',
    model: 'deepseek/deepseek-chat',
    usage: { promptTokens: 1_000, completionTokens: 500 },
    latencyMs: 1_234,
    traceId: '22222222-2222-4222-8222-222222222222',
  });

  check('createAgentRun stores provider/model', run.provider === 'openrouter' && run.model === 'deepseek/deepseek-chat');
  check('createAgentRun stores tokens', run.promptTokens === 1_000 && run.completionTokens === 500);
  check('createAgentRun computes cost at write time', run.costUsd === 0.00082);
  check('createAgentRun stores latency and trace id', run.latencyMs === 1_234 && run.traceId === '22222222-2222-4222-8222-222222222222');

  const recent = await store.listAgentRunsForObservability(5);
  check(
    'observability projection returns cost',
    recent.length === 1 && recent[0].costUsd === 0.00082 && recent[0].provider === 'openrouter',
  );
} finally {
  rmSync(dir, { recursive: true, force: true });
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exitCode = 1;
