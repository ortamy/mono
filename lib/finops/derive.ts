/**
 * Детерминированное ядро FinOps-агента (`token-optimizer`).
 *
 * Зачем отдельный модуль, а не «пусть модель посчитает». Модель не умеет
 * складывать пятьсот строк: она выдумает сумму, и это попадёт в отчёт о
 * деньгах. Поэтому все числа считает этот файл, а роль только интерпретирует
 * готовый дайджест. Модуль изоморфный: ни `node:*`, ни Supabase, ни сети —
 * правила проверяются тестом на фикстурах без базы.
 *
 * Границы честности (из Pre-Flight `reports/PREFLIGHT_TOKEN_COST_OPTIMIZER_2026-11-05.md`):
 *   • `cost_usd` есть только у успешных прогонов, где пришёл `usage` и модель
 *     есть в прайсе. `NULL` — «неизвестно», а не «бесплатно», поэтому рядом с
 *     каждой суммой живёт покрытие (`priced / total`);
 *   • абсолютный порог `prompt_tokens > 10 000` на реальных данных не
 *     срабатывает (измеренный максимум ~6,3 тыс.). `detectBloat` считает и его,
 *     и относительный порог p95×k, чтобы инструмент не отвечал вечно «всё
 *     хорошо»;
 *   • «топ дорогих агентов» — это рейтинг покрытых телеметрией прогонов, а не
 *     полный расход: аутрич-пакет, краулер и упавшие прогоны денег не пишут.
 */

import { MODEL_PRICES, estimateCostUsd, modelPrice } from '@/lib/agents/pricing';

/** Окно по умолчанию: 30 дней, как `RANGE_DAYS` в админских метриках. */
export const FINOPS_DEFAULT_WINDOW_DAYS = 30;
/** Потолок окна: дальше — это уже «вся история», а не оперативный срез. */
export const FINOPS_MAX_WINDOW_DAYS = 90;

/** Порог «аномально большого контекста» из постановки. */
export const FINOPS_BLOAT_ABSOLUTE_TOKENS = 10_000;
/** Во сколько раз p95 нужно превысить, чтобы это считалось выбросом. */
export const FINOPS_BLOAT_RELATIVE_MULTIPLIER = 1.5;
/** Минимальная выборка: меньше — p95 не статистика, а шум. */
export const FINOPS_BLOAT_MIN_SAMPLE = 8;
/** Сколько «жирных» запросов показываем в дайджесте и панели. */
export const FINOPS_MAX_BLOAT_ROWS = 5;
/** Сколько предложений возвращаем: лучше пять честных, чем тридцать. */
export const FINOPS_MAX_SUGGESTIONS = 5;

/** Строка прогона, уже обогащённая именем агента (join делает фетчер). */
export interface FinopsRun {
  id: string;
  agentId: string;
  agentSlug: string;
  agentName: string;
  status: string;
  provider: string | null;
  model: string | null;
  promptTokens: number | null;
  completionTokens: number | null;
  costUsd: number | null;
  createdAt: string;
}

export interface FinopsTotals {
  totalUsd: number;
  runs: number;
  pricedRuns: number;
  promptTokens: number;
  completionTokens: number;
}

/**
 * Покрытие телеметрии — метрика доверия, а не мусор.
 *
 * `pricedPct` — доля прогонов, у которых есть `cost_usd`. При значении меньше
 * 100 любую сумму в отчёте нужно читать как «минимум», а не как «расход».
 */
export interface FinopsCoverage {
  runs: number;
  priced: number;
  withTokens: number;
  withModel: number;
  pricedPct: number;
}

export interface AgentCostRow {
  agentId: string;
  slug: string;
  name: string;
  runs: number;
  pricedRuns: number;
  totalUsd: number;
  avgUsd: number;
  promptTokens: number;
  completionTokens: number;
}

export interface ModelCostRow {
  model: string;
  runs: number;
  pricedRuns: number;
  totalUsd: number;
  promptTokens: number;
  completionTokens: number;
}

export interface DailyCostRow {
  day: string;
  totalUsd: number;
  runs: number;
}

export interface BloatRow {
  runId: string;
  agentSlug: string;
  agentName: string;
  model: string | null;
  promptTokens: number;
  createdAt: string;
  /** Насколько вход больше медианы: «перерасход» в токенах. */
  excessTokens: number;
  /** Во сколько раз дешевле был бы вход по цене `deepseek-flash`. */
  estimatedCostUsd: number | null;
  reason: 'absolute' | 'relative';
}

