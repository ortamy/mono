/**
 * Оркестрация прогона AEO-Агента.
 *
 * Один прогон = пять шагов, и каждый пишет прогресс в БД до того, как начнётся
 * следующий: карточка в админке опрашивает статус каждые 2 секунды, и
 * «замерший» прогресс — единственный способ отличить «долго сканируем» от
 * «воркер умер».
 *
 *   1. site        — `runAeoAudit` (24 проверки) + снимок сайта для fix-артефактов;
 *   2. competitors — до трёх конкурентов по тому же коду и той же рубрике;
 *   3. probes      — опрос моделей (только при `AEO_PROBE_ENABLED`);
 *   4. build       — оси, деньги, action plan, Tech Ops;
 *   5. complete    — один UPDATE: отчёт, балл, FinOps, статус.
 *
 * Почему снимок сайта берётся отдельным запросом: `runAeoAudit` возвращает
 * только результат рубрики и намеренно не отдаёт `SiteFacts` (иначе каждый
 * потребитель получил бы доступ к сырому HTML). Один лишний GET на прогон —
 * приемлемая цена за то, что рубрика остаётся единственным источником балла.
 *
 * Ошибка пробы НЕ валит прогон: отчёт с детерминированным баллом полезен и без
 * Mentions. Ошибка сайта — валит: без него отчёта нет.
 */

import { runAeoAudit } from '@/lib/aeo-audit/run';
import type { AuditVisibility } from '@/lib/aeo-audit/types';
import { IntegrationUrlError } from '@/lib/integrations/url';
import { fetchSiteSnapshot, normalizeAuditUrl } from '@/lib/site-facts/fetch';
import { parseSiteFacts } from '@/lib/site-facts/parse';
import type { SiteFacts } from '@/lib/site-facts/types';

import {
  buildClientReport,
  buildTechnicalReport,
  type CompetitorAuditInput,
  type ProbeInput,
} from './build';
import { sendAeoReportReadyEmail } from './notify';
import { probeEnabled, runVisibilityProbe } from './probe';
import {
  AeoStorageError,
  claimAeoReport,
  completeAeoReport,
  failAeoReport,
  getScoreBenchmark,
  updateAeoProgress,
} from './reports';
import type {
  AeoErrorCode,
  AeoFinops,
  AeoFinopsStep,
  AeoProbeMeta,
  AeoProbeRun,
  AeoProgress,
  AeoReport,
  AeoRunPhase,
} from './types';
import { AEO_PROBE_PROMPT_COUNT } from './types';

const MAX_ERROR_MESSAGE = 500;

/**
 * Строку перехватили (поллинг взял зависший прогон) или закрыли: воркер обязан
 * остановиться. Это не ошибка прогона — отчёт закроет тот, кто владеет строкой.
 */
class RunSupersededError extends Error {
  constructor() {
    super('run superseded by another worker');
    this.name = 'RunSupersededError';
  }
}

function logWarning(message: string, error: unknown): void {
  console.warn(`[admin/aeo/run] ${message}:`, error instanceof Error ? error.message : error);
}

/**
 * Прогресс + проверка владения строкой. `false` от `updateAeoProgress` значит
 * «строку перехватили» — дальше сканировать нельзя, это чужие токены.
 */
async function progress(id: string, next: AeoProgress): Promise<void> {
  const owned = await updateAeoProgress(id, next);
  if (!owned) throw new RunSupersededError();
}

/** Код ошибки для Tech Ops. Экспортируется ради тестов: это чистая функция. */
export function classifyRunError(error: unknown): AeoErrorCode {
  if (error instanceof AeoStorageError) return 'storage';
  // Единственная ошибка, которую бросает сам аудит: DNS/политика адресов.
  // Русский текст «Ссылка не задана» ни одному regex ниже не соответствует.
  if (error instanceof IntegrationUrlError) return 'site_unreadable';

  const message = error instanceof Error ? error.message : String(error);
  if (/timeout|aborted|ETIMEDOUT|ECONNRESET/i.test(message)) return 'timeout';
  if (/AEO_AUDIT|unreadable|fetch failed|ENOTFOUND/i.test(message)) return 'site_unreadable';
  return 'internal';
}

