'use client';

/**
 * Документ, который уходит в PNG: логотип, адрес, оценка и список проблем.
 *
 * Это не экран приложения, а самостоятельная картинка для пересылки. Поэтому
 * палитра в `.audit-export-card` (`app/globals.css`) фиксированная светлая:
 * документ должен читаться вне темы сайта, в чужом чате и на печати. Тени,
 * градиенты и `backdrop-filter` здесь не используются — html2canvas их либо не
 * повторяет, либо повторяет грязно.
 *
 * Компонент всегда смонтирован в модалке (когда есть читаемый результат) и
 * скрыт `visibility: hidden` в `.audit-export-card` (`app/globals.css`):
 * html2canvas не снимает `display: none` и `visibility: hidden`, поэтому
 * скрытие снимается уже у клона документа (`onclone` в `lib/audit-export.ts`).
 * Узел стоит в координатах (0, 0), а не за левым краем экрана: отрицательное
 * смещение ломает кадрирование html2canvas. Офферных кнопок внутри нет вообще —
 * они остаются в футере модалки и помечены `no-export`.
 */

import type { Ref } from 'react';
import { Check, X } from 'lucide-react';

import {
  AUDIT_BAND_META,
  AUDIT_CHECK_META,
  AUDIT_REPORT_UI,
  AUDIT_TECH_CATEGORY_META,
  AUDIT_TECH_UI,
  AUDIT_UI,
  auditVisibilityBand,
  type AuditLang,
} from '@/data/ai-audit';
import type { AuditResponse } from '@/lib/aeo-audit/types';
import {
  auditTechTotals,
  fillAuditTechCopy,
  groupAuditChecks,
  isAuditTechPass,
} from '@/lib/audit-tech';
import { formatReportDate, shortDomain } from '@/lib/audit-report-format';
import { cn } from '@/lib/utils';

export interface AuditExportCardProps {
  lang: AuditLang;
  /** URL из виджета: запасной источник домена, если `result.url.final` пуст. */
  url: string;
  result: AuditResponse;
  /** Ссылка на корневой узел: её снимает html2canvas. */
  ref?: Ref<HTMLDivElement>;
}

