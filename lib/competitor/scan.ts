/**
 * Генерация конкурентного отчёта: скан конкурента + сравнение с аудитом клиента.
 *
 * Скан идёт тем же `runAeoAudit`, что публичный бесплатный аудит, и с той же
 * (последней) версией рубрики — клиент платит за сравнение «по одной методике»,
 * а не за два разных калькулятора.
 *
 * Идемпотентность держит БД, а не процесс:
 *  - `ensureCompetitorReport` создаёт строку один раз (UNIQUE по сессии);
 *  - `claimCompetitorScan` атомарно переводит её в `running`, поэтому вебхук и
 *    GET-поллинг не запустят два сканера;
 *  - повторный вызов после `completed` — чтение, а не скан (кэш MVP).
 *
 * Ошибка скана не бросается наружу: она становится состоянием строки
 * (`pending` с backoff или `failed`), чтобы UI показал честный статус, а не 500.
 */

import { runAeoAudit } from '@/lib/aeo-audit/run';
import {
  AEO_AUDIT_VERSION,
  CATEGORY_ORDER,
  CHECK_DEFINITIONS,
} from '@/lib/aeo-audit/rubric';
import type {
  AuditCategoryId,
  AuditResponse,
  AuditTopIssue,
} from '@/lib/aeo-audit/types';
import { findCheckoutById } from '@/lib/payments/checkout';

import {
  claimCompetitorScan,
  completeCompetitorReport,
  ensureCompetitorReport,
  failCompetitorReport,
  findCompetitorReportByCheckout,
} from './reports';
import type {
  ComparisonCategory,
  ComparisonData,
  ComparisonIssue,
  CompetitorReport,
} from './types';

/** Сколько проблем отдаём в каждый список: длиннее — уже не «сравнение». */
const ISSUES_LIMIT = 6;

/**
 * Категория проблемы. `topIssues` её не несёт (там только id/severity/points),
 * а UI сравнивает категории — поэтому восстанавливаем связь по определению
 * проверки, а не дублируем таблицу в конкурентом модуле.
 */
const CATEGORY_BY_CHECK: Record<string, AuditCategoryId> = Object.fromEntries(
  CHECK_DEFINITIONS.map((check) => [check.id, check.category]),
) as Record<string, AuditCategoryId>;

function categoryOf(id: AuditTopIssue['id']): AuditCategoryId {
  return CATEGORY_BY_CHECK[id];
}

function issueList(
  source: AuditTopIssue[] | null | undefined,
  filter: (issue: AuditTopIssue) => boolean,
): ComparisonIssue[] {
  if (!source) return [];
  return source
    .filter((issue) => filter(issue))
    .slice(0, ISSUES_LIMIT)
    .map((issue) => ({
      id: issue.id,
      category: categoryOf(issue.id),
      severity: issue.severity,
      points: issue.points,
    }));
}

function categories(
  own: AuditResponse | null,
  competitor: AuditResponse,
): ComparisonCategory[] {
  if (!own) return [];
  const ownById = new Map(own.categories.map((item) => [item.id, item.points]));
  const competitorById = new Map(competitor.categories.map((item) => [item.id, item.points]));
  // Только категории, которые реально посчитаны: нули вместо отсутствующих
  // данных выглядели бы как «у конкурента тут 0», хотя проверки не было.
  return CATEGORY_ORDER.filter((id) => ownById.has(id) || competitorById.has(id)).map((id) => ({
    id,
    user: ownById.get(id) ?? 0,
    competitor: competitorById.get(id) ?? 0,
  }));
}

/**
 * Сравнение двух аудитов. Чистая функция: `session.auditScore` (балл, который
 * клиент видел в модалке) приоритетнее свежего скана — иначе после оплаты он
 * увидит «мой 63» там, где минуту назад было 64. Свежий скан своего сайта нужен
 * только для списков проблем и категорий.
 */
