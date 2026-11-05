/**
 * «Зрение» FinOps-агента: детерминированный сбор и агрегация расходов на LLM.
 *
 * Почему это не tool модели. В агентской платформе mono нет function-calling:
 * `AgentLlmRequest` содержит только `system` и `user`. Реестр `AGENT_TOOLS`
 * (`lib/agents/tool-boundary.ts`) — спецификация на будущее. Поэтому
 * `analyze_costs`, `detect_bloat` и `suggest_optimizations` — серверные функции:
 * они считают числа сами, а модель получает уже готовый дайджест и только
 * интерпретирует его. Если позволить модели складывать строки, в FinOps-отчёте
 * появятся выдуманные суммы — это хуже, чем пустой отчёт.
 *
 * Что читаем: только `agent_runs` (явная проекция, без `output_text` — строка
 * бывает до 100 КБ). Канал виджета намеренно не агрегируется: `llm_request`
 * пишет токены без `cost_usd`, и складывать его с деньгами прогонов нельзя.
 *
 * Кеш — 30 секунд. Один запуск читает дайджест дважды: в ветке промпта и в
 * роуте, который кладёт сводку в черновик `action_queue`. Короткий кеш делает
 * эти два чтения одним запросом и гарантирует, что отчёт и черновик говорят об
 * одних и тех же числах.
 */

import type { Agent } from '@/lib/agents/types';
import { listAgentRunsForCostWindow, listAgents } from '@/lib/agents/store';
import {
  FINOPS_DEFAULT_WINDOW_DAYS,
  FINOPS_MAX_WINDOW_DAYS,
  buildFinopsDigest,
  type AgentCostRow,
  type BloatReport,
  type FinopsCoverage,
  type FinopsDigest,
  type FinopsRun,
  type FinopsSuggestion,
  type FinopsTotals,
  type ModelCostRow,
} from '@/lib/finops/derive';

/** Сколько держим дайджест, чтобы не читать окно дважды за один запуск. */
const CACHE_TTL_MS = 30_000;

interface CacheEntry {
  windowDays: number;
  at: number;
  digest: FinopsDigest;
}

let cache: CacheEntry | null = null;

/** Тест и смена окна в панели не должны видеть чужой снимок. */
export function clearFinopsDigestCache(): void {
  cache = null;
}

/** Окно нормализуется здесь: до фетчера значение приходит из query/промпта. */
export function clampFinopsWindowDays(value: unknown): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return FINOPS_DEFAULT_WINDOW_DAYS;
  return Math.min(Math.max(Math.trunc(parsed), 1), FINOPS_MAX_WINDOW_DAYS);
}

function toFinopsRuns(
  telemetry: Awaited<ReturnType<typeof listAgentRunsForCostWindow>>,
  agents: Agent[],
): FinopsRun[] {
  const byId = new Map(agents.map((agent) => [agent.id, agent]));
  return telemetry.map((run) => {
    const agent = byId.get(run.agentId);
    return {
      id: run.id,
      agentId: run.agentId,
      agentSlug: agent?.slug ?? 'unknown',
      agentName: agent?.name ?? 'Неизвестный агент',
      status: run.status,
      provider: run.provider,
      model: run.model,
      promptTokens: run.promptTokens,
      completionTokens: run.completionTokens,
      costUsd: run.costUsd,
      createdAt: run.createdAt,
    };
  });
}

/**
 * Дайджест за окно. Не бросает: недоступный стор — это пустой дайджест с
 * честной пометкой, а не 502 у админки. Роль обязана сказать «данных нет», а
 * не выдумать расход.
 */
