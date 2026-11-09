/**
 * Оркестрация прогона конкурентной разведки.
 *
 * Один прогон = четыре шага, и каждый пишет прогресс в БД до начала следующего:
 * карточка опрашивает статус раз в две секунды и должна отличать «долго
 * читаем» от «воркер умер».
 *
 *   1. fetch   — `runAeoAudit` (детерминированный балл) + снимок сайта;
 *   2. pages   — sitemap → до трёх страниц (цены, фичи, блог);
 *   3. analyze — один вызов модели с JSON-контрактом;
 *   4. build   — валидация, проверка цитат, сортировка, FinOps.
 *
 * Ошибка сайта валит прогон (`site_unreadable`): без текста отчёт был бы
 * выдумкой. Ошибка одной дополнительной страницы — нет: она попадает в
 * `facts.pages` и `limitations`, анализ продолжается на главной.
 *
 * Модуль серверный: сеть, LLM и Supabase.
 */

import { extractJsonObject, callAgentText, AgentDeadlineError } from '@/lib/agents/llm';
import { estimateCostUsd } from '@/lib/agents/pricing';
import { runAeoAudit } from '@/lib/aeo-audit/run';
import { IntegrationUrlError } from '@/lib/integrations/url';
import { fetchSiteSnapshot } from '@/lib/site-facts/fetch';
import { parseSiteFacts } from '@/lib/site-facts/parse';
import type { SiteFacts } from '@/lib/site-facts/types';

import { extractPageText, fetchPageText, parseSitemapUrls, selectPageUrls } from './pages';
import { buildCompetitorPrompt, type CompetitorPromptPage } from './prompt';
import { normalizeCompetitorReport } from './report';
import {
  claimRun,
  completeRun,
  failRun,
  updateRunProgress,
  type ClaimedRun,
} from './reports';
import {
  COMPETITOR_HOME_TEXT_MAX,
  COMPETITOR_MAX_PAGES,
  COMPETITOR_PAGE_TEXT_MAX,
  COMPETITOR_PROMPT_VERSION,
  CompetitorRunError,
  type CompetitorErrorCode,
  type CompetitorFacts,
  type CompetitorFinops,
  type CompetitorFinopsStep,
  type CompetitorProgress,
} from './types';

const MAX_ERROR_MESSAGE = 500;
const MAX_RAW_LLM = 20_000;

/** Модель должна ответить за 90 секунд; больше — считаем провайдера упавшим. */
const LLM_TIMEOUT_MS = 90_000;
const LLM_DEADLINE_MS = 120_000;
const MAX_LLM_TOKENS = 2_500;

/**
 * Строку перехватили (поллинг взял зависшую) или закрыли: воркер обязан
 * остановиться. Это не ошибка прогона — отчёт закроет тот, кто владеет строкой.
 */
class RunSupersededError extends Error {
  constructor() {
    super('run superseded by another worker');
    this.name = 'RunSupersededError';
  }
}

function logWarning(message: string, error: unknown): void {
  console.warn(
    `[competitors/run] ${message}:`,
    error instanceof Error ? error.message : error,
  );
}

function classifyRunError(error: unknown): CompetitorErrorCode {
  if (error instanceof CompetitorRunError) return error.code;
  if (error instanceof AgentDeadlineError) return 'timeout';
  if (error instanceof IntegrationUrlError) return 'site_unreadable';

  const message = error instanceof Error ? error.message : String(error);
  if (/timeout|aborted|ETIMEDOUT|ECONNRESET/i.test(message)) return 'timeout';
  if (
    /All LLM providers|OpenRouter|DeepSeek|Vibecode|insufficient balance|payment required|\b(401|402|429)\b/i.test(
      message,
    )
  ) {
    return 'llm_failed';
  }
  if (/site|fetch failed|ENOTFOUND|unreadable|сайт/i.test(message)) return 'site_unreadable';
  return 'internal';
}

function errorMessageOf(error: unknown): string {
  return (error instanceof Error ? error.message : String(error)).slice(0, MAX_ERROR_MESSAGE);
}

/** Прогресс + проверка владения строкой. */
async function progress(id: string, next: CompetitorProgress): Promise<void> {
  const owned = await updateRunProgress(id, next);
  if (!owned) throw new RunSupersededError();
}

function headingsOf(facts: SiteFacts): string[] {
  return facts.headings
    .filter((heading) => heading.level >= 1 && heading.level <= 3)
    .map((heading) => heading.text.trim())
    .filter(Boolean)
    .slice(0, 30);
}

