'use client';

/**
 * Экспортируемый отчёт об AI-видимости.
 *
 * Это не ещё один экран результата, а документ: клиент скачивает его в PDF или
 * PNG и пересылает дальше — партнёру, руководителю, в чат. Поэтому в отчёте
 * только то, что имеет смысл вне интерфейса: заголовок с доменом и датой,
 * график «Вы vs Конкуренты», три бизнес-проблемы человеческим языком и оффер
 * внизу. Машинных ID проверок, технических логов, HTTP-кодов и служебных имён
 * файлов здесь нет и быть не должно — это документ для клиента, а не лог аудита.
 *
 * Radix здесь сознательно не используется: диалог и его фокус-трап живут в
 * `audit-result-modal.tsx`, а отчёт — обычная панель внутри него. Так его можно
 * смонтировать где угодно и напечатать без портала и оверлея.
 *
 * Тексты — `AUDIT_REPORT_UI` / `AUDIT_CHECK_META` (`data/ai-audit.ts`). В
 * компоненте нет своих копирайтов и цен: Lead ведёт их в данных.
 */

import { useId, useState } from 'react';
import type { JSX } from 'react';
import { FileImage, Loader2, Printer, X } from 'lucide-react';

import {
  AUDIT_CHECK_META,
  AUDIT_REPORT_UI,
  AUDIT_VISIBILITY_META,
  auditVisibilityBand,
  type AuditLang,
} from '@/data/ai-audit';
import type { AuditResponse } from '@/lib/aeo-audit/types';
import { downloadAuditReportPng } from '@/lib/audit-report-png';
import { formatReportDate, shortDomain } from '@/lib/audit-report-format';
import { cn } from '@/lib/utils';

export interface AuditReportProps {
  lang: AuditLang;
  /** URL, который проверяли: запасной источник домена, если `result.url.final` пуст. */
  url: string;
  result: AuditResponse;
  competitorScore: number | null;
  onClose: () => void;
}

/** Оценка в шкале 0–100. `null` в API означает «не прочитали» → 0. */
function clampScore(value: number | null): number {
  if (value === null || !Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, Math.round(value)));
}

/**
 * В словаре нет отдельной ошибки скачивания, а молчаливый отказ кнопки —
 * плохой UX. Тексты короткие и локализованные; когда Lead добавит поле в
 * `AUDIT_REPORT_UI`, эти константы уйдут туда.
 */
const PNG_ERROR: Record<AuditLang, string> = {
  ru: 'PNG не скачался. Сохраните отчёт через PDF.',
  en: 'The PNG did not download. Save the report as PDF.',
};

const TOOLBAR_BUTTON =
  'inline-flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-3 text-small font-medium text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card disabled:cursor-not-allowed disabled:opacity-50';