export async function fetchCostOptimizerDigest(
  options: { windowDays?: number } = {},
): Promise<FinopsDigest> {
  const windowDays = clampFinopsWindowDays(options.windowDays);
  const now = Date.now();
  if (cache && cache.windowDays === windowDays && now - cache.at < CACHE_TTL_MS) {
    return cache.digest;
  }

  try {
    // Окно читается с запасом: `created_at` фильтруется в сторе, а имя агента
    // подставляется здесь, потому что `agent_runs.agent_id` — это UUID.
    const [telemetry, agents] = await Promise.all([
      listAgentRunsForCostWindow({ days: windowDays }),
      listAgents().catch((error: unknown) => {
        console.warn(
          '[agents/cost-optimizer] agents list failed:',
          error instanceof Error ? error.message.slice(0, 200) : 'unknown',
        );
        return [] as Agent[];
      }),
    ]);
    const digest = buildFinopsDigest(toFinopsRuns(telemetry, agents), { windowDays });
    cache = { windowDays, at: now, digest };
    return digest;
  } catch (error) {
    const message = error instanceof Error ? error.message.slice(0, 200) : 'неизвестная ошибка';
    console.warn('[agents/cost-optimizer] cost read failed:', message);
    const digest = buildFinopsDigest([], { windowDays });
    digest.notes.unshift(`Источник agent_runs недоступен: ${message}.`);
    return digest;
  }
}

function usd(value: number): string {
  if (value >= 1) return `$${value.toFixed(2)}`;
  if (value >= 0.01) return `$${value.toFixed(4)}`;
  return `$${value.toFixed(6)}`;
}

function tokens(value: number): string {
  return new Intl.NumberFormat('ru-RU').format(Math.round(value));
}

function oneLine(value: string, max: number): string {
  return value.replace(/\s+/g, ' ').replace(/\|/g, '/').trim().slice(0, max);
}

function agentRows(rows: AgentCostRow[]): string {
  const top = rows.slice(0, 5);
  if (top.length === 0) return 'Прогонов по агентам нет.';
  return [
    '| Агент | Прогонов | С ценой | Расход | $/прогон | Вход | Выход |',
    '|---|---|---|---|---|---|---|',
    ...top.map(
      (row) =>
        `| ${oneLine(row.name || row.slug, 60)} | ${row.runs} | ${row.pricedRuns} | ${usd(row.totalUsd)} | ${row.pricedRuns > 0 ? usd(row.avgUsd) : '—'} | ${tokens(row.promptTokens)} | ${tokens(row.completionTokens)} |`,
    ),
  ].join('\n');
}

function modelRows(rows: ModelCostRow[]): string {
  if (rows.length === 0) return 'Моделей в прогонах нет.';
  return [
    '| Модель | Прогонов | С ценой | Расход | Вход | Выход |',
    '|---|---|---|---|---|---|',
    ...rows.slice(0, 8).map(
      (row) =>
        `| ${oneLine(row.model, 60)} | ${row.runs} | ${row.pricedRuns} | ${usd(row.totalUsd)} | ${tokens(row.promptTokens)} | ${tokens(row.completionTokens)} |`,
    ),
  ].join('\n');
}

function dailyRows(rows: FinopsDigest['daily']): string {
  if (rows.length === 0) return 'Дневной разрез пуст.';
  return rows.map((row) => `${row.day}: ${usd(row.totalUsd)} (${row.runs} прогонов)`).join('\n');
}

function bloatBlock(bloat: BloatReport): string {
  if (bloat.rows.length === 0) {
    const suffix = bloat.insufficient
      ? ` Выборка n=${bloat.n} меньше 8: относительный порог не применялся.`
      : '';
    return `Аномалий контекста нет. Порог: ${bloat.absoluteThreshold} токенов (абсолютный)${bloat.relativeThreshold !== null ? `, p95 × 1.5 = ${bloat.relativeThreshold}` : ''}.${suffix}`;
  }
  return [
    `Аномалий: ${bloat.count}. p50=${bloat.median}, p95=${bloat.p95}, порог: ${bloat.absoluteThreshold}${bloat.relativeThreshold !== null ? ` / ${bloat.relativeThreshold} (p95 × 1.5)` : ''}.`,
    '| Дата | Агент | Модель | prompt_tokens | Перерасход | Причина |',
    '|---|---|---|---|---|---|',
    ...bloat.rows.map(
      (row) =>
        `| ${row.createdAt.slice(0, 10)} | ${oneLine(row.agentName || row.agentSlug, 50)} | ${oneLine(row.model ?? '—', 40)} | ${tokens(row.promptTokens)} | ${tokens(row.excessTokens)} | ${row.reason} |`,
    ),
  ].join('\n');
}