function factsForStorage(
  facts: SiteFacts,
  pages: CompetitorFacts['pages'],
): CompetitorFacts {
  return {
    title: facts.title.slice(0, 300),
    description: facts.description.slice(0, 500),
    h1: facts.h1.slice(0, 300),
    headings: headingsOf(facts),
    pages,
    jsonLdTypes: facts.jsonLd.types.slice(0, 20),
    llmsTxt: facts.llmsTxt.ok,
    robotsBlocked: facts.robots.blockedBots.slice(0, 10),
    sitemapUrls: facts.sitemap.urls,
    wordCount: facts.wordCount,
    lang: facts.lang,
    httpStatus: facts.status,
    noindex: facts.noindex,
    fetchedAt: facts.fetchedAt,
  };
}

function makeFinops(
  promptTokens: number,
  completionTokens: number,
  costUsd: number,
  steps: CompetitorFinopsStep[],
): CompetitorFinops {
  return {
    promptTokens,
    completionTokens,
    totalTokens: promptTokens + completionTokens,
    costUsd,
    steps,
  };
}

/**
 * Выполнить прогон. Идемпотентно: сначала атомарный claim, поэтому повторный
 * вызов (после рестарта процесса или из GET-поллинга) не начнёт второй скан.
 *
 * Не бросает: вызывается из `after()`, где исключение уже некому обработать.
 */