export interface BloatReport {
  /** Сколько прогонов вообще имели `prompt_tokens`. */
  n: number;
  /** Сколько строк признано аномальными (может быть больше, чем в `rows`). */
  count: number;
  median: number;
  p95: number;
  absoluteThreshold: number;
  /** Относительный порог или `null`, если выборки не хватает. */
  relativeThreshold: number | null;
  insufficient: boolean;
  rows: BloatRow[];
}

export type FinopsSuggestionKind =
  | 'model_downgrade'
  | 'context_trim'
  | 'coverage'
  | 'no_data';

export interface FinopsSuggestion {
  id: string;
  kind: FinopsSuggestionKind;
  title: string;
  detail: string;
  risk: 'low' | 'medium' | 'high';
  /** Оценка экономии за 30 дней; `null` — экономию в долларах не посчитать. */
  estimatedSavingsUsdPerMonth: number | null;
  /** Чем подтверждено: период, источник, n. */
  evidence: string;
}

export interface FinopsDigest {
  windowDays: number;
  generatedAt: string;
  totals: FinopsTotals;
  coverage: FinopsCoverage;
  byAgent: AgentCostRow[];
  byModel: ModelCostRow[];
  daily: DailyCostRow[];
  bloat: BloatReport;
  suggestions: FinopsSuggestion[];
  /** Честные оговорки: что не видно и почему сумма не равна счёту. */
  notes: string[];
  /** Меньше 8 прогонов с токенами — статистика не имеет смысла. */
  insufficientData: boolean;
}

/** Компактная проекция для payload `action_queue` (без полного дайджеста). */
export interface FinopsDraftSummary {
  windowDays: number;
  totals: FinopsTotals;
  anomalyCount: number;
  suggestions: FinopsSuggestion[];
}

const COST_SCALE = 1_000_000;

function roundUsd(value: number): number {
  return Math.round(value * COST_SCALE) / COST_SCALE;
}

function finiteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/** Ключ дня по Тбилиси — чтобы дни совпадали с остальной админской аналитикой. */
export function tbilisiDayKey(value: string | Date): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tbilisi',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const pick = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  return `${pick('year')}-${pick('month')}-${pick('day')}`;
}

/** Линейная интерполяция между соседними значениями — как `percentile_cont` в SQL. */
export function percentile(values: number[], fraction: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((left, right) => left - right);
  const position = Math.min(Math.max(fraction, 0), 1) * (sorted.length - 1);
  const lower = Math.floor(position);
  const upper = Math.ceil(position);
  if (lower === upper) return sorted[lower];
  const weight = position - lower;
  return sorted[lower] * (1 - weight) + sorted[upper] * weight;
}

function runPromptTokens(run: FinopsRun): number | null {
  return finiteNumber(run.promptTokens);
}

function runCompletionTokens(run: FinopsRun): number | null {
  return finiteNumber(run.completionTokens);
}

function runCost(run: FinopsRun): number | null {
  const cost = finiteNumber(run.costUsd);
  return cost !== null && cost >= 0 ? cost : null;
}

function promptValues(rows: FinopsRun[]): number[] {
  return rows
    .map(runPromptTokens)
    .filter((value): value is number => value !== null && value >= 0);
}

/**
 * `analyzeCosts` — агрегация за окно: суммы, покрытие и разрезы по агентам,
 * моделям и дням. Это «инструмент» из постановки, но не tool модели: результат
 * уходит в промпт готовым блоком.
 */