export default function AuditExportCard({ lang, url, result, ref }: AuditExportCardProps) {
  const copy = AUDIT_UI[lang];
  const reportCopy = AUDIT_REPORT_UI[lang];

  const score = result.score ?? 0;
  const domain = shortDomain(result.url.final || url);
  const issues = result.topIssues.slice(0, 3).map((issue) => {
    const meta = AUDIT_CHECK_META[issue.id];
    return { id: issue.id, pain: meta.pain[lang], why: meta.why[lang] };
  });
  const verdict = AUDIT_BAND_META[result.band ?? auditVisibilityBand(score)].headline[lang];

  /**
   * Доля голоса в AI для PNG. Секцию рисуем только когда проба реально была:
   * пустой блок «не измерена» в пересылаемой картинке — шум, а не аргумент.
   * Числа не выдумываем: `asked`/`mentioned`/`percent` приходят из API.
   */
  const visibilityCopy = copy.visibility;
  const voice = result.visibility;
  const voiceAsked = voice ? Math.max(0, Math.round(voice.asked)) : 0;
  const voiceAnswered = voice ? Math.min(voiceAsked, Math.max(0, Math.round(voice.answered))) : 0;
  const voiceMentioned = voice ? Math.min(voiceAnswered, Math.max(0, Math.round(voice.mentioned))) : 0;
  const voicePercent =
    voice && voiceAsked > 0
      ? (voice.percent ?? Math.round((voiceMentioned / voiceAsked) * 100))
      : 0;
  const showVoice = Boolean(voice) && voiceAsked > 0;
  const voiceDate = voice ? formatReportDate(voice.measuredAt, lang) : '';

  const techCopy = AUDIT_TECH_UI[lang];
  const techGroups = groupAuditChecks(result.checks, result.categories);
  const techTotals = auditTechTotals(result.checks);
  const techSummary = fillAuditTechCopy(techCopy.summary, {
    total: techTotals.total,
    pass: techTotals.pass,
    fail: techTotals.fail,
  });
  const techMeta = fillAuditTechCopy(techCopy.metaLine, {
    status: result.meta.httpStatus,
    version: result.version,
    date: formatReportDate(result.checkedAt, lang),
  });

  return (
    <div ref={ref} className="audit-export-card" aria-hidden="true" data-audit-export-card>
      <div className="audit-export-head">
        <p className="audit-export-logo">
          mono<span>.</span>
        </p>
        <p className="audit-export-date">{formatReportDate(result.checkedAt, lang)}</p>
      </div>

      <h2 className="audit-export-title">{reportCopy.title}</h2>
      <p className="audit-export-subtitle">{reportCopy.subtitle}</p>
      <p className="audit-export-domain">{domain || '—'}</p>

      <div className="audit-export-rule" aria-hidden="true" />

      <p className="audit-export-score-label">{copy.export.cardScoreLabel}</p>
      <p className="audit-export-score">
        <span className="audit-export-score-value">{score}</span>
        <span className="audit-export-score-suffix">/100</span>
      </p>
      <p className="audit-export-verdict">{verdict}</p>

      {/* Доля голоса в AI: пять реальных запросов и статус каждого. Классы
          `audit-export-*` — фиксированная светлая палитра из globals.css:
          токены темы внутри карточки не работают. Строка `tech-meta` — та же
          моно-подпись, что у технического раздела, чтобы не плодить стили. */}
      {showVoice && voice ? (
        <>
          <p className="audit-export-section">{visibilityCopy.title}</p>
          <p className="audit-export-share-summary">
            {visibilityCopy.summary(voiceMentioned, voiceAsked, voicePercent)}
          </p>
          <p className="audit-export-tech-meta">
            {voice.cached ? visibilityCopy.cached(voiceDate) : visibilityCopy.measured(voiceDate)}
          </p>
          <ul className="audit-export-share-list">
            {voice.queries.map((item, index) => {
              const mentioned = item.mentioned === true;
              const noAnswer = item.mentioned === null;
              const label = mentioned
                ? visibilityCopy.mentioned
                : noAnswer
                  ? visibilityCopy.noAnswer
                  : visibilityCopy.notMentioned;

              return (
                <li key={`${index}-${item.query}`} className="audit-export-share-row">
                  <p className="audit-export-share-query">{item.query}</p>
                  <span
                    className={cn(
                      'audit-export-share-status',
                      mentioned && 'is-mentioned',
                      !mentioned && !noAnswer && 'is-missed',
                    )}
                  >
                    {label}
                  </span>
                </li>
              );
            })}
          </ul>
        </>
      ) : null}

      <p className="audit-export-section">{copy.issuesTitle}</p>
      <ol className="audit-export-list">
        {issues.map((issue, index) => (
          <li key={issue.id} className="audit-export-item">
            <span className="audit-export-num" aria-hidden="true">
              {index + 1}
            </span>
            <div>
              <p className="audit-export-pain">{issue.pain}</p>
              <p className="audit-export-why">{issue.why}</p>
            </div>
          </li>
        ))}
      </ol>

      {/* Вторая «страница» PNG: технический чек-лист. У PNG нет страниц, но
          раздел отделён толстой линией и отступом, чтобы в мессенджере было
          видно: это приложение с фактами, а не продолжение списка болей.
          Классы `audit-export-tech*` — из globals.css: у карточки фиксированная
          светлая палитра, токены темы здесь не работают. */}
      <section className="audit-export-page" aria-label={techCopy.title}>
        <p className="audit-export-section">{techCopy.title}</p>
        <p className="audit-export-tech-meta">{techMeta}</p>
        <p className="audit-export-tech-summary">{techSummary}</p>

        {techGroups.map((group) => (
          <div key={group.category} className="audit-export-tech-group">
            <div className="audit-export-tech-head">
              <span>{AUDIT_TECH_CATEGORY_META[group.category].label[lang]}</span>
              <span className="audit-export-tech-count">
                {group.points}/{group.weight} · {group.pass}/{group.checks.length}
              </span>
            </div>

            <ul className="audit-export-tech-list">
              {group.checks.map((check) => {
                const pass = isAuditTechPass(check);

                return (
                  <li key={check.id} className="audit-export-tech-row">
                    <span
                      className={
                        pass
                          ? 'audit-export-tech-status is-pass'
                          : 'audit-export-tech-status is-fail'
                      }
                    >
                      {pass ? (
                        <Check size={11} strokeWidth={2.4} aria-hidden="true" />
                      ) : (
                        <X size={11} strokeWidth={2.4} aria-hidden="true" />
                      )}
                      {pass ? techCopy.pass : techCopy.fail}
                    </span>
                    <span className="audit-export-tech-id">{check.id}</span>
                    <span className="audit-export-tech-evidence">{check.evidence}</span>
                    <span className="audit-export-tech-points">
                      {check.points}/{check.weight}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </section>

      <div className="audit-export-footer">
        <span>{copy.export.cardFooter}</span>
        <span>{copy.disclaimer}</span>
      </div>
    </div>
  );
}