function errorMessageOf(error: unknown): string {
  return (error instanceof Error ? error.message : String(error)).slice(0, MAX_ERROR_MESSAGE);
}

/**
 * Снимок сайта для fix-артефактов. Ошибка здесь не критична: `build` умеет
 * работать без фактов — просто не будет `llms.txt` и готовых тегов.
 */
async function readFacts(siteUrl: string): Promise<SiteFacts | null> {
  try {
    const snapshot = await fetchSiteSnapshot(normalizeAuditUrl(siteUrl));
    return parseSiteFacts(snapshot);
  } catch (error) {
    logWarning('site facts are unavailable', error);
    return null;
  }
}

/**
 * Выполнить прогон. Идемпотентно: сначала атомарный claim, поэтому повторный
 * вызов (после рестарта процесса или из GET-поллинга) не начнёт второй скан.
 *
 * Не бросает: вызывается из `after()`, где исключение уже некому обработать.
 */
export async function runAeoAgent(reportId: string): Promise<void> {
  let report: AeoReport | null = null;

  try {
    report = await claimAeoReport(reportId);
  } catch (error) {
    // Не смогли даже занять строку — писать статус некуда, только лог.
    logWarning(`claim failed for ${reportId}`, error);
    return;
  }

  if (!report) return;

  const runStartedAt = Date.now();
  const id = report.id;

  try {
    // ── 1. Сайт ─────────────────────────────────────────────────────────────
    const siteStartedAt = Date.now();
    await progress(id, { phase: 'site', done: 0, total: 1 });

    const audit = await runAeoAudit(report.siteUrl);
    const facts = await readFacts(report.siteUrl);
    const siteMs = Date.now() - siteStartedAt;

    await progress(id, { phase: 'site', done: 1, total: 1 });

    // ── 2. Конкуренты (последовательно: прогресс должен быть честным) ───────
    const competitorsStartedAt = Date.now();
    const competitors: CompetitorAuditInput[] = [];
    let competitorsMs = 0;

    if (report.competitorUrls.length > 0) {
      await progress(id, {
        phase: 'competitors',
        done: 0,
        total: report.competitorUrls.length,
      });

      for (let index = 0; index < report.competitorUrls.length; index += 1) {
        const url = report.competitorUrls[index];
        const competitorAudit = await runAeoAudit(url).catch((error: unknown) => {
          logWarning(`competitor ${url} is unreadable`, error);
          return null;
        });
        competitors.push({ url, audit: competitorAudit });
        await progress(id, {
          phase: 'competitors',
          done: index + 1,
          total: report.competitorUrls.length,
        });
      }
      competitorsMs = Date.now() - competitorsStartedAt;
    }

    // ── 3. Проба ответов LLM (необязательная) ───────────────────────────────
    let probeMeta: AeoProbeMeta | null = null;
    let probeScore: number | null = null;
    let probeVisibility: AuditVisibility | null = null;
    let probeRuns: AeoProbeRun[] = [];
    let promptTokens = 0;
    let completionTokens = 0;
    let probeCostUsd = 0;
    let probesMs = 0;

    if (probeEnabled() && facts && facts.ok) {
      const probeStartedAt = Date.now();

      // Фаза стартует до первого запроса: карточка не должна показывать
      // «конкуренты 3/3» ещё 20 секунд, пока модель отвечает.
      await progress(id, { phase: 'probes', done: 0, total: AEO_PROBE_PROMPT_COUNT });

      try {
        const outcome = await runVisibilityProbe(
          {
            siteHost: facts.origin.replace(/^https?:\/\//, '').replace(/^www\./, ''),
            origin: facts.origin,
            title: facts.title,
            description: facts.description,
            h1: facts.h1,
            headings: facts.headings.map((heading) => heading.text),
            lang: facts.lang,
          },
          {
            onProgress: async (done, total) => {
              await progress(id, { phase: 'probes', done, total });
            },
          },
        );

        probeMeta = outcome.meta;
        probeScore = outcome.score;
        probeVisibility = outcome.visibility;
        probeRuns = outcome.runs;
        promptTokens = outcome.promptTokens;
        completionTokens = outcome.completionTokens;
        probeCostUsd = outcome.costUsd;
        probesMs = Date.now() - probeStartedAt;
      } catch (error) {
        // Проба — украшение отчёта, а не его основа: продолжаем без Mentions.
        logWarning('visibility probe failed', error);
        probesMs = Date.now() - probeStartedAt;
      }
    }

    // ── 4. Сборка отчёта ────────────────────────────────────────────────────
    await progress(id, { phase: 'build', done: 0, total: 1 });

    const benchmark = await getScoreBenchmark().catch((error: unknown) => {
      logWarning('benchmark is unavailable', error);
      return null;
    });

    const probeForBuild: ProbeInput | null =
      probeMeta !== null ? { score: probeScore, meta: probeMeta } : null;

    const clientReport = buildClientReport({
      audit,
      competitors,
      benchmark,
      facts,
      probe: probeForBuild,
      visibility: probeVisibility,
      // Лицо отчёта живёт в строке (колонка 120), а не угадывается по URL:
      // ретрай и админский PDF обязаны получить то же лицо, что и первый прогон.
      profile: report.profile,
    });
    const technicalReport = buildTechnicalReport({
      audit,
      facts,
      probes: probeRuns,
    });

    const steps: AeoFinopsStep[] = [
      { phase: 'site', tokens: 0, costUsd: 0, durationMs: siteMs },
      ...(competitors.length > 0
        ? [{ phase: 'competitors' as AeoRunPhase, tokens: 0, costUsd: 0, durationMs: competitorsMs }]
        : []),
      ...(probeMeta !== null
        ? [
            {
              phase: 'probes' as AeoRunPhase,
              tokens: promptTokens + completionTokens,
              costUsd: probeCostUsd,
              durationMs: probesMs,
            },
          ]
        : []),
    ];

    const finops: AeoFinops = {
      promptTokens,
      completionTokens,
      totalTokens: promptTokens + completionTokens,
      costUsd: probeCostUsd,
      steps,
    };

    // ── 5. Финиш ────────────────────────────────────────────────────────────
    const completed = await completeAeoReport(id, {
      score: audit.score,
      band: audit.band,
      clientReport,
      technicalReport,
      finops,
      tokensTotal: finops.totalTokens,
      costUsd: finops.costUsd,
      // Замок: закрываем ровно ту попытку, которую держим.
      attempts: report.attempts,
    });

    if (!completed) {
      // Строку мог перехватить или закрыть поллинг, пока мы сканировали.
      logWarning(`report ${id} was closed before completion`, 'no rows updated');
      return;
    }

    /*
     * Письмо — побочный канал: отчёт уже completed и доступен в кабинете.
     * Ошибка Resend не должна переводить прогон в failed; `notified_at`
     * обновится только при успехе, поэтому повторный прогон сможет дослать.
     */
    await sendAeoReportReadyEmail(completed).catch((error: unknown) => {
      logWarning('report-ready email failed', error);
    });

    console.info(
      `[admin/aeo/run] ${id} completed in ${Date.now() - runStartedAt}ms: score ${
        audit.score ?? 'n/a'
      }, competitors ${competitors.length}, probes ${probeRuns.length}`,
    );
  } catch (error) {
    if (error instanceof RunSupersededError) {
      // Строку перехватил другой воркер: молча выходим, отчёт закроет он.
      console.info(`[admin/aeo/run] ${id}: superseded, stopping`);
      return;
    }

    logWarning(`run ${id} failed`, error);
    await failAeoReport(id, {
      code: classifyRunError(error),
      message: errorMessageOf(error),
      attempts: report.attempts,
    }).catch((failError: unknown) => {
      logWarning(`could not mark ${id} as failed`, failError);
    });
  }
}