export function analyzeCosts(rows: FinopsRun[]): {
  totals: FinopsTotals;
  coverage: FinopsCoverage;
  byAgent: AgentCostRow[];
  byModel: ModelCostRow[];
  daily: DailyCostRow[];
} {
  const totals: FinopsTotals = {
    totalUsd: 0,
    runs: rows.length,
    pricedRuns: 0,
    promptTokens: 0,
    completionTokens: 0,
  };
  let withTokens = 0;
  let withModel = 0;

  const agents = new Map<string, AgentCostRow>();
  const models = new Map<string, ModelCostRow>();
  const days = new Map<string, DailyCostRow>();

  for (const run of rows) {
    const cost = runCost(run);
    const prompt = runPromptTokens(run);
    const completion = runCompletionTokens(run);

    if (cost !== null) {
      totals.totalUsd += cost;
      totals.pricedRuns += 1;
    }
    if (prompt !== null && completion !== null) withTokens += 1;
    if (typeof run.model === 'string' && run.model.trim()) withModel += 1;
    if (prompt !== null) totals.promptTokens += Math.max(0, prompt);
    if (completion !== null) totals.completionTokens += Math.max(0, completion);

    const agentKey = run.agentId || run.agentSlug || 'unknown';
    const agent =
      agents.get(agentKey) ??
      ({
        agentId: run.agentId,
        slug: run.agentSlug,
        name: run.agentName,
        runs: 0,
        pricedRuns: 0,
        totalUsd: 0,
        avgUsd: 0,
        promptTokens: 0,
        completionTokens: 0,
      } satisfies AgentCostRow);
    agent.runs += 1;
    if (cost !== null) {
      agent.pricedRuns += 1;
      agent.totalUsd += cost;
    }
    if (prompt !== null) agent.promptTokens += Math.max(0, prompt);
    if (completion !== null) agent.completionTokens += Math.max(0, completion);
    agents.set(agentKey, agent);

    const modelKey =
      typeof run.model === 'string' && run.model.trim() ? run.model.trim() : 'unknown';
    const model =
      models.get(modelKey) ??
      ({
        model: modelKey,
        runs: 0,
        pricedRuns: 0,
        totalUsd: 0,
        promptTokens: 0,
        completionTokens: 0,
      } satisfies ModelCostRow);
    model.runs += 1;
    if (cost !== null) {
      model.pricedRuns += 1;
      model.totalUsd += cost;
    }
    if (prompt !== null) model.promptTokens += Math.max(0, prompt);
    if (completion !== null) model.completionTokens += Math.max(0, completion);
    models.set(modelKey, model);

    const day = tbilisiDayKey(run.createdAt);
    if (day) {
      const bucket = days.get(day) ?? { day, totalUsd: 0, runs: 0 };
      bucket.runs += 1;
      if (cost !== null) bucket.totalUsd += cost;
      days.set(day, bucket);
    }
  }

  const byAgent = Array.from(agents.values())
    .map((row) => ({
      ...row,
      totalUsd: roundUsd(row.totalUsd),
      avgUsd: row.pricedRuns > 0 ? roundUsd(row.totalUsd / row.pricedRuns) : 0,
    }))
    .sort((left, right) => right.totalUsd - left.totalUsd || right.runs - left.runs);

  const byModel = Array.from(models.values())
    .map((row) => ({ ...row, totalUsd: roundUsd(row.totalUsd) }))
    .sort((left, right) => right.totalUsd - left.totalUsd || right.runs - left.runs);

  const daily = Array.from(days.values())
    .map((row) => ({ ...row, totalUsd: roundUsd(row.totalUsd) }))
    .sort((left, right) => left.day.localeCompare(right.day));

  const coverage: FinopsCoverage = {
    runs: rows.length,
    priced: totals.pricedRuns,
    withTokens,
    withModel,
    pricedPct:
      rows.length > 0 ? Math.round((totals.pricedRuns / rows.length) * 1000) / 10 : 0,
  };

  return {
    totals: { ...totals, totalUsd: roundUsd(totals.totalUsd) },
    coverage,
    byAgent,
    byModel,
    daily,
  };
}

export interface DetectBloatOptions {
  /** Абсолютный порог из постановки; по умолчанию 10 000 токенов. */
  absoluteThreshold?: number;
  /** Множитель p95 для относительной аномалии; по умолчанию 1.5. */
  relativeMultiplier?: number;
  /** Минимальная выборка для относительного порога; по умолчанию 8. */
  minSample?: number;
}

/**
 * `detectBloat` — поиск аномально большого контекста.
 *
 * Порог двойной, и это осознанно: постановка просит «prompt_tokens > 10 000»,
 * но замеренный максимум в системе — около 6,3 тыс., поэтому один абсолютный
 * порог всегда отвечал бы «аномалий нет». Относительный порог (p95 × 1.5)
 * начинает работать, как только данных становится достаточно.
 */