export function buildComparison(input: {
  own: AuditResponse | null;
  ownScore: number | null;
  competitor: AuditResponse;
}): ComparisonData {
  const userScore = input.ownScore ?? input.own?.score ?? null;
  const competitorScore = input.competitor.score ?? null;

  const delta =
    userScore !== null && competitorScore !== null ? competitorScore - userScore : null;
  const leader =
    delta === null ? null : delta > 0 ? 'competitor' : delta < 0 ? 'user' : 'tie';

  const ownIssues = input.own?.topIssues ?? [];
  const competitorIssues = input.competitor.topIssues ?? [];

  const ownIds = new Set(ownIssues.map((issue) => issue.id));
  const competitorIds = new Set(competitorIssues.map((issue) => issue.id));

  /*
   * Код неполноты. Своего балла из сессии может хватать для дельты, но без
   * свежего скана своего сайта не будет списков проблем и категорий — UI должен
   * честно показать «сравнение по баллу».
   */
  let note: ComparisonData['note'] = null;
  if (!input.own) {
    note = input.ownScore === null ? 'user_unreadable' : 'own_issues_unavailable';
  } else if (input.own.score === null && input.ownScore === null) {
    note = 'user_unreadable';
  }

  return {
    userScore,
    competitorScore,
    delta,
    leader,
    userBand: input.own?.band ?? null,
    competitorBand: input.competitor.band ?? null,
    categories: categories(input.own, input.competitor),
    sharedIssues: issueList(competitorIssues, (issue) => ownIds.has(issue.id)),
    competitorOnlyIssues: issueList(competitorIssues, (issue) => !ownIds.has(issue.id)),
    userOnlyIssues: issueList(ownIssues, (issue) => !competitorIds.has(issue.id)),
    algorithmVersion: AEO_AUDIT_VERSION,
    userCheckedAt: input.own?.checkedAt ?? null,
    competitorCheckedAt: input.competitor.checkedAt,
    note,
  };
}

/** Текст ошибки для `scan_error`; стек и URL-токены наружу не отдаём. */
function describeError(error: unknown): string {
  if (error instanceof Error) return error.message || error.name;
  return 'scan failed';
}

/**
 * Единственная точка запуска скана. Возвращает состояние строки, а не бросает:
 * вызывающий (вебхук / GET) решает, что показать.
 *
 * null — сессия не подходит: не конкурентный SKU, не оплачена или нет URL.
 */
export async function generateCompetitorReport(
  checkoutId: string,
): Promise<CompetitorReport | null> {
  const session = await findCheckoutById(checkoutId);
  if (!session) return null;
  if (session.planId !== 'aeo_competitor') return null;
  if (session.status !== 'paid') return null;
  if (!session.competitorUrl) return null;

  const report = await ensureCompetitorReport({
    checkoutId: session.id,
    competitorUrl: session.competitorUrl,
    auditSessionId: session.auditSessionId,
    auditUrl: session.auditUrl,
    userScore: session.auditScore,
  });

  if (report.scanStatus === 'completed') return report;

  const claimed = await claimCompetitorScan(report.id);
  // Строку занял другой воркер или ещё действует backoff — отдаём как есть.
  if (!claimed) return findCompetitorReportByCheckout(checkoutId);

  try {
    const competitor = await runAeoAudit(session.competitorUrl);
    if (competitor.score === null) {
      throw new Error(`competitor_unreadable:${competitor.error ?? 'unknown'}`);
    }

    // Свой сайт пересканируем best-effort: балл берём из сессии, но списки
    // проблем и категории — из свежего снимка.
    let own: AuditResponse | null = null;
    if (session.auditUrl) {
      own = await runAeoAudit(session.auditUrl).catch((error: unknown) => {
        console.warn(
          '[competitor/scan] own audit failed:',
          error instanceof Error ? error.message : error,
        );
        return null;
      });
    }

    const comparison = buildComparison({
      own,
      ownScore: session.auditScore,
      competitor,
    });

    return await completeCompetitorReport(claimed.id, {
      competitorScore: competitor.score,
      comparisonData: comparison,
      userScore: comparison.userScore,
    });
  } catch (error) {
    console.error(
      '[competitor/scan] failed:',
      checkoutId,
      error instanceof Error ? error.message : error,
    );
    await failCompetitorReport(claimed.id, { error: describeError(error) });
    return findCompetitorReportByCheckout(checkoutId);
  }
}