export default function AuditReport({
  lang,
  url,
  result,
  competitorScore,
  onClose,
}: AuditReportProps): JSX.Element {
  const reportCopy = AUDIT_REPORT_UI[lang];
  const titleId = useId();
  const chartId = useId();
  const problemsId = useId();

  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState('');

  const score = clampScore(result.score);
  const competitor =
    competitorScore !== null && Number.isFinite(competitorScore)
      ? clampScore(competitorScore)
      : null;
  const domain = shortDomain(result.url.final || url);
  const checkedAt = formatReportDate(result.checkedAt, lang);

  // Ровно три главные боли, и только их формулировка для клиента.
  const problems = result.topIssues.slice(0, 3).map((issue) => {
    const meta = AUDIT_CHECK_META[issue.id];
    return meta.pain[lang];
  });

  const verdict = AUDIT_VISIBILITY_META[auditVisibilityBand(score)].headline[lang];

  const chartRows: Array<{ id: 'you' | 'competitor'; label: string; value: number }> = [
    { id: 'you', label: reportCopy.youLabel, value: score },
  ];
  // Нет оценки конкурента — не рисуем ложный ноль: честнее показать один бар,
  // чем утверждать, что конкурент набрал 0/100.
  if (competitor !== null) {
    chartRows.push({ id: 'competitor', label: reportCopy.competitorLabel, value: competitor });
  }

  /**
   * «Скачать PDF» — это печать браузера: «Сохранить как PDF» есть в диалоге
   * печати, а отдельный серверный PDF дублировал бы вёрстку и разошёлся бы с
   * экранной. Печатные правила — в `app/globals.css`, `@media print`.
   */
  function handlePrint() {
    window.print();
  }

  async function handleDownloadPng() {
    if (downloading) return;

    setDownloading(true);
    setDownloadError('');

    try {
      await downloadAuditReportPng({
        lang,
        domain,
        score,
        competitorScore: competitor,
        problems,
        verdict,
      });
    } catch {
      setDownloadError(PNG_ERROR[lang]);
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div
      className="audit-report-dialog flex flex-col overflow-hidden rounded-agentos border border-agentos-line bg-agentos-card"
      role="region"
      aria-labelledby={titleId}
    >
      {/* Шапка панели и тулбар — экранный хром. На печать не идут: там нужен
          только сам документ, без кнопок и подложки модалки. Заголовок отчёта
          здесь не дублируем: он уже в шапке модалки и в самом документе. */}
      <header className="flex flex-wrap items-center justify-end gap-2 border-b border-agentos-line bg-agentos-card px-4 py-2.5 sm:px-5">
        <div className="audit-report-toolbar flex flex-wrap items-center justify-end gap-2">
          <button type="button" onClick={handlePrint} className={TOOLBAR_BUTTON}>
            <Printer size={16} strokeWidth={1.8} aria-hidden="true" />
            {reportCopy.downloadPdf}
          </button>

          <button
            type="button"
            onClick={() => void handleDownloadPng()}
            disabled={downloading}
            aria-busy={downloading}
            className={TOOLBAR_BUTTON}
          >
            {downloading ? (
              <Loader2
                size={16}
                strokeWidth={1.8}
                className="animate-spin motion-reduce:animate-none"
                aria-hidden="true"
              />
            ) : (
              <FileImage size={16} strokeWidth={1.8} aria-hidden="true" />
            )}
            {reportCopy.downloadPng}
          </button>

          <button type="button" onClick={onClose} className={TOOLBAR_BUTTON}>
            <X size={16} strokeWidth={1.8} aria-hidden="true" />
            {reportCopy.close}
          </button>
        </div>
      </header>

      {downloadError ? (
        <p
          role="alert"
          className="audit-report-status border-b border-agentos-line bg-agentos-card px-4 py-2 text-caption text-agentos-down sm:px-5"
        >
          {downloadError}
        </p>
      ) : null}

      {/* Своя прокрутка, чтобы тулбар оставался на месте при длинном отчёте.
          На печати max-height и overflow снимаются. */}
      <div className="audit-report-scroll max-h-[60dvh] overflow-y-auto bg-agentos-bg px-4 py-4 sm:px-5">
        <div
          id="printable-audit-report"
          className="rounded-agentos border border-agentos-line bg-agentos-card px-4 py-5 text-agentos-ink sm:px-6"
        >
          {/* 1. Шапка документа: что за отчёт, какой сайт и когда проверен. */}
          <header className="border-b border-agentos-line pb-4">
            <h2 id={titleId} className="text-h3 font-semibold text-agentos-ink">
              {reportCopy.title}
            </h2>
            <p className="mt-1.5 text-small text-agentos-muted">{reportCopy.subtitle}</p>
            <p className="mt-2 flex flex-wrap items-baseline gap-x-2 gap-y-1 text-meta text-agentos-subtle">
              <span className="break-all font-mono text-caption text-agentos-ink">
                {domain || '—'}
              </span>
              <span aria-hidden="true">·</span>
              <span>{checkedAt}</span>
            </p>
          </header>

          {/* 2. «Вы vs Конкуренты»: шкала 0–100 и значения NN/100. */}
          <section className="mt-5" aria-labelledby={chartId}>
            <h3 id={chartId} className="text-eyebrow uppercase text-agentos-subtle">
              {reportCopy.chartTitle}
            </h3>

            <div className="mt-3 space-y-3">
              {chartRows.map((row) => (
                <div key={row.id}>
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="min-w-0 text-small text-agentos-muted">{row.label}</span>
                    <span className="whitespace-nowrap font-mono text-small font-medium tabular-nums text-agentos-ink">
                      {row.value}/100
                    </span>
                  </div>
                  <div
                    className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full border border-agentos-line bg-agentos-soft"
                    aria-hidden="true"
                  >
                    <div
                      className={cn(
                        'audit-report-bar h-full rounded-full',
                        row.id === 'you'
                          ? 'audit-report-bar--you bg-agentos-ink'
                          : 'audit-report-bar--competitor bg-agentos-muted',
                      )}
                      style={{ width: `${row.value}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>

            <div
              className="mt-2 flex justify-between font-mono text-meta tabular-nums text-agentos-subtle"
              aria-hidden="true"
            >
              <span>0</span>
              <span>50</span>
              <span>100</span>
            </div>
          </section>

          {/* 3. Бизнес-проблемы: боль на языке денег, без технических деталей. */}
          {problems.length > 0 ? (
            <section className="mt-5" aria-labelledby={problemsId}>
              <h3 id={problemsId} className="text-eyebrow uppercase text-agentos-subtle">
                {reportCopy.problemsTitle}
              </h3>

              <ul className="mt-2 space-y-2">
                {problems.map((problem, index) => (
                  <li
                    key={`${index}-${problem}`}
                    className="flex items-start gap-2.5 rounded-control border border-agentos-line bg-agentos-bg p-3"
                  >
                    <span
                      className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-agentos-line bg-agentos-card font-mono text-meta tabular-nums text-agentos-muted"
                      aria-hidden="true"
                    >
                      {index + 1}
                    </span>
                    <p className="min-w-0 text-small text-agentos-ink">{problem}</p>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {/* 4. Оффер — самый низ документа, последнее, что прочитает клиент. */}
          <div className="mt-5 rounded-control border border-agentos-line bg-agentos-soft p-3.5">
            <p className="text-ui font-semibold text-agentos-ink">{reportCopy.offer}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