export function detectBloat(rows: FinopsRun[], options: DetectBloatOptions = {}): BloatReport {
  const absoluteThreshold = Number.isFinite(options.absoluteThreshold)
    ? Math.max(1, Math.trunc(options.absoluteThreshold as number))
    : FINOPS_BLOAT_ABSOLUTE_TOKENS;
  const relativeMultiplier = Number.isFinite(options.relativeMultiplier)
    ? Math.max(1, options.relativeMultiplier as number)
    : FINOPS_BLOAT_RELATIVE_MULTIPLIER;
  const minSample = Number.isFinite(options.minSample)
    ? Math.max(2, Math.trunc(options.minSample as number))
    : FINOPS_BLOAT_MIN_SAMPLE;

  const values = promptValues(rows);
  const n = values.length;
  const median = Math.round(percentile(values, 0.5));
  const p95 = Math.round(percentile(values, 0.95));
  const relativeThreshold =
    n >= minSample ? Math.round(p95 * relativeMultiplier) : null;

  const flagged: BloatRow[] = [];
  for (const run of rows) {
    const prompt = runPromptTokens(run);
    if (prompt === null || prompt < 0) continue;
    const isAbsolute = prompt > absoluteThreshold;
    const isRelative = relativeThreshold !== null && prompt > relativeThreshold;
    if (!isAbsolute && !isRelative) continue;

    const flash = MODEL_PRICES['deepseek-flash'];
    const inputCost = flash ? (prompt / 1_000_000) * flash.inputPerMillion : null;
    flagged.push({
      runId: run.id,
      agentSlug: run.agentSlug,
      agentName: run.agentName,
      model: run.model,
      promptTokens: prompt,
      createdAt: run.createdAt,
      excessTokens: Math.max(0, prompt - median),
      estimatedCostUsd: inputCost === null ? null : roundUsd(inputCost),
      reason: isAbsolute ? 'absolute' : 'relative',
    });
  }

  flagged.sort((left, right) => right.promptTokens - left.promptTokens);

  return {
    n,
    count: flagged.length,
    median,
    p95,
    absoluteThreshold,
    relativeThreshold,
    insufficient: n < minSample,
    rows: flagged.slice(0, FINOPS_MAX_BLOAT_ROWS),
  };
}

/** Цена замены модели: «сколько те же токены стоили бы на `deepseek-flash`». */
function costOnFlash(promptTokens: number, completionTokens: number): number | null {
  return estimateCostUsd('deepseek-flash', { promptTokens, completionTokens });
}