export async function runCompetitorAnalysis(runId: string): Promise<void> {
  let claimed: ClaimedRun | null = null;

  try {
    claimed = await claimRun(runId);
  } catch (error) {
    logWarning(`claim failed for ${runId}`, error);
    return;
  }

  if (!claimed) return;

  const startedAt = Date.now();
  const id = claimed.id;
  const competitor = claimed.competitor;

  try {
    // ── 1. Сайт ─────────────────────────────────────────────────────────────
    const fetchStartedAt = Date.now();
    await progress(id, { phase: 'fetch', done: 0, total: 2 });

    const audit = await runAeoAudit(competitor.url);
    await progress(id, { phase: 'fetch', done: 1, total: 2 });

    const snapshot = await fetchSiteSnapshot(competitor.url);
    const facts = parseSiteFacts(snapshot);
    const fetchMs = Date.now() - fetchStartedAt;

    if (!snapshot.home.ok) {
      throw new CompetitorRunError(
        'site_unreadable',
        `Главная не прочитана: ${snapshot.home.error ?? 'сайт не ответил'}`,
      );
    }

    await progress(id, { phase: 'fetch', done: 2, total: 2 });

    // Главная — страница №1. Остальные подтягиваем из sitemap, но не больше
    // трёх: это разведка, а не краулер.
    const sitemapUrls = parseSitemapUrls(snapshot.sitemap.text, facts.origin);
    const candidates = selectPageUrls(sitemapUrls, facts.origin, COMPETITOR_MAX_PAGES);

    const pagesStartedAt = Date.now();
    await progress(id, { phase: 'pages', done: 0, total: Math.max(1, candidates.length) });

    const pageFacts: CompetitorFacts['pages'] = [];
    const promptPages: CompetitorPromptPage[] = [];

    const homeText = extractPageText(snapshot.home.text).slice(0, COMPETITOR_HOME_TEXT_MAX);
    if (homeText.length < 200) {
      throw new CompetitorRunError(
        'site_unreadable',
        'Текст главной пуст: сайт отдаёт контент только через JavaScript',
      );
    }

    const homeUrl = `${facts.origin}/`;
    promptPages.push({ url: homeUrl, text: homeText });
    pageFacts.push({
      url: homeUrl,
      status: snapshot.home.status,
      chars: homeText.length,
      error: null,
    });

    for (let index = 0; index < candidates.length; index += 1) {
      const page = await fetchPageText(candidates[index]);
      pageFacts.push({
        url: page.url,
        status: page.status,
        chars: page.chars,
        error: page.error,
      });

      if (page.error === null && page.text.length > 200) {
        promptPages.push({
          url: page.url,
          text: page.text.slice(0, COMPETITOR_PAGE_TEXT_MAX),
        });
      }

      await progress(id, {
        phase: 'pages',
        done: index + 1,
        total: Math.max(1, candidates.length),
      });
    }

    const pagesMs = Date.now() - pagesStartedAt;

    // ── 2. Анализ ───────────────────────────────────────────────────────────
    const analyzeStartedAt = Date.now();
    await progress(id, { phase: 'analyze', done: 0, total: 1 });

    // `competitor.origin` — ключ без www и схемы; он же используется проверкой
    // цитат, поэтому промпт и нормализация получают именно его.
    const prompt = buildCompetitorPrompt({
      origin: competitor.origin,
      lang: claimed.reportLang,
      facts: {
        origin: competitor.origin,
        title: facts.title,
        description: facts.description,
        h1: facts.h1,
        headings: headingsOf(facts),
        score: audit.score,
        band: audit.band,
        topIssues: audit.topIssues.map((issue) => issue.id),
        jsonLdTypes: facts.jsonLd.types,
        llmsTxt: facts.llmsTxt.ok,
        robotsBlocked: facts.robots.blockedBots,
        sitemapUrls: sitemapUrls.length,
        wordCount: facts.wordCount,
        noindex: facts.noindex,
      },
      pages: promptPages,
    });

    const llm = await callAgentText({
      system: prompt.system,
      user: prompt.user,
      temperature: 0.2,
      maxTokens: MAX_LLM_TOKENS,
      timeoutMs: LLM_TIMEOUT_MS,
      deadlineAt: Date.now() + LLM_DEADLINE_MS,
    });

    const analyzeMs = Date.now() - analyzeStartedAt;

    // ── 3. Сборка отчёта ────────────────────────────────────────────────────
    await progress(id, { phase: 'build', done: 0, total: 1 });
    const buildStartedAt = Date.now();

    let rawValue: unknown;
    try {
      rawValue = extractJsonObject(llm.text);
    } catch (error) {
      throw new CompetitorRunError(
        'invalid_report',
        `Модель вернула не JSON: ${error instanceof Error ? error.message : 'ошибка разбора'}`,
      );
    }

    const extraLimitations: string[] = [];
    if (sitemapUrls.length === 0) {
      extraLimitations.push('sitemap недоступен: прочитана только главная.');
    }
    for (const page of pageFacts) {
      if (page.error) extraLimitations.push(`Страница не прочитана: ${page.url} (${page.error}).`);
    }

    const normalized = normalizeCompetitorReport(rawValue, {
      origin: competitor.origin,
      lang: claimed.reportLang,
      pages: promptPages,
      extraLimitations,
    });

    const promptTokens = llm.usage?.promptTokens ?? 0;
    const completionTokens = llm.usage?.completionTokens ?? 0;
    const costUsd = estimateCostUsd(llm.model, llm.usage) ?? 0;
    const buildMs = Date.now() - buildStartedAt;

    const steps: CompetitorFinopsStep[] = [
      { phase: 'fetch', tokens: 0, costUsd: 0, durationMs: fetchMs },
      ...(candidates.length > 0
        ? [{ phase: 'pages' as const, tokens: 0, costUsd: 0, durationMs: pagesMs }]
        : []),
      {
        phase: 'analyze',
        tokens: promptTokens + completionTokens,
        costUsd,
        durationMs: analyzeMs,
      },
      { phase: 'build', tokens: 0, costUsd: 0, durationMs: buildMs },
    ];

    const finops = makeFinops(
      promptTokens,
      completionTokens,
      costUsd,
      steps,
    );

    const storedFacts = factsForStorage(facts, pageFacts);

    const completed = await completeRun(id, {
      score: audit.score,
      band: audit.band,
      report: normalized.report,
      facts: storedFacts,
      techReport: {
        provider: llm.provider,
        model: llm.model ?? '',
        promptVersion: COMPETITOR_PROMPT_VERSION,
        proposed: normalized.proposed,
        dropped: normalized.dropped,
        // Сырой ответ храним для диагноза: если цитаты не прошли проверку,
        // видно, что именно вернула модель.
        raw: llm.text.slice(0, MAX_RAW_LLM),
      },
      finops,
      tokensTotal: finops.totalTokens,
      costUsd: finops.costUsd,
      takeawaysCount: normalized.report.takeaways.length,
      reportLang: claimed.reportLang,
      attempts: claimed.attempts,
    });

    if (!completed) {
      logWarning(`run ${id} was closed before completion`, 'no rows updated');
      return;
    }

    console.info(
      `[competitors/run] ${id} completed in ${Date.now() - startedAt}ms: score ${
        audit.score ?? 'n/a'
      }, pages ${promptPages.length}, takeaways ${normalized.report.takeaways.length}, dropped ${normalized.dropped}`,
    );
  } catch (error) {
    if (error instanceof RunSupersededError) {
      console.info(`[competitors/run] ${id}: superseded, stopping`);
      return;
    }

    logWarning(`run ${id} failed`, error);
    await failRun(id, {
      code: classifyRunError(error),
      message: errorMessageOf(error),
      attempts: claimed.attempts,
    }).catch((failError: unknown) => {
      logWarning(`could not mark ${id} as failed`, failError);
    });
  }
}


