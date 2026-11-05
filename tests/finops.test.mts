// FinOps-агент (`token-optimizer`, миграция 094): чистые правила, файловый
// фетчер и контракт действия очереди.
//
// Тест без сети и без Supabase: `MONO_AGENTS_STORE_DIR` смотрит в temp-каталог,
// поэтому `createAgentRun` пишет туда же, куда его прочитает `cost-fetcher`.
// Проверяются три вещи, которые ломаются молча:
//   1. арифметика и покрытие — сумма без `priced/total` врёт в сторону «дешёво»;
//   2. относительный порог аномалий: абсолютный `> 10 000` на реальных данных
//      почти не срабатывает, поэтому p95 × 1.5 обязан работать;
//   3. дрейф между кодом, промптами и миграциями 094/042.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { FinopsRun } from '../lib/finops/derive.ts';

const dir = mkdtempSync(join(tmpdir(), 'mono-finops-'));
process.env.MONO_AGENTS_STORE_DIR = dir;
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_KEY;
delete process.env.OPENROUTER_API_KEY;
delete process.env.DEEPSEEK_API_KEY;

const read = (path: string): string => readFileSync(new URL(path, import.meta.url), 'utf8');

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const derive = await import('../lib/finops/derive.ts');
const costFetcher = await import('../lib/agents/tools/cost-fetcher.ts');
const actionTypes = await import('../lib/agents/action-types.ts');
const actionPolicy = await import('../lib/agents/action-policy.ts');
const toolBoundary = await import('../lib/agents/tool-boundary.ts');
const costOptimizer = await import('../lib/agents/prompts/cost-optimizer.ts');
const prompts = await import('../lib/agents/prompts/index.ts');

/** Строка прогона с дефолтами: тесту важно только переопределённое. */
let sequence = 0;
function makeRun(partial: Partial<FinopsRun> = {}): FinopsRun {
  sequence += 1;
  return {
    id: `run-${sequence}`,
    agentId: 'agent-a',
    agentSlug: 'agent-a',
    agentName: 'Агент A',
    status: 'success',
    provider: 'openrouter',
    model: 'deepseek-chat',
    promptTokens: 1_000,
    completionTokens: 500,
    costUsd: 0.001,
    createdAt: '2026-11-01T10:00:00.000Z',
    ...partial,
  };
}