function slugForSuggestion(part: string): string {
  return part
    .toLowerCase()
    .replace(/[^a-z0-9а-яё]+/gi, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

function formatUsd(value: number): string {
  if (value >= 1) return `$${value.toFixed(2)}`;
  if (value >= 0.01) return `$${value.toFixed(4)}`;
  return `$${value.toFixed(6)}`;
}

function formatTokens(value: number): string {
  return new Intl.NumberFormat('ru-RU').format(Math.round(value));
}

export interface SuggestOptimizationsOptions {
  windowDays?: number;
}

/**
 * `suggestOptimizations` — ранжированные правки с ценой и риском.
 *
 * Ничего не применяет: это вход в отчёт, а применение — только через
 * `action_queue` после одобрения человеком. Три вида рекомендаций:
 *   • смена дорогой модели на `deepseek-flash` (самый большой рычаг: разница
 *     цен достигает девяти раз);
 *   • сжатие контекста / RAG у агента с самым большим средним входом;
 *   • закрытие телеметрии, если у части прогонов нет `cost_usd` — без этого
 *     любая сумма занижена, а рекомендация по деньгам ненадёжна.
 */
export function suggestOptimizations(
  rows: FinopsRun[],
  options: SuggestOptimizationsOptions = {},
): FinopsSuggestion[] {
  const windowDays = Number.isFinite(options.windowDays)
    ? Math.max(1, Math.trunc(options.windowDays as number))
    : FINOPS_DEFAULT_WINDOW_DAYS;
  const monthScale = 30 / windowDays;
  const suggestions: FinopsSuggestion[] = [];

  /* 1. Кандидаты на смену модели — по агенту, самый дорогой переплатный путь. */
  const byAgent = new Map<
    string,
    {
      name: string;
      slug: string;
      totalUsd: number;
      runs: number;
      byModel: Map<string, { model: string; prompt: number; completion: number; cost: number; runs: number }>;
    }
  >();

  for (const run of rows) {
    const key = run.agentId || run.agentSlug || 'unknown';
    const agent =
      byAgent.get(key) ??
      { name: run.agentName, slug: run.agentSlug, totalUsd: 0, runs: 0, byModel: new Map() };
    agent.runs += 1;
    const cost = runCost(run);
    if (cost !== null) agent.totalUsd += cost;
    const model = typeof run.model === 'string' && run.model.trim() ? run.model.trim() : null;
    const prompt = runPromptTokens(run);
    const completion = runCompletionTokens(run);
    if (model && prompt !== null && completion !== null) {
      const bucket =
        agent.byModel.get(model) ??
        { model, prompt: 0, completion: 0, cost: 0, runs: 0 };
      bucket.prompt += Math.max(0, prompt);
      bucket.completion += Math.max(0, completion);
      bucket.runs += 1;
      if (cost !== null) bucket.cost += cost;
      agent.byModel.set(model, bucket);
    }
    byAgent.set(key, agent);
  }

  const downgrades: FinopsSuggestion[] = [];
  for (const [agentKey, agent] of Array.from(byAgent.entries())) {
    if (agent.totalUsd <= 0) continue;
    let best: { model: string; savings: number; runs: number; fromUsd: number } | null = null;
    for (const bucket of Array.from(agent.byModel.values())) {
      const current = modelPrice(bucket.model);
      const flash = MODEL_PRICES['deepseek-flash'];
      if (!current || !flash) continue;
      if (
        flash.inputPerMillion >= current.inputPerMillion &&
        flash.outputPerMillion >= current.outputPerMillion
      ) {
        // Флэш не дешевле — «даунгрейд» дал бы отрицательную экономию.
        continue;
      }
      const projected = costOnFlash(bucket.prompt, bucket.completion);
      if (projected === null) continue;
      const currentCost =
        (bucket.prompt / 1_000_000) * current.inputPerMillion +
        (bucket.completion / 1_000_000) * current.outputPerMillion;
      const savings = currentCost - projected;
      if (savings <= 0.000001) continue;
      if (!best || savings > best.savings) {
        best = { model: bucket.model, savings, runs: bucket.runs, fromUsd: currentCost };
      }
    }
    if (!best) continue;
    const monthly = roundUsd(best.savings * monthScale);
    downgrades.push({
      id: `downgrade:${slugForSuggestion(agent.slug || agentKey)}:${slugForSuggestion(best.model)}`,
      kind: 'model_downgrade',
      title: `Заменить ${best.model} на deepseek-flash у «${agent.name}»`,
      detail: `${best.runs} прогонов на ${best.model} за ${windowDays} дн. стоили ${formatUsd(best.fromUsd)}; те же токены на deepseek-flash — ${formatUsd(best.fromUsd - best.savings)}. Смена модели меняет качество ответа: нужна приёмка на тех же задачах.`,
      risk: 'medium',
      estimatedSavingsUsdPerMonth: monthly,
      evidence: `agent_runs, ${windowDays} дн., n=${best.runs}, прайс lib/agents/pricing.ts`,
    });
  }
  suggestions.push(...downgrades);

  /* 2. Сжатие контекста / RAG — у агента с самым большим средним входом. */
  const inputRanking = Array.from(byAgent.values())
    .filter((agent) => agent.runs >= 3)
    .map((agent) => {
      let prompt = 0;
      let completion = 0;
      let cost = 0;
      let runs = 0;
      for (const bucket of Array.from(agent.byModel.values())) {
        prompt += bucket.prompt;
        completion += bucket.completion;
        cost += bucket.cost;
        runs += bucket.runs;
      }
      return { agent, prompt, completion, cost, runs, avg: runs > 0 ? prompt / runs : 0 };
    })
    .sort((left, right) => right.avg - left.avg);

  const topInput = inputRanking[0];
  if (topInput && topInput.avg > 2_000) {
    const trimShare = roundUsd(topInput.cost * 0.3 * monthScale);
    suggestions.push({
      id: `context:${slugForSuggestion(topInput.agent.slug || topInput.agent.name)}`,
      kind: 'context_trim',
      title: `Сжать контекст у «${topInput.agent.name}»`,
      detail: `Средний вход ${formatTokens(topInput.avg)} токенов на прогон (${topInput.runs} прогонов). Сжатие истории, вынос базы знаний в RAG и обрезка неиспользуемых инструментов обычно снимают 20–40% входа; эффект нужно замерить до/после, базовая линия в схеме пока не хранится.`,
      risk: 'low',
      estimatedSavingsUsdPerMonth: trimShare > 0 ? trimShare : null,
      evidence: `agent_runs, ${windowDays} дн., n=${topInput.runs}`,
    });
  }

  /* 3. Телеметрия: без покрытия любая сумма занижена. */
  const analyzed = analyzeCosts(rows);
  if (analyzed.coverage.runs > 0 && analyzed.coverage.priced < analyzed.coverage.runs) {
    const gap = analyzed.coverage.runs - analyzed.coverage.priced;
    suggestions.push({
      id: 'coverage:telemetry',
      kind: 'coverage',
      title: `Закрыть телеметрию стоимости (${gap} прогонов)`,
      detail: `У ${gap} из ${analyzed.coverage.runs} прогонов нет cost_usd: не пришёл usage, модель вне прайса или прогон упал. Пока цифра не закрыта, «расход» — это минимум, а не факт. Проверьте непокрытые модели в прайсе и потерю usage на пустом ответе.`,
      risk: 'low',
      estimatedSavingsUsdPerMonth: null,
      evidence: `agent_runs, ${windowDays} дн., покрытие ${analyzed.coverage.pricedPct}%`,
    });
  }

  if (rows.length === 0) {
    suggestions.push({
      id: 'no-data:window',
      kind: 'no_data',
      title: 'Нет прогонов за окно',
      detail: `За ${windowDays} дней в agent_runs нет ни одного прогона. Отчёт о расходах строить не из чего: дождитесь прогонов или расширьте окно до 90 дней.`,
      risk: 'low',
      estimatedSavingsUsdPerMonth: null,
      evidence: `agent_runs, ${windowDays} дн., n=0`,
    });
  }

  return suggestions
    .sort((left, right) => {
      const leftValue = left.estimatedSavingsUsdPerMonth ?? -1;
      const rightValue = right.estimatedSavingsUsdPerMonth ?? -1;
      return rightValue - leftValue;
    })
    .slice(0, FINOPS_MAX_SUGGESTIONS);
}

export interface BuildFinopsDigestOptions {
  windowDays?: number;
  now?: Date;
}

/**
 * Собрать дайджест: все числа считает этот файл, промпт только форматирует.
 *
 * `notes` — не «дисклеймер для красоты»: без них сумма `totalUsd` выглядит как
 * полный расход, хотя часть каналов денег не пишет вовсе.
 */
export function buildFinopsDigest(
  rows: FinopsRun[],
  options: BuildFinopsDigestOptions = {},
): FinopsDigest {
  const windowDays =
    Number.isFinite(options.windowDays) && (options.windowDays as number) > 0
      ? Math.min(Math.trunc(options.windowDays as number), FINOPS_MAX_WINDOW_DAYS)
      : FINOPS_DEFAULT_WINDOW_DAYS;
  const now = options.now ?? new Date();
  const analyzed = analyzeCosts(rows);
  const bloat = detectBloat(rows);
  const suggestions = suggestOptimizations(rows, { windowDays });

  const notes: string[] = [];
  if (rows.length === 0) {
    notes.push(
      `За ${windowDays} дн. в agent_runs нет прогонов: показать расход не из чего.`,
    );
  } else if (analyzed.coverage.pricedPct < 100) {
    notes.push(
      `Покрытие стоимости ${analyzed.coverage.priced}/${analyzed.coverage.runs} (${analyzed.coverage.pricedPct}%): сумма — минимум, а не полный расход.`,
    );
  }
  notes.push(
    'Стоимость — расчёт по прайсу lib/agents/pricing.ts, а не счёт провайдера.',
  );
  notes.push(
    'Канал виджета (admin_actions.llm_request) токены пишет, но деньги — нет; аутрич-пакет, краулер и упавшие прогоны cost_usd не пишут вовсе. Эти траты в сумму не входят.',
  );
  notes.push(
    'Базовой линии (версия промпта + бюджет в строке прогона) в схеме нет: «сэкономили X%» на истории недоказуемо, только «до/после» с зафиксированной точкой.',
  );
  if (bloat.insufficient) {
    notes.push(
      `Аномалии контекста: выборка ${bloat.n} прогонов с токенами меньше ${FINOPS_BLOAT_MIN_SAMPLE}, поэтому относительный порог (p95 × ${FINOPS_BLOAT_RELATIVE_MULTIPLIER}) не применялся — остался абсолютный ${bloat.absoluteThreshold}.`,
    );
  }

  return {
    windowDays,
    generatedAt: now.toISOString(),
    totals: analyzed.totals,
    coverage: analyzed.coverage,
    byAgent: analyzed.byAgent,
    byModel: analyzed.byModel,
    daily: analyzed.daily,
    bloat,
    suggestions,
    notes,
    insufficientData: bloat.n < FINOPS_BLOAT_MIN_SAMPLE,
  };
}

/** Проекция дайджеста для черновика `action_queue` и панели. */
export function summarizeDigest(digest: FinopsDigest): FinopsDraftSummary {
  return {
    windowDays: digest.windowDays,
    totals: digest.totals,
    anomalyCount: digest.bloat.count,
    suggestions: digest.suggestions,
  };
}