function suggestionBlock(suggestions: FinopsSuggestion[]): string {
  if (suggestions.length === 0) return 'Предложений нет.';
  return suggestions
    .map((suggestion) => {
      const savings =
        suggestion.estimatedSavingsUsdPerMonth === null
          ? 'экономия не в деньгах'
          : `оценка ${usd(suggestion.estimatedSavingsUsdPerMonth)}/30 дн.`;
      return `- [${suggestion.kind}] ${oneLine(suggestion.title, 160)} — ${savings}, риск: ${suggestion.risk}. ${oneLine(suggestion.detail, 600)}`;
    })
    .join('\n');
}

/**
 * Текст для `<<<ROLE_DATA>>>`. Только числа и факты: модель не должна
 * пересчитывать, поэтому таблицы уже свёрнуты до top-N. Потолок 8 000 символов
 * — дайджест не должен сам стать утечкой токенов.
 */
export function formatFinopsDigest(digest: FinopsDigest, maxChars = 8_000): string {
  const totals: FinopsTotals = digest.totals;
  const coverage: FinopsCoverage = digest.coverage;
  const body = [
    `Период: ${digest.windowDays} дней. Источник: agent_runs. Сформировано: ${digest.generatedAt.slice(0, 10)}.`,
    `Прогонов: ${totals.runs}; с ценой: ${totals.pricedRuns} (${coverage.pricedPct}%); с токенами: ${coverage.withTokens}; с моделью: ${coverage.withModel}.`,
    `Итого по прайсу: ${usd(totals.totalUsd)}. Вход: ${tokens(totals.promptTokens)} токенов, выход: ${tokens(totals.completionTokens)}.`,
    '',
    '## Агенты (топ-5 по расходу)',
    agentRows(digest.byAgent),
    '',
    '## Модели',
    modelRows(digest.byModel),
    '',
    '## По дням',
    dailyRows(digest.daily),
    '',
    '## Аномалии контекста',
    bloatBlock(digest.bloat),
    '',
    '## Кандидаты на оптимизацию (посчитаны кодом)',
    suggestionBlock(digest.suggestions),
    '',
    '## Что не видно',
    ...digest.notes.map((note) => `- ${note}`),
  ].join('\n');

  if (body.length <= maxChars) return body;
  return `${body.slice(0, maxChars - 60).trimEnd()}\n\n…дайджест обрезан по бюджету токенов.`;
}

/**
 * Единственная точка, где дайджест превращается в блок `FINOPS_DATA` для промпта.
 *
 * Зачем обёртка, а не прямой `formatFinopsDigest` в `executive.ts`: блок данных
 * нужно уметь увидеть в логе. 2026-11-05 FinOps-отчёт сказал «FINOPS_DATA
 * отсутствует», и по логам нельзя было отличить «промпт ушёл без данных» от
 * «данные были пустые»: сервер работал со старым билдом, блок просто не
 * приклеивался. Теперь каждый запуск печатает строку с окном, числом прогонов,
 * покрытием и длиной блока — этого достаточно, чтобы увидеть разрыв.
 *
 * Тело блока печатается только по `FINOPS_LOG_PROMPT=1` (и в скриптах): это
 * диагностика, а не штатный вывод — 3 КБ на каждый прогон в прод-логе не нужны.
 */
export function formatFinopsPromptData(
  digest: FinopsDigest,
  options: { logPrompt?: boolean } = {},
): string {
  const text = formatFinopsDigest(digest);
  console.info(
    `[agents/cost-optimizer] FINOPS_DATA attached: window=${digest.windowDays}d runs=${digest.totals.runs}` +
      ` priced=${digest.totals.pricedRuns} (${digest.coverage.pricedPct}%)` +
      ` models=${digest.byModel.length} suggestions=${digest.suggestions.length} chars=${text.length}`,
  );

  if (digest.totals.runs === 0) {
    console.warn(
      '[agents/cost-optimizer] FINOPS_DATA is empty: agent_runs returned 0 rows for the window.' +
        ' Check the storage mode (Supabase vs file), migration 092/094 and the seeded test runs.',
    );
  }

  if (options.logPrompt || process.env.FINOPS_LOG_PROMPT === '1') {
    console.info(`[agents/cost-optimizer] FINOPS_DATA body:\n${text}`);
  }

  return text;
}
