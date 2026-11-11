/**
 * «Резюме для руководителя» и топ-3 боли — бизнес-слой отчёта.
 *
 * Это не второй радар и не замена Impact: владелец должен прочитать один абзац
 * и три связки «боль → почему это стоит денег → что сделать». Технические ID
 * проверок здесь не показываются — они остаются в чек-листе.
 *
 * Компонент без хуков и без `'use client'`: его рендерят и клиентский кабинет,
 * и серверная печатная страница. Тексты — `data/ai-audit.ts`, поэтому RU/EN
 * не расходятся с публичным сканером.
 */

import {
  AUDIT_BAND_META,
  AUDIT_CHECK_META,
  AUDIT_EXEC_SUMMARY,
  AUDIT_UI,
  type AuditLang,
} from '@/data/ai-audit';
import type { AeoClientReport } from '@/lib/admin/aeo/types';

import {
  countIssues,
  countSummaryIssues,
  selectBusinessIssues,
} from '@/lib/admin/aeo/business';

export interface AeoBusinessSummaryProps {
  client: AeoClientReport;
  lang?: AuditLang;
}

export default function AeoBusinessSummary({
  client,
  lang = 'ru',
}: AeoBusinessSummaryProps) {
  // Старые v1-отчёты без чек-листа не получают выдуманное резюме: показать
  // «критических ошибок нет» без единой проверки было бы ложью.
  const checks = client.checks ?? [];
  if (checks.length === 0 || !client.band) return null;

  const band = client.band;
  const issueCount = countIssues(checks);
  const summaryCount = countSummaryIssues(checks);
  const issues = selectBusinessIssues(checks, client.impact.items);
  const exec = AUDIT_EXEC_SUMMARY[lang];
  const ui = AUDIT_UI[lang];
  const bandMeta = AUDIT_BAND_META[band];
  // «Не нашли» допустимо только когда проверок-проблем нет вообще. При любом
  // FAIL'е показываем число из countSummaryIssues, а не старую фразу none.
  const summary =
    issueCount > 0
      ? exec.byBand[band].replace('{count}', String(summaryCount))
      : exec.none;

  return (
    <section
      className="rounded-agentos border border-agentos-line bg-agentos-card p-5 break-inside-avoid"
      aria-label={exec.title}
    >
      <div className="rounded-control border border-agentos-line border-l-2 border-l-agentos-ink bg-agentos-soft px-3.5 py-3">
        <h3 className="text-eyebrow uppercase text-agentos-subtle">{exec.title}</h3>
        <p className="mt-1.5 text-small leading-[1.6] text-agentos-ink">{summary}</p>
        <p className="mt-1 text-meta text-agentos-subtle">{bandMeta.verdict[lang]}</p>
      </div>

      {issues.length > 0 ? (
        <div className="mt-4">
          <p className="text-eyebrow uppercase text-agentos-subtle">{ui.issuesTitle}</p>
          <ol className="mt-2 space-y-2">
            {issues.map((issue, index) => {
              const meta = AUDIT_CHECK_META[issue.checkId];
              return (
                <li
                  key={issue.checkId}
                  className="rounded-control border border-agentos-line bg-agentos-bg p-3 break-inside-avoid"
                >
                  <div className="flex items-start gap-2.5">
                    <span
                      className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-agentos-line bg-agentos-card font-mono text-meta tabular-nums text-agentos-muted"
                      aria-hidden="true"
                    >
                      {index + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-3">
                        <p className="text-small font-medium text-agentos-ink">{meta.pain[lang]}</p>
                        <span className="shrink-0 whitespace-nowrap font-mono text-meta tabular-nums text-agentos-subtle">
                          +{issue.points}
                        </span>
                      </div>
                      <p className="mt-1 text-caption leading-snug text-agentos-muted">
                        {meta.why[lang]}
                      </p>
                      <p className="mt-1.5 text-caption leading-snug text-agentos-subtle">
                        <span className="font-medium">{ui.fixLabel}:</span> {meta.fix[lang]}
                      </p>
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        </div>
      ) : null}
    </section>
  );
}