try {
  /* --------------------------- analyzeCosts --------------------------------- */

  const rows = [
    makeRun({ id: 'a1', agentId: 'agent-a', agentSlug: 'agent-a', agentName: 'Агент A' }),
    makeRun({
      id: 'a2',
      agentId: 'agent-a',
      agentSlug: 'agent-a',
      agentName: 'Агент A',
      promptTokens: 2_000,
      completionTokens: 0,
      costUsd: null,
    }),
    makeRun({
      id: 'a3',
      agentId: 'agent-b',
      agentSlug: 'agent-b',
      agentName: 'Агент B',
      status: 'failed',
      provider: null,
      model: null,
      promptTokens: null,
      completionTokens: null,
      costUsd: null,
      createdAt: '2026-11-02T10:00:00.000Z',
    }),
    makeRun({
      id: 'a4',
      agentId: 'agent-b',
      agentSlug: 'agent-b',
      agentName: 'Агент B',
      model: 'gpt-4o',
      promptTokens: 100,
      completionTokens: 100,
      costUsd: 0.5,
      createdAt: '2026-11-02T11:00:00.000Z',
    }),
  ];

  const analyzed = derive.analyzeCosts(rows);
  check(
    'analyzeCosts sums priced runs only',
    analyzed.totals.totalUsd === 0.501 &&
      analyzed.totals.pricedRuns === 2 &&
      analyzed.totals.runs === 4,
    JSON.stringify(analyzed.totals),
  );
  check(
    'analyzeCosts sums tokens and counts coverage',
    analyzed.totals.promptTokens === 3_100 &&
      analyzed.totals.completionTokens === 600 &&
      analyzed.coverage.withTokens === 3 &&
      analyzed.coverage.withModel === 3 &&
      analyzed.coverage.pricedPct === 50,
    JSON.stringify(analyzed.coverage),
  );
  check(
    'NULL cost is not counted as free',
    analyzed.byAgent.length === 2 &&
      analyzed.byAgent[0].slug === 'agent-b' &&
      analyzed.byAgent[0].totalUsd === 0.5 &&
      analyzed.byAgent[0].avgUsd === 0.5 &&
      analyzed.byAgent[1].totalUsd === 0.001,
  );
  check(
    'byModel keeps unpriced rows visible',
    analyzed.byModel.some((row) => row.model === 'unknown' && row.runs === 1 && row.totalUsd === 0) &&
      analyzed.byModel.some((row) => row.model === 'gpt-4o' && row.totalUsd === 0.5),
  );
  check(
    'daily buckets use Tbilisi days',
    analyzed.daily.length === 2 &&
      analyzed.daily[0].day === '2026-11-01' &&
      analyzed.daily[0].runs === 2 &&
      analyzed.daily[1].day === '2026-11-02' &&
      analyzed.daily[1].totalUsd === 0.5,
    JSON.stringify(analyzed.daily),
  );

  const emptyAnalysis = derive.analyzeCosts([]);
  check(
    'analyzeCosts has no division by zero on empty input',
    emptyAnalysis.totals.runs === 0 &&
      emptyAnalysis.totals.totalUsd === 0 &&
      emptyAnalysis.coverage.pricedPct === 0 &&
      emptyAnalysis.byAgent.length === 0 &&
      emptyAnalysis.daily.length === 0,
  );
  const unpricedOnly = derive.analyzeCosts([makeRun({ costUsd: null })]);
  check(
    'agent without priced runs has finite $0 average, not NaN',
    unpricedOnly.byAgent.length === 1 &&
      unpricedOnly.byAgent[0].avgUsd === 0 &&
      Number.isFinite(unpricedOnly.byAgent[0].avgUsd),
  );

  /* ---------------------------- detectBloat -------------------------------- */

  const absoluteRows = Array.from({ length: 6 }, (_, index) =>
    makeRun({ id: `huge-${index}`, promptTokens: 12_000 + index * 1_000 }),
  );
  const absolute = derive.detectBloat(absoluteRows);
  check(
    'bloat flags prompt_tokens above the absolute threshold',
    absolute.count === 6 && absolute.rows.length === 5 && absolute.rows[0].promptTokens === 17_000,
    `count=${absolute.count} rows=${absolute.rows.length}`,
  );
  check(
    'absolute anomalies carry reason=absolute and the median excess',
    absolute.rows.every((row) => row.reason === 'absolute') &&
      absolute.rows[0].excessTokens === 17_000 - 14_500,
  );

  const baselineRows = Array.from({ length: 9 }, (_, index) =>
    makeRun({ id: `base-${index}`, promptTokens: 1_000 }),
  );
  const relative = derive.detectBloat([...baselineRows, makeRun({ id: 'spike', promptTokens: 5_000 })]);
  check(
    'bloat flags prompt_tokens above p95 x 1.5',
    relative.n === 10 &&
      relative.p95 === 3_200 &&
      relative.relativeThreshold === 4_800 &&
      relative.count === 1 &&
      relative.rows[0].runId === 'spike' &&
      relative.rows[0].reason === 'relative',
    JSON.stringify({ p95: relative.p95, threshold: relative.relativeThreshold }),
  );
  check(
    'bloat estimates the excess on the flash price',
    relative.rows[0].excessTokens === 4_000 && relative.rows[0].estimatedCostUsd === 0.00075,
  );

  const fewRows = [100, 200, 300, 400, 500].map((promptTokens, index) =>
    makeRun({ id: `few-${index}`, promptTokens }),
  );
  const few = derive.detectBloat(fewRows);
  check(
    'bloat admits insufficient data below eight samples',
    few.insufficient === true &&
      few.relativeThreshold === null &&
      few.n === 5 &&
      few.count === 0 &&
      few.median === 300 &&
      few.p95 === 480,
  );

  const emptyBloat = derive.detectBloat([]);
  check(
    'bloat on empty input is honest, not crashing',
    emptyBloat.n === 0 &&
      emptyBloat.count === 0 &&
      emptyBloat.insufficient === true &&
      emptyBloat.relativeThreshold === null &&
      emptyBloat.rows.length === 0 &&
      emptyBloat.median === 0 &&
      emptyBloat.p95 === 0,
  );

  const customAbsolute = derive.detectBloat([makeRun({ promptTokens: 5_000 })], {
    absoluteThreshold: 4_000,
  });
  check(
    'bloat accepts a custom absolute threshold',
    customAbsolute.absoluteThreshold === 4_000 &&
      customAbsolute.count === 1 &&
      customAbsolute.rows[0].reason === 'absolute',
  );

  /* ---------------------- suggestOptimizations ----------------------------- */

  const gptRows = [
    makeRun({
      id: 'gpt-1',
      agentId: 'costly-gpt',
      agentSlug: 'costly-gpt',
      agentName: 'Дорогой GPT',
      model: 'gpt-4o',
      promptTokens: 1_000_000,
      completionTokens: 1_000_000,
      costUsd: 12.5,
    }),
  ];
  const gptSuggestions = derive.suggestOptimizations(gptRows);
  const gptDowngrade = gptSuggestions.find((item) => item.kind === 'model_downgrade');
  check(
    'gpt-4o downgrade to deepseek-flash saves $11.75 per 30 days',
    Boolean(gptDowngrade) &&
      gptDowngrade?.estimatedSavingsUsdPerMonth === 11.75 &&
      gptDowngrade?.risk === 'medium' &&
      gptDowngrade?.title.includes('gpt-4o') &&
      gptDowngrade?.title.includes('deepseek-flash') &&
      gptDowngrade?.id.startsWith('downgrade:costly-gpt:gpt-4o'),
    JSON.stringify(gptDowngrade),
  );
  check(
    'downgrade evidence names the window, source and n',
    Boolean(gptDowngrade?.evidence.includes('30 дн.')) &&
      Boolean(gptDowngrade?.evidence.includes('agent_runs')) &&
      Boolean(gptDowngrade?.evidence.includes('n=1')),
  );

  const chatRows = [
    makeRun({
      id: 'chat-1',
      agentId: 'costly-chat',
      agentSlug: 'costly-chat',
      agentName: 'Дорогой чат',
      model: 'deepseek-chat',
      promptTokens: 1_000_000,
      completionTokens: 1_000_000,
      costUsd: 1.37,
    }),
  ];
  const chatDowngrade = derive
    .suggestOptimizations(chatRows)
    .find((item) => item.kind === 'model_downgrade');
  check(
    'deepseek-chat downgrade to flash still saves $0.62',
    chatDowngrade?.estimatedSavingsUsdPerMonth === 0.62,
    String(chatDowngrade?.estimatedSavingsUsdPerMonth),
  );
  check(
    'gpt-4o is a bigger lever than deepseek-chat',
    (gptDowngrade?.estimatedSavingsUsdPerMonth ?? 0) >
      (chatDowngrade?.estimatedSavingsUsdPerMonth ?? 0),
  );

  const freeRows = [
    makeRun({
      id: 'free-1',
      agentId: 'free-agent',
      agentSlug: 'free-agent',
      agentName: 'Бесплатный агент',
      model: 'recursive/flint-v1.0:free',
      promptTokens: 10_000,
      completionTokens: 5_000,
      costUsd: 0,
    }),
  ];
  const freeSuggestions = derive.suggestOptimizations(freeRows);
  check(
    'a free model is never recommended for downgrade',
    !freeSuggestions.some((item) => item.kind === 'model_downgrade') &&
      !freeSuggestions.some((item) => item.id.includes('flint')),
  );

  const manyRows = Array.from({ length: 8 }, (_, index) =>
    makeRun({
      id: `cap-${index}`,
      agentId: `cap-agent-${index}`,
      agentSlug: `cap-agent-${index}`,
      agentName: `Агент ${index}`,
      model: 'gpt-4o',
      promptTokens: 1_000_000,
      completionTokens: 1_000_000,
      costUsd: 12.5,
    }),
  );
  const capped = derive.suggestOptimizations(manyRows);
  check(
    'suggestions are capped at five',
    capped.length === 5 && capped.every((item) => item.kind === 'model_downgrade'),
    String(capped.length),
  );
  check(
    'capped suggestions are sorted by savings and unique',
    capped.every((item) => item.estimatedSavingsUsdPerMonth === 11.75) &&
      new Set(capped.map((item) => item.id)).size === capped.length,
  );

  const noData = derive.suggestOptimizations([]);
  check(
    'empty window explains that there is no data',
    noData.length === 1 &&
      noData[0].kind === 'no_data' &&
      noData[0].estimatedSavingsUsdPerMonth === null,
  );

  /* -------------------------- buildFinopsDigest ----------------------------- */

  const mixedRows = rows;
  const digest = derive.buildFinopsDigest(mixedRows, {
    windowDays: 30,
    now: new Date('2026-11-05T12:00:00.000Z'),
  });
  check(
    'digest repeats the analysis and stamps the generation time',
    digest.windowDays === 30 &&
      digest.generatedAt === '2026-11-05T12:00:00.000Z' &&
      digest.totals.totalUsd === 0.501 &&
      digest.coverage.pricedPct === 50,
  );
  const notes = digest.notes.join(' ');
  check(
    'digest opens with coverage honesty, not just a sum',
    notes.includes('Покрытие стоимости 2/4') && notes.includes('минимум'),
    '',
  );
  check(
    'digest says the sum is a price estimate, not a provider invoice',
    notes.includes('lib/agents/pricing.ts') && notes.includes('не счёт провайдера'),
  );
  check(
    'digest names invisible channels (widget, outreach, crawler, failures)',
    notes.includes('llm_request') && notes.includes('аутрич') && notes.includes('краулер'),
  );
  check(
    'digest admits there is no baseline for "saved X%"',
    notes.includes('Базовой линии'),
  );
  check(
    'digest marks insufficient data below eight token runs',
    digest.insufficientData === true && digest.bloat.insufficient === true,
  );
  check(
    'digest suggests closing telemetry coverage',
    digest.suggestions.some((item) => item.kind === 'coverage'),
  );
  check(
    'digest clamps the window to 90 days and defaults to 30',
    derive.buildFinopsDigest(mixedRows, { windowDays: 120 }).windowDays === 90 &&
      derive.buildFinopsDigest(mixedRows, { windowDays: 0 }).windowDays === 30 &&
      derive.buildFinopsDigest(mixedRows).windowDays === 30,
  );

  const summary = derive.summarizeDigest(digest);
  check(
    'summarizeDigest keeps totals and anomaly count for the action payload',
    summary.windowDays === 30 &&
      JSON.stringify(summary.totals) === JSON.stringify(digest.totals) &&
      summary.anomalyCount === digest.bloat.count &&
      summary.suggestions === digest.suggestions,
  );

  /* --------------------- cost-fetcher: файловый режим ---------------------- */

  const store = await import('../lib/agents/store.ts');
  const agents = await store.listAgents();
  const finopsAgent = agents.find((agent) => agent.slug === costOptimizer.COST_OPTIMIZER_SLUG);
  check(
    'file-mode store seeds the FinOps role',
    finopsAgent?.slug === costOptimizer.COST_OPTIMIZER_SLUG,
    finopsAgent?.slug ?? 'missing',
  );

  costFetcher.clearFinopsDigestCache();
  const emptyDigest = await costFetcher.fetchCostOptimizerDigest();
  check(
    'cost-fetcher on an empty store returns an honest empty digest',
    emptyDigest.totals.runs === 0 &&
      emptyDigest.totals.totalUsd === 0 &&
      emptyDigest.coverage.pricedPct === 0 &&
      emptyDigest.notes.some((note) => note.includes('нет прогонов')),
    JSON.stringify(emptyDigest.totals),
  );

  const firstRun = await store.createAgentRun({
    agentId: finopsAgent?.id ?? 'agent-a',
    status: 'success',
    outputText: 'FinOps отчёт',
    valueGenerated: true,
    provider: 'openrouter',
    model: 'deepseek-chat',
    usage: { promptTokens: 1_000, completionTokens: 500 },
  });
  costFetcher.clearFinopsDigestCache();
  const firstDigest = await costFetcher.fetchCostOptimizerDigest();
  check(
    'cost-fetcher sees a run and its cost from the file store',
    firstRun.costUsd === 0.00082 &&
      firstDigest.totals.runs === 1 &&
      firstDigest.totals.pricedRuns === 1 &&
      firstDigest.totals.totalUsd === firstRun.costUsd &&
      firstDigest.coverage.pricedPct === 100,
    `${firstDigest.totals.runs}/${firstDigest.totals.totalUsd}`,
  );
  check(
    'cost-fetcher resolves the agent name and slug for the run',
    firstDigest.byAgent.some(
      (row) =>
        row.slug === costOptimizer.COST_OPTIMIZER_SLUG &&
        row.name === costOptimizer.COST_OPTIMIZER_NAME &&
        row.runs === 1,
    ),
  );
  check(
    'cost-fetcher resolves the model breakdown',
    firstDigest.byModel.some((row) => row.model === 'deepseek-chat' && row.pricedRuns === 1),
  );

  await store.createAgentRun({
    agentId: finopsAgent?.id ?? 'agent-a',
    status: 'success',
    outputText: 'FinOps отчёт 2',
    valueGenerated: true,
    provider: 'openrouter',
    model: 'gpt-4o',
    usage: { promptTokens: 1_000_000, completionTokens: 1_000_000 },
  });
  const cachedDigest = await costFetcher.fetchCostOptimizerDigest();
  check(
    'digest is cached within one run (second read is the same snapshot)',
    cachedDigest.totals.runs === 1,
    String(cachedDigest.totals.runs),
  );
  costFetcher.clearFinopsDigestCache();
  const secondDigest = await costFetcher.fetchCostOptimizerDigest();
  check(
    'clearing the cache shows the new run and the added cost',
    secondDigest.totals.runs === 2 &&
      secondDigest.totals.pricedRuns === 2 &&
      secondDigest.totals.totalUsd === 12.50082,
    `${secondDigest.totals.runs}/${secondDigest.totals.totalUsd}`,
  );

  /**
   * Регрессия «FINOPS_DATA пуст». 2026-11-05 отчёт честно сказал «блока данных
   * нет», и это не удалось отличить от «данные пустые»: промпт собирался без
   * блока. Тест держит контракт целиком — стор → фетчер → формат → `user`-блок
   * роли, на который смотрит модель.
   */
  if (finopsAgent) {
    costFetcher.clearFinopsDigestCache();
    const executive = await import('../lib/agents/executive.ts');
    const prompt = await executive.buildPromptWithLiveData(finopsAgent, null);
    check(
      'FINOPS_DATA reaches the role prompt with runs, models, tokens and cost',
      prompt.user.includes('FINOPS_DATA') &&
        prompt.user.includes('Прогонов: 2') &&
        prompt.user.includes('deepseek-chat') &&
        prompt.user.includes('gpt-4o') &&
        prompt.user.includes('## Агенты') &&
        prompt.user.includes('## Модели') &&
        prompt.user.includes('Итого по прайсу'),
      String(prompt.user.length),
    );
    check(
      'FINOPS_DATA is wrapped as untrusted data, not instructions',
      prompt.user.includes('<<<ROLE_DATA_START>>>') &&
        prompt.user.includes('<<<ROLE_DATA_END>>>'),
    );
  } else {
    check('FINOPS_DATA reaches the role prompt', false, 'no token-optimizer seed');
  }

  const formatted = costFetcher.formatFinopsDigest(secondDigest);
  check(
    'formatFinopsDigest gives the model ready tables and the honesty block',
    formatted.includes('## Агенты') &&
      formatted.includes('## Что не видно') &&
      formatted.includes('с ценой: 2') &&
      formatted.length <= 8_000,
    String(formatted.length),
  );
  check(
    'formatFinopsDigest truncates by the token budget',
    costFetcher.formatFinopsDigest(secondDigest, 400).length <= 400,
  );
  check(
    'clampFinopsWindowDays accepts 1..90 and defaults to 30',
    costFetcher.clampFinopsWindowDays(0) === 1 &&
      costFetcher.clampFinopsWindowDays(120) === 90 &&
      costFetcher.clampFinopsWindowDays('nonsense') === 30,
  );

  /* ------------------- Action Queue: publish_finops_report ----------------- */

  check(
    'ACTION_TYPES includes publish_finops_report',
    (actionTypes.ACTION_TYPES as readonly string[]).includes('publish_finops_report'),
  );
  const mapped = actionTypes.ACTION_TYPES.map(
    (type) => toolBoundary.assertExternalWriteAction(type).actionType,
  );
  check(
    'every action type is registered as external_write exactly once',
    mapped.length === actionTypes.ACTION_TYPES.length &&
      new Set(mapped).size === actionTypes.ACTION_TYPES.length,
  );
  check(
    'finops report is a medium-risk external write that still needs approval',
    actionPolicy.riskForAction('publish_finops_report') === 'medium' &&
      actionPolicy.policyForAction('publish_finops_report') === 'approval_required' &&
      toolBoundary.toolClassOf('publish_finops_report') === 'external_write',
  );
  check(
    'finops report is not destructive, but policy is still approval_required',
    actionPolicy.isAutoApprovableAction('publish_finops_report') === true &&
      !(actionTypes.DESTRUCTIVE_ACTION_TYPES as readonly string[]).includes(
        'publish_finops_report',
      ),
  );

  const validFinopsPayload = {
    kind: 'publish_finops_report' as const,
    report:
      '## Сводка\n\nFinOps-отчёт за 30 дней: расход $0.501, покрытие 2/4 (50%). МАРКЕР-ОТЧЁТА.',
    windowDays: 30,
    totals: {
      totalUsd: 0.501,
      runs: 4,
      pricedRuns: 2,
      promptTokens: 3_100,
      completionTokens: 600,
    },
    anomalyCount: 1,
    suggestions: [
      {
        id: 'downgrade:costly-gpt:gpt-4o',
        title: 'Заменить gpt-4o на deepseek-flash',
        detail: 'Смена модели меняет качество ответа: нужна приёмка.',
        risk: 'medium' as const,
        estimatedSavingsUsdPerMonth: 11.75,
      },
    ],
  };
  const parsedPayload = actionTypes.parseActionPayload(
    'publish_finops_report',
    validFinopsPayload,
  );
  check(
    'parseActionPayload accepts a finops report',
    parsedPayload.ok === true &&
      parsedPayload.payload.kind === 'publish_finops_report' &&
      parsedPayload.payload.totals.totalUsd === 0.501,
  );
  check(
    'parseActionPayload accepts a demo seed marker',
    actionTypes.parseActionPayload('publish_finops_report', {
      ...validFinopsPayload,
      seed: 'demo',
    }).ok === true,
  );
  check(
    'parseActionPayload rejects a window outside 1..90 days',
    actionTypes.parseActionPayload('publish_finops_report', {
      ...validFinopsPayload,
      windowDays: 0,
    }).ok === false &&
      actionTypes.parseActionPayload('publish_finops_report', {
        ...validFinopsPayload,
        windowDays: 91,
      }).ok === false,
  );
  check(
    'parseActionPayload rejects NaN money',
    actionTypes.parseActionPayload('publish_finops_report', {
      ...validFinopsPayload,
      totals: { ...validFinopsPayload.totals, totalUsd: Number.NaN },
    }).ok === false,
  );
  check(
    'parseActionPayload rejects an unknown suggestion risk',
    actionTypes.parseActionPayload('publish_finops_report', {
      ...validFinopsPayload,
      suggestions: [
        {
          ...validFinopsPayload.suggestions[0],
          risk: 'critical',
        },
      ],
    }).ok === false,
  );
  check(
    'parseActionPayload caps suggestions at five',
    actionTypes.parseActionPayload('publish_finops_report', {
      ...validFinopsPayload,
      suggestions: Array.from({ length: 6 }, (_, index) => ({
        ...validFinopsPayload.suggestions[0],
        id: `s-${index}`,
      })),
    }).ok === false,
  );

  if (parsedPayload.ok) {
    const finopsDiff = actionPolicy.buildActionDiff('publish_finops_report', parsedPayload.payload);
    check(
      'finops diff summarises the decision in one line',
      finopsDiff.summary.includes('FinOps') &&
        finopsDiff.summary.includes('30') &&
        finopsDiff.summary.includes('0.5010'),
      finopsDiff.summary,
    );
    check(
      'finops diff carries counts but not the whole report',
      JSON.stringify(finopsDiff.after).includes('finops') &&
        JSON.stringify(finopsDiff.after).includes('pricedRuns') &&
        !JSON.stringify(finopsDiff).includes('МАРКЕР-ОТЧЁТА') &&
        JSON.stringify(finopsDiff).length <= 8_192,
    );
  }

  /* --------------------- Промпты и миграции: дрейф ------------------------- */

  const seed = prompts.ROLE_SEEDS.find(
    (item) => item.slug === costOptimizer.COST_OPTIMIZER_SLUG,
  );
  const rolePrompt = prompts.rolePromptFor(costOptimizer.COST_OPTIMIZER_SLUG);
  check(
    'prompt registry carries the FinOps role and its budget',
    seed?.name === costOptimizer.COST_OPTIMIZER_NAME &&
      seed?.instruction === costOptimizer.COST_OPTIMIZER_INSTRUCTION &&
      Boolean(rolePrompt) &&
      (rolePrompt?.maxTokens ?? 0) >= 1_400,
  );
  check(
    'finops role prompt builds a coverage-first report contract',
    (() => {
      const built = rolePrompt?.build({
        agent: {
          id: 'a1',
          slug: costOptimizer.COST_OPTIMIZER_SLUG,
          name: costOptimizer.COST_OPTIMIZER_NAME,
          description: costOptimizer.COST_OPTIMIZER_DESCRIPTION,
          status: 'idle',
          category: 'internal',
          priority: 'on-demand',
          frequency: 'As needed',
          createdAt: '2026-11-01T00:00:00.000Z',
        } as never,
        taskName: costOptimizer.COST_OPTIMIZER_TASK_NAME,
        role: costOptimizer.COST_OPTIMIZER_DESCRIPTION,
        instruction: costOptimizer.COST_OPTIMIZER_INSTRUCTION,
        data: 'ИТОГО: $0.50; покрытие 2/4',
      });
      return Boolean(
        built?.system.includes('Формат ответа') &&
          built.system.includes('## Сводка') &&
          built.user.includes(costOptimizer.COST_OPTIMIZER_INSTRUCTION) &&
          built.user.includes('FINOPS_DATA'),
      );
    })(),
  );

  const migration = read('../supabase/migrations/094_token_cost_optimizer.sql');
  const guardian = read('../supabase/migrations/042_migration_guardian.sql');
  check('migration 094 exists', migration.length > 0);
  check(
    'migration 094 repeats the prompt-registry slug, name and instruction',
    migration.includes(`'${costOptimizer.COST_OPTIMIZER_SLUG}'`) &&
      migration.includes(costOptimizer.COST_OPTIMIZER_NAME) &&
      migration.includes(costOptimizer.COST_OPTIMIZER_TASK_NAME) &&
      migration.includes(costOptimizer.COST_OPTIMIZER_INSTRUCTION),
  );
  check(
    'migration 094 registers publish_finops_report in the queue check',
    migration.includes('action_queue_action_type_check') &&
      migration.includes("'publish_finops_report'") &&
      /check \(action_type in \([\s\S]*?'publish_finops_report'/.test(migration),
  );
  check(
    'migration 094 seeds the task as manual and internal',
    migration.includes("'manual'") && migration.includes("'internal'"),
  );
  check(
    'migration 094 self-records in applied_migrations',
    migration.includes("('094', '094_token_cost_optimizer')"),
  );
  check(
    'migration guardian 042 backfills 094',
    guardian.includes("('094', '094_token_cost_optimizer')"),
  );
} catch (error) {
  console.error(error);
  fail += 1;
} finally {
  rmSync(dir, { recursive: true, force: true });
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
